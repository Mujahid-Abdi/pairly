import {
  AssessmentType,
  Language,
  QuestionAnswerType,
  QuestionStatus,
  ReligionCombinationCode,
} from '@prisma/client';
import { z } from 'zod';

const nonEmptyTrimmedText = (fieldLabel: string, maxLength = 2000) =>
  z
    .string()
    .trim()
    .min(1, `${fieldLabel} cannot be empty`)
    .max(maxLength, `${fieldLabel} is too long`);

export const questionIdParamSchema = z.object({
  id: z.string().uuid('Invalid question ID'),
});

export const questionLanguageParamSchema = z.object({
  id: z.string().uuid('Invalid question ID'),
  language: z.nativeEnum(Language),
});

export const questionOptionParamSchema = z.object({
  id: z.string().uuid('Invalid question ID'),
  optionId: z.string().uuid('Invalid answer option ID'),
});

export const questionOptionLanguageParamSchema = z.object({
  id: z.string().uuid('Invalid question ID'),
  optionId: z.string().uuid('Invalid answer option ID'),
  language: z.nativeEnum(Language),
});

export const religionCombinationCodeParamSchema = z.object({
  code: z.nativeEnum(ReligionCombinationCode),
});

export const questionApplicabilityParamSchema = z.object({
  id: z.string().uuid('Invalid question ID'),
  combinationCode: z.nativeEnum(ReligionCombinationCode),
});

export const languageParamSchema = z.object({
  language: z.nativeEnum(Language),
});

export const setLanguageActivationSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const setTranslationActivationSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const createQuestionTranslationSchema = z
  .object({
    language: z.nativeEnum(Language),
    text: nonEmptyTrimmedText('Question text', 2000),
    helpText: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateQuestionTranslationSchema = z
  .object({
    text: nonEmptyTrimmedText('Question text', 2000).optional(),
    helpText: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.text !== undefined ||
      data.helpText !== undefined ||
      data.isActive !== undefined,
    { message: 'At least one of text, helpText, or isActive must be provided' },
  );

export const createAnswerOptionTranslationSchema = z
  .object({
    language: z.nativeEnum(Language),
    label: nonEmptyTrimmedText('Answer option label', 500),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateAnswerOptionTranslationSchema = z
  .object({
    label: nonEmptyTrimmedText('Answer option label', 500).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((data) => data.label !== undefined || data.isActive !== undefined, {
    message: 'At least one of label or isActive must be provided',
  });

export const createAnswerOptionSchema = z
  .object({
    optionKey: nonEmptyTrimmedText('Option key', 100),
    displayOrder: z.number().int().positive('displayOrder must be greater than 0'),
    isActive: z.boolean().optional(),
    translations: z.array(createAnswerOptionTranslationSchema).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.translations) {
      const seen = new Set<Language>();
      for (const t of data.translations) {
        if (seen.has(t.language)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['translations'],
            message: `Duplicate translation language ${t.language} for answer option`,
          });
        }
        seen.add(t.language);
      }
    }
  });

export const updateAnswerOptionSchema = z
  .object({
    optionKey: nonEmptyTrimmedText('Option key', 100).optional(),
    displayOrder: z.number().int().positive('displayOrder must be greater than 0').optional(),
    isActive: z.boolean().optional(),
    translations: z.array(createAnswerOptionTranslationSchema).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.optionKey !== undefined ||
      data.displayOrder !== undefined ||
      data.isActive !== undefined ||
      (data.translations !== undefined && data.translations.length > 0),
    { message: 'At least one field must be provided to update an answer option' },
  );

export const createQuestionApplicabilitySchema = z
  .object({
    religionCombinationCode: z.nativeEnum(ReligionCombinationCode),
    isApplicable: z.boolean(),
    proportionWeight: z
      .number()
      .min(0, 'proportionWeight cannot be negative')
      .max(9999.99, 'proportionWeight exceeds maximum precision')
      .nullable()
      .optional(),
  })
  .strict();

export const updateQuestionApplicabilitySchema = z
  .object({
    isApplicable: z.boolean().optional(),
    proportionWeight: z
      .number()
      .min(0, 'proportionWeight cannot be negative')
      .max(9999.99, 'proportionWeight exceeds maximum precision')
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.isApplicable !== undefined || data.proportionWeight !== undefined,
    { message: 'At least one applicability field must be provided' },
  );

export const updateReligionCombinationSchema = z
  .object({
    questionProportion: z
      .number()
      .min(0, 'questionProportion must be between 0 and 100')
      .max(100, 'questionProportion must be between 0 and 100')
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.questionProportion !== undefined || data.isActive !== undefined,
    { message: 'At least one of questionProportion or isActive must be provided' },
  );

export const createQuestionSchema = z
  .object({
    code: nonEmptyTrimmedText('Question code', 100).optional(),
    categoryId: z.string().uuid('Invalid categoryId').nullable().optional(),
    answerType: z.nativeEnum(QuestionAnswerType).optional(),
    applicableAssessmentType: z.nativeEnum(AssessmentType).nullable().optional(),
    importanceWeight: z
      .number()
      .min(0, 'importanceWeight cannot be negative')
      .max(999999.99)
      .optional(),
    status: z.nativeEnum(QuestionStatus).optional(),
    isActive: z.boolean().optional(),
    translations: z
      .array(createQuestionTranslationSchema)
      .min(1, 'At least one question translation is required'),
    options: z
      .array(createAnswerOptionSchema)
      .max(12, 'At most 12 answer options are allowed per question')
      .optional(),
    applicabilities: z.array(createQuestionApplicabilitySchema).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seenLanguages = new Set<Language>();
    for (const t of data.translations) {
      if (seenLanguages.has(t.language)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['translations'],
          message: `Duplicate translation language ${t.language} for question`,
        });
      }
      seenLanguages.add(t.language);
    }

    if (data.options) {
      const seenKeys = new Set<string>();
      const seenOrders = new Set<number>();
      for (const opt of data.options) {
        if (seenKeys.has(opt.optionKey)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['options'],
            message: `Duplicate optionKey ${opt.optionKey}`,
          });
        }
        seenKeys.add(opt.optionKey);

        if (seenOrders.has(opt.displayOrder)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['options'],
            message: `Duplicate displayOrder ${opt.displayOrder}`,
          });
        }
        seenOrders.add(opt.displayOrder);
      }
    }

    if (data.applicabilities) {
      const seenCombinations = new Set<ReligionCombinationCode>();
      for (const app of data.applicabilities) {
        if (seenCombinations.has(app.religionCombinationCode)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['applicabilities'],
            message: `Duplicate applicability for ${app.religionCombinationCode}`,
          });
        }
        seenCombinations.add(app.religionCombinationCode);
      }
    }
  });

export const updateQuestionSchema = z
  .object({
    code: nonEmptyTrimmedText('Question code', 100).nullable().optional(),
    categoryId: z.string().uuid('Invalid categoryId').nullable().optional(),
    answerType: z.nativeEnum(QuestionAnswerType).optional(),
    applicableAssessmentType: z.nativeEnum(AssessmentType).nullable().optional(),
    importanceWeight: z
      .number()
      .min(0, 'importanceWeight cannot be negative')
      .max(999999.99)
      .optional(),
    status: z.nativeEnum(QuestionStatus).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.code !== undefined ||
      data.categoryId !== undefined ||
      data.answerType !== undefined ||
      data.applicableAssessmentType !== undefined ||
      data.importanceWeight !== undefined ||
      data.status !== undefined ||
      data.isActive !== undefined,
    { message: 'At least one question field must be provided' },
  );

export const setQuestionActivationSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const listQuestionsQuerySchema = z
  .object({
    isActive: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    includeDeleted: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    status: z.nativeEnum(QuestionStatus).optional(),
    language: z.nativeEnum(Language).optional(),
    categoryId: z.string().uuid().optional(),
    answerType: z.nativeEnum(QuestionAnswerType).optional(),
    applicableAssessmentType: z.nativeEnum(AssessmentType).optional(),
    religionCombinationCode: z.nativeEnum(ReligionCombinationCode).optional(),
  })
  .strict();

export const categoryIdParamSchema = z.object({
  categoryId: z.string().uuid('Invalid categoryId'),
});

export const createQuestionCategorySchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/, 'Category code must be alphanumeric/underscore/hyphen'),
    nameEn: z.string().trim().min(2).max(120),
    nameOm: z.string().trim().min(2).max(120),
    nameAm: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
    displayOrder: z.number().int().min(0).max(1000).optional(),
  })
  .strict();

export const updateQuestionCategorySchema = z
  .object({
    nameEn: z.string().trim().min(2).max(120).optional(),
    nameOm: z.string().trim().min(2).max(120).optional(),
    nameAm: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    isActive: z.boolean().optional(),
    displayOrder: z.number().int().min(0).max(1000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one category field must be provided',
  });
