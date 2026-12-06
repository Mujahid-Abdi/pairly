import {
  AccountStatus,
  AdminRoleCode,
  AssessmentQuestionSource,
  AssessmentStatus,
  Gender,
  Language,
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
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `00000000-0000-4000-8000-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    userBlocks: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    questions: new Map<string, any>(),
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    customQuestions: [] as any[],
    customIndividualScoringRules: [] as any[],
    customCompatibilityScoringRules: [] as any[],
    templates: new Map<string, any>(),
    auditLogs: [] as any[],
  };

  function cloneState() {
    return {
      assessments: new Map(state.assessments),
      participants: [...state.participants],
      assessmentQuestions: [...state.assessmentQuestions],
      customQuestions: [...state.customQuestions],
      customIndividualScoringRules: [...state.customIndividualScoringRules],
      customCompatibilityScoringRules: [...state.customCompatibilityScoringRules],
      templates: new Map(state.templates),
      auditLogs: [...state.auditLogs],
      systemSettings: new Map(state.systemSettings),
    };
  }

  function restoreState(snap: ReturnType<typeof cloneState>) {
    state.assessments = snap.assessments;
    state.participants = snap.participants;
    state.assessmentQuestions = snap.assessmentQuestions;
    state.customQuestions = snap.customQuestions;
    state.customIndividualScoringRules = snap.customIndividualScoringRules;
    state.customCompatibilityScoringRules = snap.customCompatibilityScoringRules;
    state.templates = snap.templates;
    state.auditLogs = snap.auditLogs;
    state.systemSettings = snap.systemSettings;
  }

  const getUser = vi.fn();
  const adminFindUnique = vi.fn();

  const db = {
    adminUser: {
      findUnique: adminFindUnique,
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
      findFirst: vi.fn(async ({ where }: any) => {
        const target = where?.telegramUsername?.equals?.toLowerCase();
        if (!target) return null;
        for (const u of state.users.values()) {
          if (
            u.telegramUsername &&
            u.telegramUsername.toLowerCase() === target &&
            u.accountStatus !== AccountStatus.DELETED
          ) {
            return u;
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
          result.push({
            ...q,
            answerOptions: q.answerOptions.filter((o: any) => o.isActive),
            applicabilities: q.applicabilities.filter((a: any) => a.isApplicable),
          });
        }
        return result;
      }),
    },
    assessment: {
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = {
          id: nextUuid(),
          ...data,
          deletedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        state.assessments.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        let combination = null;
        for (const rc of state.religionCombinations.values()) {
          if (rc.id === a.religionCombinationId) combination = rc;
        }
        return {
          ...a,
          religionCombination: combination,
          participants: state.participants
            .filter((p) => p.assessmentId === a.id)
            .sort((x, y) => x.role.localeCompare(y.role)),
          questions: state.assessmentQuestions
            .filter((q) => q.assessmentId === a.id)
            .sort((x, y) => x.displayOrder - y.displayOrder),
        };
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const list = [];
        for (const a of state.assessments.values()) {
          if (a.creatorId === where.creatorId && a.deletedAt === null) {
            let combination = null;
            for (const rc of state.religionCombinations.values()) {
              if (rc.id === a.religionCombinationId) combination = rc;
            }
            list.push({
              ...a,
              religionCombination: combination,
              participants: state.participants.filter((p) => p.assessmentId === a.id),
              questions: state.assessmentQuestions
                .filter((q) => q.assessmentId === a.id)
                .sort((x, y) => x.displayOrder - y.displayOrder),
            });
          }
        }
        return list;
      }),
    },
    assessmentParticipant: {
      create: vi.fn(async ({ data }: any) => {
        const dupUser = state.participants.find(
          (p) => p.assessmentId === data.assessmentId && p.userId === data.userId,
        );
        const dupRole = state.participants.find(
          (p) => p.assessmentId === data.assessmentId && p.role === data.role,
        );
        if (dupUser || dupRole) {
          throw new Error('Duplicate participant constraint');
        }
        const created = { id: nextUuid(), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.participants.push(created);
        return created;
      }),
    },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        if (
          data.standardQuestionId &&
          state.assessmentQuestions.some(
            (q) =>
              q.assessmentId === data.assessmentId &&
              q.standardQuestionId === data.standardQuestionId,
          )
        ) {
          throw new Error('Duplicate standardQuestionId in assessment');
        }
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.assessmentQuestions.push(created);
        return created;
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
          return {
            id: optId,
            customQuestionId: customId,
            displayOrder: opt.displayOrder,
            optionText: opt.optionText,
            translations: optTranslations,
            createdAt: now,
          };
        });
        const translations = (data.translations?.create ?? []).map((tr: any) => ({
          id: nextUuid(),
          customQuestionId: customId,
          language: tr.language,
          text: tr.text,
          createdAt: now,
          updatedAt: now,
        }));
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
          translations,
          createdAt: now,
          updatedAt: now,
        };
        state.customQuestions.push(created);
        return created;
      }),
    },
    customIndividualScoringRule: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date(), updatedAt: new Date() };
        state.customIndividualScoringRules.push(created);
        return created;
      }),
    },
    customCompatibilityScoringRule: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date(), updatedAt: new Date() };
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
        const tpl = {
          id,
          ownerId: data.ownerId,
          name: data.name,
          customQuestions,
          createdAt: now,
        };
        state.templates.set(id, tpl);
        return tpl;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return [...state.templates.values()].filter((t) => t.ownerId === where.ownerId);
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return state.templates.get(where.id) ?? null;
      }),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const tpl = state.templates.get(where.id);
        state.templates.delete(where.id);
        for (const a of state.assessments.values()) {
          if (a.sourceTemplateId === where.id) {
            a.sourceTemplateId = null;
          }
        }
        return tpl;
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
      const snap = cloneState();
      try {
        return await cb(db);
      } catch (err) {
        restoreState(snap);
        throw err;
      }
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
  clearAssessmentDraft,
  handleNewAssessmentCommand,
  handleQuantitySelection,
  handleTemplatesCommand,
  handleUseTemplateAction,
  handleWizardAction,
  handleWizardTextInput,
} from '../src/bot/assessmentWizard';
import { assessmentService } from '../src/modules/assessments/assessment.service';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_AUTH_ID = '22222222-2222-4222-8222-222222222222';
const CREATOR_MALE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const PARTNER_FEMALE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const OTHER_MALE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
const UNDERAGE_FEMALE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';

function mockAdmin(roleCode: AdminRoleCode) {
  mockGetUser.mockResolvedValueOnce({
    data: { user: { id: ADMIN_AUTH_ID } },
    error: null,
  });
  mockAdminFindUnique.mockResolvedValueOnce({
    id: ADMIN_ID,
    supabaseAuthId: ADMIN_AUTH_ID,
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

function seedCombination(
  code: ReligionCombinationCode,
  religionA: Religion,
  religionB: Religion,
  proportion = '100.00',
) {
  const id = store.nextUuid();
  store.state.religionCombinations.set(code, {
    id,
    code,
    religionA,
    religionB,
    questionProportion: new Prisma.Decimal(proportion),
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

function seedStandardQuestion(params: {
  code: string;
  languages: Language[];
  combinationIds: string[];
  proportionWeight?: number;
  importanceWeight?: number;
  status?: QuestionStatus;
  isActive?: boolean;
}) {
  const qId = store.nextUuid();
  const opt1Id = store.nextUuid();
  const opt2Id = store.nextUuid();

  store.state.questions.set(qId, {
    id: qId,
    code: params.code,
    importanceWeight: new Prisma.Decimal(params.importanceWeight ?? 1),
    status: params.status ?? QuestionStatus.APPROVED,
    isActive: params.isActive ?? true,
    version: 1,
    translations: params.languages.map((lang) => ({
      language: lang,
      text: `${params.code} (${lang})`,
      helpText: null,
    })),
    answerOptions: [
      {
        id: opt1Id,
        optionKey: 'YES',
        displayOrder: 1,
        isActive: true,
        translations: params.languages.map((lang) => ({
          language: lang,
          label: `Yes (${lang})`,
        })),
      },
      {
        id: opt2Id,
        optionKey: 'NO',
        displayOrder: 2,
        isActive: true,
        translations: params.languages.map((lang) => ({
          language: lang,
          label: `No (${lang})`,
        })),
      },
    ],
    applicabilities: params.combinationIds.map((rcId) => ({
      religionCombinationId: rcId,
      isApplicable: true,
      proportionWeight:
        params.proportionWeight !== undefined
          ? new Prisma.Decimal(params.proportionWeight)
          : null,
    })),
  });
  return qId;
}

describe('Assessment Creation, Random Question Selection & Templates', () => {
  let mmId: string;
  let ccId: string;
  let mcId: string;

  beforeEach(() => {
    vi.clearAllMocks();
    store.state.users.clear();
    store.state.userBlocks = [];
    store.state.systemSettings.clear();
    store.state.religionCombinations.clear();
    store.state.questions.clear();
    store.state.assessments.clear();
    store.state.participants = [];
    store.state.assessmentQuestions = [];
    store.state.customQuestions = [];
    store.state.customIndividualScoringRules = [];
    store.state.customCompatibilityScoringRules = [];
    store.state.templates.clear();
    store.state.auditLogs = [];
    clearAssessmentDraft(1001n);
    clearAssessmentDraft(1002n);

    mmId = seedCombination(
      ReligionCombinationCode.MUSLIM_MUSLIM,
      Religion.MUSLIM,
      Religion.MUSLIM,
    );
    ccId = seedCombination(
      ReligionCombinationCode.CHRISTIAN_CHRISTIAN,
      Religion.CHRISTIAN,
      Religion.CHRISTIAN,
    );
    mcId = seedCombination(
      ReligionCombinationCode.MUSLIM_CHRISTIAN,
      Religion.MUSLIM,
      Religion.CHRISTIAN,
    );

    store.state.users.set(CREATOR_MALE_ID, {
      id: CREATOR_MALE_ID,
      telegramId: 1001n,
      telegramUsername: 'creator_male',
      displayName: 'Ahmad',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1995-01-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(PARTNER_FEMALE_ID, {
      id: PARTNER_FEMALE_ID,
      telegramId: 1002n,
      telegramUsername: 'partner_female',
      displayName: 'Sara',
      preferredLanguage: Language.AMHARIC,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1998-06-15T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(OTHER_MALE_ID, {
      id: OTHER_MALE_ID,
      telegramId: 1003n,
      telegramUsername: 'other_male',
      displayName: 'Dawit',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-03-10T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(UNDERAGE_FEMALE_ID, {
      id: UNDERAGE_FEMALE_ID,
      telegramId: 1004n,
      telegramUsername: 'young_user',
      displayName: 'Young',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('2015-01-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });

    store.state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
      id: 'setting-qty',
      key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
      value: {
        quantities: [
          { count: 2, isEnabled: true },
          { count: 5, isEnabled: false },
        ],
      },
    });
    store.state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT, {
      id: 'setting-weight',
      key: SystemSettingKey.CUSTOM_QUESTION_DEFAULT_WEIGHT,
      value: { defaultWeight: 1.5 },
    });
    store.state.systemSettings.set(SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES, {
      id: 'setting-custom-scoring',
      key: SystemSettingKey.CUSTOM_QUESTION_SCORING_RULES,
      value: {
        individualPointsByOrder: { '1': 10, '2': 6, '3': 4 },
        exactMatchCompatibilityPoints: 10,
        partialCompatibilityPoints: 4,
      },
    });
  });

  it('requires authentication on /api/v1/assessments and lets SUPER_ADMIN configure settings with audit logs', async () => {
    const unauth = await request(app).post('/api/v1/assessments').send({});
    expect(unauth.status).toBe(401);

    mockAdmin(AdminRoleCode.PAYMENT_ADMIN);
    const forbiddenConfig = await request(app)
      .put('/api/v1/assessments/config/question-quantities')
      .set('Authorization', 'Bearer pay-token')
      .send({ quantities: [{ count: 3, isEnabled: true }] });
    expect(forbiddenConfig.status).toBe(403);

    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    const configRes = await request(app)
      .put('/api/v1/assessments/config/question-quantities')
      .set('Authorization', 'Bearer super-token')
      .send({
        quantities: [
          { count: 2, isEnabled: true },
          { count: 4, isEnabled: true },
        ],
      });
    expect(configRes.status).toBe(200);
    expect(store.state.auditLogs).toHaveLength(1);
    expect(store.state.auditLogs[0].action).toBe('SYSTEM_SETTING_UPDATED');
  });

  it('rejects missing or disabled question quantity configuration without silently picking a count', async () => {
    store.state.systemSettings.delete(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES);

    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
      }),
    ).rejects.toMatchObject({ statusCode: 503 });

    store.state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
      id: 'setting-qty',
      key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
      value: {
        quantities: [
          { count: 2, isEnabled: true },
          { count: 5, isEnabled: false },
        ],
      },
    });

    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 5,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('enforces male-female pairing, distinct participants, and minimum age 18', async () => {
    seedStandardQuestion({
      code: 'Q1',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });
    seedStandardQuestion({
      code: 'Q2',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });

    // Same-gender pairing rejected
    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: OTHER_MALE_ID,
        questionCount: 2,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Under-18 participant rejected
    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: UNDERAGE_FEMALE_ID,
        questionCount: 2,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Self pairing rejected
    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: CREATOR_MALE_ID,
        questionCount: 2,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('determines religion combination from profiles, ignores client combination/weight, and snapshots questions', async () => {
    seedStandardQuestion({
      code: 'Q_MC_1',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
      importanceWeight: 3,
    });
    seedStandardQuestion({
      code: 'Q_MC_2',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
      importanceWeight: 2,
    });

    // Client attempts to pass client-supplied religionCombination or custom weight -> rejected by strict Zod
    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    const badClientInput = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', 'Bearer super-token')
      .send({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
        religionCombinationCode: 'MUSLIM_MUSLIM',
      });
    expect(badClientInput.status).toBe(400);

    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    const badCustomWeight = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', 'Bearer super-token')
      .send({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
        customQuestions: [
          {
            questionText: 'Custom 1',
            weight: 99,
            options: [
              { optionText: 'A', displayOrder: 1 },
              { optionText: 'B', displayOrder: 2 },
            ],
          },
        ],
      });
    expect(badCustomWeight.status).toBe(400);

    // Valid creation via API (complete ENGLISH + AMHARIC translations for custom question & options)
    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    const createRes = await request(app)
      .post('/api/v1/assessments')
      .set('Authorization', 'Bearer super-token')
      .send({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
        customQuestions: [
          {
            sourceLanguage: 'ENGLISH',
            questionText: 'Where do you want to live after marriage?',
            translations: [
              {
                language: 'AMHARIC',
                text: 'ከጋብቻ በኋላ የት መኖር ይፈልጋሉ?',
              },
            ],
            options: [
              {
                optionText: 'Addis Ababa',
                displayOrder: 1,
                translations: [{ language: 'AMHARIC', label: 'አዲስ አበባ' }],
              },
              {
                optionText: 'Adama',
                displayOrder: 2,
                translations: [{ language: 'AMHARIC', label: 'አዳማ' }],
              },
            ],
          },
        ],
      });

    expect(createRes.status).toBe(201);
    const created = createRes.body.data.assessment;
    expect(created.status).toBe(AssessmentStatus.DRAFT);
    expect(created.religionCombinationCode).toBe(ReligionCombinationCode.MUSLIM_CHRISTIAN);
    expect(created.questions).toHaveLength(3);

    const standardQs = created.questions.filter(
      (q: any) => q.sourceType === AssessmentQuestionSource.STANDARD,
    );
    const customQs = created.questions.filter(
      (q: any) => q.sourceType === AssessmentQuestionSource.CUSTOM,
    );
    expect(standardQs).toHaveLength(2);
    expect(new Set(standardQs.map((q: any) => q.standardQuestionId)).size).toBe(2);
    expect(customQs).toHaveLength(1);
    expect(customQs[0].importanceWeightSnapshot).toBe('1.5');
    expect(customQs[0].questionTranslationsSnapshot).toEqual({
      ENGLISH: { text: 'Where do you want to live after marriage?' },
      AMHARIC: { text: 'ከጋብቻ በኋላ የት መኖር ይፈልጋሉ?' },
    });
    expect(customQs[0].answerOptionsSnapshot[0].id).toBeDefined();
    expect(customQs[0].answerOptionsSnapshot[0].translations).toEqual({
      ENGLISH: { label: 'Addis Ababa' },
      AMHARIC: { label: 'አዲስ አበባ' },
    });
    expect(JSON.stringify(created)).not.toContain('1995-01-01');
    expect(JSON.stringify(created)).not.toContain('1998-06-15');
  });

  it('respects missing translation filtering, insufficient eligible questions, and religion proportions', async () => {
    // Configure MUSLIM_CHRISTIAN proportion to 50% specific / 50% universal for 4 questions
    store.state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
      id: 'setting-qty',
      key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
      value: { quantities: [{ count: 4, isEnabled: true }] },
    });
    store.state.religionCombinations.get(
      ReligionCombinationCode.MUSLIM_CHRISTIAN,
    ).questionProportion = new Prisma.Decimal('50.00');

    // Missing AMHARIC translation -> must NEVER be selected
    seedStandardQuestion({
      code: 'Q_NO_AM',
      languages: [Language.ENGLISH],
      combinationIds: [mcId],
    });

    // Only 3 translated questions right now, requesting 4 -> must fail, never return fewer!
    seedStandardQuestion({
      code: 'Q_SPEC_1',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId],
    });
    seedStandardQuestion({
      code: 'Q_SPEC_2',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId],
    });
    seedStandardQuestion({
      code: 'Q_UNIV_1',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });

    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 4,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Add second universal translated question -> now 2 specific + 2 universal = 4
    seedStandardQuestion({
      code: 'Q_UNIV_2',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });

    const result = await assessmentService.createAssessment({
      creatorUserId: CREATOR_MALE_ID,
      partnerUserId: PARTNER_FEMALE_ID,
      questionCount: 4,
    });

    expect(result.questions).toHaveLength(4);
    const selectedIds = new Set(result.questions.map((q) => q.standardQuestionId));
    expect(selectedIds.size).toBe(4);
    // Verify 50% proportion selected both specific questions and both universal questions
    const selectedCodes = result.questions.map(
      (q) => store.state.questions.get(q.standardQuestionId!)?.code,
    );
    expect(selectedCodes).toContain('Q_SPEC_1');
    expect(selectedCodes).toContain('Q_SPEC_2');
    expect(selectedCodes).toContain('Q_UNIV_1');
    expect(selectedCodes).toContain('Q_UNIV_2');
    expect(selectedCodes).not.toContain('Q_NO_AM');
    for (const q of result.questions) {
      expect(q.questionTranslationsSnapshot).toHaveProperty('ENGLISH');
      expect(q.questionTranslationsSnapshot).toHaveProperty('AMHARIC');
    }
  });

  it('enforces maximum of three custom questions and rolls back transaction on failure', async () => {
    seedStandardQuestion({
      code: 'Q1',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });
    seedStandardQuestion({
      code: 'Q2',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });

    const makeCustom = (i: number) => ({
      sourceLanguage: Language.ENGLISH,
      questionText: `Custom Q ${i}`,
      translations: [{ language: Language.AMHARIC, text: `የግል ጥያቄ ${i}` }],
      options: [
        {
          optionText: 'Opt A',
          displayOrder: 1,
          translations: [{ language: Language.AMHARIC, label: 'ሀ' }],
        },
        {
          optionText: 'Opt B',
          displayOrder: 2,
          translations: [{ language: Language.AMHARIC, label: 'ለ' }],
        },
      ],
    });

    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
        customQuestions: [makeCustom(1), makeCustom(2), makeCustom(3), makeCustom(4)],
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Simulate mid-transaction failure after Assessment/Participants were created -> full rollback
    mockPrisma.customQuestion.create.mockRejectedValueOnce(new Error('DB write error'));
    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
        customQuestions: [makeCustom(1)],
      }),
    ).rejects.toThrow('DB write error');

    expect(store.state.assessments.size).toBe(0);
    expect(store.state.participants).toHaveLength(0);
    expect(store.state.assessmentQuestions).toHaveLength(0);
  });

  it('supports templates with ownership protection, fresh selection on reuse, and data isolation', async () => {
    for (let i = 1; i <= 4; i++) {
      seedStandardQuestion({
        code: `Q_${i}`,
        languages: [Language.ENGLISH, Language.AMHARIC],
        combinationIds: [mcId, mmId, ccId],
      });
    }

    const template = await assessmentService.createTemplate({
      ownerUserId: CREATOR_MALE_ID,
      name: 'Family & Finance Priorities',
      customQuestions: [
        {
          sourceLanguage: Language.ENGLISH,
          questionText: 'How should we handle monthly savings?',
          translations: [
            { language: Language.AMHARIC, text: 'ወርሃዊ ቁጠባን እንዴት እንያዝ?' },
          ],
          options: [
            {
              optionText: 'Joint account',
              displayOrder: 1,
              translations: [{ language: Language.AMHARIC, label: 'የጋራ ሂሳብ' }],
            },
            {
              optionText: 'Separate accounts',
              displayOrder: 2,
              translations: [{ language: Language.AMHARIC, label: 'የተለያየ ሂሳብ' }],
            },
          ],
        },
      ],
    });

    const ownerList = await assessmentService.listTemplatesByOwner(CREATOR_MALE_ID);
    expect(ownerList).toHaveLength(1);
    expect(await assessmentService.listTemplatesByOwner(PARTNER_FEMALE_ID)).toHaveLength(0);

    // Other user cannot read, delete, or use template
    await expect(
      assessmentService.getTemplateById(PARTNER_FEMALE_ID, template.id),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assessmentService.deleteTemplate(PARTNER_FEMALE_ID, template.id),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Reuse template twice for the same pair -> 2 completely isolated assessments with fresh selection
    const firstAssessment = await assessmentService.createAssessmentFromTemplate(
      {
        ownerUserId: CREATOR_MALE_ID,
        templateId: template.id,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
      },
      () => 0,
    );
    const secondAssessment = await assessmentService.createAssessmentFromTemplate(
      {
        ownerUserId: CREATOR_MALE_ID,
        templateId: template.id,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
      },
      () => 0.999,
    );

    expect(firstAssessment.id).not.toBe(secondAssessment.id);
    expect(firstAssessment.sourceTemplateId).toBe(template.id);
    expect(secondAssessment.sourceTemplateId).toBe(template.id);

    const firstStdIds = firstAssessment.questions
      .filter((q) => q.sourceType === 'STANDARD')
      .map((q) => q.standardQuestionId);
    const secondStdIds = secondAssessment.questions
      .filter((q) => q.sourceType === 'STANDARD')
      .map((q) => q.standardQuestionId);
    expect(firstStdIds).not.toEqual(secondStdIds);

    // Deleting template must NOT delete assessments created from it, and snapshots remain intact
    await assessmentService.deleteTemplate(CREATOR_MALE_ID, template.id);
    const reloaded = await assessmentService.getAssessmentById(firstAssessment.id);
    expect(reloaded.id).toBe(firstAssessment.id);
    expect(reloaded.sourceTemplateId).toBeNull();
    const reloadedCustom = reloaded.questions.find(
      (q) => q.sourceType === AssessmentQuestionSource.CUSTOM,
    );
    expect(reloadedCustom?.questionTranslationsSnapshot).toEqual({
      ENGLISH: { text: 'How should we handle monthly savings?' },
      AMHARIC: { text: 'ወርሃዊ ቁጠባን እንዴት እንያዝ?' },
    });
  });

  it('enforces custom question and answer-option translation completeness for same and different participant languages', async () => {
    const ENGLISH_FEMALE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
    const OROMO_FEMALE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6';

    store.state.users.set(ENGLISH_FEMALE_ID, {
      id: ENGLISH_FEMALE_ID,
      telegramId: 1005n,
      telegramUsername: 'en_female',
      displayName: 'Helen',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1997-04-04T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });
    store.state.users.set(OROMO_FEMALE_ID, {
      id: OROMO_FEMALE_ID,
      telegramId: 1006n,
      telegramUsername: 'om_female',
      displayName: 'Biftu',
      preferredLanguage: Language.AFAN_OROMO,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1997-04-04T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
    });

    seedStandardQuestion({
      code: 'Q_ALL_1',
      languages: [Language.ENGLISH, Language.AMHARIC, Language.AFAN_OROMO],
      combinationIds: [mcId, mmId, ccId],
    });
    seedStandardQuestion({
      code: 'Q_ALL_2',
      languages: [Language.ENGLISH, Language.AMHARIC, Language.AFAN_OROMO],
      combinationIds: [mcId, mmId, ccId],
    });

    // 1. Same-language participants (ENGLISH + ENGLISH): only one translation required
    const sameLangAssessment = await assessmentService.createAssessment({
      creatorUserId: CREATOR_MALE_ID,
      partnerUserId: ENGLISH_FEMALE_ID,
      questionCount: 2,
      customQuestions: [
        {
          sourceLanguage: Language.ENGLISH,
          questionText: 'Do you prefer living near family?',
          options: [
            { optionText: 'Yes', displayOrder: 1 },
            { optionText: 'No', displayOrder: 2 },
          ],
        },
      ],
    });
    expect(sameLangAssessment.questions).toHaveLength(3);

    // 2. Different-language participants (ENGLISH + AMHARIC): missing custom question AMHARIC translation rejected
    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
        customQuestions: [
          {
            sourceLanguage: Language.ENGLISH,
            questionText: 'Missing Amharic question',
            options: [
              {
                optionText: 'Yes',
                displayOrder: 1,
                translations: [{ language: Language.AMHARIC, label: 'አዎ' }],
              },
              {
                optionText: 'No',
                displayOrder: 2,
                translations: [{ language: Language.AMHARIC, label: 'አይ' }],
              },
            ],
          },
        ],
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/Custom question #1.*missing.*AMHARIC/i),
    });

    // 3. Different-language participants (ENGLISH + AMHARIC): missing custom answer-option AMHARIC translation rejected
    await expect(
      assessmentService.createAssessment({
        creatorUserId: CREATOR_MALE_ID,
        partnerUserId: PARTNER_FEMALE_ID,
        questionCount: 2,
        customQuestions: [
          {
            sourceLanguage: Language.ENGLISH,
            questionText: 'Has question translation',
            translations: [{ language: Language.AMHARIC, text: 'ጥያቄ አለ' }],
            options: [
              {
                optionText: 'Yes',
                displayOrder: 1,
                translations: [{ language: Language.AMHARIC, label: 'አዎ' }],
              },
              {
                optionText: 'No',
                displayOrder: 2,
                // Missing AMHARIC label on option #2
              },
            ],
          },
        ],
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/Custom question #1, answer option #2.*AMHARIC/i),
    });

    // 4. Template created with ENGLISH + AMHARIC translations
    const bilingualTemplate = await assessmentService.createTemplate({
      ownerUserId: CREATOR_MALE_ID,
      name: 'Bilingual Template',
      customQuestions: [
        {
          sourceLanguage: Language.ENGLISH,
          questionText: 'How often do you visit parents?',
          translations: [
            { language: Language.AMHARIC, text: 'ወላጆችን በምን ያህል ጊዜ ይጎበኛሉ?' },
          ],
          options: [
            {
              optionText: 'Weekly',
              displayOrder: 1,
              translations: [{ language: Language.AMHARIC, label: 'በየሳምንቱ' }],
            },
            {
              optionText: 'Monthly',
              displayOrder: 2,
              translations: [{ language: Language.AMHARIC, label: 'በየወሩ' }],
            },
          ],
        },
      ],
    });

    // Compatible partner (AMHARIC) succeeds
    const fromTemplateOk = await assessmentService.createAssessmentFromTemplate({
      ownerUserId: CREATOR_MALE_ID,
      templateId: bilingualTemplate.id,
      partnerUserId: PARTNER_FEMALE_ID,
      questionCount: 2,
    });
    expect(fromTemplateOk.questions).toHaveLength(3);

    // Incompatible partner (AFAN_OROMO missing from template) rejected cleanly
    await expect(
      assessmentService.createAssessmentFromTemplate({
        ownerUserId: CREATOR_MALE_ID,
        templateId: bilingualTemplate.id,
        partnerUserId: OROMO_FEMALE_ID,
        questionCount: 2,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(/Custom question #1.*AFAN_OROMO/i),
    });
  });

  it('runs Telegram assessment creation wizard including custom questions and unknown username errors', async () => {
    seedStandardQuestion({
      code: 'Q_BOT_1',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });
    seedStandardQuestion({
      code: 'Q_BOT_2',
      languages: [Language.ENGLISH, Language.AMHARIC],
      combinationIds: [mcId, mmId, ccId],
    });

    const replies: string[] = [];
    const ctx = {
      from: { id: 1001, is_bot: false, username: 'creator_male' },
      reply: vi.fn(async (text: string) => {
        replies.push(text);
        return {};
      }),
    } as unknown as Context;

    await handleNewAssessmentCommand(ctx, 1001n);
    expect(replies.at(-1)).toContain('Telegram username');

    // Unknown username yields localized error
    await handleWizardTextInput(ctx, 1001n, '@does_not_exist');
    expect(replies.at(-1)).toContain('No registered Pairly user');

    // Same-gender partner rejected cleanly
    await handleWizardTextInput(ctx, 1001n, '@other_male');
    expect(replies.at(-1)).toContain('male-female pairings');

    // Valid eligible female partner
    await handleWizardTextInput(ctx, 1001n, '@partner_female');
    expect(replies.at(-1)).toContain('how many standard questions');

    await handleQuantitySelection(ctx, 1001n, 2);
    expect(replies.at(-1)).toContain('Selected standard questions: 2');

    await handleWizardAction(ctx, 1001n, 'add_custom');
    await handleWizardTextInput(ctx, 1001n, 'Do you enjoy traveling?');
    // Partner speaks AMHARIC, so wizard prompts for AMHARIC custom question translation
    expect(replies.at(-1)).toContain('አማርኛ');
    await handleWizardTextInput(ctx, 1001n, 'መጓዝ ያስደስትዎታል?');
    await handleWizardTextInput(ctx, 1001n, 'Yes, Occasionally, No');
    // Wizard prompts for AMHARIC answer option translations
    expect(replies.at(-1)).toContain('3 answer option translations');
    await handleWizardTextInput(ctx, 1001n, 'አዎ, አልፎ አልፎ, አይ');

    await handleWizardAction(ctx, 1001n, 'save_tpl_create');
    await handleWizardTextInput(ctx, 1001n, 'Travel Template');

    expect(replies.at(-1)).toContain('Assessment draft created!');
    expect(replies.at(-1)).toContain('Standard questions: 2');
    expect(replies.at(-1)).toContain('Custom questions: 1');
    expect(store.state.templates.size).toBe(1);

    // /templates lists saved template and allows reuse
    await handleTemplatesCommand(ctx, 1001n);
    const tplId = [...store.state.templates.keys()][0]!;
    await handleUseTemplateAction(ctx, 1001n, tplId);
    expect(replies.at(-1)).toContain('Telegram username');
  });

  it('documents /api/v1/assessments endpoints in Swagger/OpenAPI spec', async () => {
    const response = await request(app).get('/api/docs.json');

    expect(response.status).toBe(200);
    expect(response.body.paths).toHaveProperty('/api/v1/assessments');
    expect(response.body.paths).toHaveProperty('/api/v1/assessments/templates');
    expect(response.body.paths).toHaveProperty(
      '/api/v1/assessments/config/question-quantities',
    );
  });
});
