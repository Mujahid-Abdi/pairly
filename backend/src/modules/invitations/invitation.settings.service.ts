import { AdminRoleCode, Prisma, SystemSettingKey } from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';

type DbClient = Prisma.TransactionClient | typeof prisma;

function assertSettingsAdminAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.SETTINGS_MANAGE));

  if (!authorized) {
    throw new AppError(
      'Insufficient permissions to configure invitation settings',
      403,
    );
  }
}

export const invitationSettingsService = {
  /**
   * Returns administrator-configured invitation expiry duration in milliseconds.
   * Fails with 503 if not configured rather than inventing a fallback.
   */
  async getInvitationExpiryMs(db: DbClient = prisma): Promise<number> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.INVITATION_EXPIRY },
    });

    if (!setting) {
      throw new AppError(
        'Invitation expiry duration is not configured by administrators',
        503,
      );
    }

    let expiryMs: number | undefined;
    if (typeof setting.value === 'number' && Number.isFinite(setting.value)) {
      expiryMs = setting.value * 60 * 60 * 1000;
    } else if (setting.value && typeof setting.value === 'object') {
      const val = setting.value as Record<string, unknown>;
      if (typeof val.expiryHours === 'number' && Number.isFinite(val.expiryHours)) {
        expiryMs = val.expiryHours * 60 * 60 * 1000;
      } else if (
        typeof val.expiryMinutes === 'number' &&
        Number.isFinite(val.expiryMinutes)
      ) {
        expiryMs = val.expiryMinutes * 60 * 1000;
      }
    }

    if (expiryMs === undefined || expiryMs <= 0) {
      throw new AppError('Invitation expiry configuration is invalid', 503);
    }

    return expiryMs;
  },

  /**
   * Updates invitation expiry duration in hours (admin only, audited).
   */
  async updateInvitationExpiryHours(
    actor: AuthenticatedAdmin,
    expiryHours: number,
    ipAddress?: string,
  ): Promise<{ expiryHours: number }> {
    assertSettingsAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.INVITATION_EXPIRY },
        update: {
          value: { expiryHours },
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.INVITATION_EXPIRY,
          value: { expiryHours },
          description: 'Administrator-configured invitation expiration duration in hours',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'SYSTEM_SETTING_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          metadata: {
            key: SystemSettingKey.INVITATION_EXPIRY,
            expiryHours,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return { expiryHours };
    });
  },

  /**
   * Returns administrator-configured average answering time in seconds per question.
   * Fails with 503 if not configured.
   */
  async getAverageAnsweringSecondsPerQuestion(
    db: DbClient = prisma,
  ): Promise<number> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.AVERAGE_ANSWERING_TIME },
    });

    if (!setting) {
      throw new AppError(
        'Average answering time is not configured by administrators',
        503,
      );
    }

    let seconds: number | undefined;
    if (typeof setting.value === 'number' && Number.isFinite(setting.value)) {
      seconds = setting.value;
    } else if (setting.value && typeof setting.value === 'object') {
      const val = setting.value as Record<string, unknown>;
      if (
        typeof val.secondsPerQuestion === 'number' &&
        Number.isFinite(val.secondsPerQuestion)
      ) {
        seconds = val.secondsPerQuestion;
      } else if (
        typeof val.minutesPerQuestion === 'number' &&
        Number.isFinite(val.minutesPerQuestion)
      ) {
        seconds = val.minutesPerQuestion * 60;
      }
    }

    if (seconds === undefined || seconds <= 0) {
      throw new AppError('Average answering time configuration is invalid', 503);
    }

    return seconds;
  },

  /**
   * Updates average answering time in seconds per question (admin only, audited).
   */
  async updateAverageAnsweringTime(
    actor: AuthenticatedAdmin,
    secondsPerQuestion: number,
    ipAddress?: string,
  ): Promise<{ secondsPerQuestion: number }> {
    assertSettingsAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.AVERAGE_ANSWERING_TIME },
        update: {
          value: { secondsPerQuestion },
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.AVERAGE_ANSWERING_TIME,
          value: { secondsPerQuestion },
          description: 'Estimated average answering seconds per assessment question',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'SYSTEM_SETTING_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          metadata: {
            key: SystemSettingKey.AVERAGE_ANSWERING_TIME,
            secondsPerQuestion,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return { secondsPerQuestion };
    });
  },

  /**
   * Returns administrator-configured maximum personal message length for invitations.
   * Fails with 503 if missing.
   */
  async getMaxPersonalMessageLength(db: DbClient = prisma): Promise<number> {
    const setting = await db.systemSetting.findUnique({
      where: { key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH },
    });

    if (!setting) {
      throw new AppError(
        'Invitation maximum message length is not configured by administrators',
        503,
      );
    }

    let maxLength: number | undefined;
    if (typeof setting.value === 'number' && Number.isInteger(setting.value)) {
      maxLength = setting.value;
    } else if (
      setting.value &&
      typeof setting.value === 'object' &&
      typeof (setting.value as { maxLength?: unknown }).maxLength === 'number'
    ) {
      maxLength = (setting.value as { maxLength: number }).maxLength;
    }

    if (maxLength === undefined || !Number.isInteger(maxLength) || maxLength <= 0) {
      throw new AppError(
        'Invitation maximum message length configuration is invalid',
        503,
      );
    }

    return maxLength;
  },

  /**
   * Updates invitation maximum personal message length (admin only, audited).
   */
  async updateMaxPersonalMessageLength(
    actor: AuthenticatedAdmin,
    maxLength: number,
    ipAddress?: string,
  ): Promise<{ maxLength: number }> {
    assertSettingsAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH },
        update: {
          value: { maxLength },
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH,
          value: { maxLength },
          description: 'Maximum character length for optional invitation messages',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'SYSTEM_SETTING_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          metadata: {
            key: SystemSettingKey.INVITATION_MAX_MESSAGE_LENGTH,
            maxLength,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return { maxLength };
    });
  },
};
