import { Telegraf } from 'telegraf';
import { env } from '../config/env';
import { logger } from '../config/logger';

const PLACEHOLDER_TOKENS = new Set([
  'your-telegram-bot-token',
  'your_telegram_bot_token',
  'changeme',
]);

let botInstance: Telegraf | null = null;

/**
 * Returns true only when a non-placeholder Telegram bot token is provided.
 */
export function isTelegramTokenConfigured(token: string | undefined = env.TELEGRAM_BOT_TOKEN): token is string {
  if (!token) {
    return false;
  }

  const trimmed = token.trim();
  if (trimmed.length === 0) {
    return false;
  }

  if (PLACEHOLDER_TOKENS.has(trimmed.toLowerCase())) {
    return false;
  }

  if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    return false;
  }

  return true;
}

/**
 * Creates a Telegraf bot instance with centralized error logging.
 */
export function createBot(token: string): Telegraf {
  const bot = new Telegraf(token);

  bot.catch((err, ctx) => {
    logger.error(
      { err, updateType: ctx.updateType },
      'Unhandled error in Telegram bot update',
    );
  });

  return bot;
}

/**
 * Starts Telegram bot polling only when a valid token is configured.
 */
export function startBotPolling(token: string | undefined = env.TELEGRAM_BOT_TOKEN): Telegraf | null {
  if (!isTelegramTokenConfigured(token)) {
    logger.info('Telegram bot token not configured; skipping polling startup');
    return null;
  }

  const bot = createBot(token);
  botInstance = bot;

  bot.launch().catch((err: unknown) => {
    logger.error({ err }, 'Telegram bot polling failed');
  });

  logger.info('Telegram bot polling initialized');
  return bot;
}

/**
 * Gracefully stops the Telegram bot if polling was started.
 */
export function stopBot(signal?: string): void {
  if (!botInstance) {
    return;
  }

  botInstance.stop(signal);
  botInstance = null;
  logger.info({ signal }, 'Telegram bot stopped');
}
