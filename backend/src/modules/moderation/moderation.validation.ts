import {
  CustomQuestionModerationStatus,
  Language,
  ReportCategory,
  ReportStatus,
} from '@prisma/client';
import { z } from 'zod';

export const termIdParamSchema = z.object({
  termId: z.string().uuid('Invalid termId'),
});

export const reportIdParamSchema = z.object({
  reportId: z.string().uuid('Invalid reportId'),
});

export const customQuestionIdParamSchema = z.object({
  customQuestionId: z.string().uuid('Invalid customQuestionId'),
});

export const userIdParamSchema = z.object({
  userId: z.string().uuid('Invalid userId'),
});

export const createProhibitedTermSchema = z
  .object({
    term: z.string().trim().min(1, 'Term cannot be empty').max(200),
    language: z.nativeEnum(Language).nullable().optional(),
    isRegex: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateProhibitedTermSchema = z
  .object({
    term: z.string().trim().min(1).max(200).optional(),
    language: z.nativeEnum(Language).nullable().optional(),
    isRegex: z.boolean().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const createReportBodySchema = z
  .object({
    category: z.nativeEnum(ReportCategory),
    explanation: z.string().trim().max(1500).optional(),
    reportedUserId: z.string().uuid().optional(),
    reportedTelegramUsername: z.string().trim().min(2).max(100).optional(),
    assessmentId: z.string().uuid().optional(),
    customQuestionId: z.string().uuid().optional(),
  })
  .strict();

export const blockUserBodySchema = z
  .object({
    targetUserId: z.string().uuid().optional(),
    targetTelegramUsername: z.string().trim().min(2).max(100).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.targetUserId || v.targetTelegramUsername), {
    message: 'Either targetUserId or targetTelegramUsername must be provided',
  });

export const listAdminReportsQuerySchema = z.object({
  status: z.nativeEnum(ReportStatus).optional(),
  category: z.nativeEnum(ReportCategory).optional(),
});

export const updateAdminReportSchema = z
  .object({
    status: z.nativeEnum(ReportStatus),
    internalNote: z.string().trim().max(1500).optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

export const listCustomQuestionsQuerySchema = z.object({
  status: z.nativeEnum(CustomQuestionModerationStatus).optional(),
});

export const reviewCustomQuestionSchema = z
  .object({
    decision: z.union([
      z.literal(CustomQuestionModerationStatus.APPROVED),
      z.literal(CustomQuestionModerationStatus.REJECTED),
    ]),
    reason: z.string().trim().max(500).optional(),
    internalNotes: z.string().trim().max(1500).optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.decision !== CustomQuestionModerationStatus.REJECTED ||
      Boolean(v.reason && v.reason.trim().length >= 3),
    {
      message: 'Rejection reason (at least 3 characters) is required when rejecting',
    },
  );

export const moderateUserAccountSchema = z
  .object({
    action: z.enum(['SUSPEND', 'BAN', 'RESTORE']),
    reason: z.string().trim().min(3, 'Moderation reason is required').max(500),
    internalNote: z.string().trim().max(1500).optional(),
  })
  .strict();
