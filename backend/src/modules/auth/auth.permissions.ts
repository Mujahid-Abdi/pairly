import { AdminRoleCode } from '@prisma/client';

export const ADMIN_PERMISSIONS = {
  ADMIN_READ: 'admin:read',
  ADMIN_MANAGE: 'admin:manage',
  AUDIT_READ: 'audit:read',
  USERS_READ: 'users:read',
  USERS_VERIFY_CHANGES: 'users:verify_changes',
  QUESTIONS_MANAGE: 'questions:manage',
  SCORING_MANAGE: 'scoring:manage',
  MODERATE_CONTENT: 'moderation:manage',
  PAYMENTS_VERIFY: 'payments:verify',
  SETTINGS_MANAGE: 'settings:manage',
  REPORTS_MANAGE: 'reports:manage',
} as const;

export const ROLE_PERMISSIONS: Record<AdminRoleCode, readonly string[]> = {
  [AdminRoleCode.SUPER_ADMIN]: Object.values(ADMIN_PERMISSIONS),
  [AdminRoleCode.QUESTION_ADMIN]: [
    ADMIN_PERMISSIONS.ADMIN_READ,
    ADMIN_PERMISSIONS.QUESTIONS_MANAGE,
  ],
  [AdminRoleCode.SCORING_ADMIN]: [
    ADMIN_PERMISSIONS.ADMIN_READ,
    ADMIN_PERMISSIONS.SCORING_MANAGE,
  ],
  [AdminRoleCode.MODERATOR]: [
    ADMIN_PERMISSIONS.ADMIN_READ,
    ADMIN_PERMISSIONS.USERS_READ,
    ADMIN_PERMISSIONS.USERS_VERIFY_CHANGES,
    ADMIN_PERMISSIONS.MODERATE_CONTENT,
  ],
  [AdminRoleCode.PAYMENT_ADMIN]: [
    ADMIN_PERMISSIONS.ADMIN_READ,
    ADMIN_PERMISSIONS.PAYMENTS_VERIFY,
  ],
};

/**
 * Resolves effective permissions from the supported role definition and DB role permissions.
 */
export function resolveAdminPermissions(
  role: AdminRoleCode,
  dbPermissionCodes: string[] = [],
): string[] {
  const canonical = ROLE_PERMISSIONS[role] ?? [];
  return Array.from(new Set([...canonical, ...dbPermissionCodes]));
}
