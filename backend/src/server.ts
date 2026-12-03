import { app } from './app';
import { startBotPolling, stopBot } from './bot/bot';
import { env } from './config/env';
import { logger } from './config/logger';
import { disconnectDatabase, prisma } from './database/prisma';

// Ensure Prisma client module is initialized at startup (lazy DB connection).
void prisma;

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, environment: env.NODE_ENV },
    'Pairly backend server listening',
  );
  startBotPolling();
});

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'Received shutdown signal');
  stopBot(signal);

  server.close(async (closeErr) => {
    if (closeErr) {
      logger.error({ err: closeErr }, 'Error closing HTTP server');
    }

    try {
      await disconnectDatabase();
      process.exit(closeErr ? 1 : 0);
    } catch (dbErr) {
      logger.error({ err: dbErr }, 'Error disconnecting Prisma client');
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
