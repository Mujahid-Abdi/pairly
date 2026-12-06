import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { authenticateAdmin, requirePermissions } from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { authenticateTelegramParticipant } from '../auth/telegramAuth.middleware';
import {
  blockUserParticipant,
  createParticipantReport,
  createProhibitedTerm,
  deleteProhibitedTerm,
  listBlockedUsersParticipant,
  listCustomQuestionsModerationAdmin,
  listProhibitedTerms,
  listReportsAdmin,
  moderateUserAccountAdmin,
  reviewCustomQuestionAdmin,
  unblockUserParticipant,
  updateProhibitedTerm,
  updateReportAdmin,
} from './moderation.controller';

export const moderationRouter = Router();

// ============================================================================
// PARTICIPANT SAFETY ROUTES (/api/v1/moderation/...)
// ============================================================================

/**
 * @openapi
 * /api/v1/moderation/reports:
 *   post:
 *     summary: Submit a safety, abuse, or custom-question report (Telegram participant)
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Report submitted
 */
moderationRouter.post(
  '/reports',
  authenticateTelegramParticipant,
  asyncHandler(createParticipantReport),
);

/**
 * @openapi
 * /api/v1/moderation/blocks:
 *   get:
 *     summary: List users blocked by the authenticated participant
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Active blocked user list
 */
moderationRouter.get(
  '/blocks',
  authenticateTelegramParticipant,
  asyncHandler(listBlockedUsersParticipant),
);

/**
 * @openapi
 * /api/v1/moderation/blocks:
 *   post:
 *     summary: Block another user and cancel any pending/active assessments with them
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User blocked
 */
moderationRouter.post(
  '/blocks',
  authenticateTelegramParticipant,
  asyncHandler(blockUserParticipant),
);

/**
 * @openapi
 * /api/v1/moderation/blocks/unblock:
 *   post:
 *     summary: Unblock a previously blocked user
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User unblocked
 */
moderationRouter.post(
  '/blocks/unblock',
  authenticateTelegramParticipant,
  asyncHandler(unblockUserParticipant),
);

// ============================================================================
// ADMIN MODERATION ROUTES (/api/v1/moderation/admin/...)
// ============================================================================

/**
 * @openapi
 * /api/v1/moderation/admin/prohibited-terms:
 *   get:
 *     summary: List prohibited words and phrases (SUPER_ADMIN / MODERATOR)
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Prohibited terms
 */
moderationRouter.get(
  '/admin/prohibited-terms',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(listProhibitedTerms),
);

/**
 * @openapi
 * /api/v1/moderation/admin/prohibited-terms:
 *   post:
 *     summary: Create a prohibited word or phrase rule (SUPER_ADMIN / MODERATOR)
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Prohibited term created
 */
moderationRouter.post(
  '/admin/prohibited-terms',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(createProhibitedTerm),
);

moderationRouter.patch(
  '/admin/prohibited-terms/:termId',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(updateProhibitedTerm),
);

moderationRouter.delete(
  '/admin/prohibited-terms/:termId',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(deleteProhibitedTerm),
);

/**
 * @openapi
 * /api/v1/moderation/admin/reports:
 *   get:
 *     summary: List user reports and moderation action history
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User reports
 */
moderationRouter.get(
  '/admin/reports',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(listReportsAdmin),
);

moderationRouter.patch(
  '/admin/reports/:reportId',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(updateReportAdmin),
);

/**
 * @openapi
 * /api/v1/moderation/admin/custom-questions:
 *   get:
 *     summary: List custom questions requiring or having moderation decisions
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Custom question moderation queue
 */
moderationRouter.get(
  '/admin/custom-questions',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(listCustomQuestionsModerationAdmin),
);

moderationRouter.post(
  '/admin/custom-questions/:customQuestionId/decision',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(reviewCustomQuestionAdmin),
);

/**
 * @openapi
 * /api/v1/moderation/admin/users/{userId}/status:
 *   post:
 *     summary: Suspend, ban, or restore a user account with mandatory reason and audit log
 *     tags:
 *       - Moderation
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User account status updated
 */
moderationRouter.post(
  '/admin/users/:userId/status',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.MODERATE_CONTENT),
  asyncHandler(moderateUserAccountAdmin),
);
