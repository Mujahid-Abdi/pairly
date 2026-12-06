import { AllowanceType } from '@prisma/client';
import { z } from 'zod';

export const updateAllowanceConfigSchema = z
  .object({
    welcomeAllowanceCount: z
      .number()
      .int('welcomeAllowanceCount must be an integer')
      .min(0, 'welcomeAllowanceCount cannot be negative')
      .max(1000),
    monthlyFreeAllowanceCount: z
      .number()
      .int('monthlyFreeAllowanceCount must be an integer')
      .min(0, 'monthlyFreeAllowanceCount cannot be negative')
      .max(1000),
    lowBalanceThreshold: z
      .number()
      .int('lowBalanceThreshold must be an integer')
      .min(0, 'lowBalanceThreshold cannot be negative')
      .max(100)
      .optional(),
  })
  .strict();

export const adjustAllowanceBodySchema = z
  .object({
    userId: z.string().uuid('Invalid userId'),
    delta: z
      .number()
      .int('delta must be a non-zero integer')
      .refine((v) => v !== 0, 'delta cannot be 0')
      .refine((v) => Math.abs(v) <= 1000, 'delta magnitude exceeds limit'),
    reason: z
      .string()
      .trim()
      .min(3, 'Adjustment reason must be at least 3 characters')
      .max(500),
    allowanceType: z
      .nativeEnum(AllowanceType)
      .refine((v) => v !== AllowanceType.PAID_PACKAGE, {
        message:
          'Cannot grant or adjust PAID_PACKAGE directly; use manual package assignment instead',
      })
      .optional(),
  })
  .strict();

export const renewMonthlyBodySchema = z
  .object({
    userId: z.string().uuid('Invalid userId').optional(),
  })
  .strict();
