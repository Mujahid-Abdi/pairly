import {
  AccountStatus,
  AdminRoleCode,
  AnonymousReportRequestStatus,
  AnswerVisibilityMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  Gender,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  Religion,
  ReligionCombinationCode,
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
  process.env.TELEGRAM_AUTH_JWT_SECRET =
    'test-telegram-participant-jwt-secret-key-0123456789abcdef';

  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `00000000-0000-4000-8000-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    telegramAuthCodes: new Map<string, any>(),
    questions: new Map<string, any>(),
    answerOptions: new Map<string, any>(),
    customQuestions: new Map<string, any>(),
    customAnswerOptions: new Map<string, any>(),
    individualScoringRules: [] as any[],
    compatibilityScoringRules: [] as any[],
    customIndividualScoringRules: [] as any[],
    customCompatibilityScoringRules: [] as any[],
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    assessmentAnswers: [] as any[],
    assessmentResults: new Map<string, any>(),
    visibilityPreferences: new Map<string, any>(),
    approvedChannels: new Map<string, any>(),
    anonymousReportRequests: [] as any[],
  };

  function cloneState() {
    return {
      telegramAuthCodes: new Map(
        [...state.telegramAuthCodes.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      assessments: new Map(
        [...state.assessments.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      participants: state.participants.map((p) => ({ ...p })),
      assessmentAnswers: state.assessmentAnswers.map((a) => ({ ...a })),
      assessmentResults: new Map(
        [...state.assessmentResults.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      visibilityPreferences: new Map(
        [...state.visibilityPreferences.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      anonymousReportRequests: state.anonymousReportRequests.map((r) => ({ ...r })),
    };
  }

  function restoreState(snap: ReturnType<typeof cloneState>) {
    state.telegramAuthCodes = snap.telegramAuthCodes;
    state.assessments = snap.assessments;
    state.participants = snap.participants;
    state.assessmentAnswers = snap.assessmentAnswers;
    state.assessmentResults = snap.assessmentResults;
    state.visibilityPreferences = snap.visibilityPreferences;
    state.anonymousReportRequests = snap.anonymousReportRequests;
  }

  const getUser = vi.fn();
  const adminFindUnique = vi.fn();
  let txQueue: Promise<unknown> = Promise.resolve();

  function attachParticipantRelations(p: any) {
    return {
      ...p,
      user: state.users.get(p.userId) ?? null,
      visibilityPreference: state.visibilityPreferences.get(p.id) ?? null,
      answers: state.assessmentAnswers.filter((a) => a.participantId === p.id),
    };
  }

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
    telegramAuthCode: {
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: nextUuid(),
          ...data,
          consumedAt: null,
          createdAt: new Date(),
        };
        state.telegramAuthCodes.set(created.codeHash, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const rec = state.telegramAuthCodes.get(where.codeHash);
        if (!rec) return null;
        if (include?.user) {
          return { ...rec, user: state.users.get(rec.userId) ?? null };
        }
        return rec;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const rec = state.telegramAuthCodes.get(where.codeHash);
        if (!rec) return { count: 0 };
        if (where.consumedAt === null && rec.consumedAt !== null) return { count: 0 };
        if (where.expiresAt?.gt && rec.expiresAt.getTime() <= where.expiresAt.gt.getTime()) {
          return { count: 0 };
        }
        state.telegramAuthCodes.set(where.codeHash, { ...rec, ...data });
        return { count: 1 };
      }),
    },
    customIndividualScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.customQuestionId?.in ?? [];
        return state.customIndividualScoringRules.filter((r) =>
          ids.includes(r.customQuestionId),
        );
      }),
    },
    customCompatibilityScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.customQuestionId?.in ?? [];
        return state.customCompatibilityScoringRules.filter((r) =>
          ids.includes(r.customQuestionId),
        );
      }),
    },
    answerOption: {
      findFirst: vi.fn(async ({ where }: any) => {
        const opt = state.answerOptions.get(where.id);
        if (!opt || opt.questionId !== where.questionId) return null;
        return opt;
      }),
    },
    customAnswerOption: {
      findFirst: vi.fn(async ({ where }: any) => {
        const opt = state.customAnswerOptions.get(where.id);
        if (!opt || opt.customQuestionId !== where.customQuestionId) return null;
        return opt;
      }),
    },
    individualScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const qIds: string[] = where?.questionId?.in ?? [];
        return state.individualScoringRules.filter((r) => qIds.includes(r.questionId));
      }),
    },
    compatibilityScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const qIds: string[] = where?.questionId?.in ?? [];
        const allowedRelIds = (where?.OR ?? []).map((c: any) => c.religionCombinationId);
        return state.compatibilityScoringRules.filter(
          (r) =>
            qIds.includes(r.questionId) &&
            (allowedRelIds.length === 0 || allowedRelIds.includes(r.religionCombinationId)),
        );
      }),
    },
    assessment: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        const out: any = { ...a };
        if (include?.participants) {
          out.participants = state.participants
            .filter((p) => p.assessmentId === a.id)
            .map(attachParticipantRelations);
        }
        if (include?.questions) {
          out.questions = state.assessmentQuestions
            .filter((q) => q.assessmentId === a.id)
            .sort((x, y) => x.displayOrder - y.displayOrder);
        }
        if (include?.answers) {
          out.answers = state.assessmentAnswers.filter((ans) => ans.assessmentId === a.id);
        }
        return out;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, a] of state.assessments.entries()) {
          if (where.id && a.id !== where.id) continue;
          if (where.status && a.status !== where.status) continue;
          state.assessments.set(id, { ...a, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    assessmentParticipant: {
      findMany: vi.fn(async ({ where, include }: any) => {
        return state.participants
          .filter((p) => {
            if (where?.assessmentId && p.assessmentId !== where.assessmentId) return false;
            if (where?.userId && p.userId !== where.userId) return false;
            if (where?.deletedAt === null && p.deletedAt !== null) return false;
            const asmt = state.assessments.get(p.assessmentId);
            if (where?.assessment?.deletedAt === null && asmt?.deletedAt !== null) {
              return false;
            }
            if (
              where?.assessment?.status?.in &&
              !where.assessment.status.in.includes(asmt?.status)
            ) {
              return false;
            }
            return true;
          })
          .map((p) => {
            const base = attachParticipantRelations(p);
            if (include?.assessment) {
              const a = state.assessments.get(p.assessmentId);
              base.assessment = {
                ...a,
                questions: state.assessmentQuestions.filter((q) => q.assessmentId === a.id),
                participants: state.participants
                  .filter((op) => op.assessmentId === a.id)
                  .map(attachParticipantRelations),
              };
            }
            return base;
          });
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        state.participants = state.participants.map((p) => {
          if (where.id && p.id !== where.id) return p;
          if (where.assessmentId && p.assessmentId !== where.assessmentId) return p;
          if (where.userId && p.userId !== where.userId) return p;
          if (where.deletedAt === null && p.deletedAt !== null) return p;
          if (where.completedAt === null && p.completedAt !== null) return p;
          if (where.status) {
            if (typeof where.status === 'string' && p.status !== where.status) return p;
            if (where.status.in && !where.status.in.includes(p.status)) return p;
          }
          count += 1;
          return { ...p, ...data, updatedAt: new Date() };
        });
        return { count };
      }),
    },
    assessmentAnswer: {
      findMany: vi.fn(async ({ where, include }: any) => {
        return state.assessmentAnswers
          .filter(
            (a) =>
              (!where?.assessmentId || a.assessmentId === where.assessmentId) &&
              (!where?.participantId || a.participantId === where.participantId),
          )
          .map((a) => {
            if (include?.assessmentQuestion) {
              const q = state.assessmentQuestions.find(
                (aq) => aq.id === a.assessmentQuestionId,
              );
              return { ...a, assessmentQuestion: q };
            }
            return a;
          });
      }),
      create: vi.fn(async ({ data }: any) => {
        const dup = state.assessmentAnswers.find(
          (a) =>
            a.participantId === data.participantId &&
            a.assessmentQuestionId === data.assessmentQuestionId,
        );
        if (dup) {
          throw new Error('Unique constraint failed on [participantId, assessmentQuestionId]');
        }
        const created = {
          id: nextUuid(),
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.assessmentAnswers.push(created);
        return created;
      }),
    },
    assessmentResult: {
      findUnique: vi.fn(async ({ where }: { where: { assessmentId: string } }) => {
        return state.assessmentResults.get(where.assessmentId) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        if (state.assessmentResults.has(data.assessmentId)) {
          throw new Error('Unique constraint failed on AssessmentResult.assessmentId');
        }
        const created = {
          id: nextUuid(),
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.assessmentResults.set(data.assessmentId, created);
        return created;
      }),
    },
    answerVisibilityPreference: {
      findUnique: vi.fn(async ({ where }: { where: { participantId: string } }) => {
        return state.visibilityPreferences.get(where.participantId) ?? null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = state.visibilityPreferences.get(where.participantId);
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          state.visibilityPreferences.set(where.participantId, updated);
          return updated;
        }
        const created = {
          id: nextUuid(),
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.visibilityPreferences.set(where.participantId, created);
        return created;
      }),
    },
    approvedTelegramChannel: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return state.approvedChannels.get(where.id) ?? null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        for (const ch of state.approvedChannels.values()) {
          if (where?.isActive && !ch.isActive) continue;
          if (where?.revokedAt === null && ch.revokedAt !== null) continue;
          return ch;
        }
        return null;
      }),
    },
    anonymousReportRequest: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          state.anonymousReportRequests.find(
            (r) =>
              r.assessmentId === where.assessmentId &&
              r.requestedByParticipantId === where.requestedByParticipantId &&
              r.channelId === where.channelId &&
              (!where.status?.in || where.status.in.includes(r.status)),
          ) ?? null
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: nextUuid(),
          ...data,
          failureReason: null,
          processedAt: null,
        };
        state.anonymousReportRequests.push(created);
        return created;
      }),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const run = async () => {
        const snap = cloneState();
        try {
          return await cb(db);
        } catch (err) {
          restoreState(snap);
          throw err;
        }
      };
      const pending = txQueue.then(run, run);
      txQueue = pending.catch(() => undefined);
      return pending;
    }),
  };

  return {
    mockGetUser: getUser,
    mockAdminFindUnique: adminFindUnique,
    store: {
      state,
      nextUuid,
      reset() {
        seq = 1;
        state.users.clear();
        state.telegramAuthCodes.clear();
        state.questions.clear();
        state.answerOptions.clear();
        state.customQuestions.clear();
        state.customAnswerOptions.clear();
        state.individualScoringRules = [];
        state.compatibilityScoringRules = [];
        state.customIndividualScoringRules = [];
        state.customCompatibilityScoringRules = [];
        state.assessments.clear();
        state.participants = [];
        state.assessmentQuestions = [];
        state.assessmentAnswers = [];
        state.assessmentResults.clear();
        state.visibilityPreferences.clear();
        state.approvedChannels.clear();
        state.anonymousReportRequests = [];
      },
    },
    mockPrisma: db,
  };
});

vi.mock('../src/database/prisma', () => ({
  prisma: mockPrisma,
  disconnectDatabase: vi.fn(),
}));

vi.mock('../src/modules/auth/supabaseAuth', () => ({
  verifySupabaseAccessToken: vi.fn(async (token: string) => {
    const res = await mockGetUser(token);
    if (!res?.supabaseAuthId) {
      throw new Error('Unauthorized');
    }
    return res;
  }),
}));

import { app } from '../src/app';
import {
  clearAnsweringSession,
  handleAssessmentsCommand,
  handleConfirmAnswerSubmissionAction,
  handleDeleteAssessmentCopyAction,
  handleRequestAnonymousReportAction,
  handleSelectAnswerOptionAction,
  handleSetVisibilityAction,
  handleStartAnsweringAction,
  handleSubmissionStatusAction,
  handleViewPartnerAnswersAction,
  handleViewResultsAction,
} from '../src/bot/assessmentParticipationHandlers';
import { setNotificationSenderForTesting } from '../src/bot/notifications';
import { assessmentParticipationService } from '../src/modules/assessments/assessment.participation.service';
import {
  buildAnonymousPublicReportPayload,
  calculateAssessmentScores,
  COMPATIBILITY_DISCLAIMER,
} from '../src/modules/assessments/assessment.scoring.service';
import {
  resetAuthExchangeRateLimiterForTesting,
} from '../src/modules/auth/telegramAuth.middleware';
import { telegramAuthService } from '../src/modules/auth/telegramAuth.service';

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';
const STRANGER_ID = '33333333-3333-4333-8333-333333333333';
const ASSESSMENT_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_ASSESSMENT_ID = '55555555-5555-4555-8555-555555555555';
const PART_A_ID = '66666666-6666-4666-8666-666666666666';
const PART_B_ID = '77777777-7777-4777-8777-777777777777';
const REL_COMB_ID = '88888888-8888-4888-8888-888888888888';

const STD_Q1_ID = '99999999-9999-4999-8999-999999999991';
const STD_Q1_OPT_A = 'aaaa0000-0000-4000-8000-000000000001';
const STD_Q1_OPT_B = 'aaaa0000-0000-4000-8000-000000000002';

const STD_Q2_ID = '99999999-9999-4999-8999-999999999992';
const STD_Q2_OPT_A = 'bbbb0000-0000-4000-8000-000000000001';
const STD_Q2_OPT_B = 'bbbb0000-0000-4000-8000-000000000002';

const CUSTOM_Q1_ID = 'cccc0000-0000-4000-8000-000000000001';
const CUSTOM_OPT_1 = 'dddd0000-0000-4000-8000-000000000001';
const CUSTOM_OPT_2 = 'dddd0000-0000-4000-8000-000000000002';

const AQ_STD1_ID = 'eeee0000-0000-4000-8000-000000000001';
const AQ_STD2_ID = 'eeee0000-0000-4000-8000-000000000002';
const AQ_CUST1_ID = 'eeee0000-0000-4000-8000-000000000003';

const OTHER_AQ_ID = 'ffff0000-0000-4000-8000-000000000001';
const CHANNEL_ID = '12121212-1212-4121-8121-121212121212';

function createMockBotContext(telegramId: number, username?: string) {
  const replies: Array<{ text: string; extra?: any }> = [];
  const ctx = {
    from: {
      id: telegramId,
      is_bot: false,
      first_name: 'Tester',
      username,
    },
    updateType: 'message',
    reply: vi.fn(async (text: string, extra?: any) => {
      replies.push({ text, extra });
      return {};
    }),
    answerCbQuery: vi.fn(async () => true),
  } as unknown as Context;
  return { ctx, replies };
}

function mockAdminAuth(role: AdminRoleCode = AdminRoleCode.MODERATOR) {
  mockGetUser.mockResolvedValue({ supabaseAuthId: 'supa-admin-1', email: 'mod@pairly.app' });
  mockAdminFindUnique.mockResolvedValue({
    id: 'admin-1',
    supabaseAuthId: 'supa-admin-1',
    email: 'mod@pairly.app',
    displayName: 'Moderator',
    isActive: true,
    role: {
      code: role,
      rolePermissions: [],
    },
  });
}

describe('Prompt 8 — Answer Submission, Privacy, Scoring, Results, Deletion & Anonymous Reports', () => {
  const notifications: Array<{ telegramId: bigint; text: string; extra?: any }> = [];

  beforeEach(() => {
    store.reset();
    resetAuthExchangeRateLimiterForTesting();
    notifications.length = 0;
    clearAnsweringSession(10001n);
    clearAnsweringSession(10002n);
    vi.clearAllMocks();

    setNotificationSenderForTesting(async (telegramId, text, extra) => {
      notifications.push({ telegramId, text, extra });
      return true;
    });

    // Users
    store.state.users.set(USER_A_ID, {
      id: USER_A_ID,
      telegramId: 10001n,
      telegramUsername: 'yusuf_a',
      displayName: 'Yusuf',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-05-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(USER_B_ID, {
      id: USER_B_ID,
      telegramId: 10002n,
      telegramUsername: 'amina_b',
      displayName: 'Amina',
      preferredLanguage: Language.AMHARIC,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-06-15T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(STRANGER_ID, {
      id: STRANGER_ID,
      telegramId: 10003n,
      telegramUsername: 'stranger_c',
      displayName: 'Stranger',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1995-01-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });

    // Options for Q1, Q2, Custom1
    store.state.answerOptions.set(STD_Q1_OPT_A, { id: STD_Q1_OPT_A, questionId: STD_Q1_ID, optionKey: 'YES' });
    store.state.answerOptions.set(STD_Q1_OPT_B, { id: STD_Q1_OPT_B, questionId: STD_Q1_ID, optionKey: 'FLEXIBLE' });
    store.state.answerOptions.set(STD_Q2_OPT_A, { id: STD_Q2_OPT_A, questionId: STD_Q2_ID, optionKey: 'OFTEN' });
    store.state.answerOptions.set(STD_Q2_OPT_B, { id: STD_Q2_OPT_B, questionId: STD_Q2_ID, optionKey: 'RARELY' });
    store.state.customAnswerOptions.set(CUSTOM_OPT_1, { id: CUSTOM_OPT_1, customQuestionId: CUSTOM_Q1_ID, displayOrder: 1 });
    store.state.customAnswerOptions.set(CUSTOM_OPT_2, { id: CUSTOM_OPT_2, customQuestionId: CUSTOM_Q1_ID, displayOrder: 2 });

    // Individual scoring rules: Q1 (YES=10, FLEXIBLE=7), Q2 (OFTEN=8, RARELY=4)
    store.state.individualScoringRules.push(
      { questionId: STD_Q1_ID, answerOptionId: STD_Q1_OPT_A, points: new Prisma.Decimal('10.00') },
      { questionId: STD_Q1_ID, answerOptionId: STD_Q1_OPT_B, points: new Prisma.Decimal('7.00') },
      { questionId: STD_Q2_ID, answerOptionId: STD_Q2_OPT_A, points: new Prisma.Decimal('8.00') },
      { questionId: STD_Q2_ID, answerOptionId: STD_Q2_OPT_B, points: new Prisma.Decimal('4.00') },
    );

    // Compatibility rules:
    // Q1: exact match YES+YES = 10, partial match YES+FLEXIBLE = 6 (religionCombination scoped!)
    // Q2: exact match OFTEN+OFTEN = 10, different match OFTEN+RARELY = 3 (unscoped!)
    store.state.compatibilityScoringRules.push(
      {
        questionId: STD_Q1_ID,
        optionAId: STD_Q1_OPT_A,
        optionBId: STD_Q1_OPT_A,
        religionCombinationId: REL_COMB_ID,
        compatibilityPoints: new Prisma.Decimal('10.00'),
        isExactMatch: true,
      },
      {
        questionId: STD_Q1_ID,
        optionAId: STD_Q1_OPT_A,
        optionBId: STD_Q1_OPT_B,
        religionCombinationId: REL_COMB_ID,
        compatibilityPoints: new Prisma.Decimal('6.00'),
        isExactMatch: false,
      },
      {
        questionId: STD_Q1_ID,
        optionAId: STD_Q1_OPT_B,
        optionBId: STD_Q1_OPT_B,
        religionCombinationId: REL_COMB_ID,
        compatibilityPoints: new Prisma.Decimal('9.00'),
        isExactMatch: true,
      },
      {
        questionId: STD_Q2_ID,
        optionAId: STD_Q2_OPT_A,
        optionBId: STD_Q2_OPT_A,
        religionCombinationId: null,
        compatibilityPoints: new Prisma.Decimal('10.00'),
        isExactMatch: true,
      },
      {
        questionId: STD_Q2_ID,
        optionAId: STD_Q2_OPT_A,
        optionBId: STD_Q2_OPT_B,
        religionCombinationId: null,
        compatibilityPoints: new Prisma.Decimal('3.00'),
        isExactMatch: false,
      },
      {
        questionId: STD_Q2_ID,
        optionAId: STD_Q2_OPT_B,
        optionBId: STD_Q2_OPT_B,
        religionCombinationId: null,
        compatibilityPoints: new Prisma.Decimal('8.00'),
        isExactMatch: true,
      },
    );

    // Active Assessment with 2 Standard questions (weights 2.00 and 1.50) + 1 Custom question (default weight 1.25)
    store.state.assessments.set(ASSESSMENT_ID, {
      id: ASSESSMENT_ID,
      creatorId: USER_A_ID,
      status: AssessmentStatus.ACTIVE,
      religionCombinationId: REL_COMB_ID,
      questionCount: 2,
      deletedAt: null,
      createdAt: new Date('2026-12-03T10:00:00.000Z'),
      completedAt: null,
    });

    store.state.participants.push(
      {
        id: PART_A_ID,
        assessmentId: ASSESSMENT_ID,
        userId: USER_A_ID,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.ACCEPTED,
        languageSnapshot: Language.ENGLISH,
        religionSnapshot: Religion.MUSLIM,
        genderSnapshot: Gender.MALE,
        completedAt: null,
        deletedAt: null,
        createdAt: new Date('2026-12-03T10:00:00.000Z'),
      },
      {
        id: PART_B_ID,
        assessmentId: ASSESSMENT_ID,
        userId: USER_B_ID,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.ACCEPTED,
        languageSnapshot: Language.AMHARIC,
        religionSnapshot: Religion.MUSLIM,
        genderSnapshot: Gender.FEMALE,
        completedAt: null,
        deletedAt: null,
        createdAt: new Date('2026-12-03T10:00:00.000Z'),
      },
    );

    store.state.assessmentQuestions.push(
      {
        id: AQ_STD1_ID,
        assessmentId: ASSESSMENT_ID,
        sourceType: AssessmentQuestionSource.STANDARD,
        standardQuestionId: STD_Q1_ID,
        customQuestionId: null,
        displayOrder: 1,
        importanceWeightSnapshot: new Prisma.Decimal('2.00'),
        scoringRulesSnapshot: null,
        questionTranslationsSnapshot: {
          ENGLISH: { text: 'Family involvement preference?', helpText: 'Consider long term.' },
          AMHARIC: { text: 'የቤተሰብ ተሳትፎ ምርጫ?', helpText: null },
        },
        answerOptionsSnapshot: [
          {
            id: STD_Q1_OPT_A,
            optionKey: 'YES',
            displayOrder: 1,
            translations: { ENGLISH: { label: 'Close' }, AMHARIC: { label: 'ቅርብ' } },
          },
          {
            id: STD_Q1_OPT_B,
            optionKey: 'FLEXIBLE',
            displayOrder: 2,
            translations: { ENGLISH: { label: 'Flexible' }, AMHARIC: { label: 'ተለዋዋጭ' } },
          },
        ],
      },
      {
        id: AQ_STD2_ID,
        assessmentId: ASSESSMENT_ID,
        sourceType: AssessmentQuestionSource.STANDARD,
        standardQuestionId: STD_Q2_ID,
        customQuestionId: null,
        displayOrder: 2,
        importanceWeightSnapshot: new Prisma.Decimal('1.50'),
        scoringRulesSnapshot: null,
        questionTranslationsSnapshot: {
          ENGLISH: { text: 'Communication cadence?', helpText: null },
          AMHARIC: { text: 'የግንኙነት ድግግሞሽ?', helpText: null },
        },
        answerOptionsSnapshot: [
          {
            id: STD_Q2_OPT_A,
            optionKey: 'OFTEN',
            displayOrder: 1,
            translations: { ENGLISH: { label: 'Daily' }, AMHARIC: { label: 'በየቀኑ' } },
          },
          {
            id: STD_Q2_OPT_B,
            optionKey: 'RARELY',
            displayOrder: 2,
            translations: { ENGLISH: { label: 'As needed' }, AMHARIC: { label: 'በሚያስፈልግበት ጊዜ' } },
          },
        ],
      },
      {
        id: AQ_CUST1_ID,
        assessmentId: ASSESSMENT_ID,
        sourceType: AssessmentQuestionSource.CUSTOM,
        standardQuestionId: null,
        customQuestionId: CUSTOM_Q1_ID,
        displayOrder: 3,
        importanceWeightSnapshot: new Prisma.Decimal('1.25'),
        scoringRulesSnapshot: {
          individualByOptionId: {
            [CUSTOM_OPT_1]: 4,
            [CUSTOM_OPT_2]: 2,
          },
          compatibilityPairs: [
            { optionAId: CUSTOM_OPT_1, optionBId: CUSTOM_OPT_1, compatibilityPoints: 4, isExactMatch: true },
            { optionAId: CUSTOM_OPT_1, optionBId: CUSTOM_OPT_2, compatibilityPoints: 2, isExactMatch: false },
            { optionAId: CUSTOM_OPT_2, optionBId: CUSTOM_OPT_2, compatibilityPoints: 4, isExactMatch: true },
          ],
        },
        questionTranslationsSnapshot: {
          ENGLISH: { text: 'Relocation openness?' },
          AMHARIC: { text: 'ወደ ሌላ ቦታ ለመዛወር ዝግጁነት?' },
        },
        answerOptionsSnapshot: [
          {
            id: CUSTOM_OPT_1,
            displayOrder: 1,
            optionText: 'Open',
            translations: { ENGLISH: { label: 'Open' }, AMHARIC: { label: 'ክፍት ነኝ' } },
          },
          {
            id: CUSTOM_OPT_2,
            displayOrder: 2,
            optionText: 'Prefer staying',
            translations: { ENGLISH: { label: 'Prefer staying' }, AMHARIC: { label: 'እዚሁ መቆየት' } },
          },
        ],
      },
    );

    // Second assessment for cross-assessment reference testing
    store.state.assessments.set(OTHER_ASSESSMENT_ID, {
      id: OTHER_ASSESSMENT_ID,
      creatorId: USER_A_ID,
      status: AssessmentStatus.ACTIVE,
      religionCombinationId: REL_COMB_ID,
      questionCount: 1,
      deletedAt: null,
      createdAt: new Date(),
    });
    store.state.assessmentQuestions.push({
      id: OTHER_AQ_ID,
      assessmentId: OTHER_ASSESSMENT_ID,
      sourceType: AssessmentQuestionSource.STANDARD,
      standardQuestionId: STD_Q1_ID,
      customQuestionId: null,
      displayOrder: 1,
      importanceWeightSnapshot: new Prisma.Decimal('1.00'),
      questionTranslationsSnapshot: { ENGLISH: { text: 'Other assessment question?' } },
      answerOptionsSnapshot: [
        { id: STD_Q1_OPT_A, optionKey: 'YES', displayOrder: 1, translations: { ENGLISH: { label: 'Close' } } },
      ],
    });

    // Approved channel for anonymous report tests
    store.state.approvedChannels.set(CHANNEL_ID, {
      id: CHANNEL_ID,
      telegramChannelId: -1001234567890n,
      channelUsername: 'pairly_reports',
      channelTitle: 'Pairly Reports',
      isActive: true,
      approvedByAdminId: 'admin-1',
      approvedAt: new Date('2026-12-01T00:00:00.000Z'),
      revokedAt: null,
    });
  });

  it('enforces answer submission validation: rejects unauthorized users, invalid options, cross-assessment questions, and duplicates', async () => {
    // Non-participant rejected
    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: STRANGER_ID,
        answers: [{ assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A }],
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Cross-assessment question reference rejected
    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_A_ID,
        answers: [{ assessmentQuestionId: OTHER_AQ_ID, selectedOptionId: STD_Q1_OPT_A }],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Option belonging to Q2 submitted for Q1 rejected
    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_A_ID,
        answers: [{ assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q2_OPT_A }],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Duplicate question within single submission payload rejected
    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_A_ID,
        answers: [
          { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
          { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_B },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Valid partial submission -> IN_PROGRESS, duplicate follow-up rejected with 409
    const partial = await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_A_ID,
      answers: [{ assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A }],
    });
    expect(partial.participantStatus).toBe(ParticipantStatus.IN_PROGRESS);
    expect(partial.assessmentStatus).toBe(AssessmentStatus.ACTIVE);
    expect(partial.answeredCount).toBe(1);

    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_A_ID,
        answers: [{ assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_B }],
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('completes participants independently, enforces strict privacy & reveal preferences, and calculates weighted hybrid scores once', async () => {
    // Participant A submits all 3 answers (Q1=OPT_A, Q2=OPT_A, CUST1=CUST_OPT_1)
    const subA = await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_A_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_1 },
      ],
    });
    expect(subA.justCompletedParticipant).toBe(true);
    expect(subA.assessmentCompleted).toBe(false);
    expect(subA.assessmentStatus).toBe(AssessmentStatus.ACTIVE);

    // Privacy before both submit: A sees own answers, B cannot see A's answers, results unavailable
    const ownA = await assessmentParticipationService.getOwnAnswers(ASSESSMENT_ID, USER_A_ID);
    expect(ownA).toHaveLength(3);
    expect(ownA[0]?.questionText).toBe('Family involvement preference?');

    await expect(
      assessmentParticipationService.getPartnerRevealedAnswers(ASSESSMENT_ID, USER_B_ID),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assessmentParticipationService.getAssessmentResults(ASSESSMENT_ID, USER_A_ID),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Re-submission by A rejected
    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_A_ID,
        answers: [{ assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_B }],
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Participant B submits differing answers (Q1=OPT_B [partial compat], Q2=OPT_A [exact match], CUST1=CUST_OPT_2 [partial])
    const subB = await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_B_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_B },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_2 },
      ],
    });

    expect(subB.assessmentCompleted).toBe(true);
    expect(subB.assessmentStatus).toBe(AssessmentStatus.COMPLETED);
    expect(notifications.some((n) => n.telegramId === 10001n && n.text.includes('COMPLETED'))).toBe(
      true,
    );

    // Verify exact weighted calculations:
    // Participant A individual: 10*2.0 + 8*1.5 + 4*1.25 = 20 + 12 + 5 = 37.00
    // Participant B individual: 7*2.0 + 8*1.5 + 2*1.25 = 14 + 12 + 2.5 = 28.50
    // Average individual: (37 + 28.5) / 2 = 32.75
    // Pairwise compatibility: 6*2.0 + 10*1.5 + 2*1.25 = 12 + 15 + 2.5 = 29.50 (distinct from avg 32.75!)
    expect(subB.result).toMatchObject({
      participantAIndividualScore: '37.00',
      participantBIndividualScore: '28.50',
      averageIndividualScore: '32.75',
      pairwiseCompatibilityScore: '29.50',
      disclaimer: COMPATIBILITY_DISCLAIMER,
      myAnswersShared: false,
      partnerAnswersShared: false,
    });

    // Privacy after completion: partner answers still hidden until revealed
    await expect(
      assessmentParticipationService.getPartnerRevealedAnswers(ASSESSMENT_ID, USER_A_ID),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assessmentParticipationService.getPartnerRevealedAnswers(ASSESSMENT_ID, USER_B_ID),
    ).rejects.toMatchObject({ statusCode: 403 });

    // One-sided reveal: A reveals -> B can see A's answers (localized to B's AMHARIC snapshot!), A still CANNOT see B's!
    await assessmentParticipationService.updateAnswerVisibilityPreference(
      ASSESSMENT_ID,
      USER_A_ID,
      true,
    );
    const revealedToB = await assessmentParticipationService.getPartnerRevealedAnswers(
      ASSESSMENT_ID,
      USER_B_ID,
    );
    expect(revealedToB.answers).toHaveLength(3);
    expect(revealedToB.answers[0]?.questionText).toBe('የቤተሰብ ተሳትፎ ምርጫ?');
    expect(revealedToB.answers[0]?.selectedOptionLabel).toBe('ቅርብ');

    await expect(
      assessmentParticipationService.getPartnerRevealedAnswers(ASSESSMENT_ID, USER_A_ID),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Both reveal -> mutual review allowed
    await assessmentParticipationService.updateAnswerVisibilityPreference(
      ASSESSMENT_ID,
      USER_B_ID,
      true,
    );
    const revealedToA = await assessmentParticipationService.getPartnerRevealedAnswers(
      ASSESSMENT_ID,
      USER_A_ID,
    );
    expect(revealedToA.answers).toHaveLength(3);
    expect(revealedToA.answers[2]?.selectedOptionLabel).toBe('Prefer staying');

    // Unauthorized stranger rejected
    await expect(
      assessmentParticipationService.getPartnerRevealedAnswers(ASSESSMENT_ID, STRANGER_ID),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Persisted result is NOT recalculated on subsequent reads even if rules change
    store.state.individualScoringRules[0].points = new Prisma.Decimal('999.00');
    const persisted = await assessmentParticipationService.getAssessmentResults(
      ASSESSMENT_ID,
      USER_A_ID,
    );
    expect(persisted.participantAIndividualScore).toBe('37.00');
  });

  it('prevents duplicate calculation when concurrent final submissions occur', async () => {
    // Submit first 2 answers for both, leaving Q_CUST1 as final concurrent step
    await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_A_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
      ],
    });
    await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_B_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_B },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
      ],
    });

    const [resA, resB] = await Promise.all([
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_A_ID,
        answers: [{ assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_1 }],
      }),
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_B_ID,
        answers: [{ assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_2 }],
      }),
    ]);

    expect(resA.assessmentCompleted).toBe(false);
    expect(resB.assessmentCompleted).toBe(true);
    expect(store.state.assessmentResults.size).toBe(1);
    expect(resB.result?.pairwiseCompatibilityScore).toBe('29.50');
  });

  it('rejects unconfigured custom question scoring without inventing points and supports DB custom scoring rules when configured', async () => {
    // Remove snapshot rules and leave DB custom scoring rules empty -> must fail clearly with 503
    const customAq = store.state.assessmentQuestions.find((q) => q.id === AQ_CUST1_ID);
    customAq.scoringRulesSnapshot = null;

    await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_A_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_1 },
      ],
    });
    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: ASSESSMENT_ID,
        userId: USER_B_ID,
        answers: [
          { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
          { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
          { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_2 },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 503 });

    // Once DB custom scoring rules exist, B submission completes & uses configured points * defaultWeightSnapshot (1.25)
    store.state.customIndividualScoringRules.push(
      { customQuestionId: CUSTOM_Q1_ID, customAnswerOptionId: CUSTOM_OPT_1, points: new Prisma.Decimal('4.00') },
      { customQuestionId: CUSTOM_Q1_ID, customAnswerOptionId: CUSTOM_OPT_2, points: new Prisma.Decimal('2.00') },
    );
    store.state.customCompatibilityScoringRules.push(
      { customQuestionId: CUSTOM_Q1_ID, optionAId: CUSTOM_OPT_1, optionBId: CUSTOM_OPT_1, compatibilityPoints: new Prisma.Decimal('4.00'), isExactMatch: true },
      { customQuestionId: CUSTOM_Q1_ID, optionAId: CUSTOM_OPT_1, optionBId: CUSTOM_OPT_2, compatibilityPoints: new Prisma.Decimal('2.00'), isExactMatch: false },
      { customQuestionId: CUSTOM_Q1_ID, optionAId: CUSTOM_OPT_2, optionBId: CUSTOM_OPT_2, compatibilityPoints: new Prisma.Decimal('4.00'), isExactMatch: true },
    );

    const subBCompleted = await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_B_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_2 },
      ],
    });
    expect(subBCompleted.assessmentCompleted).toBe(true);

    const checkScores = await calculateAssessmentScores(mockPrisma as any, ASSESSMENT_ID);
    // Participant A: 10*2 + 8*1.5 + 4*1.25 = 37; Participant B: 10*2 + 8*1.5 + 2*1.25 = 34.5; avg = 35.75; compat = 37.5
    expect(checkScores.participantAIndividualScore.toFixed(2)).toBe('37.00');
    expect(checkScores.participantBIndividualScore.toFixed(2)).toBe('34.50');
    expect(checkScores.averageIndividualScore.toFixed(2)).toBe('35.75');
    expect(checkScores.pairwiseCompatibilityScore.toFixed(2)).toBe('37.50');
  });

  it('enforces participant-specific deletion rules across COMPLETED, CANCELLED, EXPIRED, and ACTIVE statuses', async () => {
    // ACTIVE cannot be directly deleted
    await expect(
      assessmentParticipationService.deleteParticipantAssessmentCopy(
        ASSESSMENT_ID,
        USER_A_ID,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Complete assessment -> delete Participant A's copy -> Participant B retains everything
    await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_A_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_1 },
      ],
    });
    await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_B_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_1 },
      ],
    });

    const delA = await assessmentParticipationService.deleteParticipantAssessmentCopy(
      ASSESSMENT_ID,
      USER_A_ID,
    );
    expect(delA.sharedDataRetainedForPartner).toBe(true);
    expect(store.state.assessments.get(ASSESSMENT_ID).deletedAt).toBeNull();

    // A can no longer view results or answers; B retains full results & history
    await expect(
      assessmentParticipationService.getAssessmentResults(ASSESSMENT_ID, USER_A_ID),
    ).rejects.toMatchObject({ statusCode: 404 });

    const bResults = await assessmentParticipationService.getAssessmentResults(
      ASSESSMENT_ID,
      USER_B_ID,
    );
    expect(bResults.pairwiseCompatibilityScore).toBe('40.00');

    // CANCELLED and EXPIRED deletion allowed for respective copies
    const cancelledId = store.nextUuid();
    store.state.assessments.set(cancelledId, {
      id: cancelledId,
      creatorId: USER_A_ID,
      status: AssessmentStatus.CANCELLED,
      questionCount: 1,
      deletedAt: null,
      createdAt: new Date(),
    });
    store.state.participants.push({
      id: store.nextUuid(),
      assessmentId: cancelledId,
      userId: USER_A_ID,
      role: ParticipantRole.CREATOR,
      status: ParticipantStatus.CANCELLED,
      languageSnapshot: Language.ENGLISH,
      religionSnapshot: Religion.MUSLIM,
      genderSnapshot: Gender.MALE,
      deletedAt: null,
    });
    const delCancelled =
      await assessmentParticipationService.deleteParticipantAssessmentCopy(
        cancelledId,
        USER_A_ID,
      );
    expect(delCancelled.assessmentId).toBe(cancelledId);

    const expiredId = store.nextUuid();
    store.state.assessments.set(expiredId, {
      id: expiredId,
      creatorId: USER_A_ID,
      status: AssessmentStatus.EXPIRED,
      questionCount: 1,
      deletedAt: null,
      createdAt: new Date(),
    });
    store.state.participants.push({
      id: store.nextUuid(),
      assessmentId: expiredId,
      userId: USER_B_ID,
      role: ParticipantRole.INVITED,
      status: ParticipantStatus.CANCELLED,
      languageSnapshot: Language.AMHARIC,
      religionSnapshot: Religion.MUSLIM,
      genderSnapshot: Gender.FEMALE,
      deletedAt: null,
    });
    const delExpired =
      await assessmentParticipationService.deleteParticipantAssessmentCopy(
        expiredId,
        USER_B_ID,
      );
    expect(delExpired.assessmentId).toBe(expiredId);
  });

  it('allows independent anonymous report requests and excludes all private fields from public payload', async () => {
    await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_A_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_1 },
      ],
    });
    await assessmentParticipationService.submitAnswers({
      assessmentId: ASSESSMENT_ID,
      userId: USER_B_ID,
      answers: [
        { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_B },
        { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
        { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_2 },
      ],
    });

    // Non-participant rejected
    await expect(
      assessmentParticipationService.requestAnonymousReport({
        assessmentId: ASSESSMENT_ID,
        userId: STRANGER_ID,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Participant B requests publication independently (without Participant A consent)
    const reqB = await assessmentParticipationService.requestAnonymousReport({
      assessmentId: ASSESSMENT_ID,
      userId: USER_B_ID,
    });
    expect(reqB.status).toBe(AnonymousReportRequestStatus.PENDING);
    expect(reqB.mutualConsentRequired).toBe(false);
    expect(reqB.assessmentId).toBe(ASSESSMENT_ID);
    expect(reqB.requestedByParticipantId).toBe(PART_B_ID);

    const serializedPublic = JSON.stringify(reqB.publicReportPreview);
    expect(Object.keys(reqB.publicReportPreview).sort()).toEqual([
      'averageIndividualScore',
      'disclaimer',
      'pairwiseCompatibilityScore',
    ]);
    expect(serializedPublic).not.toContain('Yusuf');
    expect(serializedPublic).not.toContain('Amina');
    expect(serializedPublic).not.toContain('10001');
    expect(serializedPublic).not.toContain(ASSESSMENT_ID);
    expect(serializedPublic).not.toContain('37.00');
    expect(serializedPublic).not.toContain('28.50');

    const directPayload = buildAnonymousPublicReportPayload({
      pairwiseCompatibilityScore: new Prisma.Decimal('29.50'),
      averageIndividualScore: new Prisma.Decimal('32.75'),
    });
    expect(directPayload.pairwiseCompatibilityScore).toBe('29.50');
    expect(directPayload.averageIndividualScore).toBe('32.75');
  });

  it('enforces Telegram participant auth, anti-impersonation, Zod validation, and Swagger documentation on participation endpoints', async () => {
    // Unauthenticated rejected 401
    await request(app)
      .post(`/api/v1/assessments/${ASSESSMENT_ID}/answers`)
      .send({ answers: [] })
      .expect(401);

    // Administrator token cannot impersonate or access Telegram participant routes (401)
    mockAdminAuth(AdminRoleCode.SUPER_ADMIN);
    await request(app)
      .get(`/api/v1/assessments/${ASSESSMENT_ID}/results`)
      .set('Authorization', 'Bearer supa-admin-token')
      .expect(401);

    // Issue and exchange single-use codes for Participant A (10001n) and Participant B (10002n)
    const codeA = await telegramAuthService.issueAuthCodeForTelegramUser(10001n);
    const codeB = await telegramAuthService.issueAuthCodeForTelegramUser(10002n);

    const exA = await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: codeA.rawCode })
      .expect(200);
    const exB = await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: codeB.rawCode })
      .expect(200);

    const tokenA = exA.body.data.accessToken as string;
    const tokenB = exB.body.data.accessToken as string;

    // Attempt to override userId or telegramId in body/query rejected (403)
    await request(app)
      .post(`/api/v1/assessments/${ASSESSMENT_ID}/answers`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        userId: USER_B_ID,
        answers: [
          { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
        ],
      })
      .expect(403);

    // Authenticated Participant A and B submit answers using derived token identities
    await request(app)
      .post(`/api/v1/assessments/${ASSESSMENT_ID}/answers`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        answers: [
          { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_A },
          { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
          { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_1 },
        ],
      })
      .expect(200);

    await request(app)
      .post(`/api/v1/assessments/${ASSESSMENT_ID}/answers`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        answers: [
          { assessmentQuestionId: AQ_STD1_ID, selectedOptionId: STD_Q1_OPT_B },
          { assessmentQuestionId: AQ_STD2_ID, selectedOptionId: STD_Q2_OPT_A },
          { assessmentQuestionId: AQ_CUST1_ID, selectedOptionId: CUSTOM_OPT_2 },
        ],
      })
      .expect(200);

    const resHttp = await request(app)
      .get(`/api/v1/assessments/${ASSESSMENT_ID}/results`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(resHttp.body.data.result.pairwiseCompatibilityScore).toBe('29.50');

    // Unrevealed partner answers blocked 403
    await request(app)
      .get(`/api/v1/assessments/${ASSESSMENT_ID}/partner-answers`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403);

    // Reveal B -> A can fetch partner answers
    await request(app)
      .patch(`/api/v1/assessments/${ASSESSMENT_ID}/visibility`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ shareAnswersWithPartner: true })
      .expect(200);

    const partnerHttp = await request(app)
      .get(`/api/v1/assessments/${ASSESSMENT_ID}/partner-answers`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(partnerHttp.body.data.answers).toHaveLength(3);

    await request(app)
      .post(`/api/v1/assessments/${ASSESSMENT_ID}/anonymous-report-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(201);

    await request(app)
      .delete(`/api/v1/assessments/${ASSESSMENT_ID}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(200);

    const docs = await request(app).get('/api/docs.json').expect(200);
    expect(docs.body.paths).toHaveProperty('/api/v1/auth/telegram/exchange');
    expect(docs.body.paths).toHaveProperty('/api/v1/assessments/{id}/answers');
    expect(docs.body.paths).toHaveProperty('/api/v1/assessments/{id}/results');
    expect(docs.body.paths).toHaveProperty('/api/v1/assessments/{id}/visibility');
    expect(docs.body.paths).toHaveProperty('/api/v1/assessments/{id}/partner-answers');
    expect(docs.body.paths).toHaveProperty(
      '/api/v1/assessments/{id}/anonymous-report-requests',
    );
  });

  it('drives Telegram interactive answering, confirmation, results, reveal toggle, anonymous request, and deletion', async () => {
    const botA = createMockBotContext(10001, 'yusuf_a');
    const botB = createMockBotContext(10002, 'amina_b');

    await handleAssessmentsCommand(botA.ctx, 10001n);
    expect(botA.replies.some((r) => r.text.includes('Yusuf') || r.text.includes('ACTIVE'))).toBe(
      true,
    );

    // Participant A answers all 3 questions via Telegram inline callbacks & confirms
    await handleStartAnsweringAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('Family involvement preference?');

    await handleSelectAnswerOptionAction(botA.ctx, 10001n, 0, 0); // Q1 -> Close (OPT_A)
    await handleSelectAnswerOptionAction(botA.ctx, 10001n, 1, 0); // Q2 -> Daily (OPT_A)
    await handleSelectAnswerOptionAction(botA.ctx, 10001n, 2, 0); // Custom -> Open (CUSTOM_OPT_1)
    expect(botA.replies.at(-1)?.text).toContain('Confirm submission');

    await handleConfirmAnswerSubmissionAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('Waiting for the other participant');

    await handleSubmissionStatusAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('3/3');

    // Participant B answers in AMHARIC & confirms -> assessment completes
    await handleStartAnsweringAction(botB.ctx, 10002n, ASSESSMENT_ID);
    expect(botB.replies.at(-1)?.text).toContain('የቤተሰብ ተሳትፎ ምርጫ?');

    await handleSelectAnswerOptionAction(botB.ctx, 10002n, 0, 1); // Flexible
    await handleSelectAnswerOptionAction(botB.ctx, 10002n, 1, 0); // Daily
    await handleSelectAnswerOptionAction(botB.ctx, 10002n, 2, 1); // Prefer staying
    await handleConfirmAnswerSubmissionAction(botB.ctx, 10002n, ASSESSMENT_ID);

    expect(botB.replies.at(-1)?.text).toContain('COMPLETED');
    expect(botB.replies.at(-1)?.text).toContain('29.50');

    // Reveal toggle & view partner answers
    await handleViewPartnerAnswersAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('not agreed to reveal');

    await handleSetVisibilityAction(botB.ctx, 10002n, ASSESSMENT_ID, true);
    await handleViewPartnerAnswersAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('Revealed answers from Amina');

    await handleViewResultsAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('37.00');
    expect(botA.replies.at(-1)?.text).toContain('32.75');

    await handleRequestAnonymousReportAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('PENDING');

    await handleDeleteAssessmentCopyAction(botA.ctx, 10001n, ASSESSMENT_ID);
    expect(botA.replies.at(-1)?.text).toContain('deleted');
  });
});
