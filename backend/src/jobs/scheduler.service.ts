import {
  AdminRoleCode,
  AssessmentStatus,
  InvitationStatus,
  NotificationType,
  ParticipantStatus,
  Prisma,
  SystemSettingKey,
  UserPackageStatus,
} from '@prisma/client';
import { logger } from '../config/logger';
import { getBotMessages } from '../bot/i18n';
import { prisma } from '../database/prisma';
import { allowanceService } from '../modules/allowances/allowance.service';
import type { AuthenticatedAdmin } from '../modules/auth/auth.types';
import { ADMIN_PERMISSIONS } from '../modules/auth/auth.permissions';
import { invitationService } from '../modules/invitations/invitation.service';
import {
  notificationService,
  type QueuedNotificationRecord,
} from '../modules/notifications/notification.service';
import { AppError } from '../utils/AppError';

export interface ReminderScheduleConfig {
  invitationReminderHoursBeforeExpiry: number;
  assessmentReminderHoursBeforeExpiry: number;
  packageExpiryWarningHours: number;
  assessmentCompletionTimeoutHours: number;
}

const DEFAULT_REMINDER_CONFIG: ReminderScheduleConfig = {
  invitationReminderHoursBeforeExpiry: 12,
  assessmentReminderHoursBeforeExpiry: 24,
  packageExpiryWarningHours: 48,
  assessmentCompletionTimeoutHours: 168, // 7 days
};

export type ScheduledJobName =
  | 'monthly-allowances-and-packages'
  | 'invitations-expiry-and-reminders'
  | 'assessments-timeout-and-reminders'
  | 'notification-delivery-retries';

export interface JobRunStatus {
  name: ScheduledJobName;
  isRunning: boolean;
  lastRunAt: Date | null;
  lastStatus: 'SUCCESS' | 'ERROR' | 'SKIPPED_LOCKED' | null;
  lastError: string | null;
  lastSummary: Record<string, unknown> | null;
}

const runningJobs = new Set<ScheduledJobName>();
const jobStatuses = new Map<ScheduledJobName, JobRunStatus>([
  [
    'monthly-allowances-and-packages',
    {
      name: 'monthly-allowances-and-packages',
      isRunning: false,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastSummary: null,
    },
  ],
  [
    'invitations-expiry-and-reminders',
    {
      name: 'invitations-expiry-and-reminders',
      isRunning: false,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastSummary: null,
    },
  ],
  [
    'assessments-timeout-and-reminders',
    {
      name: 'assessments-timeout-and-reminders',
      isRunning: false,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastSummary: null,
    },
  ],
  [
    'notification-delivery-retries',
    {
      name: 'notification-delivery-retries',
      isRunning: false,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      lastSummary: null,
    },
  ],
]);

function assertSettingsAccess(actor: AuthenticatedAdmin): void {
  const allowed =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.SETTINGS_MANAGE));
  if (!allowed) {
    throw new AppError(
      'Insufficient permissions to manage schedule and timeout settings',
      403,
    );
  }
}

async function runWithJobLock<T extends Record<string, unknown>>(
  name: ScheduledJobName,
  fn: () => Promise<T>,
): Promise<T | { skippedLocked: true }> {
  if (runningJobs.has(name)) {
    const prev = jobStatuses.get(name)!;
    jobStatuses.set(name, {
      ...prev,
      lastStatus: 'SKIPPED_LOCKED',
    });
    logger.warn({ job: name }, 'Scheduled job skipped because previous run is still active');
    return { skippedLocked: true };
  }

  runningJobs.add(name);
  const existing = jobStatuses.get(name)!;
  jobStatuses.set(name, { ...existing, isRunning: true });

  try {
    const summary = await fn();
    jobStatuses.set(name, {
      name,
      isRunning: false,
      lastRunAt: new Date(),
      lastStatus: 'SUCCESS',
      lastError: null,
      lastSummary: summary,
    });
    logger.info({ job: name, summary }, 'Scheduled job completed');
    return summary;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    jobStatuses.set(name, {
      name,
      isRunning: false,
      lastRunAt: new Date(),
      lastStatus: 'ERROR',
      lastError: message,
      lastSummary: null,
    });
    logger.error({ job: name, err: message }, 'Scheduled job failed');
    throw err;
  } finally {
    runningJobs.delete(name);
  }
}

export const schedulerService = {
  getJobStatuses(): JobRunStatus[] {
    return Array.from(jobStatuses.values());
  },

  async getReminderAndTimeoutConfig(): Promise<ReminderScheduleConfig> {
    const [reminderSetting, timeoutSetting] = await Promise.all([
      prisma.systemSetting.findUnique({
        where: { key: SystemSettingKey.REMINDER_SCHEDULES },
      }),
      prisma.systemSetting.findUnique({
        where: { key: SystemSettingKey.ASSESSMENT_COMPLETION_TIMEOUT },
      }),
    ]);

    const remVal =
      reminderSetting?.value && typeof reminderSetting.value === 'object'
        ? (reminderSetting.value as Record<string, unknown>)
        : {};
    const toVal =
      timeoutSetting?.value && typeof timeoutSetting.value === 'object'
        ? (timeoutSetting.value as Record<string, unknown>)
        : {};

    return {
      invitationReminderHoursBeforeExpiry:
        typeof remVal.invitationReminderHoursBeforeExpiry === 'number'
          ? remVal.invitationReminderHoursBeforeExpiry
          : DEFAULT_REMINDER_CONFIG.invitationReminderHoursBeforeExpiry,
      assessmentReminderHoursBeforeExpiry:
        typeof remVal.assessmentReminderHoursBeforeExpiry === 'number'
          ? remVal.assessmentReminderHoursBeforeExpiry
          : DEFAULT_REMINDER_CONFIG.assessmentReminderHoursBeforeExpiry,
      packageExpiryWarningHours:
        typeof remVal.packageExpiryWarningHours === 'number'
          ? remVal.packageExpiryWarningHours
          : DEFAULT_REMINDER_CONFIG.packageExpiryWarningHours,
      assessmentCompletionTimeoutHours:
        typeof toVal.completionTimeoutHours === 'number'
          ? toVal.completionTimeoutHours
          : DEFAULT_REMINDER_CONFIG.assessmentCompletionTimeoutHours,
    };
  },

  async updateReminderAndTimeoutConfig(
    actor: AuthenticatedAdmin,
    input: ReminderScheduleConfig,
    ipAddress?: string,
  ): Promise<ReminderScheduleConfig> {
    assertSettingsAccess(actor);

    return prisma.$transaction(async (tx) => {
      const remPayload = {
        invitationReminderHoursBeforeExpiry: input.invitationReminderHoursBeforeExpiry,
        assessmentReminderHoursBeforeExpiry: input.assessmentReminderHoursBeforeExpiry,
        packageExpiryWarningHours: input.packageExpiryWarningHours,
      };
      const toPayload = {
        completionTimeoutHours: input.assessmentCompletionTimeoutHours,
      };

      const updatedRem = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.REMINDER_SCHEDULES },
        update: {
          value: remPayload as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.REMINDER_SCHEDULES,
          value: remPayload as unknown as Prisma.InputJsonValue,
          description: 'Hours before expiry to dispatch reminders',
          updatedByAdminId: actor.id,
        },
      });

      await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.ASSESSMENT_COMPLETION_TIMEOUT },
        update: {
          value: toPayload as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.ASSESSMENT_COMPLETION_TIMEOUT,
          value: toPayload as unknown as Prisma.InputJsonValue,
          description: 'Active assessment completion timeout in hours',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'REMINDER_AND_TIMEOUT_CONFIG_UPDATED',
          entityType: 'SystemSetting',
          entityId: updatedRem.id,
          ipAddress: ipAddress ?? null,
          metadata: { ...remPayload, ...toPayload },
        },
      });

      return input;
    });
  },

  /**
   * 1. Automatic monthly allowance renewal + paid package expiration + expiry warnings.
   */
  async runMonthlyRenewalAndPackageExpiryJob(now: Date = new Date()) {
    return runWithJobLock('monthly-allowances-and-packages', async () => {
      const config = await this.getReminderAndTimeoutConfig();
      const activeUsers = await prisma.user.findMany({
        where: { accountStatus: 'ACTIVE' },
        select: { id: true, telegramId: true },
      });

      let processedUsers = 0;
      const queued: QueuedNotificationRecord[] = [];

      for (const user of activeUsers) {
        const batch = await prisma.$transaction((tx) =>
          allowanceService.syncUserAllowancesInTx(tx, user.id, now),
        );
        queued.push(...batch);
        processedUsers += 1;
      }

      // Paid package expiry warnings before expiry
      const warnCutoff = new Date(
        now.getTime() + config.packageExpiryWarningHours * 60 * 60 * 1000,
      );
      const expiringSoon = await prisma.userPackage.findMany({
        where: {
          status: UserPackageStatus.ACTIVE,
          expiresAt: { not: null, gt: now, lte: warnCutoff },
        },
        include: {
          user: {
            select: {
              id: true,
              telegramId: true,
              preferredLanguage: true,
              accountStatus: true,
            },
          },
          package: { select: { name: true } },
          allowanceBucket: { select: { remainingAmount: true } },
        },
      });

      let expiryWarningsQueued = 0;
      for (const up of expiringSoon) {
        if (up.user.accountStatus !== 'ACTIVE') continue;
        if ((up.allowanceBucket?.remainingAmount ?? 0) <= 0) continue;

        const uMsgs = getBotMessages(up.user.preferredLanguage);
        const notif = await notificationService.createPendingNotification(prisma, {
          userId: up.userId,
          telegramId: up.user.telegramId,
          type: NotificationType.REMINDER,
          title: uMsgs.notifPackageExpiredTitle,
          message: uMsgs.notifPackageExpiredBody(up.package.name),
          idempotencyKey: `notif:pkg-warn:${up.id}`,
          metadata: { userPackageId: up.id },
        });
        if (notif) {
          queued.push(notif);
          expiryWarningsQueued += 1;
        }
      }

      const delivery = await notificationService.deliverNotifications(queued, now);
      return {
        processedUsers,
        expiryWarningsQueued,
        notificationsSent: delivery.sent,
        notificationsFailed: delivery.failed,
      };
    });
  },

  /**
   * 2. Automatic invitation expiration (with pre-acceptance refunds) + pre-expiry reminders.
   */
  async runInvitationExpiryAndReminderJob(now: Date = new Date()) {
    return runWithJobLock('invitations-expiry-and-reminders', async () => {
      const config = await this.getReminderAndTimeoutConfig();
      const expiredCount = await invitationService.expirePendingInvitations(now);

      const remindCutoff = new Date(
        now.getTime() +
          config.invitationReminderHoursBeforeExpiry * 60 * 60 * 1000,
      );

      const nearingExpiry = await prisma.invitation.findMany({
        where: {
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now, lte: remindCutoff },
        },
        include: {
          creator: {
            select: {
              id: true,
              telegramId: true,
              preferredLanguage: true,
              accountStatus: true,
            },
          },
          targetUser: {
            select: {
              id: true,
              telegramId: true,
              preferredLanguage: true,
              accountStatus: true,
            },
          },
        },
      });

      const queued: QueuedNotificationRecord[] = [];
      const hoursLeft = Math.max(
        1,
        Math.round(config.invitationReminderHoursBeforeExpiry),
      );
      for (const inv of nearingExpiry) {
        if (inv.creator.accountStatus === 'ACTIVE') {
          const cMsgs = getBotMessages(inv.creator.preferredLanguage);
          const n1 = await notificationService.createPendingNotification(prisma, {
            userId: inv.creator.id,
            telegramId: inv.creator.telegramId,
            type: NotificationType.REMINDER,
            title: 'Invitation Expiring Soon',
            message: cMsgs.notifInvitationExpiryReminder(hoursLeft),
            idempotencyKey: `notif:inv-remind:creator:${inv.id}`,
            metadata: { invitationId: inv.id },
          });
          if (n1) queued.push(n1);
        }

        if (inv.targetUser && inv.targetUser.accountStatus === 'ACTIVE') {
          const tMsgs = getBotMessages(inv.targetUser.preferredLanguage);
          const n2 = await notificationService.createPendingNotification(prisma, {
            userId: inv.targetUser.id,
            telegramId: inv.targetUser.telegramId,
            type: NotificationType.REMINDER,
            title: 'Pending Assessment Invitation Reminder',
            message: tMsgs.notifInvitationExpiryReminder(hoursLeft),
            idempotencyKey: `notif:inv-remind:target:${inv.id}`,
            metadata: { invitationId: inv.id },
          });
          if (n2) queued.push(n2);
        }
      }

      const delivery = await notificationService.deliverNotifications(queued, now);
      return {
        expiredCount,
        remindersQueued: queued.length,
        notificationsSent: delivery.sent,
      };
    });
  },

  /**
   * 3. Automatic active assessment completion timeout & reminder notifications.
   */
  async runAssessmentTimeoutAndReminderJob(now: Date = new Date()) {
    return runWithJobLock('assessments-timeout-and-reminders', async () => {
      const config = await this.getReminderAndTimeoutConfig();
      const timeoutMs =
        config.assessmentCompletionTimeoutHours * 60 * 60 * 1000;
      const remindMs =
        config.assessmentReminderHoursBeforeExpiry * 60 * 60 * 1000;

      const overdueCutoff = new Date(now.getTime() - timeoutMs);
      const reminderStartCutoff = new Date(
        now.getTime() - Math.max(0, timeoutMs - remindMs),
      );

      const queued: QueuedNotificationRecord[] = [];
      let expiredAssessments = 0;

      // Expire overdue ACTIVE assessments atomically
      const overdue = await prisma.assessment.findMany({
        where: {
          status: AssessmentStatus.ACTIVE,
          startedAt: { not: null, lte: overdueCutoff },
        },
        include: {
          participants: {
            where: { deletedAt: null },
            include: {
              user: {
                select: {
                  id: true,
                  telegramId: true,
                  preferredLanguage: true,
                  accountStatus: true,
                },
              },
            },
          },
        },
      });

      for (const asmt of overdue) {
        const claimed = await prisma.$transaction(async (tx) => {
          const res = await tx.assessment.updateMany({
            where: { id: asmt.id, status: AssessmentStatus.ACTIVE },
            data: {
              status: AssessmentStatus.EXPIRED,
              expiresAt: now,
            },
          });
          if (res.count !== 1) return false;

          await tx.assessmentParticipant.updateMany({
            where: {
              assessmentId: asmt.id,
              status: {
                in: [ParticipantStatus.ACCEPTED, ParticipantStatus.IN_PROGRESS],
              },
            },
            data: { status: ParticipantStatus.CANCELLED },
          });
          return true;
        });

        if (claimed) {
          expiredAssessments += 1;
          for (const p of asmt.participants) {
            if (p.user.accountStatus !== 'ACTIVE') continue;
            const pMsgs = getBotMessages(p.user.preferredLanguage);
            const n = await notificationService.createPendingNotification(prisma, {
              userId: p.userId,
              telegramId: p.user.telegramId,
              type: NotificationType.REMINDER,
              title: 'Assessment Expired',
              message:
                p.role === 'CREATOR'
                  ? pMsgs.notifAssessmentTimeoutCreator
                  : pMsgs.notifAssessmentTimeoutPartner,
              idempotencyKey: `notif:asmt-timeout:${asmt.id}:${p.userId}`,
              metadata: { assessmentId: asmt.id },
            });
            if (n) queued.push(n);
          }
        }
      }

      // Send completion reminders to unfinished participants on ACTIVE assessments nearing timeout
      const nearingTimeout = await prisma.assessment.findMany({
        where: {
          status: AssessmentStatus.ACTIVE,
          startedAt: { not: null, gt: overdueCutoff, lte: reminderStartCutoff },
        },
        include: {
          participants: {
            where: {
              deletedAt: null,
              status: {
                in: [ParticipantStatus.ACCEPTED, ParticipantStatus.IN_PROGRESS],
              },
            },
            include: {
              user: { select: { id: true, telegramId: true, accountStatus: true } },
            },
          },
        },
      });

      let remindersQueued = 0;
      for (const asmt of nearingTimeout) {
        for (const p of asmt.participants) {
          if (p.user.accountStatus !== 'ACTIVE') continue;
          const n = await notificationService.createPendingNotification(prisma, {
            userId: p.userId,
            telegramId: p.user.telegramId,
            type: NotificationType.REMINDER,
            title: 'Assessment Completion Reminder',
            message: `Reminder: Your active Pairly assessment (${asmt.id}) is awaiting your answers before it expires. Use /assessments to continue.`,
            idempotencyKey: `notif:asmt-remind:${asmt.id}:${p.id}`,
            metadata: { assessmentId: asmt.id },
          });
          if (n) {
            queued.push(n);
            remindersQueued += 1;
          }
        }
      }

      const delivery = await notificationService.deliverNotifications(queued, now);
      return {
        expiredAssessments,
        remindersQueued,
        notificationsSent: delivery.sent,
      };
    });
  },

  /**
   * 4. Notification retry delivery sweep.
   */
  async runNotificationRetryJob(now: Date = new Date()) {
    return runWithJobLock('notification-delivery-retries', async () => {
      return notificationService.retryPendingAndFailedNotifications(now);
    });
  },

  async runJobByName(name: ScheduledJobName, now: Date = new Date()) {
    switch (name) {
      case 'monthly-allowances-and-packages':
        return this.runMonthlyRenewalAndPackageExpiryJob(now);
      case 'invitations-expiry-and-reminders':
        return this.runInvitationExpiryAndReminderJob(now);
      case 'assessments-timeout-and-reminders':
        return this.runAssessmentTimeoutAndReminderJob(now);
      case 'notification-delivery-retries':
        return this.runNotificationRetryJob(now);
    }
  },
};
