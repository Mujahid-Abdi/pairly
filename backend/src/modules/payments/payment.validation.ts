import {
  DuplicateFlagStatus,
  PaymentMethodType,
  PaymentSubmissionStatus,
} from '@prisma/client';
import { z } from 'zod';

export const paymentMethodIdParamSchema = z.object({
  paymentMethodId: z.string().uuid('Invalid paymentMethodId'),
});

export const purchaseIdParamSchema = z.object({
  purchaseId: z.string().uuid('Invalid purchaseId'),
});

export const submissionIdParamSchema = z.object({
  submissionId: z.string().uuid('Invalid submissionId'),
});

export const duplicateFlagIdParamSchema = z.object({
  flagId: z.string().uuid('Invalid flagId'),
});

export const createPaymentMethodSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/, 'Invalid payment method code format'),
    name: z.string().trim().min(2).max(120),
    methodType: z.nativeEnum(PaymentMethodType),
    accountName: z.string().trim().min(2).max(150),
    accountNumber: z.string().trim().min(3).max(120),
    instructions: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updatePaymentMethodSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    methodType: z.nativeEnum(PaymentMethodType).optional(),
    accountName: z.string().trim().min(2).max(150).optional(),
    accountNumber: z.string().trim().min(3).max(120).optional(),
    instructions: z.string().trim().max(1000).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const createPurchaseSchema = z
  .object({
    packageId: z.string().uuid('Invalid packageId'),
  })
  .strict();

export const submitPaymentProofSchema = z
  .object({
    purchaseId: z.string().uuid('Invalid purchaseId'),
    paymentMethodId: z.string().uuid('Invalid paymentMethodId'),
    transactionId: z
      .string()
      .trim()
      .min(3, 'Transaction ID must be at least 3 characters')
      .max(120),
    amountPaidEtb: z
      .number()
      .positive('amountPaidEtb must be greater than 0')
      .max(1000000),
    receiptTelegramFileId: z.string().trim().min(5).max(300).optional(),
    receiptMimeType: z.string().trim().min(3).max(80).optional(),
    receiptFileContentBase64: z.string().trim().min(16).optional(),
  })
  .strict()
  .refine(
    (v) =>
      Boolean(v.receiptTelegramFileId) ||
      Boolean(v.receiptFileContentBase64 && v.receiptMimeType),
    {
      message:
        'Payment proof requires either receiptTelegramFileId or receiptFileContentBase64 with receiptMimeType',
    },
  );

export const listAdminSubmissionsQuerySchema = z.object({
  status: z.nativeEnum(PaymentSubmissionStatus).optional(),
  duplicateOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const approveSubmissionSchema = z
  .object({
    verificationNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export const rejectSubmissionSchema = z
  .object({
    rejectionReason: z
      .string()
      .trim()
      .min(3, 'Rejection reason must be at least 3 characters')
      .max(500),
    verificationNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export const updateInternalNoteSchema = z
  .object({
    internalVerificationNote: z.string().trim().min(1).max(1000),
  })
  .strict();

export const listDuplicateFlagsQuerySchema = z.object({
  status: z.nativeEnum(DuplicateFlagStatus).optional(),
});

export const resolveDuplicateFlagSchema = z
  .object({
    status: z.union([
      z.literal(DuplicateFlagStatus.RESOLVED),
      z.literal(DuplicateFlagStatus.DISMISSED),
    ]),
    resolution: z.string().trim().min(3).max(500),
    investigationNote: z.string().trim().max(1000).optional(),
  })
  .strict();
