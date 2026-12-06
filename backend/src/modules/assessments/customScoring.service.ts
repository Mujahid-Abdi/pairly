import {
  AdminRoleCode,
  CustomQuestionModerationStatus,
  Prisma,
  SystemSettingKey,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import { moderationService } from '../moderation/moderation.service';

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface CustomScoringPairOverride {
  orderA: number;
  orderB: number;
  compatibilityPoints: number;
}

export interface CustomQuestionScoringConfig {
  individualPointsByOrder: Record<string, number>;
  exactMatchCompatibilityPoints: number;
  partialCompatibilityPoints: number;
  pairOverrides?: CustomScoringPairOverride[];
}

export interface CustomQuestionScoringSnapshot {
  individualByOptionId: Record<string, number>;
  compatibilityPairs: Array<{
    optionAId: string;
    optionBId: string;
    compatibilityPoints: number;
    isExactMatch: boolean;
  }>;
}

export interface ConfigureCustomQuestionScoringInput {
  individualRules: Array<{
    customAnswerOptionId: string;
    points: number;
  }>;
  compatibilityRules: Array<{
    optionAId: string;
    optionBId: string;
    compatibilityPoints: number;
    isExactMatch?: boolean;
  }>;
}

export interface CustomQuestionScoringDto {
  customQuestionId: string;
  assessmentId: string;
  defaultWeightSnapshot: string;
  moderationStatus: CustomQuestionModerationStatus;
  options: Array<{
    id: string;
    displayOrder: number;
    optionText: string;
  }>;
  individualRules: Array<{
    id: string;
    customAnswerOptionId: string;
    points: string;
  }>;
  compatibilityRules: Array<{
    id: string;
    optionAId: string;
    optionBId: string;
    compatibilityPoints: string;
    isExactMatch: boolean;
  }>;
}

function assertScoringAdminAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.role === AdminRoleCode.SCORING_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.SCORING_MANAGE));

  if (!authorized) {
    throw new AppError(
      'Insufficient permissions for custom question scoring management',
      403,
    );
  }
}

function parseCustomQuestionScoringConfig(
  raw: unknown,
): CustomQuestionScoringConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const rawOrderMap = record.individualPointsByOrder;
  const exactPts = record.exactMatchCompatibilityPoints;
  const partialPts = record.partialCompatibilityPoints;

  if (
    !rawOrderMap ||
    typeof rawOrderMap !== 'object' ||
    Array.isArray(rawOrderMap) ||
    typeof exactPts !== 'number' ||
    !Number.isFinite(exactPts) ||
    exactPts < 0 ||
    typeof partialPts !== 'number' ||
    !Number.isFinite(partialPts) ||
    partialPts < 0
  ) {
    return null;
  }

  const individualPointsByOrder: Record<string, number> = {};
  for (const [k, v] of Object.entries(rawOrderMap)) {
    if (
      !/^[1-9]\d*$/.test(k) ||
      typeof v !== 'number' ||
      !Number.isFinite(v) ||
      v < 0
    ) {
      return null;
    }
    individualPointsByOrder[k] = v;
  }

  if (Object.keys(individualPointsByOrder).length === 0) {
    return null;
  }

  let pairOverrides: CustomScoringPairOverride[] | undefined;
  if (record.pairOverrides !== undefined) {
    if (!Array.isArray(record.pairOverrides)) {
      return null;
    }
    pairOverrides = [];
    for (const entry of record.pairOverrides) {
      if (
        !entry ||
        typeof entry !== 'object' ||
        typeof (entry as { orderA?: unknown }).orderA !== 'number' ||
        !Number.isInteger((entry as { orderA: number }).orderA) ||
        (entry as { orderA: number }).orderA < 1 ||
        typeof (entry as { orderB?: unknown }).orderB !== 'number' ||
        !Number.isInteger((entry as { orderB: number }).orderB) ||
        (entry as { orderB: number }).orderB < 1 ||
        typeof (entry as { compatibilityPoints?: unknown }).compatibilityPoints !==
          'number' ||
        !Number.isFinite((entry as { compatibilityPoints: number }).compatibilityPoints) ||
        (entry as { compatibilityPoints: number }).compatibilityPoints < 0
      ) {
        return null;
      }
      const typed = entry as CustomScoringPairOverride;
      pairOverrides.push({
        orderA: typed.orderA,
        orderB: typed.orderB,
        compatibilityPoints: typed.compatibilityPoints,
      });
    }
  }

  return {
    individualPointsByOrder,
    exactMatchCompatibilityPoints: exactPts,
    partialCompatibilityPoints: partialPts,
    ...(pairOverrides ? { pairOverrides } : {}),
  };
}

export const customScoringService = {
  /**
   * Reads the administrator-configured custom question scoring configuration
   * from SystemSetting and fails clearly if unconfigured.
   */
  async getCustomQuestionScoringConfig(
    db: DbClient = prisma,
  ): Promise<CustomQuestionScoringConfig> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES },
    });

    if (!setting) {
      throw new AppError(
        'Custom question scoring rules are not configured by administrators',
        503,
        { code: 'CUSTOM_SCORING_NOT_CONFIGURED' },
      );
    }

    const parsed = parseCustomQuestionScoringConfig(setting.value);
    if (!parsed) {
      throw new AppError(
        'Custom question scoring rules configuration is invalid',
        503,
        { code: 'CUSTOM_SCORING_NOT_CONFIGURED' },
      );
    }

    return parsed;
  },

  /**
   * Updates the administrator-configured custom question scoring rules (audited).
   * Does not mutate snapshots on already-created assessments.
   */
  async updateCustomQuestionScoringConfig(
    actor: AuthenticatedAdmin,
    config: CustomQuestionScoringConfig,
    ipAddress?: string,
  ): Promise<CustomQuestionScoringConfig> {
    assertScoringAdminAccess(actor);

    const payload: CustomQuestionScoringConfig = {
      individualPointsByOrder: { ...config.individualPointsByOrder },
      exactMatchCompatibilityPoints: config.exactMatchCompatibilityPoints,
      partialCompatibilityPoints: config.partialCompatibilityPoints,
      ...(config.pairOverrides && config.pairOverrides.length > 0
        ? { pairOverrides: config.pairOverrides }
        : {}),
    };

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES },
        update: {
          value: payload as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES,
          value: payload as unknown as Prisma.InputJsonValue,
          description:
            'Administrator-configured individual and pairwise compatibility scoring rules for custom questions',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'CUSTOM_QUESTION_SCORING_CONFIG_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          metadata: {
            key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES,
            exactMatchCompatibilityPoints: payload.exactMatchCompatibilityPoints,
            partialCompatibilityPoints: payload.partialCompatibilityPoints,
            configuredOptionOrders: Object.keys(payload.individualPointsByOrder),
          } as unknown as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
        },
      });

      return payload;
    });
  },

  /**
   * Validates that `config` covers every option displayOrder in `options` and builds
   * a complete immutable scoring snapshot without inventing default point values.
   */
  validateAndBuildSnapshotForOptions(
    options: Array<{ id: string; displayOrder: number }>,
    config: CustomQuestionScoringConfig,
    slotNumber?: number,
  ): CustomQuestionScoringSnapshot {
    const individualByOptionId: Record<string, number> = {};

    for (const opt of options) {
      const configuredPoints =
        config.individualPointsByOrder[String(opt.displayOrder)];
      if (
        configuredPoints === undefined ||
        !Number.isFinite(configuredPoints) ||
        configuredPoints < 0
      ) {
        const prefix = slotNumber ? `Custom question #${slotNumber}, answer ` : 'Answer ';
        throw new AppError(
          `${prefix}option #${opt.displayOrder} is missing administrator-configured individual scoring rules`,
          503,
          {
            code: 'CUSTOM_SCORING_NOT_CONFIGURED',
            displayOrder: opt.displayOrder,
          },
        );
      }
      individualByOptionId[opt.id] = configuredPoints;
    }

    const overrideMap = new Map<string, number>();
    if (config.pairOverrides) {
      for (const ov of config.pairOverrides) {
        overrideMap.set(`${ov.orderA}:${ov.orderB}`, ov.compatibilityPoints);
      }
    }

    const compatibilityPairs: CustomQuestionScoringSnapshot['compatibilityPairs'] = [];
    for (const optA of options) {
      for (const optB of options) {
        const isExactMatch = optA.id === optB.id;
        const overridePts = overrideMap.get(
          `${optA.displayOrder}:${optB.displayOrder}`,
        );
        const compatibilityPoints =
          overridePts !== undefined
            ? overridePts
            : isExactMatch
              ? config.exactMatchCompatibilityPoints
              : config.partialCompatibilityPoints;

        compatibilityPairs.push({
          optionAId: optA.id,
          optionBId: optB.id,
          compatibilityPoints,
          isExactMatch,
        });
      }
    }

    return {
      individualByOptionId,
      compatibilityPairs,
    };
  },

  /**
   * Retrieves configured individual and compatibility scoring rules for a CustomQuestion.
   */
  async getCustomQuestionScoring(
    actor: AuthenticatedAdmin,
    customQuestionId: string,
  ): Promise<CustomQuestionScoringDto> {
    assertScoringAdminAccess(actor);

    const customQuestion = await prisma.customQuestion.findUnique({
      where: { id: customQuestionId },
      include: {
        options: { orderBy: { displayOrder: 'asc' } },
        individualScoringRules: true,
        compatibilityRules: true,
      },
    });

    if (!customQuestion) {
      throw new AppError('Custom question not found', 404);
    }

    return {
      customQuestionId: customQuestion.id,
      assessmentId: customQuestion.assessmentId,
      defaultWeightSnapshot: customQuestion.defaultWeightSnapshot.toString(),
      moderationStatus: customQuestion.moderationStatus,
      options: customQuestion.options.map((o) => ({
        id: o.id,
        displayOrder: o.displayOrder,
        optionText: o.optionText,
      })),
      individualRules: customQuestion.individualScoringRules.map((r) => ({
        id: r.id,
        customAnswerOptionId: r.customAnswerOptionId,
        points: r.points.toString(),
      })),
      compatibilityRules: customQuestion.compatibilityRules.map((r) => ({
        id: r.id,
        optionAId: r.optionAId,
        optionBId: r.optionBId,
        compatibilityPoints: r.compatibilityPoints.toString(),
        isExactMatch: r.isExactMatch,
      })),
    };
  },

  /**
   * Configures or updates individual option points and option-pair compatibility points
   * for a specific CustomQuestion. Rejects cross-question option IDs and duplicate rules.
   * Does not alter snapshots stored on existing assessments.
   */
  async configureCustomQuestionScoring(
    actor: AuthenticatedAdmin,
    customQuestionId: string,
    input: ConfigureCustomQuestionScoringInput,
    ipAddress?: string,
  ): Promise<CustomQuestionScoringDto> {
    assertScoringAdminAccess(actor);

    const seenIndivOptions = new Set<string>();
    for (const rule of input.individualRules) {
      if (seenIndivOptions.has(rule.customAnswerOptionId)) {
        throw new AppError(
          `Duplicate individual scoring rule for custom answer option ${rule.customAnswerOptionId}`,
          400,
        );
      }
      seenIndivOptions.add(rule.customAnswerOptionId);
    }

    const seenPairs = new Set<string>();
    for (const pair of input.compatibilityRules) {
      const key = `${pair.optionAId}:${pair.optionBId}`;
      if (seenPairs.has(key)) {
        throw new AppError(
          `Duplicate compatibility scoring rule for option pair (${pair.optionAId}, ${pair.optionBId})`,
          400,
        );
      }
      seenPairs.add(key);
    }

    await prisma.$transaction(async (tx) => {
      const customQuestion = await tx.customQuestion.findUnique({
        where: { id: customQuestionId },
        include: { options: true },
      });

      if (!customQuestion) {
        throw new AppError('Custom question not found', 404);
      }

      const validOptionIds = new Set(customQuestion.options.map((o) => o.id));

      for (const rule of input.individualRules) {
        if (!validOptionIds.has(rule.customAnswerOptionId)) {
          throw new AppError(
            `Option ${rule.customAnswerOptionId} does not belong to custom question ${customQuestionId}`,
            400,
          );
        }
      }

      for (const pair of input.compatibilityRules) {
        if (!validOptionIds.has(pair.optionAId) || !validOptionIds.has(pair.optionBId)) {
          throw new AppError(
            `Compatibility pair (${pair.optionAId}, ${pair.optionBId}) references an option outside custom question ${customQuestionId}`,
            400,
          );
        }
      }

      for (const rule of input.individualRules) {
        await tx.customIndividualScoringRule.upsert({
          where: {
            customQuestionId_customAnswerOptionId: {
              customQuestionId,
              customAnswerOptionId: rule.customAnswerOptionId,
            },
          },
          update: {
            points: new Prisma.Decimal(rule.points),
          },
          create: {
            customQuestionId,
            customAnswerOptionId: rule.customAnswerOptionId,
            points: new Prisma.Decimal(rule.points),
          },
        });
      }

      for (const pair of input.compatibilityRules) {
        const isExactMatch =
          pair.isExactMatch ?? pair.optionAId === pair.optionBId;
        await tx.customCompatibilityScoringRule.upsert({
          where: {
            customQuestionId_optionAId_optionBId: {
              customQuestionId,
              optionAId: pair.optionAId,
              optionBId: pair.optionBId,
            },
          },
          update: {
            compatibilityPoints: new Prisma.Decimal(pair.compatibilityPoints),
            isExactMatch,
          },
          create: {
            customQuestionId,
            optionAId: pair.optionAId,
            optionBId: pair.optionBId,
            compatibilityPoints: new Prisma.Decimal(pair.compatibilityPoints),
            isExactMatch,
          },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'CUSTOM_QUESTION_SCORING_RULES_UPDATED',
          entityType: 'CustomQuestion',
          entityId: customQuestionId,
          metadata: {
            individualRuleCount: input.individualRules.length,
            compatibilityRuleCount: input.compatibilityRules.length,
          } as unknown as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
        },
      });
    });

    return this.getCustomQuestionScoring(actor, customQuestionId);
  },

  /**
   * Validates that every option has an individual rule and every option pair
   * has a compatibility rule before approving the CustomQuestion for use.
   */
  async approveCustomQuestionWithScoring(
    actor: AuthenticatedAdmin,
    customQuestionId: string,
    ipAddress?: string,
  ): Promise<{ customQuestionId: string; moderationStatus: CustomQuestionModerationStatus }> {
    assertScoringAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const customQuestion = await tx.customQuestion.findUnique({
        where: { id: customQuestionId },
        include: {
          translations: true,
          options: {
            include: { translations: true },
          },
          individualScoringRules: true,
          compatibilityRules: true,
        },
      });

      if (!customQuestion) {
        throw new AppError('Custom question not found', 404);
      }

      if (customQuestion.moderationStatus === CustomQuestionModerationStatus.REJECTED) {
        throw new AppError(
          'Rejected custom questions cannot be approved via scoring',
          409,
          { code: 'MODERATION_REJECTED' },
        );
      }

      if (customQuestion.moderationStatus !== CustomQuestionModerationStatus.APPROVED) {
        throw new AppError(
          'Custom question requires moderator content approval before scoring approval',
          409,
          { code: 'MODERATION_PENDING' },
        );
      }

      const candidateEntries: Array<{ text: string; language?: typeof customQuestion.sourceLanguage | null }> = [
        { text: customQuestion.questionText, language: customQuestion.sourceLanguage },
        ...(customQuestion.translations ?? []).map((tr) => ({
          text: tr.text,
          language: tr.language,
        })),
        ...customQuestion.options.flatMap((opt) => [
          { text: opt.optionText, language: customQuestion.sourceLanguage },
          ...(opt.translations ?? []).map((tr) => ({
            text: tr.label,
            language: tr.language,
          })),
        ]),
      ];

      const matchedTerms = await moderationService.findMatchingProhibitedTermsInTx(
        tx,
        candidateEntries,
      );
      if (matchedTerms.length > 0) {
        throw new AppError(
          'Custom question contains prohibited content and requires moderator review before approval',
          409,
          { code: 'MODERATION_PROHIBITED_TERMS', matchedTerms },
        );
      }

      if (customQuestion.options.length < 2) {
        throw new AppError(
          'Custom question must have at least 2 answer options before approval',
          400,
        );
      }

      const indivSet = new Set(
        customQuestion.individualScoringRules.map((r) => r.customAnswerOptionId),
      );
      for (const opt of customQuestion.options) {
        if (!indivSet.has(opt.id)) {
          throw new AppError(
            `Cannot approve custom question: missing individual scoring rule for option #${opt.displayOrder}`,
            400,
          );
        }
      }

      const pairSet = new Set(
        customQuestion.compatibilityRules.map((r) => `${r.optionAId}:${r.optionBId}`),
      );
      for (const optA of customQuestion.options) {
        for (const optB of customQuestion.options) {
          const direct = pairSet.has(`${optA.id}:${optB.id}`);
          const reverse =
            optA.id !== optB.id && pairSet.has(`${optB.id}:${optA.id}`);
          if (!direct && !reverse) {
            throw new AppError(
              `Cannot approve custom question: missing compatibility scoring rule for options (#${optA.displayOrder}, #${optB.displayOrder})`,
              400,
            );
          }
        }
      }

      const updated = await tx.customQuestion.update({
        where: { id: customQuestionId },
        data: { moderationStatus: CustomQuestionModerationStatus.APPROVED },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'CUSTOM_QUESTION_SCORING_APPROVED',
          entityType: 'CustomQuestion',
          entityId: customQuestionId,
          metadata: {
            optionCount: customQuestion.options.length,
          } as unknown as Prisma.InputJsonValue,
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        customQuestionId: updated.id,
        moderationStatus: updated.moderationStatus,
      };
    });
  },
};
