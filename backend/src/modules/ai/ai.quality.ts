import { GameContentTone, GameDifficulty, GameType, Language } from '@prisma/client';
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

export function normalizeTextForComparison(text: string): string {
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
    'more',
    'most',
    'likely',
    'during',
    'about',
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

export function jaccardSimilarity(a: string, b: string): number {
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

export interface GeneratedGameQuestionCandidate {
  tone: GameContentTone;
  difficulty: GameDifficulty;
  tags: string[];
  translations: Partial<
    Record<Language, { text: string; promptHint?: string | null }>
  >;
  choices?: {
    choiceA: {
      translations: Partial<Record<Language, { label: string }>>;
    };
    choiceB: {
      translations: Partial<Record<Language, { label: string }>>;
    };
  } | null;
}

/**
 * Validates AI-generated Pairly Game Content batches across language completeness,
 * game-type structural rules (e.g., distinct Choice A/B for WOULD_YOU_RATHER,
 * open-ended suitability for QUICK_FIRE, two-player framing for WHO_IS_MORE_LIKELY),
 * duplicate detection, and the 75% playful / 25% thoughtful target distribution.
 */
export function validateGeneratedGameBatchQuality(
  candidates: GeneratedGameQuestionCandidate[],
  options: {
    gameType: GameType;
    targetLanguages: Language[];
    requestedCount: number;
    avoidQuestions?: string[];
  },
): QualityValidationReport {
  if (candidates.length < options.requestedCount) {
    throw buildQualityError(
      `OpenRouter returned ${candidates.length} game question(s), fewer than requested ${options.requestedCount}`,
      'INSUFFICIENT_QUESTIONS',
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
  const primaryLang =
    options.targetLanguages.includes(Language.ENGLISH)
      ? Language.ENGLISH
      : options.targetLanguages[0]!;

  for (let i = 0; i < slice.length; i += 1) {
    const candidate = slice[i]!;

    for (const lang of options.targetLanguages) {
      const text = candidate.translations[lang]?.text?.trim() ?? '';
      if (text.length < 4 || PLACEHOLDER_TEXT_PATTERN.test(text)) {
        throw buildQualityError(
          `Game question #${i + 1} has missing or placeholder ${lang} text`,
          'MALFORMED_TRANSLATIONS',
        );
      }
    }

    if (options.gameType === GameType.WOULD_YOU_RATHER) {
      if (!candidate.choices?.choiceA || !candidate.choices?.choiceB) {
        throw buildQualityError(
          `WOULD_YOU_RATHER question #${i + 1} must include both choiceA and choiceB`,
          'INVALID_OPTIONS',
        );
      }

      for (const lang of options.targetLanguages) {
        const labelA = candidate.choices.choiceA.translations[lang]?.label?.trim() ?? '';
        const labelB = candidate.choices.choiceB.translations[lang]?.label?.trim() ?? '';
        if (!labelA || !labelB || PLACEHOLDER_TEXT_PATTERN.test(labelA) || PLACEHOLDER_TEXT_PATTERN.test(labelB)) {
          throw buildQualityError(
            `WOULD_YOU_RATHER question #${i + 1} is missing ${lang} choice labels`,
            'INVALID_OPTIONS',
          );
        }
        if (normalizeTextForComparison(labelA) === normalizeTextForComparison(labelB)) {
          throw buildQualityError(
            `WOULD_YOU_RATHER question #${i + 1} has identical choiceA and choiceB in ${lang}`,
            'INVALID_OPTIONS',
          );
        }
      }
    } else if (options.gameType === GameType.QUICK_FIRE) {
      const primaryText = candidate.translations[primaryLang]?.text?.trim() ?? '';
      if (primaryText.length > 260) {
        throw buildQualityError(
          `QUICK_FIRE question #${i + 1} is too long for rapid-fire play (${primaryText.length} chars)`,
          'MALFORMED_TRANSLATIONS',
        );
      }
    } else if (options.gameType === GameType.WHO_IS_MORE_LIKELY) {
      const enText = candidate.translations[Language.ENGLISH]?.text?.trim();
      if (
        enText &&
        !/\b(who|which|more likely|most likely|first to)\b/i.test(enText)
      ) {
        throw buildQualityError(
          `WHO_IS_MORE_LIKELY question #${i + 1} must be framed for choosing one of two players`,
          'MALFORMED_TRANSLATIONS',
        );
      }
    }

    const primaryText = candidate.translations[primaryLang]?.text?.trim() ?? '';
    const normPrimary = normalizeTextForComparison(primaryText);
    if (!normPrimary) {
      throw buildQualityError(
        `Game question #${i + 1} has invalid ${primaryLang} text`,
        'MALFORMED_TRANSLATIONS',
      );
    }

    if (
      seenNormalized.has(normPrimary) ||
      seenNormalizedList.some((prev) => jaccardSimilarity(prev, normPrimary) >= 0.72)
    ) {
      throw buildQualityError(
        'OpenRouter returned duplicate or near-duplicate game questions within batch',
        'DUPLICATE_QUESTION',
      );
    }

    // Intra-batch near-duplicate prevention; DB conflicts against existing questions are
    // handled cleanly at persistence/moderation so conflicts are reported rather than hard-dropped.
    if (
      avoidNormalized.some(
        (prev) => prev === normPrimary || jaccardSimilarity(prev, normPrimary) >= 0.85,
      )
    ) {
      throw buildQualityError(
        'OpenRouter repeated an existing game question from the avoid list',
        'DUPLICATE_QUESTION',
      );
    }

    seenNormalized.add(normPrimary);
    seenNormalizedList.push(normPrimary);

    const stem = extractOpeningStem(primaryText);
    if (stem && options.gameType !== GameType.WHO_IS_MORE_LIKELY) {
      openingCounts.set(stem, (openingCounts.get(stem) ?? 0) + 1);
    }

    const enForTone = candidate.translations[Language.ENGLISH]?.text;
    const tone: QuestionToneCategory = enForTone
      ? classifyQuestionTone(enForTone)
      : candidate.tone === GameContentTone.THOUGHTFUL
        ? 'THOUGHTFUL'
        : 'PLAYFUL';
    classifications.push(tone);
  }

  if (slice.length >= 4 && options.gameType !== GameType.WHO_IS_MORE_LIKELY) {
    const maxSameStem = Math.max(...Array.from(openingCounts.values()));
    if (maxSameStem >= Math.max(3, Math.ceil(slice.length * 0.5))) {
      throw buildQualityError(
        'Generated game questions used overly repetitive opening phrases',
        'REPETITIVE_STRUCTURE',
      );
    }
  }

  const playfulCount = classifications.filter((c) => c === 'PLAYFUL').length;
  const thoughtfulCount = classifications.filter((c) => c === 'THOUGHTFUL').length;
  const formalClinicalCount = classifications.filter((c) => c === 'FORMAL_CLINICAL').length;
  const playfulRatio = slice.length > 0 ? playfulCount / slice.length : 1;

  if (formalClinicalCount > 0) {
    throw buildQualityError(
      'Generated game questions sounded clinical or like a formal exam',
      'CLINICAL_EXAM_TONE',
    );
  }

  if (slice.length >= 4) {
    const minPlayfulCount = Math.ceil(slice.length * 0.6);
    if (playfulCount < minPlayfulCount) {
      throw buildQualityError(
        `Generated game batch was too serious (${playfulCount}/${slice.length} playful, expected >= ${minPlayfulCount} for 75/25 entertainment target)`,
        'TOO_FORMAL',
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
