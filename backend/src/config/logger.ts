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
      'TELEGRAM_BOT_TOKEN',
      'SUPABASE_SERVICE_ROLE_KEY',
      'DATABASE_URL',
      'DIRECT_URL',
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
