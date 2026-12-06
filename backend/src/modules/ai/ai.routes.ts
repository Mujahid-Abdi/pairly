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
  listAiQuestions,
  listPersonalizedQuestionsAdmin,
  promotePersonalizedQuestion,
  rejectAiQuestion,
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
