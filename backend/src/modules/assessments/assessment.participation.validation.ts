import { z } from 'zod';

export const participationAssessmentIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const submitAnswerItemSchema = z
  .object({
    assessmentQuestionId: z.string().uuid(),
    selectedOptionId: z.string().uuid().optional(),
    selectedOptionIds: z.array(z.string().uuid()).min(1).max(12).optional(),
  })
  .strict()
  .refine(
    (data) =>
      Boolean(data.selectedOptionId) ||
      (Array.isArray(data.selectedOptionIds) && data.selectedOptionIds.length > 0),
    {
      message: 'Either selectedOptionId or selectedOptionIds must be provided',
    },
  );

export const submitAnswersBodySchema = z
  .object({
    answers: z.array(submitAnswerItemSchema).min(1).max(100),
  })
  .strict();

export const updateVisibilityBodySchema = z
  .object({
    shareAnswersWithPartner: z.boolean(),
  })
  .strict();

export const requestAnonymousReportBodySchema = z
  .object({
    channelId: z.string().uuid().optional(),
  })
  .strict();

export const cancelActiveAssessmentBodySchema = z
  .object({
    reason: z.string().trim().min(2).max(300).optional(),
  })
  .strict();
