import {
  AdminRoleCode,
  Language,
  Prisma,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';

function assertScoringAccess(actor: AuthenticatedAdmin): void {
  const allowed =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.SCORING_MANAGE));
  if (!allowed) {
    throw new AppError('Insufficient permissions to manage scoring rules', 403);
  }
}

export interface UpdateStandardQuestionScoringInput {
  importanceWeight: number;
  individualRules: Array<{
    answerOptionId: string;
    points: number;
  }>;
  compatibilityRules: Array<{
    optionAId: string;
    optionBId: string;
    religionCombinationId?: string | null;
    compatibilityPoints: number;
    isExactMatch?: boolean;
  }>;
  replaceAllCompatibilityScopes?: boolean;
}

export const scoringService = {
  async listStandardQuestionsScoring(actor: AuthenticatedAdmin) {
    assertScoringAccess(actor);

    const [questions, combinations] = await Promise.all([
      prisma.question.findMany({
        include: {
          translations: {
            where: { language: Language.ENGLISH },
            select: { text: true },
          },
          answerOptions: {
            orderBy: { displayOrder: 'asc' },
            include: {
              translations: {
                where: { language: Language.ENGLISH },
                select: { label: true },
              },
            },
          },
          individualScoringRules: true,
          compatibilityRules: {
            include: {
              religionCombination: { select: { id: true, code: true } },
            },
          },
        },
        orderBy: [{ isActive: 'desc' }, { code: 'asc' }],
      }),
      prisma.religionCombination.findMany({
        orderBy: { code: 'asc' },
      }),
    ]);

    return {
      religionCombinations: combinations.map((c) => ({
        id: c.id,
        code: c.code,
        religionA: c.religionA,
        religionB: c.religionB,
      })),
      questions: questions.map((q) => ({
        id: q.id,
        code: q.code,
        status: q.status,
        isActive: q.isActive,
        importanceWeight: Number(q.importanceWeight),
        prompt: q.translations[0]?.text ?? q.code ?? q.id,
        options: q.answerOptions.map((o) => ({
          id: o.id,
          optionKey: o.optionKey,
          displayOrder: o.displayOrder,
          label: o.translations[0]?.label ?? o.optionKey,
        })),
        individualScoringRules: q.individualScoringRules.map((r) => ({
          id: r.id,
          answerOptionId: r.answerOptionId,
          points: Number(r.points),
        })),
        compatibilityScoringRules: q.compatibilityRules.map((r) => ({
          id: r.id,
          optionAId: r.optionAId,
          optionBId: r.optionBId,
          religionCombinationId: r.religionCombinationId,
          religionCombinationCode: r.religionCombination?.code ?? null,
          compatibilityPoints: Number(r.compatibilityPoints),
          isExactMatch: r.isExactMatch,
        })),
      })),
    };
  },

  async updateStandardQuestionScoring(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: UpdateStandardQuestionScoringInput,
    ipAddress?: string,
  ) {
    assertScoringAccess(actor);

    return prisma.$transaction(async (tx) => {
      const question = await tx.question.findUnique({
        where: { id: questionId },
        include: { answerOptions: { select: { id: true } } },
      });
      if (!question) {
        throw new AppError('Standard question not found', 404);
      }

      const validOptionIds = new Set(question.answerOptions.map((o) => o.id));
      for (const rule of input.individualRules) {
        if (!validOptionIds.has(rule.answerOptionId)) {
          throw new AppError(
            `Option ${rule.answerOptionId} does not belong to question ${question.code ?? question.id}`,
            400,
          );
        }
      }

      const seenPairKeys = new Set<string>();
      for (const pair of input.compatibilityRules) {
        if (!validOptionIds.has(pair.optionAId) || !validOptionIds.has(pair.optionBId)) {
          throw new AppError(
            'Compatibility rule options must belong to the target question',
            400,
          );
        }
        const key = `${pair.religionCombinationId ?? 'GLOBAL'}:${pair.optionAId}:${pair.optionBId}`;
        if (seenPairKeys.has(key)) {
          throw new AppError(`Duplicate compatibility rule pair: ${key}`, 409);
        }
        seenPairKeys.add(key);
      }

      await tx.question.update({
        where: { id: questionId },
        data: {
          importanceWeight: new Prisma.Decimal(input.importanceWeight.toFixed(2)),
        },
      });

      await tx.individualScoringRule.deleteMany({
        where: { questionId },
      });
      if (input.individualRules.length > 0) {
        await tx.individualScoringRule.createMany({
          data: input.individualRules.map((r) => ({
            questionId,
            answerOptionId: r.answerOptionId,
            points: new Prisma.Decimal(r.points.toFixed(2)),
          })),
        });
      }

      if (input.replaceAllCompatibilityScopes) {
        await tx.compatibilityScoringRule.deleteMany({
          where: { questionId },
        });
      } else {
        const scopesToReplace = Array.from(
          new Set(
            input.compatibilityRules.map((pair) => pair.religionCombinationId ?? null),
          ),
        );
        for (const scopeId of scopesToReplace) {
          await tx.compatibilityScoringRule.deleteMany({
            where: {
              questionId,
              religionCombinationId: scopeId,
            },
          });
        }
      }
      for (const pair of input.compatibilityRules) {
        await tx.compatibilityScoringRule.create({
          data: {
            questionId,
            optionAId: pair.optionAId,
            optionBId: pair.optionBId,
            religionCombinationId: pair.religionCombinationId ?? null,
            compatibilityPoints: new Prisma.Decimal(
              pair.compatibilityPoints.toFixed(2),
            ),
            isExactMatch: pair.isExactMatch ?? pair.optionAId === pair.optionBId,
          },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'STANDARD_SCORING_UPDATED',
          entityType: 'Question',
          entityId: questionId,
          ipAddress: ipAddress ?? null,
          metadata: {
            questionCode: question.code,
            importanceWeight: input.importanceWeight,
            individualRulesCount: input.individualRules.length,
            compatibilityRulesCount: input.compatibilityRules.length,
          },
        },
      });

      return {
        questionId,
        importanceWeight: input.importanceWeight,
        individualRulesCount: input.individualRules.length,
        compatibilityRulesCount: input.compatibilityRules.length,
      };
    });
  },
};
