import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { aiService } from './ai.service';
import {
  aiQuestionIdParamSchema,
  approveAiGeneratedQuestionSchema,
  editAiGeneratedQuestionSchema,
  generateAiBatchSchema,
  listAiQuestionsQuerySchema,
  personalizedQuestionIdParamSchema,
  promotePersonalizedQuestionSchema,
  rejectAiGeneratedQuestionSchema,
  testAiModelSchema,
  updateAiConfigSchema,
} from './ai.validation';

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

export async function getAiConfig(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const config = await aiService.getPublicConfig(actor);
  res.status(200).json({ status: 'ok', data: { config } });
}

export async function updateAiConfig(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = updateAiConfigSchema.parse(req.body);
  const config = await aiService.updateConfig(actor, input, req.ip);
  res.status(200).json({ status: 'ok', data: { config } });
}

export async function getAiModelsOverview(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const overview = await aiService.getModelsOverview(actor);
  res.status(200).json({ status: 'ok', data: overview });
}

export async function refreshAiModels(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const result = await aiService.refreshModelCatalogue(actor, req.ip);
  res.status(200).json({ status: 'ok', data: result });
}

export async function testAiModel(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { model } = testAiModelSchema.parse(req.body);
  const result = await aiService.testModel(actor, model);
  res.status(200).json({ status: 'ok', data: { result } });
}

export async function generateAiBatch(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = generateAiBatchSchema.parse(req.body);
  const batch = await aiService.generateQuestionBatch(actor, input, req.ip);
  res.status(201).json({ status: 'ok', data: { batch } });
}

export async function listAiQuestions(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const filters = listAiQuestionsQuerySchema.parse(req.query);
  const questions = await aiService.listAiQuestions(actor, filters);
  res.status(200).json({ status: 'ok', data: { questions } });
}

export async function editAiQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = aiQuestionIdParamSchema.parse(req.params);
  const input = editAiGeneratedQuestionSchema.parse(req.body);
  const question = await aiService.editGeneratedQuestion(
    actor,
    id,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function approveAiQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = aiQuestionIdParamSchema.parse(req.params);
  const input = approveAiGeneratedQuestionSchema.parse(req.body ?? {});
  const result = await aiService.approveGeneratedQuestion(
    actor,
    id,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: result });
}

export async function rejectAiQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = aiQuestionIdParamSchema.parse(req.params);
  const input = rejectAiGeneratedQuestionSchema.parse(req.body);
  const question = await aiService.rejectGeneratedQuestion(
    actor,
    id,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function listPersonalizedQuestionsAdmin(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const questions = await aiService.listPersonalizedQuestionsAdmin(actor);
  res.status(200).json({ status: 'ok', data: { questions } });
}

export async function promotePersonalizedQuestion(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = personalizedQuestionIdParamSchema.parse(req.params);
  const input = promotePersonalizedQuestionSchema.parse(req.body);
  const result = await aiService.promotePersonalizedQuestion(
    actor,
    id,
    input,
    req.ip,
  );
  res.status(201).json({ status: 'ok', data: result });
}
