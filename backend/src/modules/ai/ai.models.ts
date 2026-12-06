import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../utils/AppError';
import type {
  AiGenerationStatsDto,
  AiModelHealthRecord,
  AiModelMetadataDto,
  AiModelStatusDto,
} from './ai.types';

export type FetchLike = typeof fetch;

export type OpenRouterFailureCategory =
  | 'RATE_LIMIT_429'
  | 'PROVIDER_5XX'
  | 'MODEL_UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'EMPTY_RESPONSE'
  | 'INVALID_JSON'
  | 'SCHEMA_MISMATCH'
  | 'QUALITY_VALIDATION_FAILED';

const NON_TEXT_GENERATION_PATTERN =
  /(embed|rerank|whisper|tts|transcrib|lyria|diffusion|dall-e|imagen|moderation|guard|toolcall)/i;

/**
 * Curated OpenRouter free text-generation models verified against `/api/v1/models`.
 * Ordered for trilingual JSON reliability and entertainment quality, with `openrouter/free`
 * included as a dynamic free-router fallback.
 */
export const CURATED_FREE_TEXT_MODELS: readonly AiModelMetadataDto[] = [
  {
    id: 'particle-ai/particle-1:free',
    name: 'Particle AI: Particle-1 (free)',
    contextLength: 1048576,
    supportsResponseFormat: true,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'baidu/ernie-5.5-flash-preview:free',
    name: 'Baidu: ERNIE-5.5-Flash-Preview (free)',
    contextLength: 1024000,
    supportsResponseFormat: true,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    name: 'NVIDIA: Nemotron 3 Ultra (free)',
    contextLength: 1000000,
    supportsResponseFormat: false,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'openrouter/free',
    name: 'OpenRouter Free Models Router',
    contextLength: 200000,
    supportsResponseFormat: true,
    isCurated: true,
    isFree: true,
    isRouter: true,
  },
  {
    id: 'google/gemma-4-31b-it:free',
    name: 'Google: Gemma 4 31B (free)',
    contextLength: 262144,
    supportsResponseFormat: true,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'google/gemma-4-26b-a4b-it:free',
    name: 'Google: Gemma 4 26B A4B (free)',
    contextLength: 262144,
    supportsResponseFormat: true,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    name: 'NVIDIA: Nemotron 3.5 Lightning (free)',
    contextLength: 1000000,
    supportsResponseFormat: false,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'nvidia/nemotron-3.5-super-vl:free',
    name: 'NVIDIA: Nemotron 3.5 Super VL (free)',
    contextLength: 1000000,
    supportsResponseFormat: true,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    name: 'NVIDIA: Nemotron 3 Nano Omni (free)',
    contextLength: 256000,
    supportsResponseFormat: false,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
  {
    id: 'recursive/flint-v1.1:free',
    name: 'Recursive: Flint 1.1 (free)',
    contextLength: 262144,
    supportsResponseFormat: true,
    isCurated: true,
    isFree: true,
    isRouter: false,
  },
];

export const DEFAULT_PREFERRED_MODELS: readonly string[] =
  CURATED_FREE_TEXT_MODELS.map((m) => m.id);

export const DEFAULT_GENERATION_TIMEOUT_MS = 35_000;
export const DEFAULT_MAX_RETRIES = 4;

interface OpenRouterRawModel {
  id?: unknown;
  name?: unknown;
  context_length?: unknown;
  pricing?: {
    prompt?: unknown;
    completion?: unknown;
  };
  architecture?: {
    modality?: unknown;
    input_modalities?: unknown;
    output_modalities?: unknown;
  };
  supported_parameters?: unknown;
}

function isZeroPrice(value: unknown): boolean {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value === 0;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed === 0;
  }
  return false;
}

/**
 * Determines whether an OpenRouter `/api/v1/models` catalogue item is a
 * zero-price text-generation model compatible with chat completions.
 */
export function isEligibleFreeTextModel(raw: OpenRouterRawModel): boolean {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!id || id.startsWith('~') || id.startsWith('stealth/')) {
    return false;
  }

  if (NON_TEXT_GENERATION_PATTERN.test(id) || NON_TEXT_GENERATION_PATTERN.test(name)) {
    return false;
  }

  if (!isZeroPrice(raw.pricing?.prompt) || !isZeroPrice(raw.pricing?.completion)) {
    return false;
  }

  const inputModalities = Array.isArray(raw.architecture?.input_modalities)
    ? raw.architecture.input_modalities.map(String)
    : [];
  const outputModalities = Array.isArray(raw.architecture?.output_modalities)
    ? raw.architecture.output_modalities.map(String)
    : [];
  const modality =
    typeof raw.architecture?.modality === 'string' ? raw.architecture.modality : '';

  const acceptsTextInput =
    inputModalities.includes('text') || modality.includes('text');
  const outputsTextOnly =
    outputModalities.length > 0
      ? outputModalities.includes('text') &&
        !outputModalities.includes('audio') &&
        !outputModalities.includes('image')
      : modality.endsWith('->text');

  if (!acceptsTextInput || !outputsTextOnly) {
    return false;
  }

  const supportedParams = Array.isArray(raw.supported_parameters)
    ? raw.supported_parameters.map(String)
    : [];

  if (id === 'openrouter/free') {
    return true;
  }

  return (
    supportedParams.includes('temperature') ||
    supportedParams.includes('max_tokens') ||
    supportedParams.includes('response_format')
  );
}

/**
 * Fetches currently available free text-generation models from OpenRouter `/api/v1/models`.
 */
export async function fetchOpenRouterFreeTextModels(
  fetchImpl: FetchLike = fetch,
  timeoutMs: number = 15_000,
): Promise<AiModelMetadataDto[]> {
  const baseUrl = (env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(
    /\/+$/,
    '',
  );
  const endpoint = `${baseUrl}/models`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  } catch (err) {
    throw new AppError(
      `Failed to fetch OpenRouter models catalogue: ${err instanceof Error ? err.message : 'Network error'}`,
      502,
      { code: 'OPENROUTER_CATALOGUE_FETCH_FAILED' },
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new AppError(
      `OpenRouter models endpoint returned HTTP ${response.status}`,
      502,
      { code: 'OPENROUTER_CATALOGUE_HTTP_ERROR', status: response.status },
    );
  }

  const payload = (await response.json()) as { data?: OpenRouterRawModel[] };
  const rawList = Array.isArray(payload.data) ? payload.data : [];
  const curatedIds = new Set(CURATED_FREE_TEXT_MODELS.map((m) => m.id));
  const nowIso = new Date().toISOString();

  const discovered: AiModelMetadataDto[] = [];
  for (const item of rawList) {
    if (!isEligibleFreeTextModel(item)) {
      continue;
    }
    const id = String(item.id).trim();
    const supportedParams = Array.isArray(item.supported_parameters)
      ? item.supported_parameters.map(String)
      : [];
    discovered.push({
      id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : id,
      contextLength:
        typeof item.context_length === 'number' && item.context_length > 0
          ? item.context_length
          : null,
      supportsResponseFormat: supportedParams.includes('response_format'),
      isCurated: curatedIds.has(id),
      isFree: true,
      isRouter: id === 'openrouter/free',
      discoveredAt: nowIso,
    });
  }

  return discovered;
}

/**
 * Computes cooldown duration in milliseconds based on failure category and streak.
 */
export function computeCooldownMs(
  category: OpenRouterFailureCategory,
  consecutiveFailures: number,
): number {
  const factor = Math.min(4, Math.max(1, consecutiveFailures));
  switch (category) {
    case 'MODEL_UNAVAILABLE':
      return 15 * 60_000;
    case 'RATE_LIMIT_429':
      return 60_000 * factor;
    case 'PROVIDER_5XX':
    case 'TIMEOUT':
    case 'NETWORK_ERROR':
      return 90_000 * factor;
    case 'EMPTY_RESPONSE':
    case 'INVALID_JSON':
    case 'SCHEMA_MISMATCH':
    case 'QUALITY_VALIDATION_FAILED':
      return 45_000 * factor;
    default:
      return 60_000;
  }
}

class InMemoryAiModelTracker {
  private healthByModel = new Map<string, AiModelHealthRecord>();
  private stats: AiGenerationStatsDto = {
    totalAttempts: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    fallbackSwitches: 0,
    lastSuccessfulModel: null,
    lastRunAt: null,
    recentFailureCategories: {},
  };

  hydrate(
    healthRecords: Record<string, AiModelHealthRecord> | undefined,
    stats: Partial<AiGenerationStatsDto> | undefined,
  ): void {
    if (healthRecords) {
      for (const [modelId, rec] of Object.entries(healthRecords)) {
        const existing = this.healthByModel.get(modelId);
        if (!existing) {
          this.healthByModel.set(modelId, { ...rec });
        }
      }
    }
    if (stats && this.stats.totalAttempts === 0) {
      this.stats = {
        totalAttempts: stats.totalAttempts ?? 0,
        totalSuccesses: stats.totalSuccesses ?? 0,
        totalFailures: stats.totalFailures ?? 0,
        fallbackSwitches: stats.fallbackSwitches ?? 0,
        lastSuccessfulModel: stats.lastSuccessfulModel ?? null,
        lastRunAt: stats.lastRunAt ?? null,
        recentFailureCategories: { ...(stats.recentFailureCategories ?? {}) },
      };
    }
  }

  getHealth(modelId: string): AiModelHealthRecord {
    return (
      this.healthByModel.get(modelId) ?? {
        successCount: 0,
        failureCount: 0,
        consecutiveFailures: 0,
        lastSuccessAt: null,
        lastFailureAt: null,
        lastError: null,
        lastFailureCategory: null,
        cooldownUntil: null,
        avgLatencyMs: null,
        lastVerifiedAt: null,
        lastVerifiedOk: null,
      }
    );
  }

  isInCooldown(modelId: string, nowMs: number = Date.now()): boolean {
    const rec = this.healthByModel.get(modelId);
    if (!rec?.cooldownUntil) {
      return false;
    }
    const until = Date.parse(rec.cooldownUntil);
    return Number.isFinite(until) && until > nowMs;
  }

  recordAttemptSuccess(
    modelId: string,
    durationMs: number,
    options?: { isVerification?: boolean; fallbackCount?: number },
  ): void {
    const prev = this.getHealth(modelId);
    const nextSuccessCount = prev.successCount + 1;
    const prevAvg = prev.avgLatencyMs ?? durationMs;
    const nextAvg = Math.round(
      (prevAvg * prev.successCount + durationMs) / nextSuccessCount,
    );
    const nowIso = new Date().toISOString();

    this.healthByModel.set(modelId, {
      ...prev,
      successCount: nextSuccessCount,
      consecutiveFailures: 0,
      lastSuccessAt: nowIso,
      lastError: null,
      lastFailureCategory: null,
      cooldownUntil: null,
      avgLatencyMs: nextAvg,
      lastVerifiedAt: options?.isVerification ? nowIso : prev.lastVerifiedAt,
      lastVerifiedOk: options?.isVerification ? true : prev.lastVerifiedOk,
    });

    if (!options?.isVerification) {
      this.stats.totalAttempts += 1;
      this.stats.totalSuccesses += 1;
      this.stats.fallbackSwitches += options?.fallbackCount ?? 0;
      this.stats.lastSuccessfulModel = modelId;
      this.stats.lastRunAt = nowIso;
    }
  }

  recordAttemptFailure(
    modelId: string,
    category: OpenRouterFailureCategory,
    errorMessage: string,
    options?: { isVerification?: boolean },
  ): void {
    const prev = this.getHealth(modelId);
    const consecutiveFailures = prev.consecutiveFailures + 1;
    const cooldownMs = computeCooldownMs(category, consecutiveFailures);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    this.healthByModel.set(modelId, {
      ...prev,
      failureCount: prev.failureCount + 1,
      consecutiveFailures,
      lastFailureAt: nowIso,
      lastError: errorMessage.slice(0, 250),
      lastFailureCategory: category,
      cooldownUntil: new Date(nowMs + cooldownMs).toISOString(),
      lastVerifiedAt: options?.isVerification ? nowIso : prev.lastVerifiedAt,
      lastVerifiedOk: options?.isVerification ? false : prev.lastVerifiedOk,
    });

    if (!options?.isVerification) {
      this.stats.totalAttempts += 1;
      this.stats.totalFailures += 1;
      this.stats.lastRunAt = nowIso;
      this.stats.recentFailureCategories[category] =
        (this.stats.recentFailureCategories[category] ?? 0) + 1;
    }
  }

  exportHealthSnapshot(): Record<string, AiModelHealthRecord> {
    return Object.fromEntries(this.healthByModel.entries());
  }

  getStats(): AiGenerationStatsDto {
    return {
      ...this.stats,
      recentFailureCategories: { ...this.stats.recentFailureCategories },
    };
  }

  resetForTesting(): void {
    this.healthByModel.clear();
    this.stats = {
      totalAttempts: 0,
      totalSuccesses: 0,
      totalFailures: 0,
      fallbackSwitches: 0,
      lastSuccessfulModel: null,
      lastRunAt: null,
      recentFailureCategories: {},
    };
  }
}

export const aiModelTracker = new InMemoryAiModelTracker();

/**
 * Builds the ordered list of candidate model IDs for a generation attempt:
 * enabled preferred models (healthy first, then cooled-down fallbacks if needed)
 * followed by enabled curated/discovered free models.
 */
export function buildOrderedCandidateModels(params: {
  primaryModel?: string;
  preferredModels?: string[];
  disabledModels?: string[];
  discoveredModels?: AiModelMetadataDto[];
  autoFallback?: boolean;
  nowMs?: number;
}): AiModelMetadataDto[] {
  const disabledSet = new Set(params.disabledModels ?? []);
  const catalogById = new Map<string, AiModelMetadataDto>();

  for (const curated of CURATED_FREE_TEXT_MODELS) {
    catalogById.set(curated.id, curated);
  }
  for (const discovered of params.discoveredModels ?? []) {
    catalogById.set(discovered.id, discovered);
  }

  const orderedIds: string[] = [];
  const pushUnique = (id: string | undefined) => {
    const trimmed = id?.trim();
    if (!trimmed || disabledSet.has(trimmed) || orderedIds.includes(trimmed)) {
      return;
    }
    orderedIds.push(trimmed);
  };

  pushUnique(params.primaryModel);
  if (params.autoFallback !== false) {
    for (const id of params.preferredModels ?? []) {
      pushUnique(id);
    }
    for (const curated of CURATED_FREE_TEXT_MODELS) {
      pushUnique(curated.id);
    }
    for (const discovered of params.discoveredModels ?? []) {
      pushUnique(discovered.id);
    }
  }

  // Fallback if primaryModel itself was disabled or empty
  if (orderedIds.length === 0) {
    for (const curated of CURATED_FREE_TEXT_MODELS) {
      if (!disabledSet.has(curated.id)) {
        orderedIds.push(curated.id);
      }
    }
  }

  const nowMs = params.nowMs ?? Date.now();
  const metadataList = orderedIds.map(
    (id): AiModelMetadataDto =>
      catalogById.get(id) ?? {
        id,
        name: id,
        contextLength: null,
        supportsResponseFormat: false,
        isCurated: false,
        isFree: id.endsWith(':free') || id === 'openrouter/free',
        isRouter: id === 'openrouter/free',
      },
  );

  const healthy = metadataList.filter((m) => !aiModelTracker.isInCooldown(m.id, nowMs));
  const cooledDown = metadataList.filter((m) =>
    aiModelTracker.isInCooldown(m.id, nowMs),
  );

  // Try healthy models first; keep cooled-down ones at the end in case all healthy fail
  return [...healthy, ...cooledDown];
}

/**
 * Merges curated models, discovered models, preferred order, disabled flags, and
 * health metrics into the public DTO list returned to Admin Dashboard APIs.
 */
export function buildPublicModelStatuses(params: {
  preferredModels: string[];
  disabledModels: string[];
  discoveredModels?: AiModelMetadataDto[];
}): AiModelStatusDto[] {
  const disabledSet = new Set(params.disabledModels);
  const catalogById = new Map<string, AiModelMetadataDto>();

  for (const m of CURATED_FREE_TEXT_MODELS) {
    catalogById.set(m.id, m);
  }
  for (const m of params.discoveredModels ?? []) {
    catalogById.set(m.id, m);
  }
  for (const id of params.preferredModels) {
    if (!catalogById.has(id)) {
      catalogById.set(id, {
        id,
        name: id,
        contextLength: null,
        supportsResponseFormat: false,
        isCurated: false,
        isFree: id.endsWith(':free') || id === 'openrouter/free',
        isRouter: id === 'openrouter/free',
      });
    }
  }

  const seen = new Set<string>();
  const ordered: AiModelMetadataDto[] = [];
  for (const id of params.preferredModels) {
    const item = catalogById.get(id);
    if (item && !seen.has(id)) {
      seen.add(id);
      ordered.push(item);
    }
  }
  for (const item of catalogById.values()) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      ordered.push(item);
    }
  }

  const nowMs = Date.now();
  return ordered.map((meta, index) => {
    const health = aiModelTracker.getHealth(meta.id);
    return {
      ...meta,
      priorityOrder: index + 1,
      enabled: !disabledSet.has(meta.id),
      inCooldown: aiModelTracker.isInCooldown(meta.id, nowMs),
      health,
    };
  });
}

export function logOpenRouterAttempt(details: {
  model: string;
  attemptIndex: number;
  durationMs: number;
  succeeded: boolean;
  failureCategory?: OpenRouterFailureCategory;
}): void {
  if (details.succeeded) {
    logger.info(
      {
        model: details.model,
        attemptIndex: details.attemptIndex,
        durationMs: details.durationMs,
      },
      'OpenRouter question generation attempt succeeded',
    );
  } else {
    logger.warn(
      {
        model: details.model,
        attemptIndex: details.attemptIndex,
        durationMs: details.durationMs,
        failureCategory: details.failureCategory,
      },
      'OpenRouter question generation attempt failed; switching if fallback available',
    );
  }
}
