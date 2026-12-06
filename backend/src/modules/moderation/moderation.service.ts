import {
  AccountStatus,
  AdminRoleCode,
  AssessmentStatus,
  CustomQuestionModerationStatus,
  InvitationStatus,
  Language,
  ModerationActionType,
  NotificationType,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  QuestionModerationDecision,
  ReportCategory,
  ReportStatus,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { getBotMessages } from '../../bot/i18n';
import { AppError } from '../../utils/AppError';
import { allowanceService } from '../allowances/allowance.service';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import {
  notificationService,
  type QueuedNotificationRecord,
} from '../notifications/notification.service';
import type {
  AdminCustomQuestionModerationDto,
  AdminUserReportDto,
  BlockedUserDto,
  ModerateUserAccountResult,
  ParticipantReportDto,
  ProhibitedTermDto,
} from './moderation.types';

type DbClient = Prisma.TransactionClient | typeof prisma;

const MAX_MODERATION_REGEX_LENGTH = 200;
const MAX_MODERATION_REGEX_QUANTIFIER = 50;
const MAX_MODERATION_TEXT_SCAN_LENGTH = 4000;

/**
 * Validates and compiles a moderation regex pattern while rejecting syntax errors,
 * oversized patterns/quantifiers, backreferences, and nested/ambiguous quantifiers
 * that can cause catastrophic backtracking (ReDoS).
 */
export function compileSafeModerationRegex(pattern: string): RegExp {
  const clean = pattern.trim();
  if (!clean) {
    throw new AppError('Regular expression pattern cannot be empty', 400);
  }
  if (clean.length > MAX_MODERATION_REGEX_LENGTH) {
    throw new AppError(
      `Regular expression pattern must be at most ${MAX_MODERATION_REGEX_LENGTH} characters`,
      400,
    );
  }

  let syntaxValidated: RegExp;
  try {
    syntaxValidated = new RegExp(clean, 'i');
  } catch {
    throw new AppError('Invalid regular expression syntax', 400);
  }

  interface GroupState {
    hasQuantifier: boolean;
    hasAlternation: boolean;
  }

  const groupStack: GroupState[] = [{ hasQuantifier: false, hasAlternation: false }];
  let inCharClass = false;
  let lastAtomGroup: GroupState | null = null;
  let lastWasQuantifier = false;

  const parseBraceQuantifier = (startIdx: number): { endIdx: number; isRepeating: boolean } | null => {
    const closeIdx = clean.indexOf('}', startIdx + 1);
    if (closeIdx === -1) return null;
    const body = clean.slice(startIdx + 1, closeIdx);
    const match = /^(\d+)(?:,(\d*))?$/.exec(body);
    if (!match) return null;

    const min = Number(match[1]);
    const maxRaw = match[2];
    const max = maxRaw === undefined ? min : maxRaw === '' ? Infinity : Number(maxRaw);

    if (min > MAX_MODERATION_REGEX_QUANTIFIER || (max !== Infinity && max > MAX_MODERATION_REGEX_QUANTIFIER)) {
      throw new AppError(
        `Regex quantifier bounds exceed safe limit (${MAX_MODERATION_REGEX_QUANTIFIER})`,
        400,
      );
    }

    return {
      endIdx: closeIdx,
      isRepeating: max === Infinity || max >= 2,
    };
  };

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i]!;

    if (ch === '\\') {
      const next = clean[i + 1];
      if (!next) {
        throw new AppError('Invalid regular expression syntax', 400);
      }
      if (!inCharClass && (/[1-9]/.test(next) || next === 'k')) {
        throw new AppError(
          'Regex backreferences are not permitted in prohibited term patterns',
          400,
        );
      }
      i += 1;
      lastAtomGroup = null;
      lastWasQuantifier = false;
      continue;
    }

    if (inCharClass) {
      if (ch === ']') {
        inCharClass = false;
        lastAtomGroup = null;
        lastWasQuantifier = false;
      }
      continue;
    }

    if (ch === '[') {
      inCharClass = true;
      lastAtomGroup = null;
      lastWasQuantifier = false;
      continue;
    }

    if (ch === '(') {
      groupStack.push({ hasQuantifier: false, hasAlternation: false });
      lastAtomGroup = null;
      lastWasQuantifier = false;
      continue;
    }

    if (ch === ')') {
      const closed = groupStack.pop();
      if (!closed || groupStack.length === 0) {
        throw new AppError('Invalid regular expression syntax', 400);
      }
      if (closed.hasQuantifier) {
        groupStack[groupStack.length - 1]!.hasQuantifier = true;
      }
      lastAtomGroup = closed;
      lastWasQuantifier = false;
      continue;
    }

    if (ch === '|') {
      groupStack[groupStack.length - 1]!.hasAlternation = true;
      lastAtomGroup = null;
      lastWasQuantifier = false;
      continue;
    }

    if (ch === '?' && lastWasQuantifier) {
      // Lazy modifier on the preceding quantifier (e.g. +?, *?, ??)
      lastWasQuantifier = false;
      lastAtomGroup = null;
      continue;
    }

    let quantifierIsRepeating = false;
    let isQuantifier = false;
    let nextIndex = i;

    if (ch === '*' || ch === '+') {
      isQuantifier = true;
      quantifierIsRepeating = true;
    } else if (ch === '?') {
      isQuantifier = true;
      quantifierIsRepeating = false;
    } else if (ch === '{') {
      const parsed = parseBraceQuantifier(i);
      if (parsed) {
        isQuantifier = true;
        quantifierIsRepeating = parsed.isRepeating;
        nextIndex = parsed.endIdx;
      }
    }

    if (isQuantifier) {
      groupStack[groupStack.length - 1]!.hasQuantifier = true;
      if (
        quantifierIsRepeating &&
        lastAtomGroup &&
        (lastAtomGroup.hasQuantifier || lastAtomGroup.hasAlternation)
      ) {
        throw new AppError(
          'Unsafe regular expression pattern (nested quantifiers or quantified alternation)',
          400,
        );
      }
      i = nextIndex;
      lastWasQuantifier = true;
      lastAtomGroup = null;
      continue;
    }

    lastAtomGroup = null;
    lastWasQuantifier = false;
  }

  return syntaxValidated;
}

function assertModerationAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.MODERATE_CONTENT));
  if (!authorized) {
    throw new AppError(
      'Insufficient permissions for moderation operations',
      403,
    );
  }
}

function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

function mapProhibitedTermDto(row: {
  id: string;
  term: string;
  language: Language | null;
  isRegex: boolean;
  isActive: boolean;
  createdByAdminId: string | null;
  createdAt: Date;
  updatedAt: Date;
}): ProhibitedTermDto {
  return {
    id: row.id,
    term: row.term,
    language: row.language,
    isRegex: row.isRegex,
    isActive: row.isActive,
    createdByAdminId: row.createdByAdminId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const moderationService = {
  // ============================================================================
  // PROHIBITED TERMS FILTERING & CRUD
  // ============================================================================

  /**
   * Checks candidate texts against active admin-managed ProhibitedTerm rules.
   * Returns list of matched term strings (empty array if clean).
   */
  async findMatchingProhibitedTermsInTx(
    db: DbClient,
    entries: Array<{ text: string; language?: Language | null }>,
  ): Promise<string[]> {
    const repo = (db as typeof prisma).prohibitedTerm;
    if (!repo || typeof repo.findMany !== 'function') {
      return [];
    }

    const terms = await repo.findMany({
      where: { isActive: true },
    });

    if (!terms || terms.length === 0) {
      return [];
    }

    const matched: string[] = [];

    for (const termRow of terms) {
      let compiledRegex: RegExp | null = null;
      if (termRow.isRegex) {
        try {
          compiledRegex = compileSafeModerationRegex(termRow.term);
        } catch {
          // Skip invalid or unsafe persisted regex rather than throwing or risking ReDoS
          continue;
        }
      }

      const needleLower = termRow.term.trim().toLowerCase();
      if (!needleLower) continue;

      const isHit = entries.some((entry) => {
        if (
          termRow.language &&
          entry.language &&
          termRow.language !== entry.language
        ) {
          return false;
        }
        const hay = entry.text.trim().slice(0, MAX_MODERATION_TEXT_SCAN_LENGTH);
        if (!hay) return false;
        if (compiledRegex) {
          return compiledRegex.test(hay);
        }
        return hay.toLowerCase().includes(needleLower);
      });

      if (isHit) {
        matched.push(termRow.term);
      }
    }

    return Array.from(new Set(matched));
  },

  async listProhibitedTerms(actor: AuthenticatedAdmin): Promise<ProhibitedTermDto[]> {
    assertModerationAccess(actor);
    const terms = await prisma.prohibitedTerm.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    });
    return terms.map(mapProhibitedTermDto);
  },

  async createProhibitedTerm(
    actor: AuthenticatedAdmin,
    input: {
      term: string;
      language?: Language | null;
      isRegex?: boolean;
      isActive?: boolean;
    },
    ipAddress?: string,
  ): Promise<ProhibitedTermDto> {
    assertModerationAccess(actor);
    const cleanTerm = input.term.trim();
    if (!cleanTerm) {
      throw new AppError('Prohibited term cannot be empty', 400);
    }

    if (input.isRegex) {
      compileSafeModerationRegex(cleanTerm);
    }

    return prisma.$transaction(async (tx) => {
      const existing = await tx.prohibitedTerm.findFirst({
        where: {
          term: { equals: cleanTerm, mode: 'insensitive' },
          language: input.language ?? null,
        },
        select: { id: true },
      });
      if (existing) {
        throw new AppError('Duplicate prohibited term for this language', 409);
      }

      const created = await tx.prohibitedTerm.create({
        data: {
          term: cleanTerm,
          language: input.language ?? null,
          isRegex: input.isRegex ?? false,
          isActive: input.isActive ?? true,
          createdByAdminId: actor.id,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PROHIBITED_TERM_CREATED',
          entityType: 'ProhibitedTerm',
          entityId: created.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            term: created.term,
            language: created.language,
            isRegex: created.isRegex,
          },
        },
      });

      return mapProhibitedTermDto(created);
    });
  },

  async updateProhibitedTerm(
    actor: AuthenticatedAdmin,
    termId: string,
    input: {
      term?: string;
      language?: Language | null;
      isRegex?: boolean;
      isActive?: boolean;
    },
    ipAddress?: string,
  ): Promise<ProhibitedTermDto> {
    assertModerationAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.prohibitedTerm.findUnique({
        where: { id: termId },
      });
      if (!existing) {
        throw new AppError('Prohibited term not found', 404);
      }

      const effectiveTerm =
        input.term !== undefined ? input.term.trim() : existing.term.trim();
      if (!effectiveTerm) {
        throw new AppError('Prohibited term cannot be empty', 400);
      }
      const effectiveIsRegex = input.isRegex ?? existing.isRegex;
      if (effectiveIsRegex) {
        compileSafeModerationRegex(effectiveTerm);
      }

      const updated = await tx.prohibitedTerm.update({
        where: { id: termId },
        data: {
          ...(input.term !== undefined ? { term: effectiveTerm } : {}),
          ...(input.language !== undefined ? { language: input.language } : {}),
          ...(input.isRegex !== undefined ? { isRegex: input.isRegex } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PROHIBITED_TERM_UPDATED',
          entityType: 'ProhibitedTerm',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            term: updated.term,
            isActive: updated.isActive,
          },
        },
      });

      return mapProhibitedTermDto(updated);
    });
  },

  async deleteProhibitedTerm(
    actor: AuthenticatedAdmin,
    termId: string,
    ipAddress?: string,
  ): Promise<{ deleted: true; id: string }> {
    assertModerationAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.prohibitedTerm.findUnique({
        where: { id: termId },
      });
      if (!existing) {
        throw new AppError('Prohibited term not found', 404);
      }

      await tx.prohibitedTerm.delete({ where: { id: termId } });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'PROHIBITED_TERM_DELETED',
          entityType: 'ProhibitedTerm',
          entityId: termId,
          ipAddress: ipAddress ?? null,
          metadata: { term: existing.term },
        },
      });

      return { deleted: true, id: termId };
    });
  },

  // ============================================================================
  // USER BLOCKING (/block, /unblock, /blocked)
  // ============================================================================

  async resolveTargetUserForAction(
    db: DbClient,
    input: { targetUserId?: string; targetTelegramUsername?: string },
  ) {
    if (input.targetUserId) {
      return db.user.findUnique({
        where: { id: input.targetUserId },
        select: {
          id: true,
          telegramId: true,
          telegramUsername: true,
          displayName: true,
          accountStatus: true,
        },
      });
    }

    if (input.targetTelegramUsername) {
      const clean = normalizeHandle(input.targetTelegramUsername);
      if (!clean) return null;
      return db.user.findFirst({
        where: {
          telegramUsername: { equals: clean, mode: 'insensitive' },
        },
        select: {
          id: true,
          telegramId: true,
          telegramUsername: true,
          displayName: true,
          accountStatus: true,
        },
      });
    }

    return null;
  },

  /**
   * Blocks another registered user and consistently cancels open (DRAFT / ACTIVE)
   * assessments between the two participants without deleting completed history.
   */
  async blockUser(
    blockerUserId: string,
    input: { targetUserId?: string; targetTelegramUsername?: string },
    now: Date = new Date(),
  ): Promise<{
    blockedUserId: string;
    displayName: string;
    cancelledAssessments: number;
  }> {
    return prisma.$transaction(async (tx) => {
      const target = await this.resolveTargetUserForAction(tx, input);
      if (!target) {
        throw new AppError('Target user not found', 404);
      }
      if (target.id === blockerUserId) {
        throw new AppError('You cannot block yourself', 400);
      }

      await tx.userBlock.upsert({
        where: {
          blockerId_blockedId: {
            blockerId: blockerUserId,
            blockedId: target.id,
          },
        },
        update: {
          isActive: true,
          unblockedAt: null,
        },
        create: {
          blockerId: blockerUserId,
          blockedId: target.id,
          isActive: true,
        },
      });

      // Find non-terminal open assessments shared by both participants cleanly
      const openSharedAssessments = await tx.assessment.findMany({
        where: {
          status: { in: [AssessmentStatus.DRAFT, AssessmentStatus.ACTIVE] },
          AND: [
            { participants: { some: { userId: blockerUserId } } },
            { participants: { some: { userId: target.id } } },
          ],
        },
        include: {
          invitations: {
            where: { status: InvitationStatus.PENDING },
            select: { id: true },
          },
        },
      });

      let cancelledAssessments = 0;

      for (const asmt of openSharedAssessments) {
        for (const inv of asmt.invitations) {
          await tx.invitation.updateMany({
            where: { id: inv.id, status: InvitationStatus.PENDING },
            data: { status: InvitationStatus.REVOKED, revokedAt: now },
          });
        }

        const updatedAsmt = await tx.assessment.updateMany({
          where: {
            id: asmt.id,
            status: { in: [AssessmentStatus.DRAFT, AssessmentStatus.ACTIVE] },
          },
          data: {
            status: AssessmentStatus.CANCELLED,
            cancelledAt: now,
            cancelledByUserId: blockerUserId,
            cancellationReason: 'Cancelled due to participant user block',
          },
        });

        if (updatedAsmt.count === 1) {
          cancelledAssessments += 1;

          await tx.assessmentParticipant.updateMany({
            where: {
              assessmentId: asmt.id,
              status: {
                in: [ParticipantStatus.PENDING, ParticipantStatus.ACCEPTED, ParticipantStatus.IN_PROGRESS],
              },
            },
            data: { status: ParticipantStatus.CANCELLED },
          });

          if (asmt.status === AssessmentStatus.DRAFT) {
            await allowanceService.refundAllowanceForAssessmentInTx(tx, {
              assessmentId: asmt.id,
              invitationId: asmt.invitations[0]?.id,
              reason: 'Invitation cancelled due to participant block before acceptance',
              now,
            });
          }
        }
      }

      return {
        blockedUserId: target.id,
        displayName: target.displayName,
        cancelledAssessments,
      };
    });
  },

  async unblockUser(
    blockerUserId: string,
    input: { targetUserId?: string; targetTelegramUsername?: string },
    now: Date = new Date(),
  ): Promise<{ unblockedUserId: string; displayName: string }> {
    const target = await this.resolveTargetUserForAction(prisma, input);
    if (!target) {
      throw new AppError('Target user not found', 404);
    }

    const updated = await prisma.userBlock.updateMany({
      where: {
        blockerId: blockerUserId,
        blockedId: target.id,
        isActive: true,
      },
      data: {
        isActive: false,
        unblockedAt: now,
      },
    });

    if (updated.count === 0) {
      throw new AppError('This user is not currently blocked', 404);
    }

    return {
      unblockedUserId: target.id,
      displayName: target.displayName,
    };
  },

  async listBlockedUsers(blockerUserId: string): Promise<BlockedUserDto[]> {
    const rows = await prisma.userBlock.findMany({
      where: { blockerId: blockerUserId, isActive: true },
      include: {
        blocked: {
          select: {
            id: true,
            displayName: true,
            telegramUsername: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((r) => ({
      id: r.id,
      blockedUserId: r.blockedId,
      displayName: r.blocked.displayName,
      telegramUsername: r.blocked.telegramUsername,
      blockedAt: r.createdAt,
    }));
  },

  // ============================================================================
  // USER REPORTS (/report, /contactadmin) & ADMIN MODERATION
  // ============================================================================

  async createUserReport(
    reporterUserId: string,
    input: {
      category: ReportCategory;
      explanation?: string;
      reportedUserId?: string;
      reportedTelegramUsername?: string;
      assessmentId?: string;
      customQuestionId?: string;
    },
  ): Promise<ParticipantReportDto> {
    let resolvedReportedUserId: string | null = null;
    if (input.reportedUserId || input.reportedTelegramUsername) {
      const target = await this.resolveTargetUserForAction(prisma, {
        targetUserId: input.reportedUserId,
        targetTelegramUsername: input.reportedTelegramUsername,
      });
      if (!target) {
        throw new AppError('Reported user not found', 404);
      }
      if (target.id === reporterUserId) {
        throw new AppError('You cannot submit a report targeting yourself', 400);
      }
      resolvedReportedUserId = target.id;
    }

    if (input.assessmentId) {
      const participant = await prisma.assessmentParticipant.findFirst({
        where: {
          assessmentId: input.assessmentId,
          userId: reporterUserId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!participant) {
        throw new AppError(
          'You can only reference assessments you participate in',
          403,
        );
      }
    }

    if (input.customQuestionId) {
      const cq = await prisma.customQuestion.findUnique({
        where: { id: input.customQuestionId },
        select: { id: true, assessmentId: true },
      });
      if (!cq) {
        throw new AppError('Referenced custom question not found', 404);
      }
      const participant = await prisma.assessmentParticipant.findFirst({
        where: {
          assessmentId: cq.assessmentId,
          userId: reporterUserId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!participant) {
        throw new AppError(
          'You can only report custom questions from assessments you participate in',
          403,
        );
      }
    }

    const created = await prisma.userReport.create({
      data: {
        reporterUserId,
        reportedUserId: resolvedReportedUserId,
        assessmentId: input.assessmentId ?? null,
        customQuestionId: input.customQuestionId ?? null,
        category: input.category,
        status: ReportStatus.PENDING,
        explanation: input.explanation?.trim() || null,
      },
    });

    return {
      id: created.id,
      category: created.category,
      status: created.status,
      explanation: created.explanation,
      createdAt: created.createdAt,
      resolvedAt: created.resolvedAt,
    };
  },

  async listReportsAdmin(
    actor: AuthenticatedAdmin,
    filters: { status?: ReportStatus; category?: ReportCategory },
  ): Promise<AdminUserReportDto[]> {
    assertModerationAccess(actor);

    const rows = await prisma.userReport.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.category ? { category: filters.category } : {}),
      },
      include: {
        reporterUser: { select: { id: true, displayName: true } },
        reportedUser: { select: { id: true, displayName: true } },
        moderationActions: {
          include: {
            adminUser: { select: { displayName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return rows.map((r) => ({
      id: r.id,
      reporterUserId: r.reporterUserId,
      reporterDisplayName: r.reporterUser.displayName,
      reportedUserId: r.reportedUserId,
      reportedDisplayName: r.reportedUser?.displayName ?? null,
      assessmentId: r.assessmentId,
      customQuestionId: r.customQuestionId,
      category: r.category,
      status: r.status,
      explanation: r.explanation,
      internalNotes: r.internalNotes,
      assignedAdminId: r.assignedAdminId,
      resolvedAt: r.resolvedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      moderationActions: r.moderationActions.map((a) => ({
        id: a.id,
        reportId: a.reportId,
        targetUserId: a.targetUserId,
        adminUserId: a.adminUserId,
        adminDisplayName: a.adminUser.displayName,
        actionType: a.actionType,
        reason: a.reason,
        internalNote: a.internalNote,
        createdAt: a.createdAt,
      })),
    }));
  },

  async updateReportAdmin(
    actor: AuthenticatedAdmin,
    reportId: string,
    input: { status: ReportStatus; internalNote?: string; reason?: string },
    ipAddress?: string,
  ): Promise<{ id: string; status: ReportStatus; resolvedAt: Date | null }> {
    assertModerationAccess(actor);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.userReport.findUnique({
        where: { id: reportId },
        include: {
          reporterUser: {
            select: { id: true, telegramId: true, preferredLanguage: true },
          },
        },
      });
      if (!existing) {
        throw new AppError('User report not found', 404);
      }

      const isTerminal =
        input.status === ReportStatus.RESOLVED ||
        input.status === ReportStatus.REJECTED;

      const updated = await tx.userReport.update({
        where: { id: reportId },
        data: {
          status: input.status,
          assignedAdminId: actor.id,
          ...(input.internalNote !== undefined
            ? { internalNotes: input.internalNote }
            : {}),
          resolvedAt: isTerminal ? now : null,
        },
      });

      const actionType =
        input.status === ReportStatus.RESOLVED
          ? ModerationActionType.RESOLVE_REPORT
          : input.status === ReportStatus.REJECTED
            ? ModerationActionType.REJECT_REPORT
            : ModerationActionType.INTERNAL_NOTE;

      await tx.moderationAction.create({
        data: {
          reportId: updated.id,
          targetUserId: existing.reportedUserId,
          adminUserId: actor.id,
          actionType,
          reason: input.reason ?? null,
          internalNote: input.internalNote ?? null,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'USER_REPORT_UPDATED',
          entityType: 'UserReport',
          entityId: updated.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            previousStatus: existing.status,
            newStatus: updated.status,
          },
        },
      });

      const repMessages = getBotMessages(existing.reporterUser.preferredLanguage);
      const notif = await notificationService.createPendingNotification(tx, {
        userId: existing.reporterUserId,
        telegramId: existing.reporterUser.telegramId,
        type: NotificationType.MODERATION_REPORT_UPDATED,
        title: repMessages.notifReportUpdatedTitle(updated.status),
        message: repMessages.notifReportUpdatedBody(
          updated.status,
          input.reason ?? undefined,
        ),
        idempotencyKey: `notif:report:${updated.id}:${updated.status}`,
        metadata: {
          reportId: updated.id,
          status: updated.status,
        },
      });

      return {
        id: updated.id,
        status: updated.status,
        resolvedAt: updated.resolvedAt,
        notifications: notif ? [notif] : [],
      };
    });

    await notificationService.deliverNotifications(result.notifications, now);
    return {
      id: result.id,
      status: result.status,
      resolvedAt: result.resolvedAt,
    };
  },

  // ============================================================================
  // CUSTOM QUESTION MODERATION
  // ============================================================================

  async listCustomQuestionsAdmin(
    actor: AuthenticatedAdmin,
    status?: CustomQuestionModerationStatus,
  ): Promise<AdminCustomQuestionModerationDto[]> {
    assertModerationAccess(actor);

    const rows = await prisma.customQuestion.findMany({
      where: status ? { moderationStatus: status } : undefined,
      include: {
        creator: { select: { displayName: true } },
        options: { orderBy: { displayOrder: 'asc' } },
        translations: true,
        moderationRecords: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: [{ moderationStatus: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });

    return rows.map((cq) => ({
      id: cq.id,
      assessmentId: cq.assessmentId,
      creatorId: cq.creatorId,
      creatorDisplayName: cq.creator.displayName,
      slotNumber: cq.slotNumber,
      sourceLanguage: cq.sourceLanguage,
      questionText: cq.questionText,
      moderationStatus: cq.moderationStatus,
      options: cq.options.map((o) => ({
        id: o.id,
        displayOrder: o.displayOrder,
        optionText: o.optionText,
      })),
      translations: cq.translations.map((t) => ({
        language: t.language,
        text: t.text,
      })),
      moderationRecords: cq.moderationRecords.map((m) => ({
        id: m.id,
        decision: m.decision,
        reason: m.reason,
        internalNotes: m.internalNotes,
        reviewedByAdminId: m.reviewedByAdminId,
        createdAt: m.createdAt,
      })),
      createdAt: cq.createdAt,
      updatedAt: cq.updatedAt,
    }));
  },

  async reviewCustomQuestion(
    actor: AuthenticatedAdmin,
    customQuestionId: string,
    input: {
      decision: CustomQuestionModerationStatus;
      reason?: string;
      internalNotes?: string;
    },
    ipAddress?: string,
  ): Promise<{
    id: string;
    moderationStatus: CustomQuestionModerationStatus;
  }> {
    assertModerationAccess(actor);
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const cq = await tx.customQuestion.findUnique({
        where: { id: customQuestionId },
        include: {
          creator: {
            select: { id: true, telegramId: true, preferredLanguage: true },
          },
          assessment: {
            include: {
              invitations: {
                where: { status: InvitationStatus.PENDING },
                select: { id: true },
              },
            },
          },
        },
      });
      if (!cq) {
        throw new AppError('Custom question not found', 404);
      }

      const updated = await tx.customQuestion.update({
        where: { id: customQuestionId },
        data: { moderationStatus: input.decision },
      });

      const decisionRecord =
        input.decision === CustomQuestionModerationStatus.APPROVED
          ? QuestionModerationDecision.APPROVED
          : QuestionModerationDecision.REJECTED;

      await tx.questionModerationRecord.create({
        data: {
          customQuestionId: cq.id,
          decision: decisionRecord,
          reason: input.reason ?? null,
          internalNotes: input.internalNotes ?? null,
          reviewedByAdminId: actor.id,
        },
      });

      await tx.moderationAction.create({
        data: {
          targetUserId: cq.creatorId,
          adminUserId: actor.id,
          actionType:
            input.decision === CustomQuestionModerationStatus.APPROVED
              ? ModerationActionType.APPROVE_CUSTOM_QUESTION
              : ModerationActionType.REJECT_CUSTOM_QUESTION,
          reason: input.reason ?? null,
          internalNote: input.internalNotes ?? null,
        },
      });

      // If rejected while assessment is still DRAFT or ACTIVE, safely cancel;
      // only refund before invitation acceptance (DRAFT).
      if (
        input.decision === CustomQuestionModerationStatus.REJECTED &&
        (cq.assessment.status === AssessmentStatus.DRAFT ||
          cq.assessment.status === AssessmentStatus.ACTIVE)
      ) {
        const previousStatus = cq.assessment.status;
        for (const inv of cq.assessment.invitations) {
          await tx.invitation.updateMany({
            where: { id: inv.id, status: InvitationStatus.PENDING },
            data: { status: InvitationStatus.REVOKED, revokedAt: now },
          });
        }
        const cancelledAsmt = await tx.assessment.updateMany({
          where: {
            id: cq.assessmentId,
            status: { in: [AssessmentStatus.DRAFT, AssessmentStatus.ACTIVE] },
          },
          data: {
            status: AssessmentStatus.CANCELLED,
            cancelledAt: now,
            cancellationReason: 'Custom question rejected by moderation',
          },
        });
        if (cancelledAsmt.count === 1) {
          await tx.assessmentParticipant.updateMany({
            where: {
              assessmentId: cq.assessmentId,
              status: {
                in: [
                  ParticipantStatus.PENDING,
                  ParticipantStatus.ACCEPTED,
                  ParticipantStatus.IN_PROGRESS,
                ],
              },
            },
            data: { status: ParticipantStatus.CANCELLED },
          });
          if (previousStatus === AssessmentStatus.DRAFT) {
            await allowanceService.refundAllowanceForAssessmentInTx(tx, {
              assessmentId: cq.assessmentId,
              invitationId: cq.assessment.invitations[0]?.id,
              reason: 'Refund after custom question moderation rejection',
              now,
            });
          }
        }
      }

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action:
            input.decision === CustomQuestionModerationStatus.APPROVED
              ? 'CUSTOM_QUESTION_APPROVED'
              : 'CUSTOM_QUESTION_REJECTED',
          entityType: 'CustomQuestion',
          entityId: cq.id,
          ipAddress: ipAddress ?? null,
          metadata: {
            assessmentId: cq.assessmentId,
            decision: input.decision,
            reason: input.reason ?? null,
          },
        },
      });

      const cqMessages = getBotMessages(cq.creator.preferredLanguage);
      const notif = await notificationService.createPendingNotification(tx, {
        userId: cq.creatorId,
        telegramId: cq.creator.telegramId,
        type: NotificationType.CUSTOM_QUESTION_MODERATED,
        title: cqMessages.notifCustomQuestionModTitle(input.decision),
        message: cqMessages.notifCustomQuestionModBody(
          input.decision,
          input.reason ?? undefined,
        ),
        idempotencyKey: `notif:cq-mod:${cq.id}:${input.decision}:${now.getTime()}`,
        metadata: {
          customQuestionId: cq.id,
          decision: input.decision,
        },
      });

      return {
        id: updated.id,
        moderationStatus: updated.moderationStatus,
        notifications: notif ? [notif] : [],
      };
    });

    await notificationService.deliverNotifications(result.notifications, now);
    return {
      id: result.id,
      moderationStatus: result.moderationStatus,
    };
  },

  // ============================================================================
  // ACCOUNT MODERATION (SUSPEND / BAN / RESTORE)
  // ============================================================================

  async moderateUserAccount(
    actor: AuthenticatedAdmin,
    targetUserId: string,
    input: {
      action: 'SUSPEND' | 'BAN' | 'RESTORE';
      reason: string;
      internalNote?: string;
    },
    ipAddress?: string,
  ): Promise<ModerateUserAccountResult> {
    assertModerationAccess(actor);
    const now = new Date();

    const targetStatus =
      input.action === 'SUSPEND'
        ? AccountStatus.SUSPENDED
        : input.action === 'BAN'
          ? AccountStatus.BANNED
          : AccountStatus.ACTIVE;

    const actionType =
      input.action === 'SUSPEND'
        ? ModerationActionType.SUSPEND_USER
        : input.action === 'BAN'
          ? ModerationActionType.BAN_USER
          : ModerationActionType.UNSUSPEND_USER;

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: targetUserId },
      });
      if (!user) {
        throw new AppError('Target user not found', 404);
      }
      if (user.accountStatus === AccountStatus.DELETED) {
        throw new AppError('Deleted accounts cannot be moderated', 409);
      }

      const previousStatus = user.accountStatus;
      await tx.user.update({
        where: { id: targetUserId },
        data: { accountStatus: targetStatus },
      });

      let cancelledOpenAssessments = 0;

      // Cancel open uncompleted invitations/assessments (DRAFT and ACTIVE) when suspending or banning;
      // never refund allowances after invitation acceptance (ACTIVE).
      if (input.action === 'SUSPEND' || input.action === 'BAN') {
        const openAssessments = await tx.assessment.findMany({
          where: {
            status: { in: [AssessmentStatus.DRAFT, AssessmentStatus.ACTIVE] },
            participants: { some: { userId: targetUserId } },
          },
          include: {
            invitations: {
              where: { status: InvitationStatus.PENDING },
              select: { id: true },
            },
          },
        });

        for (const asmt of openAssessments) {
          for (const inv of asmt.invitations) {
            await tx.invitation.updateMany({
              where: { id: inv.id, status: InvitationStatus.PENDING },
              data: { status: InvitationStatus.REVOKED, revokedAt: now },
            });
          }

          const updated = await tx.assessment.updateMany({
            where: {
              id: asmt.id,
              status: { in: [AssessmentStatus.DRAFT, AssessmentStatus.ACTIVE] },
            },
            data: {
              status: AssessmentStatus.CANCELLED,
              cancelledAt: now,
              cancellationReason: `Cancelled because participant account status changed to ${targetStatus}`,
            },
          });
          if (updated.count === 1) {
            cancelledOpenAssessments += 1;

            await tx.assessmentParticipant.updateMany({
              where: {
                assessmentId: asmt.id,
                status: {
                  in: [
                    ParticipantStatus.PENDING,
                    ParticipantStatus.ACCEPTED,
                    ParticipantStatus.IN_PROGRESS,
                  ],
                },
              },
              data: { status: ParticipantStatus.CANCELLED },
            });

            if (asmt.status === AssessmentStatus.DRAFT) {
              await allowanceService.refundAllowanceForAssessmentInTx(tx, {
                assessmentId: asmt.id,
                invitationId: asmt.invitations[0]?.id,
                reason: 'Refund after account moderation before acceptance',
                now,
              });
            }
          }
        }
      }

      const modAction = await tx.moderationAction.create({
        data: {
          targetUserId,
          adminUserId: actor.id,
          actionType,
          reason: input.reason,
          internalNote: input.internalNote ?? null,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'USER_ACCOUNT_MODERATED',
          entityType: 'User',
          entityId: targetUserId,
          ipAddress: ipAddress ?? null,
          metadata: {
            previousStatus,
            newStatus: targetStatus,
            reason: input.reason,
            cancelledOpenAssessments,
          },
        },
      });

      const queuedNotifications: QueuedNotificationRecord[] = [];
      const acctMessages = getBotMessages(user.preferredLanguage);
      const notif = await notificationService.createPendingNotification(tx, {
        userId: targetUserId,
        telegramId: user.telegramId,
        type: NotificationType.ACCOUNT_MODERATION,
        title: acctMessages.notifModerationAccountTitle(targetStatus),
        message: acctMessages.notifModerationAccountBody(targetStatus, input.reason),
        idempotencyKey: `notif:acct:${targetUserId}:${targetStatus}:${modAction.id}`,
        metadata: {
          newStatus: targetStatus,
          actionId: modAction.id,
        },
      });
      if (notif) queuedNotifications.push(notif);

      return {
        dto: {
          userId: targetUserId,
          previousStatus,
          newStatus: targetStatus,
          cancelledOpenAssessments,
          actionId: modAction.id,
        } satisfies ModerateUserAccountResult,
        queuedNotifications,
      };
    });

    await notificationService.deliverNotifications(
      result.queuedNotifications,
      now,
    );
    return result.dto;
  },
};
