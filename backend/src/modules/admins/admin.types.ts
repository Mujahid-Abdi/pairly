import type { AdminRoleCode } from '@prisma/client';

export interface AdminProfileDto {
  id: string;
  supabaseAuthId: string;
  email: string | null;
  displayName: string;
  role: AdminRoleCode;
  roleName: string;
  permissions: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateAdminInput {
  supabaseAuthId: string;
  displayName: string;
  email?: string;
  roleCode: AdminRoleCode;
}

export interface UpdateAdminRoleInput {
  roleCode: AdminRoleCode;
}
