import { AssessmentGenerationMode, AssessmentType, Language } from '@prisma/client';
import { z } from 'zod';

export const MAX_CUSTOM_QUESTIONS_LIMIT = 3;

export const assessmentIdParamSchema = z.object({
  id: z.string().uuid('Invalid assessment ID'),
});

export const templateIdParamSchema = z.object({
  templateId: z.string().uuid('Invalid template ID'),
});

export const ownerIdQuerySchema = z
  .object({
    ownerUserId: z.string().uuid('Invalid ownerUserId'),
  })
  .strict();

export const creatorIdQuerySchema = z
  .object({
    userId: z.string().uuid('Invalid userId'),
  })
  .strict();

export const updateQuestionQuantitiesSchema = z
  .object({
    quantities: z
      .array(
        z
          .object({
            count: z.number().int().positive('Question count must be positive').max(500),
            isEnabled: z.boolean(),
          })
          .strict(),
      )
      .min(1, 'At least one question quantity must be configured'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set<number>();
    for (const q of data.quantities) {
      if (seen.has(q.count)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['quantities'],
          message: `Duplicate question quantity ${q.count}`,
        });
      }
      seen.add(q.count);
    }
  });

export const updateCustomQuestionWeightSchema = z
  .object({
    defaultWeight: z
      .number()
      .min(0, 'Default weight cannot be negative')
      .max(999999.99, 'Default weight exceeds maximum precision'),
  })
  .strict();

export const customAnswerOptionTranslationSchema = z
  .object({
    language: z.nativeEnum(Language),
    label: z
      .string()
      .trim()
      .min(1, 'Answer option translation label cannot be empty')
      .max(500, 'Answer option translation label is too long'),
  })
  .strict();

export const customAnswerOptionSchema = z
  .object({
    optionText: z
      .string()
      .trim()
      .min(1, 'Answer option text cannot be empty')
      .max(500, 'Answer option text is too long'),
    displayOrder: z.number().int().positive('displayOrder must be greater than 0'),
    translations: z.array(customAnswerOptionTranslationSchema).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.translations) {
      const seenLanguages = new Set<Language>();
      for (const tr of data.translations) {
        if (seenLanguages.has(tr.language)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['translations'],
            message: `Duplicate option translation language ${tr.language}`,
          });
        }
        seenLanguages.add(tr.language);
      }
    }
  });

export const customQuestionTranslationSchema = z
  .object({
    language: z.nativeEnum(Language),
    text: z
      .string()
      .trim()
      .min(1, 'Translation text cannot be empty')
      .max(2000, 'Translation text is too long'),
  })
  .strict();

export const customQuestionSchema = z
  .object({
    sourceLanguage: z.nativeEnum(Language).optional(),
    questionText: z
      .string()
      .trim()
      .min(1, 'Custom question text cannot be empty')
      .max(2000, 'Custom question text is too long'),
    options: z
      .array(customAnswerOptionSchema)
      .min(2, 'Each custom question must have at least 2 answer options')
      .max(10, 'Maximum 10 answer options allowed per custom question'),
    translations: z.array(customQuestionTranslationSchema).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seenOrders = new Set<number>();
    for (const opt of data.options) {
      if (seenOrders.has(opt.displayOrder)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options'],
          message: `Duplicate displayOrder ${opt.displayOrder}`,
        });
      }
      seenOrders.add(opt.displayOrder);
    }

    if (data.translations) {
      const seenLanguages = new Set<Language>();
      for (const tr of data.translations) {
        if (seenLanguages.has(tr.language)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['translations'],
            message: `Duplicate translation language ${tr.language}`,
          });
        }
        seenLanguages.add(tr.language);
      }
    }
  });

export const createAssessmentSchema = z
  .object({
    creatorUserId: z.string().uuid('Invalid creatorUserId'),
    partnerUserId: z.string().uuid('Invalid partnerUserId').optional(),
    assessmentType: z.nativeEnum(AssessmentType).optional(),
    generationMode: z.nativeEnum(AssessmentGenerationMode).optional(),
    categoryIds: z
      .array(z.string().uuid('Invalid category ID'))
      .min(1, 'Select at least one question category')
      .max(20)
      .optional(),
    questionCount: z.number().int().positive('questionCount must be positive'),
    customQuestions: z
      .array(customQuestionSchema)
      .max(
        MAX_CUSTOM_QUESTIONS_LIMIT,
        `Maximum ${MAX_CUSTOM_QUESTIONS_LIMIT} custom questions allowed per assessment`,
      )
      .optional(),
    customInstructions: z
      .string()
      .trim()
      .max(1000, 'Custom instructions must be at most 1000 characters')
      .optional(),
    saveAsTemplateName: z
      .string()
      .trim()
      .min(2, 'Template name must be at least 2 characters')
      .max(100, 'Template name must be at most 100 characters')
      .optional(),
  })
  .strict();

export const createTemplateSchema = z
  .object({
    ownerUserId: z.string().uuid('Invalid ownerUserId'),
    name: z
      .string()
      .trim()
      .min(2, 'Template name must be at least 2 characters')
      .max(100, 'Template name must be at most 100 characters'),
    customQuestions: z
      .array(customQuestionSchema)
      .min(1, 'At least 1 custom question is required to save a template')
      .max(
        MAX_CUSTOM_QUESTIONS_LIMIT,
        `Maximum ${MAX_CUSTOM_QUESTIONS_LIMIT} custom questions allowed per template`,
      ),
  })
  .strict();

export const useTemplateSchema = z
  .object({
    ownerUserId: z.string().uuid('Invalid ownerUserId'),
    partnerUserId: z.string().uuid('Invalid partnerUserId').optional(),
    assessmentType: z.nativeEnum(AssessmentType).optional(),
    generationMode: z.nativeEnum(AssessmentGenerationMode).optional(),
    categoryIds: z
      .array(z.string().uuid('Invalid category ID'))
      .min(1, 'Select at least one question category')
      .max(20)
      .optional(),
    questionCount: z.number().int().positive('questionCount must be positive'),
    customInstructions: z
      .string()
      .trim()
      .max(1000, 'Custom instructions must be at most 1000 characters')
      .optional(),
  })
  .strict();

export const customQuestionIdParamSchema = z.object({
  customQuestionId: z.string().uuid('Invalid customQuestionId'),
});

const nonNegativeScoreSchema = z
  .number()
  .min(0, 'Scoring points cannot be negative')
  .max(999999.99, 'Scoring points exceed maximum precision');

export const updateCustomQuestionScoringConfigSchema = z
  .object({
    individualPointsByOrder: z
      .record(z.string().regex(/^[1-9]\d*$/, 'Invalid option displayOrder'), nonNegativeScoreSchema)
      .refine((rec) => Object.keys(rec).length >= 2, {
        message: 'At least 2 option displayOrder entries must be configured',
      }),
    exactMatchCompatibilityPoints: nonNegativeScoreSchema,
    partialCompatibilityPoints: nonNegativeScoreSchema,
    pairOverrides: z
      .array(
        z
          .object({
            orderA: z.number().int().positive(),
            orderB: z.number().int().positive(),
            compatibilityPoints: nonNegativeScoreSchema,
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

export const configureCustomQuestionScoringSchema = z
  .object({
    individualRules: z
      .array(
        z
          .object({
            customAnswerOptionId: z.string().uuid(),
            points: nonNegativeScoreSchema,
          })
          .strict(),
      )
      .min(2, 'At least 2 individual option rules are required'),
    compatibilityRules: z
      .array(
        z
          .object({
            optionAId: z.string().uuid(),
            optionBId: z.string().uuid(),
            compatibilityPoints: nonNegativeScoreSchema,
            isExactMatch: z.boolean().optional(),
          })
          .strict(),
      )
      .min(1, 'At least 1 compatibility rule is required'),
  })
  .strict();
