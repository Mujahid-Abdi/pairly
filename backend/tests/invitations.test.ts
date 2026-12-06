import {
  AccountStatus,
  AdminRoleCode,
  AssessmentQuestionSource,
  AssessmentStatus,
  ChangeRequestStatus,
  ChangeRequestType,
  Gender,
  InvitationStatus,
  InvitationType,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  Religion,
  SystemSettingKey,
} from '@prisma/client';
import request from 'supertest';
import type { Context } from 'telegraf';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetUser,
  mockAdminFindUnique,
  store,
  mockPrisma,
} = vi.hoisted(() => {
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `00000000-0000-4000-9000-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    userBlocks: [] as any[],
    accountChangeRequests: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    invitations: new Map<string, any>(),
    userPackages: new Map<string, any>(),
    allowanceBuckets: new Map<string, any>(),
    allowanceTransactions: [] as any[],
    notifications: [] as any[],
    auditLogs: [] as any[],
  };

  function cloneState() {
    return {
      assessments: new Map(
        [...state.assessments.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      participants: state.participants.map((p) => ({ ...p })),
      invitations: new Map(
        [...state.invitations.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      userPackages: new Map(
        [...state.userPackages.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      allowanceBuckets: new Map(
        [...state.allowanceBuckets.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      allowanceTransactions: state.allowanceTransactions.map((t) => ({ ...t })),
      notifications: state.notifications.map((n) => ({ ...n })),
      auditLogs: [...state.auditLogs],
      systemSettings: new Map(state.systemSettings),
    };
  }

  function restoreState(snap: ReturnType<typeof cloneState>) {
    state.assessments = snap.assessments;
    state.participants = snap.participants;
    state.invitations = snap.invitations;
    state.userPackages = snap.userPackages;
    state.allowanceBuckets = snap.allowanceBuckets;
    state.allowanceTransactions = snap.allowanceTransactions;
    state.notifications = snap.notifications;
    state.auditLogs = snap.auditLogs;
    state.systemSettings = snap.systemSettings;
  }

  const getUser = vi.fn();
  const adminFindUnique = vi.fn();
  let txQueue: Promise<unknown> = Promise.resolve();

  const db = {
    adminUser: { findUnique: adminFindUnique },
    registrationProgress: {
      findUnique: vi.fn(async () => null),
    },
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string; telegramId?: bigint } }) => {
        if (where.id) return state.users.get(where.id) ?? null;
        if (where.telegramId !== undefined) {
          for (const u of state.users.values()) {
            if (u.telegramId === where.telegramId) return u;
          }
        }
        return null;
      }),
    },
    userBlock: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          state.userBlocks.find(
            (b) =>
              b.isActive &&
              where.OR.some(
                (pair: any) =>
                  pair.blockerId === b.blockerId && pair.blockedId === b.blockedId,
              ),
          ) ?? null
        );
      }),
    },
    userAccountChangeRequest: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          state.accountChangeRequests.find(
            (cr) =>
              cr.userId === where.userId &&
              cr.requestType === where.requestType &&
              cr.status === where.status &&
              (!where.reviewedAt?.gt ||
                (cr.reviewedAt && cr.reviewedAt.getTime() > where.reviewedAt.gt.getTime())),
          ) ?? null
        );
      }),
    },
    systemSetting: {
      findUnique: vi.fn(async ({ where }: { where: { key: SystemSettingKey } }) => {
        return state.systemSettings.get(where.key) ?? null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = state.systemSettings.get(where.key);
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          state.systemSettings.set(where.key, updated);
          return updated;
        }
        const created = { id: nextUuid(), ...create, createdAt: new Date(), updatedAt: new Date() };
        state.systemSettings.set(where.key, created);
        return created;
      }),
    },
    assessment: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        const result: any = { ...a };
        if (include?.participants) {
          result.participants = state.participants
            .filter((p) => p.assessmentId === a.id)
            .map((p) => ({ ...p, user: state.users.get(p.userId) }));
        }
        if (include?.invitations) {
          const allowed = include.invitations.where?.status?.in;
          result.invitations = [...state.invitations.values()].filter(
            (i) =>
              i.assessmentId === a.id &&
              (!allowed || allowed.includes(i.status)),
          );
        }
        return result;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const rows = [];
        for (const a of state.assessments.values()) {
          if (a.creatorId === where.creatorId && a.status === where.status) {
            rows.push({
              ...a,
              participants: state.participants
                .filter((p) => p.assessmentId === a.id && p.role === ParticipantRole.INVITED)
                .map((p) => ({ ...p, user: state.users.get(p.userId) })),
            });
          }
        }
        return rows;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, a] of state.assessments.entries()) {
          if (a.id === where.id && (!where.status || a.status === where.status)) {
            state.assessments.set(id, { ...a, ...data, updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      }),
    },
    assessmentParticipant: {
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (let i = 0; i < state.participants.length; i++) {
          const p = state.participants[i]!;
          if (
            p.assessmentId === where.assessmentId &&
            (!where.userId || p.userId === where.userId) &&
            (!where.role || p.role === where.role) &&
            (!where.status || p.status === where.status)
          ) {
            state.participants[i] = { ...p, ...data, updatedAt: new Date() };
            count += 1;
          }
        }
        return { count };
      }),
    },
    invitation: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const inv of state.invitations.values()) {
          if (where.assessmentId && inv.assessmentId !== where.assessmentId) {
            continue;
          }
          if (where.status && inv.status !== where.status) {
            continue;
          }
          return inv;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        for (const existing of state.invitations.values()) {
          if (existing.inviteToken === data.inviteToken) {
            throw new Error('Unique constraint failed on inviteToken');
          }
        }
        const now = new Date();
        const created = {
          id: nextUuid(),
          ...data,
          acceptedByUserId: null,
          acceptedByTelegramId: null,
          acceptedAt: null,
          declinedAt: null,
          revokedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        state.invitations.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        let inv: any = null;
        if (where.id) {
          inv = state.invitations.get(where.id) ?? null;
        } else if (where.inviteToken) {
          for (const candidate of state.invitations.values()) {
            if (candidate.inviteToken === where.inviteToken) {
              inv = candidate;
              break;
            }
          }
        }
        if (!inv) return null;
        const result: any = { ...inv };
        if (include?.creator) result.creator = state.users.get(inv.creatorId) ?? null;
        if (include?.targetUser) {
          result.targetUser = inv.targetUserId
            ? state.users.get(inv.targetUserId) ?? null
            : null;
        }
        if (include?.assessment) {
          const a = state.assessments.get(inv.assessmentId);
          result.assessment = a
            ? {
                ...a,
                questions: state.assessmentQuestions.filter(
                  (q) => q.assessmentId === a.id,
                ),
              }
            : null;
        }
        return result;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return [...state.invitations.values()].filter((inv) => {
          if (where.creatorId && inv.creatorId !== where.creatorId) return false;
          if (where.status && inv.status !== where.status) return false;
          if (where.expiresAt?.lte && inv.expiresAt.getTime() > where.expiresAt.lte.getTime()) {
            return false;
          }
          return true;
        });
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, inv] of state.invitations.entries()) {
          if (where.id && inv.id !== where.id) continue;
          if (where.inviteToken && inv.inviteToken !== where.inviteToken) continue;
          if (where.status && inv.status !== where.status) continue;
          if (where.expiresAt?.gt && inv.expiresAt.getTime() <= where.expiresAt.gt.getTime()) {
            continue;
          }
          if (where.expiresAt?.lte && inv.expiresAt.getTime() > where.expiresAt.lte.getTime()) {
            continue;
          }
          state.invitations.set(id, { ...inv, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    adminAuditLog: {
      create: vi.fn(async ({ data }: any) => {
        const entry = { id: nextUuid(), ...data, createdAt: new Date() };
        state.auditLogs.push(entry);
        return entry;
      }),
    },
    userPackage: {
      findMany: vi.fn(async () => []),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = state.userPackages.get(where.id);
        if (!existing) throw new Error('UserPackage not found');
        const updated = { ...existing, ...data };
        state.userPackages.set(where.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    allowanceBucket: {
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          userPackageId: null,
          periodStart: null,
          periodEnd: null,
          expiresAt: null,
          isActive: true,
          remainingAmount: 0,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.allowanceBuckets.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return state.allowanceBuckets.get(where.id) ?? null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return [...state.allowanceBuckets.values()].filter((b) => {
          if (where.userId && b.userId !== where.userId) return false;
          if (where.allowanceType !== undefined) {
            if (typeof where.allowanceType === 'string' && b.allowanceType !== where.allowanceType) {
              return false;
            }
          }
          if (where.isActive !== undefined && b.isActive !== where.isActive) return false;
          if (where.remainingAmount?.gt !== undefined && !(b.remainingAmount > where.remainingAmount.gt)) {
            return false;
          }
          if (where.OR) {
            const nowOr = new Date();
            const matched = where.OR.some((clause: any) => {
              if (clause.expiresAt === null) return b.expiresAt === null;
              if (clause.expiresAt?.gt) {
                return b.expiresAt && b.expiresAt.getTime() > clause.expiresAt.gt.getTime();
              }
              return false;
            });
            if (!matched) return false;
          }
          return true;
        });
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const b = state.allowanceBuckets.get(where.id);
        if (!b) throw new Error('Bucket not found');
        const updated = { ...b };
        if (data.remainingAmount?.increment !== undefined) {
          updated.remainingAmount += data.remainingAmount.increment;
        } else if (typeof data.remainingAmount === 'number') {
          updated.remainingAmount = data.remainingAmount;
        }
        if (data.isActive !== undefined) updated.isActive = data.isActive;
        state.allowanceBuckets.set(b.id, updated);
        return updated;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, b] of state.allowanceBuckets.entries()) {
          if (where.id && b.id !== where.id) continue;
          if (where.isActive !== undefined && b.isActive !== where.isActive) continue;
          if (where.remainingAmount?.gte !== undefined && b.remainingAmount < where.remainingAmount.gte) {
            continue;
          }
          const updated = { ...b };
          if (data.remainingAmount?.decrement !== undefined) {
            updated.remainingAmount -= data.remainingAmount.decrement;
          }
          state.allowanceBuckets.set(id, updated);
          count += 1;
        }
        return { count };
      }),
    },
    allowanceTransaction: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const txRow = state.allowanceTransactions.find(
          (t) => t.idempotencyKey === where.idempotencyKey,
        );
        if (!txRow) return null;
        if (include?.bucket) {
          return { ...txRow, bucket: state.allowanceBuckets.get(txRow.bucketId) };
        }
        return txRow;
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.allowanceTransactions.push(created);
        return created;
      }),
    },
    notification: {
      findUnique: vi.fn(async ({ where }: any) => {
        return (
          state.notifications.find((n) => n.idempotencyKey === where.idempotencyKey) ?? null
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.notifications.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const idx = state.notifications.findIndex((n) => n.id === where.id);
        if (idx >= 0) {
          state.notifications[idx] = { ...state.notifications[idx], ...data };
          return state.notifications[idx];
        }
        return null;
      }),
    },
    $transaction: vi.fn((cb: (tx: unknown) => Promise<unknown>) => {
      const run = txQueue.then(async () => {
        const snap = cloneState();
        try {
          return await cb(db);
        } catch (err) {
          restoreState(snap);
          throw err;
        }
      });
      txQueue = run.catch(() => undefined);
      return run;
    }),
  };

  return {
    mockGetUser: getUser,
    mockAdminFindUnique: adminFindUnique,
    store: { state, nextUuid },
    mockPrisma: db,
  };
});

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
  prisma: mockPrisma,
  disconnectDatabase: vi.fn(),
}));

import { app } from '../src/app';
import {
  handleAcceptInvitationAction,
  handleInvitationDeepLink,
  handleInvitationsCommand,
  handleRevokeInvitationAction,
} from '../src/bot/invitationHandlers';
import { setNotificationSenderForTesting } from '../src/bot/notifications';
import { invitationService } from '../src/modules/invitations/invitation.service';
import { hashInvitationToken } from '../src/modules/invitations/invitation.token';

const CREATOR_ID = '11111111-1111-4111-9111-111111111111';
const RECIPIENT_ID = '22222222-2222-4222-9222-222222222222';
const STRANGER_ID = '33333333-3333-4333-9333-333333333333';
const ASSESSMENT_ID = '44444444-4444-4444-9444-444444444444';
const ADMIN_ID = '55555555-5555-4555-9555-555555555555';
const ADMIN_AUTH_ID = '66666666-6666-4666-9666-666666666666';

const notifications: Array<{ telegramId: bigint; text: string; extra?: unknown }> = [];

function mockSuperAdmin() {
  mockGetUser.mockResolvedValueOnce({
    data: { user: { id: ADMIN_AUTH_ID } },
    error: null,
  });
  mockAdminFindUnique.mockResolvedValueOnce({
    id: ADMIN_ID,
    supabaseAuthId: ADMIN_AUTH_ID,
    email: 'super@pairly.test',
    displayName: 'Super Admin',
    isActive: true,
    role: {
      code: AdminRoleCode.SUPER_ADMIN,
      name: 'Super Admin',
      rolePermissions: [],
    },
  });
}

describe('Invitation Management & Participant Acceptance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    notifications.length = 0;
    setNotificationSenderForTesting(async (telegramId, text, extra) => {
      notifications.push({ telegramId, text, extra });
    });

    store.state.users.clear();
    store.state.userBlocks = [];
    store.state.accountChangeRequests = [];
    store.state.systemSettings.clear();
    store.state.assessments.clear();
    store.state.participants = [];
    store.state.assessmentQuestions = [];
    store.state.invitations.clear();
    store.state.userPackages.clear();
    store.state.allowanceBuckets.clear();
    store.state.allowanceTransactions = [];
    store.state.notifications = [];
    store.state.auditLogs = [];

    const userCreatedAt = new Date('2026-11-20T10:00:00.000Z');
    store.state.users.set(CREATOR_ID, {
      id: CREATOR_ID,
      telegramId: 10001n,
      telegramUsername: 'creator_user',
      displayName: 'Yusuf',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-05-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: userCreatedAt,
    });
    store.state.users.set(RECIPIENT_ID, {
      id: RECIPIENT_ID,
      telegramId: 10002n,
      telegramUsername: 'recipient_user',
      displayName: 'Mekdes',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1997-08-15T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: userCreatedAt,
    });
    store.state.users.set(STRANGER_ID, {
      id: STRANGER_ID,
      telegramId: 10003n,
      telegramUsername: 'stranger_user',
      displayName: 'Stranger',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-03-20T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: userCreatedAt,
    });

    store.state.assessments.set(ASSESSMENT_ID, {
      id: ASSESSMENT_ID,
      creatorId: CREATOR_ID,
      status: AssessmentStatus.DRAFT,
      questionCount: 3,
      acceptedAt: null,
      startedAt: null,
      cancelledAt: null,
      expiresAt: null,
      createdAt: new Date('2026-12-03T10:00:00.000Z'),
      updatedAt: new Date('2026-12-03T10:00:00.000Z'),
    });

    store.state.participants.push(
      {
        id: store.nextUuid(),
        assessmentId: ASSESSMENT_ID,
        userId: CREATOR_ID,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.ACCEPTED,
      },
      {
        id: store.nextUuid(),
        assessmentId: ASSESSMENT_ID,
        userId: RECIPIENT_ID,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.PENDING,
      },
    );

    // 3 standard + 1 custom question = 4 total questions
    store.state.assessmentQuestions.push(
      {
        id: store.nextUuid(),
        assessmentId: ASSESSMENT_ID,
        sourceType: AssessmentQuestionSource.STANDARD,
        displayOrder: 1,
        importanceWeightSnapshot: new Prisma.Decimal('1.00'),
        questionTranslationsSnapshot: { ENGLISH: { text: 'Q1' } },
      },
      {
        id: store.nextUuid(),
        assessmentId: ASSESSMENT_ID,
        sourceType: AssessmentQuestionSource.STANDARD,
        displayOrder: 2,
        importanceWeightSnapshot: new Prisma.Decimal('1.00'),
        questionTranslationsSnapshot: { ENGLISH: { text: 'Q2' } },
      },
      {
        id: store.nextUuid(),
        assessmentId: ASSESSMENT_ID,
        sourceType: AssessmentQuestionSource.STANDARD,
        displayOrder: 3,
        importanceWeightSnapshot: new Prisma.Decimal('1.00'),
        questionTranslationsSnapshot: { ENGLISH: { text: 'Q3' } },
      },
      {
        id: store.nextUuid(),
        assessmentId: ASSESSMENT_ID,
        sourceType: AssessmentQuestionSource.CUSTOM,
        displayOrder: 4,
        importanceWeightSnapshot: new Prisma.Decimal('1.50'),
        questionTranslationsSnapshot: { ENGLISH: { text: 'CQ1' } },
      },
    );

    store.state.systemSettings.set(SystemSettingKey.INVITATION_EXPIRY, {
      id: 'set-exp',
      key: SystemSettingKey.INVITATION_EXPIRY,
      value: { expiryHours: 48 },
    });
    store.state.systemSettings.set(SystemSettingKey.AVERAGE_ANSWERING_TIME, {
      id: 'set-avg',
      key: SystemSettingKey.AVERAGE_ANSWERING_TIME,
      value: { secondsPerQuestion: 45 },
    });
    store.state.systemSettings.set(SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH, {
      id: 'set-msg',
      key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH,
      value: { maxLength: 200 },
    });
  });

  it('creates username and shareable invitations with hashed tokens and enforces configurable settings', async () => {
    // Missing message length setting -> fails cleanly
    store.state.systemSettings.delete(SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH);
    await expect(
      invitationService.createInvitation({
        creatorUserId: CREATOR_ID,
        assessmentId: ASSESSMENT_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
        personalMessage: 'Hello!',
      }),
    ).rejects.toMatchObject({ statusCode: 503 });

    store.state.systemSettings.set(SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH, {
      id: 'set-msg',
      key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH,
      value: { maxLength: 10 },
    });
    await expect(
      invitationService.createInvitation({
        creatorUserId: CREATOR_ID,
        assessmentId: ASSESSMENT_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
        personalMessage: 'This message is longer than 10 chars',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    store.state.systemSettings.set(SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH, {
      id: 'set-msg',
      key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH,
      value: { maxLength: 200 },
    });

    // Non-creator cannot create invitation
    await expect(
      invitationService.createInvitation({
        creatorUserId: RECIPIENT_ID,
        assessmentId: ASSESSMENT_ID,
        invitationType: InvitationType.TELEGRAM_USERNAME,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Valid TELEGRAM_USERNAME invitation
    const created = await invitationService.createInvitation({
      creatorUserId: CREATOR_ID,
      assessmentId: ASSESSMENT_ID,
      invitationType: InvitationType.TELEGRAM_USERNAME,
      personalMessage: 'Looking forward to doing this together.',
    });

    expect(created.shareToken.startsWith('inv_')).toBe(true);
    expect(created.shareToken).not.toContain(ASSESSMENT_ID);
    expect(created.shareToken).not.toContain(CREATOR_ID);

    const storedInv = store.state.invitations.get(created.invitation.id);
    expect(storedInv.inviteToken).toBe(hashInvitationToken(created.shareToken));
    expect(storedInv.inviteToken).not.toBe(created.shareToken);
    expect(notifications.some((n) => n.telegramId === 10002n)).toBe(true);

    // Duplicate invitation for same assessment rejected
    await expect(
      invitationService.createInvitation({
        creatorUserId: CREATOR_ID,
        assessmentId: ASSESSMENT_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('returns privacy-safe invitation preview and rejects unregistered, wrong recipient, and self-access', async () => {
    const { shareToken } = await invitationService.createInvitation({
      creatorUserId: CREATOR_ID,
      assessmentId: ASSESSMENT_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
      personalMessage: 'Salam!',
    });

    // Missing AVERAGE_ANSWERING_TIME fails clearly
    store.state.systemSettings.delete(SystemSettingKey.AVERAGE_ANSWERING_TIME);
    await expect(
      invitationService.previewInvitationByToken(10002n, shareToken),
    ).rejects.toMatchObject({ statusCode: 503 });

    store.state.systemSettings.set(SystemSettingKey.AVERAGE_ANSWERING_TIME, {
      id: 'set-avg',
      key: SystemSettingKey.AVERAGE_ANSWERING_TIME,
      value: { secondsPerQuestion: 45 },
    });

    // Unregistered Telegram user rejected without auto-creating user
    const initialUserCount = store.state.users.size;
    await expect(
      invitationService.previewInvitationByToken(99999n, shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(store.state.users.size).toBe(initialUserCount);

    // Stranger account rejected
    await expect(
      invitationService.previewInvitationByToken(10003n, shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Creator self-preview/accept rejected
    await expect(
      invitationService.previewInvitationByToken(10001n, shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      invitationService.acceptInvitation(10001n, shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Intended recipient receives privacy-safe preview (4 questions * 45s = 180s = 3 min)
    const preview = await invitationService.previewInvitationByToken(
      10002n,
      shareToken,
    );
    expect(preview).toMatchObject({
      creatorDisplayName: 'Yusuf',
      creatorGender: Gender.MALE,
      creatorReligion: Religion.MUSLIM,
      totalQuestionCount: 4,
      estimatedCompletionMinutes: 3,
      personalMessage: 'Salam!',
    });
    const serialized = JSON.stringify(preview);
    expect(serialized).not.toContain('1994-05-01');
    expect(serialized).not.toContain('10001');
    expect(serialized).not.toContain(ASSESSMENT_ID);
    expect(serialized).not.toContain(CREATOR_ID);
    expect(preview).not.toHaveProperty('standardQuestionCount');
    expect(preview).not.toHaveProperty('customQuestionCount');
  });

  it('accepts invitation atomically, guards against concurrent duplicate acceptance, and preserves question snapshots', async () => {
    const { shareToken, invitation } = await invitationService.createInvitation({
      creatorUserId: CREATOR_ID,
      assessmentId: ASSESSMENT_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
    });

    const snapshotsBefore = JSON.stringify(store.state.assessmentQuestions);

    // Concurrent acceptance attempt -> exactly 1 succeeds, 1 fails with 409
    const results = await Promise.allSettled([
      invitationService.acceptInvitation(10002n, shareToken),
      invitationService.acceptInvitation(10002n, shareToken),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const updatedAssessment = store.state.assessments.get(ASSESSMENT_ID);
    const updatedInv = store.state.invitations.get(invitation.id);
    expect(updatedAssessment.status).toBe(AssessmentStatus.ACTIVE);
    expect(updatedInv.status).toBe(InvitationStatus.ACCEPTED);
    expect(updatedInv.acceptedByUserId).toBe(RECIPIENT_ID);
    expect(updatedInv.acceptedByTelegramId).toBe(10002n);
    expect(JSON.stringify(store.state.assessmentQuestions)).toBe(snapshotsBefore);

    // Both creator and recipient notified
    expect(notifications.some((n) => n.telegramId === 10001n && n.text.includes('ACTIVE'))).toBe(
      true,
    );
    expect(notifications.some((n) => n.telegramId === 10002n && n.text.includes('ACTIVE'))).toBe(
      true,
    );

    // Reusing accepted link rejected
    await expect(
      invitationService.acceptInvitation(10002n, shareToken),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('declines invitation, cancels assessment, and sends generic creator notification', async () => {
    const { shareToken, invitation } = await invitationService.createInvitation({
      creatorUserId: CREATOR_ID,
      assessmentId: ASSESSMENT_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
    });

    const declineRes = await invitationService.declineInvitation(10002n, shareToken);
    expect(declineRes.invitationStatus).toBe(InvitationStatus.DECLINED);
    expect(declineRes.assessmentStatus).toBe(AssessmentStatus.CANCELLED);
    expect(store.state.invitations.get(invitation.id).status).toBe(
      InvitationStatus.DECLINED,
    );
    expect(store.state.assessments.get(ASSESSMENT_ID).status).toBe(
      AssessmentStatus.CANCELLED,
    );

    const creatorDeclineMsg =
      notifications.find(
        (n) => n.telegramId === 10001n && n.text.includes('declined'),
      )?.text ?? '';
    expect(creatorDeclineMsg).toContain('declined');
    expect(notifications.some((n) => n.telegramId === 10002n)).toBe(true);

    // Declined token cannot be accepted later
    await expect(
      invitationService.acceptInvitation(10002n, shareToken),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('allows creator revocation before acceptance and blocks revoked links', async () => {
    const { shareToken, invitation } = await invitationService.createInvitation({
      creatorUserId: CREATOR_ID,
      assessmentId: ASSESSMENT_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
    });

    // Recipient cannot revoke creator's invitation
    await expect(
      invitationService.revokeInvitation(10002n, invitation.id),
    ).rejects.toMatchObject({ statusCode: 403 });

    const revokeRes = await invitationService.revokeInvitation(10001n, invitation.id);
    expect(revokeRes.invitationStatus).toBe(InvitationStatus.REVOKED);
    expect(revokeRes.assessmentStatus).toBe(AssessmentStatus.CANCELLED);
    expect(notifications.some((n) => n.telegramId === 10001n && n.text.includes('revoked'))).toBe(
      true,
    );
    expect(notifications.some((n) => n.telegramId === 10002n && n.text.includes('revoked'))).toBe(
      true,
    );

    await expect(
      invitationService.acceptInvitation(10002n, shareToken),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('processes invitation expiration, rejects expired links, and blocks invalid links', async () => {
    const createdAt = new Date('2026-12-01T00:00:00.000Z');
    const { shareToken, invitation } = await invitationService.createInvitation(
      {
        creatorUserId: CREATOR_ID,
        assessmentId: ASSESSMENT_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
      },
      createdAt,
    );

    const afterExpiry = new Date('2026-12-05T00:00:00.000Z');
    await expect(
      invitationService.acceptInvitation(10002n, shareToken, afterExpiry),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(store.state.invitations.get(invitation.id).status).toBe(
      InvitationStatus.EXPIRED,
    );
    expect(store.state.assessments.get(ASSESSMENT_ID).status).toBe(
      AssessmentStatus.EXPIRED,
    );
    expect(notifications.some((n) => n.telegramId === 10001n && n.text.includes('expired'))).toBe(
      true,
    );
    expect(notifications.some((n) => n.telegramId === 10002n && n.text.includes('expired'))).toBe(
      true,
    );

    // Invalid token rejected
    await expect(
      invitationService.previewInvitationByToken(10002n, 'inv_does_not_exist_12345'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('rejects blocked participants and invalidates invitations when recipient Telegram account changes', async () => {
    // Blocked participant prevents invitation creation
    store.state.userBlocks.push({
      blockerId: RECIPIENT_ID,
      blockedId: CREATOR_ID,
      isActive: true,
    });
    await expect(
      invitationService.createInvitation({
        creatorUserId: CREATOR_ID,
        assessmentId: ASSESSMENT_ID,
        invitationType: InvitationType.SHAREABLE_LINK,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    store.state.userBlocks = [];
    const { shareToken, invitation } = await invitationService.createInvitation({
      creatorUserId: CREATOR_ID,
      assessmentId: ASSESSMENT_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
    });

    // Recipient blocks creator before accepting -> acceptance blocked
    store.state.userBlocks.push({
      blockerId: RECIPIENT_ID,
      blockedId: CREATOR_ID,
      isActive: true,
    });
    await expect(
      invitationService.acceptInvitation(10002n, shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Unblock, then simulate recipient changing Telegram account to 20002n
    store.state.userBlocks = [];
    const recipient = store.state.users.get(RECIPIENT_ID);
    recipient.telegramId = 20002n;
    store.state.accountChangeRequests.push({
      id: store.nextUuid(),
      userId: RECIPIENT_ID,
      requestType: ChangeRequestType.TELEGRAM_ACCOUNT,
      status: ChangeRequestStatus.APPROVED,
      reviewedAt: new Date(Date.now() + 1000),
    });

    // Old Telegram account 10002n rejected
    await expect(
      invitationService.acceptInvitation(10002n, shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });

    // New Telegram account 20002n invalidates old invitation & cancels assessment
    await expect(
      invitationService.acceptInvitation(20002n, shareToken),
    ).rejects.toMatchObject({ statusCode: 400 });

    expect(store.state.invitations.get(invitation.id).status).toBe(
      InvitationStatus.REVOKED,
    );
    expect(store.state.assessments.get(ASSESSMENT_ID).status).toBe(
      AssessmentStatus.CANCELLED,
    );
  });

  it('handles Telegram invitation deep-links, listing, acceptance, revocation, and Swagger docs', async () => {
    const { shareToken, invitation } = await invitationService.createInvitation({
      creatorUserId: CREATOR_ID,
      assessmentId: ASSESSMENT_ID,
      invitationType: InvitationType.SHAREABLE_LINK,
      personalMessage: 'Ready when you are!',
    });

    // Unregistered deep-link shows register-first message without creating user
    const unregReplies: string[] = [];
    await handleInvitationDeepLink(
      {
        from: { id: 88888, is_bot: false },
        reply: vi.fn(async (t: string) => {
          unregReplies.push(t);
          return {};
        }),
      } as unknown as Context,
      88888n,
      shareToken,
    );
    expect(unregReplies[0]).toContain('/start');

    // Creator lists pending invitations via /invitations
    const creatorReplies: string[] = [];
    await handleInvitationsCommand(
      {
        from: { id: 10001, is_bot: false },
        reply: vi.fn(async (t: string) => {
          creatorReplies.push(t);
          return {};
        }),
      } as unknown as Context,
      10001n,
    );
    expect(creatorReplies[0]).toContain('pending invitations');

    // Recipient opens deep-link & accepts
    const recReplies: string[] = [];
    const recCtx = {
      from: { id: 10002, is_bot: false },
      reply: vi.fn(async (t: string) => {
        recReplies.push(t);
        return {};
      }),
    } as unknown as Context;

    await handleInvitationDeepLink(recCtx, 10002n, shareToken);
    expect(recReplies[0]).toContain('Assessment Invitation Preview');
    expect(recReplies[0]).toContain('Yusuf');
    expect(recReplies[0]).toContain('Ready when you are!');

    await handleAcceptInvitationAction(recCtx, 10002n, shareToken);
    expect(store.state.assessments.get(ASSESSMENT_ID).status).toBe(
      AssessmentStatus.ACTIVE,
    );

    // Revoking already-accepted invitation via bot sends safe error message
    await handleRevokeInvitationAction(
      {
        from: { id: 10001, is_bot: false },
        reply: vi.fn(async (t: string) => {
          creatorReplies.push(t);
          return {};
        }),
      } as unknown as Context,
      10001n,
      invitation.id,
    );
    expect(creatorReplies.at(-1)).toContain('cannot be revoked');

    // API & Swagger check
    mockSuperAdmin();
    const apiList = await request(app)
      .get(`/api/v1/invitations?creatorUserId=${CREATOR_ID}`)
      .set('Authorization', 'Bearer super-token');
    expect(apiList.status).toBe(200);

    const swaggerRes = await request(app).get('/api/docs.json');
    expect(swaggerRes.status).toBe(200);
    expect(swaggerRes.body.paths).toHaveProperty('/api/v1/invitations');
    expect(swaggerRes.body.paths).toHaveProperty('/api/v1/invitations/preview');
    expect(swaggerRes.body.paths).toHaveProperty('/api/v1/invitations/{id}/revoke');
  });
});
