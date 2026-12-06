import { z } from 'zod';

export const packageIdParamSchema = z.object({
  packageId: z.string().uuid('Invalid packageId'),
});

export const createPackageSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, 'Package code must be at least 2 characters')
      .max(64)
      .regex(
        /^[A-Za-z0-9_-]+$/,
        'Package code may only contain letters, numbers, underscores, and hyphens',
      ),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(500).nullable().optional(),
    assessmentCredits: z
      .number()
      .int('assessmentCredits must be an integer')
      .min(1, 'assessmentCredits must be at least 1')
      .max(10000),
    priceEtb: z
      .number()
      .positive('priceEtb must be greater than 0')
      .max(1000000),
    validityDays: z
      .number()
      .int('validityDays must be an integer')
      .min(1, 'validityDays must be at least 1 day')
      .max(3650)
      .nullable()
      .optional(),
    isActive: z.boolean().optional(),
    displayOrder: z.number().int().min(0).max(10000).optional(),
  })
  .strict();

export const updatePackageSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    assessmentCredits: z
      .number()
      .int('assessmentCredits must be an integer')
      .min(1)
      .max(10000)
      .optional(),
    priceEtb: z.number().positive('priceEtb must be greater than 0').max(1000000).optional(),
    validityDays: z
      .number()
      .int('validityDays must be an integer')
      .min(1)
      .max(3650)
      .nullable()
      .optional(),
    isActive: z.boolean().optional(),
    displayOrder: z.number().int().min(0).max(10000).optional(),
  })
  .strict()
  .refine((val) => Object.keys(val).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const updatePackageStatusSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export const manualAssignPackageSchema = z
  .object({
    userId: z.string().uuid('Invalid userId'),
    packageId: z.string().uuid('Invalid packageId'),
    reason: z
      .string()
      .trim()
      .min(3, 'Manual assignment reason must be at least 3 characters')
      .max(500),
  })
  .strict();
