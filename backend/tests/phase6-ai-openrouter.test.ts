import {
  AccountStatus,
  AdminRoleCode,
  AiGenerationTarget,
  AiQuestionReviewStatus,
  AssessmentStatus,
  AssessmentType,
  Gender,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  Religion,
  ReligionCombinationCode,
  SystemSettingKey,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma } = vi.hoisted(() => {
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `66666666-6666-4666-8666-${hex}`;
  };

  const state = {
    admins: new Map<string, any>(),
    users: new Map<string, any>(),
    userProfiles: new Map<string, any>(),
    systemSettings: new Map<SystemSettingKey, any>(),
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    prohibitedTerms: [] as any[],
    aiBatches: new Map<string, any>(),
    aiQuestions: new Map<string, any>(),
    questions: new Map<string, any>(),
    moderationRecords: [] as any[],
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    auditLogs: [] as any[],
  };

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
    prohibitedTerm: {
      findMany: vi.fn(async () => state.prohibitedTerms),
    },
    religionCombination: {
      findMany: vi.fn(async ({ where }: any) => {
        const all = [...state.religionCombinations.values()];
        if (where?.code?.in) {
          return all.filter((c) => where.code.in.includes(c.code));
        }
        return all;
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
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: nextUuid(),
          reviewedByAdminId: null,
          reviewedAt: null,
          reviewNotes: null,
          approvedQuestionId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.aiQuestions.set(row.id, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const row = state.aiQuestions.get(where.id) ?? null;
        if (!row) return null;
        if (include?.batch) {
          return { ...row, batch: state.aiBatches.get(row.batchId) };
        }
        return row;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.aiQuestions.values()].filter((q) => {
          if (where?.reviewStatus && q.reviewStatus !== where.reviewStatus) return false;
          if (where?.assessmentType && q.assessmentType !== where.assessmentType) return false;
          if (where?.target && q.target !== where.target) return false;
          if (where?.assessmentId && q.assessmentId !== where.assessmentId) return false;
          return true;
        });
      }),
      count: vi.fn(async ({ where }: any) => {
        return [...state.aiQuestions.values()].filter(
          (q) =>
            (!where.assessmentId || q.assessmentId === where.assessmentId) &&
            (!where.reviewStatus || q.reviewStatus === where.reviewStatus),
        ).length;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.aiQuestions.get(where.id);
        if (!row) throw new Error('AI question not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return row;
      }),
    },
    question: {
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
        const row = {
          id: qId,
          ...data,
          translations,
          answerOptions,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        state.questions.set(qId, row);
        return row;
      }),
    },
    questionModerationRecord: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.moderationRecords.push(row);
        return row;
      }),
    },
    assessment: {
      findUnique: vi.fn(async ({ where }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        return {
          ...a,
          religionCombination:
            [...state.religionCombinations.values()].find(
              (c) => c.id === a.religionCombinationId,
            ) ?? null,
          participants: state.participants
            .filter((p) => p.assessmentId === a.id)
            .map((p) => {
              const user = state.users.get(p.userId);
              return {
                ...p,
                user: {
                  ...user,
                  profile: state.userProfiles.get(p.userId) ?? null,
                },
              };
            }),
          questions: state.assessmentQuestions.filter(
            (aq) => aq.assessmentId === a.id,
          ),
          invitations: [],
        };
      }),
    },
    customQuestion: { findMany: vi.fn(async () => []) },
    userBlock: { findFirst: vi.fn(async () => null) },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.assessmentQuestions.push(row);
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

import { app } from '../src/app';
import {
  decryptAiApiKey,
  encryptAiApiKey,
  maskApiKey,
} from '../src/modules/ai/ai.crypto';
import { generateQuestionsViaOpenRouter } from '../src/modules/ai/ai.openrouter.client';
import { aiService } from '../src/modules/ai/ai.service';
import { ADMIN_PERMISSIONS } from '../src/modules/auth/auth.permissions';
import type { AuthenticatedAdmin } from '../src/modules/auth/auth.types';
import { invitationService } from '../src/modules/invitations/invitation.service';

const superAdmin: AuthenticatedAdmin = {
  id: '00000000-0000-4000-8000-0000000000a1',
  supabaseAuthId: 'super-admin-token',
  email: 'super@pairly.app',
  displayName: 'Super Admin',
  role: AdminRoleCode.SUPER_ADMIN,
  permissions: Object.values(ADMIN_PERMISSIONS),
  isActive: true,
};

const questionAdmin: AuthenticatedAdmin = {
  id: '00000000-0000-4000-8000-0000000000a2',
  supabaseAuthId: 'question-admin-token',
  email: 'qadmin@pairly.app',
  displayName: 'Question Admin',
  role: AdminRoleCode.QUESTION_ADMIN,
  permissions: [ADMIN_PERMISSIONS.ADMIN_READ, ADMIN_PERMISSIONS.QUESTIONS_MANAGE],
  isActive: true,
};

const scoringAdmin: AuthenticatedAdmin = {
  id: '00000000-0000-4000-8000-0000000000a3',
  supabaseAuthId: 'scoring-admin-token',
  email: 'sadmin@pairly.app',
  displayName: 'Scoring Admin',
  role: AdminRoleCode.SCORING_ADMIN,
  permissions: [ADMIN_PERMISSIONS.ADMIN_READ, ADMIN_PERMISSIONS.SCORING_MANAGE],
  isActive: true,
};

describe('Phase 6: OpenRouter AI Generation, Encryption & Review Queue', () => {
  beforeEach(() => {
    state.admins.clear();
    state.users.clear();
    state.userProfiles.clear();
    state.systemSettings.clear();
    state.religionCombinations.clear();
    state.prohibitedTerms = [];
    state.aiBatches.clear();
    state.aiQuestions.clear();
    state.questions.clear();
    state.moderationRecords = [];
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.auditLogs = [];

    for (const admin of [superAdmin, questionAdmin, scoringAdmin]) {
      state.admins.set(admin.supabaseAuthId, {
        id: admin.id,
        supabaseAuthId: admin.supabaseAuthId,
        email: admin.email,
        displayName: admin.displayName,
        isActive: true,
        role: {
          code: admin.role,
          rolePermissions: admin.permissions.map((code) => ({
            permission: { code },
          })),
        },
      });
    }

    state.religionCombinations.set(ReligionCombinationCode.MUSLIM_MUSLIM, {
      id: '77777777-7777-4777-8777-000000000001',
      code: ReligionCombinationCode.MUSLIM_MUSLIM,
    });
  });

  it('encrypts/masks OpenRouter API keys and restricts config writes to SUPER_ADMIN', async () => {
    const cipher = encryptAiApiKey('sk-or-v1-supersecretapikey123456');
    expect(cipher).not.toContain('supersecretapikey');
    expect(decryptAiApiKey(cipher)).toBe('sk-or-v1-supersecretapikey123456');
    expect(maskApiKey('sk-or-v1-supersecretapikey123456')).toBe(
      'sk-or-••••3456',
    );

    const denied = await request(app)
      .put('/api/v1/ai/config')
      .set('Authorization', 'Bearer scoring-admin-token')
      .send({ enabled: true, openRouterApiKey: 'sk-or-v1-shouldnotwork' });
    expect(denied.status).toBe(403);

    const saved = await request(app)
      .put('/api/v1/ai/config')
      .set('Authorization', 'Bearer super-admin-token')
      .send({
        enabled: true,
        model: 'openai/gpt-4o-mini',
        systemInstructions: 'Ask balanced compatibility questions.',
        restrictions: 'No prohibited words or scoring rules.',
        defaultOptionsCount: 2,
        openRouterApiKey: 'sk-or-v1-realtestkey987654',
      });
    expect(saved.status).toBe(200);
    expect(saved.body.data.config.hasApiKey).toBe(true);
    expect(saved.body.data.config.apiKeyPreview).toBe('sk-or-••••7654');
    expect(JSON.stringify(saved.body)).not.toContain('realtestkey987654');
  });

  it('rejects OpenRouter payloads that invent scoring weights or lack trilingual completeness', async () => {
    const fakeFetchForbidden = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  {
                    importanceWeight: 99,
                    translations: {
                      ENGLISH: { text: 'How do you handle disagreements?' },
                      AFAN_OROMO: { text: 'Wal-dhabdee akkamitti hiiktu?' },
                      AMHARIC: { text: 'አለመግባባትን እንዴት ትፈታላችሁ?' },
                    },
                    options: [
                      {
                        optionKey: 'OPT_1',
                        displayOrder: 1,
                        translations: {
                          ENGLISH: { label: 'Talk calmly' },
                          AFAN_OROMO: { label: 'Mariin' },
                          AMHARIC: { label: 'በሰላም' },
                        },
                      },
                      {
                        optionKey: 'OPT_2',
                        displayOrder: 2,
                        translations: {
                          ENGLISH: { label: 'Wait first' },
                          AFAN_OROMO: { label: 'Obsuun' },
                          AMHARIC: { label: 'በትዕግስት' },
                        },
                      },
                    ],
                  },
                ],
              }),
            },
          },
        ],
      }),
    })) as unknown as typeof fetch;

    await expect(
      generateQuestionsViaOpenRouter(
        {
          apiKey: 'sk-or-test',
          model: 'openai/gpt-4o-mini',
          systemInstructions: 'Prompt',
          restrictions: 'None',
          assessmentType: AssessmentType.PARTNERS,
          count: 1,
          optionsCount: 2,
          participantProfiles: [],
        },
        fakeFetchForbidden,
      ),
    ).rejects.toMatchObject({
      statusCode: 502,
      details: { code: 'OPENROUTER_SCHEMA_MISMATCH' },
    });
  });

  it('screens prohibited terms, enforces review/edit/approve queue into Question bank, and blocks SCORING_ADMIN approval', async () => {
    await aiService.updateConfig(superAdmin, {
      enabled: true,
      model: 'openai/gpt-4o-mini',
      defaultOptionsCount: 2,
      openRouterApiKey: 'sk-or-v1-mockkey123456',
    });

    state.prohibitedTerms.push({
      id: 'term-1',
      term: 'forbiddenword',
      language: null,
      isRegex: false,
      isActive: true,
    });

    const fakeFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  {
                    translations: {
                      ENGLISH: {
                        text: 'Do you avoid forbiddenword topics calmly?',
                        helpText: null,
                      },
                      AFAN_OROMO: {
                        text: 'Dhimma kana tasgabbiidhaan mariʼattuu?',
                        helpText: null,
                      },
                      AMHARIC: {
                        text: 'ይህንን ጉዳይ በሰከነ ሁኔታ ትነጋገሩበታላችሁ?',
                        helpText: null,
                      },
                    },
                    options: [
                      {
                        optionKey: 'OPT_1',
                        displayOrder: 1,
                        translations: {
                          ENGLISH: { label: 'Yes' },
                          AFAN_OROMO: { label: 'Eeyyee' },
                          AMHARIC: { label: 'አዎ' },
                        },
                      },
                      {
                        optionKey: 'OPT_2',
                        displayOrder: 2,
                        translations: {
                          ENGLISH: { label: 'No' },
                          AFAN_OROMO: { label: 'Lakki' },
                          AMHARIC: { label: 'አይ' },
                        },
                      },
                    ],
                    rationale: 'Communication alignment',
                  },
                ],
              }),
            },
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const batch = await aiService.generateQuestionBatch(
      questionAdmin,
      {
        target: AiGenerationTarget.STANDARD_BANK,
        assessmentType: AssessmentType.PARTNERS,
        religionCombinationCode: ReligionCombinationCode.MUSLIM_MUSLIM,
        count: 1,
      },
      '127.0.0.1',
      fakeFetch,
    );

    expect(batch.questions).toHaveLength(1);
    const aiQ = batch.questions[0]!;
    expect(aiQ.reviewStatus).toBe(AiQuestionReviewStatus.PENDING_REVIEW);
    expect(aiQ.hasProhibitedTermMatch).toBe(true);
    expect(state.questions.size).toBe(0);

    // SCORING_ADMIN cannot approve AI questions
    await expect(
      aiService.approveGeneratedQuestion(scoringAdmin, aiQ.id, {}),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Prohibited term blocks approval until edited cleanly
    await expect(
      aiService.approveGeneratedQuestion(questionAdmin, aiQ.id, {}),
    ).rejects.toMatchObject({
      statusCode: 409,
      details: { code: 'PROHIBITED_TERM_MATCH' },
    });

    const edited = await aiService.editGeneratedQuestion(questionAdmin, aiQ.id, {
      translationsJson: {
        ENGLISH: { text: 'Do you resolve sensitive topics calmly?' },
        AFAN_OROMO: { text: 'Dhimma kana tasgabbiidhaan mariʼattuu?' },
        AMHARIC: { text: 'ይህንን ጉዳይ በሰከነ ሁኔታ ትነጋገሩበታላችሁ?' },
      },
      optionsJson: aiQ.optionsJson,
      reviewNotes: 'Removed flagged word',
    });
    expect(edited.hasProhibitedTermMatch).toBe(false);

    const approved = await aiService.approveGeneratedQuestion(
      questionAdmin,
      aiQ.id,
      { applicableAssessmentType: AssessmentType.PARTNERS },
    );
    expect(approved.aiQuestion.reviewStatus).toBe(AiQuestionReviewStatus.APPROVED);
    expect(state.questions.size).toBe(1);
    const bankQ = state.questions.get(approved.questionId);
    expect(bankQ.isBankEligible).toBe(true);
    expect(bankQ.status).toBe('APPROVED');
  });

  it('tailors questions for GETTING_TO_KNOW_EACH_OTHER using creator profile only and blocks invitation dispatch until reviewed', async () => {
    await aiService.updateConfig(superAdmin, {
      enabled: true,
      model: 'openai/gpt-4o-mini',
      defaultOptionsCount: 2,
      openRouterApiKey: 'sk-or-v1-mockkey123456',
    });

    const creatorId = '88888888-8888-4888-8888-000000000001';
    const receiverId = '88888888-8888-4888-8888-000000000002';
    const asmtId = '88888888-8888-4888-8888-000000000010';

    state.users.set(creatorId, {
      id: creatorId,
      telegramId: 5001n,
      displayName: 'Creator',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    });
    state.users.set(receiverId, {
      id: receiverId,
      telegramId: 5002n,
      displayName: 'Receiver',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    });
    state.userProfiles.set(creatorId, {
      userId: creatorId,
      personalSummary: 'Enjoys reading and community work',
      personalityTraits: 'Calm and curious',
      valuesAndPriorities: 'Sincerity and faith',
      relationshipExpectations: 'Honest dialogue',
      isCompleted: true,
    });
    state.assessments.set(asmtId, {
      id: asmtId,
      creatorId,
      status: AssessmentStatus.DRAFT,
      assessmentType: AssessmentType.GETTING_TO_KNOW_EACH_OTHER,
      customInstructions: 'Focus on hobbies and life pace.',
      religionCombinationId: '77777777-7777-4777-8777-000000000001',
      questionCount: 1,
      deletedAt: null,
    });
    state.participants.push(
      { assessmentId: asmtId, userId: creatorId, role: ParticipantRole.CREATOR, status: ParticipantStatus.ACCEPTED },
      { assessmentId: asmtId, userId: receiverId, role: ParticipantRole.INVITED, status: ParticipantStatus.PENDING },
    );

    let capturedBody = '';
    const fakeFetch = vi.fn(async (_url: string, init: any) => {
      capturedBody = String(init?.body ?? '');
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questions: [
                    {
                      translations: {
                        ENGLISH: { text: 'How do you like spending weekends?' },
                        AFAN_OROMO: { text: 'Dhuma torbanii akkamitti dabarsita?' },
                        AMHARIC: { text: 'ቅዳሜና እሁድን እንዴት ማሳለፍ ትወዳለህ?' },
                      },
                      options: [
                        {
                          optionKey: 'OPT_1',
                          displayOrder: 1,
                          translations: {
                            ENGLISH: { label: 'With family' },
                            AFAN_OROMO: { label: 'Maatii waliin' },
                            AMHARIC: { label: 'ከቤተሰብ ጋር' },
                          },
                        },
                        {
                          optionKey: 'OPT_2',
                          displayOrder: 2,
                          translations: {
                            ENGLISH: { label: 'Quietly alone' },
                            AFAN_OROMO: { label: 'Kophaa tasgabbiin' },
                            AMHARIC: { label: 'በጸጥታ ብቻዬን' },
                          },
                        },
                      ],
                    },
                  ],
                }),
              },
            },
          ],
        }),
      };
    }) as unknown as typeof fetch;

    const batch = await aiService.generateQuestionBatch(
      superAdmin,
      {
        target: AiGenerationTarget.ASSESSMENT_TAILORED,
        assessmentType: AssessmentType.GETTING_TO_KNOW_EACH_OTHER,
        assessmentId: asmtId,
        count: 1,
      },
      undefined,
      fakeFetch,
    );

    // Only creator profile + custom instructions were sent
    expect(capturedBody).toContain('Enjoys reading and community work');
    expect(capturedBody).toContain('Focus on hobbies and life pace.');
    expect(capturedBody).not.toContain('PARTNER:');

    // Pending AI review blocks sending invitation
    await expect(
      invitationService.createInvitation({
        creatorUserId: creatorId,
        assessmentId: asmtId,
        invitationType: 'SHAREABLE_LINK',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      details: { code: 'AI_QUESTIONS_PENDING_REVIEW' },
    });

    // Approve tailored AI question -> non-bank question attached to assessment
    const approved = await aiService.approveGeneratedQuestion(
      questionAdmin,
      batch.questions[0]!.id,
      {},
    );
    expect(state.questions.get(approved.questionId).isBankEligible).toBe(false);
    expect(state.assessmentQuestions).toHaveLength(1);
    expect(state.assessmentQuestions[0].standardQuestionId).toBe(
      approved.questionId,
    );
  });
});
