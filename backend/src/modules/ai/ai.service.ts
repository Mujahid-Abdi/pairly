import {
  AdminRoleCode,
  AiGenerationTarget,
  AiQuestionReviewStatus,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  Language,
  ParticipantRole,
  Prisma,
  QuestionGenerationSource,
  QuestionModerationDecision,
  QuestionStatus,
  ReligionCombinationCode,
  SystemSettingKey,
} from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { assessmentSettingsService } from '../assessments/assessment.settings.service';
import {
  customScoringService,
  type CustomQuestionScoringConfig,
} from '../assessments/customScoring.service';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import { moderationService } from '../moderation/moderation.service';
import {
  decryptAiApiKey,
  encryptAiApiKey,
  maskApiKey,
} from './ai.crypto';
import {
  generateQuestionsViaOpenRouter,
  type FetchLike,
} from './ai.openrouter.client';
import type {
  AiGeneratedQuestionDto,
  AiGenerationBatchDto,
  AiGenerationConfigPublicDto,
  AiOptionItem,
  AiTranslationsMap,
  ApproveAiGeneratedQuestionInput,
  EditAiGeneratedQuestionInput,
  GenerateAiBatchInput,
  PersonalizedQuestionAdminDto,
  PromotePersonalizedQuestionInput,
  RejectAiGeneratedQuestionInput,
  UpdateAiConfigInput,
} from './ai.types';

interface StoredAiConfigValue {
  enabled: boolean;
  model: string;
  systemInstructions: string;
  restrictions: string;
  defaultOptionsCount: number;
  encryptedApiKey?: string | null;
  updatedAt?: string;
}

const DEFAULT_AI_CONFIG: StoredAiConfigValue = {
  enabled: false,
  model: 'openai/gpt-4o-mini',
  systemInstructions:
    'Generate thoughtful, respectful, relationship-appropriate compatibility questions aligned with Ethiopian cultural & religious sensitivities.',
  restrictions:
    'Avoid sexually explicit content, hate speech, derogatory remarks, or invented scoring/eligibility logic.',
  defaultOptionsCount: 4,
  encryptedApiKey: null,
};

function assertSettingsManageAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.SETTINGS_MANAGE));

  if (!authorized) {
    throw new AppError(
      'Insufficient permissions to configure AI generation settings',
      403,
    );
  }
}

function assertQuestionManageAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.role === AdminRoleCode.QUESTION_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.QUESTIONS_MANAGE));

  if (!authorized) {
    throw new AppError(
      'Insufficient permissions to generate, edit, or approve AI questions',
      403,
    );
  }
}

function parseStoredConfig(raw: unknown): StoredAiConfigValue {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_AI_CONFIG };
  }

  const r = raw as Record<string, unknown>;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_AI_CONFIG.enabled,
    model:
      typeof r.model === 'string' && r.model.trim()
        ? r.model.trim()
        : DEFAULT_AI_CONFIG.model,
    systemInstructions:
      typeof r.systemInstructions === 'string' && r.systemInstructions.trim()
        ? r.systemInstructions.trim()
        : DEFAULT_AI_CONFIG.systemInstructions,
    restrictions:
      typeof r.restrictions === 'string'
        ? r.restrictions.trim()
        : DEFAULT_AI_CONFIG.restrictions,
    defaultOptionsCount:
      typeof r.defaultOptionsCount === 'number' &&
      r.defaultOptionsCount >= 2 &&
      r.defaultOptionsCount <= 6
        ? r.defaultOptionsCount
        : DEFAULT_AI_CONFIG.defaultOptionsCount,
    encryptedApiKey:
      typeof r.encryptedApiKey === 'string' ? r.encryptedApiKey : null,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
  };
}

function toPublicConfigDto(stored: StoredAiConfigValue): AiGenerationConfigPublicDto {
  let decryptedPreview: string | null = null;
  let usingEnvFallback = false;

  if (stored.encryptedApiKey) {
    try {
      decryptedPreview = maskApiKey(decryptAiApiKey(stored.encryptedApiKey));
    } catch {
      decryptedPreview = '••••';
    }
  } else if (env.OPENROUTER_API_KEY) {
    decryptedPreview = maskApiKey(env.OPENROUTER_API_KEY);
    usingEnvFallback = true;
  }

  return {
    enabled: stored.enabled,
    model: stored.model,
    systemInstructions: stored.systemInstructions,
    restrictions: stored.restrictions,
    defaultOptionsCount: stored.defaultOptionsCount,
    hasApiKey: Boolean(stored.encryptedApiKey || env.OPENROUTER_API_KEY),
    apiKeyPreview: decryptedPreview,
    usingEnvFallback,
    updatedAt: stored.updatedAt ?? null,
  };
}

function toAiQuestionDto(row: {
  id: string;
  batchId: string;
  assessmentId: string | null;
  categoryId?: string | null;
  target: AiGenerationTarget;
  assessmentType: AssessmentType;
  reviewStatus: AiQuestionReviewStatus;
  translationsJson: unknown;
  optionsJson: unknown;
  rationale: string | null;
  hasProhibitedTermMatch: boolean;
  prohibitedTermMatches: unknown;
  reviewedByAdminId: string | null;
  reviewedAt: Date | null;
  reviewNotes: string | null;
  approvedQuestionId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): AiGeneratedQuestionDto {
  return {
    id: row.id,
    batchId: row.batchId,
    assessmentId: row.assessmentId,
    categoryId: row.categoryId ?? null,
    target: row.target,
    assessmentType: row.assessmentType,
    reviewStatus: row.reviewStatus,
    translationsJson: row.translationsJson as AiTranslationsMap,
    optionsJson: row.optionsJson as AiOptionItem[],
    rationale: row.rationale,
    hasProhibitedTermMatch: row.hasProhibitedTermMatch,
    prohibitedTermMatches: row.prohibitedTermMatches,
    reviewedByAdminId: row.reviewedByAdminId,
    reviewedAt: row.reviewedAt,
    reviewNotes: row.reviewNotes,
    approvedQuestionId: row.approvedQuestionId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function collectModerationTextEntries(
  translations: AiTranslationsMap,
  options: AiOptionItem[],
): Array<{ text: string; language?: Language | null }> {
  const entries: Array<{ text: string; language?: Language | null }> = [];
  for (const lang of [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC]) {
    const t = translations[lang];
    if (t?.text) {
      entries.push({ text: t.text, language: lang });
    }
    if (t?.helpText) {
      entries.push({ text: t.helpText, language: lang });
    }
    for (const opt of options) {
      const label = opt.translations[lang]?.label;
      if (label) {
        entries.push({ text: label, language: lang });
      }
    }
  }
  return entries;
}

export const aiService = {
  async getPublicConfig(
    actor: AuthenticatedAdmin,
  ): Promise<AiGenerationConfigPublicDto> {
    assertQuestionManageAccess(actor);

    const setting = await prisma.systemSetting.findUnique({
      where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
    });

    return toPublicConfigDto(parseStoredConfig(setting?.value));
  },

  async updateConfig(
    actor: AuthenticatedAdmin,
    input: UpdateAiConfigInput,
    ipAddress?: string,
  ): Promise<AiGenerationConfigPublicDto> {
    assertSettingsManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existingSetting = await tx.systemSetting.findUnique({
        where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
      });
      const current = parseStoredConfig(existingSetting?.value);

      let nextEncryptedKey = current.encryptedApiKey ?? null;
      if (input.clearApiKey) {
        nextEncryptedKey = null;
      } else if (input.openRouterApiKey) {
        nextEncryptedKey = encryptAiApiKey(input.openRouterApiKey);
      }

      const nextValue: StoredAiConfigValue = {
        enabled: input.enabled ?? current.enabled,
        model: input.model ?? current.model,
        systemInstructions: input.systemInstructions ?? current.systemInstructions,
        restrictions: input.restrictions ?? current.restrictions,
        defaultOptionsCount:
          input.defaultOptionsCount ?? current.defaultOptionsCount,
        encryptedApiKey: nextEncryptedKey,
        updatedAt: new Date().toISOString(),
      };

      await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
        update: {
          value: nextValue as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.AI_GENERATION_CONFIG,
          value: nextValue as unknown as Prisma.InputJsonValue,
          description: 'OpenRouter AI question generation settings & encrypted API key',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'AI_GENERATION_CONFIG_UPDATED',
          entityType: 'SystemSetting',
          entityId: SystemSettingKey.AI_GENERATION_CONFIG,
          metadata: {
            enabled: nextValue.enabled,
            model: nextValue.model,
            defaultOptionsCount: nextValue.defaultOptionsCount,
            updatedApiKey: Boolean(input.openRouterApiKey),
            clearedApiKey: Boolean(input.clearApiKey),
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toPublicConfigDto(nextValue);
    });
  },

  async generateQuestionBatch(
    actor: AuthenticatedAdmin,
    input: GenerateAiBatchInput,
    ipAddress?: string,
    fetchImpl?: FetchLike,
  ): Promise<AiGenerationBatchDto> {
    assertQuestionManageAccess(actor);

    const setting = await prisma.systemSetting.findUnique({
      where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
    });
    const config = parseStoredConfig(setting?.value);

    if (!config.enabled) {
      throw new AppError(
        'AI question generation is currently disabled by administrators',
        409,
        { code: 'AI_GENERATION_DISABLED' },
      );
    }

    const apiKey = config.encryptedApiKey
      ? decryptAiApiKey(config.encryptedApiKey)
      : env.OPENROUTER_API_KEY ?? null;

    if (!apiKey) {
      throw new AppError(
        'OpenRouter API key is not configured by administrators',
        503,
        { code: 'OPENROUTER_API_KEY_MISSING' },
      );
    }

    let resolvedAssessmentType = input.assessmentType;
    let resolvedReligionCode = input.religionCombinationCode ?? null;
    let customInstructions: string | null = null;
    const participantProfiles: Array<{
      role: 'CREATOR' | 'PARTNER';
      personalSummary: string | null;
      personalityTraits: string | null;
      valuesAndPriorities: string | null;
      relationshipExpectations: string | null;
    }> = [];

    if (input.target === AiGenerationTarget.ASSESSMENT_TAILORED) {
      const assessment = await prisma.assessment.findUnique({
        where: { id: input.assessmentId! },
        include: {
          religionCombination: { select: { code: true } },
          participants: {
            include: {
              user: {
                include: {
                  profile: true,
                },
              },
            },
          },
        },
      });

      if (!assessment || assessment.deletedAt !== null) {
        throw new AppError('Target assessment not found', 404);
      }

      resolvedAssessmentType = assessment.assessmentType;
      resolvedReligionCode =
        resolvedReligionCode ?? assessment.religionCombination?.code ?? null;
      customInstructions = assessment.customInstructions ?? null;

      const creator = assessment.participants.find(
        (p) => p.role === ParticipantRole.CREATOR,
      );
      const partner = assessment.participants.find(
        (p) => p.role === ParticipantRole.INVITED,
      );

      if (!creator?.user.profile?.isCompleted) {
        throw new AppError(
          'Creator must have a completed saved profile for AI-tailored generation',
          400,
          { code: 'CREATOR_PROFILE_INCOMPLETE' },
        );
      }

      participantProfiles.push({
        role: 'CREATOR',
        personalSummary: creator.user.profile.personalSummary,
        personalityTraits: creator.user.profile.personalityTraits,
        valuesAndPriorities: creator.user.profile.valuesAndPriorities,
        relationshipExpectations: creator.user.profile.relationshipExpectations,
      });

      if (resolvedAssessmentType !== AssessmentType.GETTING_TO_KNOW_EACH_OTHER) {
        if (!partner?.user.profile?.isCompleted) {
          throw new AppError(
            'Both participants must have completed saved profiles for this assessment type',
            400,
            { code: 'PARTNER_PROFILE_INCOMPLETE' },
          );
        }
        participantProfiles.push({
          role: 'PARTNER',
          personalSummary: partner.user.profile.personalSummary,
          personalityTraits: partner.user.profile.personalityTraits,
          valuesAndPriorities: partner.user.profile.valuesAndPriorities,
          relationshipExpectations: partner.user.profile.relationshipExpectations,
        });
      }
    }

    const generated = await generateQuestionsViaOpenRouter(
      {
        apiKey,
        model: config.model,
        systemInstructions: config.systemInstructions,
        restrictions: config.restrictions,
        assessmentType: resolvedAssessmentType,
        count: input.count,
        optionsCount: config.defaultOptionsCount,
        religionCombinationCode: resolvedReligionCode,
        focusTopic: input.focusTopic ?? null,
        customInstructions,
        participantProfiles,
      },
      fetchImpl,
    );

    return prisma.$transaction(async (tx) => {
      const batch = await tx.aiGenerationBatch.create({
        data: {
          target: input.target,
          assessmentType: resolvedAssessmentType,
          religionCombinationCode: resolvedReligionCode,
          assessmentId: input.assessmentId ?? null,
          requestedByAdminId: actor.id,
          model: config.model,
          requestedCount: input.count,
          promptInstructions: [
            config.systemInstructions,
            input.focusTopic ? `Focus: ${input.focusTopic}` : '',
            customInstructions ? `Assessment instructions: ${customInstructions}` : '',
          ]
            .filter(Boolean)
            .join(' | '),
          rawResponseSummary: generated.usageSummary,
          status: 'COMPLETED',
        },
      });

      const createdQuestions = [];
      for (const candidate of generated.candidates) {
        const termEntries = collectModerationTextEntries(
          candidate.translationsJson,
          candidate.optionsJson,
        );
        const matches = await moderationService.findMatchingProhibitedTermsInTx(
          tx,
          termEntries,
        );

        const item = await tx.aiGeneratedQuestion.create({
          data: {
            batchId: batch.id,
            assessmentId: input.assessmentId ?? null,
            ...(input.categoryId ? { categoryId: input.categoryId } : {}),
            target: input.target,
            assessmentType: resolvedAssessmentType,
            reviewStatus: AiQuestionReviewStatus.PENDING_REVIEW,
            translationsJson:
              candidate.translationsJson as unknown as Prisma.InputJsonValue,
            optionsJson: candidate.optionsJson as unknown as Prisma.InputJsonValue,
            rationale: candidate.rationale,
            hasProhibitedTermMatch: matches.length > 0,
            prohibitedTermMatches:
              matches.length > 0
                ? (matches as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
          },
        });
        createdQuestions.push(toAiQuestionDto(item));
      }

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'AI_QUESTION_BATCH_GENERATED',
          entityType: 'AiGenerationBatch',
          entityId: batch.id,
          metadata: {
            target: input.target,
            assessmentType: resolvedAssessmentType,
            assessmentId: input.assessmentId ?? null,
            model: config.model,
            generatedCount: createdQuestions.length,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        id: batch.id,
        target: batch.target,
        assessmentType: batch.assessmentType,
        religionCombinationCode: batch.religionCombinationCode,
        assessmentId: batch.assessmentId,
        model: batch.model,
        requestedCount: batch.requestedCount,
        status: batch.status,
        errorMessage: batch.errorMessage,
        createdAt: batch.createdAt,
        questions: createdQuestions,
      };
    });
  },

  async listAiQuestions(
    actor: AuthenticatedAdmin,
    filters: {
      reviewStatus?: AiQuestionReviewStatus;
      assessmentType?: AssessmentType;
      target?: AiGenerationTarget;
      assessmentId?: string;
    },
  ): Promise<AiGeneratedQuestionDto[]> {
    assertQuestionManageAccess(actor);

    const rows = await prisma.aiGeneratedQuestion.findMany({
      where: {
        ...(filters.reviewStatus ? { reviewStatus: filters.reviewStatus } : {}),
        ...(filters.assessmentType
          ? { assessmentType: filters.assessmentType }
          : {}),
        ...(filters.target ? { target: filters.target } : {}),
        ...(filters.assessmentId ? { assessmentId: filters.assessmentId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    return rows.map(toAiQuestionDto);
  },

  async editGeneratedQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: EditAiGeneratedQuestionInput,
    ipAddress?: string,
  ): Promise<AiGeneratedQuestionDto> {
    assertQuestionManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.aiGeneratedQuestion.findUnique({
        where: { id: questionId },
      });

      if (!existing) {
        throw new AppError('AI generated question not found', 404);
      }

      if (existing.reviewStatus === AiQuestionReviewStatus.APPROVED) {
        throw new AppError(
          'Approved AI questions are already published to the question bank; edit via Standard Questions',
          409,
        );
      }

      const sortedOptions = [...input.optionsJson].sort(
        (a, b) => a.displayOrder - b.displayOrder,
      );
      const matches = await moderationService.findMatchingProhibitedTermsInTx(
        tx,
        collectModerationTextEntries(input.translationsJson, sortedOptions),
      );

      const updated = await tx.aiGeneratedQuestion.update({
        where: { id: questionId },
        data: {
          translationsJson:
            input.translationsJson as unknown as Prisma.InputJsonValue,
          optionsJson: sortedOptions as unknown as Prisma.InputJsonValue,
          ...(input.categoryId !== undefined
            ? { categoryId: input.categoryId }
            : {}),
          hasProhibitedTermMatch: matches.length > 0,
          prohibitedTermMatches:
            matches.length > 0
              ? (matches as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          ...(input.reviewNotes !== undefined
            ? { reviewNotes: input.reviewNotes }
            : {}),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'AI_GENERATED_QUESTION_EDITED',
          entityType: 'AiGeneratedQuestion',
          entityId: updated.id,
          metadata: {
            hasProhibitedTermMatch: matches.length > 0,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toAiQuestionDto(updated);
    });
  },

  async approveGeneratedQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: ApproveAiGeneratedQuestionInput,
    ipAddress?: string,
  ): Promise<{ aiQuestion: AiGeneratedQuestionDto; questionId: string }> {
    assertQuestionManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.aiGeneratedQuestion.findUnique({
        where: { id: questionId },
        include: {
          batch: {
            select: { religionCombinationCode: true },
          },
        },
      });

      if (!existing) {
        throw new AppError('AI generated question not found', 404);
      }

      if (existing.reviewStatus !== AiQuestionReviewStatus.PENDING_REVIEW) {
        throw new AppError(
          `AI generated question has already been marked ${existing.reviewStatus}`,
          409,
        );
      }

      const translations = existing.translationsJson as unknown as AiTranslationsMap;
      const options = [...(existing.optionsJson as unknown as AiOptionItem[])].sort(
        (a, b) => a.displayOrder - b.displayOrder,
      );

      const matches = await moderationService.findMatchingProhibitedTermsInTx(
        tx,
        collectModerationTextEntries(translations, options),
      );

      if (matches.length > 0) {
        await tx.aiGeneratedQuestion.update({
          where: { id: questionId },
          data: {
            hasProhibitedTermMatch: true,
            prohibitedTermMatches: matches as unknown as Prisma.InputJsonValue,
          },
        });
        throw new AppError(
          'Cannot approve AI question while prohibited terms match; edit or reject it first',
          409,
          { code: 'PROHIBITED_TERM_MATCH', matchedTerms: matches },
        );
      }

      const targetCodes: ReligionCombinationCode[] =
        input.religionCombinationCodes ??
        (existing.batch.religionCombinationCode
          ? [existing.batch.religionCombinationCode]
          : Object.values(ReligionCombinationCode));

      const combinations = await tx.religionCombination.findMany({
        where: { code: { in: targetCodes } },
      });

      const isBankEligible =
        existing.target === AiGenerationTarget.STANDARD_BANK;
      const applicableAssessmentType =
        input.applicableAssessmentType !== undefined
          ? input.applicableAssessmentType
          : existing.assessmentType;
      const resolvedCategoryId =
        input.categoryId !== undefined
          ? input.categoryId
          : (existing as { categoryId?: string | null }).categoryId ?? null;

      const createdQuestion = await tx.question.create({
        data: {
          ...(resolvedCategoryId ? { categoryId: resolvedCategoryId } : {}),
          importanceWeight: new Prisma.Decimal(input.importanceWeight ?? 1),
          status: QuestionStatus.APPROVED,
          isActive: true,
          isBankEligible,
          generationSource: QuestionGenerationSource.AI,
          applicableAssessmentType,
          createdByAdminId: actor.id,
          translations: {
            create: (
              [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC] as const
            ).map((lang) => ({
              language: lang,
              text: translations[lang].text,
              helpText: translations[lang].helpText ?? null,
            })),
          },
          answerOptions: {
            create: options.map((opt) => ({
              optionKey: opt.optionKey,
              displayOrder: opt.displayOrder,
              isActive: true,
              translations: {
                create: (
                  [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC] as const
                ).map((lang) => ({
                  language: lang,
                  label: opt.translations[lang].label,
                })),
              },
            })),
          },
          applicabilities: {
            create: combinations.map((comb) => ({
              religionCombinationId: comb.id,
              isApplicable: true,
            })),
          },
        },
        include: {
          translations: true,
          answerOptions: {
            orderBy: { displayOrder: 'asc' },
            include: { translations: true },
          },
        },
      });

      await tx.questionModerationRecord.create({
        data: {
          questionId: createdQuestion.id,
          decision: QuestionModerationDecision.APPROVED,
          reviewedByAdminId: actor.id,
          reason: input.reviewNotes ?? 'Approved AI-generated question',
        },
      });

      // Attach tailored question to its target DRAFT assessment automatically upon approval
      if (
        existing.target === AiGenerationTarget.ASSESSMENT_TAILORED &&
        existing.assessmentId
      ) {
        const targetAssessment = await tx.assessment.findUnique({
          where: { id: existing.assessmentId },
          include: {
            questions: { select: { displayOrder: true } },
          },
        });
        if (
          targetAssessment &&
          targetAssessment.status === AssessmentStatus.DRAFT
        ) {
          const maxOrder = targetAssessment.questions.reduce(
            (max, q) => Math.max(max, q.displayOrder),
            0,
          );
          const qTransSnapshot: Record<
            string,
            { text: string; helpText: string | null }
          > = {};
          for (const tr of createdQuestion.translations) {
            qTransSnapshot[tr.language] = {
              text: tr.text,
              helpText: tr.helpText,
            };
          }
          const optionsSnapshot = createdQuestion.answerOptions.map((opt) => {
            const trMap: Record<string, { label: string }> = {};
            for (const ot of opt.translations) {
              trMap[ot.language] = { label: ot.label };
            }
            return {
              id: opt.id,
              optionKey: opt.optionKey,
              displayOrder: opt.displayOrder,
              translations: trMap,
            };
          });

          await tx.assessmentQuestion.create({
            data: {
              assessmentId: targetAssessment.id,
              sourceType: AssessmentQuestionSource.STANDARD,
              standardQuestionId: createdQuestion.id,
              displayOrder: maxOrder + 1,
              importanceWeightSnapshot: createdQuestion.importanceWeight,
              questionTranslationsSnapshot:
                qTransSnapshot as unknown as Prisma.InputJsonValue,
              answerOptionsSnapshot:
                optionsSnapshot as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      const now = new Date();
      const updatedAi = await tx.aiGeneratedQuestion.update({
        where: { id: questionId },
        data: {
          reviewStatus: AiQuestionReviewStatus.APPROVED,
          reviewedByAdminId: actor.id,
          reviewedAt: now,
          reviewNotes: input.reviewNotes ?? null,
          approvedQuestionId: createdQuestion.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'AI_GENERATED_QUESTION_APPROVED',
          entityType: 'AiGeneratedQuestion',
          entityId: updatedAi.id,
          metadata: {
            approvedQuestionId: createdQuestion.id,
            target: existing.target,
            isBankEligible,
            applicableAssessmentType,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        aiQuestion: toAiQuestionDto(updatedAi),
        questionId: createdQuestion.id,
      };
    });
  },

  async rejectGeneratedQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: RejectAiGeneratedQuestionInput,
    ipAddress?: string,
  ): Promise<AiGeneratedQuestionDto> {
    assertQuestionManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.aiGeneratedQuestion.findUnique({
        where: { id: questionId },
      });

      if (!existing) {
        throw new AppError('AI generated question not found', 404);
      }

      if (existing.reviewStatus !== AiQuestionReviewStatus.PENDING_REVIEW) {
        throw new AppError(
          `AI generated question has already been marked ${existing.reviewStatus}`,
          409,
        );
      }

      const updated = await tx.aiGeneratedQuestion.update({
        where: { id: questionId },
        data: {
          reviewStatus: AiQuestionReviewStatus.REJECTED,
          reviewedByAdminId: actor.id,
          reviewedAt: new Date(),
          reviewNotes: input.reviewNotes,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'AI_GENERATED_QUESTION_REJECTED',
          entityType: 'AiGeneratedQuestion',
          entityId: updated.id,
          metadata: { reviewNotes: input.reviewNotes },
          ipAddress: ipAddress ?? null,
        },
      });

      return toAiQuestionDto(updated);
    });
  },

  /**
   * Generates validated, trilingual personalized AI questions for a single assessment
   * (Section 6 workflow). Does NOT persist into the shared Question bank.
   */
  async generatePersonalizedAssessmentBatch(params: {
    assessmentType: AssessmentType;
    religionCombinationCode: ReligionCombinationCode;
    selectedCategories: Array<{ id: string; code: string; nameEn: string }>;
    count: number;
    customInstructions: string | null;
    creatorProfile: {
      personalSummary: string | null;
      personalityTraits: string | null;
      valuesAndPriorities: string | null;
      relationshipExpectations: string | null;
    };
    partnerProfile?: {
      personalSummary: string | null;
      personalityTraits: string | null;
      valuesAndPriorities: string | null;
      relationshipExpectations: string | null;
    } | null;
    fetchImpl?: FetchLike;
  }): Promise<{
    model: string;
    usageSummary: string | null;
    promptInstructions: string;
    defaultWeight: number;
    scoringConfig: CustomQuestionScoringConfig;
    candidates: Array<{
      categoryId: string;
      translationsJson: AiTranslationsMap;
      optionsJson: AiOptionItem[];
      rationale: string | null;
    }>;
  }> {
    if (params.selectedCategories.length === 0) {
      throw new AppError(
        'Select at least one active question category for PERSONALIZED_AI assessment',
        400,
        { code: 'CATEGORY_REQUIRED' },
      );
    }

    const [setting, defaultWeight, scoringConfig] = await Promise.all([
      prisma.systemSetting.findUnique({
        where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
      }),
      assessmentSettingsService.getCustomQuestionDefaultWeight(),
      customScoringService.getCustomQuestionScoringConfig(),
    ]);

    const config = parseStoredConfig(setting?.value);
    if (!config.enabled) {
      throw new AppError(
        'AI question generation is currently disabled by administrators',
        409,
        { code: 'AI_GENERATION_DISABLED' },
      );
    }

    const apiKey = config.encryptedApiKey
      ? decryptAiApiKey(config.encryptedApiKey)
      : env.OPENROUTER_API_KEY ?? null;

    if (!apiKey) {
      throw new AppError(
        'OpenRouter API key is not configured by administrators',
        503,
        { code: 'OPENROUTER_API_KEY_MISSING' },
      );
    }

    // Enforce admin-controlled scoring covers defaultOptionsCount before invoking OpenRouter
    const syntheticOrders = Array.from(
      { length: config.defaultOptionsCount },
      (_, idx) => ({ id: `ord_${idx + 1}`, displayOrder: idx + 1 }),
    );
    customScoringService.validateAndBuildSnapshotForOptions(
      syntheticOrders,
      scoringConfig,
    );

    const participantProfiles: Array<{
      role: 'CREATOR' | 'PARTNER';
      personalSummary: string | null;
      personalityTraits: string | null;
      valuesAndPriorities: string | null;
      relationshipExpectations: string | null;
    }> = [
      {
        role: 'CREATOR',
        personalSummary: params.creatorProfile.personalSummary,
        personalityTraits: params.creatorProfile.personalityTraits,
        valuesAndPriorities: params.creatorProfile.valuesAndPriorities,
        relationshipExpectations: params.creatorProfile.relationshipExpectations,
      },
    ];

    if (
      params.assessmentType !== AssessmentType.GETTING_TO_KNOW_EACH_OTHER &&
      params.partnerProfile
    ) {
      participantProfiles.push({
        role: 'PARTNER',
        personalSummary: params.partnerProfile.personalSummary,
        personalityTraits: params.partnerProfile.personalityTraits,
        valuesAndPriorities: params.partnerProfile.valuesAndPriorities,
        relationshipExpectations: params.partnerProfile.relationshipExpectations,
      });
    }

    const generated = await generateQuestionsViaOpenRouter(
      {
        apiKey,
        model: config.model,
        systemInstructions: config.systemInstructions,
        restrictions: config.restrictions,
        assessmentType: params.assessmentType,
        count: params.count,
        optionsCount: config.defaultOptionsCount,
        religionCombinationCode: params.religionCombinationCode,
        selectedCategories: params.selectedCategories,
        customInstructions: params.customInstructions,
        participantProfiles,
      },
      params.fetchImpl,
    );

    if (generated.candidates.length < params.count) {
      throw new AppError(
        `OpenRouter returned ${generated.candidates.length} question(s), fewer than requested ${params.count}`,
        502,
        { code: 'OPENROUTER_INSUFFICIENT_QUESTIONS' },
      );
    }

    const categoryByCode = new Map(
      params.selectedCategories.map((c) => [c.code.toUpperCase(), c.id]),
    );
    const seenNormalizedTexts = new Set<string>();
    const validatedCandidates: Array<{
      categoryId: string;
      translationsJson: AiTranslationsMap;
      optionsJson: AiOptionItem[];
      rationale: string | null;
    }> = [];

    for (let idx = 0; idx < params.count; idx += 1) {
      const candidate = generated.candidates[idx]!;
      const normEn = candidate.translationsJson.ENGLISH.text
        .trim()
        .toLowerCase();
      if (seenNormalizedTexts.has(normEn)) {
        throw new AppError(
          'OpenRouter returned duplicate personalized questions within batch',
          502,
          { code: 'OPENROUTER_DUPLICATE_QUESTION' },
        );
      }
      seenNormalizedTexts.add(normEn);

      // Verify structure covers option orders for admin scoring rules
      customScoringService.validateAndBuildSnapshotForOptions(
        candidate.optionsJson.map((o) => ({
          id: `opt_${o.displayOrder}`,
          displayOrder: o.displayOrder,
        })),
        scoringConfig,
      );

      const resolvedCategoryId =
        (candidate.categoryCode
          ? categoryByCode.get(candidate.categoryCode)
          : undefined) ??
        params.selectedCategories[idx % params.selectedCategories.length]!.id;

      validatedCandidates.push({
        categoryId: resolvedCategoryId,
        translationsJson: candidate.translationsJson,
        optionsJson: candidate.optionsJson,
        rationale: candidate.rationale,
      });
    }

    return {
      model: config.model,
      usageSummary: generated.usageSummary,
      promptInstructions: [
        config.systemInstructions,
        `Categories: ${params.selectedCategories.map((c) => c.code).join(',')}`,
        `Religion: ${params.religionCombinationCode}`,
      ].join(' | '),
      defaultWeight,
      scoringConfig,
      candidates: validatedCandidates,
    };
  },

  async listPersonalizedQuestionsAdmin(
    actor: AuthenticatedAdmin,
  ): Promise<PersonalizedQuestionAdminDto[]> {
    assertQuestionManageAccess(actor);

    const rows = await prisma.personalizedQuestion.findMany({
      include: {
        category: { select: { code: true } },
        options: { orderBy: { displayOrder: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    return rows.map((row) => ({
      id: row.id,
      assessmentId: row.assessmentId,
      categoryId: row.categoryId,
      categoryCode: row.category?.code ?? null,
      assessmentType: row.assessmentType,
      religionCombinationCode: row.religionCombinationCode,
      moderationStatus: row.moderationStatus,
      prohibitedTermMatches: row.prohibitedTermMatches,
      translationsJson: row.translationsJson as unknown as AiTranslationsMap,
      options: row.options.map((o) => ({
        id: o.id,
        optionKey: o.optionKey,
        displayOrder: o.displayOrder,
        translationsJson: o.translationsJson as unknown as Record<
          Language,
          { label: string }
        >,
      })),
      rationale: row.rationale,
      promotedQuestionId: row.promotedQuestionId,
      promotedAt: row.promotedAt,
      createdAt: row.createdAt,
    }));
  },

  /**
   * Explicitly promotes a sanitized personalized question into a SEPARATE reusable
   * shared Question bank record without altering the original personalized question
   * or any existing assessment snapshot.
   */
  async promotePersonalizedQuestion(
    actor: AuthenticatedAdmin,
    personalizedQuestionId: string,
    input: PromotePersonalizedQuestionInput,
    ipAddress?: string,
  ): Promise<{ promotedQuestionId: string; personalizedQuestionId: string }> {
    assertQuestionManageAccess(actor);

    if (input.assignAdminCustomScoringRules) {
      const canScore =
        actor.role === AdminRoleCode.SUPER_ADMIN ||
        actor.permissions.includes(ADMIN_PERMISSIONS.SCORING_MANAGE);
      if (!canScore) {
        throw new AppError(
          'Insufficient permissions to assign scoring rules during promotion',
          403,
        );
      }
    }

    return prisma.$transaction(async (tx) => {
      const pq = await tx.personalizedQuestion.findUnique({
        where: { id: personalizedQuestionId },
      });
      if (!pq) {
        throw new AppError('Personalized question not found', 404);
      }

      if (pq.promotedQuestionId) {
        throw new AppError(
          'This personalized question has already been promoted to the shared bank',
          409,
          { promotedQuestionId: pq.promotedQuestionId },
        );
      }

      const category = await tx.questionCategory.findUnique({
        where: { id: input.categoryId },
      });
      if (!category || !category.isActive) {
        throw new AppError('Target question category not found or inactive', 400);
      }

      const sortedOptions = [...input.optionsJson].sort(
        (a, b) => a.displayOrder - b.displayOrder,
      );

      const matchedTerms = await moderationService.findMatchingProhibitedTermsInTx(
        tx,
        collectModerationTextEntries(input.translationsJson, sortedOptions),
      );
      if (matchedTerms.length > 0) {
        throw new AppError(
          'Cannot promote personalized question containing prohibited terms; sanitize text first',
          409,
          { code: 'PROHIBITED_TERM_MATCH', matchedTerms },
        );
      }

      const combinations = await tx.religionCombination.findMany({
        where: { code: { in: input.religionCombinationCodes } },
      });
      if (combinations.length !== input.religionCombinationCodes.length) {
        throw new AppError(
          'One or more specified religion combinations were not found',
          400,
        );
      }

      const createdQuestion = await tx.question.create({
        data: {
          categoryId: category.id,
          importanceWeight: new Prisma.Decimal(input.importanceWeight ?? 1),
          status: QuestionStatus.APPROVED,
          isActive: true,
          isBankEligible: true,
          generationSource: QuestionGenerationSource.AI,
          applicableAssessmentType:
            input.applicableAssessmentType !== undefined
              ? input.applicableAssessmentType
              : pq.assessmentType,
          createdByAdminId: actor.id,
          translations: {
            create: (
              [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC] as const
            ).map((lang) => ({
              language: lang,
              text: input.translationsJson[lang].text,
              helpText: input.translationsJson[lang].helpText ?? null,
            })),
          },
          answerOptions: {
            create: sortedOptions.map((opt) => ({
              optionKey: opt.optionKey,
              displayOrder: opt.displayOrder,
              isActive: true,
              translations: {
                create: (
                  [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC] as const
                ).map((lang) => ({
                  language: lang,
                  label: opt.translations[lang].label,
                })),
              },
            })),
          },
          applicabilities: {
            create: combinations.map((c) => ({
              religionCombinationId: c.id,
              isApplicable: true,
            })),
          },
        },
        include: {
          answerOptions: { orderBy: { displayOrder: 'asc' } },
        },
      });

      await tx.questionModerationRecord.create({
        data: {
          questionId: createdQuestion.id,
          decision: QuestionModerationDecision.APPROVED,
          reviewedByAdminId: actor.id,
          reason:
            input.reviewNotes ??
            'Promoted & sanitized from assessment-specific personalized AI question',
        },
      });

      if (input.assignAdminCustomScoringRules) {
        const scoringConfig =
          await customScoringService.getCustomQuestionScoringConfig(tx);
        const snapshot = customScoringService.validateAndBuildSnapshotForOptions(
          createdQuestion.answerOptions.map((o) => ({
            id: o.id,
            displayOrder: o.displayOrder,
          })),
          scoringConfig,
        );
        for (const [optId, points] of Object.entries(
          snapshot.individualByOptionId,
        )) {
          await tx.individualScoringRule.create({
            data: {
              questionId: createdQuestion.id,
              answerOptionId: optId,
              points: new Prisma.Decimal(points),
            },
          });
        }
        for (const pair of snapshot.compatibilityPairs) {
          await tx.compatibilityScoringRule.create({
            data: {
              questionId: createdQuestion.id,
              optionAId: pair.optionAId,
              optionBId: pair.optionBId,
              religionCombinationId: null,
              compatibilityPoints: new Prisma.Decimal(pair.compatibilityPoints),
              isExactMatch: pair.isExactMatch,
            },
          });
        }
      }

      // Record promotion trace ONLY — never mutate original translations, options, or snapshots!
      const now = new Date();
      await tx.personalizedQuestion.update({
        where: { id: pq.id },
        data: {
          promotedQuestionId: createdQuestion.id,
          promotedAt: now,
          promotedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PERSONALIZED_QUESTION_PROMOTED',
          entityType: 'PersonalizedQuestion',
          entityId: pq.id,
          metadata: {
            promotedQuestionId: createdQuestion.id,
            categoryId: category.id,
            religionCombinations: input.religionCombinationCodes,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        promotedQuestionId: createdQuestion.id,
        personalizedQuestionId: pq.id,
      };
    });
  },
};
