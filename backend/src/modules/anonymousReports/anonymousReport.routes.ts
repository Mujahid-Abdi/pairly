import type { Request, Response } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import { authenticateAdmin, requirePermissions } from '../auth/auth.middleware';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import { anonymousReportService } from './anonymousReport.service';

const channelIdParamSchema = z.object({
  channelId: z.string().uuid('Invalid channelId'),
});

const requestIdParamSchema = z.object({
  requestId: z.string().uuid('Invalid requestId'),
});

const createChannelSchema = z
  .object({
    telegramChannelId: z.string().trim().min(3).max(32),
    channelUsername: z.string().trim().max(100).nullable().optional(),
    channelTitle: z.string().trim().min(2).max(150),
  })
  .strict();

const toggleChannelSchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

const updateConfigSchema = z
  .object({
    publishingEnabled: z.boolean(),
    allowedFormats: z
      .array(z.enum(['SUMMARY', 'PAIRWISE_ONLY']))
      .min(1),
    includePairwiseScore: z.boolean(),
    includeAverageScore: z.boolean(),
  })
  .strict();

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

export async function getAnonConfig(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const data = await anonymousReportService.getConfig();
  res.status(200).json({ status: 'ok', data });
}

export async function updateAnonConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const body = updateConfigSchema.parse(req.body);
  const data = await anonymousReportService.updateConfig(actor, body, req.ip);
  res.status(200).json({ status: 'ok', data });
}

export async function listChannels(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const channels = await anonymousReportService.listChannels(actor);
  res.status(200).json({ status: 'ok', data: { channels } });
}

export async function createChannel(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const body = createChannelSchema.parse(req.body);
  const data = await anonymousReportService.createChannel(actor, body, req.ip);
  res.status(201).json({ status: 'ok', data });
}

export async function toggleChannel(req: Request, res: Response): Promise<void> {
  const actor = requireAdminActor(req);
  const { channelId } = channelIdParamSchema.parse(req.params);
  const { isActive } = toggleChannelSchema.parse(req.body);
  const data = await anonymousReportService.updateChannelStatus(
    actor,
    channelId,
    isActive,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function listReportActivity(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const data = await anonymousReportService.listReportActivity(actor);
  res.status(200).json({ status: 'ok', data });
}

export async function publishReport(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { requestId } = requestIdParamSchema.parse(req.params);
  const data = await anonymousReportService.publishReportRequest(
    actor,
    requestId,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export const anonymousReportRouter = Router();

anonymousReportRouter.use(authenticateAdmin);
anonymousReportRouter.use(requirePermissions(ADMIN_PERMISSIONS.REPORTS_MANAGE));

anonymousReportRouter.get('/config', asyncHandler(getAnonConfig));
anonymousReportRouter.put('/config', asyncHandler(updateAnonConfig));
anonymousReportRouter.get('/channels', asyncHandler(listChannels));
anonymousReportRouter.post('/channels', asyncHandler(createChannel));
anonymousReportRouter.patch('/channels/:channelId', asyncHandler(toggleChannel));
anonymousReportRouter.get('/activity', asyncHandler(listReportActivity));
anonymousReportRouter.post(
  '/requests/:requestId/publish',
  asyncHandler(publishReport),
);
