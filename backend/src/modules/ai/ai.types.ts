import type {
  AiGenerationTarget,
  AiQuestionReviewStatus,
  AssessmentType,
  CustomQuestionModerationStatus,
  Language,
  ReligionCombinationCode,
} from '@prisma/client';

export interface AiModelMetadataDto {
  id: string;
  name: string;
  contextLength: number | null;
  supportsResponseFormat: boolean;
  isCurated: boolean;
  isFree: boolean;
  isRouter: boolean;
  discoveredAt?: string;
}

export interface AiModelHealthRecord {
  successCount: number;
  failureCount: number;
  consecutiveFailures: number;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  lastFailureCategory: string | null;
  cooldownUntil: string | null;
  avgLatencyMs: number | null;
  lastVerifiedAt: string | null;
  lastVerifiedOk: boolean | null;
}

export interface AiModelStatusDto extends AiModelMetadataDto {
  priorityOrder: number;
  enabled: boolean;
  inCooldown: boolean;
  health: AiModelHealthRecord;
}

export interface AiGenerationStatsDto {
  totalAttempts: number;
  totalSuccesses: number;
  totalFailures: number;
  fallbackSwitches: number;
  lastSuccessfulModel: string | null;
  lastRunAt: string | null;
  recentFailureCategories: Record<string, number>;
}

export interface AiGenerationConfigPublicDto {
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
  hasApiKey: boolean;
  apiKeyPreview: string | null;
  usingEnvFallback: boolean;
  updatedAt: string | null;
  lastCatalogueRefreshAt: string | null;
  models: AiModelStatusDto[];
  stats: AiGenerationStatsDto;
}

export interface UpdateAiConfigInput {
  enabled?: boolean;
  model?: string;
  preferredModels?: string[];
  disabledModels?: string[];
  autoFallback?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
  systemInstructions?: string;
  restrictions?: string;
  defaultOptionsCount?: number;
  openRouterApiKey?: string;
  clearApiKey?: boolean;
}

export interface TestAiModelInput {
  model: string;
}

export interface AiTranslationEntry {
  text: string;
  helpText?: string | null;
}

export type AiTranslationsMap = Record<Language, AiTranslationEntry>;

export interface AiOptionItem {
  optionKey: string;
  displayOrder: number;
  translations: Record<Language, { label: string }>;
}

export interface GenerateAiBatchInput {
  target: AiGenerationTarget;
  assessmentType: AssessmentType;
  categoryId?: string;
  religionCombinationCode?: ReligionCombinationCode;
  assessmentId?: string;
  count: number;
  focusTopic?: string;
}

export interface EditAiGeneratedQuestionInput {
  translationsJson: AiTranslationsMap;
  optionsJson: AiOptionItem[];
  categoryId?: string | null;
  reviewNotes?: string;
}

export interface ApproveAiGeneratedQuestionInput {
  categoryId?: string | null;
  religionCombinationCodes?: ReligionCombinationCode[];
  applicableAssessmentType?: AssessmentType | null;
  importanceWeight?: number;
  reviewNotes?: string;
}

export interface RejectAiGeneratedQuestionInput {
  reviewNotes: string;
}

export interface AiGeneratedQuestionDto {
  id: string;
  batchId: string;
  assessmentId: string | null;
  categoryId: string | null;
  target: AiGenerationTarget;
  assessmentType: AssessmentType;
  reviewStatus: AiQuestionReviewStatus;
  translationsJson: AiTranslationsMap;
  optionsJson: AiOptionItem[];
  rationale: string | null;
  hasProhibitedTermMatch: boolean;
  prohibitedTermMatches: unknown;
  reviewedByAdminId: string | null;
  reviewedAt: Date | null;
  reviewNotes: string | null;
  approvedQuestionId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PersonalizedQuestionAdminDto {
  id: string;
  assessmentId: string;
  categoryId: string | null;
  categoryCode: string | null;
  assessmentType: AssessmentType;
  religionCombinationCode: ReligionCombinationCode | null;
  moderationStatus: CustomQuestionModerationStatus;
  prohibitedTermMatches: unknown;
  translationsJson: AiTranslationsMap;
  options: Array<{
    id: string;
    optionKey: string;
    displayOrder: number;
    translationsJson: Record<Language, { label: string }>;
  }>;
  rationale: string | null;
  promotedQuestionId: string | null;
  promotedAt: Date | null;
  createdAt: Date;
}

export interface PromotePersonalizedQuestionInput {
  confirmNoPersonalData: true;
  categoryId: string;
  religionCombinationCodes: ReligionCombinationCode[];
  applicableAssessmentType?: AssessmentType | null;
  importanceWeight?: number;
  translationsJson: AiTranslationsMap;
  optionsJson: AiOptionItem[];
  assignAdminCustomScoringRules?: boolean;
  reviewNotes?: string;
}

export interface AiGenerationBatchDto {
  id: string;
  target: AiGenerationTarget;
  assessmentType: AssessmentType;
  religionCombinationCode: ReligionCombinationCode | null;
  assessmentId: string | null;
  model: string;
  fallbackAttempts?: Array<{
    model: string;
    succeeded: boolean;
    durationMs: number;
    failureCategory?: string;
  }>;
  requestedCount: number;
  status: string;
  errorMessage: string | null;
  createdAt: Date;
  questions: AiGeneratedQuestionDto[];
}
