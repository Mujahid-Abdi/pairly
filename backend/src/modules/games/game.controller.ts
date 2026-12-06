import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { dailyGameQuestionService } from './dailyGameQuestion.service';
import { gameService } from './game.service';
import {
  approveGameQuestionSchema,
  archiveGameQuestionSchema,
  bulkApproveGameQuestionsSchema,
  createDailyChallengeSchema,
  createGameCategorySchema,
  createGameQuestionSchema,
  dailyChallengeIdParamSchema,
  dailyGameQuestionQuerySchema,
  gameCategoryIdParamSchema,
  gameQuestionIdParamSchema,
  generateGameAiBatchSchema,
  listGameQuestionsQuerySchema,
  rejectGameQuestionSchema,
  setGameQuestionActiveSchema,
  updateDailyChallengeSchema,
  updateGameCategorySchema,
  updateGameQuestionSchema,
} from './game.validation';

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

export async function getGameOverview(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const overview = await gameService.getOverview(actor);
  res.status(200).json({ status: 'ok', data: { overview } });
}

export async function listGameCategories(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const categories = await gameService.listCategories(actor);
  res.status(200).json({ status: 'ok', data: { categories } });
}

export async function createGameCategory(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = createGameCategorySchema.parse(req.body);
  const category = await gameService.createCategory(actor, input, req.ip);
  res.status(201).json({ status: 'ok', data: { category } });
}

export async function updateGameCategory(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameCategoryIdParamSchema.parse(req.params);
  const input = updateGameCategorySchema.parse(req.body);
  const category = await gameService.updateCategory(actor, id, input, req.ip);
  res.status(200).json({ status: 'ok', data: { category } });
}

export async function listGameQuestions(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const filters = listGameQuestionsQuerySchema.parse(req.query);
  const questions = await gameService.listQuestions(actor, filters);
  res.status(200).json({ status: 'ok', data: { questions } });
}

export async function getGameQuestionById(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameQuestionIdParamSchema.parse(req.params);
  const question = await gameService.getQuestionById(actor, id);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function createGameQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = createGameQuestionSchema.parse(req.body);
  const question = await gameService.createQuestion(actor, input, req.ip);
  res.status(201).json({ status: 'ok', data: { question } });
}

export async function updateGameQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameQuestionIdParamSchema.parse(req.params);
  const input = updateGameQuestionSchema.parse(req.body);
  const question = await gameService.updateQuestion(actor, id, input, req.ip);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function setGameQuestionActive(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameQuestionIdParamSchema.parse(req.params);
  const { isActive } = setGameQuestionActiveSchema.parse(req.body);
  const question = await gameService.setQuestionActiveStatus(
    actor,
    id,
    isActive,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function submitGameQuestionForReview(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameQuestionIdParamSchema.parse(req.params);
  const question = await gameService.submitForReview(actor, id, req.ip);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function approveGameQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameQuestionIdParamSchema.parse(req.params);
  const input = approveGameQuestionSchema.parse(req.body ?? {});
  const question = await gameService.approveQuestion(actor, id, input, req.ip);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function rejectGameQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameQuestionIdParamSchema.parse(req.params);
  const { reason } = rejectGameQuestionSchema.parse(req.body);
  const question = await gameService.rejectQuestion(actor, id, reason, req.ip);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function archiveGameQuestion(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = gameQuestionIdParamSchema.parse(req.params);
  const { reason } = archiveGameQuestionSchema.parse(req.body ?? {});
  const question = await gameService.archiveQuestion(actor, id, reason, req.ip);
  res.status(200).json({ status: 'ok', data: { question } });
}

export async function bulkApproveGameQuestions(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const input = bulkApproveGameQuestionsSchema.parse(req.body);
  const result = await gameService.bulkApproveQuestions(
    actor,
    input.questionIds,
    input.reviewNotes,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: result });
}

export async function generateGameAiBatch(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = generateGameAiBatchSchema.parse(req.body);
  const result = await gameService.generateGameQuestionBatch(
    actor,
    input,
    req.ip,
  );
  res.status(201).json({ status: 'ok', data: result });
}

export async function getDailyGameQuestion(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const query = dailyGameQuestionQuerySchema.parse(req.query);
  const daily = await dailyGameQuestionService.getOrSelectDailyQuestion({
    language: query.language,
    dateKey: query.dateKey,
  });
  res.status(200).json({ status: 'ok', data: { daily } });
}

export async function listDailyChallenges(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const challenges = await gameService.listChallenges(actor);
  res.status(200).json({ status: 'ok', data: { challenges } });
}

export async function createDailyChallenge(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const input = createDailyChallengeSchema.parse(req.body);
  const challenge = await gameService.createChallenge(actor, input, req.ip);
  res.status(201).json({ status: 'ok', data: { challenge } });
}

export async function updateDailyChallenge(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { id } = dailyChallengeIdParamSchema.parse(req.params);
  const input = updateDailyChallengeSchema.parse(req.body);
  const challenge = await gameService.updateChallenge(actor, id, input, req.ip);
  res.status(200).json({ status: 'ok', data: { challenge } });
}
