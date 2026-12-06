import {
  AdminRoleCode,
  Language,
  Prisma,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetUser,
  mockAdminFindUnique,
  mockQuestionFindUnique,
  mockQuestionFindMany,
  mockQuestionCreate,
  mockQuestionUpdate,
  mockQuestionTranslationFindUnique,
  mockQuestionTranslationCreate,
  mockQuestionTranslationUpdate,
  mockAnswerOptionFindFirst,
  mockAnswerOptionFindUnique,
  mockAnswerOptionCreate,
  mockAnswerOptionUpdate,
  mockAnswerOptionDelete,
  mockAnswerOptionTranslationFindUnique,
  mockAnswerOptionTranslationCreate,
  mockAnswerOptionTranslationUpdate,
  mockReligionCombinationFindUnique,
  mockReligionCombinationFindMany,
  mockReligionCombinationUpdate,
  mockApplicabilityFindUnique,
  mockApplicabilityFindMany,
  mockApplicabilityCreate,
  mockApplicabilityUpdate,
  mockAssessmentAnswerCount,
  mockIndivRuleCount,
  mockCompatRuleCount,
  mockAuditLogCreate,
  mockTransaction,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockAdminFindUnique: vi.fn(),
  mockQuestionFindUnique: vi.fn(),
  mockQuestionFindMany: vi.fn(),
  mockQuestionCreate: vi.fn(),
  mockQuestionUpdate: vi.fn(),
  mockQuestionTranslationFindUnique: vi.fn(),
  mockQuestionTranslationCreate: vi.fn(),
  mockQuestionTranslationUpdate: vi.fn(),
  mockAnswerOptionFindFirst: vi.fn(),
  mockAnswerOptionFindUnique: vi.fn(),
  mockAnswerOptionCreate: vi.fn(),
  mockAnswerOptionUpdate: vi.fn(),
  mockAnswerOptionDelete: vi.fn(),
  mockAnswerOptionTranslationFindUnique: vi.fn(),
  mockAnswerOptionTranslationCreate: vi.fn(),
  mockAnswerOptionTranslationUpdate: vi.fn(),
  mockReligionCombinationFindUnique: vi.fn(),
  mockReligionCombinationFindMany: vi.fn(),
  mockReligionCombinationUpdate: vi.fn(),
  mockApplicabilityFindUnique: vi.fn(),
  mockApplicabilityFindMany: vi.fn(),
  mockApplicabilityCreate: vi.fn(),
  mockApplicabilityUpdate: vi.fn(),
  mockAssessmentAnswerCount: vi.fn(),
  mockIndivRuleCount: vi.fn(),
  mockCompatRuleCount: vi.fn(),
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
    },
    question: {
      findUnique: mockQuestionFindUnique,
      findMany: mockQuestionFindMany,
      create: mockQuestionCreate,
      update: mockQuestionUpdate,
    },
    questionTranslation: {
      findUnique: mockQuestionTranslationFindUnique,
      create: mockQuestionTranslationCreate,
      update: mockQuestionTranslationUpdate,
    },
    answerOption: {
      findFirst: mockAnswerOptionFindFirst,
      findUnique: mockAnswerOptionFindUnique,
      create: mockAnswerOptionCreate,
      update: mockAnswerOptionUpdate,
      delete: mockAnswerOptionDelete,
    },
    answerOptionTranslation: {
      findUnique: mockAnswerOptionTranslationFindUnique,
      create: mockAnswerOptionTranslationCreate,
      update: mockAnswerOptionTranslationUpdate,
    },
    religionCombination: {
      findUnique: mockReligionCombinationFindUnique,
      findMany: mockReligionCombinationFindMany,
      update: mockReligionCombinationUpdate,
    },
    questionApplicability: {
      findUnique: mockApplicabilityFindUnique,
      findMany: mockApplicabilityFindMany,
      create: mockApplicabilityCreate,
      update: mockApplicabilityUpdate,
    },
    assessmentAnswer: {
      count: mockAssessmentAnswerCount,
    },
    individualScoringRule: {
      count: mockIndivRuleCount,
    },
    compatibilityScoringRule: {
      count: mockCompatRuleCount,
    },
    adminAuditLog: {
      create: mockAuditLogCreate,
    },
    $transaction: mockTransaction,
  },
  disconnectDatabase: vi.fn(),
}));

import { app } from '../src/app';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_AUTH_ID = '22222222-2222-4222-8222-222222222222';
const QUESTION_ID = '33333333-3333-4333-8333-333333333333';
const OPTION_ID = '44444444-4444-4444-8444-444444444444';
const COMBINATION_ID = '55555555-5555-4555-8555-555555555555';
const TRANS_ID = '66666666-6666-4666-8666-666666666666';
const APPLICABILITY_ID = '77777777-7777-4777-8777-777777777777';

function mockAdmin(roleCode: AdminRoleCode, extraPermissions: string[] = []) {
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
      rolePermissions: extraPermissions.map((code) => ({ permission: { code } })),
    },
  });
}

function makeQuestionRecord(overrides: Record<string, unknown> = {}) {
  const now = new Date('2026-12-03T10:00:00.000Z');
  return {
    id: QUESTION_ID,
    code: 'Q_FAMILY_VALUES',
    importanceWeight: new Prisma.Decimal('2.00'),
    status: QuestionStatus.DRAFT,
    isActive: true,
    version: 1,
    createdByAdminId: ADMIN_ID,
    createdAt: now,
    updatedAt: now,
    translations: [
      {
        id: TRANS_ID,
        questionId: QUESTION_ID,
        language: Language.ENGLISH,
        text: 'How do you approach family decision-making?',
        helpText: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    answerOptions: [
      {
        id: OPTION_ID,
        questionId: QUESTION_ID,
        optionKey: 'JOINT',
        displayOrder: 1,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        translations: [
          {
            id: 'opt-tr-1',
            answerOptionId: OPTION_ID,
            language: Language.ENGLISH,
            label: 'Joint discussion',
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
    ],
    applicabilities: [
      {
        id: APPLICABILITY_ID,
        questionId: QUESTION_ID,
        religionCombinationId: COMBINATION_ID,
        isApplicable: true,
        proportionWeight: new Prisma.Decimal('50.00'),
        createdAt: now,
        updatedAt: now,
        religionCombination: {
          id: COMBINATION_ID,
          code: ReligionCombinationCode.MUSLIM_MUSLIM,
        },
      },
    ],
    ...overrides,
  };
}

describe('Question Bank Management Module', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        question: {
          findUnique: mockQuestionFindUnique,
          create: mockQuestionCreate,
          update: mockQuestionUpdate,
        },
        questionTranslation: {
          findUnique: mockQuestionTranslationFindUnique,
          create: mockQuestionTranslationCreate,
          update: mockQuestionTranslationUpdate,
        },
        answerOption: {
          findFirst: mockAnswerOptionFindFirst,
          findUnique: mockAnswerOptionFindUnique,
          create: mockAnswerOptionCreate,
          update: mockAnswerOptionUpdate,
          delete: mockAnswerOptionDelete,
        },
        answerOptionTranslation: {
          findUnique: mockAnswerOptionTranslationFindUnique,
          create: mockAnswerOptionTranslationCreate,
          update: mockAnswerOptionTranslationUpdate,
        },
        religionCombination: {
          findUnique: mockReligionCombinationFindUnique,
          findMany: mockReligionCombinationFindMany,
          update: mockReligionCombinationUpdate,
        },
        questionApplicability: {
          findUnique: mockApplicabilityFindUnique,
          create: mockApplicabilityCreate,
          update: mockApplicabilityUpdate,
        },
        assessmentAnswer: {
          count: mockAssessmentAnswerCount,
        },
        individualScoringRule: {
          count: mockIndivRuleCount,
        },
        compatibilityScoringRule: {
          count: mockCompatRuleCount,
        },
        adminAuditLog: {
          create: mockAuditLogCreate,
        },
      }),
    );
  });

  it('rejects unauthenticated requests and unauthorized admin roles', async () => {
    const unauthRes = await request(app).get('/api/v1/questions');
    expect(unauthRes.status).toBe(401);

    for (const role of [
      AdminRoleCode.MODERATOR,
      AdminRoleCode.SCORING_ADMIN,
      AdminRoleCode.PAYMENT_ADMIN,
    ]) {
      mockAdmin(role);
      const forbiddenRes = await request(app)
        .get('/api/v1/questions')
        .set('Authorization', 'Bearer role-token');
      expect(forbiddenRes.status).toBe(403);
    }

    // Explicitly permitted via AdminRolePermission is allowed
    mockAdmin(AdminRoleCode.MODERATOR, ['questions:manage']);
    mockQuestionFindMany.mockResolvedValueOnce([]);
    const permittedRes = await request(app)
      .get('/api/v1/questions')
      .set('Authorization', 'Bearer permitted-token');
    expect(permittedRes.status).toBe(200);
  });

  it('allows QUESTION_ADMIN and SUPER_ADMIN to create and retrieve questions with audit logs', async () => {
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(null);
    mockReligionCombinationFindMany.mockResolvedValueOnce([
      { id: COMBINATION_ID, code: ReligionCombinationCode.MUSLIM_MUSLIM },
    ]);
    const record = makeQuestionRecord();
    mockQuestionCreate.mockResolvedValueOnce(record);
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-q-1' });

    const createRes = await request(app)
      .post('/api/v1/questions')
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        code: 'Q_FAMILY_VALUES',
        importanceWeight: 2,
        translations: [
          {
            language: 'ENGLISH',
            text: 'How do you approach family decision-making?',
          },
        ],
        options: [
          {
            optionKey: 'JOINT',
            displayOrder: 1,
            translations: [{ language: 'ENGLISH', label: 'Joint discussion' }],
          },
        ],
        applicabilities: [
          {
            religionCombinationCode: 'MUSLIM_MUSLIM',
            isApplicable: true,
            proportionWeight: 50,
          },
        ],
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.question.id).toBe(QUESTION_ID);
    expect(createRes.body.data.question.translations).toHaveLength(1);
    expect(createRes.body.data.question.answerOptions).toHaveLength(1);
    expect(createRes.body.data.question.applicabilities[0].religionCombinationCode).toBe(
      'MUSLIM_MUSLIM',
    );
    expect(mockAuditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          adminUserId: ADMIN_ID,
          action: 'QUESTION_CREATED',
          entityType: 'Question',
          entityId: QUESTION_ID,
        }),
      }),
    );

    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(record);
    const getRes = await request(app)
      .get(`/api/v1/questions/${QUESTION_ID}`)
      .set('Authorization', 'Bearer super-token');

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.question.code).toBe('Q_FAMILY_VALUES');
  });

  it('updates question metadata and activates/deactivates questions with audit logging', async () => {
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(makeQuestionRecord());
    mockQuestionUpdate.mockResolvedValueOnce(
      makeQuestionRecord({
        importanceWeight: new Prisma.Decimal('3.50'),
        status: QuestionStatus.APPROVED,
        version: 2,
      }),
    );
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-q-2' });

    const updateRes = await request(app)
      .patch(`/api/v1/questions/${QUESTION_ID}`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        importanceWeight: 3.5,
        status: 'APPROVED',
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.question.importanceWeight).toBe('3.5');
    expect(updateRes.body.data.question.status).toBe('APPROVED');

    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(makeQuestionRecord({ isActive: true }));
    mockQuestionUpdate.mockResolvedValueOnce(makeQuestionRecord({ isActive: false }));
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-q-3' });

    const deactivateRes = await request(app)
      .patch(`/api/v1/questions/${QUESTION_ID}/activation`)
      .set('Authorization', 'Bearer super-token')
      .send({ isActive: false });

    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.question.isActive).toBe(false);
    expect(mockAuditLogCreate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'QUESTION_DEACTIVATED',
          entityId: QUESTION_ID,
        }),
      }),
    );
  });

  it('manages answer options and refuses hard deletion when referenced by assessments or scoring', async () => {
    // Add option
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(makeQuestionRecord());
    mockAnswerOptionFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const now = new Date();
    mockAnswerOptionCreate.mockResolvedValueOnce({
      id: OPTION_ID,
      questionId: QUESTION_ID,
      optionKey: 'INDEPENDENT',
      displayOrder: 2,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      translations: [],
    });
    mockQuestionUpdate.mockResolvedValueOnce(makeQuestionRecord());
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-opt-1' });

    const addRes = await request(app)
      .post(`/api/v1/questions/${QUESTION_ID}/options`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        optionKey: 'INDEPENDENT',
        displayOrder: 2,
      });
    expect(addRes.status).toBe(201);

    // Update option
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockAnswerOptionFindFirst.mockResolvedValueOnce({
      id: OPTION_ID,
      questionId: QUESTION_ID,
      optionKey: 'INDEPENDENT',
      displayOrder: 2,
      isActive: true,
    });
    mockAnswerOptionUpdate.mockResolvedValueOnce({
      id: OPTION_ID,
      questionId: QUESTION_ID,
      optionKey: 'INDEPENDENT',
      displayOrder: 2,
      isActive: false,
      createdAt: now,
      updatedAt: now,
      translations: [],
    });
    mockQuestionUpdate.mockResolvedValueOnce(makeQuestionRecord());
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-opt-2' });

    const updateOptRes = await request(app)
      .patch(`/api/v1/questions/${QUESTION_ID}/options/${OPTION_ID}`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({ isActive: false });
    expect(updateOptRes.status).toBe(200);
    expect(updateOptRes.body.data.option.isActive).toBe(false);

    // Unsafe delete when referenced -> 409
    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    mockAnswerOptionFindFirst.mockResolvedValueOnce({
      id: OPTION_ID,
      questionId: QUESTION_ID,
      optionKey: 'INDEPENDENT',
    });
    mockAssessmentAnswerCount.mockResolvedValueOnce(1);
    mockIndivRuleCount.mockResolvedValueOnce(0);
    mockCompatRuleCount.mockResolvedValueOnce(0);

    const blockedDeleteRes = await request(app)
      .delete(`/api/v1/questions/${QUESTION_ID}/options/${OPTION_ID}`)
      .set('Authorization', 'Bearer super-token');
    expect(blockedDeleteRes.status).toBe(409);
    expect(mockAnswerOptionDelete).not.toHaveBeenCalled();

    // Safe delete when unreferenced -> 200
    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    mockAnswerOptionFindFirst.mockResolvedValueOnce({
      id: OPTION_ID,
      questionId: QUESTION_ID,
      optionKey: 'INDEPENDENT',
    });
    mockAssessmentAnswerCount.mockResolvedValueOnce(0);
    mockIndivRuleCount.mockResolvedValueOnce(0);
    mockCompatRuleCount.mockResolvedValueOnce(0);
    mockAnswerOptionDelete.mockResolvedValueOnce({ id: OPTION_ID });
    mockQuestionUpdate.mockResolvedValueOnce(makeQuestionRecord());
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-opt-3' });

    const safeDeleteRes = await request(app)
      .delete(`/api/v1/questions/${QUESTION_ID}/options/${OPTION_ID}`)
      .set('Authorization', 'Bearer super-token');
    expect(safeDeleteRes.status).toBe(200);
    expect(safeDeleteRes.body.data.deletedId).toBe(OPTION_ID);
  });

  it('creates and updates translations while rejecting duplicates and invalid languages', async () => {
    const now = new Date();

    // Invalid language rejected
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    const invalidLangRes = await request(app)
      .post(`/api/v1/questions/${QUESTION_ID}/translations`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        language: 'SPANISH',
        text: 'Pregunta',
      });
    expect(invalidLangRes.status).toBe(400);

    // Create translation
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(makeQuestionRecord());
    mockQuestionTranslationFindUnique.mockResolvedValueOnce(null);
    mockQuestionTranslationCreate.mockResolvedValueOnce({
      id: TRANS_ID,
      questionId: QUESTION_ID,
      language: Language.AMHARIC,
      text: 'የቤተሰብ ውሳኔን እንዴት ትወስናላችሁ?',
      helpText: null,
      createdAt: now,
      updatedAt: now,
    });
    mockQuestionUpdate.mockResolvedValueOnce(makeQuestionRecord());
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-tr-1' });

    const createTrRes = await request(app)
      .post(`/api/v1/questions/${QUESTION_ID}/translations`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        language: 'AMHARIC',
        text: 'የቤተሰብ ውሳኔን እንዴት ትወስናላችሁ?',
      });
    expect(createTrRes.status).toBe(201);
    expect(createTrRes.body.data.translation.language).toBe('AMHARIC');

    // Duplicate translation rejected with 409
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(makeQuestionRecord());
    mockQuestionTranslationFindUnique.mockResolvedValueOnce({ id: TRANS_ID });

    const dupTrRes = await request(app)
      .post(`/api/v1/questions/${QUESTION_ID}/translations`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        language: 'AMHARIC',
        text: 'Duplicate',
      });
    expect(dupTrRes.status).toBe(409);

    // Update translation
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockQuestionTranslationFindUnique.mockResolvedValueOnce({ id: TRANS_ID });
    mockQuestionTranslationUpdate.mockResolvedValueOnce({
      id: TRANS_ID,
      questionId: QUESTION_ID,
      language: Language.AFAN_OROMO,
      text: 'Murtoo maatii akkamitti murteessitu?',
      helpText: null,
      createdAt: now,
      updatedAt: now,
    });
    mockQuestionUpdate.mockResolvedValueOnce(makeQuestionRecord());
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-tr-2' });

    const updateTrRes = await request(app)
      .patch(`/api/v1/questions/${QUESTION_ID}/translations/AFAN_OROMO`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        text: 'Murtoo maatii akkamitti murteessitu?',
      });
    expect(updateTrRes.status).toBe(200);
    expect(updateTrRes.body.data.translation.language).toBe('AFAN_OROMO');
  });

  it('manages religion applicability and proportions while rejecting invalid proportions and duplicates', async () => {
    const now = new Date();

    // Invalid religion proportion (> 100 or < 0)
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    const badComboProp = await request(app)
      .patch('/api/v1/questions/religion-combinations/MUSLIM_CHRISTIAN')
      .set('Authorization', 'Bearer q-admin-token')
      .send({ questionProportion: 150 });
    expect(badComboProp.status).toBe(400);

    // Valid religion proportion update
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockReligionCombinationFindUnique.mockResolvedValueOnce({
      id: COMBINATION_ID,
      code: ReligionCombinationCode.MUSLIM_CHRISTIAN,
      religionA: Religion.MUSLIM,
      religionB: Religion.CHRISTIAN,
      questionProportion: new Prisma.Decimal('100.00'),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    mockReligionCombinationUpdate.mockResolvedValueOnce({
      id: COMBINATION_ID,
      code: ReligionCombinationCode.MUSLIM_CHRISTIAN,
      religionA: Religion.MUSLIM,
      religionB: Religion.CHRISTIAN,
      questionProportion: new Prisma.Decimal('40.00'),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-rc-1' });

    const goodComboProp = await request(app)
      .patch('/api/v1/questions/religion-combinations/MUSLIM_CHRISTIAN')
      .set('Authorization', 'Bearer q-admin-token')
      .send({ questionProportion: 40 });
    expect(goodComboProp.status).toBe(200);
    expect(goodComboProp.body.data.combination.questionProportion).toBe('40');

    // Negative applicability proportionWeight rejected
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    const badAppWeight = await request(app)
      .post(`/api/v1/questions/${QUESTION_ID}/applicability`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        religionCombinationCode: 'CHRISTIAN_CHRISTIAN',
        isApplicable: true,
        proportionWeight: -5,
      });
    expect(badAppWeight.status).toBe(400);

    // Duplicate applicability rejected with 409
    mockAdmin(AdminRoleCode.QUESTION_ADMIN);
    mockQuestionFindUnique.mockResolvedValueOnce(makeQuestionRecord());
    mockReligionCombinationFindUnique.mockResolvedValueOnce({
      id: COMBINATION_ID,
      code: ReligionCombinationCode.MUSLIM_MUSLIM,
    });
    mockApplicabilityFindUnique.mockResolvedValueOnce({ id: APPLICABILITY_ID });

    const dupApp = await request(app)
      .post(`/api/v1/questions/${QUESTION_ID}/applicability`)
      .set('Authorization', 'Bearer q-admin-token')
      .send({
        religionCombinationCode: 'MUSLIM_MUSLIM',
        isApplicable: true,
      });
    expect(dupApp.status).toBe(409);

    // Update applicability
    mockAdmin(AdminRoleCode.SUPER_ADMIN);
    mockReligionCombinationFindUnique.mockResolvedValueOnce({
      id: COMBINATION_ID,
      code: ReligionCombinationCode.MUSLIM_MUSLIM,
    });
    mockApplicabilityFindUnique.mockResolvedValueOnce({ id: APPLICABILITY_ID });
    mockApplicabilityUpdate.mockResolvedValueOnce({
      id: APPLICABILITY_ID,
      questionId: QUESTION_ID,
      religionCombinationId: COMBINATION_ID,
      isApplicable: false,
      proportionWeight: new Prisma.Decimal('25.00'),
      createdAt: now,
      updatedAt: now,
      religionCombination: {
        code: ReligionCombinationCode.MUSLIM_MUSLIM,
      },
    });
    mockAuditLogCreate.mockResolvedValueOnce({ id: 'audit-app-2' });

    const updateApp = await request(app)
      .patch(`/api/v1/questions/${QUESTION_ID}/applicability/MUSLIM_MUSLIM`)
      .set('Authorization', 'Bearer super-token')
      .send({ isApplicable: false, proportionWeight: 25 });
    expect(updateApp.status).toBe(200);
    expect(updateApp.body.data.applicability.isApplicable).toBe(false);
    expect(updateApp.body.data.applicability.proportionWeight).toBe('25');
  });

  it('documents /api/v1/questions endpoints in Swagger/OpenAPI spec', async () => {
    const response = await request(app).get('/api/docs.json');

    expect(response.status).toBe(200);
    expect(response.body.paths).toHaveProperty('/api/v1/questions');
    expect(response.body.paths).toHaveProperty('/api/v1/questions/religion-combinations');
    expect(response.body.paths).toHaveProperty('/api/v1/questions/{id}/applicability');
  });
});
