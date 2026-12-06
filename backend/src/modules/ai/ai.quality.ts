import { Language } from '@prisma/client';
import { AppError } from '../../utils/AppError';
import type { GeneratedQuestionCandidate } from './ai.openrouter.client';

export type QuestionToneCategory = 'PLAYFUL' | 'THOUGHTFUL' | 'FORMAL_CLINICAL';

export type QualityFailureCategory =
  | 'INSUFFICIENT_QUESTIONS'
  | 'INVALID_OPTIONS'
  | 'MALFORMED_TRANSLATIONS'
  | 'DUPLICATE_QUESTION'
  | 'REPETITIVE_STRUCTURE'
  | 'CLINICAL_EXAM_TONE'
  | 'TOO_FORMAL';

export interface QualityValidationReport {
  total: number;
  playfulCount: number;
  thoughtfulCount: number;
  formalClinicalCount: number;
  playfulRatio: number;
  classifications: QuestionToneCategory[];
}

const CLINICAL_EXAM_PATTERNS: RegExp[] = [
  /\bconflict resolution strategy\b/i,
  /\bemotional attachment style\b/i,
  /\btherapeutic\b/i,
  /\btherapy session\b/i,
  /\bmarital counseling\b/i,
  /\bpsychological evaluation\b/i,
  /\bcompatibility examination\b/i,
  /\bassessment rubric\b/i,
  /\bclinical interview\b/i,
  /\bfinancial governance\b/i,
];

const PLAYFUL_CUE_PATTERNS: RegExp[] = [
  /\b(if we|if i|if you|imagine|suppose|pretend|superpower|robot|arrested|stole|steal|embarrass|panic|alien|zombie|supermarket|cooking competition|dance battle|blamed|dog|cat|karaoke|lottery|stranded|island|time travel|meme|prank|conspiracy|ridiculous|stupid|weird|silly|absurd|chaos|chaotic|snack|pizza|coffee|ice cream|midnight|browser history|switched phones|swap|dare|bet|who would|which of us|be honest|pick one|dramatic|snore|dance|sing|cook|burnt|secret talent|weirdest|funniest|guilty pleasure|celebrity|movie|villain|hero|ghost)\b/i,
];

const THOUGHTFUL_CUE_PATTERNS: RegExp[] = [
  /\b(small thing|improve your day|when you['’]?re upset|upset|stressed|comfort|listens?|understood|explain|grateful|proud|peace|calm|respect|support|encourag|listen|kindness|values?|priorit|expectation|trust|honesty|faith|prayer|family tradition|budget|finances?|parenting|marriage|long[- ]term|future|boundaries|disagreement|resolve|communication)\b/i,
];

const PLACEHOLDER_TEXT_PATTERN =
  /^(todo|tbd|n\/a|placeholder|question\s*\d*|\.{2,}|\?+)$/i;

function normalizeTextForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’"`]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeNormalized(normalized: string): Set<string> {
  const stopWords = new Set([
    'the',
    'a',
    'an',
    'and',
    'or',
    'to',
    'of',
    'in',
    'on',
    'for',
    'with',
    'is',
    'are',
    'was',
    'were',
    'be',
    'would',
    'you',
    'your',
    'we',
    'our',
    'i',
    'me',
    'my',
    'do',
    'did',
    'got',
    'what',
    'who',
    'which',
    'how',
    'when',
    'where',
    'why',
    'if',
  ]);
  const tokens = normalized
    .split(' ')
    .filter((token) => token.length > 2 && !stopWords.has(token))
    .map((token) => {
      if (token.length >= 5 && token.endsWith('ing')) return token.slice(0, -3);
      if (token.length >= 5 && token.endsWith('ed')) return token.slice(0, -2);
      if (token.length >= 5 && token.endsWith('s')) return token.slice(0, -1);
      return token;
    });
  return new Set(tokens);
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenizeNormalized(a);
  const setB = tokenizeNormalized(b);
  if (setA.size === 0 || setB.size === 0) {
    return a === b ? 1 : 0;
  }

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function extractOpeningStem(text: string): string {
  const words = normalizeTextForComparison(text).split(' ').filter(Boolean);
  return words.slice(0, 2).join(' ');
}

/**
 * Classifies a generated question as PLAYFUL, THOUGHTFUL, or FORMAL_CLINICAL
 * using lightweight deterministic heuristics on English prompt + rationale.
 */
export function classifyQuestionTone(
  englishText: string,
  rationale?: string | null,
): QuestionToneCategory {
  const combined = `${englishText} ${rationale ?? ''}`;

  if (CLINICAL_EXAM_PATTERNS.some((pattern) => pattern.test(combined))) {
    return 'FORMAL_CLINICAL';
  }

  const hasPlayfulCue = PLAYFUL_CUE_PATTERNS.some((pattern) =>
    pattern.test(combined),
  );
  if (hasPlayfulCue) {
    return 'PLAYFUL';
  }

  const hasThoughtfulCue = THOUGHTFUL_CUE_PATTERNS.some((pattern) =>
    pattern.test(combined),
  );
  if (hasThoughtfulCue) {
    return 'THOUGHTFUL';
  }

  // Conversational, quirky, non-clinical questions without solemn cues lean playful/light
  return 'PLAYFUL';
}

function buildQualityError(
  message: string,
  category: QualityFailureCategory,
  details?: Record<string, unknown>,
): AppError {
  return new AppError(message, 502, {
    code: 'OPENROUTER_QUALITY_REJECTED',
    category,
    ...details,
  });
}

/**
 * Validates question structure, option integrity, duplicates, repetitive stems,
 * and Pairly's 70-80% playful vs 20-30% thoughtful target distribution.
 */
export function validateGeneratedBatchQuality(
  candidates: GeneratedQuestionCandidate[],
  options: {
    requestedCount: number;
    expectedOptionsCount?: number;
    avoidQuestions?: string[];
    enforceEntertainmentDistribution?: boolean;
  },
): QualityValidationReport {
  if (candidates.length < options.requestedCount) {
    throw buildQualityError(
      `OpenRouter returned ${candidates.length} question(s), fewer than requested ${options.requestedCount}`,
      'INSUFFICIENT_QUESTIONS',
      {
        returnedCount: candidates.length,
        requestedCount: options.requestedCount,
      },
    );
  }

  const slice = candidates.slice(0, options.requestedCount);
  const seenNormalized = new Set<string>();
  const seenNormalizedList: string[] = [];
  const avoidNormalized = (options.avoidQuestions ?? [])
    .map(normalizeTextForComparison)
    .filter(Boolean);
  const openingCounts = new Map<string, number>();
  const classifications: QuestionToneCategory[] = [];

  for (let i = 0; i < slice.length; i += 1) {
    const candidate = slice[i]!;

    for (const lang of [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC]) {
      const text = candidate.translationsJson[lang]?.text?.trim() ?? '';
      if (text.length < 2 || PLACEHOLDER_TEXT_PATTERN.test(text)) {
        throw buildQualityError(
          `Generated question #${i + 1} has empty or placeholder ${lang} text`,
          'MALFORMED_TRANSLATIONS',
        );
      }
    }

    if (
      options.expectedOptionsCount &&
      candidate.optionsJson.length !== options.expectedOptionsCount
    ) {
      throw buildQualityError(
        `Generated question #${i + 1} returned ${candidate.optionsJson.length} options instead of expected ${options.expectedOptionsCount}`,
        'INVALID_OPTIONS',
      );
    }

    for (const lang of [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC]) {
      const seenOptionLabels = new Set<string>();
      for (const opt of candidate.optionsJson) {
        const label = normalizeTextForComparison(
          opt.translations[lang]?.label ?? '',
        );
        if (!label) {
          throw buildQualityError(
            `Generated question #${i + 1} has an empty ${lang} answer option`,
            'INVALID_OPTIONS',
          );
        }
        if (seenOptionLabels.has(label)) {
          throw buildQualityError(
            `Generated question #${i + 1} has duplicate ${lang} answer options`,
            'INVALID_OPTIONS',
          );
        }
        seenOptionLabels.add(label);
      }
    }

    const normEn = normalizeTextForComparison(candidate.translationsJson.ENGLISH.text);
    if (!normEn) {
      throw buildQualityError(
        `Generated question #${i + 1} has empty English text`,
        'MALFORMED_TRANSLATIONS',
      );
    }

    if (
      seenNormalized.has(normEn) ||
      seenNormalizedList.some((prev) => jaccardSimilarity(prev, normEn) >= 0.78)
    ) {
      throw buildQualityError(
        'OpenRouter returned duplicate or near-duplicate questions within the same batch',
        'DUPLICATE_QUESTION',
      );
    }

    if (
      avoidNormalized.some(
        (prev) => prev === normEn || jaccardSimilarity(prev, normEn) >= 0.75,
      )
    ) {
      throw buildQualityError(
        'OpenRouter repeated or closely paraphrased a previous question',
        'DUPLICATE_QUESTION',
      );
    }

    seenNormalized.add(normEn);
    seenNormalizedList.push(normEn);

    const stem = extractOpeningStem(candidate.translationsJson.ENGLISH.text);
    if (stem) {
      openingCounts.set(stem, (openingCounts.get(stem) ?? 0) + 1);
    }

    const tone = classifyQuestionTone(
      candidate.translationsJson.ENGLISH.text,
      candidate.rationale,
    );
    classifications.push(tone);
  }

  // Prevent repetitive stems like 5+ "What if ..." questions in multi-question batches
  if (slice.length >= 4) {
    const maxSameStem = Math.max(...Array.from(openingCounts.values()));
    const repetitiveThreshold = Math.max(3, Math.ceil(slice.length * 0.5));
    if (maxSameStem >= repetitiveThreshold) {
      throw buildQualityError(
        'Generated questions used overly repetitive opening phrases',
        'REPETITIVE_STRUCTURE',
        { maxSameStem, total: slice.length },
      );
    }
  }

  const playfulCount = classifications.filter((c) => c === 'PLAYFUL').length;
  const thoughtfulCount = classifications.filter((c) => c === 'THOUGHTFUL').length;
  const formalClinicalCount = classifications.filter(
    (c) => c === 'FORMAL_CLINICAL',
  ).length;
  const playfulRatio = slice.length > 0 ? playfulCount / slice.length : 1;

  if (formalClinicalCount > 0) {
    throw buildQualityError(
      'Generated questions sounded overly clinical or like a formal exam',
      'CLINICAL_EXAM_TONE',
      { formalClinicalCount, total: slice.length },
    );
  }

  // Enforce 70-80% playful / 20-30% thoughtful target on batches of 4+ questions
  const shouldEnforceDistribution =
    options.enforceEntertainmentDistribution ?? slice.length >= 4;
  if (shouldEnforceDistribution && slice.length >= 4) {
    const minPlayfulCount = Math.ceil(slice.length * 0.6);
    if (playfulCount < minPlayfulCount) {
      throw buildQualityError(
        `Generated batch was too formal (${playfulCount}/${slice.length} playful, expected >= ${minPlayfulCount} for 70-80% entertainment target)`,
        'TOO_FORMAL',
        { playfulCount, thoughtfulCount, total: slice.length },
      );
    }
  }

  return {
    total: slice.length,
    playfulCount,
    thoughtfulCount,
    formalClinicalCount,
    playfulRatio,
    classifications,
  };
}
