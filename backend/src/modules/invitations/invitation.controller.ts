import type { Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { invitationService } from './invitation.service';
import { invitationSettingsService } from './invitation.settings.service';
import {
  createInvitationSchema,
  invitationIdParamSchema,
  listInvitationsQuerySchema,
  revokeInvitationBodySchema,
  tokenAndTelegramQuerySchema,
  updateAverageAnsweringTimeSchema,
  updateInvitationExpirySchema,
  updateMaxMessageLengthSchema,
} from './invitation.validation';

function requireAdminActor(req: Request) {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  return req.admin;
}

export async function getInvitationExpiryConfig(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const expiryMs = await invitationSettingsService.getInvitationExpiryMs();
  res.status(200).json({
    status: 'ok',
    data: { expiryHours: expiryMs / (60 * 60 * 1000) },
  });
}

export async function updateInvitationExpiryConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { expiryHours } = updateInvitationExpirySchema.parse(req.body);
  const data = await invitationSettingsService.updateInvitationExpiryHours(
    actor,
    expiryHours,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function getAverageAnsweringTimeConfig(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const secondsPerQuestion =
    await invitationSettingsService.getAverageAnsweringSecondsPerQuestion();
  res.status(200).json({ status: 'ok', data: { secondsPerQuestion } });
}

export async function updateAverageAnsweringTimeConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { secondsPerQuestion } = updateAverageAnsweringTimeSchema.parse(req.body);
  const data = await invitationSettingsService.updateAverageAnsweringTime(
    actor,
    secondsPerQuestion,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function getMaxMessageLengthConfig(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const maxLength =
    await invitationSettingsService.getMaxPersonalMessageLength();
  res.status(200).json({ status: 'ok', data: { maxLength } });
}

export async function updateMaxMessageLengthConfig(
  req: Request,
  res: Response,
): Promise<void> {
  const actor = requireAdminActor(req);
  const { maxLength } = updateMaxMessageLengthSchema.parse(req.body);
  const data = await invitationSettingsService.updateMaxPersonalMessageLength(
    actor,
    maxLength,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data });
}

export async function createInvitation(req: Request, res: Response): Promise<void> {
  requireAdminActor(req);
  const input = createInvitationSchema.parse(req.body);
  const result = await invitationService.createInvitation(input);
  res.status(201).json({ status: 'ok', data: result });
}

export async function listPendingInvitations(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const { creatorUserId } = listInvitationsQuerySchema.parse(req.query);
  const invitations =
    await invitationService.listCreatorPendingInvitations(creatorUserId);
  res.status(200).json({ status: 'ok', data: { invitations } });
}

export async function previewInvitation(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const { token, recipientTelegramId } = tokenAndTelegramQuerySchema.parse(
    req.query,
  );
  const preview = await invitationService.previewInvitationByToken(
    BigInt(recipientTelegramId),
    token,
  );
  res.status(200).json({ status: 'ok', data: { preview } });
}

export async function revokeInvitation(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const { id } = invitationIdParamSchema.parse(req.params);
  const { creatorTelegramId } = revokeInvitationBodySchema.parse(req.body);
  const result = await invitationService.revokeInvitation(
    BigInt(creatorTelegramId),
    id,
  );
  res.status(200).json({ status: 'ok', data: result });
}

export async function expireOverdueInvitations(
  req: Request,
  res: Response,
): Promise<void> {
  requireAdminActor(req);
  const expiredCount = await invitationService.expirePendingInvitations();
  res.status(200).json({ status: 'ok', data: { expiredCount } });
}
