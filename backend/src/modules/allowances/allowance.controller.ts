import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError';
import { allowanceService } from './allowance.service';
import {
  adjustAllowanceBodySchema,
  renewMonthlyBodySchema,
  updateAllowanceConfigSchema,
} from './allowance.validation';

const userIdParamSchema = z.object({
  userId: z.string().uuid('Invalid userId'),
});

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

function requireParticipantActor(req: Request) {
  if (!req.participantUser) {
    throw new AppError('Participant authentication required', 401);
  }
  return req.participantUser;
}

export async function getAllowanceConfig(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const data = await allowanceService.getAllowanceConfig();
  res.status(200).json({ status: 'ok', data });
}

export async function updateAllowanceConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const parsed = updateAllowanceConfigSchema.parse(req.body);
  const data = await allowanceService.updateAllowanceConfig(
    actor,
    {
      welcomeAllowanceCount: parsed.welcomeAllowanceCount,
      monthlyFreeAllowanceCount: parsed.monthlyFreeAllowanceCount,
      lowBalanceThreshold: parsed.lowBalanceThreshold ?? 1,
    },
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function getMyAllowanceBalances(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireParticipantActor(req);
  const data = await allowanceService.getUserBalanceSummary(actor.id);
  res.status(200).json({ status: 'ok', data });
}

export async function getMyHistory(req: Request, res: Response): Promise<void> {
  const actor = requireParticipantActor(req);
  const data = await allowanceService.getUserHistory(actor.id);
  res.status(200).json({ status: 'ok', data });
}

export async function getAdminUserAllowanceHistory(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const { userId } = userIdParamSchema.parse(req.params);
  const data = await allowanceService.getUserHistory(userId);
  res.status(200).json({ status: 'ok', data });
}

export async function adjustUserAllowance(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const body = adjustAllowanceBodySchema.parse(req.body);
  const data = await allowanceService.adjustUserAllowance(actor, body, req.ip);
  res.status(200).json({ status: 'ok', data });
}

export async function renewMonthlyAllowances(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const body = renewMonthlyBodySchema.parse(req.body ?? {});
  const data = await allowanceService.renewDueMonthlyAllowances(
    actor,
    body.userId,
  );
  res.status(200).json({ status: 'ok', data });
}
