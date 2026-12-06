import { AdminRoleCode, type PrismaClient } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import {
  ADMIN_ROLE_DEFINITIONS,
  seedAdminRolesAndPermissions,
} from '../prisma/seed';

function createInMemorySeedPrisma() {
  const roles = new Map<AdminRoleCode, { id: string; code: AdminRoleCode; name: string; description: string }>();
  const permissions = new Map<string, { id: string; code: string; description: string | null }>();
  const rolePermissions = new Set<string>();
  const adminUserCreate = vi.fn();

  let seq = 1;

  const tx = {
    adminRole: {
      upsert: vi.fn(
        async ({
          where,
          update,
          create,
        }: {
          where: { code: AdminRoleCode };
          update: { name: string; description: string };
          create: { code: AdminRoleCode; name: string; description: string };
        }) => {
          const existing = roles.get(where.code);
          if (existing) {
            const updated = { ...existing, ...update };
            roles.set(where.code, updated);
            return updated;
          }
          const created = { id: `role-${seq++}`, ...create };
          roles.set(where.code, created);
          return created;
        },
      ),
    },
    adminPermission: {
      upsert: vi.fn(
        async ({
          where,
          update,
          create,
        }: {
          where: { code: string };
          update: { description: string | null };
          create: { code: string; description: string | null };
        }) => {
          const existing = permissions.get(where.code);
          if (existing) {
            const updated = { ...existing, ...update };
            permissions.set(where.code, updated);
            return updated;
          }
          const created = { id: `perm-${seq++}`, ...create };
          permissions.set(where.code, created);
          return created;
        },
      ),
    },
    adminRolePermission: {
      upsert: vi.fn(
        async ({
          where,
        }: {
          where: { roleId_permissionId: { roleId: string; permissionId: string } };
        }) => {
          const key = `${where.roleId_permissionId.roleId}:${where.roleId_permissionId.permissionId}`;
          rolePermissions.add(key);
          return where.roleId_permissionId;
        },
      ),
    },
    adminUser: {
      create: adminUserCreate,
    },
  };

  const client = {
    $transaction: vi.fn(async (cb: (clientTx: typeof tx) => Promise<unknown>) => cb(tx)),
    adminUser: {
      create: adminUserCreate,
    },
  } as unknown as PrismaClient;

  return { client, roles, permissions, rolePermissions, adminUserCreate };
}

describe('Admin Role Seed Process', () => {
  it('seeds all five supported administrator roles idempotently without duplicates', async () => {
    const { client, roles, permissions, rolePermissions, adminUserCreate } =
      createInMemorySeedPrisma();

    const firstRun = await seedAdminRolesAndPermissions(client);
    const firstRolePermCount = rolePermissions.size;

    expect(firstRun.rolesCount).toBe(5);
    expect(Array.from(roles.keys()).sort()).toEqual([
      AdminRoleCode.MODERATOR,
      AdminRoleCode.PAYMENT_ADMIN,
      AdminRoleCode.QUESTION_ADMIN,
      AdminRoleCode.SCORING_ADMIN,
      AdminRoleCode.SUPER_ADMIN,
    ]);
    expect(ADMIN_ROLE_DEFINITIONS).toHaveLength(5);

    // Run seed a second time to verify idempotency
    const secondRun = await seedAdminRolesAndPermissions(client);

    expect(secondRun.rolesCount).toBe(5);
    expect(roles.size).toBe(5);
    expect(permissions.size).toBe(firstRun.permissionsCount);
    expect(rolePermissions.size).toBe(firstRolePermCount);

    // Must never auto-create any AdminUser / Super Admin account
    expect(adminUserCreate).not.toHaveBeenCalled();
  });
});
