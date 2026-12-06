import {
  AdminRoleCode,
  Prisma,
  ReligionCombinationCode,
  SystemSettingKey,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import type { QuestionQuantityConfig, QuestionQuantityOption } from './assessment.types';
import { MAX_CUSTOM_QUESTIONS_LIMIT } from './assessment.validation';

type DbClient = Prisma.TransactionClient | typeof prisma;

function assertSettingsAdminAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.SETTINGS_MANAGE));

  if (!authorized) {
    throw new AppError('Insufficient permissions to configure assessment settings', 403);
  }
}

function parseQuantityOptions(rawValue: unknown): QuestionQuantityOption[] {
  if (Array.isArray(rawValue)) {
    return rawValue
      .filter((item): item is number => typeof item === 'number' && Number.isInteger(item) && item > 0)
      .map((count) => ({ count, isEnabled: true }));
  }

  if (rawValue && typeof rawValue === 'object') {
    const record = rawValue as Record<string, unknown>;
    if (Array.isArray(record.quantities)) {
      const parsed: QuestionQuantityOption[] = [];
      for (const entry of record.quantities) {
        if (
          entry &&
          typeof entry === 'object' &&
          typeof (entry as { count?: unknown }).count === 'number' &&
          Number.isInteger((entry as { count: number }).count) &&
          (entry as { count: number }).count > 0 &&
          typeof (entry as { isEnabled?: unknown }).isEnabled === 'boolean'
        ) {
          parsed.push({
            count: (entry as { count: number }).count,
            isEnabled: (entry as { isEnabled: boolean }).isEnabled,
          });
        }
      }
      return parsed;
    }

    if (Array.isArray(record.enabledQuantities)) {
      return record.enabledQuantities
        .filter((item): item is number => typeof item === 'number' && Number.isInteger(item) && item > 0)
        .map((count) => ({ count, isEnabled: true }));
    }
  }

  return [];
}

export const assessmentSettingsService = {
  /**
   * Returns all configured question quantities and throws a clear error if unconfigured.
   */
  async getQuestionQuantityConfig(db: DbClient = prisma): Promise<QuestionQuantityConfig> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES },
    });

    if (!setting) {
      throw new AppError(
        'Available question quantities are not configured by administrators',
        503,
      );
    }

    const quantities = parseQuantityOptions(setting.value).sort(
      (a, b) => a.count - b.count,
    );

    if (quantities.length === 0) {
      throw new AppError(
        'Available question quantity configuration is invalid or empty',
        503,
      );
    }

    return { quantities };
  },

  /**
   * Returns only currently enabled question quantities.
   */
  async getEnabledQuestionQuantities(db: DbClient = prisma): Promise<number[]> {
    const config = await this.getQuestionQuantityConfig(db);
    const enabled = config.quantities
      .filter((q) => q.isEnabled)
      .map((q) => q.count);

    if (enabled.length === 0) {
      throw new AppError(
        'No question quantities are currently enabled by administrators',
        503,
      );
    }

    return enabled;
  },

  /**
   * Updates available question quantities (admin only, audited).
   */
  async updateQuestionQuantities(
    actor: AuthenticatedAdmin,
    quantities: QuestionQuantityOption[],
    ipAddress?: string,
  ): Promise<QuestionQuantityConfig> {
    assertSettingsAdminAccess(actor);

    const sorted = [...quantities].sort((a, b) => a.count - b.count);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES },
        update: {
          value: { quantities: sorted } as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
          value: { quantities: sorted } as unknown as Prisma.InputJsonValue,
          description: 'Administrator-configured available standard question quantities',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'SYSTEM_SETTING_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          metadata: {
            key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
            quantities: sorted,
          } as unknown as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
        },
      });

      return { quantities: sorted };
    });
  },

  /**
   * Returns admin-configured default weight for custom questions.
   */
  async getCustomQuestionDefaultWeight(db: DbClient = prisma): Promise<number> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT },
    });

    if (!setting) {
      throw new AppError(
        'Custom question default weight is not configured by administrators',
        503,
      );
    }

    let weight: number | undefined;
    if (typeof setting.value === 'number') {
      weight = setting.value;
    } else if (
      setting.value &&
      typeof setting.value === 'object' &&
      typeof (setting.value as { defaultWeight?: unknown }).defaultWeight === 'number'
    ) {
      weight = (setting.value as { defaultWeight: number }).defaultWeight;
    }

    if (weight === undefined || !Number.isFinite(weight) || weight < 0) {
      throw new AppError(
        'Custom question default weight configuration is invalid',
        503,
      );
    }

    return weight;
  },

  /**
   * Updates the custom question default weight (admin only, audited).
   */
  async updateCustomQuestionDefaultWeight(
    actor: AuthenticatedAdmin,
    defaultWeight: number,
    ipAddress?: string,
  ): Promise<{ defaultWeight: number }> {
    assertSettingsAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT },
        update: {
          value: { defaultWeight },
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT,
          value: { defaultWeight },
          description: 'Default importance weight for user custom questions',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'SYSTEM_SETTING_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          metadata: {
            key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT,
            defaultWeight,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return { defaultWeight };
    });
  },

  /**
   * Returns configured max custom questions (always capped at schema limit 3).
   */
  async getMaxCustomQuestions(db: DbClient = prisma): Promise<number> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.MAX_CUSTOM_QUESTIONS },
    });

    if (!setting) {
      return MAX_CUSTOM_QUESTIONS_LIMIT;
    }

    let configured: number | undefined;
    if (typeof setting.value === 'number') {
      configured = setting.value;
    } else if (
      setting.value &&
      typeof setting.value === 'object' &&
      typeof (setting.value as { maxCustomQuestions?: unknown }).maxCustomQuestions ===
        'number'
    ) {
      configured = (setting.value as { maxCustomQuestions: number }).maxCustomQuestions;
    }

    if (configured === undefined || !Number.isInteger(configured) || configured < 0) {
      return MAX_CUSTOM_QUESTIONS_LIMIT;
    }

    return Math.min(configured, MAX_CUSTOM_QUESTIONS_LIMIT);
  },

  /**
   * Reads optional religion proportion override from SystemSetting if present.
   */
  async getReligionProportionOverride(
    combinationCode: ReligionCombinationCode,
    db: DbClient = prisma,
  ): Promise<number | null> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.RELIGION_QUESTION_PROPORTIONS },
    });

    if (!setting || !setting.value || typeof setting.value !== 'object') {
      return null;
    }

    const raw = (setting.value as Record<string, unknown>)[combinationCode];
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 && raw <= 100) {
      return raw;
    }

    return null;
  },
};
