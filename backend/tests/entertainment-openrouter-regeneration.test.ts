import {
  AccountStatus,
  AdminRoleCode,
  AllowanceType,
  AssessmentGenerationMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  Gender,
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

const { state, consumeAllowanceMock, mockPrisma } = vi.hoisted(() => {
  process.env.TELEGRAM_AUTH_JWT_SECRET =
    'test-entertainment-ai-regeneration-jwt-secret-0123456789';

  const consumeAllowanceMock = vi.fn(async () => ({
    bucketType: 'MONTHLY_FREE' as AllowanceType,
    remainingAfter: 5,
    notifications: [],
  }));

  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `99999999-9999-4999-8999-${hex}`;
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
    auditLogs: [] as any[],
  };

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
        visibilityPreference: null,
      }));
    const questions = state.assessmentQuestions
      .filter((aq) => aq.assessmentId === a.id)
      .sort((x, y) => x.displayOrder - y.displayOrder)
      .map((aq) => ({ ...aq, customQuestion: null }));
    const selectedCategories = state.categorySelections
      .filter((cs) => cs.assessmentId === a.id)
      .map((cs) => ({
        assessmentId: cs.assessmentId,
        categoryId: cs.categoryId,
        category: state.categories.get(cs.categoryId) ?? null,
      }));
    return {
      ...a,
      religionCombination: comb,
      participants,
      questions,
      answers: state.assessmentAnswers.filter((ans) => ans.assessmentId === a.id),
      selectedCategories,
      result: null,
      invitations: [],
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
    },
    userProfile: {
      findUnique: vi.fn(async ({ where }: any) => {
        return state.userProfiles.get(where.userId) ?? null;
      }),
    },
    userBlock: {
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
    question: {
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.questions.values()].filter((q) => {
          if (where?.isActive !== undefined && q.isActive !== where.isActive) return false;
          if (where?.isBankEligible !== undefined && q.isBankEligible !== where.isBankEligible) {
            return false;
          }
          if (where?.deletedAt === null && q.deletedAt !== null) return false;
          if (where?.status && q.status !== where.status) return false;
          if (where?.categoryId?.in && !where.categoryId.in.includes(q.categoryId)) {
            return false;
          }
          return true;
        });
      }),
    },
    individualScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids = where?.questionId?.in ?? [];
        return state.individualScoringRules.filter((r) => ids.includes(r.questionId));
      }),
    },
    compatibilityScoringRule: {
      findMany: vi.fn(async ({ where }: any) => {
        const ids = where?.questionId?.in ?? [];
        return state.compatibilityScoringRules.filter((r) => ids.includes(r.questionId));
      }),
    },
    aiGenerationBatch: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.aiBatches.set(row.id, row);
        return row;
      }),
      count: vi.fn(async ({ where }: any) => {
        return [...state.aiBatches.values()].filter(
          (b) => !where?.assessmentId || b.assessmentId === where.assessmentId,
        ).length;
      }),
    },
    aiGeneratedQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), updatedAt: new Date(), ...data };
        state.aiQuestions.set(row.id, row);
        return row;
      }),
    },
    personalizedQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const id = nextUuid();
        const opts = (data.options?.create ?? []).map((o: any) => {
          const optRow = { id: nextUuid(), personalizedQuestionId: id, ...o };
          state.personalizedOptions.set(optRow.id, optRow);
          return optRow;
        });
        const row = { id, ...data, options: opts, createdAt: new Date() };
        state.personalizedQuestions.set(id, row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        let count = 0;
        for (const [id, pq] of state.personalizedQuestions.entries()) {
          if (where?.assessmentId && pq.assessmentId !== where.assessmentId) continue;
          if (where?.promotedQuestionId === null && pq.promotedQuestionId) continue;
          state.personalizedQuestions.delete(id);
          count += 1;
        }
        return { count };
      }),
    },
    assessment: {
      create: vi.fn(async ({ data }: any) => {
        const id = nextUuid();
        const row = { id, deletedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data };
        state.assessments.set(id, row);
        if (data.selectedCategories?.create) {
          for (const sc of data.selectedCategories.create) {
            state.categorySelections.push({ assessmentId: id, categoryId: sc.categoryId });
          }
        }
        return row;
      }),
      findUnique: vi.fn(async ({ where, select }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        if (select) return a;
        return hydrateAssessment(a);
      }),
    },
    assessmentParticipant: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), ...data };
        state.participants.push(row);
        return row;
      }),
    },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.assessmentQuestions.push(row);
        return row;
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return state.assessmentQuestions.filter((aq) => {
          if (where?.assessment?.creatorId) {
            const asmt = state.assessments.get(aq.assessmentId);
            if (!asmt || asmt.creatorId !== where.assessment.creatorId) return false;
          }
          if (where?.sourceType?.not && aq.sourceType === where.sourceType.not) {
            return false;
          }
          return true;
        });
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const before = state.assessmentQuestions.length;
        state.assessmentQuestions = state.assessmentQuestions.filter((aq) => {
          if (where?.assessmentId && aq.assessmentId !== where.assessmentId) return true;
          if (where?.sourceType?.in && !where.sourceType.in.includes(aq.sourceType)) {
            return true;
          }
          return false;
        });
        return { count: before - state.assessmentQuestions.length };
      }),
    },
    assessmentAnswer: {
      count: vi.fn(async ({ where }: any) => {
        return state.assessmentAnswers.filter(
          (a) => !where?.assessmentId || a.assessmentId === where.assessmentId,
        ).length;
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

  return { state, consumeAllowanceMock, mockPrisma: db };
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
    consumeAllowanceForAssessmentInTx: consumeAllowanceMock,
    refundAllowanceForAssessmentInTx: vi.fn(async () => ({ notifications: [] })),
  },
}));

import { app } from '../src/app';
import { encryptAiApiKey } from '../src/modules/ai/ai.crypto';
import {
  aiModelTracker,
  CURATED_FREE_TEXT_MODELS,
  isEligibleFreeTextModel,
} from '../src/modules/ai/ai.models';
import {
  generateQuestionsWithFallback,
  type GeneratedQuestionCandidate,
} from '../src/modules/ai/ai.openrouter.client';
import {
  buildPairlySystemPrompt,
  PAIRLY_ENTERTAINMENT_SYSTEM_PROMPT,
} from '../src/modules/ai/ai.prompts';
import { validateGeneratedBatchQuality } from '../src/modules/ai/ai.quality';
import { aiService } from '../src/modules/ai/ai.service';
import { ADMIN_PERMISSIONS } from '../src/modules/auth/auth.permissions';
import { signTelegramParticipantToken } from '../src/modules/auth/telegramAuth.token';
import { assessmentService } from '../src/modules/assessments/assessment.service';

function makeCandidate(
  enText: string,
  opts?: { om?: string; am?: string; rationale?: string; cat?: string },
): GeneratedQuestionCandidate {
  const om = opts?.om ?? `OM: ${enText}`;
  const am = opts?.am ?? `AM: ${enText}`;
  return {
    categoryCode: opts?.cat ?? 'FUN',
    rationale: opts?.rationale ?? 'Playful conversational prompt',
    translationsJson: {
      ENGLISH: { text: enText, helpText: null },
      AFAN_OROMO: { text: om, helpText: null },
      AMHARIC: { text: am, helpText: null },
    },
    optionsJson: [
      {
        optionKey: 'OPT_1',
        displayOrder: 1,
        translations: {
          ENGLISH: { label: 'Definitely me' },
          AFAN_OROMO: { label: 'Ana dha' },
          AMHARIC: { label: 'እኔ ነኝ' },
        },
      },
      {
        optionKey: 'OPT_2',
        displayOrder: 2,
        translations: {
          ENGLISH: { label: 'Definitely you' },
          AFAN_OROMO: { label: 'Si dha' },
          AMHARIC: { label: 'አንተ ነህ' },
        },
      },
    ],
  };
}

function makeOpenRouterOkResponse(candidates: GeneratedQuestionCandidate[]) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      usage: { prompt_tokens: 100, completion_tokens: 200, total_tokens: 300 },
      choices: [
        {
          message: {
            content: JSON.stringify({
              questions: candidates.map((c) => ({
                categoryCode: c.categoryCode,
                rationale: c.rationale,
                translations: c.translationsJson,
                options: c.optionsJson,
              })),
            }),
          },
        },
      ],
    }),
  } as unknown as Response;
}

describe('Entertainment-First AI Generation, OpenRouter Multi-Model Switching & Regeneration', () => {
  beforeEach(() => {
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
    state.auditLogs = [];
    aiModelTracker.resetForTesting();
    consumeAllowanceMock.mockClear();

    state.admins.set('super-token', {
      id: '00000000-0000-4000-8000-000000000a01',
      supabaseAuthId: 'super-token',
      email: 'super@pairly.app',
      displayName: 'Super Admin',
      isActive: true,
      role: {
        code: AdminRoleCode.SUPER_ADMIN,
        rolePermissions: Object.values(ADMIN_PERMISSIONS).map((code) => ({
          permission: { code },
        })),
      },
    });
    state.admins.set('qadmin-token', {
      id: '00000000-0000-4000-8000-000000000a02',
      supabaseAuthId: 'qadmin-token',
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
    state.admins.set('scoring-token', {
      id: '00000000-0000-4000-8000-000000000a03',
      supabaseAuthId: 'scoring-token',
      email: 'score@pairly.app',
      displayName: 'Scoring Admin',
      isActive: true,
      role: {
        code: AdminRoleCode.SCORING_ADMIN,
        rolePermissions: [
          ADMIN_PERMISSIONS.ADMIN_READ,
          ADMIN_PERMISSIONS.SCORING_MANAGE,
        ].map((code) => ({ permission: { code } })),
      },
    });
  });

  it('1-3. embeds entertainment-first personality & rejects overly formal, clinical, or repetitive batches', () => {
    expect(PAIRLY_ENTERTAINMENT_SYSTEM_PROMPT).toContain(
      'entertainment-first relationship question platform',
    );
    expect(PAIRLY_ENTERTAINMENT_SYSTEM_PROMPT).toContain('70% to 80%');
    expect(PAIRLY_ENTERTAINMENT_SYSTEM_PROMPT).toContain('20% to 30%');

    const sysPrompt = buildPairlySystemPrompt({
      systemInstructions: 'Keep it lively.',
      restrictions: 'No explicit content.',
      assessmentType: AssessmentType.GIRLFRIEND_BOYFRIEND,
      count: 6,
      optionsCount: 2,
      avoidQuestions: ['Old joke question'],
      regenerationAttempt: 2,
      participantProfiles: [],
    });
    expect(sysPrompt).toContain('ENGLISH, AFAN_OROMO, and AMHARIC');
    expect(sysPrompt).toContain('NEVER start most questions with "What if..."');

    // Valid entertainment batch (~75% funny/playful, ~25% warm/thoughtful, varied styles)
    const playfulBatch = [
      makeCandidate(
        'If I were arrested for stealing something ridiculous, what would you assume I stole?',
      ),
      makeCandidate(
        'Suppose we were locked in a supermarket overnight — who declares themselves manager first?',
      ),
      makeCandidate(
        'If I started talking like a robot for 24 hours, how fast would you lose patience?',
      ),
      makeCandidate(
        'Which one of us embarrasses the other first in a surprise cooking competition?',
      ),
      makeCandidate(
        'Be honest: if we swapped phones for one hour, who sweats faster?',
      ),
      makeCandidate(
        'Imagine I challenged you to a dance battle in public — do you join in or run?',
      ),
      makeCandidate(
        'What is one small thing that can instantly improve your day?',
        { rationale: 'Thoughtful warm check-in' },
      ),
      makeCandidate(
        'When you are upset, do you want jokes, advice, or someone who simply listens?',
        { rationale: 'Thoughtful conversation spark' },
      ),
    ];

    const report = validateGeneratedBatchQuality(playfulBatch, {
      requestedCount: 8,
      expectedOptionsCount: 2,
    });
    expect(report.playfulCount).toBe(6);
    expect(report.thoughtfulCount).toBe(2);
    expect(report.playfulRatio).toBe(0.75);

    // Rejects mostly formal/serious batch (violates 70-80% entertainment rule)
    const overlyFormalBatch = [
      makeCandidate('How do we prioritize monthly family finances and budget goals?'),
      makeCandidate('What boundaries do you expect regarding future marriage priorities?'),
      makeCandidate('How do you maintain respect and emotional values during long-term disagreements?'),
      makeCandidate('Suppose we ran out of snacks on a road trip — what happens first?'),
    ];
    expect(() =>
      validateGeneratedBatchQuality(overlyFormalBatch, {
        requestedCount: 4,
        expectedOptionsCount: 2,
      }),
    ).toThrow(/too formal/i);

    // Rejects clinical/therapist phrasing
    const clinicalBatch = [
      makeCandidate('Describe your conflict resolution strategy in emotional situations.'),
      makeCandidate('If we swapped phones for an hour, who panics first?'),
    ];
    expect(() =>
      validateGeneratedBatchQuality(clinicalBatch, {
        requestedCount: 2,
        expectedOptionsCount: 2,
      }),
    ).toThrow(/clinical/i);

    // Rejects repetitive opening stems (4 questions all starting with "What if")
    const repetitiveBatch = [
      makeCandidate('What if we switched shoes at a wedding?'),
      makeCandidate('What if I bought 12 pet ducks tomorrow?'),
      makeCandidate('What if we forgot our anniversary pizza order?'),
      makeCandidate('What if aliens abducted our blender tonight?'),
    ];
    expect(() =>
      validateGeneratedBatchQuality(repetitiveBatch, {
        requestedCount: 4,
        expectedOptionsCount: 2,
      }),
    ).toThrow(/repetitive/i);
  });

  it('4-5. prevents duplicates, avoids paraphrased previous questions, and verifies EN/OM/AM completeness', () => {
    expect(() =>
      validateGeneratedBatchQuality(
        [
          makeCandidate('Who steals the blanket every winter night?'),
          makeCandidate('Which partner steals the blanket every winter night?'),
        ],
        {
          requestedCount: 2,
          expectedOptionsCount: 2,
        },
      ),
    ).toThrow(/duplicate|near-duplicate/i);

    expect(() =>
      validateGeneratedBatchQuality(
        [
          makeCandidate(
            'If we got stuck in an elevator together, who panics first?',
          ),
        ],
        {
          requestedCount: 1,
          expectedOptionsCount: 2,
          avoidQuestions: [
            'If we got stuck inside an elevator together, who would panic first?',
          ],
        },
      ),
    ).toThrow(/repeated or closely paraphrased/i);

    // Missing/placeholder Afaan Oromo translation rejected
    const badTranslation = makeCandidate('Who is the messier cook in our kitchen?', {
      om: '...',
    });
    expect(() =>
      validateGeneratedBatchQuality([badTranslation], {
        requestedCount: 1,
        expectedOptionsCount: 2,
      }),
    ).toThrow(/empty or placeholder AFAN_OROMO/i);
  });

  it('5b. discovers OpenRouter free text-generation models and filters out audio/toolcall/paid models', () => {
    expect(
      isEligibleFreeTextModel({
        id: 'google/gemma-4-31b-it:free',
        name: 'Google Gemma 4 31B (free)',
        pricing: { prompt: '0', completion: '0' },
        architecture: {
          modality: 'text+image->text',
          input_modalities: ['text', 'image'],
          output_modalities: ['text'],
        },
        supported_parameters: ['temperature', 'response_format'],
      }),
    ).toBe(true);

    expect(
      isEligibleFreeTextModel({
        id: 'openrouter/free',
        name: 'Free Models Router',
        pricing: { prompt: '0', completion: '0' },
        architecture: {
          modality: 'text->text',
          input_modalities: ['text'],
          output_modalities: ['text'],
        },
        supported_parameters: [],
      }),
    ).toBe(true);

    // Exclude audio generation (lyria), toolcall-only, embeddings, and paid models
    expect(
      isEligibleFreeTextModel({
        id: 'google/lyria-3-pro-preview',
        name: 'Google Lyria 3',
        pricing: { prompt: '0', completion: '0' },
        architecture: {
          modality: 'text+image->text+audio',
          input_modalities: ['text', 'image'],
          output_modalities: ['text', 'audio'],
        },
        supported_parameters: ['temperature'],
      }),
    ).toBe(false);

    expect(
      isEligibleFreeTextModel({
        id: 'scaledown/toolcall:free',
        name: 'ScaleDown Toolcall',
        pricing: { prompt: '0', completion: '0' },
        architecture: {
          modality: 'text->text',
          input_modalities: ['text'],
          output_modalities: ['text'],
        },
        supported_parameters: ['tools', 'tool_choice'],
      }),
    ).toBe(false);

    expect(
      isEligibleFreeTextModel({
        id: 'openai/gpt-4o-mini',
        name: 'GPT-4o Mini',
        pricing: { prompt: '0.00000015', completion: '0.0000006' },
        architecture: {
          modality: 'text->text',
          input_modalities: ['text'],
          output_modalities: ['text'],
        },
        supported_parameters: ['temperature'],
      }),
    ).toBe(false);
  });

  it('6-9. automatically switches models on 429 rate limit, 5xx, timeout, and malformed JSON, and fails cleanly when all models fail', async () => {
    const modelsSeen: string[] = [];
    const mixedFetch = vi.fn(async (_url: string, init: any) => {
      const parsed = JSON.parse(String(init.body));
      modelsSeen.push(parsed.model);
      const idx = modelsSeen.length;

      // Attempt 1: 429 Rate Limit
      if (idx === 1) {
        return {
          ok: false,
          status: 429,
          text: async () => 'Rate limit exceeded',
        } as unknown as Response;
      }
      // Attempt 2: Timeout AbortError
      if (idx === 2) {
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      // Attempt 3: 503 Provider error
      if (idx === 3) {
        return {
          ok: false,
          status: 503,
          text: async () => 'Upstream provider unavailable',
        } as unknown as Response;
      }
      // Attempt 4: Malformed non-JSON
      if (idx === 4) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [{ message: { content: 'Sorry, not valid JSON!' } }],
          }),
        } as unknown as Response;
      }
      // Attempt 5: Valid entertainment question on 5th model!
      return makeOpenRouterOkResponse([
        makeCandidate(
          'If I ate your favorite dessert and blamed a stray cat, how long would my lie survive?',
          {
            om: 'Yoo nyaata jaallattu nyaadhee adurree komadhe, sobni koo hangam tura?',
            am: 'የምትወደውን ጣፋጭ በልቼ ድመት ላይ ባሳብብ ውሸቴ ለምን ያህል ጊዜ ይቆያል?',
          },
        ),
      ]);
    }) as unknown as typeof fetch;

    const result = await generateQuestionsWithFallback(
      {
        apiKey: 'sk-or-test-key',
        primaryModel: CURATED_FREE_TEXT_MODELS[0]!.id,
        preferredModels: CURATED_FREE_TEXT_MODELS.slice(0, 6).map((m) => m.id),
        maxRetries: 6,
        retryDelayMs: 0,
        systemInstructions: 'Be hilarious',
        restrictions: 'Respectful',
        assessmentType: AssessmentType.PARTNERS,
        count: 1,
        optionsCount: 2,
        participantProfiles: [],
      },
      mixedFetch,
    );

    expect(modelsSeen).toHaveLength(5);
    expect(new Set(modelsSeen).size).toBe(5);
    expect(result.model).toBe(CURATED_FREE_TEXT_MODELS[4]!.id);
    expect(result.attempts).toHaveLength(5);
    expect(result.attempts[0]!.failureCategory).toBe('RATE_LIMIT_429');
    expect(result.attempts[1]!.failureCategory).toBe('TIMEOUT');
    expect(result.attempts[2]!.failureCategory).toBe('PROVIDER_5XX');
    expect(result.attempts[3]!.failureCategory).toBe('INVALID_JSON');
    expect(result.attempts[4]!.succeeded).toBe(true);
    expect(aiModelTracker.isInCooldown(CURATED_FREE_TEXT_MODELS[0]!.id)).toBe(true);

    // When all models are unavailable, returns clear retry message cleanly
    const alwaysDownFetch = vi.fn(async () => ({
      ok: false,
      status: 429,
      text: async () => 'Busy',
    })) as unknown as typeof fetch;

    await expect(
      generateQuestionsWithFallback(
        {
          apiKey: 'sk-or-test-key',
          primaryModel: 'google/gemma-4-31b-it:free',
          preferredModels: ['google/gemma-4-31b-it:free', 'openrouter/free'],
          maxRetries: 2,
          retryDelayMs: 0,
          systemInstructions: 'Be funny',
          restrictions: '',
          assessmentType: AssessmentType.PARTNERS,
          count: 1,
          optionsCount: 2,
          participantProfiles: [],
        },
        alwaysDownFetch,
      ),
    ).rejects.toMatchObject({
      statusCode: 502,
      message: expect.stringContaining('allowance were not charged'),
    });
  });

  it('10-11. supports repeated DRAFT regeneration (AI & bank), avoids repeats, preserves snapshots/allowances, and blocks after ACTIVE or submission', async () => {
    const combId = '99999999-9999-4999-8999-100000000001';
    state.religionCombinations.set(ReligionCombinationCode.MUSLIM_MUSLIM, {
      id: combId,
      code: ReligionCombinationCode.MUSLIM_MUSLIM,
      religionA: Religion.MUSLIM,
      religionB: Religion.MUSLIM,
      questionProportion: new Prisma.Decimal('0'),
      isActive: true,
    });

    const catId = '99999999-9999-4999-8999-100000000002';
    state.categories.set(catId, {
      id: catId,
      code: 'FUN',
      nameEn: 'Fun & Daily Quirks',
      nameOm: 'Taphaa',
      nameAm: 'ጨዋታ',
      isActive: true,
    });

    const creatorId = '99999999-9999-4999-8999-100000000101';
    const partnerId = '99999999-9999-4999-8999-100000000102';
    state.users.set(creatorId, {
      id: creatorId,
      telegramId: 9001n,
      displayName: 'Creator',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    });
    state.users.set(partnerId, {
      id: partnerId,
      telegramId: 9002n,
      displayName: 'Partner',
      preferredLanguage: Language.AMHARIC,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-01-01'),
      accountStatus: AccountStatus.ACTIVE,
    });
    state.userProfiles.set(creatorId, {
      userId: creatorId,
      isCompleted: true,
      personalSummary: 'Coffee lover',
      personalityTraits: 'Witty',
      valuesAndPriorities: 'Kindness',
      relationshipExpectations: 'Honesty',
    });
    state.userProfiles.set(partnerId, {
      userId: partnerId,
      isCompleted: true,
      personalSummary: 'Bookworm',
      personalityTraits: 'Playful',
      valuesAndPriorities: 'Trust',
      relationshipExpectations: 'Laughter',
    });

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
    state.systemSettings.set(SystemSettingKey.AI_GENERATION_CONFIG, {
      key: SystemSettingKey.AI_GENERATION_CONFIG,
      value: {
        enabled: true,
        model: 'google/gemma-4-31b-it:free',
        preferredModels: ['google/gemma-4-31b-it:free', 'openrouter/free'],
        systemInstructions: 'Be playful',
        restrictions: 'No hate',
        defaultOptionsCount: 2,
        encryptedApiKey: encryptAiApiKey('sk-or-test-key-regen'),
      },
    });

    const firstFetch = vi.fn(async () =>
      makeOpenRouterOkResponse([
        makeCandidate(
          'If we entered a cooking contest tomorrow, who ruins the kitchen first?',
          { cat: 'FUN' },
        ),
      ]),
    ) as unknown as typeof fetch;

    const created = await assessmentService.createAssessment(
      {
        creatorUserId: creatorId,
        partnerUserId: partnerId,
        assessmentType: AssessmentType.PARTNERS,
        generationMode: AssessmentGenerationMode.PERSONALIZED_AI,
        categoryIds: [catId],
        questionCount: 1,
      },
      undefined,
      firstFetch,
    );

    expect(state.assessments.size).toBe(1);
    expect(consumeAllowanceMock).toHaveBeenCalledTimes(0);

    // Failing regeneration must leave existing DRAFT questions untouched!
    const failingFetch = vi.fn(async () => ({
      ok: false,
      status: 503,
      text: async () => 'Provider down',
    })) as unknown as typeof fetch;

    await expect(
      assessmentService.regenerateAssessmentQuestions(
        created.id,
        creatorId,
        undefined,
        failingFetch,
      ),
    ).rejects.toMatchObject({ statusCode: 502 });
    expect(state.assessmentQuestions).toHaveLength(1);
    expect(
      (state.assessmentQuestions[0].questionTranslationsSnapshot as any).ENGLISH.text,
    ).toContain('cooking contest');

    // Successful regeneration sends avoidQuestions to OpenRouter & swaps cleanly on SAME assessmentId
    let capturedPromptBody = '';
    const secondFetch = vi.fn(async (_url: string, init: any) => {
      capturedPromptBody = String(init.body);
      return makeOpenRouterOkResponse([
        makeCandidate(
          'Suppose I showed up in a clown costume to grocery shop — do you pretend not to know me?',
          { cat: 'FUN' },
        ),
      ]);
    }) as unknown as typeof fetch;

    const regenerated = await assessmentService.regenerateAssessmentQuestions(
      created.id,
      creatorId,
      undefined,
      secondFetch,
    );

    expect(capturedPromptBody).toContain('cooking contest');
    expect(regenerated.id).toBe(created.id);
    expect(state.assessments.size).toBe(1);
    expect(consumeAllowanceMock).toHaveBeenCalledTimes(0);
    expect(regenerated.questions).toHaveLength(1);
    expect(
      (regenerated.questions[0]!.questionTranslationsSnapshot as any).ENGLISH.text,
    ).toContain('clown costume');

    // Once assessment becomes ACTIVE, regeneration via service or participant API is rejected (409)
    state.assessments.get(created.id).status = AssessmentStatus.ACTIVE;
    const { accessToken } = signTelegramParticipantToken({
      userId: creatorId,
      telegramId: 9001n,
    });
    const blockedRes = await request(app)
      .post(`/api/v1/assessments/${created.id}/regenerate`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(blockedRes.status).toBe(409);
  });

  it('12. enforces admin RBAC on AI model management endpoints and masks/hides API key', async () => {
    await aiService.updateConfig(
      {
        id: '00000000-0000-4000-8000-000000000a01',
        supabaseAuthId: 'super-token',
        email: 'super@pairly.app',
        displayName: 'Super Admin',
        role: AdminRoleCode.SUPER_ADMIN,
        permissions: Object.values(ADMIN_PERMISSIONS),
        isActive: true,
      },
      {
        enabled: true,
        preferredModels: ['openrouter/free', 'google/gemma-4-31b-it:free'],
        disabledModels: ['liquid/lfm-3-1.7b:free'],
        timeoutMs: 20000,
        maxRetries: 3,
        openRouterApiKey: 'sk-or-v1-secretadminkey9999',
      },
    );

    // SCORING_ADMIN cannot read or modify AI model settings
    const deniedModels = await request(app)
      .get('/api/v1/ai/models')
      .set('Authorization', 'Bearer scoring-token');
    expect(deniedModels.status).toBe(403);

    // QUESTION_ADMIN can inspect models + stats without leaking API key
    const allowedModels = await request(app)
      .get('/api/v1/ai/models')
      .set('Authorization', 'Bearer qadmin-token');
    expect(allowedModels.status).toBe(200);
    expect(allowedModels.body.data.preferredModels).toEqual([
      'openrouter/free',
      'google/gemma-4-31b-it:free',
    ]);
    expect(allowedModels.body.data.timeoutMs).toBe(20000);
    expect(allowedModels.body.data.maxRetries).toBe(3);
    expect(JSON.stringify(allowedModels.body)).not.toContain('secretadminkey9999');

    // QUESTION_ADMIN cannot overwrite SUPER_ADMIN config
    const deniedUpdate = await request(app)
      .put('/api/v1/ai/config')
      .set('Authorization', 'Bearer qadmin-token')
      .send({ timeoutMs: 15000 });
    expect(deniedUpdate.status).toBe(403);
  });
});
