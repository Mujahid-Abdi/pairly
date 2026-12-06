import {
  AccountStatus,
  AdminRoleCode,
  AllowanceType,
  AssessmentStatus,
  CustomQuestionModerationStatus,
  Gender,
  InvitationStatus,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Religion,
} from '@prisma/client';
import type { Context } from 'telegraf';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma, refundSpy } = vi.hoisted(() => {
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `11111111-1111-4111-8111-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    assessments: new Map<string, any>(),
    participants: [] as any[],
    invitations: new Map<string, any>(),
    customQuestions: new Map<string, any>(),
    customOptions: [] as any[],
    customIndividualRules: [] as any[],
    customCompatibilityRules: [] as any[],
    prohibitedTerms: new Map<string, any>(),
    savedTemplates: new Map<string, any>(),
    notifications: [] as any[],
    auditLogs: [] as any[],
    moderationActions: [] as any[],
    questionModerationRecords: [] as any[],
    allowanceBuckets: new Map<string, any>(),
    allowanceTransactions: [] as any[],
  };

  function reset() {
    state.users.clear();
    state.assessments.clear();
    state.participants = [];
    state.invitations.clear();
    state.customQuestions.clear();
    state.customOptions = [];
    state.customIndividualRules = [];
    state.customCompatibilityRules = [];
    state.prohibitedTerms.clear();
    state.savedTemplates.clear();
    state.notifications = [];
    state.auditLogs = [];
    state.moderationActions = [];
    state.questionModerationRecords = [];
    state.allowanceBuckets.clear();
    state.allowanceTransactions = [];
  }

  const refundSpy = vi.fn(async () => ({ refunded: true }));

  const mockPrisma: any = {
    $transaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb(mockPrisma)),
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.id) return state.users.get(where.id) ?? null;
        if (where.telegramId !== undefined) {
          for (const u of state.users.values()) {
            if (u.telegramId === where.telegramId) return u;
          }
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const u = state.users.get(where.id);
        if (!u) throw new Error('User not found');
        const updated = { ...u, ...data, updatedAt: new Date() };
        state.users.set(u.id, updated);
        return updated;
      }),
    },
    registrationProgress: {
      findUnique: vi.fn(async () => null),
    },
    savedTemplate: {
      findMany: vi.fn(async ({ where }: any) =>
        [...state.savedTemplates.values()].filter((t) => t.ownerId === where.ownerId),
      ),
      findUnique: vi.fn(async ({ where }: any) => state.savedTemplates.get(where.id) ?? null),
      delete: vi.fn(async ({ where }: any) => {
        state.savedTemplates.delete(where.id);
        return { id: where.id };
      }),
    },
    assessment: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        const out: any = { ...a };
        if (include?.participants) {
          out.participants = state.participants
            .filter((p) => p.assessmentId === a.id)
            .map((p) => ({
              ...p,
              user: state.users.get(p.userId) ?? null,
              visibilityPreference: null,
            }));
        }
        if (include?.questions) {
          out.questions = [];
        }
        return out;
      }),
      findMany: vi.fn(async ({ where, include }: any) => {
        return [...state.assessments.values()]
          .filter((a) => {
            if (where?.status) {
              if (typeof where.status === 'string' && a.status !== where.status) return false;
              if (where.status.in && !where.status.in.includes(a.status)) return false;
            }
            if (where?.participants?.some?.userId) {
              const uid = where.participants.some.userId;
              if (!state.participants.some((p) => p.assessmentId === a.id && p.userId === uid)) {
                return false;
              }
            }
            return true;
          })
          .map((a) => ({
            ...a,
            ...(include?.invitations
              ? {
                  invitations: [...state.invitations.values()].filter(
                    (i) =>
                      i.assessmentId === a.id &&
                      (!include.invitations.where?.status ||
                        i.status === include.invitations.where.status),
                  ),
                }
              : {}),
          }));
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, a] of state.assessments.entries()) {
          if (where.id && a.id !== where.id) continue;
          if (where.status) {
            if (typeof where.status === 'string' && a.status !== where.status) continue;
            if (where.status.in && !where.status.in.includes(a.status)) continue;
          }
          state.assessments.set(id, { ...a, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    assessmentParticipant: {
      findMany: vi.fn(async () => []),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        state.participants = state.participants.map((p) => {
          if (where.assessmentId && p.assessmentId !== where.assessmentId) return p;
          if (where.status?.in && !where.status.in.includes(p.status)) return p;
          count += 1;
          return { ...p, ...data };
        });
        return { count };
      }),
    },
    invitation: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        for (const inv of state.invitations.values()) {
          if (where.id && inv.id === where.id) return inv;
          if (where.inviteToken && inv.inviteToken === where.inviteToken) {
            return {
              ...inv,
              ...(include?.creator ? { creator: state.users.get(inv.creatorId) } : {}),
            };
          }
        }
        return null;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, inv] of state.invitations.entries()) {
          if (where.id && inv.id !== where.id) continue;
          if (where.status && inv.status !== where.status) continue;
          state.invitations.set(id, { ...inv, ...data });
          count += 1;
        }
        return { count };
      }),
    },
    customQuestion: {
      findUnique: vi.fn(async ({ where, include }: any) => {
        const cq = state.customQuestions.get(where.id);
        if (!cq) return null;
        const out: any = { ...cq };
        if (include?.creator) out.creator = state.users.get(cq.creatorId);
        if (include?.assessment) {
          const a = state.assessments.get(cq.assessmentId);
          out.assessment = {
            ...a,
            invitations: [...state.invitations.values()].filter(
              (i) => i.assessmentId === cq.assessmentId && i.status === InvitationStatus.PENDING,
            ),
          };
        }
        if (include?.translations) out.translations = cq.translations ?? [];
        if (include?.options) {
          out.options = state.customOptions
            .filter((o) => o.customQuestionId === cq.id)
            .map((o) => ({ ...o, translations: o.translations ?? [] }));
        }
        if (include?.individualScoringRules) {
          out.individualScoringRules = state.customIndividualRules.filter(
            (r) => r.customQuestionId === cq.id,
          );
        }
        if (include?.compatibilityRules) {
          out.compatibilityRules = state.customCompatibilityRules.filter(
            (r) => r.customQuestionId === cq.id,
          );
        }
        return out;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const cq = state.customQuestions.get(where.id);
        if (!cq) throw new Error('Custom question not found');
        const updated = { ...cq, ...data, updatedAt: new Date() };
        state.customQuestions.set(cq.id, updated);
        return updated;
      }),
    },
    prohibitedTerm: {
      findMany: vi.fn(async ({ where }: any = {}) =>
        [...state.prohibitedTerms.values()].filter((t) =>
          where?.isActive !== undefined ? t.isActive === where.isActive : true,
        ),
      ),
      findFirst: vi.fn(async ({ where }: any) => {
        for (const t of state.prohibitedTerms.values()) {
          if (
            where?.term?.equals &&
            t.term.toLowerCase() === where.term.equals.toLowerCase() &&
            t.language === (where.language ?? null)
          ) {
            return t;
          }
        }
        return null;
      }),
      findUnique: vi.fn(async ({ where }: any) => state.prohibitedTerms.get(where.id) ?? null),
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = { id: nextUuid(), ...data, createdAt: now, updatedAt: now };
        state.prohibitedTerms.set(created.id, created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const existing = state.prohibitedTerms.get(where.id);
        if (!existing) throw new Error('Term not found');
        const updated = { ...existing, ...data, updatedAt: new Date() };
        state.prohibitedTerms.set(existing.id, updated);
        return updated;
      }),
    },
    questionModerationRecord: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.questionModerationRecords.push(created);
        return created;
      }),
    },
    moderationAction: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.moderationActions.push(created);
        return created;
      }),
    },
    adminAuditLog: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.auditLogs.push(created);
        return created;
      }),
    },
    notification: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.notifications.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
    allowanceBucket: {
      findMany: vi.fn(async () => [...state.allowanceBuckets.values()]),
    },
  };

  return { state: Object.assign(state, { reset, nextUuid }), mockPrisma, refundSpy };
});

vi.mock('../src/database/prisma', () => ({ prisma: mockPrisma }));
vi.mock('../src/modules/allowances/allowance.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/modules/allowances/allowance.service')>();
  return {
    ...actual,
    allowanceService: {
      ...actual.allowanceService,
      refundAllowanceForAssessmentInTx: refundSpy,
    },
  };
});

import { getBotMessages } from '../src/bot/i18n';
import {
  handleLanguageSelection,
  handleStartCommand,
  handleTextMessage,
} from '../src/bot/handlers';
import { handleMyPlanCommand } from '../src/bot/billingHandlers';
import { handleReportCommand } from '../src/bot/moderationHandlers';
import { assessmentParticipationService } from '../src/modules/assessments/assessment.participation.service';
import { assessmentService } from '../src/modules/assessments/assessment.service';
import { customScoringService } from '../src/modules/assessments/customScoring.service';
import { ADMIN_PERMISSIONS } from '../src/modules/auth/auth.permissions';
import type { AuthenticatedAdmin } from '../src/modules/auth/auth.types';
import { invitationService } from '../src/modules/invitations/invitation.service';
import {
  compileSafeModerationRegex,
  moderationService,
} from '../src/modules/moderation/moderation.service';

const MODERATOR: AuthenticatedAdmin = {
  id: 'admin-mod-1',
  supabaseAuthId: 'supa-mod-1',
  email: 'mod@pairly.test',
  displayName: 'Moderator',
  role: AdminRoleCode.MODERATOR,
  permissions: [ADMIN_PERMISSIONS.MODERATE_CONTENT],
  isActive: true,
};

const SCORING_ADMIN: AuthenticatedAdmin = {
  id: 'admin-score-1',
  supabaseAuthId: 'supa-score-1',
  email: 'score@pairly.test',
  displayName: 'Scoring Admin',
  role: AdminRoleCode.SCORING_ADMIN,
  permissions: [ADMIN_PERMISSIONS.SCORING_MANAGE, ADMIN_PERMISSIONS.SCORING_VIEW],
  isActive: true,
};

function seedUser(overrides: Partial<any> = {}) {
  const id = overrides.id ?? state.nextUuid();
  const user = {
    id,
    telegramId: overrides.telegramId ?? 900001n,
    telegramUsername: 'user_one',
    displayName: 'Abebe',
    preferredLanguage: Language.ENGLISH,
    religion: Religion.CHRISTIAN,
    gender: Gender.MALE,
    dateOfBirth: new Date('1996-01-01'),
    accountStatus: AccountStatus.ACTIVE,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
  state.users.set(user.id, user);
  return user;
}

describe('Phase 1 security and authorization fixes', () => {
  beforeEach(() => {
    state.reset();
    refundSpy.mockClear();
  });

  it('blocks suspended and banned users across bot commands and participant services', async () => {
    const suspended = seedUser({
      id: 'user-susp-1',
      telegramId: 910001n,
      preferredLanguage: Language.AMHARIC,
      accountStatus: AccountStatus.SUSPENDED,
    });
    const banned = seedUser({
      id: 'user-ban-1',
      telegramId: 910002n,
      preferredLanguage: Language.ENGLISH,
      accountStatus: AccountStatus.BANNED,
    });
    const activePartner = seedUser({
      id: 'user-act-2',
      telegramId: 910003n,
      accountStatus: AccountStatus.ACTIVE,
    });

    const amharicMsg = getBotMessages(Language.AMHARIC).accountInactiveNotice;
    const enMsg = getBotMessages(Language.ENGLISH).accountInactiveNotice;

    for (const runCall of [
      (ctx: Context) => handleStartCommand(ctx, undefined),
      (ctx: Context) => handleTextMessage(ctx, 'hello'),
      (ctx: Context) => handleLanguageSelection(ctx, Language.ENGLISH),
      (ctx: Context) => handleReportCommand(ctx, 910001n),
      (ctx: Context) => handleMyPlanCommand(ctx, 910001n),
    ]) {
      const reply = vi.fn(async () => ({}));
      const ctx = { from: { id: 910001, is_bot: false }, reply } as unknown as Context;
      await runCall(ctx);
      expect(reply).toHaveBeenCalledWith(amharicMsg);
    }

    const startBannedReply = vi.fn(async () => ({}));
    await handleStartCommand(
      { from: { id: 910002, is_bot: false }, reply: startBannedReply } as unknown as Context,
      undefined,
    );
    expect(startBannedReply).toHaveBeenCalledWith(enMsg);

    // Templates blocked for suspended user
    const tplId = state.nextUuid();
    state.savedTemplates.set(tplId, {
      id: tplId,
      ownerId: suspended.id,
      name: 'My Template',
      customQuestions: [],
      createdAt: new Date(),
    });
    await expect(assessmentService.listTemplatesByOwner(suspended.id)).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(assessmentService.getTemplateById(suspended.id, tplId)).rejects.toMatchObject({
      statusCode: 403,
    });
    await expect(assessmentService.deleteTemplate(suspended.id, tplId)).rejects.toMatchObject({
      statusCode: 403,
    });

    // Participation & anonymous report request blocked for suspended user
    const asmtId = state.nextUuid();
    state.assessments.set(asmtId, {
      id: asmtId,
      creatorId: suspended.id,
      status: AssessmentStatus.COMPLETED,
      deletedAt: null,
    });
    state.participants.push(
      {
        id: state.nextUuid(),
        assessmentId: asmtId,
        userId: suspended.id,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.COMPLETED,
        deletedAt: null,
      },
      {
        id: state.nextUuid(),
        assessmentId: asmtId,
        userId: activePartner.id,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.COMPLETED,
        deletedAt: null,
      },
    );

    await expect(
      assessmentParticipationService.listParticipantAssessments(suspended.id),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assessmentParticipationService.getUnansweredQuestionsForParticipant(asmtId, suspended.id),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assessmentParticipationService.getAssessmentResults(asmtId, suspended.id),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assessmentParticipationService.updateAnswerVisibilityPreference(
        asmtId,
        suspended.id,
        true,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      assessmentParticipationService.requestAnonymousReport({
        assessmentId: asmtId,
        userId: suspended.id,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Invitation preview and revoke blocked for banned/suspended user
    await expect(
      invitationService.previewInvitationByToken(banned.telegramId, 'raw-tok'),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      invitationService.revokeInvitation(suspended.telegramId, state.nextUuid()),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('cancels ACTIVE and DRAFT assessments when suspending/banning a user without refunding ACTIVE ones', async () => {
    const target = seedUser({ id: 'user-target-1', telegramId: 920001n });
    const partner = seedUser({ id: 'user-partner-1', telegramId: 920002n });

    const draftAsmtId = state.nextUuid();
    const activeAsmtId = state.nextUuid();
    const completedAsmtId = state.nextUuid();

    state.assessments.set(draftAsmtId, {
      id: draftAsmtId,
      creatorId: target.id,
      status: AssessmentStatus.DRAFT,
    });
    state.assessments.set(activeAsmtId, {
      id: activeAsmtId,
      creatorId: partner.id,
      status: AssessmentStatus.ACTIVE,
    });
    state.assessments.set(completedAsmtId, {
      id: completedAsmtId,
      creatorId: target.id,
      status: AssessmentStatus.COMPLETED,
    });

    const pendingInvId = state.nextUuid();
    state.invitations.set(pendingInvId, {
      id: pendingInvId,
      assessmentId: draftAsmtId,
      creatorId: target.id,
      status: InvitationStatus.PENDING,
    });

    state.participants.push(
      {
        id: state.nextUuid(),
        assessmentId: draftAsmtId,
        userId: target.id,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.ACCEPTED,
      },
      {
        id: state.nextUuid(),
        assessmentId: activeAsmtId,
        userId: partner.id,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.ACCEPTED,
      },
      {
        id: state.nextUuid(),
        assessmentId: activeAsmtId,
        userId: target.id,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.IN_PROGRESS,
      },
      {
        id: state.nextUuid(),
        assessmentId: completedAsmtId,
        userId: target.id,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.COMPLETED,
      },
    );

    const res = await moderationService.moderateUserAccount(MODERATOR, target.id, {
      action: 'SUSPEND',
      reason: 'Policy violation',
    });

    expect(res.newStatus).toBe(AccountStatus.SUSPENDED);
    expect(res.cancelledOpenAssessments).toBe(2);
    expect(state.assessments.get(draftAsmtId).status).toBe(AssessmentStatus.CANCELLED);
    expect(state.assessments.get(activeAsmtId).status).toBe(AssessmentStatus.CANCELLED);
    expect(state.assessments.get(completedAsmtId).status).toBe(AssessmentStatus.COMPLETED);
    expect(state.invitations.get(pendingInvId).status).toBe(InvitationStatus.REVOKED);

    // Only the DRAFT assessment triggers an allowance refund; ACTIVE is NOT refunded
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(refundSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ assessmentId: draftAsmtId }),
    );
  });

  it('cancels ACTIVE assessment without refund when moderator rejects a custom question', async () => {
    const creator = seedUser({ id: 'user-cq-1', telegramId: 930001n });
    const activeAsmtId = state.nextUuid();
    const cqId = state.nextUuid();

    state.assessments.set(activeAsmtId, {
      id: activeAsmtId,
      creatorId: creator.id,
      status: AssessmentStatus.ACTIVE,
    });
    state.participants.push({
      id: state.nextUuid(),
      assessmentId: activeAsmtId,
      userId: creator.id,
      role: ParticipantRole.CREATOR,
      status: ParticipantStatus.IN_PROGRESS,
    });
    state.customQuestions.set(cqId, {
      id: cqId,
      assessmentId: activeAsmtId,
      creatorId: creator.id,
      questionText: 'Bad question',
      moderationStatus: CustomQuestionModerationStatus.PENDING,
    });

    await moderationService.reviewCustomQuestion(MODERATOR, cqId, {
      decision: CustomQuestionModerationStatus.REJECTED,
      reason: 'Prohibited content',
    });

    expect(state.assessments.get(activeAsmtId).status).toBe(AssessmentStatus.CANCELLED);
    expect(refundSpy).not.toHaveBeenCalled();
  });

  it('prevents SCORING_ADMIN from bypassing moderator approval or prohibited terms', async () => {
    const creator = seedUser({ id: 'user-score-1' });
    const asmtId = state.nextUuid();

    function seedCustomQWithRules(
      moderationStatus: CustomQuestionModerationStatus,
      questionText: string,
    ) {
      const cqId = state.nextUuid();
      const opt1Id = state.nextUuid();
      const opt2Id = state.nextUuid();
      state.customQuestions.set(cqId, {
        id: cqId,
        assessmentId: asmtId,
        creatorId: creator.id,
        sourceLanguage: Language.ENGLISH,
        questionText,
        moderationStatus,
        defaultWeightSnapshot: 1,
      });
      state.customOptions.push(
        { id: opt1Id, customQuestionId: cqId, displayOrder: 1, optionText: 'Yes' },
        { id: opt2Id, customQuestionId: cqId, displayOrder: 2, optionText: 'No' },
      );
      state.customIndividualRules.push(
        { id: state.nextUuid(), customQuestionId: cqId, customAnswerOptionId: opt1Id, points: 10 },
        { id: state.nextUuid(), customQuestionId: cqId, customAnswerOptionId: opt2Id, points: 5 },
      );
      state.customCompatibilityRules.push(
        { id: state.nextUuid(), customQuestionId: cqId, optionAId: opt1Id, optionBId: opt1Id, compatibilityPoints: 10 },
        { id: state.nextUuid(), customQuestionId: cqId, optionAId: opt1Id, optionBId: opt2Id, compatibilityPoints: 5 },
        { id: state.nextUuid(), customQuestionId: cqId, optionAId: opt2Id, optionBId: opt2Id, compatibilityPoints: 10 },
      );
      return cqId;
    }

    const pendingId = seedCustomQWithRules(
      CustomQuestionModerationStatus.PENDING,
      'Pending moderation text',
    );
    await expect(
      customScoringService.approveCustomQuestionWithScoring(SCORING_ADMIN, pendingId),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(state.customQuestions.get(pendingId).moderationStatus).toBe(
      CustomQuestionModerationStatus.PENDING,
    );

    const rejectedId = seedCustomQWithRules(
      CustomQuestionModerationStatus.REJECTED,
      'Rejected question text',
    );
    await expect(
      customScoringService.approveCustomQuestionWithScoring(SCORING_ADMIN, rejectedId),
    ).rejects.toMatchObject({ statusCode: 409 });

    const termId = state.nextUuid();
    state.prohibitedTerms.set(termId, {
      id: termId,
      term: 'forbiddenword',
      language: null,
      isRegex: false,
      isActive: true,
    });
    const flaggedId = seedCustomQWithRules(
      CustomQuestionModerationStatus.APPROVED,
      'Question containing forbiddenword here',
    );
    await expect(
      customScoringService.approveCustomQuestionWithScoring(SCORING_ADMIN, flaggedId),
    ).rejects.toMatchObject({ statusCode: 409 });

    const cleanId = seedCustomQWithRules(
      CustomQuestionModerationStatus.APPROVED,
      'Clean family communication question?',
    );
    const approved = await customScoringService.approveCustomQuestionWithScoring(
      SCORING_ADMIN,
      cleanId,
    );
    expect(approved.moderationStatus).toBe(CustomQuestionModerationStatus.APPROVED);
  });

  it('validates regex syntax and rejects ReDoS-prone regex patterns in moderation terms', async () => {
    expect(() => compileSafeModerationRegex('(a+)+')).toThrowError();
    expect(() => compileSafeModerationRegex('(.*)*')).toThrowError();
    expect(() => compileSafeModerationRegex('(a|aa)+')).toThrowError();
    expect(() => compileSafeModerationRegex('([a-z]+){2,}')).toThrowError();
    expect(() => compileSafeModerationRegex('(foo)\\1')).toThrowError();
    expect(() => compileSafeModerationRegex('a{100}')).toThrowError();
    expect(() => compileSafeModerationRegex('(unclosed')).toThrowError();

    // Valid safe regexes compile normally
    expect(compileSafeModerationRegex('\\b(spam|scam)\\b').test('This is SPAM')).toBe(true);
    expect(compileSafeModerationRegex('bad\\s+word').test('bad   word')).toBe(true);

    // createProhibitedTerm rejects ReDoS pattern
    await expect(
      moderationService.createProhibitedTerm(MODERATOR, {
        term: '(a+)+',
        isRegex: true,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Create literal unsafe string, then update isRegex -> true without changing term -> rejected!
    const created = await moderationService.createProhibitedTerm(MODERATOR, {
      term: '(.*)*',
      isRegex: false,
    });
    await expect(
      moderationService.updateProhibitedTerm(MODERATOR, created.id, {
        isRegex: true,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Runtime matching ignores pre-existing malformed/unsafe regex rows without throwing
    state.prohibitedTerms.set('bad-row', {
      id: 'bad-row',
      term: '(a+)+',
      language: null,
      isRegex: true,
      isActive: true,
    });
    const hits = await moderationService.findMatchingProhibitedTermsInTx(mockPrisma, [
      { text: 'aaaaaaaaaaaaaaaaaaaa!', language: Language.ENGLISH },
    ]);
    expect(hits).toEqual([]);
  });
});
