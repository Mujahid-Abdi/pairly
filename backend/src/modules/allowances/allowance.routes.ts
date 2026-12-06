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
  adjustUserAllowance,
  getAdminUserAllowanceHistory,
  getAllowanceConfig,
  getMyAllowanceBalances,
  getMyHistory,
  renewMonthlyAllowances,
  updateAllowanceConfig,
} from './allowance.controller';

export const allowanceRouter = Router();

/**
 * @openapi
 * /api/v1/allowances/config:
 *   get:
 *     summary: Get welcome and monthly free allowance configuration
 *     tags:
 *       - Allowances
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Allowance configuration
 */
allowanceRouter.get(
  '/config',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.ADMIN_READ),
  asyncHandler(getAllowanceConfig),
);

/**
 * @openapi
 * /api/v1/allowances/config:
 *   put:
 *     summary: Update welcome and monthly free allowance counts (SUPER_ADMIN only)
 *     tags:
 *       - Allowances
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Updated allowance configuration
 */
allowanceRouter.put(
  '/config',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(updateAllowanceConfig),
);

/**
 * @openapi
 * /api/v1/allowances/me:
 *   get:
 *     summary: Get authenticated Telegram participant's separate allowance balances
 *     tags:
 *       - Allowances
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Separate welcome, monthly, paid package, and total allowance balances
 */
allowanceRouter.get(
  '/me',
  authenticateTelegramParticipant,
  asyncHandler(getMyAllowanceBalances),
);

/**
 * @openapi
 * /api/v1/allowances/me/history:
 *   get:
 *     summary: Get authenticated Telegram participant's allowance, package, purchase, and notification history
 *     tags:
 *       - Allowances
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Participant allowance and purchase history
 */
allowanceRouter.get(
  '/me/history',
  authenticateTelegramParticipant,
  asyncHandler(getMyHistory),
);

/**
 * @openapi
 * /api/v1/allowances/admin/users/{userId}:
 *   get:
 *     summary: View a user's allowance balances and transaction ledger (Admin)
 *     tags:
 *       - Allowances
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User allowance summary and history
 */
allowanceRouter.get(
  '/admin/users/:userId',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.ADMIN_READ),
  asyncHandler(getAdminUserAllowanceHistory),
);

/**
 * @openapi
 * /api/v1/allowances/admin/adjust:
 *   post:
 *     summary: Manually adjust a user's allowance balance with mandatory audit reason (SUPER_ADMIN only)
 *     tags:
 *       - Allowances
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Allowance adjusted
 */
allowanceRouter.post(
  '/admin/adjust',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(adjustUserAllowance),
);

/**
 * @openapi
 * /api/v1/allowances/admin/renew-monthly:
 *   post:
 *     summary: Run idempotent monthly free allowance renewal and package expiration sweep (SUPER_ADMIN only)
 *     tags:
 *       - Allowances
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Renewal sweep results
 */
allowanceRouter.post(
  '/admin/renew-monthly',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(renewMonthlyAllowances),
);
