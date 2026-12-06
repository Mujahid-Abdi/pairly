import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env';

describe('Environment configuration validation', () => {
  it('applies sensible defaults when optional vars are omitted', () => {
    const config = parseEnv({});

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(3000);
    expect(config.TELEGRAM_BOT_TOKEN).toBeUndefined();
  });

  it('normalizes empty strings to undefined for optional credentials', () => {
    const config = parseEnv({
      PORT: '4000',
      NODE_ENV: 'production',
      TELEGRAM_BOT_TOKEN: '   ',
      SUPABASE_URL: '',
    });

    expect(config.PORT).toBe(4000);
    expect(config.NODE_ENV).toBe('production');
    expect(config.TELEGRAM_BOT_TOKEN).toBeUndefined();
    expect(config.SUPABASE_URL).toBeUndefined();
  });

  it('rejects invalid PORT, NODE_ENV, or SUPABASE_URL', () => {
    expect(() => parseEnv({ PORT: 'not-a-number' })).toThrow(/Invalid environment configuration/);
    expect(() => parseEnv({ NODE_ENV: 'staging' })).toThrow(/Invalid environment configuration/);
    expect(() => parseEnv({ SUPABASE_URL: 'not-a-url' })).toThrow(/Invalid environment configuration/);
  });

  it('validates TELEGRAM_AUTH_JWT_SECRET length and separation from bot and Supabase keys', () => {
    expect(() =>
      parseEnv({ TELEGRAM_AUTH_JWT_SECRET: 'short-secret' }),
    ).toThrow(/Invalid environment configuration/);

    const botToken = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
    expect(() =>
      parseEnv({
        TELEGRAM_BOT_TOKEN: botToken,
        TELEGRAM_AUTH_JWT_SECRET: botToken,
      }),
    ).toThrow(/Invalid environment configuration/);

    const valid = parseEnv({
      TELEGRAM_BOT_TOKEN: botToken,
      TELEGRAM_AUTH_JWT_SECRET: 'dedicated-server-signing-secret-0123456789abcdef',
      TELEGRAM_AUTH_CODE_TTL_SECONDS: '180',
      TELEGRAM_AUTH_TOKEN_TTL_SECONDS: '600',
    });
    expect(valid.TELEGRAM_AUTH_JWT_SECRET).toBe(
      'dedicated-server-signing-secret-0123456789abcdef',
    );
    expect(valid.TELEGRAM_AUTH_CODE_TTL_SECONDS).toBe(180);
    expect(valid.TELEGRAM_AUTH_TOKEN_TTL_SECONDS).toBe(600);
  });
});
