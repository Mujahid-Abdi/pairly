import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { authenticateAdmin, requirePermissions } from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import {
  approveGameQuestion,
  archiveGameQuestion,
  bulkApproveGameQuestions,
  createDailyChallenge,
  createGameCategory,
  createGameQuestion,
  generateGameAiBatch,
  getDailyGameQuestion,
  getGameOverview,
  getGameQuestionById,
  listDailyChallenges,
  listGameCategories,
  listGameQuestions,
  rejectGameQuestion,
  setGameQuestionActive,
  submitGameQuestionForReview,
  updateDailyChallenge,
  updateGameCategory,
  updateGameQuestion,
} from './game.controller';

export const gameRouter = Router();

gameRouter.use(authenticateAdmin);
gameRouter.use(requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE));

gameRouter.get('/overview', asyncHandler(getGameOverview));

gameRouter.get('/categories', asyncHandler(listGameCategories));
gameRouter.post('/categories', asyncHandler(createGameCategory));
gameRouter.patch('/categories/:id', asyncHandler(updateGameCategory));

gameRouter.get('/questions', asyncHandler(listGameQuestions));
gameRouter.post('/questions', asyncHandler(createGameQuestion));
gameRouter.post('/questions/bulk-approve', asyncHandler(bulkApproveGameQuestions));
gameRouter.get('/questions/:id', asyncHandler(getGameQuestionById));
gameRouter.patch('/questions/:id', asyncHandler(updateGameQuestion));
gameRouter.patch('/questions/:id/active', asyncHandler(setGameQuestionActive));
gameRouter.post('/questions/:id/submit-review', asyncHandler(submitGameQuestionForReview));
gameRouter.post('/questions/:id/approve', asyncHandler(approveGameQuestion));
gameRouter.post('/questions/:id/reject', asyncHandler(rejectGameQuestion));
gameRouter.post('/questions/:id/archive', asyncHandler(archiveGameQuestion));

gameRouter.post('/ai/generate', asyncHandler(generateGameAiBatch));
gameRouter.get('/daily-question', asyncHandler(getDailyGameQuestion));

gameRouter.get('/challenges', asyncHandler(listDailyChallenges));
gameRouter.post('/challenges', asyncHandler(createDailyChallenge));
gameRouter.patch('/challenges/:id', asyncHandler(updateDailyChallenge));
