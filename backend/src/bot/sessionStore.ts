import type { Prisma } from '@prisma/client';
import { prisma } from '../database/prisma';

const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function hasBotSessionRepo(): boolean {
  const repo = (prisma as typeof prisma & { botSessionState?: unknown }).botSessionState;
  return Boolean(
    repo &&
      typeof (repo as { findUnique?: unknown }).findUnique === 'function' &&
      typeof (repo as { upsert?: unknown }).upsert === 'function' &&
      typeof (repo as { deleteMany?: unknown }).deleteMany === 'function',
  );
}

/**
 * Persists a serializable bot flow session in PostgreSQL with a sliding TTL,
 * degrading gracefully when a test mock omits `botSessionState`.
 */
export async function saveBotSessionState(
  telegramId: bigint,
  flowKind: string,
  state: unknown,
  ttlMs: number = DEFAULT_SESSION_TTL_MS,
): Promise<void> {
  if (!hasBotSessionRepo()) {
    return;
  }
  const expiresAt = new Date(Date.now() + ttlMs);
  await prisma.botSessionState.upsert({
    where: {
      telegramId_flowKind: { telegramId, flowKind },
    },
    update: {
      state: state as Prisma.InputJsonValue,
      expiresAt,
    },
    create: {
      telegramId,
      flowKind,
      state: state as Prisma.InputJsonValue,
      expiresAt,
    },
  });
}

/**
 * Loads an unexpired bot session from PostgreSQL (returning null if absent,
 * expired, or unavailable on minimal test mocks).
 */
export async function loadBotSessionState<T>(
  telegramId: bigint,
  flowKind: string,
): Promise<T | null> {
  if (!hasBotSessionRepo()) {
    return null;
  }
  const row = await prisma.botSessionState.findUnique({
    where: {
      telegramId_flowKind: { telegramId, flowKind },
    },
  });
  if (!row) {
    return null;
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    await prisma.botSessionState.deleteMany({
      where: { telegramId, flowKind },
    });
    return null;
  }
  return row.state as T;
}

export async function deleteBotSessionState(
  telegramId: bigint,
  flowKind: string,
): Promise<void> {
  if (!hasBotSessionRepo()) {
    return;
  }
  await prisma.botSessionState.deleteMany({
    where: { telegramId, flowKind },
  });
}
