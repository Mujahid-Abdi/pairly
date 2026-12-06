import { AssessmentStatus } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError';
import { assessmentService } from './assessment.service';
import { assessmentSettingsService } from './assessment.settings.service';
import {
  assessmentIdParamSchema,
  configureCustomQuestionScoringSchema,
  createAssessmentSchema,
  createTemplateSchema,
  creatorIdQuerySchema,
  customQuestionIdParamSchema,
  ownerIdQuerySchema,
  templateIdParamSchema,
  updateCustomQuestionScoringConfigSchema,
  updateCustomQuestionWeightSchema,
  updateQuestionQuantitiesSchema,
  useTemplateSchema,
} from './assessment.validation';
import { customScoringService } from './customScoring.service';

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

export async function getQuestionQuantitiesConfig(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const config = await assessmentSettingsService.getQuestionQuantityConfig();
  res.status(200).json({ status: 'ok', data: config });
}

export async function updateQuestionQuantitiesConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { quantities } = updateQuestionQuantitiesSchema.parse(req.body);
  const config = await assessmentSettingsService.updateQuestionQuantities(
    actor,
    quantities,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: config });
}

export async function getCustomQuestionWeightConfig(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const defaultWeight =
    await assessmentSettingsService.getCustomQuestionDefaultWeight();
  res.status(200).json({ status: 'ok', data: { defaultWeight } });
}

export async function updateCustomQuestionWeightConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { defaultWeight } = updateCustomQuestionWeightSchema.parse(req.body);
  const config = await assessmentSettingsService.updateCustomQuestionDefaultWeight(
    actor,
    defaultWeight,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: config });
}

export async function getCustomQuestionScoringConfig(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const config = await customScoringService.getCustomQuestionScoringConfig();
  res.status(200).json({ status: 'ok', data: config });
}

export async function updateCustomQuestionScoringConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const input = updateCustomQuestionScoringConfigSchema.parse(req.body);
  const config = await customScoringService.updateCustomQuestionScoringConfig(
    actor,
    {
      individualPointsByOrder: input.individualPointsByOrder,
      exactMatchCompatibilityPoints: input.exactMatchCompatibilityPoints,
      partialCompatibilityPoints: input.partialCompatibilityPoints,
      ...(input.pairOverrides ? { pairOverrides: input.pairOverrides } : {}),
    },
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: config });
}

export async function getCustomQuestionScoring(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { customQuestionId } = customQuestionIdParamSchema.parse(req.params);
  const scoring = await customScoringService.getCustomQuestionScoring(
    actor,
    customQuestionId,
  );
  res.status(200).json({ status: 'ok', data: { scoring } });
}

export async function configureCustomQuestionScoring(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { customQuestionId } = customQuestionIdParamSchema.parse(req.params);
  const body = configureCustomQuestionScoringSchema.parse(req.body);
  const scoring = await customScoringService.configureCustomQuestionScoring(
    actor,
    customQuestionId,
    {
      individualRules: body.individualRules,
      compatibilityRules: body.compatibilityRules.map((c) => ({
        optionAId: c.optionAId,
        optionBId: c.optionBId,
        compatibilityPoints: c.compatibilityPoints,
        ...(c.isExactMatch !== undefined ? { isExactMatch: c.isExactMatch } : {}),
      })),
    },
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { scoring } });
}

export async function approveCustomQuestionScoring(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { customQuestionId } = customQuestionIdParamSchema.parse(req.params);
  const result = await customScoringService.approveCustomQuestionWithScoring(
    actor,
    customQuestionId,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: result });
}

export async function createAssessment(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const input = createAssessmentSchema.parse(req.body);
  const assessment = await assessmentService.createAssessment(input);
  res.status(201).json({ status: 'ok', data: { assessment } });
}

export async function listAssessments(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const { userId } = creatorIdQuerySchema.parse(req.query);
  const assessments = await assessmentService.listAssessmentsByCreator(userId);
  res.status(200).json({ status: 'ok', data: { assessments } });
}

export async function listAssessmentsAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const query = z
    .object({
      status: z.preprocess(
        (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
        z.nativeEnum(AssessmentStatus).optional(),
      ),
      search: z.string().trim().max(100).optional(),
    })
    .parse(req.query);

  const assessments = await assessmentService.listAssessmentsAdmin({
    status: query.status,
    search: query.search,
  });
  res.status(200).json({ status: 'ok', data: { assessments } });
}

export async function getAssessmentById(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const { id } = assessmentIdParamSchema.parse(req.params);
  const assessment = await assessmentService.getAssessmentById(id);
  res.status(200).json({ status: 'ok', data: { assessment } });
}

export async function createTemplate(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const input = createTemplateSchema.parse(req.body);
  const template = await assessmentService.createTemplate(input);
  res.status(201).json({ status: 'ok', data: { template } });
}

export async function listTemplates(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const { ownerUserId } = ownerIdQuerySchema.parse(req.query);
  const templates = await assessmentService.listTemplatesByOwner(ownerUserId);
  res.status(200).json({ status: 'ok', data: { templates } });
}

export async function getTemplateById(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const { templateId } = templateIdParamSchema.parse(req.params);
  const { ownerUserId } = ownerIdQuerySchema.parse(req.query);
  const template = await assessmentService.getTemplateById(ownerUserId, templateId);
  res.status(200).json({ status: 'ok', data: { template } });
}

export async function deleteTemplate(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const { templateId } = templateIdParamSchema.parse(req.params);
  const { ownerUserId } = ownerIdQuerySchema.parse(req.query);
  const result = await assessmentService.deleteTemplate(ownerUserId, templateId);
  res.status(200).json({ status: 'ok', data: result });
}

export async function useTemplate(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const { templateId } = templateIdParamSchema.parse(req.params);
  const input = useTemplateSchema.parse(req.body);
  const assessment = await assessmentService.createAssessmentFromTemplate({
    templateId,
    ownerUserId: input.ownerUserId,
    partnerUserId: input.partnerUserId,
    assessmentType: input.assessmentType,
    generationMode: input.generationMode,
    categoryIds: input.categoryIds,
    questionCount: input.questionCount,
    customInstructions: input.customInstructions,
  });
  res.status(201).json({ status: 'ok', data: { assessment } });
}

export async function regenerateAssessmentQuestions(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.participantUser) {
    throw new AppError('Telegram participant authentication required', 401);
  }
  const { id } = assessmentIdParamSchema.parse(req.params);
  const assessment = await assessmentService.regenerateAssessmentQuestions(
    id,
    req.participantUser.id,
  );
  res.status(200).json({ status: 'ok', data: { assessment } });
}
