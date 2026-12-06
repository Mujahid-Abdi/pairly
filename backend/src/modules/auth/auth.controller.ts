import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../utils/AppError';
import { telegramAuthService } from './telegramAuth.service';

const exchangeCodeBodySchema = z
  .object({
    code: z.string().trim().min(16).max(256),
  })
  .strict();

/**
 * Returns the currently authenticated administrator profile without tokens or secrets.
 */
export async function getCurrentAdmin(req: Request, res: Response): Promise<void> {
  if (!req.admin) {
    throw new AppError('Authentication required', 401);
  }

  res.status(200).json({
    status: 'ok',
    data: {
      admin: {
        id: req.admin.id,
        supabaseAuthId: req.admin.supabaseAuthId,
        email: req.admin.email,
        displayName: req.admin.displayName,
        role: req.admin.role,
        permissions: req.admin.permissions,
        isActive: req.admin.isActive,
      },
    },
  });
}

/**
 * Atomically exchanges a bot-issued single-use Telegram authentication code for a signed token.
 */
export async function exchangeTelegramAuthCode(
  req: Request,
  res: Response,
): Promise<void> {
  const { code } = exchangeCodeBodySchema.parse(req.body);
  const result = await telegramAuthService.exchangeAuthCode(code);
  res.status(200).json({ status: 'ok', data: result });
}

/**
 * Returns the currently authenticated Telegram participant profile.
 */
export async function getCurrentTelegramParticipant(
  req: Request,
  res: Response,
): Promise<void> {
  if (!req.participantUser) {
    throw new AppError('Authentication required', 401);
  }

  res.status(200).json({
    status: 'ok',
    data: {
      participant: {
        id: req.participantUser.id,
        displayName: req.participantUser.displayName,
        preferredLanguage: req.participantUser.preferredLanguage,
        accountStatus: req.participantUser.accountStatus,
      },
    },
  });
}
