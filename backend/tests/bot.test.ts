import { describe, expect, it } from 'vitest';
import { isTelegramTokenConfigured, startBotPolling } from '../src/bot/bot';

describe('Telegram bot initialization', () => {
  it('detects unconfigured or placeholder tokens', () => {
    expect(isTelegramTokenConfigured(undefined)).toBe(false);
    expect(isTelegramTokenConfigured('')).toBe(false);
    expect(isTelegramTokenConfigured('   ')).toBe(false);
    expect(isTelegramTokenConfigured('your-telegram-bot-token')).toBe(false);
    expect(isTelegramTokenConfigured('<TELEGRAM_BOT_TOKEN>')).toBe(false);
    expect(isTelegramTokenConfigured('123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11')).toBe(true);
  });

  it('does not start polling when token is not configured', () => {
    expect(startBotPolling(undefined)).toBeNull();
    expect(startBotPolling('')).toBeNull();
    expect(startBotPolling('your-telegram-bot-token')).toBeNull();
  });
});
