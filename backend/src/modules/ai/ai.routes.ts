import { AdminRoleCode } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  authenticateAdmin,
  requirePermissions,
  requireRoles,
} from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import {
  approveAiQuestion,
  editAiQuestion,
  generateAiBatch,
  getAiConfig,
  getAiModelsOverview,
  listAiQuestions,
  listPersonalizedQuestionsAdmin,
  promotePersonalizedQuestion,
  refreshAiModels,
  rejectAiQuestion,
  testAiModel,
  updateAiConfig,
} from './ai.controller';

export const aiRouter = Router();

aiRouter.use(authenticateAdmin);

aiRouter.get(
  '/config',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(getAiConfig),
);

aiRouter.put(
  '/config',
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(updateAiConfig),
);

aiRouter.get(
  '/models',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(getAiModelsOverview),
);

aiRouter.post(
  '/models/refresh',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(refreshAiModels),
);

aiRouter.post(
  '/models/test',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(testAiModel),
);

aiRouter.post(
  '/generate',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(generateAiBatch),
);

aiRouter.get(
  '/questions',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(listAiQuestions),
);

aiRouter.patch(
  '/questions/:id',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(editAiQuestion),
);

aiRouter.post(
  '/questions/:id/approve',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(approveAiQuestion),
);

aiRouter.post(
  '/questions/:id/reject',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(rejectAiQuestion),
);

aiRouter.get(
  '/personalized-questions',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(listPersonalizedQuestionsAdmin),
);

aiRouter.post(
  '/personalized-questions/:id/promote',
  requirePermissions(ADMIN_PERMISSIONS.QUESTIONS_MANAGE),
  asyncHandler(promotePersonalizedQuestion),
);
