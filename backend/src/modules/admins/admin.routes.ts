import { AdminRoleCode } from '@prisma/client';
import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { authenticateAdmin, requirePermissions, requireRoles } from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import {
  createAdmin,
  getAdminById,
  getScheduledJobsStatus,
  getScheduleSettings,
  listAdmins,
  listAuditLogs,
  removeAdmin,
  runScheduledJobNow,
  updateAdminRole,
  updateScheduleSettings,
} from './admin.controller';

export const adminRouter = Router();

adminRouter.use(authenticateAdmin);

adminRouter.get(
  '/audit-logs',
  requirePermissions(ADMIN_PERMISSIONS.AUDIT_READ),
  asyncHandler(listAuditLogs),
);

adminRouter.get(
  '/settings/schedules',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(getScheduleSettings),
);

adminRouter.put(
  '/settings/schedules',
  requirePermissions(ADMIN_PERMISSIONS.SETTINGS_MANAGE),
  asyncHandler(updateScheduleSettings),
);

adminRouter.get(
  '/jobs/status',
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(getScheduledJobsStatus),
);

adminRouter.post(
  '/jobs/:jobName/run',
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(runScheduledJobNow),
);

adminRouter.use(requireRoles(AdminRoleCode.SUPER_ADMIN));

/**
 * @openapi
 * /api/v1/admins:
 *   get:
 *     summary: List all administrator accounts (SUPER_ADMIN only)
 *     tags:
 *       - Admins
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of administrators
 *       401:
 *         description: Missing or invalid token
 *       403:
 *         description: Requires SUPER_ADMIN role
 */
adminRouter.get('/', asyncHandler(listAdmins));

/**
 * @openapi
 * /api/v1/admins/{id}:
 *   get:
 *     summary: Get administrator details by ID (SUPER_ADMIN only)
 *     tags:
 *       - Admins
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
 *         description: Administrator details
 *       404:
 *         description: Administrator not found
 */
adminRouter.get('/:id', asyncHandler(getAdminById));

/**
 * @openapi
 * /api/v1/admins:
 *   post:
 *     summary: Create a new administrator account (SUPER_ADMIN only)
 *     tags:
 *       - Admins
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [supabaseAuthId, displayName, roleCode]
 *             properties:
 *               supabaseAuthId:
 *                 type: string
 *                 format: uuid
 *               displayName:
 *                 type: string
 *               email:
 *                 type: string
 *                 format: email
 *               roleCode:
 *                 type: string
 *                 enum: [SUPER_ADMIN, QUESTION_ADMIN, SCORING_ADMIN, MODERATOR, PAYMENT_ADMIN]
 *     responses:
 *       201:
 *         description: Administrator created and audited
 *       403:
 *         description: Requires SUPER_ADMIN role
 */
adminRouter.post('/', asyncHandler(createAdmin));

/**
 * @openapi
 * /api/v1/admins/{id}/role:
 *   patch:
 *     summary: Update an administrator's role (SUPER_ADMIN only)
 *     tags:
 *       - Admins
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
 *             required: [roleCode]
 *             properties:
 *               roleCode:
 *                 type: string
 *                 enum: [SUPER_ADMIN, QUESTION_ADMIN, SCORING_ADMIN, MODERATOR, PAYMENT_ADMIN]
 *     responses:
 *       200:
 *         description: Administrator role updated and audited
 */
adminRouter.patch('/:id/role', asyncHandler(updateAdminRole));

/**
 * @openapi
 * /api/v1/admins/{id}:
 *   delete:
 *     summary: Remove (deactivate) an administrator account (SUPER_ADMIN only)
 *     tags:
 *       - Admins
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
 *         description: Administrator removed/deactivated and audited
 */
adminRouter.delete('/:id', asyncHandler(removeAdmin));
