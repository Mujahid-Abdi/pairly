import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import { authenticateAdmin, requirePermissions } from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { scoringService } from './scoring.service';

const questionIdParamSchema = z.object({
  questionId: z.string().uuid('Invalid questionId'),
});

const updateStandardScoringSchema = z
  .object({
    importanceWeight: z.number().min(0).max(100),
    individualRules: z.array(
      z
        .object({
          answerOptionId: z.string().uuid(),
          points: z.number().min(0).max(1000),
        })
        .strict(),
    ),
    compatibilityRules: z.array(
      z
        .object({
          optionAId: z.string().uuid(),
          optionBId: z.string().uuid(),
          religionCombinationId: z.string().uuid().nullable().optional(),
          compatibilityPoints: z.number().min(0).max(1000),
          isExactMatch: z.boolean().optional(),
        })
        .strict(),
    ),
    replaceAllCompatibilityScopes: z.boolean().optional(),
  })
  .strict();

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

export async function listStandardScoring(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const data = await scoringService.listStandardQuestionsScoring(actor);
  res.status(200).json({ status: 'ok', data });
}

export async function updateStandardScoring(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { questionId } = questionIdParamSchema.parse(req.params);
  const body = updateStandardScoringSchema.parse(req.body);
  const data = await scoringService.updateStandardQuestionScoring(
    actor,
    questionId,
    body,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export const scoringRouter = Router();

scoringRouter.use(authenticateAdmin);
scoringRouter.use(requirePermissions(ADMIN_PERMISSIONS.SCORING_MANAGE));

/**
 * @openapi
 * /api/v1/scoring/questions:
 *   get:
 *     summary: List standard questions with weights and scoring rules (SCORING_ADMIN / SUPER_ADMIN)
 *     tags:
 *       - Scoring
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Standard question scoring rules
 */
scoringRouter.get('/questions', asyncHandler(listStandardScoring));

/**
 * @openapi
 * /api/v1/scoring/questions/{questionId}:
 *   put:
 *     summary: Update standard question importance weight, individual, and compatibility rules
 *     tags:
 *       - Scoring
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Scoring configuration updated and audited
 */
scoringRouter.put('/questions/:questionId', asyncHandler(updateStandardScoring));
