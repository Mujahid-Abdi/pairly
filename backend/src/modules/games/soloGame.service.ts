import { randomInt } from 'crypto';
import {
  GameAnswerStatus,
  GameSessionMode,
  GameSessionStatus,
  GameType,
  Language,
  Prisma,
  QuestionStatus,
} from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { dailyGameQuestionService } from './dailyGameQuestion.service';
import type { DailyGameQuestionResultDto } from './game.types';

export const QUICK_FIRE_DEFAULT_QUESTION_COUNT = 10;

export interface SoloPromptDto {
  sessionId: string;
  answerId: string;
  gameType: GameType;
  language: Language;
  questionId: string;
  questionOrder: number;
  totalQuestions: number;
  text: string;
  promptHint: string | null;
  timerSeconds: number | null;
  timerDeadlineAt: Date | null;
  choices: Array<{
    choiceKey: 'CHOICE_A' | 'CHOICE_B';
    displayOrder: number;
    label: string;
  }>;
}

export interface SoloQuickFireSummaryDto {
  sessionId: string;
  gameType: 'QUICK_FIRE';
  status: GameSessionStatus;
  totalQuestions: number;
  answeredCount: number;
  skippedCount: number;
  timedOutCount: number;
  completedAt: Date;
}

export interface SoloGameHistoryItemDto {
  sessionId: string;
  gameType: GameType;
  language: Language;
  status: GameSessionStatus;
  targetCount: number;
  answeredCount: number;
  skippedCount: number;
  timedOutCount: number;
  startedAt: Date;
  completedAt: Date | null;
  createdAt: Date;
}

export interface SoloSessionDetailDto {
  sessionId: string;
  gameType: GameType;
  language: Language;
  status: GameSessionStatus;
  startedAt: Date;
  completedAt: Date | null;
  items: Array<{
    answerId: string;
    questionOrder: number;
    questionId: string;
    questionText: string;
    answerStatus: GameAnswerStatus;
    textAnswer: string | null;
    selectedChoiceKey: string | null;
    selectedChoiceLabel: string | null;
    completedAt: Date | null;
  }>;
}

function shuffleInPlace<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function findActiveLanguageText(
  translations: Array<{
    language: Language;
    text: string;
    promptHint?: string | null;
    isActive: boolean;
  }>,
  language: Language,
): { text: string; promptHint: string | null } | null {
  const tr = translations.find(
    (t) => t.language === language && t.isActive && t.text.trim().length > 0,
  );
  return tr ? { text: tr.text, promptHint: tr.promptHint ?? null } : null;
}

function extractChoicesForLanguage(
  choices: Array<{
    choiceKey: string;
    displayOrder: number;
    isActive: boolean;
    translations: Array<{ language: Language; label: string }>;
  }>,
  language: Language,
): Array<{ choiceKey: 'CHOICE_A' | 'CHOICE_B'; displayOrder: number; label: string }> | null {
  const choiceA = choices.find((c) => c.choiceKey === 'CHOICE_A' && c.isActive);
  const choiceB = choices.find((c) => c.choiceKey === 'CHOICE_B' && c.isActive);
  if (!choiceA || !choiceB) {
    return null;
  }

  const labelA = choiceA.translations.find((t) => t.language === language)?.label?.trim();
  const labelB = choiceB.translations.find((t) => t.language === language)?.label?.trim();
  if (!labelA || !labelB) {
    return null;
  }

  return [
    { choiceKey: 'CHOICE_A' as const, displayOrder: choiceA.displayOrder, label: labelA },
    { choiceKey: 'CHOICE_B' as const, displayOrder: choiceB.displayOrder, label: labelB },
  ].sort((a, b) => a.displayOrder - b.displayOrder);
}

function buildQuickFireSummary(session: {
  id: string;
  status: GameSessionStatus;
  completedAt: Date | null;
  answers: Array<{ answerStatus: GameAnswerStatus }>;
}): SoloQuickFireSummaryDto {
  let answeredCount = 0;
  let skippedCount = 0;
  let timedOutCount = 0;
  for (const ans of session.answers) {
    if (ans.answerStatus === GameAnswerStatus.ANSWERED) answeredCount += 1;
    else if (ans.answerStatus === GameAnswerStatus.SKIPPED) skippedCount += 1;
    else if (ans.answerStatus === GameAnswerStatus.TIMED_OUT) timedOutCount += 1;
  }
  return {
    sessionId: session.id,
    gameType: 'QUICK_FIRE',
    status: session.status,
    totalQuestions: session.answers.length,
    answeredCount,
    skippedCount,
    timedOutCount,
    completedAt: session.completedAt ?? new Date(),
  };
}

function toPromptDto(params: {
  session: {
    id: string;
    gameType: GameType;
    language: Language;
    targetCount: number;
    perQuestionTimerSeconds: number | null;
  };
  answer: {
    id: string;
    gameQuestionId: string;
    questionOrder: number;
    timerDeadlineAt: Date | null;
  };
  question: {
    translations: Array<{
      language: Language;
      text: string;
      promptHint?: string | null;
      isActive: boolean;
    }>;
    choices: Array<{
      choiceKey: string;
      displayOrder: number;
      isActive: boolean;
      translations: Array<{ language: Language; label: string }>;
    }>;
  };
}): SoloPromptDto {
  const tr = findActiveLanguageText(
    params.question.translations,
    params.session.language,
  );
  if (!tr) {
    throw new AppError(
      'Selected game question is unavailable in your preferred language',
      409,
      { code: 'SOLO_TRANSLATION_UNAVAILABLE', language: params.session.language },
    );
  }

  let formattedChoices: SoloPromptDto['choices'] = [];
  if (params.session.gameType === GameType.WOULD_YOU_RATHER) {
    const resolved = extractChoicesForLanguage(
      params.question.choices,
      params.session.language,
    );
    if (!resolved) {
      throw new AppError(
        'Would You Rather choices are unavailable in your preferred language',
        409,
        { code: 'SOLO_TRANSLATION_UNAVAILABLE', language: params.session.language },
      );
    }
    formattedChoices = resolved;
  }

  return {
    sessionId: params.session.id,
    answerId: params.answer.id,
    gameType: params.session.gameType,
    language: params.session.language,
    questionId: params.answer.gameQuestionId,
    questionOrder: params.answer.questionOrder,
    totalQuestions: params.session.targetCount,
    text: tr.text,
    promptHint: tr.promptHint,
    timerSeconds: params.session.perQuestionTimerSeconds,
    timerDeadlineAt: params.answer.timerDeadlineAt,
    choices: formattedChoices,
  };
}

async function selectEligibleQuestions(params: {
  userId: string;
  gameType: GameType;
  language: Language;
  limit: number;
  excludeQuestionIds?: string[];
}) {
  const candidates = await prisma.gameQuestion.findMany({
    where: {
      gameType: params.gameType,
      moderationStatus: QuestionStatus.APPROVED,
      isActive: true,
      translations: {
        some: {
          language: params.language,
          isActive: true,
        },
      },
    },
    include: {
      translations: true,
      choices: {
        include: { translations: true },
      },
    },
  });

  const excludedSet = new Set(params.excludeQuestionIds ?? []);

  const strictlyEligible = candidates.filter((q) => {
    if (excludedSet.has(q.id)) return false;
    if (!findActiveLanguageText(q.translations, params.language)) return false;
    if (params.gameType === GameType.WOULD_YOU_RATHER) {
      if (!extractChoicesForLanguage(q.choices, params.language)) return false;
    }
    return true;
  });

  if (strictlyEligible.length === 0) {
    return [];
  }

  const recentAnswers = await prisma.gameAnswer.findMany({
    where: {
      userId: params.userId,
      gameQuestionId: { in: strictlyEligible.map((q) => q.id) },
    },
    select: { gameQuestionId: true },
  });
  const seenIds = new Set(recentAnswers.map((a) => a.gameQuestionId));

  const unseen = shuffleInPlace(strictlyEligible.filter((q) => !seenIds.has(q.id)));
  const seen = shuffleInPlace(strictlyEligible.filter((q) => seenIds.has(q.id)));

  return [...unseen, ...seen].slice(0, params.limit);
}

export const soloGameService = {
  /**
   * Starts a 10-question Quick Fire Solo session (or resumes an unfinished one).
   */
  async startOrResumeQuickFire(params: {
    userId: string;
    language: Language;
    startFresh?: boolean;
    timerSeconds?: number;
    now?: Date;
  }): Promise<
    | {
        kind: 'PROMPT';
        resumed: boolean;
        prompt: SoloPromptDto;
      }
    | {
        kind: 'COMPLETED';
        resumed: boolean;
        summary: SoloQuickFireSummaryDto;
      }
  > {
    const now = params.now ?? new Date();
    const configuredTimer = params.timerSeconds ?? env.QUICK_FIRE_TIMER_SECONDS;

    const existing = await prisma.gameSession.findFirst({
      where: {
        userId: params.userId,
        gameType: GameType.QUICK_FIRE,
        mode: GameSessionMode.SOLO,
        status: GameSessionStatus.IN_PROGRESS,
      },
      include: {
        answers: {
          orderBy: { questionOrder: 'asc' },
          include: {
            gameQuestion: {
              include: {
                translations: true,
                choices: { include: { translations: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing && !params.startFresh) {
      const pending = existing.answers.find(
        (a) => a.answerStatus === GameAnswerStatus.PENDING,
      );
      if (!pending) {
        const finalized = await prisma.gameSession.update({
          where: { id: existing.id },
          data: { status: GameSessionStatus.COMPLETED, completedAt: now },
          include: { answers: true },
        });
        return {
          kind: 'COMPLETED',
          resumed: true,
          summary: buildQuickFireSummary(finalized),
        };
      }

      // Refresh deadline cleanly when user returns to resume an unfinished question
      const timerSecs = existing.perQuestionTimerSeconds ?? configuredTimer;
      const freshDeadline = new Date(now.getTime() + timerSecs * 1000);
      const updatedAnswer = await prisma.gameAnswer.update({
        where: { id: pending.id },
        data: {
          startedAt: now,
          timerDeadlineAt: freshDeadline,
        },
      });
      await prisma.gameSession.update({
        where: { id: existing.id },
        data: { currentOrder: pending.questionOrder },
      });

      return {
        kind: 'PROMPT',
        resumed: true,
        prompt: toPromptDto({
          session: existing,
          answer: updatedAnswer,
          question: pending.gameQuestion,
        }),
      };
    }

    if (existing && params.startFresh) {
      await prisma.gameSession.update({
        where: { id: existing.id },
        data: { status: GameSessionStatus.ABANDONED, completedAt: now },
      });
    }

    const selectedQuestions = await selectEligibleQuestions({
      userId: params.userId,
      gameType: GameType.QUICK_FIRE,
      language: params.language,
      limit: QUICK_FIRE_DEFAULT_QUESTION_COUNT,
    });

    if (selectedQuestions.length === 0) {
      throw new AppError(
        'No approved Quick Fire questions are currently available in your preferred language',
        404,
        {
          code: 'SOLO_NO_QUESTIONS_IN_LANGUAGE',
          gameType: GameType.QUICK_FIRE,
          language: params.language,
        },
      );
    }

    const firstDeadline = new Date(now.getTime() + configuredTimer * 1000);
    const created = await prisma.gameSession.create({
      data: {
        userId: params.userId,
        gameType: GameType.QUICK_FIRE,
        mode: GameSessionMode.SOLO,
        language: params.language,
        status: GameSessionStatus.IN_PROGRESS,
        targetCount: selectedQuestions.length,
        currentOrder: 1,
        perQuestionTimerSeconds: configuredTimer,
        startedAt: now,
        answers: {
          create: selectedQuestions.map((q, idx) => ({
            userId: params.userId,
            gameQuestionId: q.id,
            questionOrder: idx + 1,
            answerStatus: GameAnswerStatus.PENDING,
            startedAt: now,
            ...(idx === 0 ? { timerDeadlineAt: firstDeadline } : {}),
          })),
        },
      },
      include: {
        answers: {
          orderBy: { questionOrder: 'asc' },
          include: {
            gameQuestion: {
              include: {
                translations: true,
                choices: { include: { translations: true } },
              },
            },
          },
        },
      },
    });

    const firstAnswer = created.answers[0]!;
    return {
      kind: 'PROMPT',
      resumed: false,
      prompt: toPromptDto({
        session: created,
        answer: firstAnswer,
        question: firstAnswer.gameQuestion,
      }),
    };
  },

  /**
   * Submits or times out the active Quick Fire question idempotently and advances.
   */
  async submitQuickFireAnswer(params: {
    userId: string;
    sessionId: string;
    answerId: string;
    textAnswer: string;
    now?: Date;
  }): Promise<
    | {
        outcome: 'ANSWERED' | 'TIMED_OUT' | 'ALREADY_PROCESSED';
        nextPrompt: SoloPromptDto;
      }
    | {
        outcome: 'ANSWERED' | 'TIMED_OUT' | 'ALREADY_PROCESSED';
        summary: SoloQuickFireSummaryDto;
      }
  > {
    const now = params.now ?? new Date();
    const cleanedText = params.textAnswer.trim();
    if (!cleanedText) {
      throw new AppError('Answer text cannot be empty', 400);
    }

    return prisma.$transaction(async (tx) => {
      const session = await tx.gameSession.findUnique({
        where: { id: params.sessionId },
        include: {
          answers: {
            orderBy: { questionOrder: 'asc' },
            include: {
              gameQuestion: {
                include: {
                  translations: true,
                  choices: { include: { translations: true } },
                },
              },
            },
          },
        },
      });

      if (!session) {
        throw new AppError('Game session not found', 404);
      }
      if (session.userId !== params.userId) {
        throw new AppError('Access denied to this game session', 403);
      }
      if (session.gameType !== GameType.QUICK_FIRE) {
        throw new AppError('Invalid game session type for Quick Fire answer', 400);
      }

      const targetAnswer = session.answers.find((a) => a.id === params.answerId);
      if (!targetAnswer) {
        throw new AppError('Game question slot not found in session', 404);
      }

      let outcome: 'ANSWERED' | 'TIMED_OUT' | 'ALREADY_PROCESSED' =
        'ALREADY_PROCESSED';

      if (
        session.status === GameSessionStatus.IN_PROGRESS &&
        targetAnswer.answerStatus === GameAnswerStatus.PENDING
      ) {
        const isExpired = Boolean(
          targetAnswer.timerDeadlineAt &&
            now.getTime() > targetAnswer.timerDeadlineAt.getTime(),
        );
        const nextStatus = isExpired
          ? GameAnswerStatus.TIMED_OUT
          : GameAnswerStatus.ANSWERED;

        const claim = await tx.gameAnswer.updateMany({
          where: {
            id: targetAnswer.id,
            answerStatus: GameAnswerStatus.PENDING,
          },
          data: {
            answerStatus: nextStatus,
            ...(isExpired ? {} : { textAnswer: cleanedText.slice(0, 1000) }),
            completedAt: now,
          },
        });

        if (claim.count > 0) {
          outcome = isExpired ? 'TIMED_OUT' : 'ANSWERED';
          targetAnswer.answerStatus = nextStatus;
        }
      }

      const nextPending = session.answers.find(
        (a) =>
          a.id !== targetAnswer.id &&
          a.answerStatus === GameAnswerStatus.PENDING,
      );

      if (!nextPending) {
        const finalized = await tx.gameSession.update({
          where: { id: session.id },
          data: {
            status: GameSessionStatus.COMPLETED,
            completedAt: session.completedAt ?? now,
          },
          include: { answers: true },
        });
        return {
          outcome,
          summary: buildQuickFireSummary(finalized),
        };
      }

      const timerSecs =
        session.perQuestionTimerSeconds ?? env.QUICK_FIRE_TIMER_SECONDS;
      const nextDeadline =
        nextPending.timerDeadlineAt ??
        new Date(now.getTime() + timerSecs * 1000);
      const updatedNext = await tx.gameAnswer.update({
        where: { id: nextPending.id },
        data: {
          startedAt: now,
          timerDeadlineAt: nextDeadline,
        },
      });
      await tx.gameSession.update({
        where: { id: session.id },
        data: { currentOrder: nextPending.questionOrder },
      });

      return {
        outcome,
        nextPrompt: toPromptDto({
          session,
          answer: updatedNext,
          question: nextPending.gameQuestion,
        }),
      };
    });
  },

  /**
   * Skips the active Quick Fire question cleanly and advances to the next prompt or summary.
   */
  async skipQuickFireQuestion(params: {
    userId: string;
    sessionId: string;
    answerId: string;
    now?: Date;
  }): Promise<
    | { nextPrompt: SoloPromptDto }
    | { summary: SoloQuickFireSummaryDto }
  > {
    const now = params.now ?? new Date();

    return prisma.$transaction(async (tx) => {
      const session = await tx.gameSession.findUnique({
        where: { id: params.sessionId },
        include: {
          answers: {
            orderBy: { questionOrder: 'asc' },
            include: {
              gameQuestion: {
                include: {
                  translations: true,
                  choices: { include: { translations: true } },
                },
              },
            },
          },
        },
      });

      if (!session) {
        throw new AppError('Game session not found', 404);
      }
      if (session.userId !== params.userId) {
        throw new AppError('Access denied to this game session', 403);
      }

      const targetAnswer = session.answers.find((a) => a.id === params.answerId);
      if (!targetAnswer) {
        throw new AppError('Game question slot not found in session', 404);
      }

      if (
        session.status === GameSessionStatus.IN_PROGRESS &&
        targetAnswer.answerStatus === GameAnswerStatus.PENDING
      ) {
        await tx.gameAnswer.updateMany({
          where: {
            id: targetAnswer.id,
            answerStatus: GameAnswerStatus.PENDING,
          },
          data: {
            answerStatus: GameAnswerStatus.SKIPPED,
            completedAt: now,
          },
        });
        targetAnswer.answerStatus = GameAnswerStatus.SKIPPED;
      }

      const nextPending = session.answers.find(
        (a) =>
          a.id !== targetAnswer.id &&
          a.answerStatus === GameAnswerStatus.PENDING,
      );

      if (!nextPending) {
        const finalized = await tx.gameSession.update({
          where: { id: session.id },
          data: {
            status: GameSessionStatus.COMPLETED,
            completedAt: session.completedAt ?? now,
          },
          include: { answers: true },
        });
        return { summary: buildQuickFireSummary(finalized) };
      }

      const timerSecs =
        session.perQuestionTimerSeconds ?? env.QUICK_FIRE_TIMER_SECONDS;
      const updatedNext = await tx.gameAnswer.update({
        where: { id: nextPending.id },
        data: {
          startedAt: now,
          timerDeadlineAt: new Date(now.getTime() + timerSecs * 1000),
        },
      });
      await tx.gameSession.update({
        where: { id: session.id },
        data: { currentOrder: nextPending.questionOrder },
      });

      return {
        nextPrompt: toPromptDto({
          session,
          answer: updatedNext,
          question: nextPending.gameQuestion,
        }),
      };
    });
  },

  /**
   * Starts or advances a Would You Rather? Solo session without repeating questions
   * within the same session.
   */
  async startOrNextWouldYouRather(params: {
    userId: string;
    language: Language;
    sessionId?: string;
    startFresh?: boolean;
    now?: Date;
  }): Promise<
    | {
        kind: 'PROMPT';
        prompt: SoloPromptDto;
      }
    | {
        kind: 'EXHAUSTED';
        sessionId: string;
        answeredCount: number;
      }
  > {
    const now = params.now ?? new Date();

    let session = params.sessionId
      ? await prisma.gameSession.findUnique({
          where: { id: params.sessionId },
          include: {
            answers: {
              orderBy: { questionOrder: 'asc' },
              include: {
                gameQuestion: {
                  include: {
                    translations: true,
                    choices: { include: { translations: true } },
                  },
                },
              },
            },
          },
        })
      : await prisma.gameSession.findFirst({
          where: {
            userId: params.userId,
            gameType: GameType.WOULD_YOU_RATHER,
            mode: GameSessionMode.SOLO,
            status: GameSessionStatus.IN_PROGRESS,
          },
          include: {
            answers: {
              orderBy: { questionOrder: 'asc' },
              include: {
                gameQuestion: {
                  include: {
                    translations: true,
                    choices: { include: { translations: true } },
                  },
                },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

    if (session && session.userId !== params.userId) {
      throw new AppError('Access denied to this game session', 403);
    }

    if (session && params.startFresh) {
      await prisma.gameSession.update({
        where: { id: session.id },
        data: { status: GameSessionStatus.COMPLETED, completedAt: now },
      });
      session = null;
    }

    // If an active unanswered question exists in this session, resume it
    if (session && session.status === GameSessionStatus.IN_PROGRESS) {
      const pending = session.answers.find(
        (a) => a.answerStatus === GameAnswerStatus.PENDING,
      );
      if (pending) {
        return {
          kind: 'PROMPT',
          prompt: toPromptDto({
            session,
            answer: pending,
            question: pending.gameQuestion,
          }),
        };
      }
    }

    const usedInSession = session
      ? session.answers.map((a) => a.gameQuestionId)
      : [];

    const [picked] = await selectEligibleQuestions({
      userId: params.userId,
      gameType: GameType.WOULD_YOU_RATHER,
      language: params.language,
      limit: 1,
      excludeQuestionIds: usedInSession,
    });

    if (!picked) {
      if (session) {
        await prisma.gameSession.update({
          where: { id: session.id },
          data: { status: GameSessionStatus.COMPLETED, completedAt: now },
        });
        const answeredCount = session.answers.filter(
          (a) => a.answerStatus === GameAnswerStatus.ANSWERED,
        ).length;
        return {
          kind: 'EXHAUSTED',
          sessionId: session.id,
          answeredCount,
        };
      }

      throw new AppError(
        'No approved Would You Rather questions are currently available in your preferred language',
        404,
        {
          code: 'SOLO_NO_QUESTIONS_IN_LANGUAGE',
          gameType: GameType.WOULD_YOU_RATHER,
          language: params.language,
        },
      );
    }

    if (!session) {
      const created = await prisma.gameSession.create({
        data: {
          userId: params.userId,
          gameType: GameType.WOULD_YOU_RATHER,
          mode: GameSessionMode.SOLO,
          language: params.language,
          status: GameSessionStatus.IN_PROGRESS,
          targetCount: 1,
          currentOrder: 1,
          startedAt: now,
          answers: {
            create: {
              userId: params.userId,
              gameQuestionId: picked.id,
              questionOrder: 1,
              answerStatus: GameAnswerStatus.PENDING,
              startedAt: now,
            },
          },
        },
        include: {
          answers: {
            include: {
              gameQuestion: {
                include: {
                  translations: true,
                  choices: { include: { translations: true } },
                },
              },
            },
          },
        },
      });

      const firstAns = created.answers[0]!;
      return {
        kind: 'PROMPT',
        prompt: toPromptDto({
          session: created,
          answer: firstAns,
          question: firstAns.gameQuestion,
        }),
      };
    }

    const nextOrder =
      session.answers.reduce((max, a) => Math.max(max, a.questionOrder), 0) + 1;

    const newAnswer = await prisma.gameAnswer.create({
      data: {
        sessionId: session.id,
        userId: params.userId,
        gameQuestionId: picked.id,
        questionOrder: nextOrder,
        answerStatus: GameAnswerStatus.PENDING,
        startedAt: now,
      },
      include: {
        gameQuestion: {
          include: {
            translations: true,
            choices: { include: { translations: true } },
          },
        },
      },
    });

    const updatedSession = await prisma.gameSession.update({
      where: { id: session.id },
      data: {
        targetCount: nextOrder,
        currentOrder: nextOrder,
      },
    });

    return {
      kind: 'PROMPT',
      prompt: toPromptDto({
        session: updatedSession,
        answer: newAnswer,
        question: newAnswer.gameQuestion,
      }),
    };
  },

  /**
   * Saves a Would You Rather Choice A/B selection idempotently without computing compatibility scores.
   */
  async submitWouldYouRatherChoice(params: {
    userId: string;
    sessionId: string;
    answerId: string;
    choiceKey: 'CHOICE_A' | 'CHOICE_B';
    now?: Date;
  }): Promise<{
    sessionId: string;
    answerId: string;
    language: Language;
    selectedChoiceKey: 'CHOICE_A' | 'CHOICE_B';
    selectedChoiceLabel: string;
    alreadySubmitted: boolean;
  }> {
    const now = params.now ?? new Date();

    const session = await prisma.gameSession.findUnique({
      where: { id: params.sessionId },
      include: {
        answers: {
          where: { id: params.answerId },
          include: {
            gameQuestion: {
              include: {
                choices: { include: { translations: true } },
              },
            },
          },
        },
      },
    });

    if (!session) {
      throw new AppError('Game session not found', 404);
    }
    if (session.userId !== params.userId) {
      throw new AppError('Access denied to this game session', 403);
    }

    const answer = session.answers[0];
    if (!answer) {
      throw new AppError('Question not found in session', 404);
    }

    const validChoices = extractChoicesForLanguage(
      answer.gameQuestion.choices,
      session.language,
    );
    if (!validChoices) {
      throw new AppError(
        'Choices are unavailable in your preferred language',
        409,
        { code: 'SOLO_TRANSLATION_UNAVAILABLE', language: session.language },
      );
    }

    if (answer.answerStatus !== GameAnswerStatus.PENDING) {
      const savedKey =
        (answer.selectedChoiceKey as 'CHOICE_A' | 'CHOICE_B' | null) ??
        params.choiceKey;
      const savedLabel =
        validChoices.find((c) => c.choiceKey === savedKey)?.label ?? savedKey;
      return {
        sessionId: session.id,
        answerId: answer.id,
        language: session.language,
        selectedChoiceKey: savedKey,
        selectedChoiceLabel: savedLabel,
        alreadySubmitted: true,
      };
    }

    const chosen = validChoices.find((c) => c.choiceKey === params.choiceKey);
    if (!chosen) {
      throw new AppError('Invalid choice selection', 400);
    }

    const claim = await prisma.gameAnswer.updateMany({
      where: {
        id: answer.id,
        answerStatus: GameAnswerStatus.PENDING,
      },
      data: {
        selectedChoiceKey: params.choiceKey,
        answerStatus: GameAnswerStatus.ANSWERED,
        completedAt: now,
      },
    });

    return {
      sessionId: session.id,
      answerId: answer.id,
      language: session.language,
      selectedChoiceKey: params.choiceKey,
      selectedChoiceLabel: chosen.label,
      alreadySubmitted: claim.count === 0,
    };
  },

  /**
   * Skips the current Would You Rather question and advances to another question.
   */
  async skipWouldYouRatherQuestion(params: {
    userId: string;
    sessionId: string;
    answerId: string;
    now?: Date;
  }) {
    const now = params.now ?? new Date();
    const session = await prisma.gameSession.findUnique({
      where: { id: params.sessionId },
    });
    if (!session) {
      throw new AppError('Game session not found', 404);
    }
    if (session.userId !== params.userId) {
      throw new AppError('Access denied to this game session', 403);
    }

    await prisma.gameAnswer.updateMany({
      where: {
        id: params.answerId,
        sessionId: session.id,
        answerStatus: GameAnswerStatus.PENDING,
      },
      data: {
        answerStatus: GameAnswerStatus.SKIPPED,
        completedAt: now,
      },
    });

    return this.startOrNextWouldYouRather({
      userId: params.userId,
      language: session.language,
      sessionId: session.id,
      now,
    });
  },

  /**
   * Retrieves today's consistent Daily Question in `language` and any saved user answer.
   */
  async openDailyQuestionSolo(params: {
    userId: string;
    language: Language;
    now?: Date;
  }): Promise<{
    daily: DailyGameQuestionResultDto;
    existingAnswer: {
      answerId: string;
      textAnswer: string | null;
      selectedChoiceKey: string | null;
      completedAt: Date | null;
    } | null;
  }> {
    const daily = await dailyGameQuestionService.getOrSelectDailyQuestion({
      language: params.language,
      now: params.now,
    });

    if (!daily.question) {
      throw new AppError(
        'No approved Daily Question is currently available in your preferred language',
        404,
        {
          code: 'SOLO_NO_QUESTIONS_IN_LANGUAGE',
          gameType: GameType.DAILY_QUESTION,
          language: params.language,
        },
      );
    }

    const saved = await prisma.gameAnswer.findFirst({
      where: {
        userId: params.userId,
        dateKey: daily.dateKey,
        answerStatus: GameAnswerStatus.ANSWERED,
      },
      select: {
        id: true,
        textAnswer: true,
        selectedChoiceKey: true,
        completedAt: true,
      },
    });

    return {
      daily,
      existingAnswer: saved
        ? {
            answerId: saved.id,
            textAnswer: saved.textAnswer,
            selectedChoiceKey: saved.selectedChoiceKey,
            completedAt: saved.completedAt,
          }
        : null,
    };
  },

  /**
   * Saves a single answer per user per Daily Question date (`dateKey`),
   * preventing duplicate submissions.
   */
  async submitDailyQuestionAnswer(params: {
    userId: string;
    language: Language;
    gameQuestionId: string;
    dateKey: string;
    textAnswer: string;
    now?: Date;
  }): Promise<{
    answerId: string;
    sessionId: string;
    dateKey: string;
    textAnswer: string;
  }> {
    const now = params.now ?? new Date();
    const cleaned = params.textAnswer.trim();
    if (!cleaned) {
      throw new AppError('Daily question answer cannot be empty', 400);
    }

    const daily = await dailyGameQuestionService.getOrSelectDailyQuestion({
      language: params.language,
      dateKey: params.dateKey,
      now,
    });

    if (!daily.question || daily.question.id !== params.gameQuestionId) {
      throw new AppError(
        'This Daily Question is no longer active for the current date',
        409,
        { code: 'DAILY_QUESTION_MISMATCH' },
      );
    }

    const existing = await prisma.gameAnswer.findFirst({
      where: {
        userId: params.userId,
        dateKey: daily.dateKey,
      },
    });
    if (existing) {
      throw new AppError(
        'You have already answered todayʼs Daily Question',
        409,
        { code: 'DAILY_QUESTION_ALREADY_ANSWERED' },
      );
    }

    try {
      const session = await prisma.gameSession.create({
        data: {
          userId: params.userId,
          gameType: GameType.DAILY_QUESTION,
          mode: GameSessionMode.SOLO,
          language: params.language,
          status: GameSessionStatus.COMPLETED,
          targetCount: 1,
          currentOrder: 1,
          startedAt: now,
          completedAt: now,
          answers: {
            create: {
              userId: params.userId,
              gameQuestionId: daily.question.id,
              questionOrder: 1,
              textAnswer: cleaned.slice(0, 1500),
              answerStatus: GameAnswerStatus.ANSWERED,
              startedAt: now,
              completedAt: now,
              dateKey: daily.dateKey,
            },
          },
        },
        include: { answers: true },
      });

      const createdAnswer = session.answers[0]!;
      return {
        answerId: createdAnswer.id,
        sessionId: session.id,
        dateKey: daily.dateKey,
        textAnswer: createdAnswer.textAnswer ?? cleaned,
      };
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new AppError(
          'You have already answered todayʼs Daily Question',
          409,
          { code: 'DAILY_QUESTION_ALREADY_ANSWERED' },
        );
      }
      throw err;
    }
  },

  /**
   * Lists previous game sessions belonging strictly to `userId`.
   */
  async listUserGameHistory(userId: string): Promise<SoloGameHistoryItemDto[]> {
    const sessions = await prisma.gameSession.findMany({
      where: {
        userId,
        mode: GameSessionMode.SOLO,
      },
      include: {
        answers: {
          select: { answerStatus: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 20,
    });

    return sessions.map((s) => {
      let answeredCount = 0;
      let skippedCount = 0;
      let timedOutCount = 0;
      for (const a of s.answers) {
        if (a.answerStatus === GameAnswerStatus.ANSWERED) answeredCount += 1;
        else if (a.answerStatus === GameAnswerStatus.SKIPPED) skippedCount += 1;
        else if (a.answerStatus === GameAnswerStatus.TIMED_OUT) timedOutCount += 1;
      }
      return {
        sessionId: s.id,
        gameType: s.gameType,
        language: s.language,
        status: s.status,
        targetCount: s.targetCount,
        answeredCount,
        skippedCount,
        timedOutCount,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        createdAt: s.createdAt,
      };
    });
  },

  /**
   * Returns saved answers for a specific user's game session (strict ownership check).
   */
  async getUserSessionDetail(
    userId: string,
    sessionId: string,
  ): Promise<SoloSessionDetailDto> {
    const session = await prisma.gameSession.findUnique({
      where: { id: sessionId },
      include: {
        answers: {
          orderBy: { questionOrder: 'asc' },
          include: {
            gameQuestion: {
              include: {
                translations: true,
                choices: { include: { translations: true } },
              },
            },
          },
        },
      },
    });

    if (!session) {
      throw new AppError('Game session not found', 404);
    }
    if (session.userId !== userId) {
      throw new AppError('Access denied to this game session', 403);
    }

    return {
      sessionId: session.id,
      gameType: session.gameType,
      language: session.language,
      status: session.status,
      startedAt: session.startedAt,
      completedAt: session.completedAt,
      items: session.answers.map((ans) => {
        const qText =
          findActiveLanguageText(ans.gameQuestion.translations, session.language)
            ?.text ?? '[Unavailable in session language]';
        let choiceLabel: string | null = null;
        if (ans.selectedChoiceKey) {
          const matchingChoice = ans.gameQuestion.choices.find(
            (c) => c.choiceKey === ans.selectedChoiceKey,
          );
          choiceLabel =
            matchingChoice?.translations.find(
              (t) => t.language === session.language,
            )?.label ?? ans.selectedChoiceKey;
        }
        return {
          answerId: ans.id,
          questionOrder: ans.questionOrder,
          questionId: ans.gameQuestionId,
          questionText: qText,
          answerStatus: ans.answerStatus,
          textAnswer: ans.textAnswer,
          selectedChoiceKey: ans.selectedChoiceKey,
          selectedChoiceLabel: choiceLabel,
          completedAt: ans.completedAt,
        };
      }),
    };
  },

  /**
   * Lists the requesting user's saved Daily Question answer history.
   */
  async listUserDailyQuestionHistory(userId: string): Promise<
    Array<{
      answerId: string;
      sessionId: string;
      dateKey: string;
      questionText: string;
      textAnswer: string | null;
      completedAt: Date | null;
    }>
  > {
    const rows = await prisma.gameAnswer.findMany({
      where: {
        userId,
        dateKey: { not: null },
        answerStatus: GameAnswerStatus.ANSWERED,
      },
      include: {
        session: { select: { language: true } },
        gameQuestion: {
          include: { translations: true },
        },
      },
      orderBy: [{ dateKey: 'desc' }, { createdAt: 'desc' }],
      take: 30,
    });

    return rows.map((row) => ({
      answerId: row.id,
      sessionId: row.sessionId,
      dateKey: row.dateKey ?? '',
      questionText:
        findActiveLanguageText(
          row.gameQuestion.translations,
          row.session.language,
        )?.text ?? '[Unavailable]',
      textAnswer: row.textAnswer,
      completedAt: row.completedAt,
    }));
  },

  /**
   * Deletes ONLY the requesting user's game session & answers while leaving
   * shared `GameQuestion` content completely intact.
   */
  async deleteUserGameSession(
    userId: string,
    sessionId: string,
  ): Promise<{ deletedSessionId: string }> {
    const existing = await prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true },
    });
    if (!existing) {
      throw new AppError('Game session not found', 404);
    }
    if (existing.userId !== userId) {
      throw new AppError('Access denied to delete this game session', 403);
    }

    await prisma.gameSession.delete({
      where: { id: sessionId },
    });

    return { deletedSessionId: sessionId };
  },
};
