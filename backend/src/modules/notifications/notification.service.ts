import {
  NotificationDeliveryStatus,
  NotificationType,
  Prisma,
} from '@prisma/client';
import { sendTelegramNotification } from '../../bot/notifications';
import { prisma } from '../../database/prisma';

type DbClient = Prisma.TransactionClient | typeof prisma;

const MAX_NOTIFICATION_RETRIES = 5;
const RETRY_COOLDOWN_MS = 5 * 60 * 1000;

export interface QueueNotificationInput {
  userId: string;
  telegramId: bigint;
  type: NotificationType;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  idempotencyKey?: string;
  scheduledFor?: Date;
}

export interface QueuedNotificationRecord {
  id: string;
  userId: string;
  telegramId: bigint;
  type: NotificationType;
  title: string;
  message: string;
  scheduledFor: Date | null;
}

export const notificationService = {
  /**
   * Idempotently persists a Notification record inside a transaction (or default client).
   * Returns null if a notification with the same `idempotencyKey` already exists.
   */
  async createPendingNotification(
    db: DbClient,
    input: QueueNotificationInput,
  ): Promise<QueuedNotificationRecord | null> {
    if (input.idempotencyKey) {
      const existing = await db.notification.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        select: { id: true },
      });
      if (existing) {
        return null;
      }
    }

    const created = await db.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        status: NotificationDeliveryStatus.PENDING,
        title: input.title,
        message: input.message,
        ...(input.metadata !== undefined
          ? { metadata: input.metadata as unknown as Prisma.InputJsonValue }
          : {}),
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        ...(input.scheduledFor ? { scheduledFor: input.scheduledFor } : {}),
      },
    });

    return {
      id: created.id,
      userId: created.userId,
      telegramId: input.telegramId,
      type: created.type,
      title: created.title,
      message: created.message,
      scheduledFor: created.scheduledFor,
    };
  },

  /**
   * Delivers immediately-due persisted notifications over Telegram and records delivery status.
   * Guarded against re-sending already SENT notifications.
   */
  async deliverNotifications(
    records: Array<QueuedNotificationRecord | null | undefined>,
    now: Date = new Date(),
  ): Promise<{ sent: number; failed: number; skipped: number }> {
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const record of records) {
      if (!record) continue;
      if (record.scheduledFor && record.scheduledFor.getTime() > now.getTime()) {
        skipped += 1;
        continue;
      }

      // Check current DB state if `findUnique` exists on mocked/live client to prevent duplicate sends.
      if (typeof prisma.notification.findUnique === 'function') {
        const current = await prisma.notification
          .findUnique({
            where: { id: record.id },
            select: { status: true },
          })
          .catch(() => null);
        if (current && current.status === NotificationDeliveryStatus.SENT) {
          skipped += 1;
          continue;
        }
      }

      try {
        const delivered = await sendTelegramNotification(
          record.telegramId,
          record.message,
        );

        if (delivered) {
          await prisma.notification.update({
            where: { id: record.id },
            data: {
              status: NotificationDeliveryStatus.SENT,
              sentAt: now,
              lastAttemptAt: now,
              failureReason: null,
            },
          });
          sent += 1;
        } else {
          await prisma.notification.update({
            where: { id: record.id },
            data: {
              status: NotificationDeliveryStatus.FAILED,
              retryCount: { increment: 1 },
              lastAttemptAt: now,
              failureReason: 'Telegram delivery returned unavailable/failed',
            },
          });
          failed += 1;
        }
      } catch (err) {
        await prisma.notification
          .update({
            where: { id: record.id },
            data: {
              status: NotificationDeliveryStatus.FAILED,
              retryCount: { increment: 1 },
              lastAttemptAt: now,
              failureReason:
                err instanceof Error ? err.message : 'Notification delivery failed',
            },
          })
          .catch(() => undefined);
        failed += 1;
      }
    }

    return { sent, failed, skipped };
  },

  /**
   * Sweeps PENDING or retryable FAILED notifications due by `now` and delivers them once.
   */
  async retryPendingAndFailedNotifications(
    now: Date = new Date(),
    maxRetries: number = MAX_NOTIFICATION_RETRIES,
  ): Promise<{ attempted: number; sent: number; failed: number }> {
    const retryCutoff = new Date(now.getTime() - RETRY_COOLDOWN_MS);

    const due = await prisma.notification.findMany({
      where: {
        retryCount: { lt: maxRetries },
        OR: [
          {
            status: NotificationDeliveryStatus.PENDING,
            AND: [
              { OR: [{ scheduledFor: null }, { scheduledFor: { lte: now } }] },
            ],
          },
          {
            status: NotificationDeliveryStatus.FAILED,
            AND: [
              { OR: [{ scheduledFor: null }, { scheduledFor: { lte: now } }] },
              {
                OR: [
                  { lastAttemptAt: null },
                  { lastAttemptAt: { lte: retryCutoff } },
                ],
              },
            ],
          },
        ],
      },
      include: {
        user: { select: { telegramId: true, accountStatus: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });

    const records: QueuedNotificationRecord[] = due
      .filter((n) => n.user.accountStatus === 'ACTIVE' || n.type === NotificationType.ACCOUNT_MODERATION)
      .map((n) => ({
        id: n.id,
        userId: n.userId,
        telegramId: n.user.telegramId,
        type: n.type,
        title: n.title,
        message: n.message,
        scheduledFor: n.scheduledFor,
      }));

    const outcome = await this.deliverNotifications(records, now);
    return {
      attempted: records.length,
      sent: outcome.sent,
      failed: outcome.failed,
    };
  },

  /**
   * Convenience helper to record + immediately dispatch a single notification.
   */
  async sendAndRecord(
    input: QueueNotificationInput,
    now: Date = new Date(),
  ): Promise<QueuedNotificationRecord | null> {
    const record = await this.createPendingNotification(prisma, input);
    if (!record) return null;
    await this.deliverNotifications([record], now);
    return record;
  },

  async listUserNotifications(userId: string, limit = 50) {
    return prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  },
};
