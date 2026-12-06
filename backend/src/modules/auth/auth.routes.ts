import { Router } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import {
  exchangeTelegramAuthCode,
  getCurrentAdmin,
  getCurrentTelegramParticipant,
} from './auth.controller';
import { authenticateAdmin } from './auth.middleware';
import {
  authenticateTelegramParticipant,
  telegramAuthExchangeRateLimiter,
} from './telegramAuth.middleware';

export const authRouter = Router();

/**
 * @openapi
 * /api/v1/auth/me:
 *   get:
 *     summary: Verify admin token and return current administrator profile
 *     tags:
 *       - Auth
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authenticated administrator profile
 *       401:
 *         description: Missing, invalid, or expired access token
 *       403:
 *         description: Not an active administrator
 */
authRouter.get('/me', authenticateAdmin, asyncHandler(getCurrentAdmin));

/**
 * @openapi
 * /api/v1/auth/telegram/exchange:
 *   post:
 *     summary: Exchange a single-use bot-issued code for a short-lived Telegram participant access token
 *     tags:
 *       - Auth
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [code]
 *             properties:
 *               code:
 *                 type: string
 *     responses:
 *       200:
 *         description: Signed short-lived participant access token issued
 *       400:
 *         description: Validation error
 *       401:
 *         description: Invalid, expired, or already used authentication code
 *       429:
 *         description: Too many authentication attempts
 */
authRouter.post(
  '/telegram/exchange',
  telegramAuthExchangeRateLimiter,
  asyncHandler(exchangeTelegramAuthCode),
);

/**
 * @openapi
 * /api/v1/auth/telegram/me:
 *   get:
 *     summary: Verify participant token and return current Telegram participant profile
 *     tags:
 *       - Auth
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Authenticated participant profile
 *       401:
 *         description: Missing, invalid, or expired access token
 *       403:
 *         description: Account inactive
 */
authRouter.get(
  '/telegram/me',
  authenticateTelegramParticipant,
  asyncHandler(getCurrentTelegramParticipant),
);
