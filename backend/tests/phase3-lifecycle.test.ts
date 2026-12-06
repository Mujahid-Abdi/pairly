import {
  AccountStatus,
  AllowanceType,
  AssessmentQuestionSource,
  AssessmentStatus,
  ChangeRequestType,
  Gender,
  InvitationStatus,
  InvitationType,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
  SystemSettingKey,
} from '@prisma/client';
import type { Context } from 'telegraf';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockPrisma, sendTelegramMock, refundSpy } = vi.hoisted(() => {
  let seq = 1;
  const nextUuid = () => {
    const hex = (seq++).toString(16).padStart(12, '0');
    return `33333333-3333-4333-8333-${hex}`;
  };

  const state = {
    users: new Map<string, any>(),
    userBlocks: [] as any[],
    changeRequests: [] as any[],
    religionCombinations: new Map<ReligionCombinationCode, any>(),
    questions: new Map<string, any>(),
    assessments: new Map<string, any>(),
    participants: [] as any[],
    assessmentQuestions: [] as any[],
    invitations: new Map<string, any>(),
    approvedChannels: new Map<string, any>(),
    anonRequests: [] as any[],
    anonConsents: new Map<string, any>(),
    botSessions: new Map<string, any>(),
    systemSettings: new Map<SystemSettingKey, any>(),
    allowanceBuckets: new Map<string, any>(),
    allowanceTransactions: [] as any[],
    notifications: [] as any[],
  };

  function reset() {
    state.users.clear();
    state.userBlocks = [];
    state.changeRequests = [];
    state.religionCombinations.clear();
    state.questions.clear();
    state.assessments.clear();
    state.participants = [];
    state.assessmentQuestions = [];
    state.invitations.clear();
    state.approvedChannels.clear();
    state.anonRequests = [];
    state.anonConsents.clear();
    state.botSessions.clear();
    state.systemSettings.clear();
    state.allowanceBuckets.clear();
    state.allowanceTransactions = [];
    state.notifications = [];
  }

  const sendTelegramMock = vi.fn(async () => true);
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
        const updated = { ...u, ...data, updatedAt: new Date() };
        state.users.set(u.id, updated);
        return updated;
      }),
    },
    registrationProgress: { findUnique: vi.fn(async () => null) },
    userAccountChangeRequest: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          state.changeRequests.find(
            (r) =>
              r.userId === where.userId &&
              r.requestType === where.requestType &&
              r.status === where.status,
          ) ?? null
        );
      }),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.changeRequests.push(created);
        return created;
      }),
    },
    userBlock: {
      findFirst: vi.fn(async ({ where }: any) => {
        return (
          state.userBlocks.find(
            (b) =>
              b.isActive &&
              where.OR?.some(
                (pair: any) =>
                  pair.blockerId === b.blockerId && pair.blockedId === b.blockedId,
              ),
          ) ?? null
        );
      }),
    },
    systemSetting: {
      findUnique: vi.fn(async ({ where }: any) => state.systemSettings.get(where.key) ?? null),
    },
    religionCombination: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where.code) return state.religionCombinations.get(where.code) ?? null;
        for (const rc of state.religionCombinations.values()) {
          if (rc.id === where.id) return rc;
        }
        return null;
      }),
    },
    question: {
      findMany: vi.fn(async () => [...state.questions.values()]),
    },
    individualScoringRule: { findMany: vi.fn(async () => []) },
    compatibilityScoringRule: { findMany: vi.fn(async () => []) },
    assessment: {
      create: vi.fn(async ({ data }: any) => {
        const now = new Date();
        const created = { id: nextUuid(), ...data, deletedAt: null, createdAt: now, updatedAt: now };
        state.assessments.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        const a = state.assessments.get(where.id);
        if (!a) return null;
        let rc = null;
        for (const c of state.religionCombinations.values()) {
          if (c.id === a.religionCombinationId) rc = c;
        }
        const out: any = { ...a, religionCombination: rc };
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
          out.questions = state.assessmentQuestions
            .filter((q) => q.assessmentId === a.id)
            .sort((x, y) => x.displayOrder - y.displayOrder);
        }
        if (include?.invitations) {
          out.invitations = [...state.invitations.values()].filter(
            (i) =>
              i.assessmentId === a.id &&
              (!include.invitations.where?.status?.in ||
                include.invitations.where.status.in.includes(i.status)),
          );
        }
        return out;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, a] of state.assessments.entries()) {
          if (where.id && a.id !== where.id) continue;
          if (where.status && a.status !== where.status) continue;
          state.assessments.set(id, { ...a, ...data, updatedAt: new Date() });
          count += 1;
        }
        return { count };
      }),
    },
    assessmentParticipant: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, deletedAt: null, completedAt: null, createdAt: new Date() };
        state.participants.push(created);
        return created;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        state.participants = state.participants.map((p) => {
          if (where.assessmentId && p.assessmentId !== where.assessmentId) return p;
          if (where.userId && p.userId !== where.userId) return p;
          if (where.role && p.role !== where.role) return p;
          if (where.status?.in && !where.status.in.includes(p.status)) return p;
          count += 1;
          return { ...p, ...data };
        });
        return { count };
      }),
    },
    assessmentQuestion: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.assessmentQuestions.push(created);
        return created;
      }),
    },
    customQuestion: { findMany: vi.fn(async () => []) },
    invitation: {
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data, createdAt: new Date() };
        state.invitations.set(created.id, created);
        return created;
      }),
      findUnique: vi.fn(async ({ where, include }: any) => {
        for (const inv of state.invitations.values()) {
          if (
            (where.id && inv.id === where.id) ||
            (where.inviteToken && inv.inviteToken === where.inviteToken)
          ) {
            const out: any = { ...inv };
            if (include?.creator) out.creator = state.users.get(inv.creatorId);
            if (include?.targetUser) {
              out.targetUser = inv.targetUserId
                ? state.users.get(inv.targetUserId) ?? null
                : null;
            }
            if (include?.assessment) {
              const a = state.assessments.get(inv.assessmentId);
              out.assessment = {
                ...a,
                questions: state.assessmentQuestions.filter((q) => q.assessmentId === a.id),
              };
            }
            return out;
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
    approvedTelegramChannel: {
      findMany: vi.fn(async ({ where }: any = {}) =>
        [...state.approvedChannels.values()].filter((c) =>
          where?.isActive !== undefined ? c.isActive === where.isActive && c.revokedAt === null : true,
        ),
      ),
      findUnique: vi.fn(async ({ where }: any) => state.approvedChannels.get(where.id) ?? null),
      findFirst: vi.fn(async () => [...state.approvedChannels.values()][0] ?? null),
    },
    assessmentResult: {
      findUnique: vi.fn(async () => ({
        pairwiseCompatibilityScore: new Prisma.Decimal('88.00'),
        averageIndividualScore: new Prisma.Decimal('82.00'),
      })),
    },
    anonymousReportRequest: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.anonRequests.push(created);
        return created;
      }),
    },
    anonymousReportConsent: {
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const key = `${where.assessmentId_participantId.assessmentId}:${where.assessmentId_participantId.participantId}`;
        const existing = state.anonConsents.get(key);
        const row = existing ? { ...existing, ...update } : { id: nextUuid(), ...create };
        state.anonConsents.set(key, row);
        return row;
      }),
    },
    botSessionState: {
      findUnique: vi.fn(async ({ where }: any) => {
        const key = `${where.telegramId_flowKind.telegramId}:${where.telegramId_flowKind.flowKind}`;
        return state.botSessions.get(key) ?? null;
      }),
      upsert: vi.fn(async ({ where, update, create }: any) => {
        const key = `${where.telegramId_flowKind.telegramId}:${where.telegramId_flowKind.flowKind}`;
        const existing = state.botSessions.get(key);
        const row = existing ? { ...existing, ...update } : { id: nextUuid(), ...create };
        state.botSessions.set(key, row);
        return row;
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const key = `${where.telegramId}:${where.flowKind}`;
        const existed = state.botSessions.delete(key);
        return { count: existed ? 1 : 0 };
      }),
    },
    allowanceBucket: {
      findMany: vi.fn(async ({ where }: any) =>
        [...state.allowanceBuckets.values()].filter((b) => b.userId === where.userId),
      ),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const [id, b] of state.allowanceBuckets.entries()) {
          if (where.id && b.id !== where.id) continue;
          if (b.remainingAmount >= (where.remainingAmount?.gte ?? 1)) {
            state.allowanceBuckets.set(id, {
              ...b,
              remainingAmount: b.remainingAmount - (data.remainingAmount?.decrement ?? 1),
            });
            count += 1;
          }
        }
        return { count };
      }),
      findUnique: vi.fn(async ({ where }: any) => state.allowanceBuckets.get(where.id) ?? null),
    },
    allowanceTransaction: {
      findUnique: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.allowanceTransactions.push(created);
        return created;
      }),
    },
    userPackage: { findMany: vi.fn(async () => []) },
    notification: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => {
        const created = { id: nextUuid(), ...data };
        state.notifications.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
  };

  return { state: Object.assign(state, { reset, nextUuid }), mockPrisma, sendTelegramMock, refundSpy };
});

vi.mock('../src/database/prisma', () => ({ prisma: mockPrisma }));
vi.mock('../src/bot/notifications', () => ({
  sendTelegramNotification: sendTelegramMock,
}));
vi.mock('../src/modules/allowances/allowance.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/modules/allowances/allowance.service')>();
  return {
    ...actual,
    allowanceService: {
      ...actual.allowanceService,
      syncUserAllowancesInTx: vi.fn(async () => []),
      refundAllowanceForAssessmentInTx: refundSpy,
    },
  };
});

import {
  clearAnsweringSession,
  handleCancelActiveAssessmentAction,
  handleRequestAnonymousReportAction,
  handleRequestAnonymousReportWithChannelAction,
} from '../src/bot/assessmentParticipationHandlers';
import {
  clearAssessmentDraft,
  getAssessmentDraft,
  handleNewAssessmentCommand,
  handleOpenShareableLinkAction,
  handleQuantitySelection,
  handleWizardAction,
} from '../src/bot/assessmentWizard';
import { getBotMessages } from '../src/bot/i18n';
import {
  clearProfileDraft,
  handleLanguageCommand,
  handleProfileAction,
  handleProfileCommand,
  handleProfileWizardTextInput,
  handleRequestReligionChangeAction,
  handleSetLanguagePreferenceAction,
} from '../src/bot/profileHandlers';
import {
  deleteBotSessionState,
  loadBotSessionState,
  saveBotSessionState,
} from '../src/bot/sessionStore';
import { assessmentParticipationService } from '../src/modules/assessments/assessment.participation.service';
import { assessmentService } from '../src/modules/assessments/assessment.service';
import { invitationService } from '../src/modules/invitations/invitation.service';

describe('Phase 3 missing lifecycle, localization, self-service & session persistence', () => {
  beforeEach(() => {
    state.reset();
    sendTelegramMock.mockClear();
    refundSpy.mockClear();
  });

  function seedCommonSetup() {
    const creator = {
      id: 'user-p3-cr',
      telegramId: 980001n,
      telegramUsername: null, // User without Telegram @username!
      displayName: 'Yonas',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
      dateOfBirth: new Date('1994-05-01'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date('2026-01-01'),
    };
    const sameGenderUser = {
      id: 'user-p3-male',
      telegramId: 980002n,
      telegramUsername: 'male_other',
      displayName: 'Daniel',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.MALE,
      dateOfBirth: new Date('1993-01-01'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date('2026-01-01'),
    };
    const eligibleFemale = {
      id: 'user-p3-fem',
      telegramId: 980003n,
      telegramUsername: null,
      displayName: 'Bontu',
      preferredLanguage: Language.AFAN_OROMO,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-03-10'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date('2026-01-01'),
    };

    state.users.set(creator.id, creator);
    state.users.set(sameGenderUser.id, sameGenderUser);
    state.users.set(eligibleFemale.id, eligibleFemale);

    const rc = {
      id: 'rc-mc-p3',
      code: ReligionCombinationCode.MUSLIM_CHRISTIAN,
      questionProportion: new Prisma.Decimal('50.00'),
      isActive: true,
    };
    state.religionCombinations.set(rc.code, rc);

    state.systemSettings.set(SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES, {
      key: SystemSettingKey.AVAILABLE_QUESTION_QUANTITIES,
      value: { quantities: [{ count: 1, isEnabled: true }] },
    });
    state.systemSettings.set(SystemSettingKey.INVITATION_EXPIRY, {
      key: SystemSettingKey.INVITATION_EXPIRY,
      value: { expiryHours: 48 },
    });
    state.systemSettings.set(SystemSettingKey.AVERAGE_ANSWERING_TIME, {
      key: SystemSettingKey.AVERAGE_ANSWERING_TIME,
      value: { secondsPerQuestion: 45 },
    });

    const stdQId = state.nextUuid();
    state.questions.set(stdQId, {
      id: stdQId,
      code: 'OPEN_LINK_Q1',
      status: QuestionStatus.APPROVED,
      isActive: true,
      importanceWeight: new Prisma.Decimal('1'),
      translations: [
        { language: Language.ENGLISH, text: 'Family goals?' },
        { language: Language.AFAN_OROMO, text: 'Kaayyoo maatii?' },
      ],
      answerOptions: [
        {
          id: 'opt-o-1',
          optionKey: 'A',
          displayOrder: 1,
          isActive: true,
          translations: [
            { language: Language.ENGLISH, label: 'Shared' },
            { language: Language.AFAN_OROMO, label: 'Waloo' },
          ],
        },
        {
          id: 'opt-o-2',
          optionKey: 'B',
          displayOrder: 2,
          isActive: true,
          translations: [
            { language: Language.ENGLISH, label: 'Separate' },
            { language: Language.AFAN_OROMO, label: 'Adda addaa' },
          ],
        },
      ],
      applicabilities: [
        { religionCombinationId: rc.id, isApplicable: true, proportionWeight: new Prisma.Decimal('1') },
      ],
    });

    state.allowanceBuckets.set('welcome-p3', {
      id: 'welcome-p3',
      userId: creator.id,
      allowanceType: AllowanceType.WELCOME,
      remainingAmount: 2,
      isActive: true,
      expiresAt: null,
      createdAt: new Date('2026-01-01'),
    });

    return { creator, sameGenderUser, eligibleFemale };
  }

  it('supports unbound SHAREABLE_LINK creation without @username, validates on accept, and enforces post-block answer reveal denial', async () => {
    const { creator, sameGenderUser, eligibleFemale } = seedCommonSetup();

    // Create assessment WITHOUT partnerUserId
    const draft = await assessmentService.createAssessment({
      creatorUserId: creator.id,
      questionCount: 1,
    });
    expect(draft.participants).toHaveLength(1);
    expect(draft.questions).toHaveLength(0);

    // TELEGRAM_USERNAME fails for unbound draft; SHAREABLE_LINK succeeds
    await expect(
      invitationService.createInvitation({
        assessmentId: draft.id,
        creatorUserId: creator.id,
        invitationType: InvitationType.TELEGRAM_USERNAME,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    const createdInv = await invitationService.createInvitation({
      assessmentId: draft.id,
      creatorUserId: creator.id,
      invitationType: InvitationType.SHAREABLE_LINK,
    });
    expect(createdInv.invitation.targetTelegramUsername).toBeNull();

    // Self-accept & same-gender preview rejected cleanly
    await expect(
      invitationService.previewInvitationByToken(creator.telegramId, createdInv.shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(
      invitationService.previewInvitationByToken(
        sameGenderUser.telegramId,
        createdInv.shareToken,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Eligible female cannot sabotage unbound shareable link via decline
    await expect(
      invitationService.declineInvitation(eligibleFemale.telegramId, createdInv.shareToken),
    ).rejects.toMatchObject({ statusCode: 403 });

    // Eligible female previews & accepts unbound link -> binds partner & snapshots questions
    const preview = await invitationService.previewInvitationByToken(
      eligibleFemale.telegramId,
      createdInv.shareToken,
    );
    expect(preview.totalQuestionCount).toBe(1);

    const accepted = await invitationService.acceptInvitation(
      eligibleFemale.telegramId,
      createdInv.shareToken,
    );
    expect(accepted.assessmentStatus).toBe(AssessmentStatus.ACTIVE);
    expect(state.assessments.get(draft.id).religionCombinationId).toBe('rc-mc-p3');
    expect(state.assessmentQuestions.filter((q) => q.assessmentId === draft.id)).toHaveLength(1);

    // Post-completion block prevents viewing revealed answers
    state.assessments.get(draft.id).status = AssessmentStatus.COMPLETED;
    state.userBlocks.push({
      id: state.nextUuid(),
      blockerId: eligibleFemale.id,
      blockedId: creator.id,
      isActive: true,
    });
    await expect(
      assessmentParticipationService.getPartnerRevealedAnswers(draft.id, creator.id),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('cancels ACTIVE assessment via participant flow with zero refund and notifies partner in their language', async () => {
    const { creator, eligibleFemale } = seedCommonSetup();
    const draft = await assessmentService.createAssessment({
      creatorUserId: creator.id,
      partnerUserId: eligibleFemale.id,
      questionCount: 1,
    });
    state.assessments.get(draft.id).status = AssessmentStatus.ACTIVE;

    const replies: string[] = [];
    const ctx = {
      from: { id: Number(creator.telegramId), is_bot: false },
      reply: vi.fn(async (t: string) => {
        replies.push(t);
        return {};
      }),
    } as unknown as Context;

    await handleCancelActiveAssessmentAction(ctx, creator.telegramId, draft.id);

    expect(state.assessments.get(draft.id).status).toBe(AssessmentStatus.CANCELLED);
    expect(refundSpy).not.toHaveBeenCalled();
    expect(replies[0]).toContain('cancelled this active assessment');
    expect(sendTelegramMock).toHaveBeenCalledWith(
      eligibleFemale.telegramId,
      getBotMessages(Language.AFAN_OROMO).assessmentCancelledByPartner('Yonas'),
    );
  });

  it('records AnonymousReportConsent and presents channel selector when multiple approved channels exist', async () => {
    const { creator, eligibleFemale } = seedCommonSetup();
    const asmtId = state.nextUuid();
    state.assessments.set(asmtId, {
      id: asmtId,
      creatorId: creator.id,
      status: AssessmentStatus.COMPLETED,
      deletedAt: null,
    });
    state.participants.push(
      {
        id: 'part-anon-1',
        assessmentId: asmtId,
        userId: creator.id,
        role: ParticipantRole.CREATOR,
        status: ParticipantStatus.COMPLETED,
        deletedAt: null,
      },
      {
        id: 'part-anon-2',
        assessmentId: asmtId,
        userId: eligibleFemale.id,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.COMPLETED,
        deletedAt: null,
      },
    );

    const ch1 = state.nextUuid();
    const ch2 = state.nextUuid();
    state.approvedChannels.set(ch1, {
      id: ch1,
      channelTitle: 'Channel One',
      channelUsername: '@chan_one',
      isActive: true,
      revokedAt: null,
    });
    state.approvedChannels.set(ch2, {
      id: ch2,
      channelTitle: 'Channel Two',
      channelUsername: null,
      isActive: true,
      revokedAt: null,
    });

    const replies: Array<{ text: string; extra?: any }> = [];
    const ctx = {
      from: { id: Number(creator.telegramId), is_bot: false },
      reply: vi.fn(async (t: string, extra?: any) => {
        replies.push({ text: t, extra });
        return {};
      }),
    } as unknown as Context;

    await handleRequestAnonymousReportAction(ctx, creator.telegramId, asmtId);
    expect(replies[0]?.text).toContain('Select an approved Telegram channel');
    expect(state.anonRequests).toHaveLength(0);

    await handleRequestAnonymousReportWithChannelAction(
      ctx,
      creator.telegramId,
      asmtId,
      ch2,
    );
    expect(state.anonRequests).toHaveLength(1);
    expect(state.anonRequests[0]?.channelId).toBe(ch2);
    expect(state.anonConsents.get(`${asmtId}:part-anon-1`)?.consented).toBe(true);
  });

  it('supports self-service /language switching, /profile display name edits, and protected change requests', async () => {
    const { creator } = seedCommonSetup();
    const replies: string[] = [];
    const ctx = {
      from: { id: Number(creator.telegramId), is_bot: false },
      reply: vi.fn(async (t: string) => {
        replies.push(t);
        return {};
      }),
    } as unknown as Context;

    await handleLanguageCommand(ctx, creator.telegramId);
    await handleSetLanguagePreferenceAction(ctx, creator.telegramId, Language.AMHARIC);
    expect(state.users.get(creator.id).preferredLanguage).toBe(Language.AMHARIC);
    expect(replies[1]).toBe(
      getBotMessages(Language.AMHARIC).languageUpdatedNotice(
        getBotMessages(Language.AMHARIC).languageName,
      ),
    );

    await handleProfileCommand(ctx, creator.telegramId);
    await handleProfileAction(ctx, creator.telegramId, 'edit_name');
    await handleProfileWizardTextInput(ctx, creator.telegramId, 'Yonas Updated');
    expect(state.users.get(creator.id).displayName).toBe('Yonas Updated');

    await handleRequestReligionChangeAction(ctx, creator.telegramId, Religion.MUSLIM);
    expect(state.changeRequests).toHaveLength(1);
    expect(state.changeRequests[0]?.requestType).toBe(ChangeRequestType.RELIGION);
    expect(state.changeRequests[0]?.requestedReligion).toBe(Religion.MUSLIM);
  });

  it('persists wizard sessions in BotSessionState and completes open-link wizard cleanly after cache clear', async () => {
    const { creator } = seedCommonSetup();
    clearAssessmentDraft(creator.telegramId);
    clearProfileDraft(creator.telegramId);
    clearAnsweringSession(creator.telegramId);

    const replies: string[] = [];
    const ctx = {
      from: { id: Number(creator.telegramId), is_bot: false },
      reply: vi.fn(async (t: string) => {
        replies.push(t);
        return {};
      }),
    } as unknown as Context;

    await handleNewAssessmentCommand(ctx, creator.telegramId);
    await handleOpenShareableLinkAction(ctx, creator.telegramId);

    // Simulate process restart by verifying BotSessionState persisted in DB
    const stored = await loadBotSessionState<any>(creator.telegramId, 'ASSESSMENT_WIZARD');
    expect(stored?.isOpenShareableLink).toBe(true);
    expect(getAssessmentDraft(creator.telegramId)?.isOpenShareableLink).toBe(true);

    await handleQuantitySelection(ctx, creator.telegramId, 1);
    await handleWizardAction(ctx, creator.telegramId, 'confirm');

    expect(state.assessments.size).toBe(1);

    // Also verify sessionStore save + delete directly
    await saveBotSessionState(999999n, 'TEST_FLOW', { step: 'ONE' });
    expect(await loadBotSessionState<{ step: string }>(999999n, 'TEST_FLOW')).toEqual({
      step: 'ONE',
    });
    await deleteBotSessionState(999999n, 'TEST_FLOW');
    expect(await loadBotSessionState(999999n, 'TEST_FLOW')).toBeNull();
  });
});
