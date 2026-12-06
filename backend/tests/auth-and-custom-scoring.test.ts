import {
  AccountStatus,
  AdminRoleCode,
  AssessmentQuestionSource,
  AssessmentStatus,
  CustomQuestionModerationStatus,
  Gender,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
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
  process.env.TELEGRAM_AUTH_JWT_SECRET =
    'dedicated-prompt-8-1-telegram-jwt-signing-secret-xyz123456';
  process.env.TELEGRAM_BOT_TOKEN = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
  process.env.SUPABASE_ANON_KEY = 'anon-key-not-used-for-telegram';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key-not-used-for-telegram';

  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `00000000-0000-4000-8000-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    telegramAuthCodes: new Map<string, any>(),
    userBlocks: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    questions: new Map<string, any>(),
    answerOptions: new Map<string, any>(),
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    assessmentAnswers: [] as any[],
    assessmentResults: new Map<string, any>(),
    visibilityPreferences: new Map<string, any>(),
    customQuestions: new Map<string, any>(),
    customAnswerOptions: new Map<string, any>(),
    individualScoringRules: [] as any[],
    compatibilityScoringRules: [] as any[],
    customIndividualScoringRules: [] as any[],
    customCompatibilityScoringRules: [] as any[],
    templates: new Map<string, any>(),
    auditLogs: [] as any[],
  };

  function cloneState() {
    return {
      telegramAuthCodes: new Map(
        [...state.telegramAuthCodes.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      systemSettings: new Map(state.systemSettings),
      assessments: new Map(
        [...state.assessments.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      participants: state.participants.map((p) => ({ ...p })),
      assessmentQuestions: state.assessmentQuestions.map((q) => ({ ...q })),
      assessmentAnswers: state.assessmentAnswers.map((a) => ({ ...a })),
      assessmentResults: new Map(
        [...state.assessmentResults.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      visibilityPreferences: new Map(
        [...state.visibilityPreferences.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      customQuestions: new Map(
        [...state.customQuestions.entries()].map(([k, v]) => [k, { ...v }]),
      ),
      customIndividualScoringRules: state.customIndividualScoringRules.map((r) => ({ ...r })),
      customCompatibilityScoringRules: state.customCompatibilityScoringRules.map((r) => ({ ...r })),
      auditLogs: [...state.auditLogs],
    };
  }

  function restoreState(snap: ReturnType<typeof cloneState>) {
    state.telegramAuthCodes = snap.telegramAuthCodes;
    state.systemSettings = snap.systemSettings;
    state.assessments = snap.assessments;
    state.participants = snap.participants;
    state.assessmentQuestions = snap.assessmentQuestions;
    state.assessmentAnswers = snap.assessmentAnswers;
    state.assessmentResults = snap.assessmentResults;
    state.visibilityPreferences = snap.visibilityPreferences;
    state.customQuestions = snap.customQuestions;
    state.customIndividualScoringRules = snap.customIndividualScoringRules;
    state.customCompatibilityScoringRules = snap.customCompatibilityScoringRules;
    state.auditLogs = snap.auditLogs;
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
    registrationProgress: { findUnique: vi.fn(async () => null) },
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
        if (
          where.expiresAt?.gt &&
          rec.expiresAt.getTime() <= where.expiresAt.gt.getTime()
        ) {
          return { count: 0 };
        }
        state.telegramAuthCodes.set(where.codeHash, { ...rec, ...data });
        return { count: 1 };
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
        const created = {
          id: nextUuid(),
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.systemSettings.set(where.key, created);
        return created;
      }),
    },
    religionCombination: {
      findUnique: vi.fn(async ({ where }: { where: { code: ReligionCombinationCode } }) => {
        return state.religionCombinations.get(where.code) ?? null;
      }),
    },
    question: {
      findMany: vi.fn(async ({ where }: any) => {
        const combId = where?.applicabilities?.some?.religionCombinationId;
        const result: any[] = [];
        for (const q of state.questions.values()) {
          if (where?.isActive !== undefined && q.isActive !== where.isActive) continue;
          if (where?.status !== undefined && q.status !== where.status) continue;
          if (
            combId &&
            !q.applicabilities.some(
              (a: any) => a.religionCombinationId === combId && a.isApplicable,
            )
          ) {
            continue;
          }
          result.push(q);
        }
        return result;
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
    customQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const customId = nextUuid();
        const now = new Date();
        const options = (data.options?.create ?? []).map((opt: any) => {
          const optId = nextUuid();
          const optTranslations = (opt.translations?.create ?? []).map((tr: any) => ({
            id: nextUuid(),
            customAnswerOptionId: optId,
            language: tr.language,
            label: tr.label,
            createdAt: now,
            updatedAt: now,
          }));
          const savedOpt = {
            id: optId,
            customQuestionId: customId,
            displayOrder: opt.displayOrder,
            optionText: opt.optionText,
            translations: optTranslations,
            createdAt: now,
          };
          state.customAnswerOptions.set(optId, savedOpt);
          return savedOpt;
        });
        const created = {
          id: customId,
          assessmentId: data.assessmentId,
          creatorId: data.creatorId,
          slotNumber: data.slotNumber,
          sourceLanguage: data.sourceLanguage,
          questionText: data.questionText,
          defaultWeightSnapshot: data.defaultWeightSnapshot,
          moderationStatus: data.moderationStatus,
          options,
          translations: (data.translations?.create ?? []).map((tr: any) => ({
            id: nextUuid(),
            customQuestionId: customId,
            ...tr,
            createdAt: now,
            updatedAt: now,
          })),
          createdAt: now,
          updatedAt: now,
        };
        state.customQuestions.set(customId, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const cq = state.customQuestions.get(where.id);
        if (!cq) return null;
        const out: any = { ...cq };
        if (include?.options) {
          out.options = [...state.customAnswerOptions.values()]
            .filter((o) => o.customQuestionId === cq.id)
            .sort((a, b) => a.displayOrder - b.displayOrder);
        }
        if (include?.individualScoringRules) {
          out.individualScoringRules = state.customIndividualScoringRules.filter(
            (r) => r.customQuestionId === cq.id,
          );
        }
        if (include?.compatibilityRules) {
          out.compatibilityRules = state.customCompatibilityScoringRules.filter(
            (r) => r.customQuestionId === cq.id,
          );
        }
        return out;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const cq = state.customQuestions.get(where.id);
        if (!cq) throw new Error('CustomQuestion not found');
        const updated = { ...cq, ...data, updatedAt: new Date() };
        state.customQuestions.set(where.id, updated);
        return updated;
      }),
    },
    customIndividualScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.customQuestionId?.in ?? [];
        return state.customIndividualScoringRules.filter((r) =>
          ids.includes(r.customQuestionId),
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const dup = state.customIndividualScoringRules.find(
          (r) =>
            r.customQuestionId === data.customQuestionId &&
            r.customAnswerOptionId === data.customAnswerOptionId,
        );
        if (dup) throw new Error('Duplicate custom individual scoring rule');
        const created = { id: nextUuid(), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.customIndividualScoringRules.push(created);
        return created;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const key = where.customQuestionId_customAnswerOptionId;
        const idx = state.customIndividualScoringRules.findIndex(
          (r) =>
            r.customQuestionId === key.customQuestionId &&
            r.customAnswerOptionId === key.customAnswerOptionId,
        );
        if (idx >= 0) {
          const updated = {
            ...state.customIndividualScoringRules[idx],
            ...update,
            updatedAt: new Date(),
          };
          state.customIndividualScoringRules[idx] = updated;
          return updated;
        }
        const created = { id: nextUuid(), ...create, createdAt: new Date(), updatedAt: new Date() };
        state.customIndividualScoringRules.push(created);
        return created;
      }),
    },
    customCompatibilityScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.customQuestionId?.in ?? [];
        return state.customCompatibilityScoringRules.filter((r) =>
          ids.includes(r.customQuestionId),
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const dup = state.customCompatibilityScoringRules.find(
          (r) =>
            r.customQuestionId === data.customQuestionId &&
            r.optionAId === data.optionAId &&
            r.optionBId === data.optionBId,
        );
        if (dup) throw new Error('Duplicate custom compatibility scoring rule');
        const created = { id: nextUuid(), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.customCompatibilityScoringRules.push(created);
        return created;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const key = where.customQuestionId_optionAId_optionBId;
        const idx = state.customCompatibilityScoringRules.findIndex(
          (r) =>
            r.customQuestionId === key.customQuestionId &&
            r.optionAId === key.optionAId &&
            r.optionBId === key.optionBId,
        );
        if (idx >= 0) {
          const updated = {
            ...state.customCompatibilityScoringRules[idx],
            ...update,
            updatedAt: new Date(),
          };
          state.customCompatibilityScoringRules[idx] = updated;
          return updated;
        }
        const created = { id: nextUuid(), ...create, createdAt: new Date(), updatedAt: new Date() };
        state.customCompatibilityScoringRules.push(created);
        return created;
      }),
    },
    savedTemplate: {
      create: vi.fn(async ({ data }: any) => {
        const id = nextUuid();
        const now = new Date();
        const customQuestions = (data.customQuestions?.create ?? []).map((cq: any) => ({
          id: nextUuid(),
          templateId: id,
          ...cq,
          createdAt: now,
        }));
        const tpl = { id, ownerId: data.ownerId, name: data.name, customQuestions, createdAt: now };
        state.templates.set(id, tpl);
        return tpl;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return state.templates.get(where.id) ?? null;
      }),
    },
    assessment: {
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          ...data,
          deletedAt: null,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        state.assessments.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        let combination = null;
        for (const rc of state.religionCombinations.values()) {
          if (rc.id === a.religionCombinationId) combination = rc;
        }
        const out: any = { ...a, religionCombination: combination };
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
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: nextUuid(),
          ...data,
          completedAt: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.participants.push(created);
        return created;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return state.participants
          .filter((p) => !where?.assessmentId || p.assessmentId === where.assessmentId)
          .map(attachParticipantRelations);
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        state.participants = state.participants.map((p) => {
          if (where.id && p.id !== where.id) return p;
          if (where.assessmentId && p.assessmentId !== where.assessmentId) return p;
          if (where.completedAt === null && p.completedAt !== null) return p;
          if (where.status?.in && !where.status.in.includes(p.status)) return p;
          count += 1;
          return { ...p, ...data, updatedAt: new Date() };
        });
        return { count };
      }),
    },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.assessmentQuestions.push(created);
        return created;
      }),
    },
    assessmentAnswer: {
      findMany: vi.fn(async ({ where }: any) => {
        return state.assessmentAnswers.filter(
          (a) =>
            (!where?.assessmentId || a.assessmentId === where.assessmentId) &&
            (!where?.participantId || a.participantId === where.participantId),
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date(), updatedAt: new Date() };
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
        const created = { id: nextUuid(), ...data, createdAt: new Date(), updatedAt: new Date() };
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
        const created = { id: nextUuid(), ...create, createdAt: new Date(), updatedAt: new Date() };
        state.visibilityPreferences.set(where.participantId, created);
        return created;
      }),
    },
    adminAuditLog: {
      create: vi.fn(async ({ data }: any) => {
        const entry = { id: nextUuid(), ...data, createdAt: new Date() };
        state.auditLogs.push(entry);
        return entry;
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
        state.userBlocks = [];
        state.systemSettings.clear();
        state.religionCombinations.clear();
        state.questions.clear();
        state.answerOptions.clear();
        state.assessments.clear();
        state.participants = [];
        state.assessmentQuestions = [];
        state.assessmentAnswers = [];
        state.assessmentResults.clear();
        state.visibilityPreferences.clear();
        state.customQuestions.clear();
        state.customAnswerOptions.clear();
        state.individualScoringRules = [];
        state.compatibilityScoringRules = [];
        state.customIndividualScoringRules = [];
        state.customCompatibilityScoringRules = [];
        state.templates.clear();
        state.auditLogs = [];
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
      const { AppError } = await import('../src/utils/AppError');
      throw new AppError('Invalid or expired authentication token', 401);
    }
    return res;
  }),
}));

import { app } from '../src/app';
import { handleAuthCommand } from '../src/bot/handlers';
import { setNotificationSenderForTesting } from '../src/bot/notifications';
import { assessmentParticipationService } from '../src/modules/assessments/assessment.participation.service';
import { assessmentService } from '../src/modules/assessments/assessment.service';
import { resetAuthExchangeRateLimiterForTesting } from '../src/modules/auth/telegramAuth.middleware';
import { telegramAuthService } from '../src/modules/auth/telegramAuth.service';
import {
  hashTelegramAuthCode,
  signTelegramParticipantToken,
} from '../src/modules/auth/telegramAuth.token';

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';
const STRANGER_ID = '33333333-3333-4333-8333-333333333333';

function mockAdmin(role: AdminRoleCode) {
  mockGetUser.mockResolvedValue({ supabaseAuthId: `supa-${role}`, email: `${role}@pairly.app` });
  mockAdminFindUnique.mockResolvedValue({
    id: `admin-${role}`,
    supabaseAuthId: `supa-${role}`,
    email: `${role}@pairly.app`,
    displayName: `${role} Admin`,
    isActive: true,
    role: { code: role, rolePermissions: [] },
  });
}

describe('Prompt 8.1 — Telegram Participant Auth & Custom Question Scoring', () => {
  beforeEach(() => {
    store.reset();
    resetAuthExchangeRateLimiterForTesting();
    vi.clearAllMocks();
    setNotificationSenderForTesting(async () => true);

    store.state.users.set(USER_A_ID, {
      id: USER_A_ID,
      telegramId: 20001n,
      telegramUsername: 'creator_a',
      displayName: 'Yusuf',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-05-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(USER_B_ID, {
      id: USER_B_ID,
      telegramId: 20002n,
      telegramUsername: 'partner_b',
      displayName: 'Amina',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-06-15T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(STRANGER_ID, {
      id: STRANGER_ID,
      telegramId: 20003n,
      telegramUsername: 'stranger_c',
      displayName: 'Tariq',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1993-01-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });

    const mmId = store.nextUuid();
    store.state.religionCombinations.set(ReligionCombinationCode.MUSLIM_MUSLIM, {
      id: mmId,
      code: ReligionCombinationCode.MUSLIM_MUSLIM,
      religionA: Religion.MUSLIM,
      religionB: Religion.MUSLIM,
      questionProportion: new Prisma.Decimal('100.00'),
      isActive: true,
    });

    // Seed 1 approved standard question with weights + rules
    const stdQId = store.nextUuid();
    const stdOpt1Id = store.nextUuid();
    const stdOpt2Id = store.nextUuid();
    store.state.answerOptions.set(stdOpt1Id, { id: stdOpt1Id, questionId: stdQId, optionKey: 'YES' });
    store.state.answerOptions.set(stdOpt2Id, { id: stdOpt2Id, questionId: stdQId, optionKey: 'NO' });
    store.state.questions.set(stdQId, {
      id: stdQId,
      code: 'STD_1',
      importanceWeight: new Prisma.Decimal('2.00'),
      status: QuestionStatus.APPROVED,
      isActive: true,
      version: 1,
      translations: [{ language: Language.ENGLISH, text: 'Shared values?', helpText: null }],
      answerOptions: [
        {
          id: stdOpt1Id,
          optionKey: 'YES',
          displayOrder: 1,
          isActive: true,
          translations: [{ language: Language.ENGLISH, label: 'Yes' }],
        },
        {
          id: stdOpt2Id,
          optionKey: 'NO',
          displayOrder: 2,
          isActive: true,
          translations: [{ language: Language.ENGLISH, label: 'No' }],
        },
      ],
      applicabilities: [{ religionCombinationId: mmId, isApplicable: true, proportionWeight: null }],
    });
    store.state.individualScoringRules.push(
      { questionId: stdQId, answerOptionId: stdOpt1Id, points: new Prisma.Decimal('10.00') },
      { questionId: stdQId, answerOptionId: stdOpt2Id, points: new Prisma.Decimal('5.00') },
    );
    store.state.compatibilityScoringRules.push(
      {
        questionId: stdQId,
        optionAId: stdOpt1Id,
        optionBId: stdOpt1Id,
        religionCombinationId: null,
        compatibilityPoints: new Prisma.Decimal('10.00'),
        isExactMatch: true,
      },
      {
        questionId: stdQId,
        optionAId: stdOpt1Id,
        optionBId: stdOpt2Id,
        religionCombinationId: null,
        compatibilityPoints: new Prisma.Decimal('3.00'),
        isExactMatch: false,
      },
      {
        questionId: stdQId,
        optionAId: stdOpt2Id,
        optionBId: stdOpt2Id,
        religionCombinationId: null,
        compatibilityPoints: new Prisma.Decimal('8.00'),
        isExactMatch: true,
      },
    );

    store.state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
      id: 'set-qty',
      key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
      value: { quantities: [{ count: 1, isEnabled: true }] },
    });
    store.state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT, {
      id: 'set-weight',
      key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT,
      value: { defaultWeight: 1.5 },
    });
    store.state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES, {
      id: 'set-cust-scoring',
      key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES,
      value: {
        individualPointsByOrder: { '1': 10, '2': 6 },
        exactMatchCompatibilityPoints: 10,
        partialCompatibilityPoints: 4,
      },
    });
  });

  it('issues hashed one-time auth codes via /auth, exchanges atomically, enforces token separation, and rejects invalid/expired/reused/concurrent codes & rate bursts', async () => {
    // 1. Unregistered Telegram user gets /start prompt
    const unregReplies: string[] = [];
    await handleAuthCommand({
      from: { id: 999999, is_bot: false },
      reply: vi.fn(async (t: string) => {
        unregReplies.push(t);
        return {};
      }),
    } as unknown as Context);
    expect(unregReplies[0]).toContain('/start');

    // 2. Registered user receives single-use code via /auth and only hash is persisted
    const authReplies: string[] = [];
    await handleAuthCommand({
      from: { id: 20001, is_bot: false },
      reply: vi.fn(async (t: string) => {
        authReplies.push(t);
        return {};
      }),
    } as unknown as Context);
    const issuedCode = authReplies[0]?.match(/tga_[A-Za-z0-9_-]+/)?.[0];
    expect(issuedCode).toBeTruthy();

    const storedRecord = store.state.telegramAuthCodes.get(
      hashTelegramAuthCode(issuedCode!),
    );
    expect(storedRecord).toBeDefined();
    expect(storedRecord.codeHash).not.toBe(issuedCode);
    expect(storedRecord.consumedAt).toBeNull();

    // 3. Client cannot supply telegramId in exchange request body
    await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: issuedCode, telegramId: '20002' })
      .expect(400);

    // 4. Concurrent consumption of the same one-time code -> exactly 1 succeeds, 1 fails 401
    const [r1, r2] = await Promise.all([
      request(app).post('/api/v1/auth/telegram/exchange').send({ code: issuedCode }),
      request(app).post('/api/v1/auth/telegram/exchange').send({ code: issuedCode }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 401]);

    const okRes = r1.status === 200 ? r1 : r2;
    const participantToken = okRes.body.data.accessToken as string;
    expect(participantToken).toBeTruthy();

    // 5. Reusing already consumed code rejected 401
    await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: issuedCode })
      .expect(401);

    // 6. Invalid & expired codes rejected 401
    await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: 'tga_invalid_nonexistent_code_01234567' })
      .expect(401);

    const expiredIssued = await telegramAuthService.issueAuthCodeForTelegramUser(
      20001n,
      new Date('2020-01-01T00:00:00.000Z'),
    );
    await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: expiredIssued.rawCode })
      .expect(401);

    // 7. Participant token works on /api/v1/auth/telegram/me, rejects tampered/expired tokens
    const meRes = await request(app)
      .get('/api/v1/auth/telegram/me')
      .set('Authorization', `Bearer ${participantToken}`)
      .expect(200);
    expect(meRes.body.data.participant.id).toBe(USER_A_ID);

    const tampered = `${participantToken.slice(0, -4)}zzzz`;
    await request(app)
      .get('/api/v1/auth/telegram/me')
      .set('Authorization', `Bearer ${tampered}`)
      .expect(401);

    const expiredToken = signTelegramParticipantToken(
      { userId: USER_A_ID, telegramId: 20001n },
      Math.floor(Date.now() / 1000) - 10_000,
    ).accessToken;
    await request(app)
      .get('/api/v1/auth/telegram/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);

    // 8. Strict separation: participant token CANNOT access admin routes, admin token still works
    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${participantToken}`)
      .expect(401);

    await request(app)
      .put('/api/v1/assessments/config/custom-question-scoring')
      .set('Authorization', `Bearer ${participantToken}`)
      .send({
        individualPointsByOrder: { '1': 10, '2': 5 },
        exactMatchCompatibilityPoints: 10,
        partialCompatibilityPoints: 4,
      })
      .expect(401);

    mockAdmin(AdminRoleCode.SCORING_ADMIN);
    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer supa-scoring-token')
      .expect(200);

    // Admin token rejected on participant route
    await request(app)
      .get('/api/v1/auth/telegram/me')
      .set('Authorization', 'Bearer supa-scoring-token')
      .expect(401);

    // 9. Rate-limiting returns 429 on excessive exchange attempts
    for (let i = 0; i < 8; i++) {
      await request(app)
        .post('/api/v1/auth/telegram/exchange')
        .send({ code: `tga_rate_probe_${i}_0123456789abcdef` });
    }
    const rateLimited = await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: 'tga_rate_probe_overflow_0123456789' });
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers['retry-after']).toBeDefined();
  });

  it('prevents creating assessments with custom questions when admin scoring rules are missing and validates RBAC + approval + option ownership', async () => {
    store.state.systemSettings.delete(SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES);

    await expect(
      assessmentService.createAssessment({
        creatorUserId: USER_A_ID,
        partnerUserId: USER_B_ID,
        questionCount: 1,
        customQuestions: [
          {
            sourceLanguage: Language.ENGLISH,
            questionText: 'City preference?',
            options: [
              { optionText: 'Addis', displayOrder: 1 },
              { optionText: 'Hawassa', displayOrder: 2 },
            ],
          },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 503 });

    // Unauthorized role (MODERATOR) cannot configure custom scoring
    mockAdmin(AdminRoleCode.MODERATOR);
    await request(app)
      .put('/api/v1/assessments/config/custom-question-scoring')
      .set('Authorization', 'Bearer supa-mod')
      .send({
        individualPointsByOrder: { '1': 10, '2': 6 },
        exactMatchCompatibilityPoints: 10,
        partialCompatibilityPoints: 4,
      })
      .expect(403);

    // Authorized SCORING_ADMIN configures rules -> audit log created -> assessment creation succeeds
    mockAdmin(AdminRoleCode.SCORING_ADMIN);
    await request(app)
      .put('/api/v1/assessments/config/custom-question-scoring')
      .set('Authorization', 'Bearer supa-scoring')
      .send({
        individualPointsByOrder: { '1': 10, '2': 6 },
        exactMatchCompatibilityPoints: 10,
        partialCompatibilityPoints: 4,
      })
      .expect(200);
    expect(
      store.state.auditLogs.some((l) => l.action === 'CUSTOM_QUESTION_SCORING_CONFIG_UPDATED'),
    ).toBe(true);

    // Option #3 missing from config -> clear 503 error instead of inventing points
    await expect(
      assessmentService.createAssessment({
        creatorUserId: USER_A_ID,
        partnerUserId: USER_B_ID,
        questionCount: 1,
        customQuestions: [
          {
            sourceLanguage: Language.ENGLISH,
            questionText: 'Three options?',
            options: [
              { optionText: 'A', displayOrder: 1 },
              { optionText: 'B', displayOrder: 2 },
              { optionText: 'C', displayOrder: 3 },
            ],
          },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 503 });

    // Create two assessments to verify per-CustomQuestion admin API & cross-question / incomplete approval rejection
    const asmt1 = await assessmentService.createAssessment({
      creatorUserId: USER_A_ID,
      partnerUserId: USER_B_ID,
      questionCount: 1,
      customQuestions: [
        {
          sourceLanguage: Language.ENGLISH,
          questionText: 'Custom 1',
          options: [
            { optionText: 'A', displayOrder: 1 },
            { optionText: 'B', displayOrder: 2 },
          ],
        },
      ],
    });
    const asmt2 = await assessmentService.createAssessment({
      creatorUserId: USER_A_ID,
      partnerUserId: USER_B_ID,
      questionCount: 1,
      customQuestions: [
        {
          sourceLanguage: Language.ENGLISH,
          questionText: 'Custom 2',
          options: [
            { optionText: 'X', displayOrder: 1 },
            { optionText: 'Y', displayOrder: 2 },
          ],
        },
      ],
    });

    const cq1 = asmt1.questions.find((q) => q.sourceType === AssessmentQuestionSource.CUSTOM)!;
    const cq2 = asmt2.questions.find((q) => q.sourceType === AssessmentQuestionSource.CUSTOM)!;
    const cq1Opts = (cq1.answerOptionsSnapshot as any[]).map((o) => o.id);
    const cq2Opts = (cq2.answerOptionsSnapshot as any[]).map((o) => o.id);

    // Cross-question option ID rejected (400)
    await request(app)
      .put(`/api/v1/assessments/custom-questions/${cq1.customQuestionId}/scoring`)
      .set('Authorization', 'Bearer supa-scoring')
      .send({
        individualRules: [
          { customAnswerOptionId: cq1Opts[0], points: 8 },
          { customAnswerOptionId: cq2Opts[1], points: 4 },
        ],
        compatibilityRules: [
          { optionAId: cq1Opts[0], optionBId: cq1Opts[0], compatibilityPoints: 10 },
        ],
      })
      .expect(400);

    // Configure complete rules on cq1 and verify incomplete rules reject approval while complete succeeds
    store.state.customCompatibilityScoringRules =
      store.state.customCompatibilityScoringRules.filter(
        (r) => r.customQuestionId !== cq1.customQuestionId,
      );
    await request(app)
      .post(`/api/v1/assessments/custom-questions/${cq1.customQuestionId}/approve-scoring`)
      .set('Authorization', 'Bearer supa-scoring')
      .expect(400);

    await request(app)
      .put(`/api/v1/assessments/custom-questions/${cq1.customQuestionId}/scoring`)
      .set('Authorization', 'Bearer supa-scoring')
      .send({
        individualRules: [
          { customAnswerOptionId: cq1Opts[0], points: 9 },
          { customAnswerOptionId: cq1Opts[1], points: 5 },
        ],
        compatibilityRules: [
          { optionAId: cq1Opts[0], optionBId: cq1Opts[0], compatibilityPoints: 10, isExactMatch: true },
          { optionAId: cq1Opts[0], optionBId: cq1Opts[1], compatibilityPoints: 6, isExactMatch: false },
          { optionAId: cq1Opts[1], optionBId: cq1Opts[1], compatibilityPoints: 9, isExactMatch: true },
        ],
      })
      .expect(200);

    const approveRes = await request(app)
      .post(`/api/v1/assessments/custom-questions/${cq1.customQuestionId}/approve-scoring`)
      .set('Authorization', 'Bearer supa-scoring')
      .expect(200);
    expect(approveRes.body.data.moderationStatus).toBe(
      CustomQuestionModerationStatus.APPROVED,
    );
  });

  it('preserves creation-time custom scoring snapshots after admin updates and applies updated rules to new template reuse', async () => {
    // 1. Create saved template
    const template = await assessmentService.createTemplate({
      ownerUserId: USER_A_ID,
      name: 'Relocation Template',
      customQuestions: [
        {
          sourceLanguage: Language.ENGLISH,
          questionText: 'Relocation readiness?',
          options: [
            { optionText: 'Yes', displayOrder: 1 },
            { optionText: 'Maybe', displayOrder: 2 },
          ],
        },
      ],
    });

    const activateAssessment = (assessmentId: string) => {
      store.state.assessments.get(assessmentId).status = AssessmentStatus.ACTIVE;
      store.state.participants = store.state.participants.map((p) =>
        p.assessmentId === assessmentId
          ? { ...p, status: ParticipantStatus.ACCEPTED }
          : p,
      );
    };

    // 2. Create Assessment 1 under Config v1 (weight 1.5; indiv 10/6; compat exact=10, partial=4)
    const asmt1 = await assessmentService.createAssessmentFromTemplate({
      ownerUserId: USER_A_ID,
      templateId: template.id,
      partnerUserId: USER_B_ID,
      questionCount: 1,
    });
    activateAssessment(asmt1.id);

    // 3. Admin updates BOTH weight (2.0) and custom scoring rules (indiv 20/12; exact=20, partial=8)
    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    await request(app)
      .put('/api/v1/assessments/config/custom-question-weight')
      .set('Authorization', 'Bearer supa-super')
      .send({ defaultWeight: 2 })
      .expect(200);
    await request(app)
      .put('/api/v1/assessments/config/custom-question-scoring')
      .set('Authorization', 'Bearer supa-super')
      .send({
        individualPointsByOrder: { '1': 20, '2': 12 },
        exactMatchCompatibilityPoints: 20,
        partialCompatibilityPoints: 8,
      })
      .expect(200);

    // 4. Create Assessment 2 from the SAME template under Config v2
    const asmt2 = await assessmentService.createAssessmentFromTemplate({
      ownerUserId: USER_A_ID,
      templateId: template.id,
      partnerUserId: USER_B_ID,
      questionCount: 1,
    });
    activateAssessment(asmt2.id);

    const completePair = async (asmt: typeof asmt1) => {
      const std = asmt.questions.find((q) => q.sourceType === AssessmentQuestionSource.STANDARD)!;
      const cust = asmt.questions.find((q) => q.sourceType === AssessmentQuestionSource.CUSTOM)!;
      const stdOpts = (std.answerOptionsSnapshot as any[]).map((o) => o.id);
      const custOpts = (cust.answerOptionsSnapshot as any[]).map((o) => o.id);

      const [rA, rB] = await Promise.all([
        assessmentParticipationService.submitAnswers({
          assessmentId: asmt.id,
          userId: USER_A_ID,
          answers: [
            { assessmentQuestionId: std.id, selectedOptionId: stdOpts[0] }, // YES (10*2 = 20)
            { assessmentQuestionId: cust.id, selectedOptionId: custOpts[0] }, // Opt1
          ],
        }),
        assessmentParticipationService.submitAnswers({
          assessmentId: asmt.id,
          userId: USER_B_ID,
          answers: [
            { assessmentQuestionId: std.id, selectedOptionId: stdOpts[0] }, // YES (10*2 = 20, exact compat 10*2=20)
            { assessmentQuestionId: cust.id, selectedOptionId: custOpts[1] }, // Opt2 (partial compat)
          ],
        }),
      ]);
      return rB.result ?? rA.result!;
    };

    const res1 = await completePair(asmt1);
    const res2 = await completePair(asmt2);

    // Assessment 1 MUST use Config v1 (weight 1.5, indiv 10/6, partial compat 4):
    // A = 20 + 10*1.5 = 35.00; B = 20 + 6*1.5 = 29.00; avg = 32.00; compat = 20 + 4*1.5 = 26.00
    expect(res1.participantAIndividualScore).toBe('35.00');
    expect(res1.participantBIndividualScore).toBe('29.00');
    expect(res1.averageIndividualScore).toBe('32.00');
    expect(res1.pairwiseCompatibilityScore).toBe('26.00');

    // Assessment 2 MUST use Config v2 (weight 2.0, indiv 20/12, partial compat 8):
    // A = 20 + 20*2.0 = 60.00; B = 20 + 12*2.0 = 44.00; avg = 52.00; compat = 20 + 8*2.0 = 36.00
    expect(res2.participantAIndividualScore).toBe('60.00');
    expect(res2.participantBIndividualScore).toBe('44.00');
    expect(res2.averageIndividualScore).toBe('52.00');
    expect(res2.pairwiseCompatibilityScore).toBe('36.00');

    // Verify exact 1 result persisted per assessment and non-participant cannot access results
    expect(store.state.assessmentResults.size).toBe(2);

    const strangerCode = await telegramAuthService.issueAuthCodeForTelegramUser(20003n);
    const strangerEx = await request(app)
      .post('/api/v1/auth/telegram/exchange')
      .send({ code: strangerCode.rawCode })
      .expect(200);
    await request(app)
      .get(`/api/v1/assessments/${asmt1.id}/results`)
      .set('Authorization', `Bearer ${strangerEx.body.data.accessToken}`)
      .expect(403);
  });
});
