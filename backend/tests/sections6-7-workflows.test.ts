import {
  AccountStatus,
  AdminRoleCode,
  AllowanceType,
  AssessmentGenerationMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  CustomQuestionModerationStatus,
  Gender,
  InvitationStatus,
  InvitationType,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  QuestionGenerationSource,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
  SystemSettingKey,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma } = vi.hoisted(() => {
  process.env.TELEGRAM_AUTH_JWT_SECRET =
    'test-sections-6-7-telegram-jwt-secret-key-0123456789';

  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `77777777-7777-4777-8777-${hex}`;
  };

  const state = {
    admins: new Map<string, any>(),
    users: new Map<string, any>(),
    userProfiles: new Map<string, any>(),
    categories: new Map<string, any>(),
    categorySelections: [] as Array<{ assessmentId: string; categoryId: string }>,
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    questions: new Map<string, any>(),
    individualScoringRules: [] as any[],
    compatibilityScoringRules: [] as any[],
    prohibitedTerms: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
    aiBatches: new Map<string, any>(),
    aiQuestions: new Map<string, any>(),
    personalizedQuestions: new Map<string, any>(),
    personalizedOptions: new Map<string, any>(),
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    assessmentAnswers: [] as any[],
    assessmentResults: new Map<string, any>(),
    visibilityPreferences: new Map<string, any>(),
    invitations: new Map<string, any>(),
    moderationRecords: [] as any[],
    auditLogs: [] as any[],
  };

  function reset() {
    state.admins.clear();
    state.users.clear();
    state.userProfiles.clear();
    state.categories.clear();
    state.categorySelections = [];
    state.religionCombinations.clear();
    state.questions.clear();
    state.individualScoringRules = [];
    state.compatibilityScoringRules = [];
    state.prohibitedTerms = [];
    state.systemSettings.clear();
    state.aiBatches.clear();
    state.aiQuestions.clear();
    state.personalizedQuestions.clear();
    state.personalizedOptions.clear();
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.assessmentAnswers = [];
    state.assessmentResults.clear();
    state.visibilityPreferences.clear();
    state.invitations.clear();
    state.moderationRecords = [];
    state.auditLogs = [];
    seq = 1;
  }

  function hydrateQuestion(q: any) {
    if (!q) return null;
    const cat = q.categoryId ? state.categories.get(q.categoryId) ?? null : null;
    const applicabilities = (q.applicabilities ?? []).map((app: any) => {
      const comb =
        [...state.religionCombinations.values()].find(
          (c) => c.id === app.religionCombinationId,
        ) ?? null;
      return { ...app, religionCombination: comb };
    });
    return {
      ...q,
      category: cat,
      applicabilities,
    };
  }

  function hydrateAssessment(a: any) {
    if (!a) return null;
    const comb =
      [...state.religionCombinations.values()].find(
        (c) => c.id === a.religionCombinationId,
      ) ?? null;
    const participants = state.participants
      .filter((p) => p.assessmentId === a.id)
      .map((p) => ({
        ...p,
        user: state.users.get(p.userId) ?? null,
        visibilityPreference: state.visibilityPreferences.get(p.id) ?? null,
      }));
    const questions = state.assessmentQuestions
      .filter((aq) => aq.assessmentId === a.id)
      .sort((x, y) => x.displayOrder - y.displayOrder)
      .map((aq) => ({ ...aq, customQuestion: null }));
    const answers = state.assessmentAnswers.filter((ans) => ans.assessmentId === a.id);
    const selectedCategories = state.categorySelections
      .filter((cs) => cs.assessmentId === a.id)
      .map((cs) => ({
        assessmentId: cs.assessmentId,
        categoryId: cs.categoryId,
        category: state.categories.get(cs.categoryId) ?? null,
      }));
    const result = state.assessmentResults.get(a.id) ?? null;
    return {
      ...a,
      religionCombination: comb,
      participants,
      questions,
      answers,
      selectedCategories,
      result,
      invitations: [...state.invitations.values()].filter(
        (i) => i.assessmentId === a.id,
      ),
    };
  }

  const db: any = {
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(db),
    adminUser: {
      findUnique: vi.fn(async ({ where }: any) => {
        return (
          [...state.admins.values()].find(
            (a) => a.supabaseAuthId === where.supabaseAuthId || a.id === where.id,
          ) ?? null
        );
      }),
    },
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        return (
          [...state.users.values()].find(
            (u) =>
              (where.id && u.id === where.id) ||
              (where.telegramId !== undefined && u.telegramId === where.telegramId),
          ) ?? null
        );
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.telegramUsername?.equals) {
          const target = String(where.telegramUsername.equals).toLowerCase();
          return (
            [...state.users.values()].find(
              (u) => u.telegramUsername?.toLowerCase() === target,
            ) ?? null
          );
        }
        return null;
      }),
    },
    userProfile: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.userProfiles.get(where.userId) ?? null;
      }),
    },
    userBlock: {
      findFirst: vi.fn(async () => null),
    },
    userAccountChangeRequest: {
      findFirst: vi.fn(async () => null),
    },
    questionCategory: {
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.categories.values()].filter((c) => {
          if (where?.isActive !== undefined && c.isActive !== where.isActive) {
            return false;
          }
          if (where?.id?.in && !where.id.in.includes(c.id)) {
            return false;
          }
          return true;
        });
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.categories.get(where.id) ?? null;
        if (where.code) {
          return (
            [...state.categories.values()].find((c) => c.code === where.code) ??
            null
          );
        }
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.categories.set(row.id, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.categories.get(where.id);
        if (!row) throw new Error('Category not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
    assessmentCategorySelection: {
      findMany: vi.fn(async ({ where }: any) => {
        return state.categorySelections.filter(
          (cs) => !where?.assessmentId || cs.assessmentId === where.assessmentId,
        );
      }),
    },
    religionCombination: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.code) return state.religionCombinations.get(where.code) ?? null;
        if (where.id) {
          return (
            [...state.religionCombinations.values()].find((c) => c.id === where.id) ??
            null
          );
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        const all = [...state.religionCombinations.values()];
        if (where?.code?.in) {
          return all.filter((c) => where.code.in.includes(c.code));
        }
        return all;
      }),
    },
    question: {
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.questions.values()]
          .filter((q) => {
            if (where?.status && q.status !== where.status) return false;
            if (where?.isActive !== undefined && q.isActive !== where.isActive) {
              return false;
            }
            if (
              where?.isBankEligible !== undefined &&
              q.isBankEligible !== where.isBankEligible
            ) {
              return false;
            }
            if (where?.categoryId) {
              if (typeof where.categoryId === 'string' && q.categoryId !== where.categoryId) {
                return false;
              }
              if (where.categoryId.in && !where.categoryId.in.includes(q.categoryId)) {
                return false;
              }
            }
            if (where?.AND) {
              for (const cond of where.AND) {
                if (cond.OR) {
                  const matchedOr = cond.OR.some((clause: any) => {
                    if (
                      clause.applicableAssessmentType === null &&
                      q.applicableAssessmentType == null
                    ) {
                      return true;
                    }
                    if (
                      clause.applicableAssessmentType !== undefined &&
                      q.applicableAssessmentType === clause.applicableAssessmentType
                    ) {
                      return true;
                    }
                    return false;
                  });
                  if (!matchedOr) return false;
                }
              }
            }
            return true;
          })
          .map(hydrateQuestion);
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return hydrateQuestion(state.questions.get(where.id));
      }),
      create: vi.fn(async ({ data }: any) => {
        const qId = nextUuid();
        const translations = (data.translations?.create ?? []).map((t: any) => ({
          id: nextUuid(),
          questionId: qId,
          ...t,
        }));
        const answerOptions = (data.answerOptions?.create ?? []).map((o: any) => {
          const optId = nextUuid();
          return {
            id: optId,
            questionId: qId,
            optionKey: o.optionKey,
            displayOrder: o.displayOrder,
            isActive: o.isActive,
            translations: (o.translations?.create ?? []).map((ot: any) => ({
              id: nextUuid(),
              answerOptionId: optId,
              ...ot,
            })),
          };
        });
        const applicabilities = (data.applicabilities?.create ?? []).map((a: any) => ({
          id: nextUuid(),
          questionId: qId,
          ...a,
        }));
        const row = {
          id: qId,
          code: data.code ?? null,
          categoryId: data.categoryId ?? null,
          importanceWeight: data.importanceWeight,
          status: data.status,
          isActive: data.isActive ?? true,
          isBankEligible: data.isBankEligible ?? true,
          generationSource: data.generationSource ?? QuestionGenerationSource.MANUAL,
          applicableAssessmentType: data.applicableAssessmentType ?? null,
          version: 1,
          translations,
          answerOptions,
          applicabilities,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.questions.set(qId, row);
        return hydrateQuestion(row);
      }),
    },
    individualScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        return state.individualScoringRules.filter((r) =>
          where?.questionId?.in ? where.questionId.in.includes(r.questionId) : true,
        );
      }),
    },
    compatibilityScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        return state.compatibilityScoringRules.filter((r) =>
          where?.questionId?.in ? where.questionId.in.includes(r.questionId) : true,
        );
      }),
    },
    prohibitedTerm: {
      findMany: vi.fn(async () => state.prohibitedTerms),
    },
    systemSetting: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.systemSettings.get(where.key) ?? null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const existing = state.systemSettings.get(where.key);
        const row = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: nextUuid(), ...create, createdAt: new Date(), updatedAt: new Date() };
        state.systemSettings.set(where.key, row);
        return row;
      }),
    },
    aiGenerationBatch: {
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.aiBatches.set(row.id, row);
        return row;
      }),
    },
    aiGeneratedQuestion: {
      count: vi.fn(async () => 0),
    },
    personalizedQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const pqId = nextUuid();
        const options = (data.options?.create ?? []).map((opt: any) => {
          const optRow = {
            id: nextUuid(),
            personalizedQuestionId: pqId,
            optionKey: opt.optionKey,
            displayOrder: opt.displayOrder,
            translationsJson: opt.translationsJson,
            createdAt: new Date(),
          };
          state.personalizedOptions.set(optRow.id, optRow);
          return optRow;
        });
        const row = {
          id: pqId,
          assessmentId: data.assessmentId,
          creatorId: data.creatorId,
          categoryId: data.categoryId ?? null,
          assessmentType: data.assessmentType,
          religionCombinationCode: data.religionCombinationCode ?? null,
          translationsJson: data.translationsJson,
          rationale: data.rationale ?? null,
          moderationStatus:
            data.moderationStatus ?? CustomQuestionModerationStatus.APPROVED,
          prohibitedTermMatches: data.prohibitedTermMatches ?? null,
          promotedQuestionId: null,
          promotedAt: null,
          promotedByAdminId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.personalizedQuestions.set(pqId, row);
        return { ...row, options };
      }),
      findMany: vi.fn(async () => {
        return [...state.personalizedQuestions.values()]
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((pq) => ({
            ...pq,
            category: pq.categoryId ? state.categories.get(pq.categoryId) ?? null : null,
            options: [...state.personalizedOptions.values()]
              .filter((o) => o.personalizedQuestionId === pq.id)
              .sort((a, b) => a.displayOrder - b.displayOrder),
          }));
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return state.personalizedQuestions.get(where.id) ?? null;
      }),
      count: vi.fn(async ({ where }: any) => {
        return [...state.personalizedQuestions.values()].filter((pq) => {
          if (where.assessmentId && pq.assessmentId !== where.assessmentId) {
            return false;
          }
          if (
            where.moderationStatus?.not &&
            pq.moderationStatus === where.moderationStatus.not
          ) {
            return false;
          }
          return true;
        }).length;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.personalizedQuestions.get(where.id);
        if (!row) throw new Error('Personalized question not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
    personalizedAnswerOption: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          [...state.personalizedOptions.values()].find(
            (o) =>
              o.id === where.id &&
              o.personalizedQuestionId === where.personalizedQuestionId,
          ) ?? null
        );
      }),
    },
    customQuestion: {
      findMany: vi.fn(async () => []),
    },
    customIndividualScoringRule: {
      findMany: vi.fn(async () => []),
    },
    customCompatibilityScoringRule: {
      findMany: vi.fn(async () => []),
    },
    assessment: {
      create: vi.fn(async ({ data }: any) => {
        const id = nextUuid();
        const row = {
          id,
          creatorId: data.creatorId,
          status: data.status,
          assessmentType: data.assessmentType,
          generationMode: data.generationMode ?? AssessmentGenerationMode.PREGENERATED,
          customInstructions: data.customInstructions ?? null,
          religionCombinationId: data.religionCombinationId ?? null,
          sourceTemplateId: data.sourceTemplateId ?? null,
          questionCount: data.questionCount,
          acceptedAt: null,
          startedAt: null,
          completedAt: null,
          deletedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.assessments.set(id, row);
        for (const cs of data.selectedCategories?.create ?? []) {
          state.categorySelections.push({
            assessmentId: id,
            categoryId: cs.categoryId,
          });
        }
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return hydrateAssessment(state.assessments.get(where.id));
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const a = state.assessments.get(where.id);
        if (!a || (where.status && a.status !== where.status)) {
          return { count: 0 };
        }
        Object.assign(a, data, { updatedAt: new Date() });
        return { count: 1 };
      }),
    },
    assessmentParticipant: {
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          completedAt: null,
          deletedAt: null,
          joinedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.participants.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return state.participants.filter(
          (p) => !where.assessmentId || p.assessmentId === where.assessmentId,
        );
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const p of state.participants) {
          if (where.id && p.id !== where.id) continue;
          if (where.assessmentId && p.assessmentId !== where.assessmentId) continue;
          if (where.userId && p.userId !== where.userId) continue;
          if (where.role && p.role !== where.role) continue;
          if (where.status?.in && !where.status.in.includes(p.status)) continue;
          Object.assign(p, data);
          count += 1;
        }
        return { count };
      }),
    },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.assessmentQuestions.push(row);
        return row;
      }),
    },
    assessmentAnswer: {
      findMany: vi.fn(async ({ where }: any) => {
        return state.assessmentAnswers.filter((a) => {
          if (where.assessmentId && a.assessmentId !== where.assessmentId) {
            return false;
          }
          if (where.participantId && a.participantId !== where.participantId) {
            return false;
          }
          if (
            where.assessmentQuestionId?.in &&
            !where.assessmentQuestionId.in.includes(a.assessmentQuestionId)
          ) {
            return false;
          }
          return true;
        });
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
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
          ...data,
        };
        state.assessmentResults.set(data.assessmentId, row);
        return row;
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const existing = state.assessmentResults.get(where.assessmentId);
        const row = existing
          ? { ...existing, ...update, calculatedAt: new Date() }
          : {
              id: nextUuid(),
              ...create,
              calculatedAt: new Date(),
              createdAt: new Date(),
            };
        state.assessmentResults.set(where.assessmentId, row);
        return row;
      }),
    },
    answerVisibilityPreference: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.visibilityPreferences.get(where.participantId) ?? null;
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const existing = state.visibilityPreferences.get(where.participantId);
        const row = existing
          ? { ...existing, ...update }
          : { id: nextUuid(), ...create };
        state.visibilityPreferences.set(row.participantId, row);
        return row;
      }),
    },
    invitation: {
      findUnique: vi.fn(async ({ where }: any) => {
        const inv = [...state.invitations.values()].find(
          (i) =>
            (where.id && i.id === where.id) ||
            (where.inviteToken && i.inviteToken === where.inviteToken),
        );
        if (!inv) return null;
        return {
          ...inv,
          creator: state.users.get(inv.creatorId) ?? null,
          targetUser: inv.targetUserId ? state.users.get(inv.targetUserId) ?? null : null,
          assessment: hydrateAssessment(state.assessments.get(inv.assessmentId)),
        };
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), updatedAt: new Date(), ...data };
        state.invitations.set(row.id, row);
        return row;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const inv of state.invitations.values()) {
          if (where.id && inv.id !== where.id) continue;
          if (where.inviteToken && inv.inviteToken !== where.inviteToken) continue;
          if (where.status && inv.status !== where.status) continue;
          if (where.assessmentId && inv.assessmentId !== where.assessmentId) continue;
          Object.assign(inv, data, { updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    questionModerationRecord: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.moderationRecords.push(row);
        return row;
      }),
    },
    adminAuditLog: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.auditLogs.push(row);
        return row;
      }),
    },
  };

  return { state, mockPrisma: db };
});

vi.mock('../src/database/prisma', () => ({ prisma: mockPrisma }));
vi.mock('../src/modules/auth/supabaseAuth', () => ({
  verifySupabaseAccessToken: vi.fn(async (token: string) => ({
    supabaseAuthId: token,
    email: `${token}@pairly.app`,
  })),
}));
vi.mock('../src/modules/allowances/allowance.service', () => ({
  allowanceService: {
    consumeAllowanceForAssessmentInTx: vi.fn(async () => ({
      bucketType: AllowanceType.MONTHLY_FREE,
      remainingAfter: 5,
      notifications: [],
    })),
    refundAllowanceForAssessmentInTx: vi.fn(async () => ({ notifications: [] })),
  },
}));
vi.mock('../src/bot/notifications', () => ({
  sendTelegramNotification: vi.fn(async () => undefined),
}));
vi.mock('../src/modules/notifications/notification.service', () => ({
  notificationService: {
    recordNotificationDelivery: vi.fn(async () => undefined),
    deliverNotifications: vi.fn(async () => undefined),
    createNotificationsInTx: vi.fn(async () => []),
  },
}));

import { app } from '../src/app';
import { assessmentService } from '../src/modules/assessments/assessment.service';
import { assessmentParticipationService } from '../src/modules/assessments/assessment.participation.service';
import { buildAnonymousPublicReportPayload } from '../src/modules/assessments/assessment.scoring.service';
import { ADMIN_PERMISSIONS } from '../src/modules/auth/auth.permissions';
import { signTelegramParticipantToken } from '../src/modules/auth/telegramAuth.token';
import { invitationService } from '../src/modules/invitations/invitation.service';
import { encryptAiApiKey } from '../src/modules/ai/ai.crypto';

function setupCoreFixtures() {
  const adminSpecs = [
    {
      id: '00000000-0000-4000-8000-0000000000b1',
      supabaseAuthId: 'super-admin-token',
      email: 'super@pairly.app',
      displayName: 'Super Admin',
      roleCode: AdminRoleCode.SUPER_ADMIN,
      permissions: Object.values(ADMIN_PERMISSIONS),
    },
    {
      id: '00000000-0000-4000-8000-0000000000b2',
      supabaseAuthId: 'question-admin-token',
      email: 'qadmin@pairly.app',
      displayName: 'Question Admin',
      roleCode: AdminRoleCode.QUESTION_ADMIN,
      permissions: [ADMIN_PERMISSIONS.ADMIN_READ, ADMIN_PERMISSIONS.QUESTIONS_MANAGE],
    },
    {
      id: '00000000-0000-4000-8000-0000000000b3',
      supabaseAuthId: 'moderator-token',
      email: 'mod@pairly.app',
      displayName: 'Moderator',
      roleCode: AdminRoleCode.MODERATOR,
      permissions: [ADMIN_PERMISSIONS.ADMIN_READ, ADMIN_PERMISSIONS.MODERATION_MANAGE],
    },
  ];
  for (const adm of adminSpecs) {
    state.admins.set(adm.supabaseAuthId, {
      id: adm.id,
      supabaseAuthId: adm.supabaseAuthId,
      email: adm.email,
      displayName: adm.displayName,
      isActive: true,
      role: {
        code: adm.roleCode,
        rolePermissions: adm.permissions.map((code) => ({
          permission: { code },
        })),
      },
    });
  }

  state.religionCombinations.set(ReligionCombinationCode.MUSLIM_MUSLIM, {
    id: '00000000-0000-4000-8000-000000000c01',
    code: ReligionCombinationCode.MUSLIM_MUSLIM,
    religionA: Religion.MUSLIM,
    religionB: Religion.MUSLIM,
    questionProportion: new Prisma.Decimal('0'),
    isActive: true,
  });

  const dob = new Date('1995-01-01T00:00:00Z');
  const creator = {
    id: '00000000-0000-4000-8000-000000000101',
    telegramId: BigInt(10001),
    telegramUsername: 'creator_u',
    displayName: 'Creator',
    preferredLanguage: Language.ENGLISH,
    religion: Religion.MUSLIM,
    gender: Gender.MALE,
    dateOfBirth: dob,
    accountStatus: AccountStatus.ACTIVE,
  };
  const partner = {
    id: '00000000-0000-4000-8000-000000000102',
    telegramId: BigInt(10002),
    telegramUsername: 'partner_u',
    displayName: 'Partner',
    preferredLanguage: Language.ENGLISH,
    religion: Religion.MUSLIM,
    gender: Gender.FEMALE,
    dateOfBirth: dob,
    accountStatus: AccountStatus.ACTIVE,
  };
  const outsider = {
    id: '00000000-0000-4000-8000-000000000103',
    telegramId: BigInt(10003),
    telegramUsername: 'outsider_u',
    displayName: 'Outsider',
    preferredLanguage: Language.ENGLISH,
    religion: Religion.MUSLIM,
    gender: Gender.FEMALE,
    dateOfBirth: dob,
    accountStatus: AccountStatus.ACTIVE,
  };
  state.users.set(creator.id, creator);
  state.users.set(partner.id, partner);
  state.users.set(outsider.id, outsider);

  state.userProfiles.set(creator.id, {
    userId: creator.id,
    isCompleted: true,
    personalSummary: 'CREATOR_PRIVATE_SUMMARY_SECRET_99',
    personalityTraits: 'Calm communicator',
    valuesAndPriorities: 'Faith and family stability',
    relationshipExpectations: 'Honesty and mutual respect',
  });
  state.userProfiles.set(partner.id, {
    userId: partner.id,
    isCompleted: true,
    personalSummary: 'PARTNER_PRIVATE_SUMMARY_SECRET_88',
    personalityTraits: 'Thoughtful planner',
    valuesAndPriorities: 'Kindness and clear goals',
    relationshipExpectations: 'Long-term devotion',
  });

  state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
    key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
    value: { quantities: [{ count: 1, isEnabled: true }, { count: 2, isEnabled: true }] },
  });
  state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT, {
    key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT,
    value: { defaultWeight: 1.0 },
  });
  state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES, {
    key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES,
    value: {
      individualPointsByOrder: { '1': 10, '2': 5 },
      exactMatchCompatibilityPoints: 10,
      partialCompatibilityPoints: 5,
    },
  });
  state.systemSettings.set(SystemSettingKey.INVITATION_EXPIRY, {
    key: SystemSettingKey.INVITATION_EXPIRY,
    value: { expiryHours: 24 },
  });
  state.systemSettings.set(SystemSettingKey.AI_GENERATION_CONFIG, {
    key: SystemSettingKey.AI_GENERATION_CONFIG,
    value: {
      enabled: true,
      model: 'openai/gpt-4o-mini',
      systemInstructions: 'Be respectful',
      restrictions: 'No hate',
      defaultOptionsCount: 2,
      encryptedApiKey: encryptAiApiKey('sk-or-test-key-sections67'),
    },
  });

  return { creator, partner, outsider };
}

function makeOpenRouterFetchMock(questions: Array<{ en: string; om: string; am: string; categoryCode: string }>) {
  const bodyObj = {
    usage: { total_tokens: 180 },
    choices: [
      {
        message: {
          content: JSON.stringify({
            questions: questions.map((q) => ({
              categoryCode: q.categoryCode,
              rationale: 'Profile-grounded alignment question',
              translations: {
                ENGLISH: { text: q.en },
                AFAN_OROMO: { text: q.om },
                AMHARIC: { text: q.am },
              },
              options: [
                {
                  optionKey: 'OPT_1',
                  displayOrder: 1,
                  translations: {
                    ENGLISH: { label: 'Strongly Agree' },
                    AFAN_OROMO: { label: 'Sirriitti Waliigala' },
                    AMHARIC: { label: 'በጣም እስማማለሁ' },
                  },
                },
                {
                  optionKey: 'OPT_2',
                  displayOrder: 2,
                  translations: {
                    ENGLISH: { label: 'Discuss Together' },
                    AFAN_OROMO: { label: 'Waliin Mariʼanna' },
                    AMHARIC: { label: 'አብረን እንነጋገራለን' },
                  },
                },
              ],
            })),
          }),
        },
      },
    ],
  };

  return vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => bodyObj,
    text: async () => JSON.stringify(bodyObj),
  }));
}

describe('Sections 6 & 7: PREGENERATED Categories, PERSONALIZED_AI Workflow & Promotion Isolation', () => {
  beforeEach(() => {
    resetState();
  });

  function resetState() {
    state.admins.clear();
    state.users.clear();
    state.userProfiles.clear();
    state.categories.clear();
    state.categorySelections = [];
    state.religionCombinations.clear();
    state.questions.clear();
    state.individualScoringRules = [];
    state.compatibilityScoringRules = [];
    state.prohibitedTerms = [];
    state.systemSettings.clear();
    state.aiBatches.clear();
    state.aiQuestions.clear();
    state.personalizedQuestions.clear();
    state.personalizedOptions.clear();
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.assessmentAnswers = [];
    state.assessmentResults.clear();
    state.visibilityPreferences.clear();
    state.invitations.clear();
    state.moderationRecords = [];
    state.auditLogs = [];
  }

  it('Section 7: manages categories and filters PREGENERATED shared-bank questions by category without personalized leakage', async () => {
    const { creator, partner } = setupCoreFixtures();

    const createCatA = await request(app)
      .post('/api/v1/questions/categories')
      .set('Authorization', 'Bearer question-admin-token')
      .send({
        code: 'COMMUNICATION',
        nameEn: 'Communication',
        nameOm: 'Wal-qunnamtii',
        nameAm: 'ተግባቦት',
      });
    expect(createCatA.status).toBe(201);
    const catComm = createCatA.body.data.category;

    const createCatB = await request(app)
      .post('/api/v1/questions/categories')
      .set('Authorization', 'Bearer question-admin-token')
      .send({
        code: 'FINANCE',
        nameEn: 'Financial Habits',
        nameOm: 'Maallaqa',
        nameAm: 'ፋይናንስ',
      });
    expect(createCatB.status).toBe(201);
    const catFinance = createCatB.body.data.category;

    // Seed an isolated personalized question that must NEVER appear in PREGENERATED selection
    await mockPrisma.personalizedQuestion.create({
      data: {
        assessmentId: '00000000-0000-4000-8000-000000009999',
        creatorId: creator.id,
        categoryId: catComm.id,
        assessmentType: AssessmentType.PARTNERS,
        religionCombinationCode: ReligionCombinationCode.MUSLIM_MUSLIM,
        translationsJson: {
          ENGLISH: { text: 'SECRET_PERSONALIZED_ONLY' },
          AFAN_OROMO: { text: 'SECRET_OM' },
          AMHARIC: { text: 'SECRET_AM' },
        },
        options: {
          create: [
            {
              optionKey: 'OPT_1',
              displayOrder: 1,
              translationsJson: {
                ENGLISH: { label: 'A' },
                AFAN_OROMO: { label: 'A' },
                AMHARIC: { label: 'ሀ' },
              },
            },
          ],
        },
      },
    });

    // Seed two approved shared bank questions: one in COMMUNICATION, one in FINANCE
    const mmId = state.religionCombinations.get(
      ReligionCombinationCode.MUSLIM_MUSLIM,
    ).id;
    const createBankQuestion = async (catId: string, label: string) => {
      const q = await mockPrisma.question.create({
        data: {
          code: label,
          categoryId: catId,
          importanceWeight: new Prisma.Decimal('1'),
          status: QuestionStatus.APPROVED,
          isActive: true,
          isBankEligible: true,
          applicableAssessmentType: AssessmentType.PARTNERS,
          translations: {
            create: [
              { language: Language.ENGLISH, text: `${label}_EN` },
              { language: Language.AFAN_OROMO, text: `${label}_OM` },
              { language: Language.AMHARIC, text: `${label}_AM` },
            ],
          },
          answerOptions: {
            create: [
              {
                optionKey: 'OPT_1',
                displayOrder: 1,
                isActive: true,
                translations: {
                  create: [{ language: Language.ENGLISH, label: 'Yes' }],
                },
              },
              {
                optionKey: 'OPT_2',
                displayOrder: 2,
                isActive: true,
                translations: {
                  create: [{ language: Language.ENGLISH, label: 'No' }],
                },
              },
            ],
          },
          applicabilities: {
            create: [{ religionCombinationId: mmId, isApplicable: true }],
          },
        },
      });
      return q;
    };

    const qComm = await createBankQuestion(catComm.id, 'BANK_COMM');
    await createBankQuestion(catFinance.id, 'BANK_FINANCE');

    const { accessToken: creatorJwt } = signTelegramParticipantToken({
      userId: creator.id,
      telegramId: creator.telegramId,
    });
    const publicCats = await request(app)
      .get('/api/v1/questions/public/categories')
      .set('Authorization', `Bearer ${creatorJwt}`);
    expect(publicCats.status).toBe(200);
    expect(publicCats.body.data.categories).toHaveLength(2);

    const asmt = await assessmentService.createAssessment({
      creatorUserId: creator.id,
      partnerUserId: partner.id,
      assessmentType: AssessmentType.PARTNERS,
      generationMode: AssessmentGenerationMode.PREGENERATED,
      categoryIds: [catComm.id],
      questionCount: 1,
    });

    expect(asmt.generationMode).toBe(AssessmentGenerationMode.PREGENERATED);
    expect(asmt.selectedCategoryIds).toEqual([catComm.id]);
    expect(asmt.questions).toHaveLength(1);
    expect(asmt.questions[0]!.sourceType).toBe(AssessmentQuestionSource.STANDARD);
    expect(asmt.questions[0]!.standardQuestionId).toBe(qComm.id);
    expect(
      JSON.stringify(asmt.questions[0]!.questionTranslationsSnapshot),
    ).not.toContain('SECRET_PERSONALIZED_ONLY');

    // Empty category list fails cleanly
    await expect(
      assessmentService.createAssessment({
        creatorUserId: creator.id,
        partnerUserId: partner.id,
        generationMode: AssessmentGenerationMode.PREGENERATED,
        categoryIds: [],
        questionCount: 1,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('Section 6: enforces profile rules, moderation, strict isolation, and snapshot scoring for PERSONALIZED_AI', async () => {
    const { creator, partner, outsider } = setupCoreFixtures();

    const catRes = await request(app)
      .post('/api/v1/questions/categories')
      .set('Authorization', 'Bearer question-admin-token')
      .send({
        code: 'EXPECTATIONS',
        nameEn: 'Marriage Expectations',
        nameOm: 'Abdiilee Gaaʼelaa',
        nameAm: 'የጋብቻ ተስፋዎች',
      });
    const category = catRes.body.data.category;

    // 1. Rejects missing categories
    await expect(
      assessmentService.createAssessment({
        creatorUserId: creator.id,
        partnerUserId: partner.id,
        assessmentType: AssessmentType.PARTNERS,
        generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
        questionCount: 1,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // 2. PARTNERS & GIRLFRIEND_BOYFRIEND require partner profile; GETTING_TO_KNOW_EACH_OTHER only creator
    state.userProfiles.delete(partner.id);
    await expect(
      assessmentService.createAssessment(
        {
          creatorUserId: creator.id,
          partnerUserId: partner.id,
          assessmentType: AssessmentType.GIRLFRIEND_BOYFRIEND,
          generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
          categoryIds: [category.id],
          questionCount: 1,
        },
        undefined,
        makeOpenRouterFetchMock([
          {
            en: 'How should we handle family budgets?',
            om: 'Baajata maatii akkamitti bulchina?',
            am: 'የቤተሰብ በጀት እንዴት እንመራለን?',
            categoryCode: 'EXPECTATIONS',
          },
        ]) as any,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    const gkAsmt = await assessmentService.createAssessment(
      {
        creatorUserId: creator.id,
        partnerUserId: partner.id,
        assessmentType: AssessmentType.GETTING_TO_KNOW_EACH_OTHER,
        generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
        categoryIds: [category.id],
        customInstructions: 'Focus on long-term values for Creator.',
        questionCount: 1,
      },
      undefined,
      makeOpenRouterFetchMock([
        {
          en: 'What core family ritual matters most to you?',
          om: 'Aadaan maatii siif murteessaa taʼe maali?',
          am: 'ለአንተ በጣም አስፈላጊው የቤተሰብ ልምድ ምንድን ነው?',
          categoryCode: 'EXPECTATIONS',
        },
      ]) as any,
    );
    expect(gkAsmt.questions[0]!.sourceType).toBe(
      AssessmentQuestionSource.PERSONALIZED_AI,
    );
    // Saved profile must NEVER be overwritten by customInstructions
    expect(state.userProfiles.get(creator.id)?.personalSummary).toBe(
      'CREATOR_PRIVATE_SUMMARY_SECRET_99',
    );
    // Shared bank must remain completely empty!
    expect(state.questions.size).toBe(0);

    // 3. Duplicate question detection fails cleanly
    state.userProfiles.set(partner.id, {
      userId: partner.id,
      isCompleted: true,
      personalSummary: 'PARTNER_PRIVATE_SUMMARY_SECRET_88',
      personalityTraits: 'Calm',
      valuesAndPriorities: 'Trust',
      relationshipExpectations: 'Patience',
    });
    await expect(
      assessmentService.createAssessment(
        {
          creatorUserId: creator.id,
          partnerUserId: partner.id,
          assessmentType: AssessmentType.PARTNERS,
          generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
          categoryIds: [category.id],
          questionCount: 2,
        },
        undefined,
        makeOpenRouterFetchMock([
          {
            en: 'Duplicate Question Text',
            om: 'OM 1',
            am: 'AM 1',
            categoryCode: 'EXPECTATIONS',
          },
          {
            en: 'duplicate question text ',
            om: 'OM 2',
            am: 'AM 2',
            categoryCode: 'EXPECTATIONS',
          },
        ]) as any,
      ),
    ).rejects.toMatchObject({ statusCode: 502 });

    // 4. Prohibited-term moderation quarantines and blocks invitation
    state.prohibitedTerms = [{ normalizedTerm: 'forbiddenword', term: 'forbiddenword' }];
    const flaggedAsmt = await assessmentService.createAssessment(
      {
        creatorUserId: creator.id,
        partnerUserId: partner.id,
        assessmentType: AssessmentType.PARTNERS,
        generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
        categoryIds: [category.id],
        questionCount: 1,
      },
      undefined,
      makeOpenRouterFetchMock([
        {
          en: 'Does forbiddenword appear here?',
          om: 'Gaaffii',
          am: 'ጥያቄ',
          categoryCode: 'EXPECTATIONS',
        },
      ]) as any,
    );
    await expect(
      invitationService.createInvitation({
        creatorUserId: creator.id,
        assessmentId: flaggedAsmt.id,
        invitationType: InvitationType.TELEGRAM_USERNAME,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    // 5. End-to-end clean PARTNERS personalized assessment -> invite -> accept -> answer -> score -> privacy
    state.prohibitedTerms = [];
    const partnersAsmt = await assessmentService.createAssessment(
      {
        creatorUserId: creator.id,
        partnerUserId: partner.id,
        assessmentType: AssessmentType.PARTNERS,
        generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
        categoryIds: [category.id],
        customInstructions: 'Creator prefers concise dialogue',
        questionCount: 1,
      },
      undefined,
      makeOpenRouterFetchMock([
        {
          en: 'How will Creator and partner resolve financial disagreements?',
          om: 'Creator fi hirmaataan akkamiin waliin furu?',
          am: 'Creator እና አጋር የፋይናንስ ልዩነት እንዴት ይፈታሉ?',
          categoryCode: 'EXPECTATIONS',
        },
      ]) as any,
    );

    const inv = await invitationService.createInvitation({
      creatorUserId: creator.id,
      assessmentId: partnersAsmt.id,
      invitationType: InvitationType.SHAREABLE_LINK,
    });
    await invitationService.acceptInvitation(partner.telegramId, inv.shareToken);

    // Outsider cannot read personalized assessment questions or answers
    const { accessToken: outsiderJwt } = signTelegramParticipantToken({
      userId: outsider.id,
      telegramId: outsider.telegramId,
    });
    const outsiderRes = await request(app)
      .get(`/api/v1/assessments/${partnersAsmt.id}/answers`)
      .set('Authorization', `Bearer ${outsiderJwt}`);
    expect(outsiderRes.status).toBe(403);
    await expect(
      assessmentParticipationService.getUnansweredQuestionsForParticipant(
        partnersAsmt.id,
        outsider.id,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    const aq = state.assessmentQuestions.find(
      (q) => q.assessmentId === partnersAsmt.id,
    );
    const pqOptions = [...state.personalizedOptions.values()].filter(
      (o) => o.personalizedQuestionId === aq.personalizedQuestionId,
    );
    const opt1 = pqOptions.find((o) => o.displayOrder === 1)!;

    await assessmentParticipationService.submitAnswers({
      assessmentId: partnersAsmt.id,
      userId: creator.id,
      answers: [{ assessmentQuestionId: aq.id, selectedOptionId: opt1.id }],
    });
    const completed = await assessmentParticipationService.submitAnswers({
      assessmentId: partnersAsmt.id,
      userId: partner.id,
      answers: [{ assessmentQuestionId: aq.id, selectedOptionId: opt1.id }],
    });
    expect(completed.assessmentCompleted).toBe(true);
    expect(completed.result?.pairwiseCompatibilityScore).toBe('10.00');

    // Public anonymous report payload never leaks personal profile or personalized question content
    const hydratedCompleted = await mockPrisma.assessment.findUnique({
      where: { id: partnersAsmt.id },
    });
    const anonPayload = buildAnonymousPublicReportPayload(
      hydratedCompleted.result,
    );
    const anonSerialized = JSON.stringify(anonPayload);
    expect(anonSerialized).not.toContain('CREATOR_PRIVATE_SUMMARY_SECRET_99');
    expect(anonSerialized).not.toContain('resolve financial disagreements');
  });

  it('Section 6: allows authorized Question Admin to sanitize and promote a separate reusable Question without modifying original snapshots', async () => {
    const { creator, partner } = setupCoreFixtures();

    const catRes = await request(app)
      .post('/api/v1/questions/categories')
      .set('Authorization', 'Bearer question-admin-token')
      .send({
        code: 'CONFLICT',
        nameEn: 'Conflict Resolution',
        nameOm: 'Hiika Wal-dhabdee',
        nameAm: 'ግጭት አፈታት',
      });
    const category = catRes.body.data.category;

    const asmt = await assessmentService.createAssessment(
      {
        creatorUserId: creator.id,
        partnerUserId: partner.id,
        assessmentType: AssessmentType.PARTNERS,
        generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
        categoryIds: [category.id],
        questionCount: 1,
      },
      undefined,
      makeOpenRouterFetchMock([
        {
          en: 'When Creator gets upset about family visits, how should we respond?',
          om: 'Yeroo Creator mufatu akkamitti deebina?',
          am: 'Creator ሲናደድ እንዴት መመለስ አለብን?',
          categoryCode: 'CONFLICT',
        },
      ]) as any,
    );

    const originalSnapshotBefore = JSON.stringify(
      state.assessmentQuestions.find((q) => q.assessmentId === asmt.id)
        ?.questionTranslationsSnapshot,
    );

    // Moderator forbidden
    const modList = await request(app)
      .get('/api/v1/ai/personalized-questions')
      .set('Authorization', 'Bearer moderator-token');
    expect(modList.status).toBe(403);

    const qaList = await request(app)
      .get('/api/v1/ai/personalized-questions')
      .set('Authorization', 'Bearer question-admin-token');
    expect(qaList.status).toBe(200);
    expect(qaList.body.data.questions).toHaveLength(1);
    const pqId = qaList.body.data.questions[0].id;

    // Missing confirmNoPersonalData fails
    const unconfirmed = await request(app)
      .post(`/api/v1/ai/personalized-questions/${pqId}/promote`)
      .set('Authorization', 'Bearer super-admin-token')
      .send({
        confirmNoPersonalData: false,
        categoryId: category.id,
        religionCombinationCodes: [ReligionCombinationCode.MUSLIM_MUSLIM],
        translationsJson: {
          ENGLISH: { text: 'How should couples handle extended family visits?' },
          AFAN_OROMO: { text: 'Hiriyoonni daawwannaa maatii akkamitti furu?' },
          AMHARIC: { text: 'ጥንዶች የቤተሰብ ጉብኝትን እንዴት ማስተናገድ አለባቸው?' },
        },
        optionsJson: [
          {
            optionKey: 'OPT_1',
            displayOrder: 1,
            translations: {
              ENGLISH: { label: 'Plan together' },
              AFAN_OROMO: { label: 'Waliin karoorsuu' },
              AMHARIC: { label: 'አብሮ ማቀድ' },
            },
          },
        ],
      });
    expect(unconfirmed.status).toBe(400);

    // QUESTION_ADMIN without SCORING_MANAGE cannot assign scoring rules on promotion
    const qaScoringDenied = await request(app)
      .post(`/api/v1/ai/personalized-questions/${pqId}/promote`)
      .set('Authorization', 'Bearer question-admin-token')
      .send({
        confirmNoPersonalData: true,
        categoryId: category.id,
        religionCombinationCodes: [ReligionCombinationCode.MUSLIM_MUSLIM],
        assignAdminCustomScoringRules: true,
        translationsJson: {
          ENGLISH: { text: 'How should couples handle extended family visits?' },
          AFAN_OROMO: { text: 'Hiriyoonni daawwannaa maatii akkamitti furu?' },
          AMHARIC: { text: 'ጥንዶች የቤተሰብ ጉብኝትን እንዴት ማስተናገድ አለባቸው?' },
        },
        optionsJson: [
          {
            optionKey: 'OPT_1',
            displayOrder: 1,
            translations: {
              ENGLISH: { label: 'Plan together' },
              AFAN_OROMO: { label: 'Waliin karoorsuu' },
              AMHARIC: { label: 'አብሮ ማቀድ' },
            },
          },
          {
            optionKey: 'OPT_2',
            displayOrder: 2,
            translations: {
              ENGLISH: { label: 'Decide case by case' },
              AFAN_OROMO: { label: 'Haala irratti hundaaʼuun' },
              AMHARIC: { label: 'በሁኔታው መወሰን' },
            },
          },
        ],
      });
    expect(qaScoringDenied.status).toBe(403);

    // Authorized Super Admin sanitizes personal name and promotes into SEPARATE Question
    const promoteRes = await request(app)
      .post(`/api/v1/ai/personalized-questions/${pqId}/promote`)
      .set('Authorization', 'Bearer super-admin-token')
      .send({
        confirmNoPersonalData: true,
        categoryId: category.id,
        religionCombinationCodes: [ReligionCombinationCode.MUSLIM_MUSLIM],
        applicableAssessmentType: AssessmentType.PARTNERS,
        translationsJson: {
          ENGLISH: { text: 'How should couples handle extended family visits?' },
          AFAN_OROMO: { text: 'Hiriyoonni daawwannaa maatii akkamitti furu?' },
          AMHARIC: { text: 'ጥንዶች የቤተሰብ ጉብኝትን እንዴት ማስተናገድ አለባቸው?' },
        },
        optionsJson: [
          {
            optionKey: 'OPT_1',
            displayOrder: 1,
            translations: {
              ENGLISH: { label: 'Plan together' },
              AFAN_OROMO: { label: 'Waliin karoorsuu' },
              AMHARIC: { label: 'አብሮ ማቀድ' },
            },
          },
          {
            optionKey: 'OPT_2',
            displayOrder: 2,
            translations: {
              ENGLISH: { label: 'Decide case by case' },
              AFAN_OROMO: { label: 'Haala irratti hundaaʼuun' },
              AMHARIC: { label: 'በሁኔታው መወሰን' },
            },
          },
        ],
      });
    expect(promoteRes.status).toBe(201);
    const promotedQ = state.questions.get(promoteRes.body.data.promotedQuestionId);
    expect(promotedQ).toBeTruthy();
    expect(promotedQ.status).toBe(QuestionStatus.APPROVED);
    expect(promotedQ.categoryId).toBe(category.id);
    expect(promotedQ.generationSource).toBe(QuestionGenerationSource.AI);

    // Original PersonalizedQuestion and assessment snapshot MUST remain untouched
    const originalPq = state.personalizedQuestions.get(pqId);
    expect(JSON.stringify(originalPq.translationsJson)).toContain('When Creator gets upset');
    const originalSnapshotAfter = JSON.stringify(
      state.assessmentQuestions.find((q) => q.assessmentId === asmt.id)
        ?.questionTranslationsSnapshot,
    );
    expect(originalSnapshotAfter).toBe(originalSnapshotBefore);
  });
});
