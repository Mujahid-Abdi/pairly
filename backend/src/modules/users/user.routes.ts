import { AdminRoleCode } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  authenticateAdmin,
  requirePermissions,
  requireRoles,
} from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { authenticateTelegramParticipant } from '../auth/telegramAuth.middleware';
import {
  createProtectedChangeRequest,
  getMySavedAiProfile,
  getUserProfileById,
  getUserProfileByTelegramId,
  listAllChangeRequests,
  listUserChangeRequests,
  reviewProtectedChangeRequest,
  searchUsers,
  updateUserProfile,
  upsertMySavedAiProfile,
} from './user.controller';

export const userRouter = Router();

// Participant self-service saved AI profile endpoints (Telegram JWT auth).
userRouter.get(
  '/me/profile',
  authenticateTelegramParticipant,
  asyncHandler(getMySavedAiProfile),
);

userRouter.put(
  '/me/profile',
  authenticateTelegramParticipant,
  asyncHandler(upsertMySavedAiProfile),
);

// Restrict remaining HTTP user endpoints to authenticated & authorized admins.
userRouter.use(authenticateAdmin);
userRouter.use(requireRoles(AdminRoleCode.SUPER_ADMIN, AdminRoleCode.MODERATOR));

userRouter.get(
  '/',
  requirePermissions(ADMIN_PERMISSIONS.USERS_READ),
  asyncHandler(searchUsers),
);

userRouter.get(
  '/change-requests',
  requirePermissions(ADMIN_PERMISSIONS.USERS_READ),
  asyncHandler(listAllChangeRequests),
);

/**
 * @openapi
 * /api/v1/users/telegram/{telegramId}:
 *   get:
 *     summary: Retrieve a user's public profile by Telegram ID (SUPER_ADMIN or MODERATOR)
 *     tags:
 *       - Users
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: telegramId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Public user profile (dateOfBirth excluded)
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Insufficient role permissions
 *       404:
 *         description: User not found
 */
userRouter.get(
  '/telegram/:telegramId',
  requirePermissions(ADMIN_PERMISSIONS.USERS_READ),
  asyncHandler(getUserProfileByTelegramId),
);

/**
 * @openapi
 * /api/v1/users/change-requests/{requestId}/review:
 *   patch:
 *     summary: Approve or reject a protected profile change request (SUPER_ADMIN or MODERATOR)
 *     tags:
 *       - Users
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: requestId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [decision]
 *             properties:
 *               decision:
 *                 type: string
 *                 enum: [APPROVED, REJECTED]
 *               reviewNote:
 *                 type: string
 *     responses:
 *       200:
 *         description: Change request reviewed and audited
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Insufficient role permissions
 */
userRouter.patch(
  '/change-requests/:requestId/review',
  requirePermissions(ADMIN_PERMISSIONS.USERS_VERIFY_CHANGES),
  asyncHandler(reviewProtectedChangeRequest),
);

/**
 * @openapi
 * /api/v1/users/{id}:
 *   get:
 *     summary: Retrieve a user's public profile by database ID (SUPER_ADMIN or MODERATOR)
 *     tags:
 *       - Users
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
 *         description: Public user profile (dateOfBirth excluded)
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Insufficient role permissions
 *       404:
 *         description: User not found
 */
userRouter.get(
  '/:id',
  requirePermissions(ADMIN_PERMISSIONS.USERS_READ),
  asyncHandler(getUserProfileById),
);

/**
 * @openapi
 * /api/v1/users/{id}:
 *   patch:
 *     summary: Update allowed user profile fields (displayName and preferredLanguage only; SUPER_ADMIN or MODERATOR)
 *     tags:
 *       - Users
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               displayName:
 *                 type: string
 *               preferredLanguage:
 *                 type: string
 *                 enum: [ENGLISH, AFAN_OROMO, AMHARIC]
 *     responses:
 *       200:
 *         description: Updated public user profile
 *       400:
 *         description: Validation error or attempt to update protected fields directly
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Insufficient role permissions
 */
userRouter.patch(
  '/:id',
  requirePermissions(ADMIN_PERMISSIONS.USERS_VERIFY_CHANGES),
  asyncHandler(updateUserProfile),
);

/**
 * @openapi
 * /api/v1/users/{id}/change-requests:
 *   get:
 *     summary: List protected profile change requests for a user (SUPER_ADMIN or MODERATOR)
 *     tags:
 *       - Users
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
 *         description: List of change requests
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Insufficient role permissions
 */
userRouter.get(
  '/:id/change-requests',
  requirePermissions(ADMIN_PERMISSIONS.USERS_READ),
  asyncHandler(listUserChangeRequests),
);

/**
 * @openapi
 * /api/v1/users/{id}/change-requests:
 *   post:
 *     summary: Submit an admin-verification request for religion, gender, or date of birth (SUPER_ADMIN or MODERATOR)
 *     tags:
 *       - Users
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [requestType]
 *             properties:
 *               requestType:
 *                 type: string
 *                 enum: [RELIGION, GENDER, DATE_OF_BIRTH]
 *               requestedReligion:
 *                 type: string
 *                 enum: [MUSLIM, CHRISTIAN]
 *               requestedGender:
 *                 type: string
 *                 enum: [MALE, FEMALE]
 *               requestedDateOfBirth:
 *                 type: string
 *                 format: date
 *               reason:
 *                 type: string
 *     responses:
 *       201:
 *         description: Change request created
 *       400:
 *         description: Validation error (e.g. under age 18)
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Insufficient role permissions
 */
userRouter.post(
  '/:id/change-requests',
  requirePermissions(ADMIN_PERMISSIONS.USERS_VERIFY_CHANGES),
  asyncHandler(createProtectedChangeRequest),
);
