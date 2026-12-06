import {
  AdminRoleCode,
  AnonymousReportRequestStatus,
  Prisma,
  SystemSettingKey,
} from '@prisma/client';
import { sendTelegramNotification } from '../../bot/notifications';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import { ANONYMOUS_REPORT_DISCLAIMER } from '../assessments/assessment.scoring.service';

export interface AnonymousReportConfig {
  publishingEnabled: boolean;
  allowedFormats: Array<'SUMMARY' | 'PAIRWISE_ONLY'>;
  includePairwiseScore: boolean;
  includeAverageScore: boolean;
}

const DEFAULT_ANONYMOUS_CONFIG: AnonymousReportConfig = {
  publishingEnabled: true,
  allowedFormats: ['SUMMARY', 'PAIRWISE_ONLY'],
  includePairwiseScore: true,
  includeAverageScore: true,
};

function assertReportsAccess(actor: AuthenticatedAdmin): void {
  const allowed =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.REPORTS_MANAGE));
  if (!allowed) {
    throw new AppError(
      'Insufficient permissions to manage anonymous reports',
      403,
    );
  }
}

export const anonymousReportService = {
  async getConfig(): Promise<AnonymousReportConfig> {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: SystemSettingKey.ANONYMOUS_REPORT_CONFIG },
    });
    if (!setting || !setting.value || typeof setting.value !== 'object') {
      return { ...DEFAULT_ANONYMOUS_CONFIG };
    }
    const v = setting.value as Record<string, unknown>;
    return {
      publishingEnabled:
        typeof v.publishingEnabled === 'boolean'
          ? v.publishingEnabled
          : DEFAULT_ANONYMOUS_CONFIG.publishingEnabled,
      allowedFormats: Array.isArray(v.allowedFormats)
        ? (v.allowedFormats.filter(
            (f) => f === 'SUMMARY' || f === 'PAIRWISE_ONLY',
          ) as Array<'SUMMARY' | 'PAIRWISE_ONLY'>)
        : DEFAULT_ANONYMOUS_CONFIG.allowedFormats,
      includePairwiseScore:
        typeof v.includePairwiseScore === 'boolean'
          ? v.includePairwiseScore
          : true,
      includeAverageScore:
        typeof v.includeAverageScore === 'boolean'
          ? v.includeAverageScore
          : true,
    };
  },

  async updateConfig(
    actor: AuthenticatedAdmin,
    input: AnonymousReportConfig,
    ipAddress?: string,
  ): Promise<AnonymousReportConfig> {
    assertReportsAccess(actor);

    return prisma.$transaction(async (tx) => {
      const updated = await tx.systemSetting.upsert({
        where: { key: SystemSettingKey.ANONYMOUS_REPORT_CONFIG },
        update: {
          value: input as unknown as Prisma.InputJsonValue,
          updatedByAdminId: actor.id,
        },
        create: {
          key: SystemSettingKey.ANONYMOUS_REPORT_CONFIG,
          value: input as unknown as Prisma.InputJsonValue,
          description: 'Privacy and format configuration for anonymous channel reports',
          updatedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ANONYMOUS_REPORT_CONFIG_UPDATED',
          entityType: 'SystemSetting',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          metadata: input as unknown as Prisma.InputJsonValue,
        },
      });

      return input;
    });
  },

  async listChannels(actor: AuthenticatedAdmin) {
    assertReportsAccess(actor);
    const rows = await prisma.approvedTelegramChannel.findMany({
      orderBy: [{ isActive: 'desc' }, { approvedAt: 'desc' }],
    });
    return rows.map((c) => ({
      id: c.id,
      telegramChannelId: c.telegramChannelId.toString(),
      channelUsername: c.channelUsername,
      channelTitle: c.channelTitle,
      isActive: c.isActive,
      approvedAt: c.approvedAt,
      revokedAt: c.revokedAt,
    }));
  },

  async createChannel(
    actor: AuthenticatedAdmin,
    input: {
      telegramChannelId: string;
      channelUsername?: string | null;
      channelTitle: string;
    },
    ipAddress?: string,
  ) {
    assertReportsAccess(actor);
    let channelIdBigInt: bigint;
    try {
      channelIdBigInt = BigInt(input.telegramChannelId.trim());
    } catch {
      throw new AppError('telegramChannelId must be a valid integer ID', 400);
    }

    return prisma.$transaction(async (tx) => {
      const existing = await tx.approvedTelegramChannel.findUnique({
        where: { telegramChannelId: channelIdBigInt },
      });
      if (existing) {
        throw new AppError('This Telegram channel is already registered', 409);
      }

      const created = await tx.approvedTelegramChannel.create({
        data: {
          telegramChannelId: channelIdBigInt,
          channelUsername: input.channelUsername?.trim() || null,
          channelTitle: input.channelTitle.trim(),
          isActive: true,
          approvedByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'APPROVED_CHANNEL_ADDED',
          entityType: 'ApprovedTelegramChannel',
          entityId: created.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            channelTitle: created.channelTitle,
            telegramChannelId: created.telegramChannelId.toString(),
          },
        },
      });

      return {
        id: created.id,
        telegramChannelId: created.telegramChannelId.toString(),
        channelUsername: created.channelUsername,
        channelTitle: created.channelTitle,
        isActive: created.isActive,
        approvedAt: created.approvedAt,
        revokedAt: created.revokedAt,
      };
    });
  },

  async updateChannelStatus(
    actor: AuthenticatedAdmin,
    channelId: string,
    isActive: boolean,
    ipAddress?: string,
  ) {
    assertReportsAccess(actor);
    const now = new Date();

    return prisma.$transaction(async (tx) => {
      const existing = await tx.approvedTelegramChannel.findUnique({
        where: { id: channelId },
      });
      if (!existing) {
        throw new AppError('Approved Telegram channel not found', 404);
      }

      const updated = await tx.approvedTelegramChannel.update({
        where: { id: channelId },
        data: {
          isActive,
          revokedAt: isActive ? null : now,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: isActive ? 'APPROVED_CHANNEL_ENABLED' : 'APPROVED_CHANNEL_REVOKED',
          entityType: 'ApprovedTelegramChannel',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          metadata: { isActive },
        },
      });

      return {
        id: updated.id,
        telegramChannelId: updated.telegramChannelId.toString(),
        channelUsername: updated.channelUsername,
        channelTitle: updated.channelTitle,
        isActive: updated.isActive,
        approvedAt: updated.approvedAt,
        revokedAt: updated.revokedAt,
      };
    });
  },

  async listReportActivity(actor: AuthenticatedAdmin) {
    assertReportsAccess(actor);

    const [requests, publications] = await Promise.all([
      prisma.anonymousReportRequest.findMany({
        include: {
          channel: { select: { id: true, channelTitle: true } },
          assessment: {
            select: {
              id: true,
              result: {
                select: {
                  pairwiseCompatibilityScore: true,
                  averageIndividualScore: true,
                },
              },
            },
          },
          publication: { select: { id: true, publishedAt: true } },
        },
        orderBy: { requestedAt: 'desc' },
        take: 100,
      }),
      prisma.anonymousReportPublication.findMany({
        include: {
          channel: { select: { channelTitle: true } },
        },
        orderBy: { publishedAt: 'desc' },
        take: 100,
      }),
    ]);

    return {
      requests: requests.map((r) => ({
        id: r.id,
        assessmentId: r.assessmentId,
        channelId: r.channelId,
        channelTitle: r.channel.channelTitle,
        status: r.status,
        failureReason: r.failureReason,
        requestedAt: r.requestedAt,
        processedAt: r.processedAt,
        pairwiseCompatibilityScore: r.assessment.result
          ? Number(r.assessment.result.pairwiseCompatibilityScore)
          : null,
        averageIndividualScore: r.assessment.result
          ? Number(r.assessment.result.averageIndividualScore)
          : null,
      })),
      publications: publications.map((p) => ({
        id: p.id,
        requestId: p.requestId,
        channelId: p.channelId,
        channelTitle: p.channel.channelTitle,
        pairwiseCompatibilityScore: Number(p.pairwiseCompatibilityScore),
        averageIndividualScore: Number(p.averageIndividualScore),
        publishedAt: p.publishedAt,
      })),
    };
  },

  /**
   * Publishes a pending anonymous report request strictly containing summary scores
   * and disclaimers — never participant names, usernames, Telegram IDs, or answers.
   */
  async publishReportRequest(
    actor: AuthenticatedAdmin,
    requestId: string,
    ipAddress?: string,
  ) {
    assertReportsAccess(actor);
    const now = new Date();
    const config = await this.getConfig();
    if (!config.publishingEnabled) {
      throw new AppError(
        'Anonymous report publishing is currently disabled in configuration',
        409,
      );
    }

    const reqRecord = await prisma.anonymousReportRequest.findUnique({
      where: { id: requestId },
      include: {
        channel: true,
        assessment: { include: { result: true } },
      },
    });

    if (!reqRecord) {
      throw new AppError('Anonymous report request not found', 404);
    }
    if (reqRecord.status !== AnonymousReportRequestStatus.PENDING) {
      throw new AppError(
        `Report request is already ${reqRecord.status}`,
        409,
      );
    }
    if (!reqRecord.channel.isActive || reqRecord.channel.revokedAt !== null) {
      throw new AppError('Target Telegram channel is inactive or revoked', 409);
    }
    const result = reqRecord.assessment.result;
    if (!result) {
      throw new AppError('Assessment results are missing', 404);
    }

    if (result.pairwiseCompatibilityScore === null) {
      throw new AppError(
        'Anonymous compatibility reports are only supported for two-participant mutual assessments',
        409,
        { code: 'ANONYMOUS_REPORT_UNSUPPORTED_FOR_TYPE' },
      );
    }
    const pairwiseScore = result.pairwiseCompatibilityScore;

    const allowSummary = config.allowedFormats.includes('SUMMARY');
    const allowPairwiseOnly = config.allowedFormats.includes('PAIRWISE_ONLY');

    if (!allowSummary && !allowPairwiseOnly) {
      throw new AppError(
        'No anonymous report output format is enabled in configuration',
        409,
      );
    }

    const lines = ['Pairly Anonymous Compatibility Summary', ''];
    const includePairwise = config.includePairwiseScore;
    const includeAverage = allowSummary && config.includeAverageScore;

    if (!includePairwise && !includeAverage) {
      throw new AppError(
        'Anonymous report format settings exclude all score fields',
        409,
      );
    }

    if (includePairwise) {
      lines.push(
        `• Pairwise Compatibility Score: ${result.pairwiseCompatibilityScore.toFixed(2)}`,
      );
    }
    if (includeAverage) {
      lines.push(
        `• Average Individual Score: ${result.averageIndividualScore.toFixed(2)}`,
      );
    }
    lines.push('', ANONYMOUS_REPORT_DISCLAIMER);

    await sendTelegramNotification(reqRecord.channel.telegramChannelId, lines.join('\n'));

    return prisma.$transaction(async (tx) => {
      const claim = await tx.anonymousReportRequest.updateMany({
        where: { id: reqRecord.id, status: AnonymousReportRequestStatus.PENDING },
        data: {
          status: AnonymousReportRequestStatus.PUBLISHED,
          processedAt: now,
        },
      });
      if (claim.count !== 1) {
        throw new AppError('Report request was concurrently processed', 409);
      }

      const pub = await tx.anonymousReportPublication.create({
        data: {
          requestId: reqRecord.id,
          channelId: reqRecord.channelId,
          pairwiseCompatibilityScore: pairwiseScore,
          averageIndividualScore: result.averageIndividualScore,
          publishedAt: now,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ANONYMOUS_REPORT_PUBLISHED',
          entityType: 'AnonymousReportPublication',
          entityId: pub.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            requestId: reqRecord.id,
            channelId: reqRecord.channelId,
          },
        },
      });

      return {
        publicationId: pub.id,
        requestId: reqRecord.id,
        status: AnonymousReportRequestStatus.PUBLISHED,
        publishedAt: pub.publishedAt,
      };
    });
  },
};
