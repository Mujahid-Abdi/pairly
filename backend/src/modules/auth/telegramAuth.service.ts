import { AccountStatus, Language } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import {
  generateOneTimeAuthCode,
  hashTelegramAuthCode,
  signTelegramParticipantToken,
} from './telegramAuth.token';

export interface IssuedAuthCodeResult {
  rawCode: string;
  expiresAt: Date;
  expiresInSeconds: number;
  preferredLanguage: Language;
}

export interface ExchangedTelegramTokenResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  expiresAt: Date;
  participant: {
    id: string;
    displayName: string;
    preferredLanguage: Language;
  };
}

export const telegramAuthService = {
  /**
   * Issues a short-lived, single-use, hashed authentication code strictly
   * for a registered and ACTIVE Telegram user.
   */
  async issueAuthCodeForTelegramUser(
    telegramId: bigint,
    now: Date = new Date(),
  ): Promise<IssuedAuthCodeResult> {
    const user = await prisma.user.findUnique({
      where: { telegramId },
      select: {
        id: true,
        telegramId: true,
        preferredLanguage: true,
        accountStatus: true,
      },
    });

    if (!user) {
      throw new AppError(
        'Please complete registration with /start before authenticating',
        403,
        { code: 'UNREGISTERED' },
      );
    }

    if (user.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('User account is not active', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const { rawCode, codeHash } = generateOneTimeAuthCode();
    const expiresInSeconds = env.TELEGRAM_AUTH_CODE_TTL_SECONDS;
    const expiresAt = new Date(now.getTime() + expiresInSeconds * 1000);

    await prisma.telegramAuthCode.create({
      data: {
        userId: user.id,
        telegramId: user.telegramId,
        codeHash,
        expiresAt,
      },
    });

    return {
      rawCode,
      expiresAt,
      expiresInSeconds,
      preferredLanguage: user.preferredLanguage,
    };
  },

  /**
   * Atomically consumes a single-use authentication code and returns a signed
   * short-lived participant access token without accepting client-supplied Telegram IDs.
   */
  async exchangeAuthCode(
    rawCode: string,
    now: Date = new Date(),
  ): Promise<ExchangedTelegramTokenResult> {
    const codeHash = hashTelegramAuthCode(rawCode.trim());

    const consumed = await prisma.$transaction(async (tx) => {
      const claim = await tx.telegramAuthCode.updateMany({
        where: {
          codeHash,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (claim.count !== 1) {
        const existing = await tx.telegramAuthCode.findUnique({
          where: { codeHash },
          select: { consumedAt: true, expiresAt: true },
        });
        if (existing?.consumedAt) {
          throw new AppError('Authentication code has already been used', 401);
        }
        if (existing && existing.expiresAt <= now) {
          throw new AppError('Authentication code has expired', 401);
        }
        throw new AppError('Invalid authentication code', 401);
      }

      const record = await tx.telegramAuthCode.findUnique({
        where: { codeHash },
        include: {
          user: {
            select: {
              id: true,
              telegramId: true,
              displayName: true,
              preferredLanguage: true,
              accountStatus: true,
            },
          },
        },
      });

      if (!record || !record.user) {
        throw new AppError('Invalid authentication code record', 401);
      }

      if (record.user.accountStatus !== AccountStatus.ACTIVE) {
        throw new AppError('Participant account is not active', 403);
      }

      if (record.user.telegramId !== record.telegramId) {
        throw new AppError(
          'Telegram account changed since code issuance; please request a new code via /auth',
          401,
        );
      }

      return record.user;
    });

    const nowSec = Math.floor(now.getTime() / 1000);
    const { accessToken, exp, expiresInSeconds } = signTelegramParticipantToken(
      {
        userId: consumed.id,
        telegramId: consumed.telegramId,
      },
      nowSec,
    );

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresInSeconds,
      expiresAt: new Date(exp * 1000),
      participant: {
        id: consumed.id,
        displayName: consumed.displayName,
        preferredLanguage: consumed.preferredLanguage,
      },
    };
  },
};
