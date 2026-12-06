import { AssessmentType } from '@prisma/client';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';
import type { AiOptionItem, AiTranslationsMap } from './ai.types';
import { openRouterGeneratedPayloadSchema } from './ai.validation';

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

export type FetchLike = typeof fetch;

function buildSystemPrompt(ctx: OpenRouterPromptContext): string {
  const typeGuidance: Record<AssessmentType, string> = {
    [AssessmentType.PARTNERS]:
      'This assessment is for married or committed partners exploring long-term alignment, household responsibility, communication, and shared life direction.',
    [AssessmentType.GIRLFRIEND_BOYFRIEND]:
      'This assessment is for dating couples exploring compatibility, boundaries, values, communication habits, and future intentions.',
    [AssessmentType.GETTING_TO_KNOW_EACH_OTHER]:
      'This assessment is for early acquaintance where only the invited recipient answers questions so the creator can understand their outlook and values. Keep questions respectful, non-intrusive, and introductory.',
  };

  return [
    'You are an assistant generating structured, culturally respectful relationship compatibility assessment questions for Pairly.',
    typeGuidance[ctx.assessmentType],
    `Admin generation instructions: ${ctx.systemInstructions}`,
    ctx.restrictions
      ? `Admin restrictions (MUST obey strictly): ${ctx.restrictions}`
      : '',
    'Critical rules:',
    '1. Generate every question and every answer option in ALL THREE languages: ENGLISH, AFAN_OROMO, and AMHARIC.',
    '2. Preserve exact meaning, option count, and ordering across ENGLISH, AFAN_OROMO, and AMHARIC without silently changing intent.',
    `3. Each question must have exactly ${ctx.optionsCount} answer options numbered displayOrder 1..${ctx.optionsCount} with optionKey OPT_1..OPT_${ctx.optionsCount}.`,
    '4. NEVER include scoring weights, points, compatibilityPoints, or eligibility rules in the output JSON. Scoring remains strictly admin-controlled.',
    '5. Avoid duplicate or near-identical questions within the same output batch.',
    '6. Output ONLY valid JSON matching: { "questions": [ { "categoryCode": "OPTIONAL_CATEGORY_CODE", "translations": { "ENGLISH": { "text": "...", "helpText": null }, "AFAN_OROMO": { "text": "...", "helpText": null }, "AMHARIC": { "text": "...", "helpText": null } }, "options": [ { "optionKey": "OPT_1", "displayOrder": 1, "translations": { "ENGLISH": { "label": "..." }, "AFAN_OROMO": { "label": "..." }, "AMHARIC": { "label": "..." } } } ], "rationale": "..." } ] }.',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildUserPrompt(ctx: OpenRouterPromptContext): string {
  const sections: string[] = [
    `Generate ${ctx.count} assessment question(s) for assessmentType=${ctx.assessmentType}.`,
  ];

  if (ctx.selectedCategories && ctx.selectedCategories.length > 0) {
    sections.push(
      `Selected question categories (assign each question's categoryCode from this list): ${ctx.selectedCategories
        .map((c) => `${c.code} (${c.nameEn})`)
        .join(', ')}.`,
    );
  }

  if (ctx.religionCombinationCode) {
    sections.push(`Religion pairing context: ${ctx.religionCombinationCode}.`);
  }

  if (ctx.focusTopic) {
    sections.push(`Topic focus: ${ctx.focusTopic}.`);
  }

  if (ctx.participantProfiles.length > 0) {
    sections.push('Saved participant profile context (anonymized personality/values only):');
    for (const p of ctx.participantProfiles) {
      sections.push(
        `- ${p.role}: summary="${p.personalSummary ?? ''}", traits="${p.personalityTraits ?? ''}", values="${p.valuesAndPriorities ?? ''}", expectations="${p.relationshipExpectations ?? ''}"`,
      );
    }
  }

  if (ctx.customInstructions) {
    sections.push(
      `One-off assessment custom instructions (applies only to this batch): ${ctx.customInstructions}`,
    );
  }

  return sections.join('\n');
}

function extractJsonContent(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const candidate = fenceMatch ? fenceMatch[1]! : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    throw new AppError(
      'OpenRouter returned non-JSON content for AI question generation',
      502,
      { code: 'OPENROUTER_INVALID_JSON' },
    );
  }
}

export async function generateQuestionsViaOpenRouter(
  promptCtx: OpenRouterPromptContext,
  fetchImpl: FetchLike = fetch,
): Promise<{
  candidates: GeneratedQuestionCandidate[];
  usageSummary: string | null;
}> {
  const baseUrl = (env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(
    /\/+$/,
    '',
  );
  const endpoint = `${baseUrl}/chat/completions`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${promptCtx.apiKey}`,
        'HTTP-Referer': 'https://pairly.app',
        'X-Title': 'Pairly Assessment Question Generator',
      },
      body: JSON.stringify({
        model: promptCtx.model,
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildSystemPrompt(promptCtx) },
          { role: 'user', content: buildUserPrompt(promptCtx) },
        ],
      }),
    });
  } catch (err) {
    throw new AppError(
      `Failed to contact OpenRouter API: ${err instanceof Error ? err.message : 'Network error'}`,
      502,
      { code: 'OPENROUTER_NETWORK_ERROR' },
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new AppError(
      `OpenRouter request failed with HTTP ${response.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`,
      502,
      { code: 'OPENROUTER_HTTP_ERROR', status: response.status },
    );
  }

  const body = (await response.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  };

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
