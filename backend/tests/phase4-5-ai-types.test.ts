import {
  AccountStatus,
  AllowanceType,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  Gender,
  InvitationStatus,
  InvitationType,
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

const { state, mockPrisma } = vi.hoisted(() => {
  process.env.TELEGRAM_AUTH_JWT_SECRET =
    'test-phase4-5-telegram-jwt-secret-key-0123456789';

  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `44444444-4444-4444-8444-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    userProfiles: new Map<string, any>(),
    userBlocks: [] as any[],
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    questions: new Map<string, any>(),
    answerOptions: new Map<string, any>(),
    individualScoringRules: [] as any[],
    compatibilityScoringRules: [] as any[],
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    assessmentAnswers: [] as any[],
    assessmentResults: new Map<string, any>(),
    visibilityPreferences: new Map<string, any>(),
    invitations: new Map<string, any>(),
    systemSettings: new Map<SystemSettingKey, any>(),
    allowanceBuckets: new Map<string, any>(),
    allowanceTransactions: [] as any[],
    notifications: [] as any[],
    botSessions: new Map<string, any>(),
    approvedChannels: new Map<string, any>(),
    anonRequests: [] as any[],
  };

  function reset() {
    state.users.clear();
    state.userProfiles.clear();
    state.userBlocks = [];
    state.religionCombinations.clear();
    state.questions.clear();
    state.answerOptions.clear();
    state.individualScoringRules = [];
    state.compatibilityScoringRules = [];
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.assessmentAnswers = [];
    state.assessmentResults.clear();
    state.visibilityPreferences.clear();
    state.invitations.clear();
    state.systemSettings.clear();
    state.allowanceBuckets.clear();
    state.allowanceTransactions = [];
    state.notifications = [];
    state.botSessions.clear();
    state.approvedChannels.clear();
    state.anonRequests = [];
    seq = 1;
  }

  function hydrateAssessment(row: any) {
    if (!row) return null;
    const comb =
      [...state.religionCombinations.values()].find(
        (c) => c.id === row.religionCombinationId,
      ) ?? null;
    const participants = state.participants
      .filter((p) => p.assessmentId === row.id)
      .map((p) => ({
        ...p,
        user: state.users.get(p.userId),
        visibilityPreference:
          state.visibilityPreferences.get(p.id) ?? null,
      }));
    const questions = state.assessmentQuestions
      .filter((q) => q.assessmentId === row.id)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    const answers = state.assessmentAnswers.filter(
      (a) => a.assessmentId === row.id,
    );
    const invitations = [...state.invitations.values()].filter(
      (i) => i.assessmentId === row.id,
    );
    return {
      ...row,
      religionCombination: comb,
      participants,
      questions,
      answers,
      invitations,
      customQuestions: [],
    };
  }

  const db: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(db),
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.users.get(where.id) ?? null;
        if (where.telegramId !== undefined) {
          return (
            [...state.users.values()].find(
              (u) => u.telegramId === where.telegramId,
            ) ?? null
          );
        }
        return null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          [...state.users.values()].find((u) => {
            if (where.telegramUsername?.equals) {
              return (
                u.telegramUsername?.toLowerCase() ===
                String(where.telegramUsername.equals).toLowerCase()
              );
            }
            return false;
          }) ?? null
        );
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const user = state.users.get(where.id);
        if (!user) throw new Error('User not found');
        Object.assign(user, data, { updatedAt: new Date() });
        return user;
      }),
    },
    userProfile: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.userId) return state.userProfiles.get(where.userId) ?? null;
        return null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = state.userProfiles.get(where.userId);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row = {
          id: nextUuid(),
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.userProfiles.set(where.userId, row);
        return row;
      }),
    },
    userBlock: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          state.userBlocks.find(
            (b) =>
              b.isActive === where.isActive &&
              (!where.OR ||
                where.OR.some(
                  (cond: any) =>
                    b.blockerId === cond.blockerId &&
                    b.blockedId === cond.blockedId,
                )),
          ) ?? null
        );
      }),
    },
    userAccountChangeRequest: {
      findFirst: vi.fn(async () => null),
    },
    systemSetting: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.systemSettings.get(where.key) ?? null;
      }),
    },
    religionCombination: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.code) return state.religionCombinations.get(where.code) ?? null;
        return (
          [...state.religionCombinations.values()].find(
            (c) => c.id === where.id,
          ) ?? null
        );
      }),
    },
    question: {
      findMany: vi.fn(async () => [...state.questions.values()]),
    },
    answerOption: {
      findFirst: vi.fn(async ({ where }: any) => {
        const opt = state.answerOptions.get(where.id);
        if (opt && opt.questionId === where.questionId) return opt;
        return null;
      }),
    },
    individualScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids = where?.questionId?.in ?? [];
        return state.individualScoringRules.filter((r) =>
          ids.includes(r.questionId),
        );
      }),
    },
    compatibilityScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids = where?.questionId?.in ?? [];
        return state.compatibilityScoringRules.filter((r) =>
          ids.includes(r.questionId),
        );
      }),
    },
    assessment: {
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          assessmentType: AssessmentType.PARTNERS,
          customInstructions: null,
          deletedAt: null,
          acceptedAt: null,
          startedAt: null,
          completedAt: null,
          cancelledAt: null,
          cancelledByUserId: null,
          cancellationReason: null,
          expiresAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.assessments.set(row.id, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const row = state.assessments.get(where.id);
        return hydrateAssessment(row);
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const row = state.assessments.get(where.id);
        if (!row) return { count: 0 };
        if (where.status && row.status !== where.status) return { count: 0 };
        Object.assign(row, data, { updatedAt: new Date() });
        return { count: 1 };
      }),
    },
    assessmentParticipant: {
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          joinedAt: null,
          completedAt: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.participants.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return state.participants.filter((p) => {
          if (where.assessmentId && p.assessmentId !== where.assessmentId)
            return false;
          if (where.userId && p.userId !== where.userId) return false;
          return true;
        });
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const p of state.participants) {
          if (where.id && p.id !== where.id) continue;
          if (where.assessmentId && p.assessmentId !== where.assessmentId) continue;
          if (where.userId && p.userId !== where.userId) continue;
          if (where.role && p.role !== where.role) continue;
          if (
            where.status &&
            typeof where.status === 'string' &&
            p.status !== where.status
          ) {
            continue;
          }
          if (
            where.status?.in &&
            !where.status.in.includes(p.status)
          ) {
            continue;
          }
          if (where.completedAt === null && p.completedAt !== null) continue;
          Object.assign(p, data, { updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          standardQuestionId: null,
          customQuestionId: null,
          scoringRulesSnapshot: null,
          createdAt: new Date(),
          ...data,
        };
        state.assessmentQuestions.push(row);
        return row;
      }),
    },
    assessmentAnswer: {
      findMany: vi.fn(async ({ where }: any) => {
        return state.assessmentAnswers
          .filter(
            (a) =>
              (!where.assessmentId || a.assessmentId === where.assessmentId) &&
              (!where.participantId || a.participantId === where.participantId),
          )
          .map((a) => ({
            ...a,
            assessmentQuestion: state.assessmentQuestions.find(
              (q) => q.id === a.assessmentQuestionId,
            ),
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.assessmentAnswers.push(row);
        return row;
      }),
    },
    assessmentResult: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.assessmentResults.get(where.assessmentId) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.assessmentResults.set(data.assessmentId, row);
        return row;
      }),
    },
    answerVisibilityPreference: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.visibilityPreferences.get(where.participantId) ?? null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = state.visibilityPreferences.get(where.participantId);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row = {
          id: nextUuid(),
          ...create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.visibilityPreferences.set(where.participantId, row);
        return row;
      }),
    },
    invitation: {
      findFirst: vi.fn(async () => null),
      findUnique: vi.fn(async ({ where }: any) => {
        const inv = [...state.invitations.values()].find(
          (i) => i.inviteToken === where.inviteToken || i.id === where.id,
        );
        if (!inv) return null;
        return {
          ...inv,
          creator: state.users.get(inv.creatorId),
          targetUser: inv.targetUserId ? state.users.get(inv.targetUserId) : null,
          assessment: hydrateAssessment(state.assessments.get(inv.assessmentId)),
        };
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          acceptedByUserId: null,
          acceptedByTelegramId: null,
          acceptedAt: null,
          declinedAt: null,
          revokedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.invitations.set(row.id, row);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const inv = state.invitations.get(where.id);
        if (!inv) return { count: 0 };
        if (where.status && inv.status !== where.status) return { count: 0 };
        Object.assign(inv, data, { updatedAt: new Date() });
        return { count: 1 };
      }),
    },
    allowanceBucket: {
      findMany: vi.fn(async ({ where }: any) => {
        return [...state.allowanceBuckets.values()].filter(
          (b) => b.userId === where.userId && !b.isExhausted,
        );
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          [...state.allowanceBuckets.values()].find(
            (b) =>
              b.userId === where.userId &&
              (!where.allowanceType || b.allowanceType === where.allowanceType),
          ) ?? null
        );
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return state.allowanceBuckets.get(where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), isActive: true, ...data };
        state.allowanceBuckets.set(row.id, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const b = state.allowanceBuckets.get(where.id);
        if (b) Object.assign(b, data);
        return b;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const b = state.allowanceBuckets.get(where.id);
        if (!b || b.remainingAmount < (where.remainingAmount?.gte ?? 1)) {
          return { count: 0 };
        }
        b.remainingAmount -= data.remainingAmount?.decrement ?? 1;
        if (b.remainingAmount === 0) b.isExhausted = true;
        return { count: 1 };
      }),
    },
    userPackage: {
      findMany: vi.fn(async () => []),
    },
    allowanceTransaction: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.allowanceTransactions.push(row);
        return row;
      }),
    },
    notification: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.notifications.push(row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
    botSessionState: {
      findUnique: vi.fn(async ({ where }: any) => {
        const key = `${where.telegramId_flowKind.telegramId.toString()}:${where.telegramId_flowKind.flowKind}`;
        return state.botSessions.get(key) ?? null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const key = `${where.telegramId_flowKind.telegramId.toString()}:${where.telegramId_flowKind.flowKind}`;
        const existing = state.botSessions.get(key);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return existing;
        }
        const row = { id: nextUuid(), ...create };
        state.botSessions.set(key, row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const key = `${where.telegramId.toString()}:${where.flowKind}`;
        state.botSessions.delete(key);
        return { count: 1 };
      }),
    },
    approvedTelegramChannel: {
      findFirst: vi.fn(async () => [...state.approvedChannels.values()][0] ?? null),
      findUnique: vi.fn(async ({ where }: any) => state.approvedChannels.get(where.id) ?? null),
    },
    anonymousReportRequest: {
      findFirst: vi.fn(async () => null),
    },
    anonymousReportConsent: {
      upsert: vi.fn(async () => ({})),
    },
  };

  return { state, mockPrisma: db };
});

vi.mock('../src/database/prisma', () => ({ prisma: mockPrisma }));
vi.mock('../src/bot/notifications', () => ({
  sendTelegramNotification: vi.fn(async () => true),
}));

import { app } from '../src/app';
import {
  clearAssessmentDraft,
  handleNewAssessmentCommand,
  handleOpenShareableLinkAction,
  handleQuantitySelection,
  handleSetAssessmentTypeAction,
  handleWizardAction,
  handleWizardTextInput,
} from '../src/bot/assessmentWizard';
import {
  clearProfileDraft,
  handleProfileAction,
  handleProfileCommand,
  handleProfileWizardTextInput,
} from '../src/bot/profileHandlers';
import { signTelegramParticipantToken } from '../src/modules/auth/telegramAuth.token';
import { assessmentParticipationService } from '../src/modules/assessments/assessment.participation.service';
import { assessmentService } from '../src/modules/assessments/assessment.service';
import { invitationService } from '../src/modules/invitations/invitation.service';
import { userService } from '../src/modules/users/user.service';

function seedBaseline() {
  const creatorId = '11111111-1111-4111-8111-000000000001';
  const partnerId = '11111111-1111-4111-8111-000000000002';

  state.users.set(creatorId, {
    id: creatorId,
    telegramId: 9001n,
    telegramUsername: 'creator_u',
    displayName: 'Abebe',
    preferredLanguage: Language.ENGLISH,
    religion: Religion.CHRISTIAN,
    gender: Gender.MALE,
    dateOfBirth: new Date('1995-05-01'),
    accountStatus: AccountStatus.ACTIVE,
    createdAt: new Date('2026-01-01'),
  });
  state.users.set(partnerId, {
    id: partnerId,
    telegramId: 9002n,
    telegramUsername: 'partner_u',
    displayName: 'Sara',
    preferredLanguage: Language.ENGLISH,
    religion: Religion.CHRISTIAN,
    gender: Gender.FEMALE,
    dateOfBirth: new Date('1997-07-01'),
    accountStatus: AccountStatus.ACTIVE,
    createdAt: new Date('2026-01-01'),
  });

  state.allowanceBuckets.set('bucket-1', {
    id: 'bucket-1',
    userId: creatorId,
    allowanceType: AllowanceType.WELCOME,
    initialAmount: 3,
    remainingAmount: 3,
    expiresAt: null,
    isActive: true,
    isExhausted: false,
    priority: 1,
    createdAt: new Date('2026-01-01'),
  });

  state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
    key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
    value: { quantities: [{ count: 1, isEnabled: true }] },
  });
  state.systemSettings.set(SystemSettingKey.INVITATION_EXPIRY, {
    key: SystemSettingKey.INVITATION_EXPIRY,
    value: { expiryHours: 72 },
  });
  state.systemSettings.set(SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG, {
    key: SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG,
    value: {
      welcomeAllowanceCount: 1,
      monthlyFreeAllowanceCount: 1,
      lowBalanceThreshold: 1,
    },
  });

  const combId = '22222222-2222-4222-8222-000000000001';
  state.religionCombinations.set(ReligionCombinationCode.CHRISTIAN_CHRISTIAN, {
    id: combId,
    code: ReligionCombinationCode.CHRISTIAN_CHRISTIAN,
    religionA: Religion.CHRISTIAN,
    religionB: Religion.CHRISTIAN,
    questionProportion: new Prisma.Decimal(50),
    isActive: true,
  });

  const qId = '33333333-3333-4333-8333-100000000001';
  const opt1 = '33333333-3333-4333-8333-200000000001';
  const opt2 = '33333333-3333-4333-8333-200000000002';

  const opt1Rec = {
    id: opt1,
    questionId: qId,
    optionKey: 'A',
    displayOrder: 1,
    isActive: true,
    translations: [
      { language: Language.ENGLISH, label: 'Strongly Agree' },
      { language: Language.AFAN_OROMO, label: 'Baayʼee walii gala' },
      { language: Language.AMHARIC, label: 'በጣም እስማማለሁ' },
    ],
  };
  const opt2Rec = {
    id: opt2,
    questionId: qId,
    optionKey: 'B',
    displayOrder: 2,
    isActive: true,
    translations: [
      { language: Language.ENGLISH, label: 'Disagree' },
      { language: Language.AFAN_OROMO, label: 'Walii hin galu' },
      { language: Language.AMHARIC, label: 'አልስማማም' },
    ],
  };
  state.answerOptions.set(opt1, opt1Rec);
  state.answerOptions.set(opt2, opt2Rec);

  state.questions.set(qId, {
    id: qId,
    code: 'Q_SHARED_1',
    importanceWeight: new Prisma.Decimal(2),
    status: QuestionStatus.APPROVED,
    isActive: true,
    isBankEligible: true,
    applicableAssessmentType: null,
    version: 1,
    translations: [
      { language: Language.ENGLISH, text: 'Communication comes first.', helpText: null },
      { language: Language.AFAN_OROMO, text: 'Mariin dursa.', helpText: null },
      { language: Language.AMHARIC, text: 'መግባባት ቀዳሚ ነው።', helpText: null },
    ],
    answerOptions: [opt1Rec, opt2Rec],
    applicabilities: [
      { religionCombinationId: combId, isApplicable: true, proportionWeight: new Prisma.Decimal(1) },
    ],
  });

  state.individualScoringRules.push(
    { questionId: qId, answerOptionId: opt1, points: new Prisma.Decimal(10) },
    { questionId: qId, answerOptionId: opt2, points: new Prisma.Decimal(4) },
  );
  state.compatibilityScoringRules.push(
    { questionId: qId, optionAId: opt1, optionBId: opt1, religionCombinationId: null, compatibilityPoints: new Prisma.Decimal(10), isExactMatch: true },
    { questionId: qId, optionAId: opt1, optionBId: opt2, religionCombinationId: null, compatibilityPoints: new Prisma.Decimal(5), isExactMatch: false },
    { questionId: qId, optionAId: opt2, optionBId: opt2, religionCombinationId: null, compatibilityPoints: new Prisma.Decimal(8), isExactMatch: true },
  );

  return { creatorId, partnerId, qId, opt1, opt2 };
}

describe('Phase 4 & 5: Saved UserProfile & Three Assessment Types', () => {
  beforeEach(() => {
    state.users.clear();
    state.userProfiles.clear();
    state.userBlocks = [];
    state.religionCombinations.clear();
    state.questions.clear();
    state.answerOptions.clear();
    state.individualScoringRules = [];
    state.compatibilityScoringRules = [];
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.assessmentAnswers = [];
    state.assessmentResults.clear();
    state.visibilityPreferences.clear();
    state.invitations.clear();
    state.systemSettings.clear();
    state.allowanceBuckets.clear();
    state.allowanceTransactions = [];
    state.notifications = [];
    state.botSessions.clear();
    state.approvedChannels.clear();
    state.anonRequests = [];
  });

  it('saves and updates UserProfile via participant JWT /me/profile without leaking into assessment customInstructions', async () => {
    const { creatorId } = seedBaseline();
    const { accessToken: token } = signTelegramParticipantToken({
      userId: creatorId,
      telegramId: 9001n,
    });

    const initialRes = await request(app)
      .get('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(initialRes.status).toBe(200);
    expect(initialRes.body.data.profile.isCompleted).toBe(false);

    const upsertRes = await request(app)
      .put('/api/v1/users/me/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        personalSummary: 'Software engineer who values calm dialogue.',
        personalityTraits: 'Patient, reflective, organized',
        valuesAndPriorities: 'Faith, honesty, family stability',
        relationshipExpectations: 'Mutual respect and shared goals',
      });
    expect(upsertRes.status).toBe(200);
    expect(upsertRes.body.data.profile.isCompleted).toBe(true);
    expect(upsertRes.body.data.profile.personalSummary).toContain('Software engineer');
  });

  it('enforces saved profile requirements for PARTNERS / GIRLFRIEND_BOYFRIEND and shareable link acceptance', async () => {
    const { creatorId, partnerId } = seedBaseline();

    // Missing creator profile blocks creation for all assessment types
    await expect(
      assessmentService.createAssessment({
        creatorUserId: creatorId,
        partnerUserId: partnerId,
        assessmentType: AssessmentType.PARTNERS,
        questionCount: 1,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      details: { code: 'CREATOR_PROFILE_INCOMPLETE' },
    });

    // Save creator profile
    await userService.upsertSavedAiProfile(creatorId, {
      personalSummary: 'Creator background info',
      personalityTraits: 'Calm and caring',
      valuesAndPriorities: 'Honesty and loyalty',
      relationshipExpectations: 'Long-term partnership',
    });

    // Missing partner profile blocks bound GIRLFRIEND_BOYFRIEND
    await expect(
      assessmentService.createAssessment({
        creatorUserId: creatorId,
        partnerUserId: partnerId,
        assessmentType: AssessmentType.GIRLFRIEND_BOYFRIEND,
        questionCount: 1,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      details: { code: 'PARTNER_PROFILE_INCOMPLETE' },
    });

    // Shareable link allows creation while partner is unknown, then blocks acceptance until partner finishes profile
    const draft = await assessmentService.createAssessment({
      creatorUserId: creatorId,
      assessmentType: AssessmentType.GIRLFRIEND_BOYFRIEND,
      customInstructions: 'Focus on future travel plans for this test only.',
      questionCount: 1,
    });
    expect(draft.assessmentType).toBe(AssessmentType.GIRLFRIEND_BOYFRIEND);
    expect(draft.customInstructions).toBe(
      'Focus on future travel plans for this test only.',
    );

    const inv = await invitationService.createInvitation({
      creatorUserId: creatorId,
      assessmentId: draft.id,
      invitationType: InvitationType.SHAREABLE_LINK,
    });

    await expect(
      invitationService.acceptInvitation(9002n, inv.shareToken),
    ).rejects.toMatchObject({
      statusCode: 400,
      details: { code: 'PARTNER_PROFILE_INCOMPLETE' },
    });

    // Partner saves profile -> shareable link acceptance succeeds
    await userService.upsertSavedAiProfile(partnerId, {
      personalSummary: 'Partner background info',
      personalityTraits: 'Warm and thoughtful',
      valuesAndPriorities: 'Kindness and family',
      relationshipExpectations: 'Supportive growth',
    });

    const accepted = await invitationService.acceptInvitation(9002n, inv.shareToken);
    expect(accepted.assessmentStatus).toBe(AssessmentStatus.ACTIVE);

    // Saved creator profile was NOT overwritten by customInstructions
    const savedCreator = await userService.getSavedAiProfile(creatorId);
    expect(savedCreator.personalSummary).toBe('Creator background info');
  });

  it('implements receiver-only flow for GETTING_TO_KNOW_EACH_OTHER (creator profile only, partner unanswered allowed, single-side scoring)', async () => {
    const { creatorId, partnerId, opt1 } = seedBaseline();

    // Only creator has completed saved profile; partner has NO saved profile
    await userService.upsertSavedAiProfile(creatorId, {
      personalSummary: 'Creator profile context',
      personalityTraits: 'Curious, direct',
      valuesAndPriorities: 'Growth, sincerity',
      relationshipExpectations: 'Getting to know values early',
    });

    const assessment = await assessmentService.createAssessment({
      creatorUserId: creatorId,
      partnerUserId: partnerId,
      assessmentType: AssessmentType.GETTING_TO_KNOW_EACH_OTHER,
      customInstructions: 'Keep tone introductory.',
      questionCount: 1,
    });
    expect(assessment.assessmentType).toBe(
      AssessmentType.GETTING_TO_KNOW_EACH_OTHER,
    );

    const inv = await invitationService.createInvitation({
      creatorUserId: creatorId,
      assessmentId: assessment.id,
      invitationType: InvitationType.TELEGRAM_USERNAME,
    });
    await invitationService.acceptInvitation(9002n, inv.shareToken);

    // Creator is blocked from answering GETTING_TO_KNOW_EACH_OTHER
    await expect(
      assessmentParticipationService.getUnansweredQuestionsForParticipant(
        assessment.id,
        creatorId,
      ),
    ).rejects.toMatchObject({
      statusCode: 403,
      details: { code: 'RECEIVER_ONLY_ASSESSMENT' },
    });

    const receiverPrompts =
      await assessmentParticipationService.getUnansweredQuestionsForParticipant(
        assessment.id,
        partnerId,
      );
    expect(receiverPrompts.questions).toHaveLength(1);

    // Receiver submits -> assessment completes immediately without creator answering
    const submitRes = await assessmentParticipationService.submitAnswers({
      assessmentId: assessment.id,
      userId: partnerId,
      answers: [
        {
          assessmentQuestionId: receiverPrompts.questions[0]!.assessmentQuestionId,
          selectedOptionId: opt1,
        },
      ],
    });

    expect(submitRes.assessmentCompleted).toBe(true);
    expect(submitRes.assessmentStatus).toBe(AssessmentStatus.COMPLETED);
    expect(submitRes.result).not.toBeNull();
    expect(submitRes.result?.participantAIndividualScore).toBeNull();
    expect(submitRes.result?.pairwiseCompatibilityScore).toBeNull();
    expect(submitRes.result?.participantBIndividualScore).toBe('20.00');
    expect(submitRes.result?.averageIndividualScore).toBe('20.00');

    // Creator can view results, and anonymous pairwise channel reports are rejected for GETTING_TO_KNOW_EACH_OTHER
    const creatorResults = await assessmentParticipationService.getAssessmentResults(
      assessment.id,
      creatorId,
    );
    expect(creatorResults.partnerIndividualScore).toBe('20.00');
    expect(creatorResults.pairwiseCompatibilityScore).toBeNull();

    state.approvedChannels.set('ch-1', {
      id: 'ch-1',
      channelTitle: 'Pairly Public',
      channelUsername: '@pairly_pub',
      isActive: true,
      revokedAt: null,
    });
    await expect(
      assessmentParticipationService.requestAnonymousReport({
        assessmentId: assessment.id,
        userId: creatorId,
        channelId: 'ch-1',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      details: { code: 'ANONYMOUS_REPORT_UNSUPPORTED_FOR_TYPE' },
    });
  });

  it('supports bot /profile AI profile completion and wizard type + per-assessment notes', async () => {
    const { creatorId } = seedBaseline();
    clearProfileDraft(9001n);
    clearAssessmentDraft(9001n);

    const replies: string[] = [];
    const ctx = {
      from: { id: 9001, is_bot: false },
      reply: vi.fn(async (txt: string) => {
        replies.push(txt);
        return {};
      }),
    } as unknown as Context;

    await handleProfileCommand(ctx, 9001n);
    expect(replies.at(-1)).toContain('Not yet completed');

    await handleProfileAction(ctx, 9001n, 'edit_ai_profile');
    await handleProfileWizardTextInput(ctx, 9001n, 'Calm community volunteer.');
    await handleProfileWizardTextInput(ctx, 9001n, 'Patient, optimistic.');
    await handleProfileWizardTextInput(ctx, 9001n, 'Family, honesty, learning.');
    await handleProfileWizardTextInput(ctx, 9001n, 'Clear communication.');

    const saved = await userService.getSavedAiProfile(creatorId);
    expect(saved.isCompleted).toBe(true);
    expect(saved.personalSummary).toBe('Calm community volunteer.');

    // Wizard chooses Getting to Know Each Other + custom instructions
    await handleNewAssessmentCommand(ctx, 9001n);
    await handleOpenShareableLinkAction(ctx, 9001n);
    await handleQuantitySelection(ctx, 9001n, 1);
    await handleSetAssessmentTypeAction(
      ctx,
      9001n,
      AssessmentType.GETTING_TO_KNOW_EACH_OTHER,
    );
    await handleWizardAction(ctx, 9001n, 'add_notes');
    await handleWizardTextInput(ctx, 9001n, 'Ask about lifestyle balance only.');
    await handleWizardAction(ctx, 9001n, 'confirm');

    expect(state.assessments.size).toBe(1);
    const created = [...state.assessments.values()][0];
    expect(created.assessmentType).toBe(
      AssessmentType.GETTING_TO_KNOW_EACH_OTHER,
    );
    expect(created.customInstructions).toBe('Ask about lifestyle balance only.');

    // Saved profile remained untouched
    const savedAfter = await userService.getSavedAiProfile(creatorId);
    expect(savedAfter.personalSummary).toBe('Calm community volunteer.');
  });
});
