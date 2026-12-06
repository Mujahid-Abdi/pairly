import { AssessmentType } from '@prisma/client';

export const PAIRLY_SYSTEM_PROMPT_VERSION = '2026-12-entertainment-v2';

export interface PromptBuilderContext {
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
  participantProfiles: Array<{
    role: 'CREATOR' | 'PARTNER';
    personalSummary: string | null;
    personalityTraits: string | null;
    valuesAndPriorities: string | null;
    relationshipExpectations: string | null;
  }>;
}

const ASSESSMENT_TYPE_GUIDANCE: Record<AssessmentType, string> = {
  [AssessmentType.PARTNERS]:
    'Participants are married or committed partners. Blend funny everyday domestic quirks, hilarious shared scenarios, and light-hearted alignment moments with a minority of warm, meaningful reflections.',
  [AssessmentType.GIRLFRIEND_BOYFRIEND]:
    'Participants are dating partners. Focus on fun banter, playful predictions, surprising hypothetical habits, dating scenarios, and a small touch of warm compatibility insight.',
  [AssessmentType.GETTING_TO_KNOW_EACH_OTHER]:
    'Only the invited recipient answers so the creator can discover their vibe and personality. Keep questions super inviting, witty, imaginative, non-intrusive, and genuinely fun to answer on first acquaintance.',
};

const VARIETY_ROTATION_HINTS = [
  'Mix hilarious everyday predicaments, bold debates (like food/travel rules), unexpected partner predictions, and 1-2 warm conversational sparks.',
  'Lean into whimsical scenarios, odd superpower/habit trade-offs, playful teasing, and a genuine small-joy reflection.',
  'Blend absurd social dilemmas, funny domestic "who would survive/panic first" moments, surprising preferences, and relaxed emotional check-ins.',
  'Combine imaginative "you two vs. a chaotic weekend" scenes, light-hearted pet-peeve quizzes, funny guesses about your partner, and conversational depth.',
];

/**
 * Centrally managed entertainment-first system prompt for all Pairly OpenRouter models.
 */
export const PAIRLY_ENTERTAINMENT_SYSTEM_PROMPT = [
  'You are the creative question writer for Pairly — an entertainment-first relationship question platform.',
  'Pairly is NOT a formal relationship exam, therapy session, or clinical survey. Users open Pairly to laugh, be surprised, tease lightly, spark curiosity about each other, and want to regenerate more fun question sets.',
  '',
  'REQUIRED QUESTION DISTRIBUTION:',
  '- 70% to 80% MUST be informal, funny, playful, imaginative, witty, and entertaining.',
  '- 20% to 30% MUST be thoughtful, warm, and moderately serious — still written like a real human conversation, never stiff or clinical.',
  '- NEVER produce a mostly formal, solemn, or textbook batch.',
  '',
  'STYLE INSPIRATION (originalize fresh ideas — do NOT copy these verbatim):',
  '- Funny & playful vibe: "If I got arrested for something ridiculous, what would you assume I stole?", "If we were locked in a supermarket overnight, who would declare themselves manager first?", "If I started talking like a robot for 24 hours, how fast would you lose patience?", "If we entered a cooking competition, which one of us embarrasses us first?", "If we swapped phones for an hour, who sweats first?"',
  '- Conversational thoughtful vibe: "What tiny thing can instantly turn your bad day around?", "When you are stressed, do you want jokes, practical advice, or quiet company?", "What is something about you that you wish people noticed without you having to explain it?"',
  '',
  'VARIETY & ANTI-REPETITION RULES:',
  '- Rotate formats across: funny hypothetical predicaments, absurd choices & dilemmas, unexpected partner predictions, quirky habit scenarios, imagination challenges, light teasing, "who would do X first?", food/travel/daily-life/fictional chaos, playful debates, surprising preferences, and occasional warm relationship reflections.',
  '- Vary sentence openings! NEVER start most questions with "What if...". Mix "Who would...", "Imagine...", "Be honest:", "Suppose...", "If we...", "Pick one:", "When...", "Which of us...", etc.',
  '- NEVER sound like a therapist, psychologist, marriage counselor, interviewer, or textbook (avoid phrasing like "conflict resolution style", "how do you communicate effectively", "emotional alignment strategy", "shared financial governance").',
  '- Keep every question respectful, safe, couple-friendly, and free from humiliation, pressure, trauma, or explicit sexual/private medical topics.',
].join('\n');

/**
 * Builds the complete system prompt combining Pairly's entertainment personality,
 * assessment-type context, admin instructions/restrictions, and strict schema rules.
 */
export function buildPairlySystemPrompt(ctx: PromptBuilderContext): string {
  const rotationHint =
    VARIETY_ROTATION_HINTS[
      Math.abs(ctx.regenerationAttempt ?? 0) % VARIETY_ROTATION_HINTS.length
    ]!;

  return [
    PAIRLY_ENTERTAINMENT_SYSTEM_PROMPT,
    '',
    `ASSESSMENT CONTEXT: ${ASSESSMENT_TYPE_GUIDANCE[ctx.assessmentType]}`,
    `STYLE ROTATION FOCUS: ${rotationHint}`,
    `ADMIN GENERATION INSTRUCTIONS: ${ctx.systemInstructions}`,
    ctx.restrictions
      ? `ADMIN RESTRICTIONS (MUST obey strictly): ${ctx.restrictions}`
      : '',
    '',
    'TRILINGUAL & SCHEMA RULES (STRICT):',
    '1. Generate every question and every answer option naturally in ALL THREE languages: ENGLISH, AFAN_OROMO, and AMHARIC. Keep humor, warmth, and cultural phrasing natural in each language (do not leave placeholders or copy English into Amharic/Oromo).',
    '2. Preserve exact meaning, option count, and option order across ENGLISH, AFAN_OROMO, and AMHARIC.',
    `3. Each question must have exactly ${ctx.optionsCount} entertaining, specific, distinct answer options numbered displayOrder 1..${ctx.optionsCount} with optionKey OPT_1..OPT_${ctx.optionsCount}. Even answer options should match the playful or conversational tone (avoid boring identical Agree/Disagree labels on comedy questions when fun concrete choices fit better!).`,
    '4. NEVER include scoring weights, points, importanceWeight, scoringRules, individualPoints, compatibilityPoints, or eligibilityRules in the output JSON. Scoring remains strictly admin-controlled.',
    '5. Zero duplicates or near-identical paraphrases within the same output batch, and NEVER repeat or paraphrase anything in the avoid-list.',
    '6. Output ONLY valid raw JSON (no markdown commentary outside JSON) matching this exact structure:',
    '{ "questions": [ { "categoryCode": "OPTIONAL_CATEGORY_CODE", "translations": { "ENGLISH": { "text": "...", "helpText": null }, "AFAN_OROMO": { "text": "...", "helpText": null }, "AMHARIC": { "text": "...", "helpText": null } }, "options": [ { "optionKey": "OPT_1", "displayOrder": 1, "translations": { "ENGLISH": { "label": "..." }, "AFAN_OROMO": { "label": "..." }, "AMHARIC": { "label": "..." } } } ], "rationale": "Short note on vibe (e.g. playful hypothetical / thoughtful spark)" } ] }',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Builds the user prompt containing requested count, categories, anonymized profiles,
 * optional one-off instructions, and recent/previous questions to avoid repeating.
 */
export function buildPairlyUserPrompt(ctx: PromptBuilderContext): string {
  const targetPlayfulCount = Math.max(1, Math.round(ctx.count * 0.75));
  const targetThoughtfulCount = Math.max(0, ctx.count - targetPlayfulCount);

  const sections: string[] = [
    `Generate exactly ${ctx.count} fresh, entertaining Pairly question(s) for assessmentType=${ctx.assessmentType}.`,
    ctx.count >= 4
      ? `Target mix for this ${ctx.count}-question set: roughly ${targetPlayfulCount} playful/funny/imaginative question(s) (~70-80%) and ${targetThoughtfulCount} warm/thoughtful conversational question(s) (~20-30%).`
      : `Make the batch primarily fun, playful, surprising, and conversational (with at most 1 warm thoughtful question if generating multiple).`,
  ];

  if (ctx.selectedCategories && ctx.selectedCategories.length > 0) {
    sections.push(
      `Selected question categories (assign each question's categoryCode from this list while still keeping questions fun and conversational): ${ctx.selectedCategories
        .map((c) => `${c.code} (${c.nameEn})`)
        .join(', ')}.`,
    );
  }

  if (ctx.religionCombinationCode) {
    sections.push(
      `Religion pairing context (keep culturally & spiritually respectful): ${ctx.religionCombinationCode}.`,
    );
  }

  if (ctx.focusTopic) {
    sections.push(`Topic inspiration: ${ctx.focusTopic}.`);
  }

  if (ctx.participantProfiles.length > 0) {
    sections.push(
      'Anonymized participant personality/vibe context (use subtle inspiration without exposing private labels or acting clinical):',
    );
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

  if (ctx.avoidQuestions && ctx.avoidQuestions.length > 0) {
    const sampleAvoid = ctx.avoidQuestions.slice(0, 20);
    sections.push(
      `AVOID REPEATING OR PARAPHRASING ANY OF THESE PREVIOUS/RECENT QUESTIONS (use completely different scenarios, jokes, and sentence structures):\n${sampleAvoid
        .map((q, idx) => `${idx + 1}. ${q}`)
        .join('\n')}`,
    );
  }

  if ((ctx.regenerationAttempt ?? 0) > 0) {
    sections.push(
      `This is regeneration round #${ctx.regenerationAttempt}: surprise the couple with totally fresh scenarios, different humor styles, and new question openings.`,
    );
  }

  return sections.join('\n\n');
}
