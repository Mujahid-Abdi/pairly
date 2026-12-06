import {
  AdminRoleCode,
  GameAnswerType,
  GameContentSource,
  GameContentTone,
  GameDifficulty,
  GameType,
  Language,
  QuestionStatus,
  SystemSettingKey,
} from '@prisma/client';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma } = vi.hoisted(() => {
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `55555555-5555-4555-8555-${hex}`;
  };

  const state = {
    admins: new Map<string, any>(),
    categories: new Map<string, any>(),
    gameQuestions: new Map<string, any>(),
    translations: new Map<string, any>(),
    choices: new Map<string, any>(),
    choiceTranslations: new Map<string, any>(),
    moderationRecords: [] as any[],
    aiBatches: new Map<string, any>(),
    dailySelections: new Map<string, any>(),
    dailyChallenges: new Map<string, any>(),
    dailyChallengeItems: [] as any[],
    systemSettings: new Map<SystemSettingKey, any>(),
    prohibitedTerms: [] as any[],
    auditLogs: [] as any[],
    // Existing assessment tables — must NEVER be touched by game endpoints
    assessmentQuestions: new Map<string, any>(),
    individualScoringRules: [] as any[],
  };

  function hydrateGameQuestion(row: any) {
    if (!row) return null;
    const category = state.categories.get(row.categoryId) ?? null;
    const translations = [...state.translations.values()].filter(
      (t) => t.gameQuestionId === row.id,
    );
    const choices = [...state.choices.values()]
      .filter((c) => c.gameQuestionId === row.id)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((c) => ({
        ...c,
        translations: [...state.choiceTranslations.values()].filter(
          (ct) => ct.choiceId === c.id,
        ),
      }));
    const moderationRecords = state.moderationRecords
      .filter((mr) => mr.gameQuestionId === row.id)
      .map((mr) => {
        const adm = [...state.admins.values()].find(
          (a) => a.id === mr.moderatorAdminId,
        );
        return {
          ...mr,
          moderatorAdmin: adm ? { displayName: adm.displayName } : null,
        };
      });
    return {
      ...row,
      category,
      translations,
      choices,
      moderationRecords,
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
    prohibitedTerm: {
      findMany: vi.fn(async () => state.prohibitedTerms),
    },
    gameCategory: {
      findMany: vi.fn(async () => [...state.categories.values()]),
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
    gameAiGenerationBatch: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.aiBatches.set(row.id, row);
        return row;
      }),
    },
    gameQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const id = nextUuid();
        const row = {
          id,
          createdAt: new Date(),
          updatedAt: new Date(),
          reviewedByAdminId: null,
          reviewedAt: null,
          reviewNotes: null,
          archivedAt: null,
          archivedByAdminId: null,
          ...data,
        };
        delete row.translations;
        delete row.choices;
        delete row.moderationRecords;
        state.gameQuestions.set(id, row);

        for (const tr of data.translations?.create ?? []) {
          const trRow = { id: nextUuid(), gameQuestionId: id, ...tr };
          state.translations.set(trRow.id, trRow);
        }
        for (const ch of data.choices?.create ?? []) {
          const choiceId = nextUuid();
          const cRow = { id: choiceId, gameQuestionId: id, ...ch };
          delete cRow.translations;
          state.choices.set(choiceId, cRow);
          for (const ct of ch.translations?.create ?? []) {
            const ctRow = { id: nextUuid(), choiceId, ...ct };
            state.choiceTranslations.set(ctRow.id, ctRow);
          }
        }
        if (data.moderationRecords?.create) {
          state.moderationRecords.push({
            id: nextUuid(),
            gameQuestionId: id,
            createdAt: new Date(),
            ...data.moderationRecords.create,
          });
        }
        return hydrateGameQuestion(row);
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.gameQuestions.values()]
          .filter((row) => {
            if (where?.id?.not && row.id === where.id.not) return false;
            if (where?.id?.in && !where.id.in.includes(row.id)) return false;
            if (where?.gameType) {
              if (typeof where.gameType === 'string' && row.gameType !== where.gameType) {
                return false;
              }
              if (where.gameType?.in && !where.gameType.in.includes(row.gameType)) {
                return false;
              }
            }
            if (where?.categoryId && row.categoryId !== where.categoryId) return false;
            if (where?.source && row.source !== where.source) return false;
            if (where?.isActive !== undefined && row.isActive !== where.isActive) return false;
            if (where?.moderationStatus) {
              if (
                typeof where.moderationStatus === 'string' &&
                row.moderationStatus !== where.moderationStatus
              ) {
                return false;
              }
              if (
                where.moderationStatus?.in &&
                !where.moderationStatus.in.includes(row.moderationStatus)
              ) {
                return false;
              }
            }
            if (where?.translations?.some) {
              const trs = [...state.translations.values()].filter(
                (t) => t.gameQuestionId === row.id,
              );
              const match = trs.some(
                (t) =>
                  t.language === where.translations.some.language &&
                  t.isActive === where.translations.some.isActive,
              );
              if (!match) return false;
            }
            return true;
          })
          .map(hydrateGameQuestion);
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const row = state.gameQuestions.get(where.id);
        return hydrateGameQuestion(row);
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.gameQuestions.get(where.id);
        if (!row) throw new Error('Game question not found');
        Object.assign(row, data, { updatedAt: new Date() });
        return hydrateGameQuestion(row);
      }),
    },
    gameQuestionTranslation: {
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.translations.values()].filter((t) => {
          if (where?.language && t.language !== where.language) return false;
          if (where?.gameQuestion?.moderationStatus?.in) {
            const gq = state.gameQuestions.get(t.gameQuestionId);
            if (!gq || !where.gameQuestion.moderationStatus.in.includes(gq.moderationStatus)) {
              return false;
            }
          }
          return true;
        });
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        let count = 0;
        for (const [id, tr] of state.translations.entries()) {
          if (tr.gameQuestionId === where.gameQuestionId) {
            state.translations.delete(id);
            count += 1;
          }
        }
        return { count };
      }),
      createMany: vi.fn(async ({ data }: any) => {
        for (const item of data) {
          const row = { id: nextUuid(), ...item };
          state.translations.set(row.id, row);
        }
        return { count: data.length };
      }),
    },
    gameQuestionChoice: {
      deleteMany: vi.fn(async ({ where }: any) => {
        let count = 0;
        for (const [id, ch] of state.choices.entries()) {
          if (ch.gameQuestionId === where.gameQuestionId) {
            state.choices.delete(id);
            count += 1;
          }
        }
        return { count };
      }),
      create: vi.fn(async ({ data }: any) => {
        const choiceId = nextUuid();
        const cRow = { id: choiceId, ...data };
        delete cRow.translations;
        state.choices.set(choiceId, cRow);
        for (const ct of data.translations?.create ?? []) {
          const ctRow = { id: nextUuid(), choiceId, ...ct };
          state.choiceTranslations.set(ctRow.id, ctRow);
        }
        return cRow;
      }),
    },
    gameModerationRecord: {
      create: vi.fn(async ({ data }: any) => {
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.moderationRecords.push(row);
        return row;
      }),
    },
    dailyGameQuestionSelection: {
      findUnique: vi.fn(async ({ where }: any) => {
        const key = `${where.dateKey_language.dateKey}:${where.dateKey_language.language}`;
        const row = state.dailySelections.get(key) ?? null;
        if (!row) return null;
        return {
          ...row,
          gameQuestion: hydrateGameQuestion(state.gameQuestions.get(row.gameQuestionId)),
        };
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        return [...state.dailySelections.values()].filter((s) => {
          if (where?.language && s.language !== where.language) return false;
          if (where?.createdAt?.gte && s.createdAt < where.createdAt.gte) return false;
          return true;
        });
      }),
      create: vi.fn(async ({ data }: any) => {
        const key = `${data.dateKey}:${data.language}`;
        const row = { id: nextUuid(), createdAt: new Date(), ...data };
        state.dailySelections.set(key, row);
        return row;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        for (const [k, row] of state.dailySelections.entries()) {
          if (row.id === where.id) {
            Object.assign(row, data);
            state.dailySelections.set(k, row);
            return row;
          }
        }
        throw new Error('Daily selection not found');
      }),
    },
    dailyChallenge: {
      findMany: vi.fn(async () =>
        [...state.dailyChallenges.values()].map((dc) => ({
          ...dc,
          items: state.dailyChallengeItems
            .filter((i) => i.challengeId === dc.id)
            .map((i) => ({
              ...i,
              gameQuestion: hydrateGameQuestion(state.gameQuestions.get(i.gameQuestionId)),
            })),
        })),
      ),
      findUnique: vi.fn(async ({ where }: any) => state.dailyChallenges.get(where.id) ?? null),
      create: vi.fn(async ({ data }: any) => {
        const id = nextUuid();
        const row = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
        delete row.items;
        state.dailyChallenges.set(id, row);
        const createdItems = [];
        for (const item of data.items?.create ?? []) {
          const itemRow = { id: nextUuid(), challengeId: id, ...item };
          state.dailyChallengeItems.push(itemRow);
          createdItems.push({
            ...itemRow,
            gameQuestion: hydrateGameQuestion(state.gameQuestions.get(item.gameQuestionId)),
          });
        }
        return { ...row, items: createdItems };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = state.dailyChallenges.get(where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return {
          ...row,
          items: state.dailyChallengeItems
            .filter((i) => i.challengeId === row.id)
            .map((i) => ({
              ...i,
              gameQuestion: hydrateGameQuestion(state.gameQuestions.get(i.gameQuestionId)),
            })),
        };
      }),
    },
    dailyChallengeItem: {
      deleteMany: vi.fn(async ({ where }: any) => {
        state.dailyChallengeItems = state.dailyChallengeItems.filter(
          (i) => i.challengeId !== where.challengeId,
        );
      }),
      createMany: vi.fn(async ({ data }: any) => {
        for (const item of data) {
          state.dailyChallengeItems.push({ id: nextUuid(), ...item });
        }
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
import { encryptAiApiKey } from '../src/modules/ai/ai.crypto';
import { aiModelTracker } from '../src/modules/ai/ai.models';
import { ADMIN_PERMISSIONS } from '../src/modules/auth/auth.permissions';
import {
  dailyGameQuestionService,
  resolvePairlyDateKey,
} from '../src/modules/games/dailyGameQuestion.service';
import { gameService } from '../src/modules/games/game.service';

const questionAdminActor = {
  id: '00000000-0000-4000-8000-000000000b02',
  supabaseAuthId: 'qadmin-token',
  email: 'qadmin@pairly.app',
  displayName: 'Question Admin',
  role: AdminRoleCode.QUESTION_ADMIN,
  permissions: [ADMIN_PERMISSIONS.ADMIN_READ, ADMIN_PERMISSIONS.QUESTIONS_MANAGE],
  isActive: true,
};

describe('Pairly Game Content Management System (Foundation)', () => {
  let catFunnyId: string;

  beforeEach(() => {
    state.admins.clear();
    state.categories.clear();
    state.gameQuestions.clear();
    state.translations.clear();
    state.choices.clear();
    state.choiceTranslations.clear();
    state.moderationRecords = [];
    state.aiBatches.clear();
    state.dailySelections.clear();
    state.dailyChallenges.clear();
    state.dailyChallengeItems = [];
    state.systemSettings.clear();
    state.prohibitedTerms = [];
    state.auditLogs = [];
    state.assessmentQuestions.clear();
    state.individualScoringRules = [];
    aiModelTracker.resetForTesting();

    state.admins.set('super-token', {
      id: '00000000-0000-4000-8000-000000000b01',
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
      ...questionAdminActor,
      role: {
        code: AdminRoleCode.QUESTION_ADMIN,
        rolePermissions: questionAdminActor.permissions.map((code) => ({
          permission: { code },
        })),
      },
    });
    state.admins.set('scoring-token', {
      id: '00000000-0000-4000-8000-000000000b03',
      supabaseAuthId: 'scoring-token',
      email: 'scoring@pairly.app',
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

    catFunnyId = '55555555-5555-4555-8555-000000000c01';
    state.categories.set(catFunnyId, {
      id: catFunnyId,
      code: 'FUNNY_RIDICULOUS',
      nameEn: 'Funny & Ridiculous',
      nameOm: 'Kofalchiisaa',
      nameAm: 'አስቂኝ',
      description: 'Fun questions',
      isActive: true,
      displayOrder: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it('enforces RBAC on /api/v1/games/* and manages trilingual game questions & type rules', async () => {
    // SCORING_ADMIN denied
    const denied = await request(app)
      .get('/api/v1/games/overview')
      .set('Authorization', 'Bearer scoring-token');
    expect(denied.status).toBe(403);

    // WOULD_YOU_RATHER rejects identical choices or wrong choice count
    const invalidWyr = await request(app)
      .post('/api/v1/games/questions')
      .set('Authorization', 'Bearer qadmin-token')
      .send({
        gameType: GameType.WOULD_YOU_RATHER,
        categoryId: catFunnyId,
        translations: [
          { language: Language.ENGLISH, text: 'Would you rather laugh or cry?' },
        ],
        choices: [
          {
            choiceKey: 'CHOICE_A',
            displayOrder: 1,
            translations: [{ language: Language.ENGLISH, label: 'Same choice' }],
          },
          {
            choiceKey: 'CHOICE_B',
            displayOrder: 2,
            translations: [{ language: Language.ENGLISH, label: 'Same choice' }],
          },
        ],
      });
    expect(invalidWyr.status).toBe(400);

    // Create valid open-ended QUICK_FIRE without forced MCQ options
    const createdQf = await request(app)
      .post('/api/v1/games/questions')
      .set('Authorization', 'Bearer qadmin-token')
      .send({
        gameType: GameType.QUICK_FIRE,
        categoryId: catFunnyId,
        tone: GameContentTone.FUNNY_PLAYFUL,
        difficulty: GameDifficulty.EASY,
        tags: ['animals', 'comedy'],
        translations: [
          {
            language: Language.ENGLISH,
            text: 'If animals could talk, which one would be the rudest?',
          },
          {
            language: Language.AFAN_OROMO,
            text: 'Bineensonni osoo dubbachuu dandaʼanii kamtu baayʼee nama tuffata?',
          },
          {
            language: Language.AMHARIC,
            text: 'እንስሳት መናገር ቢችሉ ከሁሉም በላይ ባለጌ የሚሆነው የቱ ነው?',
          },
        ],
      });
    expect(createdQf.status).toBe(201);
    const qfId = createdQf.body.data.question.id;
    expect(createdQf.body.data.question.answerType).toBe(GameAnswerType.OPEN_ENDED);
    expect(createdQf.body.data.question.choices).toHaveLength(0);
    expect(createdQf.body.data.question.languageCompleteness).toBe(
      'COMPLETE_TRILINGUAL',
    );
    expect(createdQf.body.data.question.moderationStatus).toBe(QuestionStatus.DRAFT);

    // Edit question
    const edited = await request(app)
      .patch(`/api/v1/games/questions/${qfId}`)
      .set('Authorization', 'Bearer qadmin-token')
      .send({ difficulty: GameDifficulty.MEDIUM });
    expect(edited.status).toBe(200);
    expect(edited.body.data.question.difficulty).toBe(GameDifficulty.MEDIUM);

    // Moderation lifecycle: DRAFT -> PENDING_REVIEW -> APPROVED -> ARCHIVED
    const submitted = await request(app)
      .post(`/api/v1/games/questions/${qfId}/submit-review`)
      .set('Authorization', 'Bearer qadmin-token');
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.question.moderationStatus).toBe(
      QuestionStatus.PENDING_REVIEW,
    );

    const approved = await request(app)
      .post(`/api/v1/games/questions/${qfId}/approve`)
      .set('Authorization', 'Bearer qadmin-token')
      .send({ reviewNotes: 'Hilarious and clean' });
    expect(approved.status).toBe(200);
    expect(approved.body.data.question.moderationStatus).toBe(
      QuestionStatus.APPROVED,
    );

    const detail = await request(app)
      .get(`/api/v1/games/questions/${qfId}`)
      .set('Authorization', 'Bearer qadmin-token');
    expect(detail.status).toBe(200);
    expect(detail.body.data.question.moderationRecords.length).toBeGreaterThanOrEqual(2);

    // Existing assessment tables remain completely untouched
    expect(state.assessmentQuestions.size).toBe(0);
    expect(state.individualScoringRules).toHaveLength(0);
  });

  it('prevents duplicate and near-duplicate game questions without deleting existing records', async () => {
    const first = await gameService.createQuestion(questionAdminActor, {
      gameType: GameType.WHO_IS_MORE_LIKELY,
      categoryId: catFunnyId,
      tone: GameContentTone.FUNNY_PLAYFUL,
      difficulty: GameDifficulty.EASY,
      tags: ['laughing'],
      translations: [
        {
          language: Language.ENGLISH,
          text: 'Who is more likely to laugh during a serious conversation?',
        },
      ],
      choices: [],
    });

    await expect(
      gameService.createQuestion(questionAdminActor, {
        gameType: GameType.WHO_IS_MORE_LIKELY,
        categoryId: catFunnyId,
        tone: GameContentTone.FUNNY_PLAYFUL,
        difficulty: GameDifficulty.EASY,
        tags: [],
        translations: [
          {
            language: Language.ENGLISH,
            text: 'Who is most likely to laugh in a serious conversation?',
          },
        ],
        choices: [],
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      details: { code: 'GAME_QUESTION_DUPLICATE_CONFLICT' },
    });

    // Existing question stays completely untouched
    expect(state.gameQuestions.has(first.id)).toBe(true);
  });

  it('reuses shared OpenRouter fallback & quality pipeline for AI game generation without publishing unreviewed items', async () => {
    state.systemSettings.set(SystemSettingKey.AI_GENERATION_CONFIG, {
      key: SystemSettingKey.AI_GENERATION_CONFIG,
      value: {
        enabled: true,
        model: 'particle-ai/particle-1:free',
        preferredModels: ['particle-ai/particle-1:free', 'openrouter/free'],
        systemInstructions: 'Keep it funny',
        restrictions: 'Respectful',
        defaultOptionsCount: 4,
        encryptedApiKey: encryptAiApiKey('sk-or-test-game-ai-key'),
      },
    });

    const modelsAttempted: string[] = [];
    const fallbackFetch = vi.fn(async (_url: string, init: any) => {
      const parsed = JSON.parse(String(init.body));
      modelsAttempted.push(parsed.model);
      if (modelsAttempted.length === 1) {
        return {
          ok: false,
          status: 429,
          text: async () => 'Upstream 429 rate limit',
        } as unknown as Response;
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          usage: { total_tokens: 240 },
          choices: [
            {
              message: {
                content: JSON.stringify({
                  questions: [
                    {
                      tone: 'FUNNY_PLAYFUL',
                      difficulty: 'EASY',
                      tags: ['glitter', 'comedy'],
                      translations: {
                        ENGLISH: {
                          text: 'Would you rather sneeze glitter or sweat orange juice?',
                        },
                        AFAN_OROMO: {
                          text: 'Calqabaa haxxiffachuu moo dafqa burtukaanaa dafquu filatta?',
                        },
                        AMHARIC: {
                          text: 'የሚያብረቀርቅ ነገር ማስነጠስ ትመርጣለህ ወይስ የብርቱካን ጭማቂ ማላብ?',
                        },
                      },
                      choices: {
                        choiceA: {
                          translations: {
                            ENGLISH: { label: 'Sneeze glitter' },
                            AFAN_OROMO: { label: 'Calqabaa haxxiffachuu' },
                            AMHARIC: { label: 'የሚያብረቀርቅ ማስነጠስ' },
                          },
                        },
                        choiceB: {
                          translations: {
                            ENGLISH: { label: 'Sweat orange juice' },
                            AFAN_OROMO: { label: 'Dafqa burtukaanaa' },
                            AMHARIC: { label: 'የብርቱካን ጭማቂ ማላብ' },
                          },
                        },
                      },
                    },
                  ],
                }),
              },
            },
          ],
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const generated = await gameService.generateGameQuestionBatch(
      questionAdminActor,
      {
        gameType: GameType.WOULD_YOU_RATHER,
        categoryId: catFunnyId,
        targetLanguages: [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC],
        count: 1,
      },
      '127.0.0.1',
      fallbackFetch,
    );

    expect(modelsAttempted).toEqual([
      'particle-ai/particle-1:free',
      'openrouter/free',
    ]);
    expect(generated.batch.model).toBe('openrouter/free');
    expect(generated.questions).toHaveLength(1);
    const created = generated.questions[0]!;
    expect(created.source).toBe(GameContentSource.AI);
    expect(created.moderationStatus).toBe(QuestionStatus.PENDING_REVIEW);
    expect(created.choices).toHaveLength(2);
    // Assessment AI tables untouched
    expect(state.assessmentQuestions.size).toBe(0);
  });

  it('keeps Daily Question consistent per (dateKey, language), excludes unapproved/inactive items, and avoids repeats across days', async () => {
    expect(resolvePairlyDateKey(new Date('2026-12-06T22:00:00.000Z'), 'Africa/Addis_Ababa').dateKey).toBe(
      '2026-12-07',
    );

    // Unapproved DRAFT and inactive APPROVED must NEVER be selected
    await gameService.createQuestion(questionAdminActor, {
      gameType: GameType.DAILY_QUESTION,
      categoryId: catFunnyId,
      tone: GameContentTone.FUNNY_PLAYFUL,
      difficulty: GameDifficulty.EASY,
      tags: [],
      translations: [{ language: Language.ENGLISH, text: 'Draft only daily question' }],
      choices: [],
    });

    const inactiveApproved = await gameService.createQuestion(questionAdminActor, {
      gameType: GameType.DAILY_QUESTION,
      categoryId: catFunnyId,
      tone: GameContentTone.FUNNY_PLAYFUL,
      difficulty: GameDifficulty.EASY,
      tags: [],
      translations: [{ language: Language.ENGLISH, text: 'Inactive approved question' }],
      choices: [],
    });
    await gameService.approveQuestion(questionAdminActor, inactiveApproved.id, {});
    await gameService.setQuestionActiveStatus(
      questionAdminActor,
      inactiveApproved.id,
      false,
    );

    const eligible1 = await gameService.createQuestion(questionAdminActor, {
      gameType: GameType.DAILY_QUESTION,
      categoryId: catFunnyId,
      tone: GameContentTone.FUNNY_PLAYFUL,
      difficulty: GameDifficulty.EASY,
      tags: [],
      translations: [
        { language: Language.ENGLISH, text: 'Eligible daily question one' },
        { language: Language.AMHARIC, text: 'የዕለቱ ጥያቄ አንድ' },
      ],
      choices: [],
    });
    await gameService.approveQuestion(questionAdminActor, eligible1.id, {});

    const eligible2 = await gameService.createQuestion(questionAdminActor, {
      gameType: GameType.QUICK_FIRE,
      categoryId: catFunnyId,
      tone: GameContentTone.THOUGHTFUL,
      difficulty: GameDifficulty.EASY,
      tags: [],
      translations: [
        { language: Language.ENGLISH, text: 'Eligible quick fire reused as daily two' },
      ],
      choices: [],
    });
    await gameService.approveQuestion(questionAdminActor, eligible2.id, {});

    // First call & repeated call on same dateKey must return the exact same question
    const day1First = await dailyGameQuestionService.getOrSelectDailyQuestion({
      language: Language.ENGLISH,
      dateKey: '2026-12-06',
    });
    const day1Repeat = await dailyGameQuestionService.getOrSelectDailyQuestion({
      language: Language.ENGLISH,
      dateKey: '2026-12-06',
    });
    expect(day1First.question).not.toBeNull();
    expect(day1First.question!.id).toBe(eligible1.id);
    expect(day1Repeat.question!.id).toBe(day1First.question!.id);

    // Different day avoids day 1's question and reuses eligible2 from approved library cleanly
    const day2 = await dailyGameQuestionService.getOrSelectDailyQuestion({
      language: Language.ENGLISH,
      dateKey: '2026-12-07',
    });
    expect(day2.question!.id).toBe(eligible2.id);
    expect(day2.reusedFromLibrary).toBe(true);

    // Amharic only picks eligible1 (the only approved active question with AMHARIC translation)
    const day1Am = await dailyGameQuestionService.getOrSelectDailyQuestion({
      language: Language.AMHARIC,
      dateKey: '2026-12-06',
    });
    expect(day1Am.question!.id).toBe(eligible1.id);
  });
});
