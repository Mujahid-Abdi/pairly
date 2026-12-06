import {
  AccountStatus,
  AdminRoleCode,
  ChangeRequestStatus,
  ChangeRequestType,
  Gender,
  Language,
  Religion,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetUser,
  mockUserFindUnique,
  mockUserUpdate,
  mockChangeRequestFindFirst,
  mockChangeRequestFindUnique,
  mockChangeRequestFindMany,
  mockChangeRequestCreate,
  mockChangeRequestUpdate,
  mockAdminFindUnique,
  mockAuditLogCreate,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockChangeRequestFindFirst: vi.fn(),
  mockChangeRequestFindUnique: vi.fn(),
  mockChangeRequestFindMany: vi.fn(),
  mockChangeRequestCreate: vi.fn(),
  mockChangeRequestUpdate: vi.fn(),
  mockAdminFindUnique: vi.fn(),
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
    user: {
      findUnique: mockUserFindUnique,
      update: mockUserUpdate,
    },
    userAccountChangeRequest: {
      findFirst: mockChangeRequestFindFirst,
      findUnique: mockChangeRequestFindUnique,
      findMany: mockChangeRequestFindMany,
      create: mockChangeRequestCreate,
      update: mockChangeRequestUpdate,
    },
    adminUser: {
      findUnique: mockAdminFindUnique,
    },
    adminAuditLog: {
      create: mockAuditLogCreate,
    },
    $transaction: mockTransaction,
  },
  disconnectDatabase: vi.fn(),
}));

import { app } from '../src/app';
import { userService, validateMinimumAge } from '../src/modules/users/user.service';

const USER_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHANGE_REQUEST_UUID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MODERATOR_UUID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const MODERATOR_AUTH_UUID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const samplePublicDbUser = {
  id: USER_UUID,
  telegramId: BigInt('123456789'),
  telegramUsername: 'abebe_t',
  displayName: 'Abebe Tadesse',
  preferredLanguage: Language.ENGLISH,
  religion: Religion.CHRISTIAN,
  gender: Gender.MALE,
  accountStatus: AccountStatus.ACTIVE,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

function mockAuthenticatedAdmin(roleCode: AdminRoleCode) {
  mockGetUser.mockResolvedValueOnce({
    data: { user: { id: MODERATOR_AUTH_UUID } },
    error: null,
  });
  mockAdminFindUnique.mockResolvedValueOnce({
    id: MODERATOR_UUID,
    supabaseAuthId: MODERATOR_AUTH_UUID,
    email: `${roleCode.toLowerCase()}@pairly.test`,
    displayName: `Test ${roleCode}`,
    isActive: true,
    role: {
      code: roleCode,
      name: roleCode,
      rolePermissions: [],
    },
  });
}

describe('User Management Foundation & Endpoint Security', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        user: {
          update: mockUserUpdate,
        },
        userAccountChangeRequest: {
          findUnique: mockChangeRequestFindUnique,
          update: mockChangeRequestUpdate,
        },
        adminAuditLog: {
          create: mockAuditLogCreate,
        },
      }),
    );
  });

  it('rejects unauthenticated profile access with 401', async () => {
    const byIdRes = await request(app).get(`/api/v1/users/${USER_UUID}`);
    expect(byIdRes.status).toBe(401);

    const byTgRes = await request(app).get('/api/v1/users/telegram/123456789');
    expect(byTgRes.status).toBe(401);

    const changeReqListRes = await request(app).get(
      `/api/v1/users/${USER_UUID}/change-requests`,
    );
    expect(changeReqListRes.status).toBe(401);

    expect(mockUserFindUnique).not.toHaveBeenCalled();
  });

  it('rejects unauthenticated profile updates and change-request creation with 401', async () => {
    const patchRes = await request(app)
      .patch(`/api/v1/users/${USER_UUID}`)
      .send({ displayName: 'Impersonator' });
    expect(patchRes.status).toBe(401);

    const createReqRes = await request(app)
      .post(`/api/v1/users/${USER_UUID}/change-requests`)
      .send({ requestType: 'RELIGION', requestedReligion: 'MUSLIM' });
    expect(createReqRes.status).toBe(401);

    expect(mockUserUpdate).not.toHaveBeenCalled();
    expect(mockChangeRequestCreate).not.toHaveBeenCalled();
  });

  it('rejects unauthorized callers (normal Supabase user and non-user-admin roles) with 403', async () => {
    // Valid Supabase user who is not an admin
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' } },
      error: null,
    });
    mockAdminFindUnique.mockResolvedValueOnce(null);

    const normalUserRes = await request(app)
      .get(`/api/v1/users/${USER_UUID}`)
      .set('Authorization', 'Bearer user-token');
    expect(normalUserRes.status).toBe(403);

    // Non-authorized admin roles
    for (const role of [
      AdminRoleCode.PAYMENT_ADMIN,
      AdminRoleCode.QUESTION_ADMIN,
      AdminRoleCode.SCORING_ADMIN,
    ]) {
      mockAuthenticatedAdmin(role);
      const getRes = await request(app)
        .get(`/api/v1/users/${USER_UUID}`)
        .set('Authorization', 'Bearer admin-token');
      expect(getRes.status).toBe(403);

      mockAuthenticatedAdmin(role);
      const patchRes = await request(app)
        .patch(`/api/v1/users/${USER_UUID}`)
        .set('Authorization', 'Bearer admin-token')
        .send({ displayName: 'Blocked Update' });
      expect(patchRes.status).toBe(403);
    }

    expect(mockUserFindUnique).not.toHaveBeenCalled();
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('allows authorized MODERATOR to retrieve user profiles without exposing dateOfBirth', async () => {
    mockAuthenticatedAdmin(AdminRoleCode.MODERATOR);
    mockUserFindUnique.mockResolvedValueOnce({
      ...samplePublicDbUser,
      dateOfBirth: new Date('1998-05-10T00:00:00.000Z'),
    });

    const byIdRes = await request(app)
      .get(`/api/v1/users/${USER_UUID}`)
      .set('Authorization', 'Bearer mod-token');

    expect(byIdRes.status).toBe(200);
    expect(byIdRes.body.data.user).toMatchObject({
      id: USER_UUID,
      telegramId: '123456789',
      displayName: 'Abebe Tadesse',
      preferredLanguage: 'ENGLISH',
      religion: 'CHRISTIAN',
      gender: 'MALE',
    });
    expect(byIdRes.body.data.user).not.toHaveProperty('dateOfBirth');

    mockAuthenticatedAdmin(AdminRoleCode.SUPER_ADMIN);
    mockUserFindUnique.mockResolvedValueOnce({
      ...samplePublicDbUser,
      dateOfBirth: new Date('1998-05-10T00:00:00.000Z'),
    });

    const byTgRes = await request(app)
      .get('/api/v1/users/telegram/123456789')
      .set('Authorization', 'Bearer super-token');
    expect(byTgRes.status).toBe(200);
    expect(byTgRes.body.data.user.telegramId).toBe('123456789');
    expect(byTgRes.body.data.user).not.toHaveProperty('dateOfBirth');
  });

  it('allows authorized update of displayName and supported preferredLanguage, and preserves internal service', async () => {
    mockAuthenticatedAdmin(AdminRoleCode.MODERATOR);
    mockUserFindUnique.mockResolvedValueOnce({
      id: USER_UUID,
      accountStatus: AccountStatus.ACTIVE,
    });
    mockUserUpdate.mockResolvedValueOnce({
      ...samplePublicDbUser,
      displayName: 'Abebe Bikila',
      preferredLanguage: Language.AFAN_OROMO,
    });

    const response = await request(app)
      .patch(`/api/v1/users/${USER_UUID}`)
      .set('Authorization', 'Bearer mod-token')
      .send({
        displayName: 'Abebe Bikila',
        preferredLanguage: 'AFAN_OROMO',
      });

    expect(response.status).toBe(200);
    expect(response.body.data.user.displayName).toBe('Abebe Bikila');
    expect(response.body.data.user.preferredLanguage).toBe('AFAN_OROMO');
    expect(response.body.data.user).not.toHaveProperty('dateOfBirth');

    // Trusted internal service call remains directly usable
    mockUserFindUnique.mockResolvedValueOnce({
      id: USER_UUID,
      accountStatus: AccountStatus.ACTIVE,
    });
    mockUserUpdate.mockResolvedValueOnce({
      ...samplePublicDbUser,
      preferredLanguage: Language.AMHARIC,
    });

    const internalUpdated = await userService.updateUserProfile(USER_UUID, {
      preferredLanguage: Language.AMHARIC,
    });
    expect(internalUpdated.preferredLanguage).toBe('AMHARIC');
  });

  it('rejects unsupported preferredLanguage values', async () => {
    mockAuthenticatedAdmin(AdminRoleCode.MODERATOR);

    const response = await request(app)
      .patch(`/api/v1/users/${USER_UUID}`)
      .set('Authorization', 'Bearer mod-token')
      .send({
        preferredLanguage: 'FRENCH',
      });

    expect(response.status).toBe(400);
    expect(response.body.status).toBe('error');
    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('prevents direct modification of protected profile fields (religion, gender, dateOfBirth)', async () => {
    for (const protectedPayload of [
      { religion: 'MUSLIM' },
      { gender: 'FEMALE' },
      { dateOfBirth: '1999-01-01' },
      { displayName: 'New Name', religion: 'MUSLIM' },
    ]) {
      mockAuthenticatedAdmin(AdminRoleCode.SUPER_ADMIN);

      const response = await request(app)
        .patch(`/api/v1/users/${USER_UUID}`)
        .set('Authorization', 'Bearer super-token')
        .send(protectedPayload);

      expect(response.status).toBe(400);
      expect(response.body.status).toBe('error');
    }

    expect(mockUserUpdate).not.toHaveBeenCalled();
  });

  it('validates minimum age of 18 accurately', () => {
    const refDate = new Date('2026-12-03T00:00:00.000Z');

    expect(validateMinimumAge('2008-12-03', 18, refDate)).toEqual(
      new Date('2008-12-03T00:00:00.000Z'),
    );

    expect(() => validateMinimumAge('2008-12-04', 18, refDate)).toThrow(
      /at least 18 years old/i,
    );

    expect(() => validateMinimumAge('2027-01-01', 18, refDate)).toThrow(
      /cannot be in the future/i,
    );

    expect(() => validateMinimumAge('2000-02-30', 18, refDate)).toThrow(
      /invalid calendar date/i,
    );
  });

  it('rejects protected DATE_OF_BIRTH change requests for users under 18', async () => {
    mockAuthenticatedAdmin(AdminRoleCode.MODERATOR);
    mockUserFindUnique.mockResolvedValueOnce({
      id: USER_UUID,
      accountStatus: AccountStatus.ACTIVE,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
    });

    const response = await request(app)
      .post(`/api/v1/users/${USER_UUID}/change-requests`)
      .set('Authorization', 'Bearer mod-token')
      .send({
        requestType: 'DATE_OF_BIRTH',
        requestedDateOfBirth: '2012-01-01',
        reason: 'Entered wrong birth year',
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/at least 18/i);
    expect(mockChangeRequestCreate).not.toHaveBeenCalled();
  });

  it('creates protected change request and allows MODERATOR approval with transaction + audit log', async () => {
    mockAuthenticatedAdmin(AdminRoleCode.MODERATOR);
    mockUserFindUnique.mockResolvedValueOnce({
      id: USER_UUID,
      accountStatus: AccountStatus.ACTIVE,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
    });
    mockChangeRequestFindFirst.mockResolvedValueOnce(null);
    mockChangeRequestCreate.mockResolvedValueOnce({
      id: CHANGE_REQUEST_UUID,
      userId: USER_UUID,
      requestType: ChangeRequestType.RELIGION,
      status: ChangeRequestStatus.PENDING,
      requestedReligion: Religion.MUSLIM,
      requestedGender: null,
      requestedDateOfBirth: null,
      reason: 'Profile correction',
      reviewNote: null,
      reviewedAt: null,
      createdAt: new Date('2026-12-03T08:00:00.000Z'),
      updatedAt: new Date('2026-12-03T08:00:00.000Z'),
    });

    const createRes = await request(app)
      .post(`/api/v1/users/${USER_UUID}/change-requests`)
      .set('Authorization', 'Bearer mod-token')
      .send({
        requestType: 'RELIGION',
        requestedReligion: 'MUSLIM',
        reason: 'Profile correction',
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.changeRequest.status).toBe('PENDING');
    expect(createRes.body.data.changeRequest).not.toHaveProperty('previousSnapshot');

    // Admin review by MODERATOR
    mockAuthenticatedAdmin(AdminRoleCode.MODERATOR);
    mockChangeRequestFindUnique.mockResolvedValueOnce({
      id: CHANGE_REQUEST_UUID,
      userId: USER_UUID,
      requestType: ChangeRequestType.RELIGION,
      status: ChangeRequestStatus.PENDING,
      requestedReligion: Religion.MUSLIM,
      requestedGender: null,
      requestedDateOfBirth: null,
      user: { id: USER_UUID },
    });
    mockUserUpdate.mockResolvedValueOnce({
      ...samplePublicDbUser,
      religion: Religion.MUSLIM,
    });
    mockChangeRequestUpdate.mockResolvedValueOnce({
      id: CHANGE_REQUEST_UUID,
      userId: USER_UUID,
      requestType: ChangeRequestType.RELIGION,
      status: ChangeRequestStatus.APPROVED,
      requestedReligion: Religion.MUSLIM,
      requestedGender: null,
      requestedDateOfBirth: null,
      reason: 'Profile correction',
      reviewNote: 'Verified',
      reviewedAt: new Date('2026-12-03T08:05:00.000Z'),
      createdAt: new Date('2026-12-03T08:00:00.000Z'),
      updatedAt: new Date('2026-12-03T08:05:00.000Z'),
    });
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-cr-1' });

    const reviewRes = await request(app)
      .patch(`/api/v1/users/change-requests/${CHANGE_REQUEST_UUID}/review`)
      .set('Authorization', 'Bearer mod-token')
      .send({
        decision: 'APPROVED',
        reviewNote: 'Verified',
      });

    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.changeRequest.status).toBe('APPROVED');
    expect(mockUserUpdate).toHaveBeenCalledWith({
      where: { id: USER_UUID },
      data: { religion: Religion.MUSLIM },
    });
    expect(mockAuditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          adminUserId: MODERATOR_UUID,
          action: 'USER_CHANGE_REQUEST_APPROVED',
          entityType: 'UserAccountChangeRequest',
          entityId: CHANGE_REQUEST_UUID,
        }),
      }),
    );
  });

  it('forbids PAYMENT_ADMIN from reviewing protected user profile change requests', async () => {
    mockAuthenticatedAdmin(AdminRoleCode.PAYMENT_ADMIN);

    const reviewRes = await request(app)
      .patch(`/api/v1/users/change-requests/${CHANGE_REQUEST_UUID}/review`)
      .set('Authorization', 'Bearer payment-token')
      .send({
        decision: 'APPROVED',
      });

    expect(reviewRes.status).toBe(403);
    expect(mockChangeRequestUpdate).not.toHaveBeenCalled();
  });
});
