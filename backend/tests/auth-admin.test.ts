import { AdminRoleCode } from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetUser,
  mockAdminFindUnique,
  mockAdminFindMany,
  mockAdminCreate,
  mockAdminUpdate,
  mockAdminRoleFindUnique,
  mockAuditLogCreate,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockAdminFindUnique: vi.fn(),
  mockAdminFindMany: vi.fn(),
  mockAdminCreate: vi.fn(),
  mockAdminUpdate: vi.fn(),
  mockAdminRoleFindUnique: vi.fn(),
  mockAuditLogCreate: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    PORT: 3000,
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_ANON_KEY: 'test-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-secret',
  },
}));

vi.mock('../src/database/prisma', () => ({
  prisma: {
    adminUser: {
      findUnique: mockAdminFindUnique,
      findMany: mockAdminFindMany,
      create: mockAdminCreate,
      update: mockAdminUpdate,
    },
    adminRole: {
      findUnique: mockAdminRoleFindUnique,
    },
    adminAuditLog: {
      create: mockAuditLogCreate,
    },
    $transaction: mockTransaction,
  },
  disconnectDatabase: vi.fn(),
}));

import { app } from '../src/app';
import { adminService } from '../src/modules/admins/admin.service';

const SUPER_ADMIN_UUID = '11111111-1111-4111-8111-111111111111';
const SUPER_ADMIN_AUTH_UUID = '22222222-2222-4222-8222-222222222222';
const TARGET_ADMIN_UUID = '33333333-3333-4333-8333-333333333333';
const TARGET_AUTH_UUID = '44444444-4444-4444-8444-444444444444';
const MODERATOR_ADMIN_UUID = '55555555-5555-4555-8555-555555555555';
const MODERATOR_AUTH_UUID = '66666666-6666-4666-8666-666666666666';

function makeAdminRecord(
  id: string,
  supabaseAuthId: string,
  roleCode: AdminRoleCode,
  isActive = true,
) {
  return {
    id,
    supabaseAuthId,
    email: `${roleCode.toLowerCase()}@pairly.test`,
    displayName: `Test ${roleCode}`,
    roleId: `role-${roleCode}`,
    isActive,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    role: {
      id: `role-${roleCode}`,
      code: roleCode,
      name: roleCode,
      rolePermissions: [],
    },
  };
}

describe('Supabase Auth & Admin Role Authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        adminUser: {
          findUnique: mockAdminFindUnique,
          create: mockAdminCreate,
          update: mockAdminUpdate,
        },
        adminRole: {
          findUnique: mockAdminRoleFindUnique,
        },
        adminAuditLog: {
          create: mockAuditLogCreate,
        },
      }),
    );
  });

  it('rejects missing authentication token with 401', async () => {
    const response = await request(app).get('/api/v1/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.status).toBe('error');
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('rejects invalid token with 401', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'invalid JWT' },
    });

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid-token');

    expect(response.status).toBe(401);
    expect(response.body.status).toBe('error');
  });

  it('rejects expired token with 401', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'JWT expired' },
    });

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer expired-token');

    expect(response.status).toBe(401);
    expect(response.body.message).toMatch(/invalid or expired/i);
  });

  it('rejects normal user (valid Supabase token not linked to AdminUser) with 403', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: '99999999-9999-4999-8999-999999999999', email: 'user@example.com' } },
      error: null,
    });
    mockAdminFindUnique.mockResolvedValueOnce(null);

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer normal-user-token');

    expect(response.status).toBe(403);
    expect(response.body.status).toBe('error');
  });

  it('rejects inactive administrator account with 403', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: MODERATOR_AUTH_UUID, email: 'mod@pairly.test' } },
      error: null,
    });
    mockAdminFindUnique.mockResolvedValueOnce(
      makeAdminRecord(MODERATOR_ADMIN_UUID, MODERATOR_AUTH_UUID, AdminRoleCode.MODERATOR, false),
    );

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer inactive-admin-token');

    expect(response.status).toBe(403);
    expect(response.body.message).toMatch(/inactive/i);
  });

  it('authenticates valid admin and never leaks service-role key or tokens', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: SUPER_ADMIN_AUTH_UUID, email: 'super@pairly.test' } },
      error: null,
    });
    mockAdminFindUnique.mockResolvedValueOnce(
      makeAdminRecord(SUPER_ADMIN_UUID, SUPER_ADMIN_AUTH_UUID, AdminRoleCode.SUPER_ADMIN),
    );

    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer valid-super-token');

    expect(response.status).toBe(200);
    expect(response.body.data.admin).toMatchObject({
      id: SUPER_ADMIN_UUID,
      supabaseAuthId: SUPER_ADMIN_AUTH_UUID,
      role: 'SUPER_ADMIN',
      isActive: true,
    });
    expect(JSON.stringify(response.body)).not.toContain('test-service-role-key-secret');
  });

  it('prevents non-SUPER_ADMIN roles from creating or removing administrators via API and service', async () => {
    const nonSuperRoles: AdminRoleCode[] = [
      AdminRoleCode.QUESTION_ADMIN,
      AdminRoleCode.SCORING_ADMIN,
      AdminRoleCode.MODERATOR,
      AdminRoleCode.PAYMENT_ADMIN,
    ];

    for (const role of nonSuperRoles) {
      mockGetUser.mockResolvedValueOnce({
        data: { user: { id: MODERATOR_AUTH_UUID } },
        error: null,
      });
      mockAdminFindUnique.mockResolvedValueOnce(
        makeAdminRecord(MODERATOR_ADMIN_UUID, MODERATOR_AUTH_UUID, role),
      );

      const createRes = await request(app)
        .post('/api/v1/admins')
        .set('Authorization', 'Bearer valid-role-token')
        .send({
          supabaseAuthId: TARGET_AUTH_UUID,
          displayName: 'New Admin',
          roleCode: AdminRoleCode.PAYMENT_ADMIN,
        });

      expect(createRes.status).toBe(403);

      await expect(
        adminService.createAdmin(
          {
            id: MODERATOR_ADMIN_UUID,
            supabaseAuthId: MODERATOR_AUTH_UUID,
            email: 'mod@pairly.test',
            displayName: 'Non Super',
            role,
            permissions: [],
            isActive: true,
          },
          {
            supabaseAuthId: TARGET_AUTH_UUID,
            displayName: 'New Admin',
            roleCode: AdminRoleCode.PAYMENT_ADMIN,
          },
        ),
      ).rejects.toMatchObject({ statusCode: 403 });

      await expect(
        adminService.removeAdmin(
          {
            id: MODERATOR_ADMIN_UUID,
            supabaseAuthId: MODERATOR_AUTH_UUID,
            email: 'mod@pairly.test',
            displayName: 'Non Super',
            role,
            permissions: [],
            isActive: true,
          },
          TARGET_ADMIN_UUID,
        ),
      ).rejects.toMatchObject({ statusCode: 403 });
    }
  });

  it('allows SUPER_ADMIN to create and remove administrators and writes audit logs', async () => {
    // Create admin
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: SUPER_ADMIN_AUTH_UUID } },
      error: null,
    });
    // First call: authenticateAdmin; Second/Third inside transaction: uniqueness checks
    mockAdminFindUnique
      .mockResolvedValueOnce(
        makeAdminRecord(SUPER_ADMIN_UUID, SUPER_ADMIN_AUTH_UUID, AdminRoleCode.SUPER_ADMIN),
      )
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    mockAdminRoleFindUnique.mockResolvedValueOnce({
      id: 'role-PAYMENT_ADMIN',
      code: AdminRoleCode.PAYMENT_ADMIN,
      name: 'Payment Admin',
    });

    const createdRecord = makeAdminRecord(
      TARGET_ADMIN_UUID,
      TARGET_AUTH_UUID,
      AdminRoleCode.PAYMENT_ADMIN,
    );
    mockAdminCreate.mockResolvedValueOnce(createdRecord);
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-1' });

    const createRes = await request(app)
      .post('/api/v1/admins')
      .set('Authorization', 'Bearer super-token')
      .send({
        supabaseAuthId: TARGET_AUTH_UUID,
        displayName: 'Test PAYMENT_ADMIN',
        email: 'payment_admin@pairly.test',
        roleCode: 'PAYMENT_ADMIN',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.admin.role).toBe('PAYMENT_ADMIN');
    expect(mockAuditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          adminUserId: SUPER_ADMIN_UUID,
          action: 'ADMIN_CREATED',
          entityType: 'AdminUser',
          entityId: TARGET_ADMIN_UUID,
        }),
      }),
    );

    // Remove admin
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: SUPER_ADMIN_AUTH_UUID } },
      error: null,
    });
    mockAdminFindUnique
      .mockResolvedValueOnce(
        makeAdminRecord(SUPER_ADMIN_UUID, SUPER_ADMIN_AUTH_UUID, AdminRoleCode.SUPER_ADMIN),
      )
      .mockResolvedValueOnce(createdRecord);
    mockAdminUpdate.mockResolvedValueOnce({ ...createdRecord, isActive: false });
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-2' });

    const deleteRes = await request(app)
      .delete(`/api/v1/admins/${TARGET_ADMIN_UUID}`)
      .set('Authorization', 'Bearer super-token');

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.admin.isActive).toBe(false);
    expect(mockAuditLogCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          adminUserId: SUPER_ADMIN_UUID,
          action: 'ADMIN_REMOVED',
          entityType: 'AdminUser',
          entityId: TARGET_ADMIN_UUID,
        }),
      }),
    );
  });

  it('documents /api/v1 endpoints in Swagger/OpenAPI spec', async () => {
    const response = await request(app).get('/api/docs.json');

    expect(response.status).toBe(200);
    expect(response.body.paths).toHaveProperty('/api/health');
    expect(response.body.paths).toHaveProperty('/api/v1/auth/me');
    expect(response.body.paths).toHaveProperty('/api/v1/admins');
    expect(response.body.paths).toHaveProperty('/api/v1/users/{id}');
  });
});
