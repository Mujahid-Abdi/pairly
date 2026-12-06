import { randomInt } from 'crypto';
import {
  GameType,
  Language,
  Prisma,
  QuestionStatus,
} from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../database/prisma';
import type { DailyGameQuestionResultDto } from './game.types';

const DAILY_REPEAT_AVOID_WINDOW_DAYS = 30;

/**
 * Formats an instant into YYYY-MM-DD in the explicitly configured Pairly timezone
 * (`PAIRLY_TIMEZONE`, default `Africa/Addis_Ababa`), independent of host OS timezone.
 */
export function resolvePairlyDateKey(
  now: Date = new Date(),
  timezone: string = env.PAIRLY_TIMEZONE,
): { dateKey: string; timezone: string } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return {
    dateKey: formatter.format(now),
    timezone,
  };
}

function formatSelectedDailyResult(params: {
  dateKey: string;
  timezone: string;
  language: Language;
  question: {
    id: string;
    gameType: GameType;
    answerType: any;
    tone: any;
    difficulty: any;
    tags: string[];
    category: { code: string; nameEn: string } | null;
    translations: Array<{
      language: Language;
      text: string;
      promptHint: string | null;
      isActive: boolean;
    }>;
    choices: Array<{
      choiceKey: string;
      displayOrder: number;
      isActive: boolean;
      translations: Array<{ language: Language; label: string }>;
    }>;
  };
}): DailyGameQuestionResultDto {
  const tr = params.question.translations.find(
    (t) => t.language === params.language && t.isActive,
  )!;

  return {
    dateKey: params.dateKey,
    timezone: params.timezone,
    language: params.language,
    reusedFromLibrary: params.question.gameType !== GameType.DAILY_QUESTION,
    question: {
      id: params.question.id,
      gameType: params.question.gameType,
      categoryCode: params.question.category?.code ?? null,
      categoryNameEn: params.question.category?.nameEn ?? null,
      answerType: params.question.answerType,
      tone: params.question.tone,
      difficulty: params.question.difficulty,
      tags: params.question.tags,
      text: tr.text,
      promptHint: tr.promptHint,
      choices: params.question.choices
        .filter((c) => c.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((c) => ({
          choiceKey: c.choiceKey,
          displayOrder: c.displayOrder,
          label:
            c.translations.find((ct) => ct.language === params.language)?.label ??
            c.choiceKey,
        })),
    },
  };
}

export const dailyGameQuestionService = {
  /**
   * Returns a consistent Daily Question for the requested `(dateKey, language)`.
   * Only APPROVED & active questions with an active translation in `language` are eligible.
   * Reuses compatible approved library questions (`DAILY_QUESTION`, `QUICK_FIRE`,
   * `WHO_IS_MORE_LIKELY`) while avoiding recently used questions when possible.
   */
  async getOrSelectDailyQuestion(params: {
    language: Language;
    dateKey?: string;
    now?: Date;
    timezone?: string;
  }): Promise<DailyGameQuestionResultDto> {
    const resolved = resolvePairlyDateKey(params.now, params.timezone);
    const dateKey = params.dateKey ?? resolved.dateKey;
    const timezone = resolved.timezone;

    const existing = await prisma.dailyGameQuestionSelection.findUnique({
      where: {
        dateKey_language: {
          dateKey,
          language: params.language,
        },
      },
      include: {
        gameQuestion: {
          include: {
            category: { select: { code: true, nameEn: true } },
            translations: true,
            choices: { include: { translations: true } },
          },
        },
      },
    });

    if (
      existing?.gameQuestion &&
      existing.gameQuestion.moderationStatus === QuestionStatus.APPROVED &&
      existing.gameQuestion.isActive &&
      existing.gameQuestion.translations.some(
        (t) => t.language === params.language && t.isActive && t.text.trim().length > 0,
      )
    ) {
      return formatSelectedDailyResult({
        dateKey,
        timezone,
        language: params.language,
        question: existing.gameQuestion,
      });
    }

    const candidates = await prisma.gameQuestion.findMany({
      where: {
        moderationStatus: QuestionStatus.APPROVED,
        isActive: true,
        gameType: {
          in: [
            GameType.DAILY_QUESTION,
            GameType.QUICK_FIRE,
            GameType.WHO_IS_MORE_LIKELY,
          ],
        },
        translations: {
          some: {
            language: params.language,
            isActive: true,
          },
        },
      },
      include: {
        category: { select: { code: true, nameEn: true } },
        translations: true,
        choices: { include: { translations: true } },
      },
    });

    const eligible = candidates.filter((q) =>
      q.translations.some(
        (t) => t.language === params.language && t.isActive && t.text.trim().length > 0,
      ),
    );

    if (eligible.length === 0) {
      return {
        dateKey,
        timezone,
        language: params.language,
        reusedFromLibrary: false,
        question: null,
      };
    }

    const lookbackStart = new Date(
      (params.now ?? new Date()).getTime() -
        DAILY_REPEAT_AVOID_WINDOW_DAYS * 86_400_000,
    );
    const recentSelections = await prisma.dailyGameQuestionSelection.findMany({
      where: {
        language: params.language,
        createdAt: { gte: lookbackStart },
      },
      select: { gameQuestionId: true },
    });
    const recentIds = new Set(recentSelections.map((r) => r.gameQuestionId));

    const freshPool = eligible.filter((q) => !recentIds.has(q.id));
    const pool = freshPool.length > 0 ? freshPool : eligible;

    // Prefer dedicated DAILY_QUESTION items when fresh ones exist, otherwise reuse library
    const dedicatedPool = pool.filter((q) => q.gameType === GameType.DAILY_QUESTION);
    const finalPool = dedicatedPool.length > 0 ? dedicatedPool : pool;
    const chosen = finalPool[randomInt(0, finalPool.length)]!;

    try {
      if (existing) {
        await prisma.dailyGameQuestionSelection.update({
          where: { id: existing.id },
          data: { gameQuestionId: chosen.id, timezone },
        });
      } else {
        await prisma.dailyGameQuestionSelection.create({
          data: {
            dateKey,
            timezone,
            language: params.language,
            gameQuestionId: chosen.id,
          },
        });
      }
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const raced = await prisma.dailyGameQuestionSelection.findUnique({
          where: {
            dateKey_language: {
              dateKey,
              language: params.language,
            },
          },
          include: {
            gameQuestion: {
              include: {
                category: { select: { code: true, nameEn: true } },
                translations: true,
                choices: { include: { translations: true } },
              },
            },
          },
        });
        if (raced?.gameQuestion) {
          return formatSelectedDailyResult({
            dateKey,
            timezone,
            language: params.language,
            question: raced.gameQuestion,
          });
        }
      }
      throw err;
    }

    return formatSelectedDailyResult({
      dateKey,
      timezone,
      language: params.language,
      question: chosen,
    });
  },
};
