import { AdminRoleCode } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS, resolveAdminPermissions } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import type {
  AdminProfileDto,
  CreateAdminInput,
  UpdateAdminRoleInput,
} from './admin.types';

function assertSuperAdmin(actor: AuthenticatedAdmin): void {
  if (!actor.isActive || actor.role !== AdminRoleCode.SUPER_ADMIN) {
    throw new AppError('Only SUPER_ADMIN may perform this administrator action', 403);
  }
}

function toAdminProfileDto(admin: {
  id: string;
  supabaseAuthId: string;
  email: string | null;
  displayName: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  role: {
    code: AdminRoleCode;
    name: string;
    rolePermissions: Array<{ permission: { code: string } }>;
  };
}): AdminProfileDto {
  const dbPermissions = admin.role.rolePermissions.map((rp) => rp.permission.code);
  return {
    id: admin.id,
    supabaseAuthId: admin.supabaseAuthId,
    email: admin.email,
    displayName: admin.displayName,
    role: admin.role.code,
    roleName: admin.role.name,
    permissions: resolveAdminPermissions(admin.role.code, dbPermissions),
    isActive: admin.isActive,
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
  };
}

const adminInclude = {
  role: {
    include: {
      rolePermissions: {
        include: {
          permission: true,
        },
      },
    },
  },
} as const;

export const adminService = {
  /**
   * Lists all administrator accounts (SUPER_ADMIN only).
   */
  async listAdmins(actor: AuthenticatedAdmin): Promise<AdminProfileDto[]> {
    assertSuperAdmin(actor);

    const admins = await prisma.adminUser.findMany({
      include: adminInclude,
      orderBy: { createdAt: 'desc' },
    });

    return admins.map(toAdminProfileDto);
  },

  /**
   * Retrieves an administrator profile by ID (SUPER_ADMIN or self).
   */
  async getAdminById(
    actor: AuthenticatedAdmin,
    adminId: string,
  ): Promise<AdminProfileDto> {
    if (actor.id !== adminId) {
      assertSuperAdmin(actor);
    }

    const admin = await prisma.adminUser.findUnique({
      where: { id: adminId },
      include: adminInclude,
    });

    if (!admin) {
      throw new AppError('Administrator not found', 404);
    }

    return toAdminProfileDto(admin);
  },

  /**
   * Creates a new administrator linked to Supabase Auth UUID and records an audit log.
   */
  async createAdmin(
    actor: AuthenticatedAdmin,
    input: CreateAdminInput,
    ipAddress?: string,
  ): Promise<AdminProfileDto> {
    assertSuperAdmin(actor);

    return prisma.$transaction(async (tx) => {
      const role = await tx.adminRole.findUnique({
        where: { code: input.roleCode },
      });

      if (!role) {
        throw new AppError(`Administrator role ${input.roleCode} is not configured`, 400);
      }

      const existingByAuth = await tx.adminUser.findUnique({
        where: { supabaseAuthId: input.supabaseAuthId },
      });

      if (existingByAuth) {
        throw new AppError('An administrator with this Supabase Auth UUID already exists', 409);
      }

      if (input.email) {
        const existingByEmail = await tx.adminUser.findUnique({
          where: { email: input.email },
        });
        if (existingByEmail) {
          throw new AppError('An administrator with this email already exists', 409);
        }
      }

      const created = await tx.adminUser.create({
        data: {
          supabaseAuthId: input.supabaseAuthId,
          displayName: input.displayName,
          email: input.email ?? null,
          roleId: role.id,
          isActive: true,
        },
        include: adminInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ADMIN_CREATED',
          entityType: 'AdminUser',
          entityId: created.id,
          metadata: {
            supabaseAuthId: created.supabaseAuthId,
            roleCode: input.roleCode,
            displayName: created.displayName,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toAdminProfileDto(created);
    });
  },

  /**
   * Assigns a supported role to an existing administrator and records an audit log.
   */
  async updateAdminRole(
    actor: AuthenticatedAdmin,
    targetAdminId: string,
    input: UpdateAdminRoleInput,
    ipAddress?: string,
  ): Promise<AdminProfileDto> {
    assertSuperAdmin(actor);

    return prisma.$transaction(async (tx) => {
      const targetAdmin = await tx.adminUser.findUnique({
        where: { id: targetAdminId },
        include: adminInclude,
      });

      if (!targetAdmin) {
        throw new AppError('Administrator not found', 404);
      }

      if (
        actor.id === targetAdminId &&
        input.roleCode !== AdminRoleCode.SUPER_ADMIN
      ) {
        throw new AppError('SUPER_ADMIN cannot demote their own account', 400);
      }

      const targetRole = await tx.adminRole.findUnique({
        where: { code: input.roleCode },
      });

      if (!targetRole) {
        throw new AppError(`Administrator role ${input.roleCode} is not configured`, 400);
      }

      const updated = await tx.adminUser.update({
        where: { id: targetAdminId },
        data: { roleId: targetRole.id },
        include: adminInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ADMIN_ROLE_UPDATED',
          entityType: 'AdminUser',
          entityId: updated.id,
          metadata: {
            previousRole: targetAdmin.role.code,
            newRole: input.roleCode,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toAdminProfileDto(updated);
    });
  },

  /**
   * Deactivates/removes an administrator (preserving audit trail integrity) and logs the action.
   */
  async removeAdmin(
    actor: AuthenticatedAdmin,
    targetAdminId: string,
    ipAddress?: string,
  ): Promise<AdminProfileDto> {
    assertSuperAdmin(actor);

    if (actor.id === targetAdminId) {
      throw new AppError('SUPER_ADMIN cannot remove their own account', 400);
    }

    return prisma.$transaction(async (tx) => {
      const targetAdmin = await tx.adminUser.findUnique({
        where: { id: targetAdminId },
        include: adminInclude,
      });

      if (!targetAdmin) {
        throw new AppError('Administrator not found', 404);
      }

      if (!targetAdmin.isActive) {
        throw new AppError('Administrator is already removed/inactive', 400);
      }

      const deactivated = await tx.adminUser.update({
        where: { id: targetAdminId },
        data: { isActive: false },
        include: adminInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ADMIN_REMOVED',
          entityType: 'AdminUser',
          entityId: deactivated.id,
          metadata: {
            removedAdminId: deactivated.id,
            roleCode: targetAdmin.role.code,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toAdminProfileDto(deactivated);
    });
  },

  /**
   * Checks whether an active administrator has all requested permissions.
   */
  async checkAdminPermissions(
    adminId: string,
    requiredPermissions: string[],
  ): Promise<boolean> {
    const admin = await prisma.adminUser.findUnique({
      where: { id: adminId },
      include: adminInclude,
    });

    if (!admin || !admin.isActive) {
      return false;
    }

    if (admin.role.code === AdminRoleCode.SUPER_ADMIN) {
      return true;
    }

    const effective = resolveAdminPermissions(
      admin.role.code,
      admin.role.rolePermissions.map((rp) => rp.permission.code),
    );

    return requiredPermissions.every((perm) => effective.includes(perm));
  },

  async listAuditLogs(actor: AuthenticatedAdmin, limit = 150) {
    const allowed =
      actor.isActive &&
      (actor.role === AdminRoleCode.SUPER_ADMIN ||
        actor.permissions.includes(ADMIN_PERMISSIONS.AUDIT_READ));
    if (!allowed) {
      throw new AppError('Insufficient permissions to view audit logs', 403);
    }

    const logs = await prisma.adminAuditLog.findMany({
      include: {
        adminUser: {
          select: {
            id: true,
            displayName: true,
            email: true,
            role: { select: { code: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return logs.map((l) => ({
      id: l.id,
      adminUserId: l.adminUserId,
      adminDisplayName: l.adminUser.displayName,
      adminEmail: l.adminUser.email,
      adminRole: l.adminUser.role.code,
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      metadata: l.metadata,
      ipAddress: l.ipAddress,
      createdAt: l.createdAt,
    }));
  },
};
