import { AdminRoleCode, Language, Prisma, SystemSettingKey } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface LanguageAvailabilityDto {
  language: Language;
  isActive: boolean;
}

const ALL_LANGUAGES: readonly Language[] = [
  Language.ENGLISH,
  Language.AFAN_OROMO,
  Language.AMHARIC,
];

function assertLanguageAdminAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.role === AdminRoleCode.QUESTION_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.QUESTIONS_MANAGE) ||
      actor.permissions.includes(ADMIN_PERMISSIONS.SETTINGS_MANAGE));

  if (!authorized) {
    throw new AppError(
      'Insufficient permissions to manage language availability',
      403,
    );
  }
}

function parseLanguageMap(raw: unknown): Record<Language, boolean> {
  const defaults: Record<Language, boolean> = {
    [Language.ENGLISH]: true,
    [Language.AFAN_OROMO]: true,
    [Language.AMHARIC]: true,
  };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }

  const record = raw as Record<string, unknown>;
  if (Array.isArray(record.languages)) {
    const enabledSet = new Set(
      record.languages.filter((item): item is Language =>
        ALL_LANGUAGES.includes(item as Language),
      ),
    );
    return {
      [Language.ENGLISH]: enabledSet.has(Language.ENGLISH),
      [Language.AFAN_OROMO]: enabledSet.has(Language.AFAN_OROMO),
      [Language.AMHARIC]: enabledSet.has(Language.AMHARIC),
    };
  }

  const statesObj =
    record.states && typeof record.states === 'object' && !Array.isArray(record.states)
      ? (record.states as Record<string, unknown>)
      : record;

  for (const lang of ALL_LANGUAGES) {
    if (typeof statesObj[lang] === 'boolean') {
      defaults[lang] = statesObj[lang] as boolean;
    }
  }

  return defaults;
}

export function formatLanguageDisplayName(language: Language): string {
  switch (language) {
    case Language.ENGLISH:
      return 'English';
    case Language.AFAN_OROMO:
      return 'Afaan Oromo';
    case Language.AMHARIC:
      return 'Amharic';
  }
}

export const languageSettingsService = {
  async listLanguageAvailability(
    db: DbClient = prisma,
  ): Promise<LanguageAvailabilityDto[]> {
    const settingRepo = (db as typeof prisma).systemSetting;
    if (!settingRepo || typeof settingRepo.findUnique !== 'function') {
      return ALL_LANGUAGES.map((language) => ({ language, isActive: true }));
    }

    const setting = await settingRepo.findUnique({
      where: { key: SystemSettingKey.SUPPORTED_LANGUAGES },
    });
    const parsed = parseLanguageMap(setting?.value);
    return ALL_LANGUAGES.map((language) => ({
      language,
      isActive: parsed[language],
    }));
  },

  async getActiveLanguages(db: DbClient = prisma): Promise<Language[]> {
    const list = await this.listLanguageAvailability(db);
    return list.filter((item) => item.isActive).map((item) => item.language);
  },

  async isLanguageAvailable(
    language: Language,
    db: DbClient = prisma,
  ): Promise<boolean> {
    const list = await this.listLanguageAvailability(db);
    return list.find((item) => item.language === language)?.isActive ?? false;
  },

  async assertLanguageAvailable(
    language: Language,
    db: DbClient = prisma,
  ): Promise<void> {
    const available = await this.isLanguageAvailable(language, db);
    if (!available) {
      throw new AppError(
        `${formatLanguageDisplayName(language)} is temporarily unavailable`,
        409,
        { code: 'LANGUAGE_UNAVAILABLE', language },
      );
    }
  },

  async setLanguageActivation(
    actor: AuthenticatedAdmin,
    language: Language,
    isActive: boolean,
    ipAddress?: string,
  ): Promise<LanguageAvailabilityDto[]> {
    assertLanguageAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.systemSetting.findUnique({
        where: { key: SystemSettingKey.SUPPORTED_LANGUAGES },
      });
      const current = parseLanguageMap(existing?.value);
      const nextStates: Record<Language, boolean> = {
        ...current,
        [language]: isActive,
      };

      const activeList = ALL_LANGUAGES.filter((l) => nextStates[l]);
      if (activeList.length === 0) {
        throw new AppError(
          'At least one language must remain active across the platform',
          400,
          { code: 'LAST_ACTIVE_LANGUAGE' },
        );
      }

      const storedValue = {
        states: nextStates,
        languages: activeList,
      };

      const saved = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.SUPPORTED_LANGUAGES },
        update: {
          value: storedValue as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.SUPPORTED_LANGUAGES,
          value: storedValue as unknown as Prisma.InputJsonValue,
          description: 'Independently activated platform languages (EN / OM / AM)',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: isActive
            ? 'PLATFORM_LANGUAGE_ACTIVATED'
            : 'PLATFORM_LANGUAGE_DEACTIVATED',
          entityType: 'SystemSetting',
          entityId: saved.id,
          metadata: {
            language,
            previousIsActive: current[language],
            isActive,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return ALL_LANGUAGES.map((l) => ({
        language: l,
        isActive: nextStates[l],
      }));
    });
  },
};
