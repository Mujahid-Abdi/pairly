import {
  AiGenerationTarget,
  AiQuestionReviewStatus,
  AssessmentType,
  Language,
  ReligionCombinationCode,
} from '@prisma/client';
import { z } from 'zod';

export const aiQuestionIdParamSchema = z.object({
  id: z.string().uuid('Invalid AI generated question ID'),
});

export const updateAiConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    model: z.string().trim().min(2).max(120).optional(),
    preferredModels: z
      .array(z.string().trim().min(2).max(120))
      .min(1)
      .max(25)
      .optional(),
    disabledModels: z
      .array(z.string().trim().min(2).max(120))
      .max(50)
      .optional(),
    autoFallback: z.boolean().optional(),
    timeoutMs: z.number().int().min(3000).max(90000).optional(),
    maxRetries: z.number().int().min(1).max(10).optional(),
    systemInstructions: z.string().trim().min(5).max(4000).optional(),
    restrictions: z.string().trim().max(4000).optional(),
    defaultOptionsCount: z.number().int().min(2).max(6).optional(),
    openRouterApiKey: z.string().trim().min(10).max(500).optional(),
    clearApiKey: z.boolean().optional(),
  })
  .strict();

export const testAiModelSchema = z
  .object({
    model: z.string().trim().min(2).max(120),
  })
  .strict();

export const generateAiBatchSchema = z
  .object({
    target: z.nativeEnum(AiGenerationTarget),
    assessmentType: z.nativeEnum(AssessmentType),
    categoryId: z.string().uuid().optional(),
    religionCombinationCode: z.nativeEnum(ReligionCombinationCode).optional(),
    assessmentId: z.string().uuid().optional(),
    count: z.number().int().min(1).max(10).default(3),
    focusTopic: z.string().trim().max(500).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.target === AiGenerationTarget.ASSESSMENT_TAILORED &&
      !data.assessmentId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['assessmentId'],
        message: 'assessmentId is required for ASSESSMENT_TAILORED generation',
      });
    }
  });

const translationEntrySchema = z
  .object({
    text: z.string().trim().min(3, 'Question translation cannot be empty').max(2000),
    helpText: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const aiTranslationsSchema = z
  .object({
    [Language.ENGLISH]: translationEntrySchema,
    [Language.AFAN_OROMO]: translationEntrySchema,
    [Language.AMHARIC]: translationEntrySchema,
  })
  .strict();

const optionLabelSchema = z
  .object({
    label: z.string().trim().min(1, 'Option label cannot be empty').max(500),
  })
  .strict();

export const aiOptionItemSchema = z
  .object({
    optionKey: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_]+$/, 'Invalid optionKey')
      .max(40),
    displayOrder: z.number().int().min(1).max(10),
    translations: z
      .object({
        [Language.ENGLISH]: optionLabelSchema,
        [Language.AFAN_OROMO]: optionLabelSchema,
        [Language.AMHARIC]: optionLabelSchema,
      })
      .strict(),
  })
  .strict();

export const aiOptionsArraySchema = z
  .array(aiOptionItemSchema)
  .min(2, 'At least 2 options are required')
  .max(6, 'At most 6 options are allowed')
  .superRefine((options, ctx) => {
    const orders = new Set<number>();
    const keys = new Set<string>();
    for (const opt of options) {
      if (orders.has(opt.displayOrder)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate displayOrder ${opt.displayOrder}`,
        });
      }
      if (keys.has(opt.optionKey)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Duplicate optionKey ${opt.optionKey}`,
        });
      }
      orders.add(opt.displayOrder);
      keys.add(opt.optionKey);
    }
  });

export const editAiGeneratedQuestionSchema = z
  .object({
    translationsJson: aiTranslationsSchema,
    optionsJson: aiOptionsArraySchema,
    categoryId: z.string().uuid().nullable().optional(),
    reviewNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const approveAiGeneratedQuestionSchema = z
  .object({
    categoryId: z.string().uuid().nullable().optional(),
    religionCombinationCodes: z
      .array(z.nativeEnum(ReligionCombinationCode))
      .min(1)
      .optional(),
    applicableAssessmentType: z.nativeEnum(AssessmentType).nullable().optional(),
    importanceWeight: z.number().min(0).max(999999.99).optional(),
    reviewNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const personalizedQuestionIdParamSchema = z.object({
  id: z.string().uuid('Invalid personalized question ID'),
});

export const promotePersonalizedQuestionSchema = z
  .object({
    confirmNoPersonalData: z.literal(true, {
      errorMap: () => ({
        message:
          'You must confirm no private profile or identifying personal details remain before promotion',
      }),
    }),
    categoryId: z.string().uuid('Valid target QuestionCategory UUID is required'),
    religionCombinationCodes: z
      .array(z.nativeEnum(ReligionCombinationCode))
      .min(1, 'At least one religion combination must be verified'),
    applicableAssessmentType: z.nativeEnum(AssessmentType).nullable().optional(),
    importanceWeight: z.number().min(0).max(999999.99).optional(),
    translationsJson: aiTranslationsSchema,
    optionsJson: aiOptionsArraySchema,
    assignAdminCustomScoringRules: z.boolean().optional(),
    reviewNotes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const rejectAiGeneratedQuestionSchema = z
  .object({
    reviewNotes: z.string().trim().min(2, 'Rejection note is required').max(1000),
  })
  .strict();

export const listAiQuestionsQuerySchema = z
  .object({
    reviewStatus: z.nativeEnum(AiQuestionReviewStatus).optional(),
    assessmentType: z.nativeEnum(AssessmentType).optional(),
    target: z.nativeEnum(AiGenerationTarget).optional(),
    assessmentId: z.string().uuid().optional(),
  })
  .strict();

/**
 * Validates raw OpenRouter JSON responses while explicitly rejecting AI-invented
 * scoring weights, compatibility rules, or eligibility rules.
 */
export const openRouterQuestionItemSchema = z
  .object({
    categoryCode: z.string().trim().max(64).optional().nullable(),
    translations: aiTranslationsSchema,
    options: aiOptionsArraySchema,
    rationale: z.string().trim().max(1000).optional().nullable(),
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
          message: `AI output must not set ${key}`,
        });
      }
    }
  });

export const openRouterGeneratedPayloadSchema = z.object({
  questions: z.array(openRouterQuestionItemSchema).min(1).max(10),
});
