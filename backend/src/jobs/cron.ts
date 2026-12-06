import cron, { type ScheduledTask } from 'node-cron';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { schedulerService } from './scheduler.service';

const scheduledTasks: ScheduledTask[] = [];

/**
 * Starts background node-cron jobs for monthly renewals, expirations, reminders,
 * and failed notification delivery retries (idempotent & concurrency-locked).
 */
export function startScheduledJobs(): void {
  if (env.NODE_ENV === 'test' || !env.ENABLE_CRON_JOBS) {
    logger.info(
      { nodeEnv: env.NODE_ENV, enabled: env.ENABLE_CRON_JOBS },
      'Scheduled cron jobs disabled',
    );
    return;
  }

  if (scheduledTasks.length > 0) {
    return;
  }

  // Every 15 minutes: expire overdue invitations & send upcoming expiration reminders
  scheduledTasks.push(
    cron.schedule('*/15 * * * *', () => {
      void schedulerService.runInvitationExpiryAndReminderJob().catch(() => undefined);
    }),
  );

  // Every 30 minutes: expire overdue active assessments & remind incomplete participants
  scheduledTasks.push(
    cron.schedule('*/30 * * * *', () => {
      void schedulerService.runAssessmentTimeoutAndReminderJob().catch(() => undefined);
    }),
  );

  // Hourly at :05: run idempotent monthly allowance anniversary renewals & package expiration
  scheduledTasks.push(
    cron.schedule('5 * * * *', () => {
      void schedulerService.runMonthlyRenewalAndPackageExpiryJob().catch(() => undefined);
    }),
  );

  // Every 5 minutes: deliver scheduled notifications and retry transient Telegram failures
  scheduledTasks.push(
    cron.schedule('*/5 * * * *', () => {
      void schedulerService.runNotificationRetryJob().catch(() => undefined);
    }),
  );

  logger.info(
    { taskCount: scheduledTasks.length },
    'Pairly scheduled cron jobs started',
  );
}

export function stopScheduledJobs(): void {
  for (const task of scheduledTasks) {
    task.stop();
  }
  scheduledTasks.length = 0;
}
