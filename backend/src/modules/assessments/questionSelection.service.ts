import { randomInt } from 'crypto';
import {
  AssessmentType,
  Language,
  Prisma,
  QuestionAnswerType,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { languageSettingsService } from '../questions/languageSettings.service';
import { assessmentSettingsService } from './assessment.settings.service';

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface CandidateQuestionRecord {
  id: string;
  code: string | null;
  categoryId?: string | null;
  answerType?: QuestionAnswerType;
  deletedAt?: Date | null;
  importanceWeight: Prisma.Decimal;
  isBankEligible?: boolean;
  applicableAssessmentType?: AssessmentType | null;
  version: number;
  translations: Array<{
    language: Language;
    text: string;
    helpText: string | null;
    isActive?: boolean;
  }>;
  answerOptions: Array<{
    id: string;
    optionKey: string;
    displayOrder: number;
    isActive: boolean;
    translations: Array<{
      language: Language;
      label: string;
      isActive?: boolean;
    }>;
  }>;
  applicabilities: Array<{
    religionCombinationId: string;
    isApplicable: boolean;
    proportionWeight: Prisma.Decimal | null;
  }>;
}

export interface SelectedStandardQuestion {
  questionId: string;
  answerType?: QuestionAnswerType;
  importanceWeight: Prisma.Decimal;
  questionTranslationsSnapshot: Record<string, { text: string; helpText: string | null }>;
  answerOptionsSnapshot: Array<{
    id: string;
    optionKey: string;
    displayOrder: number;
    translations: Record<string, { label: string }>;
  }>;
}

export function determineReligionCombinationCode(
  religionA: Religion,
  religionB: Religion,
): ReligionCombinationCode {
  if (religionA === Religion.MUSLIM && religionB === Religion.MUSLIM) {
    return ReligionCombinationCode.MUSLIM_MUSLIM;
  }
  if (religionA === Religion.CHRISTIAN && religionB === Religion.CHRISTIAN) {
    return ReligionCombinationCode.CHRISTIAN_CHRISTIAN;
  }
  return ReligionCombinationCode.MUSLIM_CHRISTIAN;
}

export function hasRequiredTranslations(
  question: CandidateQuestionRecord,
  requiredLanguages: Language[],
): boolean {
  const qTransMap = new Map<Language, string>();
  for (const t of question.translations) {
    if (t.isActive !== false && t.text.trim().length > 0) {
      qTransMap.set(t.language, t.text);
    }
  }

  for (const lang of requiredLanguages) {
    if (!qTransMap.has(lang)) {
      return false;
    }
  }

  const activeOptions = question.answerOptions.filter((opt) => opt.isActive);
  if (activeOptions.length < 2) {
    return false;
  }

  for (const option of activeOptions) {
    const optTransMap = new Map<Language, string>();
    for (const ot of option.translations) {
      if (ot.isActive !== false && ot.label.trim().length > 0) {
        optTransMap.set(ot.language, ot.label);
      }
    }
    for (const lang of requiredLanguages) {
      if (!optTransMap.has(lang)) {
        return false;
      }
    }
  }

  return true;
}

function defaultRandomFraction(): number {
  // Cryptographically random float in [0, 1)
  return randomInt(0, 1_000_000_000) / 1_000_000_000;
}

/**
 * Weighted random sampling without replacement.
 */
export function weightedSampleWithoutReplacement<T>(
  items: Array<{ item: T; weight: number }>,
  count: number,
  randomFraction: () => number = defaultRandomFraction,
): T[] {
  const pool = items.filter((entry) => entry.weight > 0);
  if (pool.length < count) {
    throw new AppError(
      'Insufficient positive-weight eligible questions to satisfy requested count',
      400,
    );
  }

  const selected: T[] = [];
  const remaining = [...pool];

  for (let i = 0; i < count; i++) {
    const totalWeight = remaining.reduce((sum, entry) => sum + entry.weight, 0);
    let threshold = randomFraction() * totalWeight;
    let chosenIndex = remaining.length - 1;

    for (let idx = 0; idx < remaining.length; idx++) {
      threshold -= remaining[idx]!.weight;
      if (threshold < 0) {
        chosenIndex = idx;
        break;
      }
    }

    const [picked] = remaining.splice(chosenIndex, 1);
    if (picked) {
      selected.push(picked.item);
    }
  }

  return selected;
}

function toSnapshot(
  question: CandidateQuestionRecord,
  requiredLanguages: Language[],
): SelectedStandardQuestion {
  const requiredSet = new Set(requiredLanguages);
  const questionTranslationsSnapshot: Record<
    string,
    { text: string; helpText: string | null }
  > = {};

  for (const tr of question.translations) {
    if (requiredSet.has(tr.language) && tr.isActive !== false) {
      questionTranslationsSnapshot[tr.language] = {
        text: tr.text,
        helpText: tr.helpText,
      };
    }
  }

  const activeOptions = question.answerOptions
    .filter((opt) => opt.isActive)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const answerOptionsSnapshot = activeOptions.map((opt) => {
    const translations: Record<string, { label: string }> = {};
    for (const tr of opt.translations) {
      if (requiredSet.has(tr.language) && tr.isActive !== false) {
        translations[tr.language] = { label: tr.label };
      }
    }
    return {
      id: opt.id,
      optionKey: opt.optionKey,
      displayOrder: opt.displayOrder,
      translations,
    };
  });

  return {
    questionId: question.id,
    answerType: question.answerType ?? QuestionAnswerType.YES_NO,
    importanceWeight: question.importanceWeight,
    questionTranslationsSnapshot,
    answerOptionsSnapshot,
  };
}

export const questionSelectionService = {
  /**
   * Selects `questionCount` distinct, active, approved, translated standard questions
   * respecting the religion combination and configured proportions.
   */
  async selectRandomStandardQuestions(params: {
    db?: DbClient;
    religionCombinationId: string;
    religionCombinationCode: ReligionCombinationCode;
    combinationQuestionProportion: number;
    questionCount: number;
    requiredLanguages: Language[];
    assessmentType?: AssessmentType;
    categoryIds?: string[];
    excludeQuestionIds?: string[];
    randomFraction?: () => number;
  }): Promise<SelectedStandardQuestion[]> {
    const db = params.db ?? prisma;
    const {
      religionCombinationId,
      religionCombinationCode,
      combinationQuestionProportion,
      questionCount,
      requiredLanguages,
      assessmentType,
      categoryIds,
      excludeQuestionIds = [],
      randomFraction = defaultRandomFraction,
    } = params;

    const categoryFilterIds =
      categoryIds && categoryIds.length > 0 ? Array.from(new Set(categoryIds)) : null;

    for (const lang of requiredLanguages) {
      await languageSettingsService.assertLanguageAvailable(lang, db);
    }

    const candidates = (await db.question.findMany({
      where: {
        isActive: true,
        isBankEligible: true,
        deletedAt: null,
        status: QuestionStatus.APPROVED,
        ...(categoryFilterIds
          ? { categoryId: { in: categoryFilterIds } }
          : {}),
        ...(assessmentType
          ? {
              OR: [
                { applicableAssessmentType: null },
                { applicableAssessmentType: assessmentType },
              ],
            }
          : {}),
        applicabilities: {
          some: {
            religionCombinationId,
            isApplicable: true,
          },
        },
      },
      include: {
        translations: true,
        answerOptions: {
          where: { isActive: true },
          orderBy: { displayOrder: 'asc' },
          include: {
            translations: true,
          },
        },
        applicabilities: {
          where: { isApplicable: true },
        },
      },
    })) as unknown as CandidateQuestionRecord[];

    const eligible = candidates
      .filter((q) => {
        if (q.isBankEligible === false) return false;
        if (q.deletedAt) return false;
        if (categoryFilterIds) {
          if (!q.categoryId || !categoryFilterIds.includes(q.categoryId)) {
            return false;
          }
        }
        if (
          assessmentType &&
          q.applicableAssessmentType !== undefined &&
          q.applicableAssessmentType !== null &&
          q.applicableAssessmentType !== assessmentType
        ) {
          return false;
        }
        return hasRequiredTranslations(q, requiredLanguages);
      })
      .map((q) => {
        const appForCombination = q.applicabilities.find(
          (a) => a.religionCombinationId === religionCombinationId && a.isApplicable,
        );
        const weight =
          appForCombination?.proportionWeight !== null &&
          appForCombination?.proportionWeight !== undefined
            ? Number(appForCombination.proportionWeight)
            : 1;
        const applicableCount = q.applicabilities.filter((a) => a.isApplicable).length;
        return {
          item: q,
          weight,
          isSpecific: applicableCount > 0 && applicableCount < 3,
        };
      })
      .filter((entry) => entry.weight > 0);

    if (eligible.length < questionCount) {
      throw new AppError(
        `Insufficient eligible standard questions: requested ${questionCount}, found ${eligible.length} active approved questions with required translations`,
        400,
      );
    }

    const excludedSet = new Set(excludeQuestionIds);
    const unseenEligible =
      excludedSet.size > 0
        ? eligible.filter((entry) => !excludedSet.has(entry.item.id))
        : eligible;

    const samplingPool =
      unseenEligible.length >= questionCount ? unseenEligible : eligible;

    const overridePercent = await assessmentSettingsService.getReligionProportionOverride(
      religionCombinationCode,
      db,
    );
    const targetSpecificPercent = overridePercent ?? combinationQuestionProportion;

    const specificPool = samplingPool.filter((e) => e.isSpecific);
    const universalPool = samplingPool.filter((e) => !e.isSpecific);

    let chosen: CandidateQuestionRecord[];

    if (
      unseenEligible.length > 0 &&
      unseenEligible.length < questionCount
    ) {
      // Take all unseen questions first, then top up from remaining eligible without duplicates
      const pickedUnseen = unseenEligible.map((e) => e.item);
      const pickedIds = new Set(pickedUnseen.map((q) => q.id));
      const remainingPool = eligible.filter((e) => !pickedIds.has(e.item.id));
      const topUp = weightedSampleWithoutReplacement(
        remainingPool,
        questionCount - pickedUnseen.length,
        randomFraction,
      );
      chosen = [...pickedUnseen, ...topUp];
    } else if (
      specificPool.length > 0 &&
      universalPool.length > 0 &&
      targetSpecificPercent > 0 &&
      targetSpecificPercent <= 100
    ) {
      const desiredSpecific = Math.round(
        (questionCount * targetSpecificPercent) / 100,
      );
      const takeSpecific = Math.min(desiredSpecific, specificPool.length);
      const takeUniversal = Math.min(
        questionCount - takeSpecific,
        universalPool.length,
      );

      const pickedSpecific =
        takeSpecific > 0
          ? weightedSampleWithoutReplacement(specificPool, takeSpecific, randomFraction)
          : [];
      const pickedUniversal =
        takeUniversal > 0
          ? weightedSampleWithoutReplacement(
              universalPool,
              takeUniversal,
              randomFraction,
            )
          : [];

      chosen = [...pickedSpecific, ...pickedUniversal];

      if (chosen.length < questionCount) {
        const chosenIds = new Set(chosen.map((q) => q.id));
        const leftover = samplingPool.filter((e) => !chosenIds.has(e.item.id));
        const topUp = weightedSampleWithoutReplacement(
          leftover,
          questionCount - chosen.length,
          randomFraction,
        );
        chosen = [...chosen, ...topUp];
      }
    } else {
      chosen = weightedSampleWithoutReplacement(
        samplingPool,
        questionCount,
        randomFraction,
      );
    }

    // Final duplicate guard
    const uniqueIds = new Set(chosen.map((q) => q.id));
    if (chosen.length !== questionCount || uniqueIds.size !== questionCount) {
      throw new AppError('Failed to select unique standard questions', 500);
    }

    return chosen.map((q) => toSnapshot(q, requiredLanguages));
  },
};
