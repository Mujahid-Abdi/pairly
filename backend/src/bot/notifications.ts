import type { Telegraf } from 'telegraf';
import { logger } from '../config/logger';

export type NotificationSender = (
  telegramId: bigint,
  text: string,
  extra?: Record<string, unknown>,
) => Promise<void | boolean>;

let activeBotRef: Telegraf | null = null;
let customSender: NotificationSender | null = null;

export function registerNotificationBot(bot: Telegraf | null): void {
  activeBotRef = bot;
}

export function setNotificationSenderForTesting(
  sender: NotificationSender | null,
): void {
  customSender = sender;
}

export function getActiveBotUsername(): string | undefined {
  return activeBotRef?.botInfo?.username;
}

/**
 * Safely sends a Telegram notification without crashing backend workflows on API failure.
 * Returns `true` when delivered, `false` if unavailable or failed.
 */
export async function sendTelegramNotification(
  telegramId: bigint,
  text: string,
  extra?: Record<string, unknown>,
): Promise<boolean> {
  try {
    if (customSender) {
      const result = await customSender(telegramId, text, extra);
      return result !== false;
    }

    if (!activeBotRef) {
      return false;
    }

    await activeBotRef.telegram.sendMessage(
      telegramId.toString(),
      text,
      extra as Parameters<Telegraf['telegram']['sendMessage']>[2],
    );
    return true;
  } catch (err) {
    logger.warn(
      { errorMessage: err instanceof Error ? err.message : 'Notification failed' },
      'Failed to send Telegram notification',
    );
    return false;
  }
}
