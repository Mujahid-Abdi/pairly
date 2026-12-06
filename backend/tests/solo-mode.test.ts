import {
  AccountStatus,
  GameAnswerStatus,
  GameAnswerType,
  GameContentSource,
  GameContentTone,
  GameDifficulty,
  GameSessionMode,
  GameSessionStatus,
  GameType,
  Language,
  Prisma,
  QuestionStatus,
} from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma } = vi.hoisted(() => {
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `77777777-7777-4777-8777-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    categories: new Map<string, any>(),
    gameQuestions: new Map<string, any>(),
    translations: new Map<string, any>(),
    choices: new Map<string, any>(),
    choiceTranslations: new Map<string, any>(),
    dailySelections: new Map<string, any>(),
    gameSessions: new Map<string, any>(),
    gameAnswers: new Map<string, any>(),
    botSessionStates: new Map<string, any>(),
  };

  function hydrateQuestion(row: any) {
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
    return {
      ...row,
      category,
      translations,
      choices,
    };
  }

  function hydrateAnswer(row: any) {
    if (!row) return null;
    const session = state.gameSessions.get(row.sessionId) ?? null;
    const gameQuestion = hydrateQuestion(state.gameQuestions.get(row.gameQuestionId));
    return {
      ...row,
      session,
      gameQuestion,
    };
  }

  function hydrateSession(row: any) {
    if (!row) return null;
    const answers = [...state.gameAnswers.values()]
      .filter((a) => a.sessionId === row.id)
      .sort((a, b) => a.questionOrder - b.questionOrder)
      .map(hydrateAnswer);
    return {
      ...row,
      answers,
    };
  }

  const client: any = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id) {
          return state.users.get(where.id) ?? null;
        }
        if (where?.telegramId !== undefined) {
          for (const u of state.users.values()) {
            if (u.telegramId === where.telegramId) return u;
          }
        }
        return null;
      }),
    },
    botSessionState: {
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const key = `${where.telegramId_flowKind.telegramId}:${where.telegramId_flowKind.flowKind}`;
        const row = {
          telegramId: where.telegramId_flowKind.telegramId,
          flowKind: where.telegramId_flowKind.flowKind,
          ...(state.botSessionStates.has(key) ? update : create),
        };
        state.botSessionStates.set(key, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const key = `${where.telegramId_flowKind.telegramId}:${where.telegramId_flowKind.flowKind}`;
        return state.botSessionStates.get(key) ?? null;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const key = `${where.telegramId}:${where.flowKind}`;
        const deleted = state.botSessionStates.delete(key) ? 1 : 0;
        return { count: deleted };
      }),
    },
    gameQuestion: {
      findMany: vi.fn(async ({ where }: any = {}) => {
        let rows = [...state.gameQuestions.values()].map(hydrateQuestion);
        if (where?.gameType) {
          if (typeof where.gameType === 'string') {
            rows = rows.filter((q) => q.gameType === where.gameType);
          } else if (where.gameType.in) {
            rows = rows.filter((q) => where.gameType.in.includes(q.gameType));
          }
        }
        if (where?.moderationStatus) {
          rows = rows.filter((q) => q.moderationStatus === where.moderationStatus);
        }
        if (where?.isActive !== undefined) {
          rows = rows.filter((q) => q.isActive === where.isActive);
        }
        if (where?.translations?.some) {
          const someFilter = where.translations.some;
          rows = rows.filter((q) =>
            q.translations.some(
              (t: any) =>
                (someFilter.language ? t.language === someFilter.language : true) &&
                (someFilter.isActive !== undefined
                  ? t.isActive === someFilter.isActive
                  : true),
            ),
          );
        }
        return rows;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const q = state.gameQuestions.get(where.id);
        return q ? hydrateQuestion(q) : null;
      }),
    },
    dailyGameQuestionSelection: {
      findUnique: vi.fn(async ({ where }: any) => {
        const key = `${where.dateKey_language.dateKey}:${where.dateKey_language.language}`;
        const row = state.dailySelections.get(key);
        if (!row) return null;
        return {
          ...row,
          gameQuestion: hydrateQuestion(state.gameQuestions.get(row.gameQuestionId)),
        };
      }),
      findMany: vi.fn(async ({ where }: any = {}) => {
        let rows = [...state.dailySelections.values()];
        if (where?.language) {
          rows = rows.filter((r) => r.language === where.language);
        }
        if (where?.dateKey?.gte) {
          rows = rows.filter((r) => r.dateKey >= where.dateKey.gte);
        }
        return rows.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
      }),
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const key = `${where.dateKey_language.dateKey}:${where.dateKey_language.language}`;
        const existing = state.dailySelections.get(key);
        const now = new Date();
        const saved = existing
          ? { ...existing, ...update, updatedAt: now }
          : {
              id: nextUuid(),
              ...create,
              createdAt: now,
              updatedAt: now,
            };
        state.dailySelections.set(key, saved);
        return {
          ...saved,
          gameQuestion: hydrateQuestion(state.gameQuestions.get(saved.gameQuestionId)),
        };
      }),
      create: vi.fn(async ({ data }: any) => {
        const key = `${data.dateKey}:${data.language}`;
        if (state.dailySelections.has(key)) {
          throw new Prisma.PrismaClientKnownRequestError(
            'Unique constraint failed on (dateKey, language)',
            { code: 'P2002', clientVersion: '6.19.3' },
          );
        }
        const now = new Date();
        const saved = {
          id: nextUuid(),
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        state.dailySelections.set(key, saved);
        return {
          ...saved,
          gameQuestion: hydrateQuestion(state.gameQuestions.get(saved.gameQuestionId)),
        };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const entry = [...state.dailySelections.entries()].find(
          ([, row]) => row.id === where.id,
        );
        if (!entry) throw new Error('DailyGameQuestionSelection not found');
        const [key, existing] = entry;
        const updated = { ...existing, ...data, updatedAt: new Date() };
        state.dailySelections.set(key, updated);
        return {
          ...updated,
          gameQuestion: hydrateQuestion(state.gameQuestions.get(updated.gameQuestionId)),
        };
      }),
    },
    gameSession: {
      findFirst: vi.fn(async ({ where }: any) => {
        let rows = [...state.gameSessions.values()];
        if (where?.userId) rows = rows.filter((s) => s.userId === where.userId);
        if (where?.gameType) rows = rows.filter((s) => s.gameType === where.gameType);
        if (where?.mode) rows = rows.filter((s) => s.mode === where.mode);
        if (where?.status) rows = rows.filter((s) => s.status === where.status);
        rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return rows[0] ? hydrateSession(rows[0]) : null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const row = state.gameSessions.get(where.id);
        return row ? hydrateSession(row) : null;
      }),
      findMany: vi.fn(async ({ where, take }: any = {}) => {
        let rows = [...state.gameSessions.values()];
        if (where?.userId) rows = rows.filter((s) => s.userId === where.userId);
        if (where?.mode) rows = rows.filter((s) => s.mode === where.mode);
        rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        if (take) rows = rows.slice(0, take);
        return rows.map(hydrateSession);
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const sessionId = nextUuid();
        const { answers, ...sessionFields } = data;

        // Enforce Daily Question partial unique index on (userId, dateKey)
        const answersToCreate = answers?.create
          ? Array.isArray(answers.create)
            ? answers.create
            : [answers.create]
          : [];
        for (const a of answersToCreate) {
          if (a.dateKey) {
            const dup = [...state.gameAnswers.values()].find(
              (existing) =>
                existing.userId === a.userId && existing.dateKey === a.dateKey,
            );
            if (dup) {
              throw new Prisma.PrismaClientKnownRequestError(
                'Unique constraint failed on the fields: (userId, dateKey)',
                { code: 'P2002', clientVersion: '6.19.3' },
              );
            }
          }
        }

        const sessionRow = {
          id: sessionId,
          completedAt: null,
          perQuestionTimerSeconds: null,
          ...sessionFields,
          createdAt: sessionFields.startedAt ?? now,
          updatedAt: now,
        };
        state.gameSessions.set(sessionId, sessionRow);

        for (const a of answersToCreate) {
          const ansId = nextUuid();
          state.gameAnswers.set(ansId, {
            id: ansId,
            sessionId,
            textAnswer: null,
            selectedChoiceKey: null,
            timerDeadlineAt: null,
            completedAt: null,
            dateKey: null,
            ...a,
            createdAt: a.startedAt ?? now,
            updatedAt: now,
          });
        }

        return hydrateSession(sessionRow);
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = state.gameSessions.get(where.id);
        if (!existing) throw new Error('GameSession not found');
        const updated = { ...existing, ...data, updatedAt: new Date() };
        state.gameSessions.set(where.id, updated);
        return hydrateSession(updated);
      }),
      delete: vi.fn(async ({ where }: any) => {
        const existing = state.gameSessions.get(where.id);
        if (!existing) throw new Error('GameSession not found');
        state.gameSessions.delete(where.id);
        for (const [ansId, ans] of state.gameAnswers.entries()) {
          if (ans.sessionId === where.id) {
            state.gameAnswers.delete(ansId);
          }
        }
        return existing;
      }),
    },
    gameAnswer: {
      findUnique: vi.fn(async ({ where }: any) => {
        const row = state.gameAnswers.get(where.id);
        return row ? hydrateAnswer(row) : null;
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        const rows = [...state.gameAnswers.values()].filter((a) => {
          if (where?.userId && a.userId !== where.userId) return false;
          if (where?.dateKey && a.dateKey !== where.dateKey) return false;
          if (where?.answerStatus && a.answerStatus !== where.answerStatus) return false;
          return true;
        });
        return rows[0] ? hydrateAnswer(rows[0]) : null;
      }),
      findMany: vi.fn(async ({ where, take }: any = {}) => {
        let rows = [...state.gameAnswers.values()];
        if (where?.userId) rows = rows.filter((a) => a.userId === where.userId);
        if (where?.gameQuestionId?.in) {
          rows = rows.filter((a) => where.gameQuestionId.in.includes(a.gameQuestionId));
        }
        if (where?.dateKey?.not === null) {
          rows = rows.filter((a) => a.dateKey !== null);
        }
        if (where?.answerStatus) {
          rows = rows.filter((a) => a.answerStatus === where.answerStatus);
        }
        rows.sort((a, b) => {
          const dk = (b.dateKey ?? '').localeCompare(a.dateKey ?? '');
          if (dk !== 0) return dk;
          return b.createdAt.getTime() - a.createdAt.getTime();
        });
        if (take) rows = rows.slice(0, take);
        return rows.map(hydrateAnswer);
      }),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const id = nextUuid();
        const row = {
          id,
          textAnswer: null,
          selectedChoiceKey: null,
          timerDeadlineAt: null,
          completedAt: null,
          dateKey: null,
          ...data,
          createdAt: data.startedAt ?? now,
          updatedAt: now,
        };
        state.gameAnswers.set(id, row);
        return hydrateAnswer(row);
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = state.gameAnswers.get(where.id);
        if (!existing) throw new Error('GameAnswer not found');
        const updated = { ...existing, ...data, updatedAt: new Date() };
        state.gameAnswers.set(where.id, updated);
        return hydrateAnswer(updated);
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, ans] of state.gameAnswers.entries()) {
          if (where?.id && ans.id !== where.id) continue;
          if (where?.sessionId && ans.sessionId !== where.sessionId) continue;
          if (where?.answerStatus && ans.answerStatus !== where.answerStatus) continue;
          state.gameAnswers.set(id, { ...ans, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    $transaction: vi.fn(async (fn: any) => fn(client)),
  };

  return { state, mockPrisma: client };
});

vi.mock('../src/database/prisma', () => ({
  prisma: mockPrisma,
}));

import { soloGameService } from '../src/modules/games/soloGame.service';
import {
  clearSoloGameDraft,
  handleDeleteSoloSessionAction,
  handleOpenDailyQuestionAction,
  handlePickWouldYouRatherAction,
  handlePlayTogetherComingSoonAction,
  handleSkipQuickFireAction,
  handleSkipWouldYouRatherAction,
  handleSoloDailyHistoryAction,
  handleSoloGameTextInput,
  handleSoloHistoryAction,
  handleSoloMenuCommand,
  handleSoloSessionDetailAction,
  handleStartDailyAnswerAction,
  handleStartQuickFireAction,
  handleStartWouldYouRatherAction,
} from '../src/bot/soloGameHandlers';

let seedSeq = 1;
function uuid(prefix: string): string {
  const n = (seedSeq++).toString(16).padStart(12, '0');
  return `${prefix}0000-0000-4000-8000-${n}`;
}

function seedCategory(code = 'FUN_ICEBREAKER') {
  const id = uuid('cat-');
  state.categories.set(id, {
    id,
    code,
    nameEn: 'Fun & Icebreaker',
    nameOm: 'Tapha fi Walbaruu',
    nameAm: 'አዝናኝ እና መግባቢያ',
    isActive: true,
    displayOrder: 1,
  });
  return id;
}

function seedQuestion(params: {
  gameType: GameType;
  categoryId: string;
  moderationStatus?: QuestionStatus;
  isActive?: boolean;
  translations: Partial<Record<Language, { text: string; isActive?: boolean }>>;
  choices?: {
    choiceA: Partial<Record<Language, string>>;
    choiceB: Partial<Record<Language, string>>;
  };
}) {
  const qId = uuid('qst-');
  const now = new Date();
  state.gameQuestions.set(qId, {
    id: qId,
    gameType: params.gameType,
    categoryId: params.categoryId,
    answerType:
      params.gameType === GameType.WOULD_YOU_RATHER
        ? GameAnswerType.CHOICE_A_B
        : GameAnswerType.OPEN_TEXT,
    tone: GameContentTone.FUNNY,
    difficulty: GameDifficulty.LIGHT,
    tags: ['playful'],
    source: GameContentSource.ADMIN_CREATED,
    moderationStatus: params.moderationStatus ?? QuestionStatus.APPROVED,
    isActive: params.isActive ?? true,
    createdAt: now,
    updatedAt: now,
  });

  for (const [langKey, val] of Object.entries(params.translations)) {
    if (!val) continue;
    const tId = uuid('trn-');
    state.translations.set(tId, {
      id: tId,
      gameQuestionId: qId,
      language: langKey as Language,
      text: val.text,
      promptHint: null,
      isActive: val.isActive ?? true,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (params.choices) {
    const choiceAId = uuid('cha-');
    const choiceBId = uuid('chb-');
    state.choices.set(choiceAId, {
      id: choiceAId,
      gameQuestionId: qId,
      choiceKey: 'CHOICE_A',
      displayOrder: 1,
      isActive: true,
    });
    state.choices.set(choiceBId, {
      id: choiceBId,
      gameQuestionId: qId,
      choiceKey: 'CHOICE_B',
      displayOrder: 2,
      isActive: true,
    });

    for (const [langKey, label] of Object.entries(params.choices.choiceA)) {
      if (!label) continue;
      const ctId = uuid('cta-');
      state.choiceTranslations.set(ctId, {
        id: ctId,
        choiceId: choiceAId,
        language: langKey as Language,
        label,
      });
    }
    for (const [langKey, label] of Object.entries(params.choices.choiceB)) {
      if (!label) continue;
      const ctId = uuid('ctb-');
      state.choiceTranslations.set(ctId, {
        id: ctId,
        choiceId: choiceBId,
        language: langKey as Language,
        label,
      });
    }
  }

  return qId;
}

function seedUser(params: {
  telegramId: bigint;
  displayName: string;
  preferredLanguage?: Language;
  accountStatus?: AccountStatus;
}) {
  const id = uuid('usr-');
  state.users.set(id, {
    id,
    telegramId: params.telegramId,
    displayName: params.displayName,
    preferredLanguage: params.preferredLanguage ?? Language.ENGLISH,
    accountStatus: params.accountStatus ?? AccountStatus.ACTIVE,
  });
  return id;
}

function makeFakeCtx() {
  const replies: Array<{ text: string; extra?: any }> = [];
  const ctx: any = {
    reply: vi.fn(async (text: string, extra?: any) => {
      replies.push({ text, extra });
      return { message_id: replies.length };
    }),
  };
  return { ctx, replies };
}

describe('Pairly Solo Mode', () => {
  let categoryId: string;
  let userAId: string;
  let userBId: string;
  const telegramA = 9001001n;
  const telegramB = 9001002n;

  beforeEach(() => {
    state.users.clear();
    state.categories.clear();
    state.gameQuestions.clear();
    state.translations.clear();
    state.choices.clear();
    state.choiceTranslations.clear();
    state.dailySelections.clear();
    state.gameSessions.clear();
    state.gameAnswers.clear();
    state.botSessionStates.clear();
    clearSoloGameDraft(telegramA);
    clearSoloGameDraft(telegramB);

    categoryId = seedCategory();
    userAId = seedUser({
      telegramId: telegramA,
      displayName: 'Abebe',
      preferredLanguage: Language.ENGLISH,
    });
    userBId = seedUser({
      telegramId: telegramB,
      displayName: 'Chaltu',
      preferredLanguage: Language.AFAN_OROMO,
    });
  });

  it('starts Quick Fire Solo with up to 10 approved unique questions and excludes unapproved/inactive/other-language items', async () => {
    for (let i = 1; i <= 12; i += 1) {
      seedQuestion({
        gameType: GameType.QUICK_FIRE,
        categoryId,
        translations: {
          [Language.ENGLISH]: { text: `EN Quick Fire #${i}` },
          [Language.AFAN_OROMO]: { text: `OM Quick Fire #${i}` },
        },
      });
    }

    // Add disallowed candidates that must NEVER appear
    seedQuestion({
      gameType: GameType.QUICK_FIRE,
      categoryId,
      moderationStatus: QuestionStatus.DRAFT,
      translations: { [Language.ENGLISH]: { text: 'DRAFT MUST NOT APPEAR' } },
    });
    seedQuestion({
      gameType: GameType.QUICK_FIRE,
      categoryId,
      isActive: false,
      translations: { [Language.ENGLISH]: { text: 'INACTIVE MUST NOT APPEAR' } },
    });
    seedQuestion({
      gameType: GameType.QUICK_FIRE,
      categoryId,
      translations: {
        [Language.ENGLISH]: { text: 'DISABLED EN TRANSLATION', isActive: false },
        [Language.AFAN_OROMO]: { text: 'OM ONLY ACTIVE' },
      },
    });

    const start = await soloGameService.startOrResumeQuickFire({
      userId: userAId,
      language: Language.ENGLISH,
    });

    expect(start.kind).toBe('PROMPT');
    if (start.kind !== 'PROMPT') return;

    expect(start.resumed).toBe(false);
    expect(start.prompt.totalQuestions).toBe(10);
    expect(start.prompt.timerSeconds).toBe(15);

    const detail = await soloGameService.getUserSessionDetail(
      userAId,
      start.prompt.sessionId,
    );
    expect(detail.items).toHaveLength(10);

    const qIds = new Set(detail.items.map((item) => item.questionId));
    expect(qIds.size).toBe(10);
    for (const item of detail.items) {
      expect(item.questionText).not.toContain('DRAFT MUST NOT APPEAR');
      expect(item.questionText).not.toContain('INACTIVE MUST NOT APPEAR');
      expect(item.questionText).not.toContain('DISABLED EN TRANSLATION');
    }
  });

  it('fails clearly with no silent fallback to English when requested language has no approved questions', async () => {
    seedQuestion({
      gameType: GameType.QUICK_FIRE,
      categoryId,
      translations: {
        [Language.ENGLISH]: { text: 'English only prompt' },
      },
    });

    await expect(
      soloGameService.startOrResumeQuickFire({
        userId: userBId,
        language: Language.AMHARIC,
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
      details: { code: 'SOLO_NO_QUESTIONS_IN_LANGUAGE', language: Language.AMHARIC },
    });

    // Update user B to Amharic and test handler response
    state.users.get(userBId).preferredLanguage = Language.AMHARIC;
    const { ctx, replies } = makeFakeCtx();
    await handleStartQuickFireAction(ctx, telegramB, false);

    expect(replies).toHaveLength(1);
    expect(replies[0]!.text).toContain('አማርኛ');
    expect(replies[0]!.text).not.toContain('English only prompt');
  });

  it('handles Quick Fire answers, timer expiry, skipping, idempotent double-submit, resume, and final summary', async () => {
    for (let i = 1; i <= 4; i += 1) {
      seedQuestion({
        gameType: GameType.QUICK_FIRE,
        categoryId,
        translations: { [Language.ENGLISH]: { text: `QF Question ${i}` } },
      });
    }

    const t0 = new Date('2026-12-06T10:00:00.000Z');
    const started = await soloGameService.startOrResumeQuickFire({
      userId: userAId,
      language: Language.ENGLISH,
      timerSeconds: 15,
      now: t0,
    });
    expect(started.kind).toBe('PROMPT');
    if (started.kind !== 'PROMPT') return;

    // 1) Submit valid answer within deadline (at +5s)
    const q1Res = await soloGameService.submitQuickFireAnswer({
      userId: userAId,
      sessionId: started.prompt.sessionId,
      answerId: started.prompt.answerId,
      textAnswer: 'Pizza with extra cheese',
      now: new Date(t0.getTime() + 5000),
    });
    expect(q1Res.outcome).toBe('ANSWERED');
    expect('nextPrompt' in q1Res).toBe(true);
    if (!('nextPrompt' in q1Res)) return;

    // Idempotent duplicate submission for Q1 does not overwrite or crash
    const dupRes = await soloGameService.submitQuickFireAnswer({
      userId: userAId,
      sessionId: started.prompt.sessionId,
      answerId: started.prompt.answerId,
      textAnswer: 'Late duplicate override attempt',
      now: new Date(t0.getTime() + 6000),
    });
    expect(dupRes.outcome).toBe('ALREADY_PROCESSED');

    // Resume mid-session before finishing Q2: Q1 remains saved and Q2 gets fresh deadline
    const resumed = await soloGameService.startOrResumeQuickFire({
      userId: userAId,
      language: Language.ENGLISH,
      now: new Date(t0.getTime() + 10000),
    });
    expect(resumed.kind).toBe('PROMPT');
    if (resumed.kind !== 'PROMPT') return;
    expect(resumed.resumed).toBe(true);
    expect(resumed.prompt.answerId).toBe(q1Res.nextPrompt.answerId);

    // 2) Submit Q2 after deadline (+25s after fresh +15s deadline) => TIMED_OUT
    const q2Res = await soloGameService.submitQuickFireAnswer({
      userId: userAId,
      sessionId: resumed.prompt.sessionId,
      answerId: resumed.prompt.answerId,
      textAnswer: 'Too late answer',
      now: new Date(t0.getTime() + 40000),
    });
    expect(q2Res.outcome).toBe('TIMED_OUT');
    expect('nextPrompt' in q2Res).toBe(true);
    if (!('nextPrompt' in q2Res)) return;

    // 3) Skip Q3
    const q3Skip = await soloGameService.skipQuickFireQuestion({
      userId: userAId,
      sessionId: started.prompt.sessionId,
      answerId: q2Res.nextPrompt.answerId,
      now: new Date(t0.getTime() + 42000),
    });
    expect('nextPrompt' in q3Skip).toBe(true);
    if (!('nextPrompt' in q3Skip)) return;

    // 4) Answer final Q4 => COMPLETED summary
    const q4Res = await soloGameService.submitQuickFireAnswer({
      userId: userAId,
      sessionId: started.prompt.sessionId,
      answerId: q3Skip.nextPrompt.answerId,
      textAnswer: 'Sunset walk',
      now: new Date(t0.getTime() + 45000),
    });
    expect(q4Res.outcome).toBe('ANSWERED');
    expect('summary' in q4Res).toBe(true);
    if (!('summary' in q4Res)) return;

    expect(q4Res.summary).toMatchObject({
      gameType: 'QUICK_FIRE',
      status: GameSessionStatus.COMPLETED,
      totalQuestions: 4,
      answeredCount: 2,
      skippedCount: 1,
      timedOutCount: 1,
    });

    const detail = await soloGameService.getUserSessionDetail(
      userAId,
      started.prompt.sessionId,
    );
    expect(detail.items[0]!.textAnswer).toBe('Pizza with extra cheese');
    expect(detail.items[1]!.textAnswer).toBeNull();
    expect(detail.items[1]!.answerStatus).toBe(GameAnswerStatus.TIMED_OUT);
    expect(detail.items[2]!.answerStatus).toBe(GameAnswerStatus.SKIPPED);
  });

  it('plays Would You Rather Solo with Choice A/B, skips without duplicates, and omits incomplete choice translations', async () => {
    const q1 = seedQuestion({
      gameType: GameType.WOULD_YOU_RATHER,
      categoryId,
      translations: { [Language.ENGLISH]: { text: 'WYR #1?' } },
      choices: {
        choiceA: { [Language.ENGLISH]: 'Teleport anywhere' },
        choiceB: { [Language.ENGLISH]: 'Read minds cleanly' },
      },
    });
    const q2 = seedQuestion({
      gameType: GameType.WOULD_YOU_RATHER,
      categoryId,
      translations: { [Language.ENGLISH]: { text: 'WYR #2?' } },
      choices: {
        choiceA: { [Language.ENGLISH]: 'Always speak in rhyme' },
        choiceB: { [Language.ENGLISH]: 'Always whisper dramatically' },
      },
    });
    // Missing Choice B in English => must NOT be selected
    seedQuestion({
      gameType: GameType.WOULD_YOU_RATHER,
      categoryId,
      translations: { [Language.ENGLISH]: { text: 'Incomplete WYR' } },
      choices: {
        choiceA: { [Language.ENGLISH]: 'Only A exists' },
        choiceB: { [Language.AMHARIC]: 'B only in Amharic' },
      },
    });

    const first = await soloGameService.startOrNextWouldYouRather({
      userId: userAId,
      language: Language.ENGLISH,
    });
    expect(first.kind).toBe('PROMPT');
    if (first.kind !== 'PROMPT') return;
    expect([q1, q2]).toContain(first.prompt.questionId);
    expect(first.prompt.choices).toHaveLength(2);

    const pickRes = await soloGameService.submitWouldYouRatherChoice({
      userId: userAId,
      sessionId: first.prompt.sessionId,
      answerId: first.prompt.answerId,
      choiceKey: 'CHOICE_A',
    });
    expect(pickRes.selectedChoiceKey).toBe('CHOICE_A');
    expect(pickRes.alreadySubmitted).toBe(false);

    // Idempotent duplicate click
    const pickDup = await soloGameService.submitWouldYouRatherChoice({
      userId: userAId,
      sessionId: first.prompt.sessionId,
      answerId: first.prompt.answerId,
      choiceKey: 'CHOICE_B',
    });
    expect(pickDup.alreadySubmitted).toBe(true);
    expect(pickDup.selectedChoiceKey).toBe('CHOICE_A');

    // Second round gets the OTHER question (no duplicate)
    const second = await soloGameService.startOrNextWouldYouRather({
      userId: userAId,
      language: Language.ENGLISH,
      sessionId: first.prompt.sessionId,
    });
    expect(second.kind).toBe('PROMPT');
    if (second.kind !== 'PROMPT') return;
    expect(second.prompt.questionId).not.toBe(first.prompt.questionId);

    // Skipping Q2 exhausts the 2 eligible questions in this session
    const exhausted = await soloGameService.skipWouldYouRatherQuestion({
      userId: userAId,
      sessionId: first.prompt.sessionId,
      answerId: second.prompt.answerId,
    });
    expect(exhausted).toEqual({
      kind: 'EXHAUSTED',
      sessionId: first.prompt.sessionId,
      answeredCount: 1,
    });
  });

  it('provides consistent Daily Question per dateKey & language and blocks duplicate answers per day while allowing new days', async () => {
    seedQuestion({
      gameType: GameType.DAILY_QUESTION,
      categoryId,
      translations: {
        [Language.ENGLISH]: { text: 'What small habit made you smile this week?' },
      },
    });
    seedQuestion({
      gameType: GameType.DAILY_QUESTION,
      categoryId,
      translations: {
        [Language.ENGLISH]: { text: 'What song instantly boosts your mood?' },
      },
    });

    const day1 = new Date('2026-12-06T09:00:00.000Z');
    const day2 = new Date('2026-12-07T09:00:00.000Z');

    const open1 = await soloGameService.openDailyQuestionSolo({
      userId: userAId,
      language: Language.ENGLISH,
      now: day1,
    });
    const open1Again = await soloGameService.openDailyQuestionSolo({
      userId: userBId,
      language: Language.ENGLISH,
      now: day1,
    });

    // Same dateKey & language => same question selected
    expect(open1.daily.dateKey).toBe(open1Again.daily.dateKey);
    expect(open1.daily.question?.id).toBe(open1Again.daily.question?.id);

    const saved = await soloGameService.submitDailyQuestionAnswer({
      userId: userAId,
      language: Language.ENGLISH,
      gameQuestionId: open1.daily.question!.id,
      dateKey: open1.daily.dateKey,
      textAnswer: 'Making morning bunna slowly',
      now: day1,
    });
    expect(saved.textAnswer).toBe('Making morning bunna slowly');

    // Duplicate on same dateKey must fail
    await expect(
      soloGameService.submitDailyQuestionAnswer({
        userId: userAId,
        language: Language.ENGLISH,
        gameQuestionId: open1.daily.question!.id,
        dateKey: open1.daily.dateKey,
        textAnswer: 'Second answer same day',
        now: day1,
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      details: { code: 'DAILY_QUESTION_ALREADY_ANSWERED' },
    });

    // Reopening shows saved answer
    const afterSave = await soloGameService.openDailyQuestionSolo({
      userId: userAId,
      language: Language.ENGLISH,
      now: day1,
    });
    expect(afterSave.existingAnswer?.textAnswer).toBe('Making morning bunna slowly');

    // Different dateKey succeeds
    const openDay2 = await soloGameService.openDailyQuestionSolo({
      userId: userAId,
      language: Language.ENGLISH,
      now: day2,
    });
    expect(openDay2.daily.dateKey).not.toBe(open1.daily.dateKey);
    const savedDay2 = await soloGameService.submitDailyQuestionAnswer({
      userId: userAId,
      language: Language.ENGLISH,
      gameQuestionId: openDay2.daily.question!.id,
      dateKey: openDay2.daily.dateKey,
      textAnswer: 'An old Tigrigna jazz track',
      now: day2,
    });
    expect(savedDay2.dateKey).toBe(openDay2.daily.dateKey);
  });

  it('enforces strict user isolation and preserves shared GameQuestion records when deleting user history', async () => {
    const qId = seedQuestion({
      gameType: GameType.QUICK_FIRE,
      categoryId,
      translations: { [Language.ENGLISH]: { text: 'Favorite late-night snack?' } },
    });

    const sessionA = await soloGameService.startOrResumeQuickFire({
      userId: userAId,
      language: Language.ENGLISH,
    });
    if (sessionA.kind !== 'PROMPT') throw new Error('Expected prompt');

    await soloGameService.submitQuickFireAnswer({
      userId: userAId,
      sessionId: sessionA.prompt.sessionId,
      answerId: sessionA.prompt.answerId,
      textAnswer: 'Roasted barley',
    });

    // User B cannot view or delete User A's session
    await expect(
      soloGameService.getUserSessionDetail(userBId, sessionA.prompt.sessionId),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      soloGameService.deleteUserGameSession(userBId, sessionA.prompt.sessionId),
    ).rejects.toMatchObject({ statusCode: 403 });

    // User B history does not contain User A's session
    expect(await soloGameService.listUserGameHistory(userBId)).toHaveLength(0);
    expect(await soloGameService.listUserGameHistory(userAId)).toHaveLength(1);

    // User A deletes own session
    const deleted = await soloGameService.deleteUserGameSession(
      userAId,
      sessionA.prompt.sessionId,
    );
    expect(deleted.deletedSessionId).toBe(sessionA.prompt.sessionId);
    expect(await soloGameService.listUserGameHistory(userAId)).toHaveLength(0);

    // Shared GameQuestion MUST remain intact!
    expect(state.gameQuestions.has(qId)).toBe(true);
    expect(state.gameAnswers.size).toBe(0);
  });

  it('drives localized Telegram Solo Mode flows across English, Afan Oromo, and Amharic without Play Together scoring', async () => {
    seedQuestion({
      gameType: GameType.QUICK_FIRE,
      categoryId,
      translations: {
        [Language.ENGLISH]: { text: 'Dream weekend vibe?' },
        [Language.AFAN_OROMO]: { text: 'Haala boqonnaa dhuma torbanii?' },
        [Language.AMHARIC]: { text: 'የቅዳሜና እሁድ ህልምዎ ምንድነው?' },
      },
    });
    seedQuestion({
      gameType: GameType.WOULD_YOU_RATHER,
      categoryId,
      translations: {
        [Language.ENGLISH]: { text: 'Choose one!' },
        [Language.AFAN_OROMO]: { text: 'Tokko filadhu!' },
        [Language.AMHARIC]: { text: 'አንዱን ይምረጡ!' },
      },
      choices: {
        choiceA: {
          [Language.ENGLISH]: 'Early sunrise hike',
          [Language.AFAN_OROMO]: 'Deemsa ganama barii',
          [Language.AMHARIC]: 'የማለዳ ጉዞ',
        },
        choiceB: {
          [Language.ENGLISH]: 'Cozy movie marathon',
          [Language.AFAN_OROMO]: 'Dorgommii fiilmii manaa',
          [Language.AMHARIC]: 'የቤት ውስጥ ፊልም',
        },
      },
    });
    seedQuestion({
      gameType: GameType.DAILY_QUESTION,
      categoryId,
      translations: {
        [Language.ENGLISH]: { text: 'Today EN' },
        [Language.AFAN_OROMO]: { text: 'Harʼa OM' },
        [Language.AMHARIC]: { text: 'ዛሬ AM' },
      },
    });

    // Menu in English, Afan Oromo, Amharic + Coming Soon notice
    for (const [lang, expectedHeader] of [
      [Language.ENGLISH, 'What would you like to play?'],
      [Language.AFAN_OROMO, 'Maal taphachuu barbaaddu?'],
      [Language.AMHARIC, 'ምን መጫወት ይፈልጋሉ?'],
    ] as const) {
      state.users.get(userAId).preferredLanguage = lang;
      const { ctx, replies } = makeFakeCtx();
      await handleSoloMenuCommand(ctx, telegramA);
      expect(replies[0]!.text).toContain(expectedHeader);
      const buttons = replies[0]!.extra.reply_markup.inline_keyboard.flat();
      expect(buttons.map((b: any) => b.callback_data)).toEqual([
        'solo:qf',
        'solo:wyr',
        'solo:daily',
        'solo:hist',
        'solo:pt_soon',
      ]);

      await handlePlayTogetherComingSoonAction(ctx, telegramA);
      expect(replies[1]!.text.toLowerCase()).not.toContain('%');
    }

    // Full Quick Fire text input + Summary + View Detail + Delete in Amharic
    state.users.get(userAId).preferredLanguage = Language.AMHARIC;
    {
      const { ctx, replies } = makeFakeCtx();
      await handleStartQuickFireAction(ctx, telegramA, true);
      expect(replies.some((r) => r.text.includes('የቅዳሜና እሁድ ህልምዎ ምንድነው?'))).toBe(true);

      const handled = await handleSoloGameTextInput(ctx, telegramA, 'ቡና እና ሰላም');
      expect(handled).toBe(true);
      expect(replies.some((r) => r.text.includes('ፈጣን ምላሽ ተጠናቋል'))).toBe(true);

      const sessions = await soloGameService.listUserGameHistory(userAId);
      await handleSoloHistoryAction(ctx, telegramA);
      await handleSoloSessionDetailAction(ctx, telegramA, sessions[0]!.sessionId);
      await handleDeleteSoloSessionAction(ctx, telegramA, sessions[0]!.sessionId);
      expect(await soloGameService.listUserGameHistory(userAId)).toHaveLength(0);
    }

    // Would You Rather handler produces playful reaction with NO compatibility score
    state.users.get(userAId).preferredLanguage = Language.ENGLISH;
    {
      const { ctx, replies } = makeFakeCtx();
      await handleStartWouldYouRatherAction(ctx, telegramA, { startFresh: true });
      const promptMarkup = replies[0]!.extra.reply_markup.inline_keyboard;
      const pickData = promptMarkup[0][0].callback_data as string;
      const answerId = pickData.split(':')[2]!;
      await handlePickWouldYouRatherAction(ctx, telegramA, answerId, 'CHOICE_A');
      expect(replies[1]!.text).toContain('Early sunrise hike');
      expect(replies[1]!.text).not.toMatch(/\d+%/);

      // Skip action helper check on fresh session
      await handleStartWouldYouRatherAction(ctx, telegramA, { startFresh: true });
      const skipData = replies[2]!.extra.reply_markup.inline_keyboard[2][0].callback_data as string;
      await handleSkipWouldYouRatherAction(ctx, telegramA, skipData.split(':')[2]!);
    }

    // Daily Question handler + History in Afan Oromo
    state.users.get(userBId).preferredLanguage = Language.AFAN_OROMO;
    {
      const { ctx, replies } = makeFakeCtx();
      await handleOpenDailyQuestionAction(ctx, telegramB);
      expect(replies[0]!.text).toContain('Harʼa OM');

      await handleStartDailyAnswerAction(ctx, telegramB);
      const handled = await handleSoloGameTextInput(ctx, telegramB, 'Tapha gaarii!');
      expect(handled).toBe(true);
      await handleSoloDailyHistoryAction(ctx, telegramB);
      expect(replies.some((r) => r.text.includes('Tapha gaarii!'))).toBe(true);
    }

    // Quick Fire Skip handler smoke check
    {
      const { ctx, replies } = makeFakeCtx();
      await handleStartQuickFireAction(ctx, telegramB, true);
      const promptReply = replies[replies.length - 1]!;
      const skipBtn = promptReply.extra.reply_markup.inline_keyboard[0][0].callback_data as string;
      await handleSkipQuickFireAction(ctx, telegramB, skipBtn.split(':')[2]!);
      expect(replies[replies.length - 1]!.text).toContain('Quick Fire Xumurameera');
    }
  });
});
