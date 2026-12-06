import { AdminRoleCode } from '@prisma/client';
import { z } from 'zod';

export const adminIdParamSchema = z.object({
  id: z.string().uuid('Invalid administrator ID'),
});

export const createAdminSchema = z
  .object({
    supabaseAuthId: z.string().uuid('Invalid Supabase Auth UUID'),
    displayName: z
      .string()
      .trim()
      .min(2, 'Display name must be at least 2 characters')
      .max(100, 'Display name must be at most 100 characters'),
    email: z.string().trim().email('Invalid email address').optional(),
    roleCode: z.nativeEnum(AdminRoleCode),
  })
  .strict();

export const updateAdminRoleSchema = z
  .object({
    roleCode: z.nativeEnum(AdminRoleCode),
  })
  .strict();
