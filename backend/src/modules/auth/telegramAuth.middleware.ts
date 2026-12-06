import { AccountStatus } from '@prisma/client';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { asyncHandler } from '../../utils/asyncHandler';
import { verifyTelegramParticipantToken } from './telegramAuth.token';

function extractBearerToken(authorizationHeader?: string): string {
  if (!authorizationHeader) {
    throw new AppError('Authentication token is missing', 401);
  }

  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
    throw new AppError('Invalid authorization header format', 401);
  }

  return parts[1];
}

/**
 * Verifies a signed Telegram participant access token and attaches `req.participantUser`.
 * Never accepts Supabase administrator tokens or client-supplied Telegram IDs.
 */
export const authenticateTelegramParticipant: RequestHandler = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.headers.authorization);
    const claims = verifyTelegramParticipantToken(token);

    const user = await prisma.user.findUnique({
      where: { id: claims.userId },
      select: {
        id: true,
        telegramId: true,
        displayName: true,
        preferredLanguage: true,
        accountStatus: true,
      },
    });

    if (!user) {
      throw new AppError('Participant account not found', 401);
    }

    if (user.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('Participant account is not active', 403);
    }

    if (user.telegramId !== claims.telegramId) {
      throw new AppError('Participant Telegram identity mismatch', 401);
    }

    req.participantUser = {
      id: user.id,
      telegramId: user.telegramId,
      displayName: user.displayName,
      preferredLanguage: user.preferredLanguage,
      accountStatus: user.accountStatus,
    };

    next();
  },
);

const rateLimitStore = new Map<string, number[]>();

export function resetAuthExchangeRateLimiterForTesting(): void {
  rateLimitStore.clear();
}

export function createRateLimiterMiddleware(options: {
  windowMs: number;
  maxRequests: number;
}): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = req.ip || 'unknown';
    const windowStart = now - options.windowMs;
    const timestamps = (rateLimitStore.get(key) ?? []).filter(
      (ts) => ts > windowStart,
    );

    if (timestamps.length >= options.maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldest + options.windowMs - now) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      next(
        new AppError(
          'Too many authentication attempts. Please try again later.',
          429,
        ),
      );
      return;
    }

    timestamps.push(now);
    rateLimitStore.set(key, timestamps);
    next();
  };
}

export const telegramAuthExchangeRateLimiter = createRateLimiterMiddleware({
  windowMs: 60_000,
  maxRequests: 10,
});
