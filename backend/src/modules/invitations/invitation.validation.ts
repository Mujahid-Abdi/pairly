import { InvitationType } from '@prisma/client';
import { z } from 'zod';

export const invitationIdParamSchema = z.object({
  id: z.string().uuid('Invalid invitation ID'),
});

export const updateInvitationExpirySchema = z
  .object({
    expiryHours: z
      .number()
      .positive('expiryHours must be greater than 0')
      .max(24 * 90, 'expiryHours exceeds maximum allowed (90 days)'),
  })
  .strict();

export const updateAverageAnsweringTimeSchema = z
  .object({
    secondsPerQuestion: z
      .number()
      .positive('secondsPerQuestion must be greater than 0')
      .max(3600, 'secondsPerQuestion cannot exceed 3600 seconds'),
  })
  .strict();

export const updateMaxMessageLengthSchema = z
  .object({
    maxLength: z
      .number()
      .int('maxLength must be an integer')
      .positive('maxLength must be greater than 0')
      .max(2000, 'maxLength cannot exceed 2000 characters'),
  })
  .strict();

export const createInvitationSchema = z
  .object({
    creatorUserId: z.string().uuid('Invalid creatorUserId'),
    assessmentId: z.string().uuid('Invalid assessmentId'),
    invitationType: z.nativeEnum(InvitationType),
    personalMessage: z.string().trim().min(1).optional(),
  })
  .strict();

export const tokenAndTelegramQuerySchema = z
  .object({
    token: z.string().trim().min(10, 'Invalid invitation token'),
    recipientTelegramId: z
      .string()
      .regex(/^\d+$/, 'recipientTelegramId must be a positive integer'),
  })
  .strict();

export const revokeInvitationBodySchema = z
  .object({
    creatorTelegramId: z
      .string()
      .regex(/^\d+$/, 'creatorTelegramId must be a positive integer'),
  })
  .strict();

export const listInvitationsQuerySchema = z
  .object({
    creatorUserId: z.string().uuid('Invalid creatorUserId'),
  })
  .strict();
