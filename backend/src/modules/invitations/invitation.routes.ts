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
  createInvitation,
  expireOverdueInvitations,
  getAverageAnsweringTimeConfig,
  getInvitationExpiryConfig,
  getMaxMessageLengthConfig,
  listPendingInvitations,
  previewInvitation,
  revokeInvitation,
  updateAverageAnsweringTimeConfig,
  updateInvitationExpiryConfig,
  updateMaxMessageLengthConfig,
} from './invitation.controller';

export const invitationRouter = Router();

invitationRouter.use(authenticateAdmin);

/**
 * @openapi
 * /api/v1/invitations/config/expiry:
 *   get:
 *     summary: Get administrator-configured invitation expiry hours
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Configured invitation expiry hours
 *       503:
 *         description: Setting not configured
 */
invitationRouter.get(
  '/config/expiry',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(getInvitationExpiryConfig),
);

/**
 * @openapi
 * /api/v1/invitations/config/expiry:
 *   put:
 *     summary: Configure invitation expiry hours (SUPER_ADMIN / SETTINGS_MANAGE)
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Invitation expiry updated
 */
invitationRouter.put(
  '/config/expiry',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(updateInvitationExpiryConfig),
);

/**
 * @openapi
 * /api/v1/invitations/config/average-answering-time:
 *   get:
 *     summary: Get configured average answering seconds per question
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Configured seconds per question
 */
invitationRouter.get(
  '/config/average-answering-time',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(getAverageAnsweringTimeConfig),
);

/**
 * @openapi
 * /api/v1/invitations/config/average-answering-time:
 *   put:
 *     summary: Configure average answering seconds per question (SUPER_ADMIN / SETTINGS_MANAGE)
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Average answering time updated
 */
invitationRouter.put(
  '/config/average-answering-time',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(updateAverageAnsweringTimeConfig),
);

/**
 * @openapi
 * /api/v1/invitations/config/max-message-length:
 *   get:
 *     summary: Get configured maximum invitation personal message length
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Configured maximum message length
 */
invitationRouter.get(
  '/config/max-message-length',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(getMaxMessageLengthConfig),
);

/**
 * @openapi
 * /api/v1/invitations/config/max-message-length:
 *   put:
 *     summary: Configure maximum invitation personal message length (SUPER_ADMIN / SETTINGS_MANAGE)
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Maximum message length updated
 */
invitationRouter.put(
  '/config/max-message-length',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(updateMaxMessageLengthConfig),
);

/**
 * @openapi
 * /api/v1/invitations/expire-overdue:
 *   post:
 *     summary: Process and expire overdue pending invitations
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Count of expired invitations processed
 */
invitationRouter.post(
  '/expire-overdue',
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(expireOverdueInvitations),
);

/**
 * @openapi
 * /api/v1/invitations/preview:
 *   get:
 *     summary: Preview an invitation for a verified recipient (privacy-safe)
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Sanitized invitation preview
 */
invitationRouter.get(
  '/preview',
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(previewInvitation),
);

/**
 * @openapi
 * /api/v1/invitations:
 *   get:
 *     summary: List pending invitations for a creator
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Pending invitations list
 */
invitationRouter.get(
  '/',
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(listPendingInvitations),
);

/**
 * @openapi
 * /api/v1/invitations:
 *   post:
 *     summary: Create an invitation for a DRAFT assessment
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Invitation created with secure token
 */
invitationRouter.post(
  '/',
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(createInvitation),
);

/**
 * @openapi
 * /api/v1/invitations/{id}/revoke:
 *   post:
 *     summary: Revoke a pending invitation and cancel its DRAFT assessment
 *     tags:
 *       - Invitations
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Invitation revoked and assessment cancelled
 */
invitationRouter.post(
  '/:id/revoke',
  requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR),
  asyncHandler(revokeInvitation),
);
