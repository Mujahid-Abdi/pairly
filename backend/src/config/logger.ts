import pino from 'pino';
import { env } from './env';

const levelByEnv: Record<typeof env.NODE_ENV, pino.LevelWithSilent> = {
  development: 'debug',
  test: 'silent',
  production: 'info',
};

export const logger = pino({
  level: levelByEnv[env.NODE_ENV],
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.code',
      'TELEGRAM_BOT_TOKEN',
      'TELEGRAM_AUTH_JWT_SECRET',
      'SUPABASE_SERVICE_ROLE_KEY',
      'DATABASE_URL',
      'DIRECT_URL',
      'OPENROUTER_API_KEY',
      'AI_CONFIG_ENCRYPTION_KEY',
      '*.password',
      '*.token',
      '*.accessToken',
      '*.code',
      '*.secret',
      '*.apiKey',
      '*.openRouterApiKey',
      '*.encryptedApiKey',
      'req.body.openRouterApiKey',
      '*.receiptFileUrl',
      '*.receiptTelegramFileId',
      '*.receiptFileContent',
      '*.internalVerificationNote',
      'req.body.receiptFileContent',
      'req.body.receiptTelegramFileId',
    ],
    censor: '[REDACTED]',
  },
  ...(env.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        },
      }
    : {}),
});
