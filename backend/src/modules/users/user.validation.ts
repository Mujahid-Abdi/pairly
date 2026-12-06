import { ChangeRequestType, Gender, Language, Religion } from '@prisma/client';
import { z } from 'zod';

export const userIdParamSchema = z.object({
  id: z.string().uuid('Invalid user ID'),
});

export const telegramIdParamSchema = z.object({
  telegramId: z.string().regex(/^\d+$/, 'Telegram ID must be a positive integer'),
});

export const changeRequestIdParamSchema = z.object({
  requestId: z.string().uuid('Invalid change request ID'),
});

export const updateUserProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters')
      .max(100, 'Display name must be at most 100 characters')
      .optional(),
    preferredLanguage: z.nativeEnum(Language).optional(),
  })
  .strict()
  .refine(
    (data) => data.displayName !== undefined || data.preferredLanguage !== undefined,
    {
      message: 'At least one of displayName or preferredLanguage must be provided',
    },
  );

export const createProtectedChangeRequestSchema = z
  .object({
    requestType: z.enum([
      ChangeRequestType.RELIGION,
      ChangeRequestType.GENDER,
      ChangeRequestType.DATE_OF_BIRTH,
    ]),
    requestedReligion: z.nativeEnum(Religion).optional(),
    requestedGender: z.nativeEnum(Gender).optional(),
    requestedDateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date of birth must be in YYYY-MM-DD format')
      .optional(),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.requestType === ChangeRequestType.RELIGION) {
      if (!data.requestedReligion) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['requestedReligion'],
          message: 'requestedReligion is required for RELIGION change requests',
        });
      }
      if (data.requestedGender || data.requestedDateOfBirth) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Only requestedReligion may be provided for RELIGION change requests',
        });
      }
    }

    if (data.requestType === ChangeRequestType.GENDER) {
      if (!data.requestedGender) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['requestedGender'],
          message: 'requestedGender is required for GENDER change requests',
        });
      }
      if (data.requestedReligion || data.requestedDateOfBirth) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Only requestedGender may be provided for GENDER change requests',
        });
      }
    }

    if (data.requestType === ChangeRequestType.DATE_OF_BIRTH) {
      if (!data.requestedDateOfBirth) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['requestedDateOfBirth'],
          message: 'requestedDateOfBirth is required for DATE_OF_BIRTH change requests',
        });
      }
      if (data.requestedReligion || data.requestedGender) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Only requestedDateOfBirth may be provided for DATE_OF_BIRTH change requests',
        });
      }
    }
  });

export const reviewChangeRequestSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    reviewNote: z.string().trim().max(500).optional(),
  })
  .strict();

export const upsertSavedAiProfileSchema = z
  .object({
    personalSummary: z
      .string()
      .trim()
      .min(3, 'Personal summary must be at least 3 characters')
      .max(1000, 'Personal summary must be at most 1000 characters'),
    personalityTraits: z
      .string()
      .trim()
      .min(3, 'Personality traits must be at least 3 characters')
      .max(1000, 'Personality traits must be at most 1000 characters'),
    valuesAndPriorities: z
      .string()
      .trim()
      .min(3, 'Values and priorities must be at least 3 characters')
      .max(1000, 'Values and priorities must be at most 1000 characters'),
    relationshipExpectations: z
      .string()
      .trim()
      .min(3, 'Relationship expectations must be at least 3 characters')
      .max(1000, 'Relationship expectations must be at most 1000 characters'),
  })
  .strict();
