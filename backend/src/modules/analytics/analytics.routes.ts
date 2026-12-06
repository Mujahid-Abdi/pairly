import type { Request, Response } from 'express';
import { Router } from 'express';
import { AppError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import { authenticateAdmin, requirePermissions } from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { analyticsService } from './analytics.service';

export async function getOverviewAnalytics(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  const data = await analyticsService.getOverview();
  res.status(200).json({ status: 'ok', data });
}

export const analyticsRouter = Router();

/**
 * @openapi
 * /api/v1/analytics/overview:
 *   get:
 *     summary: Retrieve aggregated privacy-safe dashboard KPIs and analytics
 *     tags:
 *       - Analytics
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Platform overview statistics (zero PII or private answers)
 */
analyticsRouter.get(
  '/overview',
  authenticateAdmin,
  requirePermissions(ADMIN_PERMISSIONS.ADMIN_READ),
  asyncHandler(getOverviewAnalytics),
);
