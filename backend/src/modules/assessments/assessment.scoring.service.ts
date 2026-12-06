import {
  AssessmentQuestionSource,
  AssessmentType,
  ParticipantRole,
  Prisma,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import type { AnonymousPublicReportPayload } from './assessment.participation.types';

export const COMPATIBILITY_DISCLAIMER =
  'Compatibility scores are guidance, not a guarantee of marriage success, and differences are not morally right or wrong.';

export const ANONYMOUS_REPORT_DISCLAIMER =
  'Anonymous compatibility summary. Scores are guidance only and do not guarantee marriage success or treat differences as morally right or wrong.';

type DbClient = Prisma.TransactionClient | typeof prisma;

interface SnapshotCompatibilityRule {
  optionAId: string;
  optionBId: string;
  religionCombinationId?: string | null;
  compatibilityPoints: number | string;
  isExactMatch?: boolean;
}

interface QuestionScoringSnapshot {
  individualByOptionId?: Record<string, number | string>;
  compatibilityPairs?: SnapshotCompatibilityRule[];
}

export interface ComputedAssessmentScores {
  participantAId: string;
  participantBId: string;
  participantAIndividualScore: Prisma.Decimal | null;
  participantBIndividualScore: Prisma.Decimal;
  pairwiseCompatibilityScore: Prisma.Decimal | null;
  averageIndividualScore: Prisma.Decimal;
  maxPossibleIndividualScore: Prisma.Decimal;
  maxPossibleCompatibilityScore: Prisma.Decimal | null;
  scoringMetadata: Prisma.InputJsonValue;
}

function roundTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toDecimal(value: number): Prisma.Decimal {
  return new Prisma.Decimal(roundTwoDecimals(value).toFixed(2));
}

function parseScoringSnapshot(raw: unknown): QuestionScoringSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  return raw as QuestionScoringSnapshot;
}

function resolveCompatibilityRulePoints(
  rules: Array<{
    optionAId: string;
    optionBId: string;
    religionCombinationId: string | null;
    compatibilityPoints: number;
  }>,
  optionAId: string,
  optionBId: string,
  religionCombinationId: string | null,
): number | null {
  // Prefer religion-combination-specific rules, checking both option orderings for pair symmetry
  if (religionCombinationId) {
    const exactScoped = rules.find(
      (r) =>
        r.religionCombinationId === religionCombinationId &&
        r.optionAId === optionAId &&
        r.optionBId === optionBId,
    );
    if (exactScoped !== undefined) {
      return exactScoped.compatibilityPoints;
    }

    if (optionAId !== optionBId) {
      const symmetricScoped = rules.find(
        (r) =>
          r.religionCombinationId === religionCombinationId &&
          r.optionAId === optionBId &&
          r.optionBId === optionAId,
      );
      if (symmetricScoped !== undefined) {
        return symmetricScoped.compatibilityPoints;
      }
    }
  }

  // Fallback to unscoped compatibility rules
  const exactUnscoped = rules.find(
    (r) =>
      r.religionCombinationId === null &&
      r.optionAId === optionAId &&
      r.optionBId === optionBId,
  );
  if (exactUnscoped !== undefined) {
    return exactUnscoped.compatibilityPoints;
  }

  if (optionAId !== optionBId) {
    const symmetricUnscoped = rules.find(
      (r) =>
        r.religionCombinationId === null &&
        r.optionAId === optionBId &&
        r.optionBId === optionAId,
    );
    if (symmetricUnscoped !== undefined) {
      return symmetricUnscoped.compatibilityPoints;
    }
  }

  return null;
}

function extractStandardOptionIdsFromAnswer(
  ans:
    | {
        selectedStandardOptionId?: string | null;
        selectedOptionSnapshot?: unknown;
        selections?: Array<{ answerOptionId: string }>;
      }
    | undefined,
): string[] {
  if (!ans) return [];
  if (Array.isArray(ans.selections) && ans.selections.length > 0) {
    return ans.selections.map((s) => s.answerOptionId);
  }
  const snap = ans.selectedOptionSnapshot;
  if (
    snap &&
    typeof snap === 'object' &&
    Array.isArray((snap as { selectedOptions?: unknown }).selectedOptions)
  ) {
    const ids = (snap as { selectedOptions: Array<{ id?: unknown }> }).selectedOptions
      .map((o) => o?.id)
      .filter((id): id is string => typeof id === 'string');
    if (ids.length > 0) {
      return ids;
    }
  }
  return ans.selectedStandardOptionId ? [ans.selectedStandardOptionId] : [];
}

/**
 * Formats a Decimal(8, 2) score value consistently to two decimal places.
 */
export function formatScoreDecimal(value: Prisma.Decimal | string | number): string {
  return new Prisma.Decimal(value).toFixed(2);
}

/**
 * Builds the privacy-safe anonymous report payload containing only pairwise
 * compatibility and average individual scores (never names, IDs, answers, or individual scores).
 */
export function buildAnonymousPublicReportPayload(result: {
  pairwiseCompatibilityScore: Prisma.Decimal | string | number;
  averageIndividualScore: Prisma.Decimal | string | number;
}): AnonymousPublicReportPayload {
  return {
    pairwiseCompatibilityScore: formatScoreDecimal(result.pairwiseCompatibilityScore),
    averageIndividualScore: formatScoreDecimal(result.averageIndividualScore),
    disclaimer: ANONYMOUS_REPORT_DISCLAIMER,
  };
}

/**
 * Calculates individual scores for Participant A (CREATOR) and Participant B (INVITED),
 * pairwise compatibility score, and average individual score from admin-configured rules.
 */
export async function calculateAssessmentScores(
  db: DbClient,
  assessmentId: string,
): Promise<ComputedAssessmentScores> {
  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      participants: true,
      questions: {
        orderBy: { displayOrder: 'asc' },
      },
      answers: true,
    },
  });

  if (!assessment) {
    throw new AppError('Assessment not found for scoring calculation', 404);
  }

  const participantA = assessment.participants.find(
    (p) => p.role === ParticipantRole.CREATOR,
  );
  const participantB = assessment.participants.find(
    (p) => p.role === ParticipantRole.INVITED,
  );

  if (!participantA || !participantB) {
    throw new AppError('Both participants are required for scoring calculation', 400);
  }

  const answerByParticipantAndQuestion = new Map<
    string,
    (typeof assessment.answers)[number]
  >();
  for (const ans of assessment.answers) {
    answerByParticipantAndQuestion.set(
      `${ans.participantId}:${ans.assessmentQuestionId}`,
      ans,
    );
  }

  const standardQuestionIds = assessment.questions
    .filter(
      (q) =>
        q.sourceType === AssessmentQuestionSource.STANDARD && q.standardQuestionId,
    )
    .map((q) => q.standardQuestionId!);

  const customQuestionIds = assessment.questions
    .filter(
      (q) =>
        q.sourceType === AssessmentQuestionSource.CUSTOM && q.customQuestionId,
    )
    .map((q) => q.customQuestionId!);

  const [individualRulesRows, compatibilityRulesRows] =
    standardQuestionIds.length > 0
      ? await Promise.all([
          db.individualScoringRule.findMany({
            where: { questionId: { in: standardQuestionIds } },
          }),
          db.compatibilityScoringRule.findMany({
            where: {
              questionId: { in: standardQuestionIds },
              OR: [
                ...(assessment.religionCombinationId
                  ? [{ religionCombinationId: assessment.religionCombinationId }]
                  : []),
                { religionCombinationId: null },
              ],
            },
          }),
        ])
      : [[], []];

  const [customIndividualRulesRows, customCompatibilityRulesRows] =
    customQuestionIds.length > 0
      ? await Promise.all([
          db.customIndividualScoringRule.findMany({
            where: { customQuestionId: { in: customQuestionIds } },
          }),
          db.customCompatibilityScoringRule.findMany({
            where: { customQuestionId: { in: customQuestionIds } },
          }),
        ])
      : [[], []];

  const customIndivRulesByQuestionId = new Map<string, Map<string, number>>();
  for (const rule of customIndividualRulesRows) {
    let optMap = customIndivRulesByQuestionId.get(rule.customQuestionId);
    if (!optMap) {
      optMap = new Map<string, number>();
      customIndivRulesByQuestionId.set(rule.customQuestionId, optMap);
    }
    optMap.set(rule.customAnswerOptionId, Number(rule.points));
  }

  const customCompatRulesByQuestionId = new Map<
    string,
    Array<{
      optionAId: string;
      optionBId: string;
      religionCombinationId: string | null;
      compatibilityPoints: number;
    }>
  >();
  for (const rule of customCompatibilityRulesRows) {
    const list = customCompatRulesByQuestionId.get(rule.customQuestionId) ?? [];
    list.push({
      optionAId: rule.optionAId,
      optionBId: rule.optionBId,
      religionCombinationId: null,
      compatibilityPoints: Number(rule.compatibilityPoints),
    });
    customCompatRulesByQuestionId.set(rule.customQuestionId, list);
  }

  const indivRulesByQuestionId = new Map<string, Map<string, number>>();
  for (const rule of individualRulesRows) {
    let optMap = indivRulesByQuestionId.get(rule.questionId);
    if (!optMap) {
      optMap = new Map<string, number>();
      indivRulesByQuestionId.set(rule.questionId, optMap);
    }
    optMap.set(rule.answerOptionId, Number(rule.points));
  }

  const compatRulesByQuestionId = new Map<
    string,
    Array<{
      optionAId: string;
      optionBId: string;
      religionCombinationId: string | null;
      compatibilityPoints: number;
    }>
  >();
  for (const rule of compatibilityRulesRows) {
    const list = compatRulesByQuestionId.get(rule.questionId) ?? [];
    list.push({
      optionAId: rule.optionAId,
      optionBId: rule.optionBId,
      religionCombinationId: rule.religionCombinationId,
      compatibilityPoints: Number(rule.compatibilityPoints),
    });
    compatRulesByQuestionId.set(rule.questionId, list);
  }

  const assessmentType =
    (assessment as { assessmentType?: AssessmentType }).assessmentType ??
    AssessmentType.PARTNERS;
  const isReceiverOnly =
    assessmentType === AssessmentType.GETTING_TO_KNOW_EACH_OTHER;

  let participantATotal = 0;
  let participantBTotal = 0;
  let pairwiseCompatTotal = 0;
  let maxIndividualTotal = 0;
  let maxCompatTotal = 0;

  let standardQuestionsCount = 0;
  let customQuestionsCount = 0;
  let personalizedQuestionsCount = 0;

  const customQuestionsMetadata: Array<{
    assessmentQuestionId: string;
    customQuestionId: string | null;
    importanceWeight: string;
    status: 'SCORED_FROM_SNAPSHOT' | 'SCORED_FROM_DB_RULES';
  }> = [];

  for (const question of assessment.questions) {
    const answerA = answerByParticipantAndQuestion.get(
      `${participantA.id}:${question.id}`,
    );
    const answerB = answerByParticipantAndQuestion.get(
      `${participantB.id}:${question.id}`,
    );

    if (isReceiverOnly) {
      if (!answerB) {
        throw new AppError(
          `Invited participant must answer question #${question.displayOrder} before calculating results`,
          409,
        );
      }
    } else if (!answerA || !answerB) {
      throw new AppError(
        `Both participants must answer question #${question.displayOrder} before calculating results`,
        409,
      );
    }

    const weight = Number(question.importanceWeightSnapshot);
    const snapshotRules = parseScoringSnapshot(question.scoringRulesSnapshot);

    if (question.sourceType === AssessmentQuestionSource.STANDARD) {
      standardQuestionsCount += 1;
      const stdQuestionId = question.standardQuestionId;
      const optAIds = extractStandardOptionIdsFromAnswer(answerA);
      const optBIds = extractStandardOptionIdsFromAnswer(answerB);

      if (!stdQuestionId || optBIds.length === 0 || (!isReceiverOnly && optAIds.length === 0)) {
        throw new AppError(
          `Standard question #${question.displayOrder} answer is missing standard option references`,
          400,
        );
      }

      // Resolve individual scoring rules (snapshot first, falling back to live DB rules only if missing)
      const optMap = new Map<string, number>();
      if (
        snapshotRules?.individualByOptionId &&
        Object.keys(snapshotRules.individualByOptionId).length > 0
      ) {
        for (const [k, v] of Object.entries(snapshotRules.individualByOptionId)) {
          optMap.set(k, Number(v));
        }
      }
      const liveIndivMap = indivRulesByQuestionId.get(stdQuestionId);
      if (liveIndivMap) {
        for (const [k, v] of liveIndivMap.entries()) {
          if (!optMap.has(k)) {
            optMap.set(k, v);
          }
        }
      }

      const resolveAvgIndivPoints = (optionIds: string[]): number | undefined => {
        if (optionIds.length === 0) return undefined;
        let sum = 0;
        for (const oid of optionIds) {
          const pts = optMap.get(oid);
          if (pts === undefined) return undefined;
          sum += pts;
        }
        return roundTwoDecimals(sum / optionIds.length);
      };

      const pointsB = resolveAvgIndivPoints(optBIds);
      const pointsA = !isReceiverOnly ? resolveAvgIndivPoints(optAIds) : undefined;

      if (pointsB === undefined || (!isReceiverOnly && pointsA === undefined)) {
        throw new AppError(
          `Individual scoring rule is not configured for standard question #${question.displayOrder}`,
          503,
          { code: 'SCORING_RULE_MISSING', assessmentQuestionId: question.id },
        );
      }

      const maxQIndivPoints = Math.max(...Array.from(optMap.values()));

      if (isReceiverOnly) {
        participantBTotal += roundTwoDecimals(pointsB * weight);
        maxIndividualTotal += roundTwoDecimals(maxQIndivPoints * weight);
      } else {
        // Resolve compatibility scoring rule (snapshot first, then live DB fallback)
        const liveCompatRules = compatRulesByQuestionId.get(stdQuestionId) ?? [];
        const snapshotCompatRules = (snapshotRules?.compatibilityPairs ?? []).map(
          (r) => ({
            optionAId: r.optionAId,
            optionBId: r.optionBId,
            religionCombinationId: r.religionCombinationId ?? null,
            compatibilityPoints: Number(r.compatibilityPoints),
          }),
        );
        const mergedCompatRules =
          snapshotCompatRules.length > 0 ? snapshotCompatRules : liveCompatRules;

        let pairSum = 0;
        let pairCount = 0;
        let compatMissing = false;
        for (const idA of optAIds) {
          for (const idB of optBIds) {
            const pairPoints = resolveCompatibilityRulePoints(
              mergedCompatRules,
              idA,
              idB,
              assessment.religionCombinationId,
            );
            if (pairPoints === null) {
              compatMissing = true;
              break;
            }
            pairSum += pairPoints;
            pairCount += 1;
          }
          if (compatMissing) break;
        }
        const compatPoints =
          !compatMissing && pairCount > 0
            ? roundTwoDecimals(pairSum / pairCount)
            : null;

        if (compatPoints === null) {
          throw new AppError(
            `Compatibility scoring rule is not configured for standard question #${question.displayOrder}`,
            503,
            { code: 'SCORING_RULE_MISSING', assessmentQuestionId: question.id },
          );
        }

        const maxQCompatPoints = Math.max(
          ...mergedCompatRules.map((r) => r.compatibilityPoints),
        );

        participantATotal += roundTwoDecimals(pointsA! * weight);
        participantBTotal += roundTwoDecimals(pointsB * weight);
        pairwiseCompatTotal += roundTwoDecimals(compatPoints * weight);
        maxIndividualTotal += roundTwoDecimals(maxQIndivPoints * weight);
        maxCompatTotal += roundTwoDecimals(maxQCompatPoints * weight);
      }
    } else {
      const isPersonalized =
        question.sourceType === AssessmentQuestionSource.PERSONALIZED_AI;
      if (isPersonalized) {
        personalizedQuestionsCount += 1;
      } else {
        customQuestionsCount += 1;
      }

      const optAId = isPersonalized
        ? (answerA as { selectedPersonalizedOptionId?: string | null } | undefined)
            ?.selectedPersonalizedOptionId
        : answerA?.selectedCustomOptionId;
      const optBId = isPersonalized
        ? (answerB as { selectedPersonalizedOptionId?: string | null })
            .selectedPersonalizedOptionId
        : answerB.selectedCustomOptionId;

      if (!optBId || (!isReceiverOnly && !optAId)) {
        throw new AppError(
          `${isPersonalized ? 'Personalized AI' : 'Custom'} question #${question.displayOrder} answer is missing option references`,
          400,
        );
      }

      const snapshotIndivMap = snapshotRules?.individualByOptionId;
      const snapshotCompatRules = (snapshotRules?.compatibilityPairs ?? []).map(
        (r) => ({
          optionAId: r.optionAId,
          optionBId: r.optionBId,
          religionCombinationId: r.religionCombinationId ?? null,
          compatibilityPoints: Number(r.compatibilityPoints),
        }),
      );

      const dbIndivMap =
        !isPersonalized && question.customQuestionId
          ? customIndivRulesByQuestionId.get(question.customQuestionId)
          : undefined;
      const dbCompatRules =
        !isPersonalized && question.customQuestionId
          ? (customCompatRulesByQuestionId.get(question.customQuestionId) ?? [])
          : [];

      const hasCompleteSnapshot =
        Boolean(snapshotIndivMap && Object.keys(snapshotIndivMap).length > 0) &&
        (isReceiverOnly || snapshotCompatRules.length > 0);

      const resolvedIndivMap = new Map<string, number>();
      if (hasCompleteSnapshot && snapshotIndivMap) {
        for (const [k, v] of Object.entries(snapshotIndivMap)) {
          resolvedIndivMap.set(k, Number(v));
        }
      } else if (dbIndivMap) {
        for (const [k, v] of dbIndivMap.entries()) {
          resolvedIndivMap.set(k, v);
        }
      }

      const resolvedCompatRules = hasCompleteSnapshot
        ? snapshotCompatRules
        : dbCompatRules;

      const pointsB = resolvedIndivMap.get(optBId);
      const pointsA = optAId ? resolvedIndivMap.get(optAId) : undefined;

      if (isReceiverOnly) {
        if (pointsB === undefined || resolvedIndivMap.size === 0) {
          throw new AppError(
            `Scoring rules are not configured for ${isPersonalized ? 'personalized' : 'custom'} question #${question.displayOrder}`,
            503,
            { code: 'SCORING_RULE_MISSING', assessmentQuestionId: question.id },
          );
        }

        const maxIndiv = Math.max(...Array.from(resolvedIndivMap.values()));
        participantBTotal += roundTwoDecimals(pointsB * weight);
        maxIndividualTotal += roundTwoDecimals(maxIndiv * weight);

        if (!isPersonalized) {
          customQuestionsMetadata.push({
            assessmentQuestionId: question.id,
            customQuestionId: question.customQuestionId,
            importanceWeight: weight.toFixed(2),
            status: hasCompleteSnapshot ? 'SCORED_FROM_SNAPSHOT' : 'SCORED_FROM_DB_RULES',
          });
        }
      } else {
        const compatPoints =
          resolvedCompatRules.length > 0
            ? resolveCompatibilityRulePoints(
                resolvedCompatRules,
                optAId!,
                optBId,
                null,
              )
            : null;

        if (
          pointsA === undefined ||
          pointsB === undefined ||
          compatPoints === null ||
          resolvedIndivMap.size === 0
        ) {
          throw new AppError(
            `Scoring rules are not configured for ${isPersonalized ? 'personalized' : 'custom'} question #${question.displayOrder}`,
            503,
            { code: 'SCORING_RULE_MISSING', assessmentQuestionId: question.id },
          );
        }

        const maxIndiv = Math.max(...Array.from(resolvedIndivMap.values()));
        const maxCompat = Math.max(
          ...resolvedCompatRules.map((r) => r.compatibilityPoints),
        );

        participantATotal += roundTwoDecimals(pointsA * weight);
        participantBTotal += roundTwoDecimals(pointsB * weight);
        pairwiseCompatTotal += roundTwoDecimals(compatPoints * weight);
        maxIndividualTotal += roundTwoDecimals(maxIndiv * weight);
        maxCompatTotal += roundTwoDecimals(maxCompat * weight);

        if (!isPersonalized) {
          customQuestionsMetadata.push({
            assessmentQuestionId: question.id,
            customQuestionId: question.customQuestionId,
            importanceWeight: weight.toFixed(2),
            status: hasCompleteSnapshot ? 'SCORED_FROM_SNAPSHOT' : 'SCORED_FROM_DB_RULES',
          });
        }
      }
    }
  }

  const indivB = roundTwoDecimals(participantBTotal);

  if (isReceiverOnly) {
    return {
      participantAId: participantA.id,
      participantBId: participantB.id,
      participantAIndividualScore: null,
      participantBIndividualScore: toDecimal(indivB),
      pairwiseCompatibilityScore: null,
      averageIndividualScore: toDecimal(indivB),
      maxPossibleIndividualScore: toDecimal(maxIndividualTotal),
      maxPossibleCompatibilityScore: null,
      scoringMetadata: {
        disclaimer: COMPATIBILITY_DISCLAIMER,
        assessmentType,
        receiverOnly: true,
        religionCombinationId: assessment.religionCombinationId,
        standardQuestionsCount,
        customQuestionsCount,
        personalizedQuestionsCount,
        customQuestions: customQuestionsMetadata,
      } as unknown as Prisma.InputJsonValue,
    };
  }

  const indivA = roundTwoDecimals(participantATotal);
  const pairwise = roundTwoDecimals(pairwiseCompatTotal);
  const averageIndiv = roundTwoDecimals((indivA + indivB) / 2);

  return {
    participantAId: participantA.id,
    participantBId: participantB.id,
    participantAIndividualScore: toDecimal(indivA),
    participantBIndividualScore: toDecimal(indivB),
    pairwiseCompatibilityScore: toDecimal(pairwise),
    averageIndividualScore: toDecimal(averageIndiv),
    maxPossibleIndividualScore: toDecimal(maxIndividualTotal),
    maxPossibleCompatibilityScore: toDecimal(maxCompatTotal),
    scoringMetadata: {
      disclaimer: COMPATIBILITY_DISCLAIMER,
      assessmentType,
      receiverOnly: false,
      religionCombinationId: assessment.religionCombinationId,
      standardQuestionsCount,
      customQuestionsCount,
      personalizedQuestionsCount,
      customQuestions: customQuestionsMetadata,
    } as unknown as Prisma.InputJsonValue,
  };
}
