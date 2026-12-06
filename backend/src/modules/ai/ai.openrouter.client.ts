import { AssessmentType } from '@prisma/client';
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
  buildPairlySystemPrompt,
  buildPairlyUserPrompt,
} from './ai.prompts';
import {
  validateGeneratedBatchQuality,
  type QualityValidationReport,
} from './ai.quality';
import type { AiOptionItem, AiTranslationsMap } from './ai.types';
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

async function callOpenRouterCompletions(
  promptCtx: OpenRouterPromptContext,
  fetchImpl: FetchLike,
  useResponseFormat: boolean,
): Promise<{
  candidates: GeneratedQuestionCandidate[];
  usageSummary: string | null;
}> {
  const baseUrl = (env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(
    /\/+$/,
    '',
  );
  const endpoint = `${baseUrl}/chat/completions`;
  const timeoutMs = promptCtx.timeoutMs ?? DEFAULT_GENERATION_TIMEOUT_MS;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  const requestBody: Record<string, unknown> = {
    model: promptCtx.model,
    temperature: promptCtx.temperature ?? 0.85,
    messages: [
      { role: 'system', content: buildPairlySystemPrompt(promptCtx) },
      { role: 'user', content: buildPairlyUserPrompt(promptCtx) },
    ],
  };
  if (useResponseFormat) {
    requestBody.response_format = { type: 'json_object' };
  }

  let body: {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${promptCtx.apiKey}`,
        'HTTP-Referer': 'https://pairly.app',
        'X-Title': 'Pairly Assessment Question Generator',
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

  const usageSummary = body.usage
    ? `prompt=${body.usage.prompt_tokens ?? 0},completion=${body.usage.completion_tokens ?? 0},total=${body.usage.total_tokens ?? 0}`
    : null;

  return { candidates, usageSummary };
}

/**
 * Generates questions against a single OpenRouter model with graceful fallback
 * if a model rejects `response_format: json_object`.
 */
export async function generateQuestionsViaOpenRouter(
  promptCtx: OpenRouterPromptContext,
  fetchImpl: FetchLike = fetch,
): Promise<{
  candidates: GeneratedQuestionCandidate[];
  usageSummary: string | null;
}> {
  const preferResponseFormat = promptCtx.supportsResponseFormat ?? true;

  try {
    return await callOpenRouterCompletions(
      promptCtx,
      fetchImpl,
      preferResponseFormat,
    );
  } catch (err) {
    const isUnsupportedResponseFormat =
      preferResponseFormat &&
      err instanceof AppError &&
      (err.details as { status?: number } | undefined)?.status === 400 &&
      /response_format|json_object|structured/i.test(err.message);

    if (isUnsupportedResponseFormat) {
      return callOpenRouterCompletions(promptCtx, fetchImpl, false);
    }
    throw err;
  }
}

/**
 * Executes OpenRouter question generation across an ordered pool of models,
 * validating entertainment quality and automatically switching models on errors,
 * rate limits, timeouts, malformed JSON, or low-quality output.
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
  const actualFetch = fetchImpl ?? fetch;
  const maxAttempts = Math.max(1, Math.min(10, promptCtx.maxRetries ?? DEFAULT_MAX_RETRIES));
  const candidatePool = buildOrderedCandidateModels({
    primaryModel: promptCtx.primaryModel,
    preferredModels: promptCtx.preferredModels,
    disabledModels: promptCtx.disabledModels,
    autoFallback: promptCtx.autoFallback,
  });

  if (candidatePool.length === 0) {
    throw new AppError(
      'No enabled AI question-generation models are available. Please try again later.',
      503,
      { code: 'OPENROUTER_NO_ELIGIBLE_MODELS' },
    );
  }

  const modelsToTry =
    promptCtx.autoFallback === false
      ? candidatePool.slice(0, 1)
      : candidatePool.slice(0, Math.max(maxAttempts, 1));

  // If only 1 model is permitted, allow bounded retries on that single model
  const attemptSequence =
    modelsToTry.length === 1 && maxAttempts > 1 && promptCtx.autoFallback !== false
      ? Array.from({ length: maxAttempts }, () => modelsToTry[0]!)
      : modelsToTry.slice(0, maxAttempts);

  const attempts: FallbackAttemptSummary[] = [];
  let lastError: AppError | null = null;
  let lastCategory: OpenRouterFailureCategory = 'NETWORK_ERROR';
  const defaultDelayMs = fetchImpl ? 0 : 250;
  const retryDelayMs = promptCtx.retryDelayMs ?? defaultDelayMs;

  for (let i = 0; i < attemptSequence.length; i += 1) {
    const targetModel = attemptSequence[i]!;
    const startedAt = Date.now();

    try {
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

      const durationMs = Date.now() - startedAt;
      aiModelTracker.recordAttemptSuccess(targetModel.id, durationMs, {
        isVerification: promptCtx.isVerificationTest,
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
        candidates: generated.candidates.slice(0, promptCtx.count),
        usageSummary: generated.usageSummary,
        model: targetModel.id,
        qualityReport,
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
        isVerification: promptCtx.isVerificationTest,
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
    'All OpenRouter model attempts failed during question generation',
  );

  throw new AppError(
    'Unable to generate questions right now because AI providers are temporarily busy. Please try again in a moment — your assessment settings and allowance were not charged.',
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
