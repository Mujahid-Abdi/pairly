import {
  AccountStatus,
  AdminRoleCode,
  AllowanceTransactionType,
  AllowanceType,
  AnonymousReportRequestStatus,
  AssessmentQuestionSource,
  AssessmentStatus,
  CustomQuestionModerationStatus,
  Gender,
  Language,
  ParticipantRole,
  ParticipantStatus,
  PaymentSubmissionStatus,
  Prisma,
  PurchaseStatus,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
  SystemSettingKey,
} from '@prisma/client';
import type { Context } from 'telegraf';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma, sendTelegramMock } = vi.hoisted(() => {
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `22222222-2222-4222-8222-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    questions: new Map<string, any>(),
    individualScoringRules: [] as any[],
    compatibilityScoringRules: [] as any[],
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    assessmentAnswers: [] as any[],
    assessmentResults: new Map<string, any>(),
    systemSettings: new Map<SystemSettingKey, any>(),
    allowanceBuckets: new Map<string, any>(),
    allowanceTransactions: [] as any[],
    packages: new Map<string, any>(),
    userPackages: new Map<string, any>(),
    purchases: new Map<string, any>(),
    paymentMethods: new Map<string, any>(),
    paymentSubmissions: new Map<string, any>(),
    duplicatePaymentFlags: new Map<string, any>(),
    approvedChannels: new Map<string, any>(),
    anonRequests: new Map<string, any>(),
    anonPublications: [] as any[],
    savedTemplates: new Map<string, any>(),
    customQuestions: new Map<string, any>(),
    customOptions: [] as any[],
    prohibitedTerms: new Map<string, any>(),
    notifications: [] as any[],
    auditLogs: [] as any[],
  };

  function reset() {
    state.users.clear();
    state.religionCombinations.clear();
    state.questions.clear();
    state.individualScoringRules = [];
    state.compatibilityScoringRules = [];
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.assessmentAnswers = [];
    state.assessmentResults.clear();
    state.systemSettings.clear();
    state.allowanceBuckets.clear();
    state.allowanceTransactions = [];
    state.packages.clear();
    state.userPackages.clear();
    state.purchases.clear();
    state.paymentMethods.clear();
    state.paymentSubmissions.clear();
    state.duplicatePaymentFlags.clear();
    state.approvedChannels.clear();
    state.anonRequests.clear();
    state.anonPublications = [];
    state.savedTemplates.clear();
    state.customQuestions.clear();
    state.customOptions = [];
    state.prohibitedTerms.clear();
    state.notifications = [];
    state.auditLogs = [];
  }

  const sendTelegramMock = vi.fn(async () => true);

  const mockPrisma: any = {
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockPrisma)),
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.users.get(where.id) ?? null;
        if (where.telegramId !== undefined) {
          for (const u of state.users.values()) {
            if (u.telegramId === where.telegramId) return u;
          }
        }
        return null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        const handle = where?.telegramUsername?.equals?.toLowerCase();
        if (!handle) return null;
        for (const u of state.users.values()) {
          if (u.telegramUsername?.toLowerCase() === handle) return u;
        }
        return null;
      }),
    },
    registrationProgress: { findUnique: vi.fn(async () => null) },
    userBlock: { findFirst: vi.fn(async () => null) },
    invitation: { findFirst: vi.fn(async () => null) },
    systemSetting: {
      findUnique: vi.fn(async ({ where }: any) => state.systemSettings.get(where.key) ?? null),
    },
    religionCombination: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.code) return state.religionCombinations.get(where.code) ?? null;
        for (const rc of state.religionCombinations.values()) {
          if (rc.id === where.id) return rc;
        }
        return null;
      }),
    },
    question: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const q = state.questions.get(where.id);
        if (!q) return null;
        return {
          ...q,
          ...(include?.answerOptions ? { answerOptions: q.answerOptions } : {}),
        };
      }),
      findMany: vi.fn(async () => [...state.questions.values()]),
      update: vi.fn(async ({ where, data }: any) => {
        const q = state.questions.get(where.id);
        const updated = { ...q, ...data };
        state.questions.set(q.id, updated);
        return updated;
      }),
    },
    individualScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.questionId?.in ?? [];
        return state.individualScoringRules.filter((r) => ids.includes(r.questionId));
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        state.individualScoringRules = state.individualScoringRules.filter(
          (r) => r.questionId !== where.questionId,
        );
        return { count: 1 };
      }),
      createMany: vi.fn(async ({ data }: any) => {
        for (const item of data) {
          state.individualScoringRules.push({ id: nextUuid(), ...item });
        }
        return { count: data.length };
      }),
    },
    compatibilityScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids: string[] = where?.questionId?.in ?? [];
        return state.compatibilityScoringRules.filter((r) => ids.includes(r.questionId));
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        state.compatibilityScoringRules = state.compatibilityScoringRules.filter((r) => {
          if (r.questionId !== where.questionId) return true;
          if (where.religionCombinationId !== undefined) {
            return (r.religionCombinationId ?? null) !== where.religionCombinationId;
          }
          return false;
        });
        return { count: 1 };
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.compatibilityScoringRules.push(created);
        return created;
      }),
    },
    assessment: {
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = { id: nextUuid(), ...data, deletedAt: null, createdAt: now, updatedAt: now };
        state.assessments.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        let rc = null;
        for (const c of state.religionCombinations.values()) {
          if (c.id === a.religionCombinationId) rc = c;
        }
        const out: any = { ...a, religionCombination: rc };
        if (include?.participants) {
          out.participants = state.participants.filter((p) => p.assessmentId === a.id);
        }
        if (include?.questions) {
          out.questions = state.assessmentQuestions
            .filter((q) => q.assessmentId === a.id)
            .sort((x, y) => x.displayOrder - y.displayOrder)
            .map((q) => ({
              ...q,
              customQuestion: q.customQuestionId
                ? state.customQuestions.get(q.customQuestionId) ?? null
                : null,
            }));
        }
        if (include?.answers) {
          out.answers = state.assessmentAnswers.filter((ans) => ans.assessmentId === a.id);
        }
        return out;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        // Assert no invalid enum cast is ever sent in religionCombination.code!
        if (where?.OR) {
          for (const clause of where.OR) {
            if (clause.religionCombination?.code !== undefined) {
              const allowed = Object.values(ReligionCombinationCode);
              if (!allowed.includes(clause.religionCombination.code)) {
                throw new Error(
                  `invalid input value for enum "ReligionCombinationCode": "${clause.religionCombination.code}"`,
                );
              }
            }
          }
        }
        return [];
      }),
    },
    assessmentParticipant: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.participants.push(created);
        return created;
      }),
    },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.assessmentQuestions.push(created);
        return created;
      }),
    },
    customQuestion: {
      create: vi.fn(async ({ data, include }: any) => {
        const cqId = nextUuid();
        const opts = (data.options?.create ?? []).map((o: any) => {
          const optId = nextUuid();
          const row = {
            id: optId,
            customQuestionId: cqId,
            displayOrder: o.displayOrder,
            optionText: o.optionText,
            translations: (o.translations?.create ?? []).map((t: any) => ({ ...t })),
          };
          state.customOptions.push(row);
          return row;
        });
        const cq = {
          id: cqId,
          ...data,
          options: opts,
          translations: data.translations?.create ?? [],
        };
        state.customQuestions.set(cqId, cq);
        return include ? cq : cq;
      }),
    },
    customIndividualScoringRule: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => ({ id: nextUuid(), ...data })),
    },
    customCompatibilityScoringRule: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => ({ id: nextUuid(), ...data })),
    },
    savedTemplate: {
      findUnique: vi.fn(async ({ where }: any) => state.savedTemplates.get(where.id) ?? null),
      create: vi.fn(async ({ data }: any) => ({ id: nextUuid(), ...data })),
    },
    prohibitedTerm: {
      findMany: vi.fn(async ({ where }: any = {}) =>
        [...state.prohibitedTerms.values()].filter((t) =>
          where?.isActive !== undefined ? t.isActive === where.isActive : true,
        ),
      ),
    },
    allowanceBucket: {
      findMany: vi.fn(async ({ where }: any) =>
        [...state.allowanceBuckets.values()].filter((b) => b.userId === where?.userId),
      ),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.allowanceBuckets.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const b = state.allowanceBuckets.get(where.id);
        const updated = { ...b, ...data };
        state.allowanceBuckets.set(where.id, updated);
        return updated;
      }),
    },
    allowanceTransaction: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const tx = state.allowanceTransactions.find(
          (t) => t.idempotencyKey === where.idempotencyKey,
        );
        if (!tx) return null;
        return {
          ...tx,
          ...(include?.bucket ? { bucket: state.allowanceBuckets.get(tx.bucketId) } : {}),
        };
      }),
      findMany: vi.fn(async ({ where }: any) =>
        state.allowanceTransactions.filter((t) => t.userId === where.userId),
      ),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.allowanceTransactions.push(created);
        return created;
      }),
    },
    userPackage: { findMany: vi.fn(async () => []) },
    purchase: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const p = state.purchases.get(where.id);
        if (!p) return null;
        return {
          ...p,
          ...(include?.package ? { package: { id: p.packageId, name: 'Starter' } } : {}),
        };
      }),
      findMany: vi.fn(async ({ where }: any) =>
        [...state.purchases.values()]
          .filter((p) => p.userId === where.userId)
          .map((p) => ({ ...p, package: { id: p.packageId, name: 'Starter' } })),
      ),
      update: vi.fn(async ({ where, data }: any) => {
        const p = state.purchases.get(where.id);
        const updated = { ...p, ...data };
        state.purchases.set(where.id, updated);
        return updated;
      }),
    },
    paymentMethod: {
      findUnique: vi.fn(async ({ where }: any) => state.paymentMethods.get(where.id) ?? null),
    },
    paymentSubmission: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const s of state.paymentSubmissions.values()) {
          if (where.purchaseId && s.purchaseId !== where.purchaseId) continue;
          if (where.status && s.status !== where.status) continue;
          return s;
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return [...state.paymentSubmissions.values()]
          .filter((s) => {
            if (where?.submittedByUserId && s.submittedByUserId !== where.submittedByUserId) {
              return false;
            }
            if (
              where?.transactionId?.equals &&
              s.transactionId.toLowerCase() !== where.transactionId.equals.toLowerCase()
            ) {
              return false;
            }
            return true;
          })
          .map((s) => ({
            ...s,
            paymentMethod: state.paymentMethods.get(s.paymentMethodId),
            purchase: state.purchases.get(s.purchaseId),
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = {
          id: nextUuid(),
          ...data,
          paymentMethod: state.paymentMethods.get(data.paymentMethodId),
        };
        state.paymentSubmissions.set(created.id, created);
        return created;
      }),
    },
    duplicatePaymentFlag: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.duplicatePaymentFlags.set(created.id, created);
        return created;
      }),
    },
    notification: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.notifications.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
    anonymousReportRequest: {
      findUnique: vi.fn(async ({ where }: any) => {
        const r = state.anonRequests.get(where.id);
        if (!r) return null;
        return {
          ...r,
          channel: state.approvedChannels.get(r.channelId),
          assessment: { result: state.assessmentResults.get(r.assessmentId) },
        };
      }),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    anonymousReportPublication: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.anonPublications.push(created);
        return created;
      }),
    },
    adminAuditLog: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.auditLogs.push(created);
        return created;
      }),
    },
  };

  return { state: Object.assign(state, { reset, nextUuid }), mockPrisma, sendTelegramMock };
});

vi.mock('../src/database/prisma', () => ({ prisma: mockPrisma }));
vi.mock('../src/bot/notifications', () => ({
  sendTelegramNotification: sendTelegramMock,
}));

import {
  clearAssessmentDraft,
  getAssessmentDraft,
  handleQuantitySelection,
  handleUseTemplateAction,
  handleWizardAction,
  handleWizardTextInput,
} from '../src/bot/assessmentWizard';
import { getBotMessages } from '../src/bot/i18n';
import { allowanceService } from '../src/modules/allowances/allowance.service';
import { anonymousReportService } from '../src/modules/anonymousReports/anonymousReport.service';
import { calculateAssessmentScores } from '../src/modules/assessments/assessment.scoring.service';
import { assessmentService } from '../src/modules/assessments/assessment.service';
import { questionSelectionService } from '../src/modules/assessments/questionSelection.service';
import { ADMIN_PERMISSIONS } from '../src/modules/auth/auth.permissions';
import type { AuthenticatedAdmin } from '../src/modules/auth/auth.types';
import { paymentService } from '../src/modules/payments/payment.service';
import { scoringService } from '../src/modules/scoring/scoring.service';

const SUPER_ADMIN: AuthenticatedAdmin = {
  id: 'admin-super-2',
  supabaseAuthId: 'supa-super-2',
  email: 'super@pairly.test',
  displayName: 'Super Admin',
  role: AdminRoleCode.SUPER_ADMIN,
  permissions: Object.values(ADMIN_PERMISSIONS),
  isActive: true,
};

const SCORING_ADMIN: AuthenticatedAdmin = {
  id: 'admin-score-2',
  supabaseAuthId: 'supa-score-2',
  email: 'score@pairly.test',
  displayName: 'Scoring Admin',
  role: AdminRoleCode.SCORING_ADMIN,
  permissions: [ADMIN_PERMISSIONS.SCORING_MANAGE, ADMIN_PERMISSIONS.SCORING_VIEW],
  isActive: true,
};

describe('Phase 2 audit bugs and data-integrity fixes', () => {
  beforeEach(() => {
    state.reset();
    sendTelegramMock.mockClear();
  });

  it('preserves religion-combination-scoped compatibility rules when saving global scoring rules', async () => {
    const qId = 'q-compat-1';
    const o1 = 'opt-1';
    const o2 = 'opt-2';
    const comboId = 'rc-mc-1';

    state.questions.set(qId, {
      id: qId,
      code: 'VALUES_1',
      importanceWeight: new Prisma.Decimal('1.00'),
      answerOptions: [{ id: o1 }, { id: o2 }],
    });

    // Existing global + religion-specific compatibility rules
    state.compatibilityScoringRules.push(
      {
        id: state.nextUuid(),
        questionId: qId,
        optionAId: o1,
        optionBId: o1,
        religionCombinationId: null,
        compatibilityPoints: new Prisma.Decimal('10.00'),
        isExactMatch: true,
      },
      {
        id: state.nextUuid(),
        questionId: qId,
        optionAId: o1,
        optionBId: o2,
        religionCombinationId: comboId,
        compatibilityPoints: new Prisma.Decimal('7.50'),
        isExactMatch: false,
      },
    );

    await scoringService.updateStandardQuestionScoring(SCORING_ADMIN, qId, {
      importanceWeight: 2,
      individualRules: [
        { answerOptionId: o1, points: 10 },
        { answerOptionId: o2, points: 4 },
      ],
      compatibilityRules: [
        {
          optionAId: o1,
          optionBId: o1,
          religionCombinationId: null,
          compatibilityPoints: 12,
          isExactMatch: true,
        },
      ],
    });

    const globalRules = state.compatibilityScoringRules.filter(
      (r) => r.questionId === qId && r.religionCombinationId === null,
    );
    const scopedRules = state.compatibilityScoringRules.filter(
      (r) => r.questionId === qId && r.religionCombinationId === comboId,
    );
    expect(globalRules).toHaveLength(1);
    expect(Number(globalRules[0].compatibilityPoints)).toBe(12);
    expect(scopedRules).toHaveLength(1);
    expect(Number(scopedRules[0].compatibilityPoints)).toBe(7.5);
  });

  it('never casts non-enum search strings to ReligionCombinationCode in listAssessmentsAdmin', async () => {
    await expect(
      assessmentService.listAssessmentsAdmin({ search: 'Abebe Tesfaye' }),
    ).resolves.toEqual([]);
  });

  it('snapshots standard question scoring rules at creation and keeps existing assessment scores immutable', async () => {
    const creator = {
      id: 'user-cr-2',
      telegramId: 940001n,
      displayName: 'Dawit',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    };
    const partner = {
      id: 'user-pa-2',
      telegramId: 940002n,
      displayName: 'Hanna',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    };
    state.users.set(creator.id, creator);
    state.users.set(partner.id, partner);

    const rc = {
      id: 'rc-cc-1',
      code: ReligionCombinationCode.CHRISTIAN_CHRISTIAN,
      questionProportion: new Prisma.Decimal('50.00'),
      isActive: true,
    };
    state.religionCombinations.set(rc.code, rc);

    state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
      key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
      value: { quantities: [{ count: 1, isEnabled: true }] },
    });

    const stdQId = state.nextUuid();
    const optAId = state.nextUuid();
    const optBId = state.nextUuid();

    state.questions.set(stdQId, {
      id: stdQId,
      code: 'STD_SNAP_1',
      status: QuestionStatus.APPROVED,
      isActive: true,
      importanceWeight: new Prisma.Decimal('1.00'),
      translations: [{ language: Language.ENGLISH, text: 'Communication?' }],
      answerOptions: [
        {
          id: optAId,
          optionKey: 'A',
          displayOrder: 1,
          isActive: true,
          translations: [{ language: Language.ENGLISH, label: 'Open' }],
        },
        {
          id: optBId,
          optionKey: 'B',
          displayOrder: 2,
          isActive: true,
          translations: [{ language: Language.ENGLISH, label: 'Private' }],
        },
      ],
      applicabilities: [
        { religionCombinationId: rc.id, isApplicable: true, proportionWeight: new Prisma.Decimal('1') },
      ],
    });

    state.individualScoringRules.push(
      { id: state.nextUuid(), questionId: stdQId, answerOptionId: optAId, points: new Prisma.Decimal('10.00') },
      { id: state.nextUuid(), questionId: stdQId, answerOptionId: optBId, points: new Prisma.Decimal('4.00') },
    );
    state.compatibilityScoringRules.push(
      { id: state.nextUuid(), questionId: stdQId, optionAId: optAId, optionBId: optAId, religionCombinationId: null, compatibilityPoints: new Prisma.Decimal('10.00'), isExactMatch: true },
      { id: state.nextUuid(), questionId: stdQId, optionAId: optAId, optionBId: optBId, religionCombinationId: null, compatibilityPoints: new Prisma.Decimal('3.00'), isExactMatch: false },
      { id: state.nextUuid(), questionId: stdQId, optionAId: optBId, optionBId: optBId, religionCombinationId: null, compatibilityPoints: new Prisma.Decimal('10.00'), isExactMatch: true },
    );

    const created = await assessmentService.createAssessment({
      creatorUserId: creator.id,
      partnerUserId: partner.id,
      questionCount: 1,
    });

    const aq = state.assessmentQuestions.find((q) => q.assessmentId === created.id)!;
    expect(aq.scoringRulesSnapshot).toBeTruthy();

    // Mutate live DB scoring rules AFTER assessment creation
    state.individualScoringRules = [
      { id: state.nextUuid(), questionId: stdQId, answerOptionId: optAId, points: new Prisma.Decimal('99.00') },
      { id: state.nextUuid(), questionId: stdQId, answerOptionId: optBId, points: new Prisma.Decimal('99.00') },
    ];
    state.compatibilityScoringRules = [
      { id: state.nextUuid(), questionId: stdQId, optionAId: optAId, optionBId: optBId, religionCombinationId: null, compatibilityPoints: new Prisma.Decimal('99.00'), isExactMatch: false },
    ];

    const creatorParticipant = state.participants.find(
      (p) => p.assessmentId === created.id && p.role === ParticipantRole.CREATOR,
    )!;
    const partnerParticipant = state.participants.find(
      (p) => p.assessmentId === created.id && p.role === ParticipantRole.INVITED,
    )!;

    state.assessmentAnswers.push(
      { assessmentId: created.id, participantId: creatorParticipant.id, assessmentQuestionId: aq.id, selectedStandardOptionId: optAId },
      { assessmentId: created.id, participantId: partnerParticipant.id, assessmentQuestionId: aq.id, selectedStandardOptionId: optBId },
    );

    const scores = await calculateAssessmentScores(mockPrisma, created.id);
    // Uses snapshotted scores (10.00, 4.00, compat 3.00) rather than live DB (99.00)
    expect(scores.participantAIndividualScore.toFixed(2)).toBe('10.00');
    expect(scores.participantBIndividualScore.toFixed(2)).toBe('4.00');
    expect(scores.pairwiseCompatibilityScore.toFixed(2)).toBe('3.00');
  });

  it('prevents expired bucket refunds from creating non-expiring credits and returns purchaseReference in user history', async () => {
    const userId = 'user-allow-2';
    state.users.set(userId, {
      id: userId,
      telegramId: 950001n,
      preferredLanguage: Language.ENGLISH,
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date('2026-01-01T00:00:00Z'),
    });

    const expiredMonthlyBucket = {
      id: 'bucket-exp-1',
      userId,
      allowanceType: AllowanceType.MONTHLY_FREE,
      initialAmount: 1,
      remainingAmount: 0,
      isActive: false,
      expiresAt: new Date('2026-02-01T00:00:00Z'),
      createdAt: new Date('2026-01-01T00:00:00Z'),
    };
    state.allowanceBuckets.set(expiredMonthlyBucket.id, expiredMonthlyBucket);

    const asmtId = 'asmt-exp-refund-1';
    state.assessments.set(asmtId, {
      id: asmtId,
      creatorId: userId,
      status: AssessmentStatus.EXPIRED,
    });
    state.allowanceTransactions.push({
      id: state.nextUuid(),
      userId,
      bucketId: expiredMonthlyBucket.id,
      transactionType: AllowanceTransactionType.DEDUCTION,
      delta: -1,
      assessmentId: asmtId,
      invitationId: 'inv-1',
      idempotencyKey: `deduct:${asmtId}`,
      createdAt: new Date('2026-01-15T00:00:00Z'),
    });

    const refundRes = await allowanceService.refundAllowanceForAssessmentInTx(mockPrisma, {
      assessmentId: asmtId,
      reason: 'Invitation expired',
      now: new Date('2026-02-10T00:00:00Z'),
    });

    expect(refundRes.refunded).toBe(false);
    expect(state.allowanceBuckets.size).toBe(1);

    // PurchaseReference returned cleanly in getUserHistory
    const pmId = state.nextUuid();
    const purchaseId = state.nextUuid();
    state.paymentMethods.set(pmId, { id: pmId, name: 'Telebirr', isActive: true });
    state.purchases.set(purchaseId, {
      id: purchaseId,
      userId,
      packageId: state.nextUuid(),
      purchaseReference: 'PAIR-20261205-TEST1',
      amountEtb: new Prisma.Decimal('250.00'),
      currency: 'ETB',
      status: PurchaseStatus.PENDING,
      approvedAt: null,
      createdAt: new Date(),
    });
    state.paymentSubmissions.set('sub-hist-1', {
      id: 'sub-hist-1',
      purchaseId,
      submittedByUserId: userId,
      paymentMethodId: pmId,
      transactionId: 'TX-HIST-1',
      amountPaidEtb: new Prisma.Decimal('250.00'),
      status: PaymentSubmissionStatus.PENDING,
      rejectionReason: null,
      isDuplicateFlagged: false,
      duplicateFlagReason: null,
      submittedAt: new Date(),
      reviewedAt: null,
    });

    const history = await allowanceService.getUserHistory(userId);
    expect(history.paymentSubmissions[0]?.purchaseReference).toBe('PAIR-20261205-TEST1');
  });

  it('applies 100% specific religion proportion before universal fallback', async () => {
    const comboId = 'rc-100';
    // 2 specific questions + 2 universal questions (applicable to all 3 combinations)
    for (let i = 1; i <= 2; i++) {
      const sqId = `spec-${i}`;
      state.questions.set(sqId, {
        id: sqId,
        code: `SPEC_${i}`,
        status: QuestionStatus.APPROVED,
        isActive: true,
        importanceWeight: new Prisma.Decimal('1'),
        translations: [{ language: Language.ENGLISH, text: `Specific ${i}` }],
        answerOptions: [
          { id: `so-${i}-1`, optionKey: 'A', displayOrder: 1, isActive: true, translations: [{ language: Language.ENGLISH, label: 'Yes' }] },
          { id: `so-${i}-2`, optionKey: 'B', displayOrder: 2, isActive: true, translations: [{ language: Language.ENGLISH, label: 'No' }] },
        ],
        applicabilities: [{ religionCombinationId: comboId, isApplicable: true, proportionWeight: new Prisma.Decimal('1') }],
      });
    }
    for (let i = 1; i <= 2; i++) {
      const uqId = `univ-${i}`;
      state.questions.set(uqId, {
        id: uqId,
        code: `UNIV_${i}`,
        status: QuestionStatus.APPROVED,
        isActive: true,
        importanceWeight: new Prisma.Decimal('1'),
        translations: [{ language: Language.ENGLISH, text: `Universal ${i}` }],
        answerOptions: [
          { id: `uo-${i}-1`, optionKey: 'A', displayOrder: 1, isActive: true, translations: [{ language: Language.ENGLISH, label: 'Yes' }] },
          { id: `uo-${i}-2`, optionKey: 'B', displayOrder: 2, isActive: true, translations: [{ language: Language.ENGLISH, label: 'No' }] },
        ],
        applicabilities: [
          { religionCombinationId: comboId, isApplicable: true, proportionWeight: new Prisma.Decimal('1') },
          { religionCombinationId: 'other-1', isApplicable: true, proportionWeight: new Prisma.Decimal('1') },
          { religionCombinationId: 'other-2', isApplicable: true, proportionWeight: new Prisma.Decimal('1') },
        ],
      });
    }

    const picked = await questionSelectionService.selectRandomStandardQuestions({
      db: mockPrisma,
      religionCombinationId: comboId,
      religionCombinationCode: ReligionCombinationCode.MUSLIM_CHRISTIAN,
      combinationQuestionProportion: 100,
      questionCount: 2,
      requiredLanguages: [Language.ENGLISH],
      randomFraction: () => 0.1,
    });

    expect(picked.map((q) => q.questionId).sort()).toEqual(['spec-1', 'spec-2']);
  });

  it('enforces allowedFormats in anonymous report publishing and allows same-user resubmission of rejected payments', async () => {
    // 1. PAIRWISE_ONLY format omits average score even if includeAverageScore is true
    state.systemSettings.set(SystemSettingKey.ANONYMOUS_REPORT_CONFIG, {
      key: SystemSettingKey.ANONYMOUS_REPORT_CONFIG,
      value: {
        publishingEnabled: true,
        allowedFormats: ['PAIRWISE_ONLY'],
        includePairwiseScore: true,
        includeAverageScore: true,
      },
    });
    const chanId = state.nextUuid();
    const asmtId = state.nextUuid();
    const reqId = state.nextUuid();
    state.approvedChannels.set(chanId, {
      id: chanId,
      telegramChannelId: -100123456n,
      channelTitle: 'Board',
      isActive: true,
      revokedAt: null,
    });
    state.assessmentResults.set(asmtId, {
      pairwiseCompatibilityScore: new Prisma.Decimal('91.00'),
      averageIndividualScore: new Prisma.Decimal('85.00'),
    });
    state.anonRequests.set(reqId, {
      id: reqId,
      assessmentId: asmtId,
      channelId: chanId,
      status: AnonymousReportRequestStatus.PENDING,
    });

    await anonymousReportService.publishReportRequest(SUPER_ADMIN, reqId);
    const postedText = String(sendTelegramMock.mock.calls[0]?.[1] ?? '');
    expect(postedText).toContain('Pairwise Compatibility Score: 91.00');
    expect(postedText).not.toContain('Average Individual Score');

    // 2. Rejected payment resubmission by the same user with the same transactionId succeeds;
    //    different user reusing the same rejected transactionId is blocked & flagged.
    const userA = 'user-pay-a';
    const userB = 'user-pay-b';
    state.users.set(userA, {
      id: userA,
      telegramId: 960001n,
      preferredLanguage: Language.ENGLISH,
      accountStatus: AccountStatus.ACTIVE,
    });
    state.users.set(userB, {
      id: userB,
      telegramId: 960002n,
      preferredLanguage: Language.ENGLISH,
      accountStatus: AccountStatus.ACTIVE,
    });

    const pmId = state.nextUuid();
    const pkgId = state.nextUuid();
    const purchaseA = state.nextUuid();
    const purchaseB = state.nextUuid();
    state.paymentMethods.set(pmId, { id: pmId, name: 'Telebirr', isActive: true });
    state.purchases.set(purchaseA, {
      id: purchaseA,
      userId: userA,
      packageId: pkgId,
      purchaseReference: 'PAIR-RESUB-A',
      amountEtb: new Prisma.Decimal('250.00'),
      status: PurchaseStatus.PENDING,
    });
    state.purchases.set(purchaseB, {
      id: purchaseB,
      userId: userB,
      packageId: pkgId,
      purchaseReference: 'PAIR-RESUB-B',
      amountEtb: new Prisma.Decimal('250.00'),
      status: PurchaseStatus.PENDING,
    });
    state.paymentSubmissions.set('sub-rej-1', {
      id: 'sub-rej-1',
      purchaseId: purchaseA,
      submittedByUserId: userA,
      paymentMethodId: pmId,
      transactionId: 'TX-SAME-123',
      amountPaidEtb: new Prisma.Decimal('200.00'),
      status: PaymentSubmissionStatus.REJECTED,
    });

    const resub = await paymentService.submitPaymentProof(userA, {
      purchaseId: purchaseA,
      paymentMethodId: pmId,
      transactionId: 'TX-SAME-123',
      amountPaidEtb: 250,
      receiptTelegramFileId: 'tg-proof-2',
    });
    expect(resub.status).toBe(PaymentSubmissionStatus.PENDING);

    await expect(
      paymentService.submitPaymentProof(userB, {
        purchaseId: purchaseB,
        paymentMethodId: pmId,
        transactionId: 'TX-SAME-123',
        amountPaidEtb: 250,
        receiptTelegramFileId: 'tg-proof-3',
      }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('prompts for missing template translations across languages and warns on PENDING custom moderation in bot wizard', async () => {
    const creatorId = 'user-wiz-1';
    const partnerId = 'user-wiz-2';
    state.users.set(creatorId, {
      id: creatorId,
      telegramId: 970001n,
      telegramUsername: 'creator_en',
      displayName: 'Abel',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    });
    state.users.set(partnerId, {
      id: partnerId,
      telegramId: 970002n,
      telegramUsername: 'partner_am',
      displayName: 'Sara',
      preferredLanguage: Language.AMHARIC,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    });

    const rc = {
      id: 'rc-cc-wiz',
      code: ReligionCombinationCode.CHRISTIAN_CHRISTIAN,
      questionProportion: new Prisma.Decimal('50.00'),
      isActive: true,
    };
    state.religionCombinations.set(rc.code, rc);

    state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
      key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
      value: { quantities: [{ count: 1, isEnabled: true }] },
    });
    state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT, {
      key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT,
      value: { defaultWeight: 1 },
    });
    state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES, {
      key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES,
      value: {
        individualPointsByOrder: { '1': 10, '2': 5 },
        exactMatchCompatibilityPoints: 10,
        partialCompatibilityPoints: 4,
      },
    });

    const stdQId = state.nextUuid();
    state.questions.set(stdQId, {
      id: stdQId,
      code: 'STD_WIZ_1',
      status: QuestionStatus.APPROVED,
      isActive: true,
      importanceWeight: new Prisma.Decimal('1'),
      translations: [
        { language: Language.ENGLISH, text: 'Standard Q?' },
        { language: Language.AMHARIC, text: 'መደበኛ ጥያቄ?' },
      ],
      answerOptions: [
        {
          id: 'opt-wiz-1',
          optionKey: 'A',
          displayOrder: 1,
          isActive: true,
          translations: [
            { language: Language.ENGLISH, label: 'Yes' },
            { language: Language.AMHARIC, label: 'አዎ' },
          ],
        },
        {
          id: 'opt-wiz-2',
          optionKey: 'B',
          displayOrder: 2,
          isActive: true,
          translations: [
            { language: Language.ENGLISH, label: 'No' },
            { language: Language.AMHARIC, label: 'አይ' },
          ],
        },
      ],
      applicabilities: [
        { religionCombinationId: rc.id, isApplicable: true, proportionWeight: new Prisma.Decimal('1') },
      ],
    });

    const termId = state.nextUuid();
    state.prohibitedTerms.set(termId, {
      id: termId,
      term: 'flaggedword',
      language: null,
      isRegex: false,
      isActive: true,
    });

    const tplId = state.nextUuid();
    state.savedTemplates.set(tplId, {
      id: tplId,
      ownerId: creatorId,
      name: 'English Only Template',
      customQuestions: [
        {
          id: state.nextUuid(),
          slotNumber: 1,
          sourceLanguage: Language.ENGLISH,
          questionText: 'Contains flaggedword?',
          translationsSnapshot: { ENGLISH: { text: 'Contains flaggedword?' } },
          optionsSnapshot: [
            { displayOrder: 1, optionText: 'Yes' },
            { displayOrder: 2, optionText: 'No' },
          ],
          createdAt: new Date(),
        },
      ],
      createdAt: new Date(),
    });

    clearAssessmentDraft(970001n);
    const replies: Array<{ text: string; extra?: any }> = [];
    const ctx = {
      from: { id: 970001, is_bot: false },
      reply: vi.fn(async (t: string, extra?: any) => {
        replies.push({ text: t, extra });
        return {};
      }),
    } as unknown as Context;

    await handleUseTemplateAction(ctx, 970001n, tplId);
    await handleWizardTextInput(ctx, 970001n, '@partner_am');
    await handleQuantitySelection(ctx, 970001n, 1);

    // Should pause on TEMPLATE_QUESTION_TRANSLATION instead of failing at Confirm!
    expect(getAssessmentDraft(970001n)?.step).toBe('TEMPLATE_QUESTION_TRANSLATION');
    expect(
      replies.some((r) =>
        r.text.includes(
          getBotMessages(Language.ENGLISH).templateMissingTranslationNotice(
            getBotMessages(Language.AMHARIC).languageName,
          ),
        ),
      ),
    ).toBe(true);

    // Supply missing Amharic question + options translations
    await handleWizardTextInput(ctx, 970001n, 'የተከለከለ ቃል አለው?');
    await handleWizardTextInput(ctx, 970001n, 'አዎ, አይ');
    expect(getAssessmentDraft(970001n)?.step).toBe('CUSTOM_OR_CONFIRM');

    replies.length = 0;
    await handleWizardAction(ctx, 970001n, 'confirm');

    // Final message must warn PENDING moderation and omit send-invitation keyboard!
    expect(replies[0]?.text).toContain('PENDING moderator approval');
    expect(replies[0]?.extra).toBeUndefined();
  });
});
