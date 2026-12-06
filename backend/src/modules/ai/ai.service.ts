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
  aiModelTracker,
  buildPublicModelStatuses,
  DEFAULT_GENERATION_TIMEOUT_MS,
  DEFAULT_MAX_RETRIES,
  DEFAULT_PREFERRED_MODELS,
  fetchOpenRouterFreeTextModels,
} from './ai.models';
import {
  classifyOpenRouterError,
  generateQuestionsWithFallback,
  type FetchLike,
} from './ai.openrouter.client';
import type {
  AiGeneratedQuestionDto,
  AiGenerationBatchDto,
  AiGenerationConfigPublicDto,
  AiGenerationStatsDto,
  AiModelHealthRecord,
  AiModelMetadataDto,
  AiModelStatusDto,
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
  preferredModels: string[];
  disabledModels: string[];
  autoFallback: boolean;
  timeoutMs: number;
  maxRetries: number;
  systemInstructions: string;
  restrictions: string;
  defaultOptionsCount: number;
  encryptedApiKey?: string | null;
  discoveredModels?: AiModelMetadataDto[];
  lastCatalogueRefreshAt?: string | null;
  modelHealth?: Record<string, AiModelHealthRecord>;
  generationStats?: AiGenerationStatsDto;
  updatedAt?: string;
}

const DEFAULT_AI_CONFIG: StoredAiConfigValue = {
  enabled: false,
  model: DEFAULT_PREFERRED_MODELS[0] ?? 'google/gemma-4-31b-it:free',
  preferredModels: [...DEFAULT_PREFERRED_MODELS],
  disabledModels: [],
  autoFallback: true,
  timeoutMs: DEFAULT_GENERATION_TIMEOUT_MS,
  maxRetries: DEFAULT_MAX_RETRIES,
  systemInstructions:
    'Generate fun, playful, surprising, human-sounding Pairly questions (70-80% humorous/imaginative and 20-30% warm/thoughtful) aligned with Ethiopian cultural & religious sensitivities.',
  restrictions:
    'Avoid sexually explicit content, hate speech, derogatory remarks, clinical therapist jargon, repetitive structures, or invented scoring/eligibility logic.',
  defaultOptionsCount: 4,
  encryptedApiKey: null,
  discoveredModels: [],
  lastCatalogueRefreshAt: null,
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

function normalizeModelList(raw: unknown, fallback: readonly string[]): string[] {
  if (!Array.isArray(raw)) {
    return [...fallback];
  }
  const unique: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim() && !unique.includes(item.trim())) {
      unique.push(item.trim());
    }
  }
  return unique.length > 0 ? unique : [...fallback];
}

function parseStoredConfig(raw: unknown): StoredAiConfigValue {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ...DEFAULT_AI_CONFIG,
      preferredModels: [...DEFAULT_AI_CONFIG.preferredModels],
      disabledModels: [],
      discoveredModels: [],
    };
  }

  const r = raw as Record<string, unknown>;
  const model =
    typeof r.model === 'string' && r.model.trim()
      ? r.model.trim()
      : DEFAULT_AI_CONFIG.model;

  const preferredModels = Array.isArray(r.preferredModels)
    ? normalizeModelList(r.preferredModels, DEFAULT_AI_CONFIG.preferredModels)
    : Array.from(new Set([model, ...DEFAULT_AI_CONFIG.preferredModels]));

  const disabledModels = Array.isArray(r.disabledModels)
    ? r.disabledModels
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => x.trim())
    : [];

  const modelHealth =
    r.modelHealth && typeof r.modelHealth === 'object' && !Array.isArray(r.modelHealth)
      ? (r.modelHealth as Record<string, AiModelHealthRecord>)
      : undefined;
  const generationStats =
    r.generationStats &&
    typeof r.generationStats === 'object' &&
    !Array.isArray(r.generationStats)
      ? (r.generationStats as AiGenerationStatsDto)
      : undefined;

  aiModelTracker.hydrate(modelHealth, generationStats);

  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_AI_CONFIG.enabled,
    model,
    preferredModels,
    disabledModels,
    autoFallback:
      typeof r.autoFallback === 'boolean'
        ? r.autoFallback
        : DEFAULT_AI_CONFIG.autoFallback,
    timeoutMs:
      typeof r.timeoutMs === 'number' && r.timeoutMs >= 3000 && r.timeoutMs <= 90000
        ? r.timeoutMs
        : DEFAULT_AI_CONFIG.timeoutMs,
    maxRetries:
      typeof r.maxRetries === 'number' && r.maxRetries >= 1 && r.maxRetries <= 10
        ? r.maxRetries
        : DEFAULT_AI_CONFIG.maxRetries,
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
    discoveredModels: Array.isArray(r.discoveredModels)
      ? (r.discoveredModels as AiModelMetadataDto[])
      : [],
    lastCatalogueRefreshAt:
      typeof r.lastCatalogueRefreshAt === 'string' ? r.lastCatalogueRefreshAt : null,
    modelHealth,
    generationStats,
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
    preferredModels: stored.preferredModels,
    disabledModels: stored.disabledModels,
    autoFallback: stored.autoFallback,
    timeoutMs: stored.timeoutMs,
    maxRetries: stored.maxRetries,
    systemInstructions: stored.systemInstructions,
    restrictions: stored.restrictions,
    defaultOptionsCount: stored.defaultOptionsCount,
    hasApiKey: Boolean(stored.encryptedApiKey || env.OPENROUTER_API_KEY),
    apiKeyPreview: decryptedPreview,
    usingEnvFallback,
    updatedAt: stored.updatedAt ?? null,
    lastCatalogueRefreshAt: stored.lastCatalogueRefreshAt ?? null,
    models: buildPublicModelStatuses({
      preferredModels: stored.preferredModels,
      disabledModels: stored.disabledModels,
      discoveredModels: stored.discoveredModels,
    }),
    stats: aiModelTracker.getStats(),
  };
}

async function persistTrackerSnapshotBestEffort(
  baseConfig: StoredAiConfigValue,
): Promise<void> {
  try {
    if (
      !prisma?.systemSetting ||
      typeof prisma.systemSetting.upsert !== 'function'
    ) {
      return;
    }

    const updatedValue: StoredAiConfigValue = {
      ...baseConfig,
      modelHealth: aiModelTracker.exportHealthSnapshot(),
      generationStats: aiModelTracker.getStats(),
    };

    await prisma.systemSetting.upsert({
      where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
      update: {
        value: updatedValue as unknown as Prisma.InputJsonValue,
      },
      create: {
        key: SystemSettingKey.AI_GENERATION_CONFIG,
        value: updatedValue as unknown as Prisma.InputJsonValue,
        description:
          'OpenRouter AI question generation settings & encrypted API key',
      },
    });
  } catch {
    // Non-blocking telemetry save; never fail generation if telemetry write is unavailable
  }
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
  /**
   * Internal server-only helper returning decrypted OpenRouter credentials and active
   * multi-model settings so Game Content generation reuses the exact same AI system.
   */
  async resolveRuntimeOpenRouterConfig(): Promise<{
    config: StoredAiConfigValue;
    apiKey: string;
    persistTelemetry: () => Promise<void>;
  }> {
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

    return {
      config,
      apiKey,
      persistTelemetry: () => persistTrackerSnapshotBestEffort(config),
    };
  },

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

      const nextPreferredModels = input.preferredModels
        ? normalizeModelList(input.preferredModels, current.preferredModels)
        : input.model
          ? Array.from(new Set([input.model.trim(), ...current.preferredModels]))
          : current.preferredModels;

      const nextPrimaryModel = input.model
        ? input.model.trim()
        : nextPreferredModels[0] ?? current.model;

      const nextDisabledModels = input.disabledModels
        ? Array.from(new Set(input.disabledModels.map((m) => m.trim()).filter(Boolean)))
        : current.disabledModels;

      const nextValue: StoredAiConfigValue = {
        enabled: input.enabled ?? current.enabled,
        model: nextPrimaryModel,
        preferredModels: nextPreferredModels,
        disabledModels: nextDisabledModels,
        autoFallback: input.autoFallback ?? current.autoFallback,
        timeoutMs: input.timeoutMs ?? current.timeoutMs,
        maxRetries: input.maxRetries ?? current.maxRetries,
        systemInstructions: input.systemInstructions ?? current.systemInstructions,
        restrictions: input.restrictions ?? current.restrictions,
        defaultOptionsCount:
          input.defaultOptionsCount ?? current.defaultOptionsCount,
        encryptedApiKey: nextEncryptedKey,
        discoveredModels: current.discoveredModels ?? [],
        lastCatalogueRefreshAt: current.lastCatalogueRefreshAt ?? null,
        modelHealth: current.modelHealth ?? aiModelTracker.exportHealthSnapshot(),
        generationStats: current.generationStats ?? aiModelTracker.getStats(),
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
            preferredModelsCount: nextValue.preferredModels.length,
            disabledModelsCount: nextValue.disabledModels.length,
            autoFallback: nextValue.autoFallback,
            timeoutMs: nextValue.timeoutMs,
            maxRetries: nextValue.maxRetries,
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

  async getModelsOverview(actor: AuthenticatedAdmin): Promise<{
    models: AiModelStatusDto[];
    preferredModels: string[];
    disabledModels: string[];
    autoFallback: boolean;
    timeoutMs: number;
    maxRetries: number;
    lastCatalogueRefreshAt: string | null;
    stats: AiGenerationStatsDto;
  }> {
    assertQuestionManageAccess(actor);

    const setting = await prisma.systemSetting.findUnique({
      where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
    });
    const config = parseStoredConfig(setting?.value);
    const pub = toPublicConfigDto(config);

    return {
      models: pub.models,
      preferredModels: pub.preferredModels,
      disabledModels: pub.disabledModels,
      autoFallback: pub.autoFallback,
      timeoutMs: pub.timeoutMs,
      maxRetries: pub.maxRetries,
      lastCatalogueRefreshAt: pub.lastCatalogueRefreshAt,
      stats: pub.stats,
    };
  },

  async refreshModelCatalogue(
    actor: AuthenticatedAdmin,
    ipAddress?: string,
    fetchImpl?: FetchLike,
  ): Promise<{
    discoveredCount: number;
    models: AiModelStatusDto[];
    lastCatalogueRefreshAt: string;
  }> {
    assertQuestionManageAccess(actor);

    const discoveredModels = await fetchOpenRouterFreeTextModels(fetchImpl);
    const nowIso = new Date().toISOString();

    const setting = await prisma.systemSetting.findUnique({
      where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
    });
    const current = parseStoredConfig(setting?.value);

    const nextValue: StoredAiConfigValue = {
      ...current,
      discoveredModels,
      lastCatalogueRefreshAt: nowIso,
      modelHealth: aiModelTracker.exportHealthSnapshot(),
      generationStats: aiModelTracker.getStats(),
    };

    await prisma.systemSetting.upsert({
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

    await prisma.adminAuditLog.create({
      data: {
        adminUserId: actor.id,
        action: 'AI_MODEL_CATALOGUE_REFRESHED',
        entityType: 'SystemSetting',
        entityId: SystemSettingKey.AI_GENERATION_CONFIG,
        metadata: {
          discoveredFreeTextModelsCount: discoveredModels.length,
        },
        ipAddress: ipAddress ?? null,
      },
    });

    const pub = toPublicConfigDto(nextValue);
    return {
      discoveredCount: discoveredModels.length,
      models: pub.models,
      lastCatalogueRefreshAt: nowIso,
    };
  },

  async testModel(
    actor: AuthenticatedAdmin,
    modelId: string,
    fetchImpl?: FetchLike,
  ): Promise<{
    model: string;
    ok: boolean;
    durationMs: number;
    failureCategory?: string;
    errorMessage?: string;
    sampleQuestionEn?: string;
    sampleQuestionOm?: string;
    sampleQuestionAm?: string;
    usageSummary?: string | null;
  }> {
    assertQuestionManageAccess(actor);

    const setting = await prisma.systemSetting.findUnique({
      where: { key: SystemSettingKey.AI_GENERATION_CONFIG },
    });
    const config = parseStoredConfig(setting?.value);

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

    const startedAt = Date.now();
    try {
      const result = await generateQuestionsWithFallback(
        {
          apiKey,
          primaryModel: modelId.trim(),
          preferredModels: [modelId.trim()],
          disabledModels: [],
          autoFallback: false,
          maxRetries: 1,
          timeoutMs: config.timeoutMs,
          systemInstructions: config.systemInstructions,
          restrictions: config.restrictions,
          assessmentType: AssessmentType.PARTNERS,
          count: 1,
          optionsCount: config.defaultOptionsCount,
          participantProfiles: [],
          isVerificationTest: true,
        },
        fetchImpl,
      );

      await persistTrackerSnapshotBestEffort(config);
      const first = result.candidates[0]!;
      return {
        model: result.model,
        ok: true,
        durationMs: Date.now() - startedAt,
        sampleQuestionEn: first.translationsJson.ENGLISH.text,
        sampleQuestionOm: first.translationsJson.AFAN_OROMO.text,
        sampleQuestionAm: first.translationsJson.AMHARIC.text,
        usageSummary: result.usageSummary,
      };
    } catch (err) {
      await persistTrackerSnapshotBestEffort(config);
      const details =
        err instanceof AppError && err.details && typeof err.details === 'object'
          ? (err.details as { lastFailureCategory?: string })
          : {};
      return {
        model: modelId.trim(),
        ok: false,
        durationMs: Date.now() - startedAt,
        failureCategory:
          details.lastFailureCategory ?? classifyOpenRouterError(err),
        errorMessage:
          err instanceof Error ? err.message : 'OpenRouter model verification failed',
      };
    }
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

    let generated: Awaited<ReturnType<typeof generateQuestionsWithFallback>>;
    try {
      generated = await generateQuestionsWithFallback(
        {
          apiKey,
          primaryModel: config.model,
          preferredModels: config.preferredModels,
          disabledModels: config.disabledModels,
          autoFallback: config.autoFallback,
          maxRetries: config.maxRetries,
          timeoutMs: config.timeoutMs,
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
      await persistTrackerSnapshotBestEffort(config);
    } catch (err) {
      await persistTrackerSnapshotBestEffort(config);
      throw err;
    }

    return prisma.$transaction(async (tx) => {
      const batch = await tx.aiGenerationBatch.create({
        data: {
          target: input.target,
          assessmentType: resolvedAssessmentType,
          religionCombinationCode: resolvedReligionCode,
          assessmentId: input.assessmentId ?? null,
          requestedByAdminId: actor.id,
          model: generated.model,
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
            model: generated.model,
            fallbackAttempts: generated.attempts.length,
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
        fallbackAttempts: generated.attempts,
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
    avoidQuestions?: string[];
    regenerationAttempt?: number;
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

    let generated: Awaited<ReturnType<typeof generateQuestionsWithFallback>>;
    try {
      generated = await generateQuestionsWithFallback(
        {
          apiKey,
          primaryModel: config.model,
          preferredModels: config.preferredModels,
          disabledModels: config.disabledModels,
          autoFallback: config.autoFallback,
          maxRetries: config.maxRetries,
          timeoutMs: config.timeoutMs,
          systemInstructions: config.systemInstructions,
          restrictions: config.restrictions,
          assessmentType: params.assessmentType,
          count: params.count,
          optionsCount: config.defaultOptionsCount,
          religionCombinationCode: params.religionCombinationCode,
          selectedCategories: params.selectedCategories,
          customInstructions: params.customInstructions,
          avoidQuestions: params.avoidQuestions,
          regenerationAttempt: params.regenerationAttempt,
          participantProfiles,
        },
        params.fetchImpl,
      );
      await persistTrackerSnapshotBestEffort(config);
    } catch (err) {
      await persistTrackerSnapshotBestEffort(config);
      throw err;
    }

    const categoryByCode = new Map(
      params.selectedCategories.map((c) => [c.code.toUpperCase(), c.id]),
    );
    const validatedCandidates: Array<{
      categoryId: string;
      translationsJson: AiTranslationsMap;
      optionsJson: AiOptionItem[];
      rationale: string | null;
    }> = [];

    for (let idx = 0; idx < params.count; idx += 1) {
      const candidate = generated.candidates[idx]!;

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
      model: generated.model,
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
