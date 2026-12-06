import {
  AdminRoleCode,
  AllowanceTransactionType,
  AllowanceType,
  AssessmentStatus,
  InvitationStatus,
  Language,
  NotificationType,
  Prisma,
  SystemSettingKey,
  UserPackageStatus,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { getBotMessages } from '../../bot/i18n';
import { AppError } from '../../utils/AppError';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import {
  notificationService,
  type QueuedNotificationRecord,
} from '../notifications/notification.service';
import type {
  AdjustAllowanceInput,
  AllowanceBalanceSummaryDto,
  AllowanceTransactionDto,
  PackageAndAllowanceConfig,
  PaidPackageBalanceItem,
  UserHistoryDto,
} from './allowance.types';

type DbClient = Prisma.TransactionClient | typeof prisma;

const DEFAULT_ALLOWANCE_CONFIG: PackageAndAllowanceConfig = {
  welcomeAllowanceCount: 1,
  monthlyFreeAllowanceCount: 1,
  lowBalanceThreshold: 1,
};

function assertSuperAdmin(actor: AuthenticatedAdmin): void {
  if (!actor.isActive || actor.role !== AdminRoleCode.SUPER_ADMIN) {
    throw new AppError(
      'Only SUPER_ADMIN can perform this allowance or configuration operation',
      403,
    );
  }
}

/**
 * Adds whole calendar months in UTC while preserving the registration anchor day
 * (clamped to the last day of shorter target months, e.g., Jan 31 -> Feb 28/29 -> Mar 31).
 */
export function addCalendarMonthsUtc(anchor: Date, months: number): Date {
  const startYear = anchor.getUTCFullYear();
  const startMonth = anchor.getUTCMonth();
  const anchorDay = anchor.getUTCDate();

  const totalMonths = startYear * 12 + startMonth + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;

  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(anchorDay, lastDayOfTargetMonth);

  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

/**
 * Resolves the exact anniversary period [periodStart, periodEnd) covering `at`.
 */
export function getMonthlyPeriodForDate(
  registeredAt: Date,
  at: Date,
): { periodIndex: number; periodStart: Date; periodEnd: Date } {
  if (at.getTime() <= registeredAt.getTime()) {
    const periodStart = addCalendarMonthsUtc(registeredAt, 0);
    const periodEnd = addCalendarMonthsUtc(registeredAt, 1);
    return { periodIndex: 0, periodStart, periodEnd };
  }

  let periodIndex =
    (at.getUTCFullYear() - registeredAt.getUTCFullYear()) * 12 +
    (at.getUTCMonth() - registeredAt.getUTCMonth());

  if (periodIndex < 0) {
    periodIndex = 0;
  }

  while (
    periodIndex > 0 &&
    addCalendarMonthsUtc(registeredAt, periodIndex).getTime() > at.getTime()
  ) {
    periodIndex -= 1;
  }

  while (
    addCalendarMonthsUtc(registeredAt, periodIndex + 1).getTime() <= at.getTime()
  ) {
    periodIndex += 1;
  }

  return {
    periodIndex,
    periodStart: addCalendarMonthsUtc(registeredAt, periodIndex),
    periodEnd: addCalendarMonthsUtc(registeredAt, periodIndex + 1),
  };
}

function parseAllowanceConfig(raw: unknown): PackageAndAllowanceConfig | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const welcome = obj.welcomeAllowanceCount;
  const monthly = obj.monthlyFreeAllowanceCount;
  const lowThreshold = obj.lowBalanceThreshold;

  if (
    typeof welcome !== 'number' ||
    !Number.isInteger(welcome) ||
    welcome < 0 ||
    typeof monthly !== 'number' ||
    !Number.isInteger(monthly) ||
    monthly < 0
  ) {
    return null;
  }

  return {
    welcomeAllowanceCount: welcome,
    monthlyFreeAllowanceCount: monthly,
    lowBalanceThreshold:
      typeof lowThreshold === 'number' &&
      Number.isInteger(lowThreshold) &&
      lowThreshold >= 0
        ? lowThreshold
        : DEFAULT_ALLOWANCE_CONFIG.lowBalanceThreshold,
  };
}

function mapTransactionDto(row: {
  id: string;
  userId: string;
  bucketId: string;
  transactionType: AllowanceTransactionType;
  delta: number;
  assessmentId: string | null;
  invitationId: string | null;
  adminUserId: string | null;
  reason: string | null;
  createdAt: Date;
}): AllowanceTransactionDto {
  return {
    id: row.id,
    userId: row.userId,
    bucketId: row.bucketId,
    transactionType: row.transactionType,
    delta: row.delta,
    assessmentId: row.assessmentId,
    invitationId: row.invitationId,
    adminUserId: row.adminUserId,
    reason: row.reason,
    createdAt: row.createdAt,
  };
}

function sortBucketsByConsumptionPriority<
  T extends {
    id: string;
    allowanceType: AllowanceType;
    expiresAt: Date | null;
    createdAt: Date;
  },
>(buckets: T[]): T[] {
  const rank = (type: AllowanceType): number => {
    switch (type) {
      case AllowanceType.WELCOME:
        return 1;
      case AllowanceType.MONTHLY_FREE:
        return 2;
      case AllowanceType.PAID_PACKAGE:
        return 3;
      case AllowanceType.ADMIN_ADJUSTMENT:
        return 4;
      default:
        return 5;
    }
  };

  return [...buckets].sort((a, b) => {
    const rankDiff = rank(a.allowanceType) - rank(b.allowanceType);
    if (rankDiff !== 0) {
      return rankDiff;
    }

    if (a.allowanceType === AllowanceType.PAID_PACKAGE) {
      if (a.expiresAt && b.expiresAt) {
        const expDiff = a.expiresAt.getTime() - b.expiresAt.getTime();
        if (expDiff !== 0) return expDiff;
      } else if (a.expiresAt && !b.expiresAt) {
        return -1;
      } else if (!a.expiresAt && b.expiresAt) {
        return 1;
      }
    }

    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

export const allowanceService = {
  async getAllowanceConfig(db: DbClient = prisma): Promise<PackageAndAllowanceConfig> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG },
    });

    if (!setting) {
      return { ...DEFAULT_ALLOWANCE_CONFIG };
    }

    return parseAllowanceConfig(setting.value) ?? { ...DEFAULT_ALLOWANCE_CONFIG };
  },

  async updateAllowanceConfig(
    actor: AuthenticatedAdmin,
    input: PackageAndAllowanceConfig,
    ipAddress?: string,
  ): Promise<PackageAndAllowanceConfig> {
    assertSuperAdmin(actor);

    const payload: PackageAndAllowanceConfig = {
      welcomeAllowanceCount: input.welcomeAllowanceCount,
      monthlyFreeAllowanceCount: input.monthlyFreeAllowanceCount,
      lowBalanceThreshold:
        input.lowBalanceThreshold ?? DEFAULT_ALLOWANCE_CONFIG.lowBalanceThreshold,
    };

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG },
        update: {
          value: payload as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG,
          value: payload as unknown as Prisma.InputJsonValue,
          description:
            'Super Admin configuration for welcome allowance, monthly free allowance, and low balance threshold',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'SYSTEM_SETTING_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            key: SystemSettingKey.PACKAGE_AND_ALLOWANCE_CONFIG,
            ...payload,
          },
        },
      });

      return payload;
    });
  },

  /**
   * Grants initial welcome allowance and first monthly free allowance atomically
   * inside the user registration transaction.
   */
  async grantInitialRegistrationAllowancesInTx(
    tx: Prisma.TransactionClient,
    user: {
      id: string;
      telegramId: bigint;
      displayName: string;
      preferredLanguage: Language;
      createdAt: Date;
    },
    now: Date = user.createdAt,
  ): Promise<QueuedNotificationRecord[]> {
    const config = await this.getAllowanceConfig(tx);
    const queuedNotifications: QueuedNotificationRecord[] = [];

    if (config.welcomeAllowanceCount > 0) {
      const welcomeKey = `welcome:${user.id}`;
      const existingWelcome = await tx.allowanceTransaction.findUnique({
        where: { idempotencyKey: welcomeKey },
        select: { id: true },
      });

      if (!existingWelcome) {
        const welcomeBucket = await tx.allowanceBucket.create({
          data: {
            userId: user.id,
            allowanceType: AllowanceType.WELCOME,
            initialAmount: config.welcomeAllowanceCount,
            remainingAmount: config.welcomeAllowanceCount,
            isActive: true,
          },
        });

        await tx.allowanceTransaction.create({
          data: {
            userId: user.id,
            bucketId: welcomeBucket.id,
            transactionType: AllowanceTransactionType.GRANT,
            delta: config.welcomeAllowanceCount,
            idempotencyKey: welcomeKey,
            reason: 'Initial registration welcome allowance',
          },
        });
      }
    }

    const period = getMonthlyPeriodForDate(user.createdAt, now);
    if (config.monthlyFreeAllowanceCount > 0) {
      const monthlyKey = `monthly:${user.id}:${period.periodIndex}`;
      const existingMonthly = await tx.allowanceTransaction.findUnique({
        where: { idempotencyKey: monthlyKey },
        select: { id: true },
      });

      if (!existingMonthly) {
        const monthlyBucket = await tx.allowanceBucket.create({
          data: {
            userId: user.id,
            allowanceType: AllowanceType.MONTHLY_FREE,
            periodStart: period.periodStart,
            periodEnd: period.periodEnd,
            expiresAt: period.periodEnd,
            initialAmount: config.monthlyFreeAllowanceCount,
            remainingAmount: config.monthlyFreeAllowanceCount,
            isActive: true,
          },
        });

        await tx.allowanceTransaction.create({
          data: {
            userId: user.id,
            bucketId: monthlyBucket.id,
            transactionType: AllowanceTransactionType.GRANT,
            delta: config.monthlyFreeAllowanceCount,
            idempotencyKey: monthlyKey,
            reason: 'Initial registration monthly free allowance',
          },
        });
      }
    }

    return queuedNotifications;
  },

  /**
   * Expires overdue paid packages and unused prior monthly buckets (no rollover),
   * and idempotently grants the current monthly anniversary free allowance.
   */
  async syncUserAllowancesInTx(
    tx: Prisma.TransactionClient,
    userId: string,
    now: Date = new Date(),
  ): Promise<QueuedNotificationRecord[]> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        telegramId: true,
        preferredLanguage: true,
        accountStatus: true,
        createdAt: true,
      },
    });

    if (!user) {
      return [];
    }

    const notifications: QueuedNotificationRecord[] = [];

    // 1. Expire overdue paid packages and close their remaining credits.
    const expiredPackages = await tx.userPackage.findMany({
      where: {
        userId,
        status: UserPackageStatus.ACTIVE,
        expiresAt: { not: null, lte: now },
      },
      include: {
        package: { select: { name: true, code: true } },
        allowanceBucket: true,
      },
    });

    for (const userPkg of expiredPackages) {
      await tx.userPackage.update({
        where: { id: userPkg.id },
        data: { status: UserPackageStatus.EXPIRED },
      });

      const bucket = userPkg.allowanceBucket;
      if (bucket && bucket.isActive) {
        if (bucket.remainingAmount > 0) {
          const expireKey = `pkg-expire:${userPkg.id}`;
          const existingTx = await tx.allowanceTransaction.findUnique({
            where: { idempotencyKey: expireKey },
            select: { id: true },
          });
          if (!existingTx) {
            await tx.allowanceTransaction.create({
              data: {
                userId,
                bucketId: bucket.id,
                transactionType: AllowanceTransactionType.EXPIRY,
                delta: -bucket.remainingAmount,
                idempotencyKey: expireKey,
                reason: `Paid package ${userPkg.package.name} expired`,
              },
            });
          }
        }

        await tx.allowanceBucket.update({
          where: { id: bucket.id },
          data: {
            remainingAmount: 0,
            isActive: false,
          },
        });
      }

      const userMessages = getBotMessages(user.preferredLanguage);
      const notif = await notificationService.createPendingNotification(tx, {
        userId,
        telegramId: user.telegramId,
        type: NotificationType.PACKAGE_EXPIRED,
        title: userMessages.notifPackageExpiredTitle,
        message: userMessages.notifPackageExpiredBody(userPkg.package.name),
        idempotencyKey: `notif:pkg-expire:${userPkg.id}`,
        metadata: {
          userPackageId: userPkg.id,
          packageId: userPkg.packageId,
          packageCode: userPkg.package.code,
        },
      });
      if (notif) notifications.push(notif);
    }

    // Also close any orphaned expired buckets that missed UserPackage closure.
    const expiredOrphanBuckets = await tx.allowanceBucket.findMany({
      where: {
        userId,
        allowanceType: { not: AllowanceType.MONTHLY_FREE },
        isActive: true,
        expiresAt: { not: null, lte: now },
      },
    });

    for (const bucket of expiredOrphanBuckets) {
      if (bucket.remainingAmount > 0) {
        const expireKey = `bucket-expire:${bucket.id}`;
        const existingTx = await tx.allowanceTransaction.findUnique({
          where: { idempotencyKey: expireKey },
          select: { id: true },
        });
        if (!existingTx) {
          await tx.allowanceTransaction.create({
            data: {
              userId,
              bucketId: bucket.id,
              transactionType: AllowanceTransactionType.EXPIRY,
              delta: -bucket.remainingAmount,
              idempotencyKey: expireKey,
              reason: 'Allowance bucket expired',
            },
          });
        }
      }

      await tx.allowanceBucket.update({
        where: { id: bucket.id },
        data: { remainingAmount: 0, isActive: false },
      });
    }

    // 2. Expire previous monthly buckets (no rollover) & renew current anniversary period idempotently.
    const currentPeriod = getMonthlyPeriodForDate(user.createdAt, now);

    const activeMonthlyBuckets = await tx.allowanceBucket.findMany({
      where: {
        userId,
        allowanceType: AllowanceType.MONTHLY_FREE,
        isActive: true,
      },
    });

    for (const bucket of activeMonthlyBuckets) {
      const isBeforeCurrentPeriod =
        (bucket.periodEnd && bucket.periodEnd.getTime() <= now.getTime()) ||
        (bucket.expiresAt && bucket.expiresAt.getTime() <= now.getTime()) ||
        (bucket.periodStart &&
          bucket.periodStart.getTime() < currentPeriod.periodStart.getTime());

      if (isBeforeCurrentPeriod) {
        if (bucket.remainingAmount > 0) {
          const expireKey = `monthly-expire:${bucket.id}`;
          const existingExpire = await tx.allowanceTransaction.findUnique({
            where: { idempotencyKey: expireKey },
            select: { id: true },
          });
          if (!existingExpire) {
            await tx.allowanceTransaction.create({
              data: {
                userId,
                bucketId: bucket.id,
                transactionType: AllowanceTransactionType.EXPIRY,
                delta: -bucket.remainingAmount,
                idempotencyKey: expireKey,
                reason: 'Unused monthly free allowance expired at renewal (no rollover)',
              },
            });
          }
        }

        await tx.allowanceBucket.update({
          where: { id: bucket.id },
          data: { remainingAmount: 0, isActive: false },
        });
      }
    }

    if (user.accountStatus === 'ACTIVE') {
      const monthlyKey = `monthly:${user.id}:${currentPeriod.periodIndex}`;
      const existingMonthlyGrant = await tx.allowanceTransaction.findUnique({
        where: { idempotencyKey: monthlyKey },
        select: { id: true },
      });

      if (!existingMonthlyGrant) {
        const config = await this.getAllowanceConfig(tx);
        if (config.monthlyFreeAllowanceCount > 0) {
          const newMonthlyBucket = await tx.allowanceBucket.create({
            data: {
              userId,
              allowanceType: AllowanceType.MONTHLY_FREE,
              periodStart: currentPeriod.periodStart,
              periodEnd: currentPeriod.periodEnd,
              expiresAt: currentPeriod.periodEnd,
              initialAmount: config.monthlyFreeAllowanceCount,
              remainingAmount: config.monthlyFreeAllowanceCount,
              isActive: true,
            },
          });

          await tx.allowanceTransaction.create({
            data: {
              userId,
              bucketId: newMonthlyBucket.id,
              transactionType:
                currentPeriod.periodIndex === 0
                  ? AllowanceTransactionType.GRANT
                  : AllowanceTransactionType.MONTHLY_RENEWAL,
              delta: config.monthlyFreeAllowanceCount,
              idempotencyKey: monthlyKey,
              reason:
                currentPeriod.periodIndex === 0
                  ? 'Initial registration monthly free allowance'
                  : `Monthly free allowance anniversary renewal (period ${currentPeriod.periodIndex})`,
            },
          });

          if (currentPeriod.periodIndex > 0) {
            const renewMessages = getBotMessages(user.preferredLanguage);
            const notif = await notificationService.createPendingNotification(tx, {
              userId,
              telegramId: user.telegramId,
              type: NotificationType.MONTHLY_ALLOWANCE_RENEWAL,
              title: renewMessages.notifMonthlyRenewalTitle,
              message: renewMessages.notifMonthlyRenewalBody(
                config.monthlyFreeAllowanceCount,
                currentPeriod.periodEnd.toISOString().slice(0, 10),
              ),
              idempotencyKey: `notif:monthly:${user.id}:${currentPeriod.periodIndex}`,
              metadata: {
                periodIndex: currentPeriod.periodIndex,
                amount: config.monthlyFreeAllowanceCount,
                periodEnd: currentPeriod.periodEnd.toISOString(),
              },
            });
            if (notif) notifications.push(notif);
          }
        }
      }
    }

    return notifications;
  },

  /**
   * Computes current user balances after syncing renewals & expirations.
   */
  async getUserBalanceSummary(
    userId: string,
    now: Date = new Date(),
  ): Promise<AllowanceBalanceSummaryDto> {
    const result = await prisma.$transaction(async (tx) => {
      const notifications = await this.syncUserAllowancesInTx(tx, userId, now);
      const summary = await this.buildBalanceSummaryInTx(tx, userId, now);
      return { summary, notifications };
    });

    await notificationService.deliverNotifications(result.notifications, now);
    return result.summary;
  },

  async buildBalanceSummaryInTx(
    db: DbClient,
    userId: string,
    now: Date = new Date(),
  ): Promise<AllowanceBalanceSummaryDto> {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!user) {
      throw new AppError('User not found', 404);
    }

    const activeBuckets = await db.allowanceBucket.findMany({
      where: {
        userId,
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      include: {
        userPackage: {
          include: {
            package: {
              select: {
                id: true,
                code: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: [{ expiresAt: 'asc' }, { createdAt: 'asc' }],
    });

    let welcomeRemaining = 0;
    let monthlyRemaining = 0;
    let monthlyPeriodStart: Date | null = null;
    let monthlyPeriodEnd: Date | null = null;
    let paidPackagesRemaining = 0;
    let adminAdjustmentRemaining = 0;
    const paidPackages: PaidPackageBalanceItem[] = [];

    for (const bucket of activeBuckets) {
      switch (bucket.allowanceType) {
        case AllowanceType.WELCOME:
          welcomeRemaining += bucket.remainingAmount;
          break;
        case AllowanceType.MONTHLY_FREE:
          monthlyRemaining += bucket.remainingAmount;
          if (!monthlyPeriodStart || (bucket.periodStart && bucket.periodStart > monthlyPeriodStart)) {
            monthlyPeriodStart = bucket.periodStart;
            monthlyPeriodEnd = bucket.periodEnd ?? bucket.expiresAt;
          }
          break;
        case AllowanceType.PAID_PACKAGE:
          paidPackagesRemaining += bucket.remainingAmount;
          if (bucket.userPackage) {
            paidPackages.push({
              userPackageId: bucket.userPackage.id,
              bucketId: bucket.id,
              packageId: bucket.userPackage.packageId,
              packageCode: bucket.userPackage.package.code,
              packageName: bucket.userPackage.package.name,
              status: bucket.userPackage.status,
              initialAmount: bucket.initialAmount,
              remainingAmount: bucket.remainingAmount,
              activatedAt: bucket.userPackage.activatedAt,
              expiresAt: bucket.expiresAt,
            });
          }
          break;
        case AllowanceType.ADMIN_ADJUSTMENT:
          adminAdjustmentRemaining += bucket.remainingAmount;
          break;
      }
    }

    const totalRemaining =
      welcomeRemaining +
      monthlyRemaining +
      paidPackagesRemaining +
      adminAdjustmentRemaining;

    return {
      userId,
      welcomeRemaining,
      monthlyRemaining,
      monthlyPeriodStart,
      monthlyPeriodEnd,
      paidPackagesRemaining,
      adminAdjustmentRemaining,
      totalRemaining,
      paidPackages,
    };
  },

  /**
   * Consumes 1 assessment allowance inside an active transaction strictly following:
   * 1. Welcome allowance
   * 2. Monthly free allowance
   * 3. Paid packages sorted by earliest expiry date
   * 4. Admin adjustments
   */
  async consumeAllowanceForAssessmentInTx(
    tx: Prisma.TransactionClient,
    params: {
      userId: string;
      telegramId: bigint;
      assessmentId: string;
      invitationId: string;
      now?: Date;
    },
  ): Promise<{
    consumedBucketId: string;
    allowanceType: AllowanceType;
    remainingTotalAfter: number;
    notifications: QueuedNotificationRecord[];
  }> {
    const now = params.now ?? new Date();
    const notifications = await this.syncUserAllowancesInTx(
      tx,
      params.userId,
      now,
    );

    const deductKey = `deduct:${params.assessmentId}`;
    const existingDeduct = await tx.allowanceTransaction.findUnique({
      where: { idempotencyKey: deductKey },
      include: { bucket: true },
    });

    if (existingDeduct) {
      const summaryAfter = await this.buildBalanceSummaryInTx(tx, params.userId, now);
      return {
        consumedBucketId: existingDeduct.bucketId,
        allowanceType: existingDeduct.bucket.allowanceType,
        remainingTotalAfter: summaryAfter.totalRemaining,
        notifications,
      };
    }

    const candidateBuckets = await tx.allowanceBucket.findMany({
      where: {
        userId: params.userId,
        isActive: true,
        remainingAmount: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      include: {
        userPackage: true,
      },
    });

    const sortedCandidates = sortBucketsByConsumptionPriority(candidateBuckets);

    let selectedBucket: (typeof sortedCandidates)[number] | null = null;

    for (const candidate of sortedCandidates) {
      // Atomic conditional update prevents concurrent negative balances.
      const updated = await tx.allowanceBucket.updateMany({
        where: {
          id: candidate.id,
          isActive: true,
          remainingAmount: { gte: 1 },
        },
        data: {
          remainingAmount: { decrement: 1 },
        },
      });

      if (updated.count === 1) {
        selectedBucket = candidate;
        break;
      }
    }

    if (!selectedBucket) {
      throw new AppError(
        'Insufficient assessment allowance. Please purchase a package with /plans or /buy.',
        402,
        { code: 'INSUFFICIENT_ALLOWANCE' },
      );
    }

    const updatedBucket = await tx.allowanceBucket.findUnique({
      where: { id: selectedBucket.id },
      include: { userPackage: true },
    });

    if (
      updatedBucket &&
      updatedBucket.remainingAmount === 0 &&
      updatedBucket.allowanceType === AllowanceType.PAID_PACKAGE &&
      updatedBucket.userPackageId
    ) {
      await tx.allowanceBucket.update({
        where: { id: updatedBucket.id },
        data: { isActive: false },
      });
      await tx.userPackage.update({
        where: { id: updatedBucket.userPackageId },
        data: { status: UserPackageStatus.EXHAUSTED },
      });
    }

    await tx.allowanceTransaction.create({
      data: {
        userId: params.userId,
        bucketId: selectedBucket.id,
        transactionType: AllowanceTransactionType.DEDUCTION,
        delta: -1,
        assessmentId: params.assessmentId,
        invitationId: params.invitationId,
        idempotencyKey: deductKey,
        reason: `Consumed 1 ${selectedBucket.allowanceType} allowance for assessment invitation`,
      },
    });

    const config = await this.getAllowanceConfig(tx);
    const summaryAfter = await this.buildBalanceSummaryInTx(tx, params.userId, now);
    const callerUserRow = await tx.user.findUnique({
      where: { id: params.userId },
      select: { preferredLanguage: true },
    });
    const callerMessages = getBotMessages(
      callerUserRow?.preferredLanguage ?? Language.ENGLISH,
    );

    const deductNotif = await notificationService.createPendingNotification(tx, {
      userId: params.userId,
      telegramId: params.telegramId,
      type: NotificationType.ALLOWANCE_DEDUCTION,
      title: callerMessages.notifAllowanceUsedTitle,
      message: callerMessages.notifAllowanceUsedBody(
        selectedBucket.allowanceType,
        summaryAfter.totalRemaining,
      ),
      idempotencyKey: `notif:deduct:${params.assessmentId}`,
      metadata: {
        assessmentId: params.assessmentId,
        invitationId: params.invitationId,
        allowanceType: selectedBucket.allowanceType,
        remainingTotalAfter: summaryAfter.totalRemaining,
      },
    });
    if (deductNotif) notifications.push(deductNotif);

    if (summaryAfter.totalRemaining <= config.lowBalanceThreshold) {
      const lowNotif = await notificationService.createPendingNotification(tx, {
        userId: params.userId,
        telegramId: params.telegramId,
        type: NotificationType.LOW_ALLOWANCE_BALANCE,
        title: callerMessages.notifLowBalanceTitle,
        message: callerMessages.notifLowBalanceBody(summaryAfter.totalRemaining),
        idempotencyKey: `notif:low-balance:${params.assessmentId}`,
        metadata: {
          remainingTotalAfter: summaryAfter.totalRemaining,
          threshold: config.lowBalanceThreshold,
        },
      });
      if (lowNotif) notifications.push(lowNotif);
    }

    return {
      consumedBucketId: selectedBucket.id,
      allowanceType: selectedBucket.allowanceType,
      remainingTotalAfter: summaryAfter.totalRemaining,
      notifications,
    };
  },

  /**
   * Idempotently refunds the creator's consumed allowance ONLY when the assessment
   * has never been accepted or completed (declined, revoked, or expired pre-acceptance).
   */
  async refundAllowanceForAssessmentInTx(
    tx: Prisma.TransactionClient,
    params: {
      assessmentId: string;
      invitationId?: string;
      reason: string;
      now?: Date;
    },
  ): Promise<{ refunded: boolean; bucketId?: string }> {
    const now = params.now ?? new Date();
    const deductKey = `deduct:${params.assessmentId}`;
    const refundKey = `refund:${params.assessmentId}`;

    const deduction = await tx.allowanceTransaction.findUnique({
      where: { idempotencyKey: deductKey },
      include: { bucket: true },
    });

    if (!deduction) {
      return { refunded: false };
    }

    const existingRefund = await tx.allowanceTransaction.findUnique({
      where: { idempotencyKey: refundKey },
      select: { id: true },
    });
    if (existingRefund) {
      return { refunded: false };
    }

    const assessment = await tx.assessment.findUnique({
      where: { id: params.assessmentId },
      select: { id: true, status: true },
    });

    if (
      !assessment ||
      assessment.status === AssessmentStatus.ACTIVE ||
      assessment.status === AssessmentStatus.COMPLETED
    ) {
      return { refunded: false };
    }

    const acceptedInvitation = await tx.invitation.findFirst({
      where: {
        assessmentId: params.assessmentId,
        status: InvitationStatus.ACCEPTED,
      },
      select: { id: true },
    });
    if (acceptedInvitation) {
      return { refunded: false };
    }

    const originalBucket = deduction.bucket;
    const isOriginalBucketStillValid =
      !originalBucket.expiresAt || originalBucket.expiresAt.getTime() > now.getTime();

    if (!isOriginalBucketStillValid) {
      // Never convert expired monthly or paid-package buckets into non-expiring credits.
      return { refunded: false };
    }

    const targetBucketId = originalBucket.id;

    await tx.allowanceBucket.update({
      where: { id: originalBucket.id },
      data: {
        remainingAmount: { increment: 1 },
        isActive: true,
      },
    });

    if (
      originalBucket.allowanceType === AllowanceType.PAID_PACKAGE &&
      originalBucket.userPackageId
    ) {
      await tx.userPackage.updateMany({
        where: {
          id: originalBucket.userPackageId,
          status: UserPackageStatus.EXHAUSTED,
        },
        data: { status: UserPackageStatus.ACTIVE },
      });
    }

    await tx.allowanceTransaction.create({
      data: {
        userId: deduction.userId,
        bucketId: targetBucketId,
        transactionType: AllowanceTransactionType.REFUND,
        delta: 1,
        assessmentId: params.assessmentId,
        invitationId: params.invitationId ?? deduction.invitationId,
        idempotencyKey: refundKey,
        reason: params.reason,
      },
    });

    return { refunded: true, bucketId: targetBucketId };
  },

  /**
   * Manually adjusts a user's allowance balance (SUPER_ADMIN only, audited, non-negative).
   */
  async adjustUserAllowance(
    actor: AuthenticatedAdmin,
    input: AdjustAllowanceInput,
    ipAddress?: string,
  ): Promise<{
    balanceSummary: AllowanceBalanceSummaryDto;
    transactions: AllowanceTransactionDto[];
  }> {
    assertSuperAdmin(actor);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: { id: true },
      });
      if (!user) {
        throw new AppError('Target user not found', 404);
      }

      const notifications = await this.syncUserAllowancesInTx(tx, input.userId, now);
      const createdTxs: AllowanceTransactionDto[] = [];

      if (input.delta > 0) {
        const targetType =
          input.allowanceType && input.allowanceType !== AllowanceType.PAID_PACKAGE
            ? input.allowanceType
            : AllowanceType.ADMIN_ADJUSTMENT;

        let targetBucket =
          targetType === AllowanceType.WELCOME ||
          targetType === AllowanceType.MONTHLY_FREE
            ? await tx.allowanceBucket.findFirst({
                where: {
                  userId: input.userId,
                  allowanceType: targetType,
                  isActive: true,
                  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
                },
                orderBy: { createdAt: 'desc' },
              })
            : null;

        if (targetBucket) {
          targetBucket = await tx.allowanceBucket.update({
            where: { id: targetBucket.id },
            data: {
              remainingAmount: { increment: input.delta },
            },
          });
        } else {
          const period =
            targetType === AllowanceType.MONTHLY_FREE
              ? getMonthlyPeriodForDate(
                  (
                    await tx.user.findUniqueOrThrow({
                      where: { id: input.userId },
                      select: { createdAt: true },
                    })
                  ).createdAt,
                  now,
                )
              : null;

          targetBucket = await tx.allowanceBucket.create({
            data: {
              userId: input.userId,
              allowanceType: targetType,
              ...(period
                ? {
                    periodStart: period.periodStart,
                    periodEnd: period.periodEnd,
                    expiresAt: period.periodEnd,
                  }
                : {}),
              initialAmount: input.delta,
              remainingAmount: input.delta,
              isActive: true,
            },
          });
        }

        const txRow = await tx.allowanceTransaction.create({
          data: {
            userId: input.userId,
            bucketId: targetBucket.id,
            transactionType: AllowanceTransactionType.ADMIN_ADJUSTMENT,
            delta: input.delta,
            adminUserId: actor.id,
            reason: input.reason,
          },
        });
        createdTxs.push(mapTransactionDto(txRow));
      } else {
        let remainingToDeduct = Math.abs(input.delta);

        const activeBuckets = await tx.allowanceBucket.findMany({
          where: {
            userId: input.userId,
            isActive: true,
            remainingAmount: { gt: 0 },
            ...(input.allowanceType ? { allowanceType: input.allowanceType } : {}),
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        });

        const availableTotal = activeBuckets.reduce(
          (sum, b) => sum + b.remainingAmount,
          0,
        );
        if (availableTotal < remainingToDeduct) {
          throw new AppError(
            `Adjustment would cause a negative allowance balance (available: ${availableTotal}, requested deduction: ${remainingToDeduct})`,
            409,
          );
        }

        const ordered = sortBucketsByConsumptionPriority(activeBuckets);
        for (const bucket of ordered) {
          if (remainingToDeduct <= 0) break;
          const take = Math.min(bucket.remainingAmount, remainingToDeduct);
          const updated = await tx.allowanceBucket.updateMany({
            where: {
              id: bucket.id,
              isActive: true,
              remainingAmount: { gte: take },
            },
            data: { remainingAmount: { decrement: take } },
          });

          if (updated.count !== 1) {
            throw new AppError(
              'Concurrent balance modification detected during adjustment',
              409,
            );
          }

          if (bucket.remainingAmount - take === 0 && bucket.userPackageId) {
            await tx.allowanceBucket.update({
              where: { id: bucket.id },
              data: { isActive: false },
            });
            await tx.userPackage.update({
              where: { id: bucket.userPackageId },
              data: { status: UserPackageStatus.EXHAUSTED },
            });
          }

          const txRow = await tx.allowanceTransaction.create({
            data: {
              userId: input.userId,
              bucketId: bucket.id,
              transactionType: AllowanceTransactionType.ADMIN_ADJUSTMENT,
              delta: -take,
              adminUserId: actor.id,
              reason: input.reason,
            },
          });
          createdTxs.push(mapTransactionDto(txRow));
          remainingToDeduct -= take;
        }
      }

      const balanceSummary = await this.buildBalanceSummaryInTx(
        tx,
        input.userId,
        now,
      );

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ALLOWANCE_ADJUSTED',
          entityType: 'User',
          entityId: input.userId,
          ipAddress: ipAddress ?? null,
          metadata: {
            delta: input.delta,
            reason: input.reason,
            allowanceType: input.allowanceType ?? AllowanceType.ADMIN_ADJUSTMENT,
            totalRemainingAfter: balanceSummary.totalRemaining,
          },
        },
      });

      return { balanceSummary, transactions: createdTxs, notifications };
    });

    await notificationService.deliverNotifications(result.notifications, now);
    return {
      balanceSummary: result.balanceSummary,
      transactions: result.transactions,
    };
  },

  /**
   * Executes idempotent monthly anniversary renewal and package expiration sweep
   * for a specific user or all active users (SUPER_ADMIN).
   */
  async renewDueMonthlyAllowances(
    actor: AuthenticatedAdmin,
    targetUserId?: string,
    now: Date = new Date(),
  ): Promise<{ processedUsers: number; notificationsSent: number }> {
    assertSuperAdmin(actor);

    const users = targetUserId
      ? await prisma.user.findMany({
          where: { id: targetUserId },
          select: { id: true },
        })
      : await prisma.user.findMany({
          where: { accountStatus: 'ACTIVE' },
          select: { id: true },
        });

    if (targetUserId && users.length === 0) {
      throw new AppError('Target user not found', 404);
    }

    const allNotifications: QueuedNotificationRecord[] = [];
    for (const u of users) {
      const batch = await prisma.$transaction((tx) =>
        this.syncUserAllowancesInTx(tx, u.id, now),
      );
      allNotifications.push(...batch);
    }

    await notificationService.deliverNotifications(allNotifications, now);
    return {
      processedUsers: users.length,
      notificationsSent: allNotifications.length,
    };
  },

  async getUserHistory(
    userId: string,
    now: Date = new Date(),
  ): Promise<UserHistoryDto> {
    const syncResult = await prisma.$transaction(async (tx) => {
      const notifications = await this.syncUserAllowancesInTx(tx, userId, now);
      const balances = await this.buildBalanceSummaryInTx(tx, userId, now);
      return { balances, notifications };
    });

    await notificationService.deliverNotifications(syncResult.notifications, now);

    const [
      transactions,
      userPackages,
      purchases,
      submissions,
      duplicateFlags,
      userNotifications,
    ] = await Promise.all([
      prisma.allowanceTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.userPackage.findMany({
        where: { userId },
        include: {
          package: { select: { id: true, code: true, name: true } },
          allowanceBucket: { select: { id: true, remainingAmount: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.purchase.findMany({
        where: { userId },
        include: { package: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.paymentSubmission.findMany({
        where: { submittedByUserId: userId },
        include: {
          paymentMethod: { select: { name: true } },
          purchase: { select: { purchaseReference: true } },
        },
        orderBy: { submittedAt: 'desc' },
        take: 50,
      }),
      prisma.duplicatePaymentFlag.findMany({
        where: { flaggedByUserId: userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return {
      balances: syncResult.balances,
      allowanceTransactions: transactions.map(mapTransactionDto),
      userPackages: userPackages.map((up) => ({
        userPackageId: up.id,
        bucketId: up.allowanceBucket?.id ?? '',
        packageId: up.packageId,
        packageCode: up.package.code,
        packageName: up.package.name,
        status: up.status,
        initialAmount: up.initialCredits,
        remainingAmount: up.allowanceBucket?.remainingAmount ?? 0,
        activatedAt: up.activatedAt,
        expiresAt: up.expiresAt,
      })),
      purchases: purchases.map((p) => ({
        id: p.id,
        purchaseReference: p.purchaseReference,
        packageId: p.packageId,
        packageName: p.package.name,
        amountEtb: p.amountEtb.toString(),
        currency: p.currency,
        status: p.status,
        approvedAt: p.approvedAt,
        createdAt: p.createdAt,
      })),
      paymentSubmissions: submissions.map((s) => ({
        id: s.id,
        purchaseId: s.purchaseId,
        purchaseReference: s.purchase?.purchaseReference ?? s.purchaseId,
        paymentMethodId: s.paymentMethodId,
        paymentMethodName: s.paymentMethod.name,
        transactionId: s.transactionId,
        amountPaidEtb: s.amountPaidEtb.toString(),
        status: s.status,
        rejectionReason: s.rejectionReason,
        isDuplicateFlagged: s.isDuplicateFlagged,
        duplicateFlagReason: s.duplicateFlagReason,
        submittedAt: s.submittedAt,
        reviewedAt: s.reviewedAt,
      })),
      duplicateFlags: duplicateFlags.map((df) => ({
        id: df.id,
        purchaseId: df.purchaseId,
        submittedTransactionId: df.submittedTransactionId,
        status: df.status,
        flagReason: df.flagReason,
        createdAt: df.createdAt,
      })),
      notifications: userNotifications.map((n) => ({
        id: n.id,
        type: n.type,
        status: n.status,
        title: n.title,
        message: n.message,
        sentAt: n.sentAt,
        createdAt: n.createdAt,
      })),
    };
  },
};
