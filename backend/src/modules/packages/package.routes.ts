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
  createPackage,
  getMyPackages,
  listActivePackages,
  listAdminPackagePurchases,
  listAllPackagesAdmin,
  manuallyAssignPackage,
  updatePackage,
  updatePackageStatus,
} from './package.controller';

export const packageRouter = Router();

/**
 * @openapi
 * /api/v1/packages:
 *   get:
 *     summary: List active ETB assessment packages (Telegram participant)
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Active ETB packages
 */
packageRouter.get(
  '/',
  authenticateTelegramParticipant,
  asyncHandler(listActivePackages),
);

/**
 * @openapi
 * /api/v1/packages/me:
 *   get:
 *     summary: List authenticated participant's active paid packages and expiry dates
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Participant paid packages
 */
packageRouter.get(
  '/me',
  authenticateTelegramParticipant,
  asyncHandler(getMyPackages),
);

/**
 * @openapi
 * /api/v1/packages/admin:
 *   get:
 *     summary: List all packages including inactive ones (Admin)
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Package catalog
 */
packageRouter.get(
  '/admin',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.ADMIN_READ),
  asyncHandler(listAllPackagesAdmin),
);

/**
 * @openapi
 * /api/v1/packages/admin/purchases:
 *   get:
 *     summary: View user package grants and purchase records (Admin)
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User package purchase records
 */
packageRouter.get(
  '/admin/purchases',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.ADMIN_READ),
  asyncHandler(listAdminPackagePurchases),
);

/**
 * @openapi
 * /api/v1/packages/admin:
 *   post:
 *     summary: Create an ETB assessment package (SUPER_ADMIN only)
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Package created
 */
packageRouter.post(
  '/admin',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(createPackage),
);

/**
 * @openapi
 * /api/v1/packages/admin/assign:
 *   post:
 *     summary: Manually assign a package to a user with mandatory audit reason (SUPER_ADMIN only)
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       201:
 *         description: Package manually assigned and activated
 */
packageRouter.post(
  '/admin/assign',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(manuallyAssignPackage),
);

/**
 * @openapi
 * /api/v1/packages/admin/{packageId}:
 *   patch:
 *     summary: Update an ETB package without altering existing user balances (SUPER_ADMIN only)
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Package updated
 */
packageRouter.patch(
  '/admin/:packageId',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(updatePackage),
);

/**
 * @openapi
 * /api/v1/packages/admin/{packageId}/status:
 *   patch:
 *     summary: Activate or deactivate a package (SUPER_ADMIN only)
 *     tags:
 *       - Packages
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Package status updated
 */
packageRouter.patch(
  '/admin/:packageId/status',
  authenticateAdmin,
  requireRoles(AdminRoleCode.SUPER_ADMIN),
  asyncHandler(updatePackageStatus),
);
