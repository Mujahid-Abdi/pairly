import crypto from 'node:crypto';
import {
  AdminRoleCode,
  AllowanceTransactionType,
  AllowanceType,
  NotificationType,
  Prisma,
  PurchaseStatus,
  UserPackageStatus,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { allowanceService } from '../allowances/allowance.service';
import type { PaidPackageBalanceItem } from '../allowances/allowance.types';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import { notificationService } from '../notifications/notification.service';
import type {
  AdminUserPackagePurchaseView,
  CreatePackageInput,
  ManualAssignPackageInput,
  PackageDto,
  UpdatePackageInput,
} from './package.types';

function assertSuperAdmin(actor: AuthenticatedAdmin): void {
  if (!actor.isActive || actor.role !== AdminRoleCode.SUPER_ADMIN) {
    throw new AppError(
      'Only SUPER_ADMIN can manage or manually assign packages',
      403,
    );
  }
}

function assertAdminReadAccess(actor: AuthenticatedAdmin): void {
  const allowed =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.ADMIN_READ) ||
      actor.permissions.includes(ADMIN_PERMISSIONS.PAYMENTS_VERIFY));
  if (!allowed) {
    throw new AppError('Insufficient permissions to view package records', 403);
  }
}

function mapPackageDto(pkg: {
  id: string;
  code: string;
  name: string;
  description: string | null;
  assessmentCredits: number;
  priceEtb: Prisma.Decimal;
  validityDays: number | null;
  isActive: boolean;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
}): PackageDto {
  return {
    id: pkg.id,
    code: pkg.code,
    name: pkg.name,
    description: pkg.description,
    assessmentCredits: pkg.assessmentCredits,
    priceEtb: pkg.priceEtb.toFixed(2),
    currency: 'ETB',
    validityDays: pkg.validityDays,
    isActive: pkg.isActive,
    displayOrder: pkg.displayOrder,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
  };
}

function computeExpiryDate(
  activatedAt: Date,
  validityDays: number | null,
): Date | null {
  if (!validityDays) {
    return null;
  }
  return new Date(activatedAt.getTime() + validityDays * 24 * 60 * 60 * 1000);
}

export const packageService = {
  async listActivePackages(): Promise<PackageDto[]> {
    const packages = await prisma.package.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: 'asc' }, { priceEtb: 'asc' }, { createdAt: 'asc' }],
    });
    return packages.map(mapPackageDto);
  },

  async listAllPackagesAdmin(actor: AuthenticatedAdmin): Promise<PackageDto[]> {
    assertAdminReadAccess(actor);
    const packages = await prisma.package.findMany({
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
    });
    return packages.map(mapPackageDto);
  },

  async createPackage(
    actor: AuthenticatedAdmin,
    input: CreatePackageInput,
    ipAddress?: string,
  ): Promise<PackageDto> {
    assertSuperAdmin(actor);
    const normalizedCode = input.code.trim().toUpperCase();

    return prisma.$transaction(async (tx) => {
      const existing = await tx.package.findUnique({
        where: { code: normalizedCode },
        select: { id: true },
      });
      if (existing) {
        throw new AppError(
          `Package code ${normalizedCode} already exists`,
          409,
        );
      }

      const created = await tx.package.create({
        data: {
          code: normalizedCode,
          name: input.name.trim(),
          description: input.description ?? null,
          assessmentCredits: input.assessmentCredits,
          priceEtb: new Prisma.Decimal(input.priceEtb.toFixed(2)),
          validityDays: input.validityDays ?? null,
          isActive: input.isActive ?? true,
          displayOrder: input.displayOrder ?? 0,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PACKAGE_CREATED',
          entityType: 'Package',
          entityId: created.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            code: created.code,
            name: created.name,
            assessmentCredits: created.assessmentCredits,
            priceEtb: created.priceEtb.toFixed(2),
            validityDays: created.validityDays,
            isActive: created.isActive,
          },
        },
      });

      return mapPackageDto(created);
    });
  },

  /**
   * Updates package catalog attributes. Existing UserPackages, Purchases, and
   * AllowanceBuckets retain their already-activated snapshot credits, pricing, and expiry.
   */
  async updatePackage(
    actor: AuthenticatedAdmin,
    packageId: string,
    input: UpdatePackageInput,
    ipAddress?: string,
  ): Promise<PackageDto> {
    assertSuperAdmin(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.package.findUnique({
        where: { id: packageId },
      });
      if (!existing) {
        throw new AppError('Package not found', 404);
      }

      const updated = await tx.package.update({
        where: { id: packageId },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.assessmentCredits !== undefined
            ? { assessmentCredits: input.assessmentCredits }
            : {}),
          ...(input.priceEtb !== undefined
            ? { priceEtb: new Prisma.Decimal(input.priceEtb.toFixed(2)) }
            : {}),
          ...(input.validityDays !== undefined
            ? { validityDays: input.validityDays }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.displayOrder !== undefined
            ? { displayOrder: input.displayOrder }
            : {}),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PACKAGE_UPDATED',
          entityType: 'Package',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            before: {
              name: existing.name,
              assessmentCredits: existing.assessmentCredits,
              priceEtb: existing.priceEtb.toFixed(2),
              validityDays: existing.validityDays,
              isActive: existing.isActive,
            },
            after: {
              name: updated.name,
              assessmentCredits: updated.assessmentCredits,
              priceEtb: updated.priceEtb.toFixed(2),
              validityDays: updated.validityDays,
              isActive: updated.isActive,
            },
          },
        },
      });

      return mapPackageDto(updated);
    });
  },

  async setPackageActiveStatus(
    actor: AuthenticatedAdmin,
    packageId: string,
    isActive: boolean,
    ipAddress?: string,
  ): Promise<PackageDto> {
    return this.updatePackage(actor, packageId, { isActive }, ipAddress);
  },

  async getParticipantPackages(
    userId: string,
    now: Date = new Date(),
  ): Promise<PaidPackageBalanceItem[]> {
    const summary = await allowanceService.getUserBalanceSummary(userId, now);
    return summary.paidPackages;
  },

  async listAdminPackagePurchases(
    actor: AuthenticatedAdmin,
  ): Promise<AdminUserPackagePurchaseView[]> {
    assertAdminReadAccess(actor);

    const rows = await prisma.userPackage.findMany({
      include: {
        user: { select: { id: true, displayName: true, telegramId: true } },
        package: { select: { id: true, code: true, name: true } },
        purchase: {
          select: {
            purchaseReference: true,
            amountEtb: true,
            currency: true,
            status: true,
          },
        },
        allowanceBucket: { select: { remainingAmount: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    return rows.map((up) => ({
      id: up.id,
      userPackageId: up.id,
      userId: up.userId,
      userDisplayName: up.user.displayName,
      userTelegramId: up.user.telegramId.toString(),
      packageId: up.packageId,
      packageCode: up.package.code,
      packageName: up.package.name,
      purchaseReference: up.purchase.purchaseReference,
      amountEtb: up.purchase.amountEtb.toFixed(2),
      currency: up.purchase.currency,
      purchaseStatus: up.purchase.status,
      userPackageStatus: up.status,
      initialCredits: up.initialCredits,
      remainingCredits: up.allowanceBucket?.remainingAmount ?? 0,
      activatedAt: up.activatedAt,
      expiresAt: up.expiresAt,
      createdAt: up.createdAt,
    }));
  },

  /**
   * Manually assigns a package to a user (SUPER_ADMIN only, audited, reason mandatory).
   */
  async manuallyAssignPackage(
    actor: AuthenticatedAdmin,
    input: ManualAssignPackageInput,
    ipAddress?: string,
  ): Promise<{
    userPackageId: string;
    bucketId: string;
    purchaseReference: string;
    activatedAt: Date;
    expiresAt: Date | null;
    initialCredits: number;
  }> {
    assertSuperAdmin(actor);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const [user, pkg] = await Promise.all([
        tx.user.findUnique({
          where: { id: input.userId },
          select: { id: true, telegramId: true, accountStatus: true },
        }),
        tx.package.findUnique({ where: { id: input.packageId } }),
      ]);

      if (!user) {
        throw new AppError('Target user not found', 404);
      }
      if (user.accountStatus !== 'ACTIVE') {
        throw new AppError('Cannot assign package to an inactive user', 409);
      }
      if (!pkg) {
        throw new AppError('Package not found', 404);
      }

      const reference = `ADM-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const expiresAt = computeExpiryDate(now, pkg.validityDays);

      const purchase = await tx.purchase.create({
        data: {
          userId: user.id,
          packageId: pkg.id,
          purchaseReference: reference,
          amountEtb: new Prisma.Decimal('0.00'),
          currency: 'ETB',
          status: PurchaseStatus.APPROVED,
          approvedAt: now,
          approvedByAdminId: actor.id,
        },
      });

      const userPackage = await tx.userPackage.create({
        data: {
          userId: user.id,
          packageId: pkg.id,
          purchaseId: purchase.id,
          initialCredits: pkg.assessmentCredits,
          status: UserPackageStatus.ACTIVE,
          purchasedAt: now,
          activatedAt: now,
          expiresAt,
        },
      });

      const bucket = await tx.allowanceBucket.create({
        data: {
          userId: user.id,
          allowanceType: AllowanceType.PAID_PACKAGE,
          userPackageId: userPackage.id,
          expiresAt,
          initialAmount: pkg.assessmentCredits,
          remainingAmount: pkg.assessmentCredits,
          isActive: true,
        },
      });

      await tx.allowanceTransaction.create({
        data: {
          userId: user.id,
          bucketId: bucket.id,
          transactionType: AllowanceTransactionType.GRANT,
          delta: pkg.assessmentCredits,
          adminUserId: actor.id,
          idempotencyKey: `pkg-grant:${userPackage.id}`,
          reason: `Manual Super Admin package assignment (${pkg.code}): ${input.reason}`,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PACKAGE_MANUALLY_ASSIGNED',
          entityType: 'UserPackage',
          entityId: userPackage.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            userId: user.id,
            packageId: pkg.id,
            packageCode: pkg.code,
            initialCredits: pkg.assessmentCredits,
            expiresAt: expiresAt ? expiresAt.toISOString() : null,
            reason: input.reason,
            purchaseReference: reference,
          },
        },
      });

      const notif = await notificationService.createPendingNotification(tx, {
        userId: user.id,
        telegramId: user.telegramId,
        type: NotificationType.PACKAGE_ACTIVATED,
        title: 'Package Activated',
        message: `Package ${pkg.name} (${pkg.assessmentCredits} assessment credits) has been activated on your account.${expiresAt ? ` Expires on ${expiresAt.toISOString().slice(0, 10)}.` : ''}`,
        idempotencyKey: `notif:pkg-active:${userPackage.id}`,
        metadata: {
          userPackageId: userPackage.id,
          packageId: pkg.id,
          credits: pkg.assessmentCredits,
        },
      });

      return {
        userPackageId: userPackage.id,
        bucketId: bucket.id,
        purchaseReference: reference,
        activatedAt: now,
        expiresAt,
        initialCredits: pkg.assessmentCredits,
        notifications: notif ? [notif] : [],
      };
    });

    await notificationService.deliverNotifications(result.notifications, now);
    return {
      userPackageId: result.userPackageId,
      bucketId: result.bucketId,
      purchaseReference: result.purchaseReference,
      activatedAt: result.activatedAt,
      expiresAt: result.expiresAt,
      initialCredits: result.initialCredits,
    };
  },
};
