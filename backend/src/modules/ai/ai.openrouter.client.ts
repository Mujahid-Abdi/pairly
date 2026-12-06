import {
  AssessmentType,
  GameContentTone,
  GameDifficulty,
  GameType,
  Language,
} from '@prisma/client';
import { z } from 'zod';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/AppError';
import {
  aiModelTracker,
  buildOrderedCandidateModels,
  DEFAULT_GENERATION_TIMEOUT_MS,
  DEFAULT_MAX_RETRIES,
  logOpenRouterAttempt,
  type FetchLike,
  type OpenRouterFailureCategory,
} from './ai.models';
import {
  buildPairlyGameSystemPrompt,
  buildPairlyGameUserPrompt,
  buildPairlySystemPrompt,
  buildPairlyUserPrompt,
} from './ai.prompts';
import {
  validateGeneratedBatchQuality,
  validateGeneratedGameBatchQuality,
  type GeneratedGameQuestionCandidate,
  type QualityValidationReport,
} from './ai.quality';
import type {
  AiModelMetadataDto,
  AiOptionItem,
  AiTranslationsMap,
} from './ai.types';
import { openRouterGeneratedPayloadSchema } from './ai.validation';

export type { FetchLike };

export interface OpenRouterPromptContext {
  apiKey: string;
  model: string;
  systemInstructions: string;
  restrictions: string;
  assessmentType: AssessmentType;
  count: number;
  optionsCount: number;
  religionCombinationCode?: string | null;
  selectedCategories?: Array<{ id: string; code: string; nameEn: string }>;
  focusTopic?: string | null;
  customInstructions?: string | null;
  avoidQuestions?: string[];
  regenerationAttempt?: number;
  timeoutMs?: number;
  supportsResponseFormat?: boolean;
  temperature?: number;
  participantProfiles: Array<{
    role: 'CREATOR' | 'PARTNER';
    personalSummary: string | null;
    personalityTraits: string | null;
    valuesAndPriorities: string | null;
    relationshipExpectations: string | null;
  }>;
}

export interface GeneratedQuestionCandidate {
  translationsJson: AiTranslationsMap;
  optionsJson: AiOptionItem[];
  categoryCode: string | null;
  rationale: string | null;
}

export interface FallbackAttemptSummary {
  model: string;
  succeeded: boolean;
  durationMs: number;
  failureCategory?: OpenRouterFailureCategory;
}

const gameTranslationValueSchema = z.object({
  text: z.string().trim().min(2).max(2000),
  promptHint: z.string().trim().max(500).nullable().optional(),
});

const gameChoiceTranslationMapSchema = z.object({
  translations: z.record(z.nativeEnum(Language), z.object({ label: z.string().trim().min(1).max(500) })),
});

const openRouterGameItemSchema = z
  .object({
    tone: z.nativeEnum(GameContentTone).optional().default(GameContentTone.FUNNY_PLAYFUL),
    difficulty: z.nativeEnum(GameDifficulty).optional().default(GameDifficulty.EASY),
    tags: z.array(z.string().trim().min(1).max(50)).max(12).optional().default([]),
    translations: z.record(z.nativeEnum(Language), gameTranslationValueSchema),
    choices: z
      .object({
        choiceA: gameChoiceTranslationMapSchema,
        choiceB: gameChoiceTranslationMapSchema,
      })
      .nullable()
      .optional(),
  })
  .passthrough()
  .superRefine((item, ctx) => {
    const forbidden = [
      'importanceWeight',
      'scoringRules',
      'individualPoints',
      'compatibilityPoints',
      'eligibilityRules',
    ];
    for (const key of forbidden) {
      if (key in item && (item as Record<string, unknown>)[key] !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `AI game output must not set ${key}`,
        });
      }
    }
  });

const openRouterGamePayloadSchema = z.object({
  questions: z.array(openRouterGameItemSchema).min(1).max(20),
});

function extractJsonContent(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)\s*```/i.exec(trimmed);
  const unfenced = fenceMatch ? fenceMatch[1]!.trim() : trimmed;

  try {
    return JSON.parse(unfenced);
  } catch {
    // Some free chat models include a brief preface/postscript around JSON
    const firstBrace = unfenced.indexOf('{');
    const lastBrace = unfenced.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const sliced = unfenced.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(sliced);
      } catch {
        // Fall through to structured error
      }
    }
    throw new AppError(
      'OpenRouter returned non-JSON content for AI question generation',
      502,
      { code: 'OPENROUTER_INVALID_JSON' },
    );
  }
}

export function classifyOpenRouterError(err: unknown): OpenRouterFailureCategory {
  if (err instanceof AppError) {
    const details = (err.details ?? {}) as {
      code?: string;
      status?: number;
      category?: string;
    };
    if (details.code === 'OPENROUTER_TIMEOUT') return 'TIMEOUT';
    if (details.code === 'OPENROUTER_NETWORK_ERROR') return 'NETWORK_ERROR';
    if (details.code === 'OPENROUTER_EMPTY_RESPONSE') return 'EMPTY_RESPONSE';
    if (details.code === 'OPENROUTER_INVALID_JSON') return 'INVALID_JSON';
    if (details.code === 'OPENROUTER_SCHEMA_MISMATCH') return 'SCHEMA_MISMATCH';
    if (details.code === 'OPENROUTER_QUALITY_REJECTED') {
      return 'QUALITY_VALIDATION_FAILED';
    }
    if (details.code === 'OPENROUTER_HTTP_ERROR') {
      const status = details.status ?? 0;
      if (status === 429) return 'RATE_LIMIT_429';
      if (status >= 500) return 'PROVIDER_5XX';
      if (status === 404 || status === 410) return 'MODEL_UNAVAILABLE';
      if (status === 400 && /model|provider|not supported|not found/i.test(err.message)) {
        return 'MODEL_UNAVAILABLE';
      }
      return 'HTTP_ERROR';
    }
  }
  return 'NETWORK_ERROR';
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchOpenRouterJsonCompletion(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
  useResponseFormat: boolean;
  fetchImpl: FetchLike;
}): Promise<{
  parsedJson: unknown;
  usageSummary: string | null;
}> {
  const baseUrl = (env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(
    /\/+$/,
    '',
  );
  const endpoint = `${baseUrl}/chat/completions`;
  const timeoutMs = params.timeoutMs ?? DEFAULT_GENERATION_TIMEOUT_MS;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const requestBody: Record<string, unknown> = {
    model: params.model,
    temperature: params.temperature ?? 0.85,
    messages: [
      { role: 'system', content: params.systemPrompt },
      { role: 'user', content: params.userPrompt },
    ],
  };
  if (params.useResponseFormat) {
    requestBody.response_format = { type: 'json_object' };
  }

  let body: {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  try {
    const response = await params.fetchImpl(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
        'HTTP-Referer': 'https://pairly.app',
        'X-Title': 'Pairly AI Generator',
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      throw new AppError(
        `OpenRouter request failed with HTTP ${response.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`,
        502,
        { code: 'OPENROUTER_HTTP_ERROR', status: response.status },
      );
    }

    body = (await response.json()) as {
      choices?: Array<{ message?: { content?: unknown } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    const isAbort =
      err instanceof Error &&
      (err.name === 'AbortError' || /abort|timed?\s*out/i.test(err.message));
    throw new AppError(
      isAbort
        ? `OpenRouter request timed out after ${timeoutMs}ms`
        : `Failed to contact OpenRouter API: ${err instanceof Error ? err.message : 'Network error'}`,
      502,
      { code: isAbort ? 'OPENROUTER_TIMEOUT' : 'OPENROUTER_NETWORK_ERROR' },
    );
  } finally {
    clearTimeout(timeout);
  }

  const content = body.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new AppError('OpenRouter returned an empty completion payload', 502, {
      code: 'OPENROUTER_EMPTY_RESPONSE',
    });
  }

  const parsedJson = extractJsonContent(content);
  const usageSummary = body.usage
    ? `prompt=${body.usage.prompt_tokens ?? 0},completion=${body.usage.completion_tokens ?? 0},total=${body.usage.total_tokens ?? 0}`
    : null;

  return { parsedJson, usageSummary };
}

async function fetchOpenRouterJsonWithFormatFallback(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  timeoutMs?: number;
  supportsResponseFormat?: boolean;
  fetchImpl: FetchLike;
}): Promise<{
  parsedJson: unknown;
  usageSummary: string | null;
}> {
  const preferResponseFormat = params.supportsResponseFormat ?? true;
  try {
    return await fetchOpenRouterJsonCompletion({
      ...params,
      useResponseFormat: preferResponseFormat,
    });
  } catch (err) {
    const isUnsupportedResponseFormat =
      preferResponseFormat &&
      err instanceof AppError &&
      (err.details as { status?: number } | undefined)?.status === 400 &&
      /response_format|json_object|structured/i.test(err.message);

    if (isUnsupportedResponseFormat) {
      return fetchOpenRouterJsonCompletion({
        ...params,
        useResponseFormat: false,
      });
    }
    throw err;
  }
}

/**
 * Shared model-switching fallback executor used by both Assessment AI and Game Content AI.
 */
async function runWithModelFallback<T>(
  options: {
    primaryModel?: string;
    preferredModels?: string[];
    disabledModels?: string[];
    autoFallback?: boolean;
    maxRetries?: number;
    retryDelayMs?: number;
    isVerificationTest?: boolean;
    fetchImpl?: FetchLike;
    failureMessage: string;
  },
  runAttempt: (
    targetModel: AiModelMetadataDto,
    attemptIndex: number,
    actualFetch: FetchLike,
  ) => Promise<T>,
): Promise<{
  result: T;
  model: string;
  attempts: FallbackAttemptSummary[];
}> {
  const actualFetch = options.fetchImpl ?? fetch;
  const maxAttempts = Math.max(
    1,
    Math.min(10, options.maxRetries ?? DEFAULT_MAX_RETRIES),
  );
  const candidatePool = buildOrderedCandidateModels({
    primaryModel: options.primaryModel,
    preferredModels: options.preferredModels,
    disabledModels: options.disabledModels,
    autoFallback: options.autoFallback,
  });

  if (candidatePool.length === 0) {
    throw new AppError(
      'No enabled AI question-generation models are available. Please try again later.',
      503,
      { code: 'OPENROUTER_NO_ELIGIBLE_MODELS' },
    );
  }

  const modelsToTry =
    options.autoFallback === false
      ? candidatePool.slice(0, 1)
      : candidatePool.slice(0, Math.max(maxAttempts, 1));

  const attemptSequence =
    modelsToTry.length === 1 && maxAttempts > 1 && options.autoFallback !== false
      ? Array.from({ length: maxAttempts }, () => modelsToTry[0]!)
      : modelsToTry.slice(0, maxAttempts);

  const attempts: FallbackAttemptSummary[] = [];
  let lastError: AppError | null = null;
  let lastCategory: OpenRouterFailureCategory = 'NETWORK_ERROR';
  const retryDelayMs = options.retryDelayMs ?? (options.fetchImpl ? 0 : 250);

  for (let i = 0; i < attemptSequence.length; i += 1) {
    const targetModel = attemptSequence[i]!;
    const startedAt = Date.now();

    try {
      const result = await runAttempt(targetModel, i, actualFetch);
      const durationMs = Date.now() - startedAt;
      aiModelTracker.recordAttemptSuccess(targetModel.id, durationMs, {
        isVerification: options.isVerificationTest,
        fallbackCount: i > 0 ? 1 : 0,
      });
      attempts.push({
        model: targetModel.id,
        succeeded: true,
        durationMs,
      });
      logOpenRouterAttempt({
        model: targetModel.id,
        attemptIndex: i + 1,
        durationMs,
        succeeded: true,
      });
      return {
        result,
        model: targetModel.id,
        attempts,
      };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const category = classifyOpenRouterError(err);
      const message = err instanceof Error ? err.message : 'OpenRouter failure';

      lastCategory = category;
      lastError =
        err instanceof AppError
          ? err
          : new AppError(message, 502, { code: 'OPENROUTER_ATTEMPT_FAILED' });

      aiModelTracker.recordAttemptFailure(targetModel.id, category, message, {
        isVerification: options.isVerificationTest,
      });
      attempts.push({
        model: targetModel.id,
        succeeded: false,
        durationMs,
        failureCategory: category,
      });
      logOpenRouterAttempt({
        model: targetModel.id,
        attemptIndex: i + 1,
        durationMs,
        succeeded: false,
        failureCategory: category,
      });

      if (i < attemptSequence.length - 1) {
        await delay(retryDelayMs * (i + 1));
      }
    }
  }

  logger.error(
    {
      attemptCount: attempts.length,
      lastFailureCategory: lastCategory,
      modelsAttempted: attempts.map((a) => a.model),
    },
    'All OpenRouter model attempts failed during generation',
  );

  throw new AppError(
    options.failureMessage,
    lastError?.statusCode === 503 ? 503 : 502,
    {
      code:
        lastError?.details &&
        typeof lastError.details === 'object' &&
        'code' in lastError.details
          ? (lastError.details as { code?: string }).code
          : 'OPENROUTER_ALL_MODELS_FAILED',
      lastFailureCategory: lastCategory,
      attempts,
    },
  );
}

/**
 * Generates assessment questions against a single OpenRouter model with graceful fallback
 * if a model rejects `response_format: json_object`.
 */
export async function generateQuestionsViaOpenRouter(
  promptCtx: OpenRouterPromptContext,
  fetchImpl: FetchLike = fetch,
): Promise<{
  candidates: GeneratedQuestionCandidate[];
  usageSummary: string | null;
}> {
  const { parsedJson, usageSummary } = await fetchOpenRouterJsonWithFormatFallback({
    apiKey: promptCtx.apiKey,
    model: promptCtx.model,
    systemPrompt: buildPairlySystemPrompt(promptCtx),
    userPrompt: buildPairlyUserPrompt(promptCtx),
    temperature: promptCtx.temperature,
    timeoutMs: promptCtx.timeoutMs,
    supportsResponseFormat: promptCtx.supportsResponseFormat,
    fetchImpl,
  });

  const validated = openRouterGeneratedPayloadSchema.safeParse(parsedJson);
  if (!validated.success) {
    const issueSummary = validated.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new AppError(
      `OpenRouter generated invalid trilingual question structure: ${issueSummary}`,
      502,
      { code: 'OPENROUTER_SCHEMA_MISMATCH' },
    );
  }

  const candidates: GeneratedQuestionCandidate[] = validated.data.questions.map((q) => ({
    translationsJson: q.translations,
    optionsJson: [...q.options].sort((a, b) => a.displayOrder - b.displayOrder),
    categoryCode:
      typeof q.categoryCode === 'string' && q.categoryCode.trim()
        ? q.categoryCode.trim().toUpperCase()
        : null,
    rationale: q.rationale ?? null,
  }));

  return { candidates, usageSummary };
}

/**
 * Executes OpenRouter assessment question generation across an ordered pool of models,
 * validating entertainment quality and automatically switching models on failures.
 */
export async function generateQuestionsWithFallback(
  promptCtx: Omit<OpenRouterPromptContext, 'model'> & {
    primaryModel?: string;
    preferredModels?: string[];
    disabledModels?: string[];
    autoFallback?: boolean;
    maxRetries?: number;
    retryDelayMs?: number;
    enforceEntertainmentDistribution?: boolean;
    isVerificationTest?: boolean;
  },
  fetchImpl?: FetchLike,
): Promise<{
  candidates: GeneratedQuestionCandidate[];
  usageSummary: string | null;
  model: string;
  qualityReport: QualityValidationReport;
  attempts: FallbackAttemptSummary[];
}> {
  const { result, model, attempts } = await runWithModelFallback(
    {
      primaryModel: promptCtx.primaryModel,
      preferredModels: promptCtx.preferredModels,
      disabledModels: promptCtx.disabledModels,
      autoFallback: promptCtx.autoFallback,
      maxRetries: promptCtx.maxRetries,
      retryDelayMs: promptCtx.retryDelayMs,
      isVerificationTest: promptCtx.isVerificationTest,
      fetchImpl,
      failureMessage:
        'Unable to generate questions right now because AI providers are temporarily busy. Please try again in a moment — your assessment settings and allowance were not charged.',
    },
    async (targetModel, i, actualFetch) => {
      const generated = await generateQuestionsViaOpenRouter(
        {
          ...promptCtx,
          model: targetModel.id,
          supportsResponseFormat: targetModel.supportsResponseFormat,
          regenerationAttempt: (promptCtx.regenerationAttempt ?? 0) + i,
        },
        actualFetch,
      );

      const qualityReport = validateGeneratedBatchQuality(generated.candidates, {
        requestedCount: promptCtx.count,
        expectedOptionsCount: promptCtx.optionsCount,
        avoidQuestions: promptCtx.avoidQuestions,
        enforceEntertainmentDistribution:
          promptCtx.enforceEntertainmentDistribution,
      });

      return {
        candidates: generated.candidates.slice(0, promptCtx.count),
        usageSummary: generated.usageSummary,
        qualityReport,
      };
    },
  );

  return {
    ...result,
    model,
    attempts,
  };
}

/**
 * Generates entertainment-first Pairly Game Content using the shared OpenRouter
 * fallback loop, model health tracker, and game-type quality validation.
 */
export async function generateGameQuestionsWithFallback(
  params: {
    apiKey: string;
    primaryModel?: string;
    preferredModels?: string[];
    disabledModels?: string[];
    autoFallback?: boolean;
    maxRetries?: number;
    timeoutMs?: number;
    retryDelayMs?: number;
    systemInstructions: string;
    restrictions: string;
    gameType: GameType;
    categoryCode: string;
    categoryName: string;
    targetLanguages: Language[];
    count: number;
    focusTopic?: string | null;
    avoidQuestions?: string[];
  },
  fetchImpl?: FetchLike,
): Promise<{
  candidates: GeneratedGameQuestionCandidate[];
  usageSummary: string | null;
  model: string;
  qualityReport: QualityValidationReport;
  attempts: FallbackAttemptSummary[];
}> {
  const { result, model, attempts } = await runWithModelFallback(
    {
      primaryModel: params.primaryModel,
      preferredModels: params.preferredModels,
      disabledModels: params.disabledModels,
      autoFallback: params.autoFallback,
      maxRetries: params.maxRetries,
      retryDelayMs: params.retryDelayMs,
      fetchImpl,
      failureMessage:
        'Unable to generate game questions right now because AI providers are temporarily busy. Please try again shortly.',
    },
    async (targetModel, i, actualFetch) => {
      const promptCtx = {
        gameType: params.gameType,
        categoryCode: params.categoryCode,
        categoryName: params.categoryName,
        targetLanguages: params.targetLanguages,
        count: params.count,
        systemInstructions: params.systemInstructions,
        restrictions: params.restrictions,
        focusTopic: params.focusTopic,
        avoidQuestions: params.avoidQuestions,
        attemptIndex: i,
      };

      const { parsedJson, usageSummary } = await fetchOpenRouterJsonWithFormatFallback({
        apiKey: params.apiKey,
        model: targetModel.id,
        systemPrompt: buildPairlyGameSystemPrompt(promptCtx),
        userPrompt: buildPairlyGameUserPrompt(promptCtx),
        timeoutMs: params.timeoutMs,
        supportsResponseFormat: targetModel.supportsResponseFormat,
        fetchImpl: actualFetch,
      });

      const validated = openRouterGamePayloadSchema.safeParse(parsedJson);
      if (!validated.success) {
        const issueSummary = validated.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
          .join('; ');
        throw new AppError(
          `OpenRouter generated invalid game question structure: ${issueSummary}`,
          502,
          { code: 'OPENROUTER_SCHEMA_MISMATCH' },
        );
      }

      const candidates: GeneratedGameQuestionCandidate[] =
        validated.data.questions.map((item) => ({
          tone: item.tone,
          difficulty: item.difficulty,
          tags: item.tags,
          translations: item.translations,
          choices: item.choices ?? null,
        }));

      const qualityReport = validateGeneratedGameBatchQuality(candidates, {
        gameType: params.gameType,
        targetLanguages: params.targetLanguages,
        requestedCount: params.count,
        avoidQuestions: params.avoidQuestions,
      });

      return {
        candidates: candidates.slice(0, params.count),
        usageSummary,
        qualityReport,
      };
    },
  );

  return {
    ...result,
    model,
    attempts,
  };
}
