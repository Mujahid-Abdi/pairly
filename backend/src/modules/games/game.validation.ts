import {
  GameAnswerType,
  GameContentSource,
  GameContentTone,
  GameDifficulty,
  GameType,
  Language,
  QuestionStatus,
} from '@prisma/client';
import { z } from 'zod';

export const gameQuestionIdParamSchema = z.object({
  id: z.string().uuid('Invalid game question ID'),
});

export const gameCategoryIdParamSchema = z.object({
  id: z.string().uuid('Invalid game category ID'),
});

export const dailyChallengeIdParamSchema = z.object({
  id: z.string().uuid('Invalid daily challenge ID'),
});

export const createGameCategorySchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Z0-9_]+$/, 'Category code must be UPPER_SNAKE_CASE'),
    nameEn: z.string().trim().min(2).max(120),
    nameOm: z.string().trim().min(2).max(120),
    nameAm: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).optional(),
    displayOrder: z.number().int().min(0).max(999).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const updateGameCategorySchema = z
  .object({
    nameEn: z.string().trim().min(2).max(120).optional(),
    nameOm: z.string().trim().min(2).max(120).optional(),
    nameAm: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    displayOrder: z.number().int().min(0).max(999).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const gameTranslationInputSchema = z
  .object({
    language: z.nativeEnum(Language),
    text: z.string().trim().min(3, 'Question text is too short').max(2000),
    promptHint: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const gameChoiceInputSchema = z
  .object({
    choiceKey: z.enum(['CHOICE_A', 'CHOICE_B']),
    displayOrder: z.number().int().min(1).max(2),
    isActive: z.boolean().optional().default(true),
    translations: z
      .array(
        z
          .object({
            language: z.nativeEnum(Language),
            label: z.string().trim().min(1).max(500),
          })
          .strict(),
      )
      .min(1, 'Each choice requires at least one translation'),
  })
  .strict();

export function defaultAnswerTypeForGame(gameType: GameType): GameAnswerType {
  switch (gameType) {
    case GameType.WOULD_YOU_RATHER:
      return GameAnswerType.TWO_CHOICES;
    case GameType.WHO_IS_MORE_LIKELY:
      return GameAnswerType.PLAYER_SELECTION;
    case GameType.DAILY_CHALLENGE:
      return GameAnswerType.CHALLENGE_SET;
    case GameType.QUICK_FIRE:
    case GameType.DAILY_QUESTION:
    default:
      return GameAnswerType.OPEN_ENDED;
  }
}

export const createGameQuestionSchema = z
  .object({
    gameType: z.nativeEnum(GameType),
    categoryId: z.string().uuid('Valid GameCategory UUID is required'),
    answerType: z.nativeEnum(GameAnswerType).optional(),
    tone: z.nativeEnum(GameContentTone).default(GameContentTone.FUNNY_PLAYFUL),
    difficulty: z.nativeEnum(GameDifficulty).default(GameDifficulty.EASY),
    tags: z.array(z.string().trim().min(1).max(50)).max(15).default([]),
    submitForReview: z.boolean().optional().default(false),
    allowDuplicateOverride: z.boolean().optional().default(false),
    translations: z
      .array(gameTranslationInputSchema)
      .min(1, 'At least one translation is required'),
    choices: z.array(gameChoiceInputSchema).optional().default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seenLangs = new Set<Language>();
    for (const tr of data.translations) {
      if (seenLangs.has(tr.language)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate translation for ${tr.language}`,
        });
      }
      seenLangs.add(tr.language);
    }

    if (data.gameType === GameType.WOULD_YOU_RATHER) {
      if (data.choices.length !== 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['choices'],
          message: 'WOULD_YOU_RATHER requires strictly 2 choices (CHOICE_A and CHOICE_B)',
        });
      }
    } else if (data.choices.length > 0 && data.answerType === GameAnswerType.OPEN_ENDED) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['choices'],
        message: 'OPEN_ENDED game questions must not define multiple-choice options',
      });
    }
  });

export const updateGameQuestionSchema = z
  .object({
    categoryId: z.string().uuid().optional(),
    tone: z.nativeEnum(GameContentTone).optional(),
    difficulty: z.nativeEnum(GameDifficulty).optional(),
    tags: z.array(z.string().trim().min(1).max(50)).max(15).optional(),
    isActive: z.boolean().optional(),
    allowDuplicateOverride: z.boolean().optional().default(false),
    translations: z.array(gameTranslationInputSchema).min(1).optional(),
    choices: z.array(gameChoiceInputSchema).optional(),
  })
  .strict();

export const listGameQuestionsQuerySchema = z
  .object({
    gameType: z.nativeEnum(GameType).optional(),
    categoryId: z.string().uuid().optional(),
    moderationStatus: z.nativeEnum(QuestionStatus).optional(),
    source: z.nativeEnum(GameContentSource).optional(),
    language: z.nativeEnum(Language).optional(),
    languageCompleteness: z
      .enum(['COMPLETE_TRILINGUAL', 'PARTIAL'])
      .optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    search: z.string().trim().max(120).optional(),
  })
  .strict();

export const approveGameQuestionSchema = z
  .object({
    reviewNotes: z.string().trim().max(1000).optional(),
    forceApproveDuplicate: z.boolean().optional().default(false),
  })
  .strict();

export const rejectGameQuestionSchema = z
  .object({
    reason: z.string().trim().min(2, 'Rejection reason is required').max(1000),
  })
  .strict();

export const archiveGameQuestionSchema = z
  .object({
    reason: z.string().trim().max(1000).optional(),
  })
  .strict();

export const setGameQuestionActiveSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const bulkApproveGameQuestionsSchema = z
  .object({
    questionIds: z.array(z.string().uuid()).min(1).max(50),
    reviewNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const generateGameAiBatchSchema = z
  .object({
    gameType: z.nativeEnum(GameType),
    categoryId: z.string().uuid('Valid GameCategory UUID is required'),
    targetLanguages: z
      .array(z.nativeEnum(Language))
      .min(1)
      .max(3)
      .default([Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC]),
    count: z.number().int().min(1).max(12).default(4),
    focusTopic: z.string().trim().max(400).optional(),
  })
  .strict();

export const dailyGameQuestionQuerySchema = z
  .object({
    language: z.nativeEnum(Language).default(Language.ENGLISH),
    dateKey: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateKey must be YYYY-MM-DD')
      .optional(),
  })
  .strict();

export const createDailyChallengeSchema = z
  .object({
    titleEn: z.string().trim().min(2).max(200),
    titleOm: z.string().trim().min(2).max(200),
    titleAm: z.string().trim().min(2).max(200),
    description: z.string().trim().max(1000).optional(),
    scheduledDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'scheduledDate must be YYYY-MM-DD')
      .optional(),
    difficulty: z.nativeEnum(GameDifficulty).default(GameDifficulty.EASY),
    questionIds: z.array(z.string().uuid()).min(1).max(20),
    moderationStatus: z
      .enum([QuestionStatus.DRAFT, QuestionStatus.PENDING_REVIEW, QuestionStatus.APPROVED])
      .optional()
      .default(QuestionStatus.DRAFT),
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateDailyChallengeSchema = z
  .object({
    titleEn: z.string().trim().min(2).max(200).optional(),
    titleOm: z.string().trim().min(2).max(200).optional(),
    titleAm: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    scheduledDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'scheduledDate must be YYYY-MM-DD')
      .nullable()
      .optional(),
    difficulty: z.nativeEnum(GameDifficulty).optional(),
    moderationStatus: z.nativeEnum(QuestionStatus).optional(),
    isActive: z.boolean().optional(),
    questionIds: z.array(z.string().uuid()).min(1).max(20).optional(),
  })
  .strict();
