import {
  AccountStatus,
  AdminRoleCode,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  Gender,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  QuestionAnswerType,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
  SystemSettingKey,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma } = vi.hoisted(() => {
  process.env.TELEGRAM_AUTH_JWT_SECRET =
    'test-question-mgmt-ext-jwt-secret-0123456789';

  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `88888888-8888-4888-8888-${hex}`;
  };

  const state = {
    admins: new Map<string, any>(),
    users: new Map<string, any>(),
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    questions: new Map<string, any>(),
    individualScoringRules: [] as any[],
    compatibilityScoringRules: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    assessmentAnswers: [] as any[],
    answerSelections: [] as any[],
    assessmentResults: new Map<string, any>(),
    visibilityPreferences: new Map<string, any>(),
    auditLogs: [] as any[],
  };

  function hydrateQuestion(q: any) {
    if (!q) return null;
    const applicabilities = (q.applicabilities ?? []).map((app: any) => ({
      ...app,
      religionCombination:
        [...state.religionCombinations.values()].find(
          (c) => c.id === app.religionCombinationId,
        ) ?? null,
    }));
    return {
      ...q,
      category: null,
      applicabilities,
    };
  }

  function hydrateAssessment(a: any) {
    if (!a) return null;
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
    const answers = state.assessmentAnswers
      .filter((ans) => ans.assessmentId === a.id)
      .map((ans) => ({
        ...ans,
        selections: state.answerSelections.filter(
          (s) => s.assessmentAnswerId === ans.id,
        ),
      }));
    return {
      ...a,
      religionCombination:
        [...state.religionCombinations.values()].find(
          (c) => c.id === a.religionCombinationId,
        ) ?? null,
      participants,
      questions,
      answers,
      result: state.assessmentResults.get(a.id) ?? null,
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
    religionCombination: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.code) return state.religionCombinations.get(where.code) ?? null;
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
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return hydrateQuestion(state.questions.get(where.id));
        if (where.code) {
          const found = [...state.questions.values()].find(
            (q) => q.code === where.code,
          );
          return hydrateQuestion(found);
        }
        return null;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.questions.values()]
          .filter((q) => {
            if (where?.deletedAt === null && q.deletedAt !== null) return false;
            if (where?.isActive !== undefined && q.isActive !== where.isActive) {
              return false;
            }
            if (
              where?.isBankEligible !== undefined &&
              q.isBankEligible !== where.isBankEligible
            ) {
              return false;
            }
            if (where?.status && q.status !== where.status) return false;
            return true;
          })
          .map(hydrateQuestion);
      }),
      create: vi.fn(async ({ data }: any) => {
        const qId = nextUuid();
        const translations = (data.translations?.create ?? []).map((t: any) => ({
          id: nextUuid(),
          questionId: qId,
          isActive: t.isActive ?? true,
          helpText: t.helpText ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...t,
        }));
        const answerOptions = (data.answerOptions?.create ?? []).map((o: any) => {
          const optId = nextUuid();
          return {
            id: optId,
            questionId: qId,
            optionKey: o.optionKey,
            displayOrder: o.displayOrder,
            isActive: o.isActive ?? true,
            createdAt: new Date(),
            updatedAt: new Date(),
            translations: (o.translations?.create ?? []).map((ot: any) => ({
              id: nextUuid(),
              answerOptionId: optId,
              isActive: ot.isActive ?? true,
              createdAt: new Date(),
              updatedAt: new Date(),
              ...ot,
            })),
          };
        });
        const applicabilities = (data.applicabilities?.create ?? []).map((a: any) => ({
          id: nextUuid(),
          questionId: qId,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...a,
        }));
        const row = {
          id: qId,
          code: data.code ?? null,
          categoryId: data.categoryId ?? null,
          answerType: data.answerType ?? QuestionAnswerType.YES_NO,
          applicableAssessmentType: data.applicableAssessmentType ?? null,
          importanceWeight: data.importanceWeight,
          status: data.status,
          isActive: data.isActive ?? true,
          isBankEligible: data.isBankEligible ?? true,
          version: 1,
          createdByAdminId: data.createdByAdminId ?? null,
          deletedAt: null,
          deletedByAdminId: null,
          translations,
          answerOptions,
          applicabilities,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.questions.set(qId, row);
        return hydrateQuestion(row);
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.questions.get(where.id);
        if (!row) throw new Error('Question not found');
        if (data.version?.increment) {
          row.version += data.version.increment;
        }
        const { version: _v, ...rest } = data;
        Object.assign(row, rest, { updatedAt: new Date() });
        return hydrateQuestion(row);
      }),
      delete: vi.fn(async ({ where }: any) => {
        const row = state.questions.get(where.id);
        state.questions.delete(where.id);
        return row;
      }),
    },
    questionTranslation: {
      findUnique: vi.fn(async ({ where }: any) => {
        const q = state.questions.get(where.questionId_language.questionId);
        if (!q) return null;
        return (
          q.translations.find(
            (t: any) => t.language === where.questionId_language.language,
          ) ?? null
        );
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const results: any[] = [];
        for (const q of state.questions.values()) {
          if (where?.questionId?.in && !where.questionId.in.includes(q.id)) {
            continue;
          }
          for (const tr of q.translations) {
            if (where.language && tr.language !== where.language) continue;
            if (where.isActive !== undefined && tr.isActive !== where.isActive) {
              continue;
            }
            results.push(tr);
          }
        }
        return results;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        for (const q of state.questions.values()) {
          const tr = q.translations.find((t: any) => t.id === where.id);
          if (tr) {
            Object.assign(tr, data, { updatedAt: new Date() });
            return tr;
          }
        }
        throw new Error('Translation not found');
      }),
    },
    answerOption: {
      findFirst: vi.fn(async ({ where }: any) => {
        const q = state.questions.get(where.questionId);
        if (!q) return null;
        return q.answerOptions.find((o: any) => o.id === where.id) ?? null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const q = state.questions.get(where.questionId);
        if (!q) return [];
        return q.answerOptions.filter((o: any) =>
          where.id?.in ? where.id.in.includes(o.id) : true,
        );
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
    assessment: {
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
          if (where.status?.in && !where.status.in.includes(p.status)) continue;
          Object.assign(p, data);
          count += 1;
        }
        return { count };
      }),
    },
    assessmentQuestion: {
      count: vi.fn(async ({ where }: any) => {
        return state.assessmentQuestions.filter(
          (aq) => aq.standardQuestionId === where.standardQuestionId,
        ).length;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.assessmentQuestions.push(row);
        return row;
      }),
    },
    assessmentAnswer: {
      count: vi.fn(async ({ where }: any) => {
        const qId = where?.selectedStandardOption?.questionId;
        if (!qId) return 0;
        const q = state.questions.get(qId);
        const optIds = new Set((q?.answerOptions ?? []).map((o: any) => o.id));
        return state.assessmentAnswers.filter((a) =>
          optIds.has(a.selectedStandardOptionId),
        ).length;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return state.assessmentAnswers
          .filter((a) => {
            if (where.assessmentId && a.assessmentId !== where.assessmentId) {
              return false;
            }
            if (where.participantId && a.participantId !== where.participantId) {
              return false;
            }
            return true;
          })
          .map((a) => ({
            ...a,
            assessmentQuestion:
              state.assessmentQuestions.find(
                (aq) => aq.id === a.assessmentQuestionId,
              ) ?? null,
          }));
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.assessmentAnswers.push(row);
        return row;
      }),
    },
    assessmentAnswerSelection: {
      createMany: vi.fn(async ({ data }: any) => {
        for (const entry of data) {
          state.answerSelections.push({ id: nextUuid(), ...entry });
        }
        return { count: data.length };
      }),
    },
    assessmentResult: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.assessmentResults.get(where.assessmentId) ?? null;
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.assessmentResults.set(data.assessmentId, row);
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
vi.mock('../src/bot/notifications', () => ({
  sendTelegramNotification: vi.fn(async () => undefined),
}));
vi.mock('../src/modules/notifications/notification.service', () => ({
  notificationService: {
    deliverNotifications: vi.fn(async () => undefined),
    createNotificationsInTx: vi.fn(async () => []),
  },
}));

import { app } from '../src/app';
import { assessmentParticipationService } from '../src/modules/assessments/assessment.participation.service';
import { selectAndSnapshotStandardQuestionsInTx } from '../src/modules/assessments/assessment.service';
import { questionSelectionService } from '../src/modules/assessments/questionSelection.service';
import { ADMIN_PERMISSIONS } from '../src/modules/auth/auth.permissions';
import { languageSettingsService } from '../src/modules/questions/languageSettings.service';

describe('Additional Question Management Extensions (Translation Activation, Safe Delete/Archive, Flexible Answer Types)', () => {
  beforeEach(() => {
    state.admins.clear();
    state.users.clear();
    state.religionCombinations.clear();
    state.questions.clear();
    state.individualScoringRules = [];
    state.compatibilityScoringRules = [];
    state.systemSettings.clear();
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.assessmentAnswers = [];
    state.answerSelections = [];
    state.assessmentResults.clear();
    state.visibilityPreferences.clear();
    state.auditLogs = [];

    state.admins.set('qa-token', {
      id: '00000000-0000-4000-8000-0000000000c1',
      supabaseAuthId: 'qa-token',
      email: 'qa@pairly.app',
      displayName: 'Question Admin',
      isActive: true,
      role: {
        code: AdminRoleCode.QUESTION_ADMIN,
        rolePermissions: [
          ADMIN_PERMISSIONS.ADMIN_READ,
          ADMIN_PERMISSIONS.QUESTIONS_MANAGE,
        ].map((code) => ({ permission: { code } })),
      },
    });

    state.religionCombinations.set(ReligionCombinationCode.MUSLIM_MUSLIM, {
      id: '00000000-0000-4000-8000-000000000c10',
      code: ReligionCombinationCode.MUSLIM_MUSLIM,
      religionA: Religion.MUSLIM,
      religionB: Religion.MUSLIM,
      questionProportion: new Prisma.Decimal('0'),
      isActive: true,
    });
  });

  it('controls English, Amharic, and Afaan Oromo independently without deleting text or silently falling back', async () => {
    const createRes = await request(app)
      .post('/api/v1/questions')
      .set('Authorization', 'Bearer qa-token')
      .send({
        code: 'LANG_CTRL_Q1',
        answerType: QuestionAnswerType.YES_NO,
        status: QuestionStatus.APPROVED,
        isActive: true,
        translations: [
          { language: 'ENGLISH', text: 'English Text' },
          { language: 'AFAN_OROMO', text: 'Oromo Text' },
          { language: 'AMHARIC', text: 'የአማርኛ ጽሑፍ' },
        ],
        options: [
          {
            optionKey: 'YES',
            displayOrder: 1,
            translations: [
              { language: 'ENGLISH', label: 'Yes' },
              { language: 'AFAN_OROMO', label: 'Eeyyee' },
              { language: 'AMHARIC', label: 'አዎ' },
            ],
          },
          {
            optionKey: 'NO',
            displayOrder: 2,
            translations: [
              { language: 'ENGLISH', label: 'No' },
              { language: 'AFAN_OROMO', label: 'Lakki' },
              { language: 'AMHARIC', label: 'አይ' },
            ],
          },
        ],
        applicabilities: [
          { religionCombinationCode: 'MUSLIM_MUSLIM', isApplicable: true },
        ],
      });
    expect(createRes.status).toBe(201);
    const qId = createRes.body.data.question.id;

    // Deactivate Amharic on this question only (content must remain preserved!)
    const deactTrRes = await request(app)
      .patch(`/api/v1/questions/${qId}/translations/AMHARIC/activation`)
      .set('Authorization', 'Bearer qa-token')
      .send({ isActive: false });
    expect(deactTrRes.status).toBe(200);
    expect(deactTrRes.body.data.translation.isActive).toBe(false);
    expect(deactTrRes.body.data.translation.text).toBe('የአማርኛ ጽሑፍ');

    const mmId = state.religionCombinations.get(
      ReligionCombinationCode.MUSLIM_MUSLIM,
    ).id;

    // English + Afan Oromo still selectable!
    const enSelected = await questionSelectionService.selectRandomStandardQuestions({
      db: mockPrisma,
      religionCombinationId: mmId,
      religionCombinationCode: ReligionCombinationCode.MUSLIM_MUSLIM,
      combinationQuestionProportion: 0,
      questionCount: 1,
      requiredLanguages: [Language.ENGLISH, Language.AFAN_OROMO],
    });
    expect(enSelected).toHaveLength(1);

    // Amharic cannot select this question!
    await expect(
      questionSelectionService.selectRandomStandardQuestions({
        db: mockPrisma,
        religionCombinationId: mmId,
        religionCombinationCode: ReligionCombinationCode.MUSLIM_MUSLIM,
        combinationQuestionProportion: 0,
        questionCount: 1,
        requiredLanguages: [Language.AMHARIC],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Re-activating Amharic restores eligibility cleanly
    const reactTrRes = await request(app)
      .patch(`/api/v1/questions/${qId}/translations/AMHARIC/activation`)
      .set('Authorization', 'Bearer qa-token')
      .send({ isActive: true });
    expect(reactTrRes.status).toBe(200);
    expect(reactTrRes.body.data.translation.isActive).toBe(true);

    // Global language deactivation blocks Amharic selection clearly without English fallback
    const globalDeactRes = await request(app)
      .patch('/api/v1/questions/languages/AMHARIC')
      .set('Authorization', 'Bearer qa-token')
      .send({ isActive: false });
    expect(globalDeactRes.status).toBe(200);
    await expect(
      languageSettingsService.assertLanguageAvailable(Language.AMHARIC, mockPrisma),
    ).rejects.toMatchObject({ statusCode: 409 });

    // Cannot deactivate every language
    await request(app)
      .patch('/api/v1/questions/languages/AFAN_OROMO')
      .set('Authorization', 'Bearer qa-token')
      .send({ isActive: false });
    const lastFail = await request(app)
      .patch('/api/v1/questions/languages/ENGLISH')
      .set('Authorization', 'Bearer qa-token')
      .send({ isActive: false });
    expect(lastFail.status).toBe(400);

    // Completed assessment historical snapshots remain accessible even when Amharic is inactive
    const completedAsmtId = '00000000-0000-4000-8000-00000000a001';
    const partAId = '00000000-0000-4000-8000-00000000p001';
    const partBId = '00000000-0000-4000-8000-00000000p002';
    const userAId = '00000000-0000-4000-8000-00000000u001';
    const userBId = '00000000-0000-4000-8000-00000000u002';
    state.users.set(userAId, {
      id: userAId,
      accountStatus: AccountStatus.ACTIVE,
      preferredLanguage: Language.AMHARIC,
      displayName: 'UserA',
    });
    state.users.set(userBId, {
      id: userBId,
      accountStatus: AccountStatus.ACTIVE,
      preferredLanguage: Language.ENGLISH,
      displayName: 'UserB',
    });
    state.assessments.set(completedAsmtId, {
      id: completedAsmtId,
      status: AssessmentStatus.COMPLETED,
      assessmentType: AssessmentType.PARTNERS,
      deletedAt: null,
    });
    state.participants.push(
      {
        id: partAId,
        assessmentId: completedAsmtId,
        userId: userAId,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.COMPLETED,
        languageSnapshot: Language.AMHARIC,
        deletedAt: null,
      },
      {
        id: partBId,
        assessmentId: completedAsmtId,
        userId: userBId,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.COMPLETED,
        languageSnapshot: Language.ENGLISH,
        deletedAt: null,
      },
    );
    const aqHistId = '00000000-0000-4000-8000-00000000aq01';
    state.assessmentQuestions.push({
      id: aqHistId,
      assessmentId: completedAsmtId,
      sourceType: AssessmentQuestionSource.STANDARD,
      answerType: QuestionAnswerType.YES_NO,
      standardQuestionId: qId,
      displayOrder: 1,
      questionTranslationsSnapshot: {
        ENGLISH: { text: 'English Text', helpText: null },
        AMHARIC: { text: 'የአማርኛ ጽሑፍ', helpText: null },
      },
    });
    state.assessmentAnswers.push({
      id: '00000000-0000-4000-8000-00000000ans1',
      assessmentId: completedAsmtId,
      participantId: partAId,
      assessmentQuestionId: aqHistId,
      selectedOptionKey: 'YES',
      selectedStandardOptionId: createRes.body.data.question.answerOptions[0].id,
      selectedCustomOptionId: null,
      selectedOptionSnapshot: {
        id: createRes.body.data.question.answerOptions[0].id,
        translations: { AMHARIC: { label: 'አዎ' } },
      },
      answeredAt: new Date(),
    });
    const ownHist = await assessmentParticipationService.getOwnAnswers(
      completedAsmtId,
      userAId,
    );
    expect(ownHist[0]!.questionText).toBe('የአማርኛ ጽሑፍ');
    expect(ownHist[0]!.selectedOptionLabel).toBe('አዎ');
  });

  it('permanently deletes unused questions and safely archives referenced questions while preserving snapshots', async () => {
    const makeQ = async (code: string) => {
      const res = await request(app)
        .post('/api/v1/questions')
        .set('Authorization', 'Bearer qa-token')
        .send({
          code,
          answerType: QuestionAnswerType.YES_NO,
          status: QuestionStatus.APPROVED,
          isActive: true,
          translations: [
            { language: 'ENGLISH', text: `${code} EN` },
            { language: 'AFAN_OROMO', text: `${code} OM` },
            { language: 'AMHARIC', text: `${code} AM` },
          ],
          options: [
            {
              optionKey: 'YES',
              displayOrder: 1,
              translations: [
                { language: 'ENGLISH', label: 'Yes' },
                { language: 'AFAN_OROMO', label: 'Eeyyee' },
                { language: 'AMHARIC', label: 'አዎ' },
              ],
            },
            {
              optionKey: 'NO',
              displayOrder: 2,
              translations: [
                { language: 'ENGLISH', label: 'No' },
                { language: 'AFAN_OROMO', label: 'Lakki' },
                { language: 'AMHARIC', label: 'አይ' },
              ],
            },
          ],
          applicabilities: [
            { religionCombinationCode: 'MUSLIM_MUSLIM', isApplicable: true },
          ],
        });
      return res.body.data.question;
    };

    const unusedQ = await makeQ('UNUSED_DEL_Q');
    const usedQ = await makeQ('USED_ARCHIVE_Q');

    // Reference usedQ in an assessment
    state.assessmentQuestions.push({
      id: '00000000-0000-4000-8000-00000000aq99',
      assessmentId: '00000000-0000-4000-8000-00000000a099',
      sourceType: AssessmentQuestionSource.STANDARD,
      standardQuestionId: usedQ.id,
      displayOrder: 1,
      questionTranslationsSnapshot: { ENGLISH: { text: 'Preserved Snapshot' } },
    });

    // Unused question is permanently deleted
    const delUnused = await request(app)
      .delete(`/api/v1/questions/${unusedQ.id}`)
      .set('Authorization', 'Bearer qa-token');
    expect(delUnused.status).toBe(200);
    expect(delUnused.body.data.action).toBe('DELETED');
    expect(state.questions.has(unusedQ.id)).toBe(false);
    expect(
      state.auditLogs.some(
        (l) => l.action === 'QUESTION_DELETED' && l.entityId === unusedQ.id,
      ),
    ).toBe(true);

    // Used question is archived safely, excluded from listQuestions/selection, snapshot preserved
    const delUsed = await request(app)
      .delete(`/api/v1/questions/${usedQ.id}`)
      .set('Authorization', 'Bearer qa-token');
    expect(delUsed.status).toBe(200);
    expect(delUsed.body.data.action).toBe('ARCHIVED');
    expect(state.questions.get(usedQ.id).status).toBe(QuestionStatus.ARCHIVED);
    expect(state.questions.get(usedQ.id).isActive).toBe(false);
    expect(state.questions.get(usedQ.id).isBankEligible).toBe(false);

    const activeList = await request(app)
      .get('/api/v1/questions')
      .set('Authorization', 'Bearer qa-token');
    expect(activeList.body.data.questions).toHaveLength(0);
    expect(state.assessmentQuestions[0]!.questionTranslationsSnapshot).toEqual({
      ENGLISH: { text: 'Preserved Snapshot' },
    });
  });

  it('supports YES_NO, MULTIPLE_CHOICE, MULTIPLE_SELECT, and CUSTOM creation, answering, and admin scoring', async () => {
    // Reject YES_NO with != 2 options
    const badYesNo = await request(app)
      .post('/api/v1/questions')
      .set('Authorization', 'Bearer qa-token')
      .send({
        code: 'BAD_YES_NO',
        answerType: QuestionAnswerType.YES_NO,
        status: QuestionStatus.APPROVED,
        translations: [
          { language: 'ENGLISH', text: 'EN' },
          { language: 'AFAN_OROMO', text: 'OM' },
          { language: 'AMHARIC', text: 'AM' },
        ],
        options: [
          {
            optionKey: 'A',
            displayOrder: 1,
            translations: [
              { language: 'ENGLISH', label: 'A' },
              { language: 'AFAN_OROMO', label: 'A' },
              { language: 'AMHARIC', label: 'ሀ' },
            ],
          },
          {
            optionKey: 'B',
            displayOrder: 2,
            translations: [
              { language: 'ENGLISH', label: 'B' },
              { language: 'AFAN_OROMO', label: 'B' },
              { language: 'AMHARIC', label: 'ለ' },
            ],
          },
          {
            optionKey: 'C',
            displayOrder: 3,
            translations: [
              { language: 'ENGLISH', label: 'C' },
              { language: 'AFAN_OROMO', label: 'C' },
              { language: 'AMHARIC', label: 'ሐ' },
            ],
          },
        ],
      });
    expect(badYesNo.status).toBe(400);

    // Create MULTIPLE_CHOICE & CUSTOM questions cleanly
    const mcRes = await request(app)
      .post('/api/v1/questions')
      .set('Authorization', 'Bearer qa-token')
      .send({
        code: 'MC_3_OPTS',
        answerType: QuestionAnswerType.MULTIPLE_CHOICE,
        status: QuestionStatus.APPROVED,
        translations: [
          { language: 'ENGLISH', text: 'Pick one communication style' },
          { language: 'AFAN_OROMO', text: 'Tokko filadhu' },
          { language: 'AMHARIC', text: 'አንዱን ይምረጡ' },
        ],
        options: [
          {
            optionKey: 'DIRECT',
            displayOrder: 1,
            translations: [
              { language: 'ENGLISH', label: 'Direct' },
              { language: 'AFAN_OROMO', label: 'Kallattii' },
              { language: 'AMHARIC', label: 'ቀጥተኛ' },
            ],
          },
          {
            optionKey: 'CALM',
            displayOrder: 2,
            translations: [
              { language: 'ENGLISH', label: 'Calm' },
              { language: 'AFAN_OROMO', label: 'Tasgabbaaʼaa' },
              { language: 'AMHARIC', label: 'ረጋ ያለ' },
            ],
          },
          {
            optionKey: 'WRITTEN',
            displayOrder: 3,
            translations: [
              { language: 'ENGLISH', label: 'Written' },
              { language: 'AFAN_OROMO', label: 'Barreeffama' },
              { language: 'AMHARIC', label: 'በጽሑፍ' },
            ],
          },
        ],
        applicabilities: [
          { religionCombinationCode: 'MUSLIM_MUSLIM', isApplicable: true },
        ],
      });
    expect(mcRes.status).toBe(201);
    expect(mcRes.body.data.question.answerType).toBe('MULTIPLE_CHOICE');

    // Create MULTIPLE_SELECT with 3 custom trilingual options & scoring rules
    const msRes = await request(app)
      .post('/api/v1/questions')
      .set('Authorization', 'Bearer qa-token')
      .send({
        code: 'MS_VALUES',
        answerType: QuestionAnswerType.MULTIPLE_SELECT,
        status: QuestionStatus.APPROVED,
        translations: [
          { language: 'ENGLISH', text: 'Select top priorities' },
          { language: 'AFAN_OROMO', text: 'Dursawwan filadhu' },
          { language: 'AMHARIC', text: 'ቅድሚያ የሚሰጧቸውን ይምረጡ' },
        ],
        options: [
          {
            optionKey: 'FAITH',
            displayOrder: 1,
            translations: [
              { language: 'ENGLISH', label: 'Faith' },
              { language: 'AFAN_OROMO', label: 'Amantii' },
              { language: 'AMHARIC', label: 'እምነት' },
            ],
          },
          {
            optionKey: 'FAMILY',
            displayOrder: 2,
            translations: [
              { language: 'ENGLISH', label: 'Family' },
              { language: 'AFAN_OROMO', label: 'Maatii' },
              { language: 'AMHARIC', label: 'ቤተሰብ' },
            ],
          },
          {
            optionKey: 'CAREER',
            displayOrder: 3,
            translations: [
              { language: 'ENGLISH', label: 'Career' },
              { language: 'AFAN_OROMO', label: 'Hojii' },
              { language: 'AMHARIC', label: 'ሥራ' },
            ],
          },
        ],
        applicabilities: [
          { religionCombinationCode: 'MUSLIM_MUSLIM', isApplicable: true },
        ],
      });
    expect(msRes.status).toBe(201);
    const msQuestion = msRes.body.data.question;
    const msOpts = msQuestion.answerOptions;
    const mcQuestion = mcRes.body.data.question;
    const mcOpts = mcQuestion.answerOptions;

    // Seed admin scoring rules on MC and MS options
    for (const q of [mcQuestion, msQuestion]) {
      for (const opt of q.answerOptions) {
        state.individualScoringRules.push({
          id: `ind-${opt.id}`,
          questionId: q.id,
          answerOptionId: opt.id,
          points: new Prisma.Decimal(opt.displayOrder === 1 ? '10.00' : '6.00'),
        });
      }
      for (const a of q.answerOptions) {
        for (const b of q.answerOptions) {
          state.compatibilityScoringRules.push({
            id: `cmp-${a.id}-${b.id}`,
            questionId: q.id,
            optionAId: a.id,
            optionBId: b.id,
            religionCombinationId: null,
            compatibilityPoints: new Prisma.Decimal(a.id === b.id ? '10.00' : '4.00'),
            isExactMatch: a.id === b.id,
          });
        }
      }
    }

    const mmId = state.religionCombinations.get(
      ReligionCombinationCode.MUSLIM_MUSLIM,
    ).id;
    const asmtId = '00000000-0000-4000-8000-00000000a555';
    const userAId = '00000000-0000-4000-8000-00000000u551';
    const userBId = '00000000-0000-4000-8000-00000000u552';
    state.users.set(userAId, {
      id: userAId,
      accountStatus: AccountStatus.ACTIVE,
      preferredLanguage: Language.ENGLISH,
      displayName: 'Creator',
    });
    state.users.set(userBId, {
      id: userBId,
      accountStatus: AccountStatus.ACTIVE,
      preferredLanguage: Language.ENGLISH,
      displayName: 'Partner',
    });
    state.assessments.set(asmtId, {
      id: asmtId,
      status: AssessmentStatus.ACTIVE,
      assessmentType: AssessmentType.PARTNERS,
      religionCombinationId: mmId,
      deletedAt: null,
    });
    state.participants.push(
      {
        id: '00000000-0000-4000-8000-00000000p551',
        assessmentId: asmtId,
        userId: userAId,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.ACCEPTED,
        languageSnapshot: Language.ENGLISH,
        completedAt: null,
        deletedAt: null,
      },
      {
        id: '00000000-0000-4000-8000-00000000p552',
        assessmentId: asmtId,
        userId: userBId,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.ACCEPTED,
        languageSnapshot: Language.ENGLISH,
        completedAt: null,
        deletedAt: null,
      },
    );

    await selectAndSnapshotStandardQuestionsInTx(mockPrisma, {
      assessmentId: asmtId,
      religionCombinationId: mmId,
      religionCombinationCode: ReligionCombinationCode.MUSLIM_MUSLIM,
      combinationQuestionProportion: 0,
      questionCount: 2,
      requiredLanguages: [Language.ENGLISH],
      randomFraction: () => 0,
    });

    const promptsRes =
      await assessmentParticipationService.getUnansweredQuestionsForParticipant(
        asmtId,
        userAId,
      );
    const mcAq = promptsRes.questions.find(
      (q) => q.answerType === QuestionAnswerType.MULTIPLE_CHOICE,
    )!;
    const msAq = promptsRes.questions.find(
      (q) => q.answerType === QuestionAnswerType.MULTIPLE_SELECT,
    )!;
    expect(mcAq).toBeTruthy();
    expect(msAq).toBeTruthy();

    // Multiple selection on single-choice MULTIPLE_CHOICE must fail
    await expect(
      assessmentParticipationService.submitAnswers({
        assessmentId: asmtId,
        userId: userAId,
        answers: [
          {
            assessmentQuestionId: mcAq.assessmentQuestionId,
            selectedOptionIds: [mcOpts[0].id, mcOpts[1].id],
          },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Submit valid single-select + multi-select answers from both participants and score
    await assessmentParticipationService.submitAnswers({
      assessmentId: asmtId,
      userId: userAId,
      answers: [
        {
          assessmentQuestionId: mcAq.assessmentQuestionId,
          selectedOptionId: mcOpts[0].id,
        },
        {
          assessmentQuestionId: msAq.assessmentQuestionId,
          selectedOptionIds: [msOpts[0].id, msOpts[1].id],
        },
      ],
    });
    const finalOutcome = await assessmentParticipationService.submitAnswers({
      assessmentId: asmtId,
      userId: userBId,
      answers: [
        {
          assessmentQuestionId: mcAq.assessmentQuestionId,
          selectedOptionId: mcOpts[0].id,
        },
        {
          assessmentQuestionId: msAq.assessmentQuestionId,
          selectedOptionIds: [msOpts[0].id, msOpts[1].id],
        },
      ],
    });

    expect(finalOutcome.assessmentCompleted).toBe(true);
    // Single-choice exact match -> 10 compat; Multi-select 2x2 pairs (2 exact@10 + 2 diff@4)/4 = 7.00 -> total 17.00
    expect(finalOutcome.result?.pairwiseCompatibilityScore).toBe('17.00');
    expect(state.answerSelections.length).toBe(4);
  });
});
