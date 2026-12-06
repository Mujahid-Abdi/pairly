import type { AccountStatus, ChangeRequestStatus } from '@prisma/client';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError';
import { userService } from './user.service';
import {
  changeRequestIdParamSchema,
  createProtectedChangeRequestSchema,
  reviewChangeRequestSchema,
  telegramIdParamSchema,
  updateUserProfileSchema,
  upsertSavedAiProfileSchema,
  userIdParamSchema,
} from './user.validation';

export async function searchUsers(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  const query = z
    .object({
      q: z.string().trim().max(100).optional(),
      status: z.string().trim().optional(),
    })
    .parse(req.query);

  const users = await userService.searchUsers({
    query: query.q,
    status: query.status as AccountStatus | undefined,
  });
  res.status(200).json({ status: 'ok', data: { users } });
}

export async function listAllChangeRequests(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }
  const query = z
    .object({
      status: z.string().trim().optional(),
    })
    .parse(req.query);

  const changeRequests = await userService.listAllChangeRequests(
    query.status as ChangeRequestStatus | undefined,
  );
  res.status(200).json({ status: 'ok', data: { changeRequests } });
}

export async function getUserProfileById(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { id } = userIdParamSchema.parse(req.params);
  const user = await userService.getUserProfileById(id);
  res.status(200).json({ status: 'ok', data: { user } });
}

export async function getUserProfileByTelegramId(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { telegramId } = telegramIdParamSchema.parse(req.params);
  const user = await userService.getUserProfileByTelegramId(telegramId);
  res.status(200).json({ status: 'ok', data: { user } });
}

export async function updateUserProfile(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { id } = userIdParamSchema.parse(req.params);
  const input = updateUserProfileSchema.parse(req.body);
  const user = await userService.updateUserProfile(id, input);
  res.status(200).json({ status: 'ok', data: { user } });
}

export async function createProtectedChangeRequest(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { id } = userIdParamSchema.parse(req.params);
  const input = createProtectedChangeRequestSchema.parse(req.body);
  const changeRequest = await userService.createProtectedChangeRequest(id, input);
  res.status(201).json({ status: 'ok', data: { changeRequest } });
}

export async function listUserChangeRequests(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { id } = userIdParamSchema.parse(req.params);
  const changeRequests = await userService.listUserChangeRequests(id);
  res.status(200).json({ status: 'ok', data: { changeRequests } });
}

export async function reviewProtectedChangeRequest(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  const { requestId } = changeRequestIdParamSchema.parse(req.params);
  const input = reviewChangeRequestSchema.parse(req.body);
  const changeRequest = await userService.reviewProtectedChangeRequest(
    req.admin,
    requestId,
    input,
    req.ip,
  );
  res.status(200).json({ status: 'ok', data: { changeRequest } });
}

export async function getMySavedAiProfile(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.participantUser) {
    throw new AppError('Telegram participant authentication required', 401);
  }
  const profile = await userService.getSavedAiProfile(req.participantUser.id);
  res.status(200).json({ status: 'ok', data: { profile } });
}

export async function upsertMySavedAiProfile(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.participantUser) {
    throw new AppError('Telegram participant authentication required', 401);
  }
  const input = upsertSavedAiProfileSchema.parse(req.body);
  const profile = await userService.upsertSavedAiProfile(
    req.participantUser.id,
    input,
  );
  res.status(200).json({ status: 'ok', data: { profile } });
}
