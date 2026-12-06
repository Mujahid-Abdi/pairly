import {
  AccountStatus,
  AiQuestionReviewStatus,
  AssessmentGenerationMode,
  AssessmentStatus,
  AssessmentType,
  ChangeRequestStatus,
  ChangeRequestType,
  CustomQuestionModerationStatus,
  InvitationStatus,
  InvitationType,
  Language,
  ParticipantRole,
  ParticipantStatus,
} from '@prisma/client';
import { Markup } from 'telegraf';
import { getBotMessages } from '../../bot/i18n';
import { sendTelegramNotification } from '../../bot/notifications';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { allowanceService } from '../allowances/allowance.service';
import {
  generateAndSnapshotPersonalizedQuestionsInTx,
  selectAndSnapshotStandardQuestionsInTx,
  validateAndLoadCategoriesInTx,
  validateParticipantsEligibility,
} from '../assessments/assessment.service';
import { determineReligionCombinationCode } from '../assessments/questionSelection.service';
import { validateMinimumAge } from '../users/user.service';
import { notificationService } from '../notifications/notification.service';
import { invitationSettingsService } from './invitation.settings.service';
import { generateInvitationToken, hashInvitationToken } from './invitation.token';
import type {
  AcceptInvitationResult,
  CreateInvitationInput,
  CreateInvitationResult,
  DeclineInvitationResult,
  InvitationPreviewDto,
  InvitationSummaryDto,
  RevokeInvitationResult,
} from './invitation.types';

function toInvitationSummaryDto(inv: {
  id: string;
  assessmentId: string;
  creatorId: string;
  invitationType: InvitationType;
  status: InvitationStatus;
  targetTelegramUsername: string | null;
  personalMessage: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): InvitationSummaryDto {
  return {
    id: inv.id,
    assessmentId: inv.assessmentId,
    creatorId: inv.creatorId,
    invitationType: inv.invitationType,
    status: inv.status,
    targetTelegramUsername: inv.targetTelegramUsername,
    personalMessage: inv.personalMessage,
    expiresAt: inv.expiresAt,
    acceptedAt: inv.acceptedAt,
    declinedAt: inv.declinedAt,
    revokedAt: inv.revokedAt,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
}

async function expireSingleInvitation(
  invitationId: string,
  assessmentId: string,
  now: Date,
): Promise<{
  expired: boolean;
  creator?: { telegramId: bigint; preferredLanguage: Language };
  target?: { telegramId: bigint; preferredLanguage: Language } | null;
}> {
  const result = await prisma.$transaction(async (tx) => {
    const invUpdate = await tx.invitation.updateMany({
      where: {
        id: invitationId,
        status: InvitationStatus.PENDING,
        expiresAt: { lte: now },
      },
      data: { status: InvitationStatus.EXPIRED },
    });

    if (invUpdate.count !== 1) {
      return { expired: false };
    }

    await tx.assessment.updateMany({
      where: {
        id: assessmentId,
        status: AssessmentStatus.DRAFT,
      },
      data: {
        status: AssessmentStatus.EXPIRED,
        expiresAt: now,
      },
    });

    await tx.assessmentParticipant.updateMany({
      where: {
        assessmentId,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.PENDING,
      },
      data: { status: ParticipantStatus.CANCELLED },
    });

    await allowanceService.refundAllowanceForAssessmentInTx(tx, {
      assessmentId,
      invitationId,
      reason: 'Invitation expired before acceptance',
      now,
    });

    const loaded = await tx.invitation.findUnique({
      where: { id: invitationId },
      include: {
        creator: { select: { telegramId: true, preferredLanguage: true } },
        targetUser: { select: { telegramId: true, preferredLanguage: true } },
      },
    });

    return {
      expired: true,
      creator: loaded?.creator,
      target: loaded?.targetUser,
    };
  });

  if (result.expired && result.creator) {
    await sendTelegramNotification(
      result.creator.telegramId,
      getBotMessages(result.creator.preferredLanguage).invitationExpiredCreator,
    );
    if (result.target) {
      await sendTelegramNotification(
        result.target.telegramId,
        getBotMessages(result.target.preferredLanguage).invitationExpiredRecipient,
      );
    }
  }

  return result;
}

async function invalidateForTelegramAccountChange(
  invitationId: string,
  assessmentId: string,
  creator: { id: string; telegramId: bigint; preferredLanguage: Language },
  target: { telegramId: bigint; preferredLanguage: Language } | null,
  oldTargetTelegramId: bigint | null,
  now: Date,
): Promise<void> {
  const updated = await prisma.$transaction(async (tx) => {
    const invUpdate = await tx.invitation.updateMany({
      where: { id: invitationId, status: InvitationStatus.PENDING },
      data: { status: InvitationStatus.REVOKED, revokedAt: now },
    });

    if (invUpdate.count !== 1) {
      return false;
    }

    await tx.assessment.updateMany({
      where: { id: assessmentId, status: AssessmentStatus.DRAFT },
      data: {
        status: AssessmentStatus.CANCELLED,
        cancelledAt: now,
        cancelledByUserId: creator.id,
        cancellationReason:
          'Recipient Telegram account changed before invitation acceptance',
      },
    });

    await tx.assessmentParticipant.updateMany({
      where: {
        assessmentId,
        role: ParticipantRole.INVITED,
        status: ParticipantStatus.PENDING,
      },
      data: { status: ParticipantStatus.CANCELLED },
    });

    await allowanceService.refundAllowanceForAssessmentInTx(tx, {
      assessmentId,
      invitationId,
      reason: 'Recipient Telegram account changed before acceptance',
      now,
    });

    return true;
  });

  if (updated) {
    await sendTelegramNotification(
      creator.telegramId,
      getBotMessages(creator.preferredLanguage).invitationAccountChangedInvalid,
    );
    if (target) {
      await sendTelegramNotification(
        target.telegramId,
        getBotMessages(target.preferredLanguage).invitationAccountChangedInvalid,
      );
    }
    if (oldTargetTelegramId && (!target || target.telegramId !== oldTargetTelegramId)) {
      await sendTelegramNotification(
        oldTargetTelegramId,
        getBotMessages(target?.preferredLanguage ?? Language.ENGLISH)
          .invitationAccountChangedInvalid,
      );
    }
  }
}

async function verifyInvitationRecipientAndValidity(
  callerTelegramId: bigint,
  rawToken: string,
  now: Date,
) {
  const caller = await prisma.user.findUnique({
    where: { telegramId: callerTelegramId },
    select: {
      id: true,
      telegramId: true,
      displayName: true,
      preferredLanguage: true,
      religion: true,
      gender: true,
      dateOfBirth: true,
      accountStatus: true,
    },
  });

  if (!caller) {
    throw new AppError(
      'Registration required before opening an invitation',
      403,
      { code: 'UNREGISTERED' },
    );
  }

  if (caller.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError(
      'Your account is not active',
      403,
      { code: 'ACCOUNT_INACTIVE' },
    );
  }

  const tokenHash = hashInvitationToken(rawToken);
  const invitation = await prisma.invitation.findUnique({
    where: { inviteToken: tokenHash },
    include: {
      creator: {
        select: {
          id: true,
          telegramId: true,
          displayName: true,
          preferredLanguage: true,
          religion: true,
          gender: true,
          dateOfBirth: true,
          accountStatus: true,
        },
      },
      targetUser: {
        select: {
          id: true,
          telegramId: true,
          displayName: true,
          preferredLanguage: true,
          religion: true,
          gender: true,
          dateOfBirth: true,
          accountStatus: true,
        },
      },
      assessment: {
        include: {
          questions: { select: { id: true } },
        },
      },
    },
  });

  if (!invitation) {
    throw new AppError('Invalid invitation link or token', 404, {
      code: 'INVALID_TOKEN',
    });
  }

  if (caller.id === invitation.creatorId) {
    throw new AppError('You cannot accept or decline your own invitation', 403, {
      code: 'SELF_ACCEPT',
    });
  }

  // Check if targetUser's Telegram account changed since invitation was created
  if (invitation.status === InvitationStatus.PENDING && invitation.targetUser) {
    const accountChanged =
      invitation.targetTelegramId !== null &&
      invitation.targetUser.telegramId !== invitation.targetTelegramId;

    const approvedTelegramChange = await prisma.userAccountChangeRequest.findFirst({
      where: {
        userId: invitation.targetUser.id,
        requestType: ChangeRequestType.TELEGRAM_ACCOUNT,
        status: ChangeRequestStatus.APPROVED,
        reviewedAt: { gt: invitation.createdAt },
      },
    });

    if (accountChanged || approvedTelegramChange) {
      await invalidateForTelegramAccountChange(
        invitation.id,
        invitation.assessmentId,
        invitation.creator,
        invitation.targetUser,
        invitation.targetTelegramId,
        now,
      );
      throw new AppError(
        'Invitation invalidated because recipient Telegram account changed',
        400,
        { code: 'ACCOUNT_CHANGED' },
      );
    }
  }

  if (invitation.targetUserId !== null) {
    if (
      caller.id !== invitation.targetUserId ||
      invitation.targetTelegramId === null ||
      callerTelegramId !== invitation.targetTelegramId
    ) {
      throw new AppError(
        'This invitation is restricted to the intended Telegram account',
        403,
        { code: 'WRONG_RECIPIENT' },
      );
    }
  } else {
    // Unbound SHAREABLE_LINK: verify caller eligibility and absence of blocks against creator
    validateParticipantsEligibility(invitation.creator, caller, now);

    const activeBlock = await prisma.userBlock.findFirst({
      where: {
        isActive: true,
        OR: [
          { blockerId: invitation.creatorId, blockedId: caller.id },
          { blockerId: caller.id, blockedId: invitation.creatorId },
        ],
      },
    });
    if (activeBlock) {
      throw new AppError(
        'Cannot open invitation due to an active user block',
        403,
        { code: 'BLOCKED' },
      );
    }
  }

  if (
    invitation.status === InvitationStatus.PENDING &&
    invitation.expiresAt.getTime() <= now.getTime()
  ) {
    await expireSingleInvitation(invitation.id, invitation.assessmentId, now);
    throw new AppError('This invitation has expired', 400, { code: 'EXPIRED' });
  }

  if (
    invitation.status !== InvitationStatus.PENDING ||
    invitation.assessment.status !== AssessmentStatus.DRAFT
  ) {
    throw new AppError(
      'This invitation is no longer active or has already been processed',
      409,
      { code: 'NOT_ACTIVE' },
    );
  }

  return { caller, invitation, tokenHash };
}

export const invitationService = {
  /**
   * Creates an immutable invitation for an existing DRAFT assessment owned by `creatorUserId`.
   */
  async createInvitation(
    input: CreateInvitationInput,
    now: Date = new Date(),
  ): Promise<CreateInvitationResult> {
    const { rawToken, tokenHash } = generateInvitationToken();

    const createdResult = await prisma.$transaction(async (tx) => {
      const assessment = await tx.assessment.findUnique({
        where: { id: input.assessmentId },
        include: {
          participants: {
            include: {
              user: {
                select: {
                  id: true,
                  telegramId: true,
                  telegramUsername: true,
                  displayName: true,
                  preferredLanguage: true,
                  religion: true,
                  gender: true,
                  dateOfBirth: true,
                  accountStatus: true,
                },
              },
            },
          },
          invitations: {
            where: {
              status: {
                in: [InvitationStatus.PENDING, InvitationStatus.ACCEPTED],
              },
            },
          },
        },
      });

      if (!assessment) {
        throw new AppError('Assessment not found', 404);
      }

      if (assessment.creatorId !== input.creatorUserId) {
        throw new AppError(
          'Only the assessment creator can create or manage its invitation',
          403,
        );
      }

      if (assessment.status !== AssessmentStatus.DRAFT) {
        throw new AppError(
          'Invitations can only be created for DRAFT assessments',
          409,
        );
      }

      if (assessment.invitations.length > 0) {
        throw new AppError(
          'An active or accepted invitation already exists for this assessment',
          409,
        );
      }

      const creatorParticipant = assessment.participants.find(
        (p) => p.role === ParticipantRole.CREATOR,
      );
      const invitedParticipant = assessment.participants.find(
        (p) => p.role === ParticipantRole.INVITED,
      );

      if (!creatorParticipant) {
        throw new AppError('Assessment participant records are incomplete', 400);
      }

      const creator = creatorParticipant.user;
      const partner = invitedParticipant?.user ?? null;

      if (partner) {
        validateParticipantsEligibility(creator, partner, now);

        const activeBlock = await tx.userBlock.findFirst({
          where: {
            isActive: true,
            OR: [
              { blockerId: creator.id, blockedId: partner.id },
              { blockerId: partner.id, blockedId: creator.id },
            ],
          },
        });
        if (activeBlock) {
          throw new AppError(
            'Cannot create invitation due to an active user block',
            403,
          );
        }
      } else {
        if (input.invitationType !== InvitationType.SHAREABLE_LINK) {
          throw new AppError(
            'This draft has no pre-selected partner and requires a shareable link invitation',
            400,
          );
        }
        if (creator.accountStatus !== AccountStatus.ACTIVE) {
          throw new AppError('Creator account is not active', 403);
        }
        validateMinimumAge(creator.dateOfBirth, 18, now);
      }

      // Enforce that only APPROVED custom questions may appear in invitations.
      if (typeof tx.customQuestion?.findMany === 'function') {
        const unapprovedCustomQuestions = await tx.customQuestion.findMany({
          where: {
            assessmentId: assessment.id,
            moderationStatus: { not: CustomQuestionModerationStatus.APPROVED },
          },
          select: { id: true, slotNumber: true, moderationStatus: true },
        });
        if (unapprovedCustomQuestions.length > 0) {
          throw new AppError(
            'One or more custom questions are pending moderation or rejected and cannot be sent in an invitation yet',
            409,
            {
              code: 'CUSTOM_QUESTION_NOT_APPROVED',
              flaggedSlots: unapprovedCustomQuestions.map((c) => c.slotNumber),
            },
          );
        }
      }

      // Enforce that tailored AI questions pending admin approval block invitation dispatch.
      const aiQuestionRepo = (tx as typeof prisma).aiGeneratedQuestion;
      if (aiQuestionRepo && typeof aiQuestionRepo.count === 'function') {
        const pendingAiCount = await aiQuestionRepo.count({
          where: {
            assessmentId: assessment.id,
            reviewStatus: AiQuestionReviewStatus.PENDING_REVIEW,
          },
        });
        if (pendingAiCount > 0) {
          throw new AppError(
            'AI-generated questions for this assessment are pending admin review and cannot be sent yet',
            409,
            {
              code: 'AI_QUESTIONS_PENDING_REVIEW',
              pendingAiCount,
            },
          );
        }
      }

      // Enforce that assessment-specific personalized AI questions failing moderation cannot be sent.
      const pqRepo = (tx as typeof prisma).personalizedQuestion;
      if (pqRepo && typeof pqRepo.count === 'function') {
        const unapprovedPqCount = await pqRepo.count({
          where: {
            assessmentId: assessment.id,
            moderationStatus: { not: CustomQuestionModerationStatus.APPROVED },
          },
        });
        if (unapprovedPqCount > 0) {
          throw new AppError(
            'One or more personalized AI questions did not pass moderation and cannot be sent in an invitation',
            409,
            {
              code: 'PERSONALIZED_QUESTION_NOT_APPROVED',
              flaggedCount: unapprovedPqCount,
            },
          );
        }
      }

      if (
        input.invitationType === InvitationType.TELEGRAM_USERNAME &&
        (!partner || !partner.telegramUsername)
      ) {
        throw new AppError(
          'Intended partner does not have a Telegram username; use a shareable link instead',
          400,
        );
      }

      const expiryMs = await invitationSettingsService.getInvitationExpiryMs(tx);
      const expiresAt = new Date(now.getTime() + expiryMs);

      let cleanMessage: string | null = null;
      if (input.personalMessage !== undefined) {
        const trimmed = input.personalMessage.trim();
        if (trimmed.length > 0) {
          const maxLength =
            await invitationSettingsService.getMaxPersonalMessageLength(tx);
          if (trimmed.length > maxLength) {
            throw new AppError(
              `Personal message exceeds maximum length of ${maxLength} characters`,
              400,
              { code: 'MESSAGE_TOO_LONG', maxLength },
            );
          }
          cleanMessage = trimmed;
        }
      }

      const created = await tx.invitation.create({
        data: {
          assessmentId: assessment.id,
          creatorId: creator.id,
          invitationType: input.invitationType,
          status: InvitationStatus.PENDING,
          inviteToken: tokenHash,
          targetTelegramUsername: partner?.telegramUsername ?? null,
          targetTelegramId: partner?.telegramId ?? null,
          targetUserId: partner?.id ?? null,
          personalMessage: cleanMessage,
          expiresAt,
        },
      });

      const allowanceDeduction =
        await allowanceService.consumeAllowanceForAssessmentInTx(tx, {
          userId: creator.id,
          telegramId: creator.telegramId,
          assessmentId: assessment.id,
          invitationId: created.id,
          now,
        });

      return {
        invitation: toInvitationSummaryDto(created),
        creatorDisplayName: creator.displayName,
        partnerTelegramId: partner?.telegramId ?? null,
        partnerLanguage: partner?.preferredLanguage ?? creator.preferredLanguage,
        notifications: allowanceDeduction.notifications,
      };
    });

    await notificationService.deliverNotifications(createdResult.notifications, now);

    if (
      input.invitationType === InvitationType.TELEGRAM_USERNAME &&
      createdResult.partnerTelegramId !== null
    ) {
      const partnerMessages = getBotMessages(createdResult.partnerLanguage);
      await sendTelegramNotification(
        createdResult.partnerTelegramId,
        partnerMessages.invitationRecipientAlert(createdResult.creatorDisplayName),
        Markup.inlineKeyboard([
          [
            Markup.button.callback(
              partnerMessages.btnAcceptInvitation,
              `inv_acc:${rawToken}`,
            ),
            Markup.button.callback(
              partnerMessages.btnDeclineInvitation,
              `inv_dec:${rawToken}`,
            ),
          ],
          [
            Markup.button.callback(
              partnerMessages.btnPreviewInvitation,
              `inv_prev:${rawToken}`,
            ),
          ],
        ]) as unknown as Record<string, unknown>,
      );
    }

    return {
      invitation: createdResult.invitation,
      shareToken: rawToken,
    };
  },

  /**
   * Returns a privacy-safe preview of a pending invitation strictly for the intended recipient.
   */
  async previewInvitationByToken(
    callerTelegramId: bigint,
    rawToken: string,
    now: Date = new Date(),
  ): Promise<InvitationPreviewDto> {
    const { invitation } = await verifyInvitationRecipientAndValidity(
      callerTelegramId,
      rawToken,
      now,
    );

    const secondsPerQuestion =
      await invitationSettingsService.getAverageAnsweringSecondsPerQuestion();
    const totalQuestionCount =
      invitation.assessment.questions.length > 0
        ? invitation.assessment.questions.length
        : invitation.assessment.questionCount;
    const estimatedCompletionMinutes = Math.max(
      1,
      Math.ceil((totalQuestionCount * secondsPerQuestion) / 60),
    );

    return {
      creatorDisplayName: invitation.creator.displayName,
      creatorGender: invitation.creator.gender,
      creatorReligion: invitation.creator.religion,
      totalQuestionCount,
      estimatedCompletionMinutes,
      personalMessage: invitation.personalMessage,
      expiresAt: invitation.expiresAt,
    };
  },

  /**
   * Atomically accepts a pending invitation for the intended recipient and activates the assessment.
   */
  async acceptInvitation(
    callerTelegramId: bigint,
    rawToken: string,
    now: Date = new Date(),
  ): Promise<AcceptInvitationResult> {
    const { caller, invitation, tokenHash } =
      await verifyInvitationRecipientAndValidity(callerTelegramId, rawToken, now);

    const txResult = await prisma.$transaction(async (tx) => {
      const [freshCreator, freshRecipient] = await Promise.all([
        tx.user.findUnique({
          where: { id: invitation.creatorId },
          select: {
            id: true,
            telegramId: true,
            displayName: true,
            preferredLanguage: true,
            religion: true,
            gender: true,
            dateOfBirth: true,
            accountStatus: true,
          },
        }),
        tx.user.findUnique({
          where: { id: caller.id },
          select: {
            id: true,
            telegramId: true,
            displayName: true,
            preferredLanguage: true,
            religion: true,
            gender: true,
            dateOfBirth: true,
            accountStatus: true,
          },
        }),
      ]);

      if (!freshCreator || !freshRecipient) {
        throw new AppError('Participant user record not found', 404);
      }

      validateParticipantsEligibility(freshCreator, freshRecipient, now);

      const activeBlock = await tx.userBlock.findFirst({
        where: {
          isActive: true,
          OR: [
            { blockerId: freshCreator.id, blockedId: freshRecipient.id },
            { blockerId: freshRecipient.id, blockedId: freshCreator.id },
          ],
        },
      });
      if (activeBlock) {
        throw new AppError(
          'Cannot accept invitation due to an active user block',
          403,
          { code: 'BLOCKED' },
        );
      }

      const assessmentType =
        (invitation.assessment as { assessmentType?: AssessmentType })
          .assessmentType ?? AssessmentType.PARTNERS;

      const profileRepo = (tx as typeof prisma).userProfile;
      if (
        profileRepo &&
        typeof profileRepo.findUnique === 'function' &&
        assessmentType !== AssessmentType.GETTING_TO_KNOW_EACH_OTHER
      ) {
        const recipientProfile = await profileRepo.findUnique({
          where: { userId: freshRecipient.id },
          select: { isCompleted: true },
        });
        if (!recipientProfile?.isCompleted) {
          throw new AppError(
            'Please complete your saved profile before accepting this assessment',
            400,
            { code: 'PARTNER_PROFILE_INCOMPLETE' },
          );
        }
      }

      // Atomic compare-and-swap against simultaneous duplicate acceptance
      const claimInvitation = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          inviteToken: tokenHash,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          targetUserId: freshRecipient.id,
          targetTelegramId: callerTelegramId,
          acceptedByUserId: freshRecipient.id,
          acceptedByTelegramId: callerTelegramId,
          acceptedAt: now,
        },
      });

      if (claimInvitation.count !== 1) {
        throw new AppError(
          'Invitation has already been accepted, cancelled, or expired',
          409,
          { code: 'ALREADY_PROCESSED' },
        );
      }

      const isUnboundDraft =
        invitation.targetUserId === null ||
        invitation.assessment.religionCombinationId === null;

      let resolvedCombinationId: string | undefined;
      if (isUnboundDraft) {
        const combinationCode = determineReligionCombinationCode(
          freshCreator.religion,
          freshRecipient.religion,
        );
        const combination = await tx.religionCombination.findUnique({
          where: { code: combinationCode },
        });
        if (!combination || !combination.isActive) {
          throw new AppError(
            `Religion combination ${combinationCode} is not configured or inactive`,
            400,
          );
        }
        resolvedCombinationId = combination.id;

        const requiredLanguages = Array.from(
          new Set([freshCreator.preferredLanguage, freshRecipient.preferredLanguage]),
        );

        await tx.assessmentParticipant.create({
          data: {
            assessmentId: invitation.assessmentId,
            userId: freshRecipient.id,
            role: ParticipantRole.INVITED,
            status: ParticipantStatus.ACCEPTED,
            languageSnapshot: freshRecipient.preferredLanguage,
            religionSnapshot: freshRecipient.religion,
            genderSnapshot: freshRecipient.gender,
            joinedAt: now,
          },
        });

        const generationMode =
          (
            invitation.assessment as {
              generationMode?: AssessmentGenerationMode;
            }
          ).generationMode ?? AssessmentGenerationMode.PREGENERATED;

        const categorySelectionRepo = (tx as typeof prisma)
          .assessmentCategorySelection;
        const selectedCategoryRows =
          categorySelectionRepo &&
          typeof categorySelectionRepo.findMany === 'function'
            ? await categorySelectionRepo.findMany({
                where: { assessmentId: invitation.assessmentId },
                select: { categoryId: true },
              })
            : [];
        const selectedCategoryIds = selectedCategoryRows.map(
          (row) => row.categoryId,
        );

        if (generationMode === AssessmentGenerationMode.PERSONALIZED_AI) {
          const selectedCategories = await validateAndLoadCategoriesInTx(
            tx,
            selectedCategoryIds,
            true,
          );
          await generateAndSnapshotPersonalizedQuestionsInTx(tx, {
            assessmentId: invitation.assessmentId,
            creatorUserId: freshCreator.id,
            partnerUserId: freshRecipient.id,
            assessmentType,
            religionCombinationCode: combination.code,
            selectedCategories,
            questionCount: invitation.assessment.questionCount,
            customInstructions:
              (
                invitation.assessment as {
                  customInstructions?: string | null;
                }
              ).customInstructions ?? null,
            startingDisplayOrder: 1,
            blockOnProhibitedTerms: true,
          });
        } else {
          if (selectedCategoryIds.length > 0) {
            await validateAndLoadCategoriesInTx(tx, selectedCategoryIds, true);
          }
          await selectAndSnapshotStandardQuestionsInTx(tx, {
            assessmentId: invitation.assessmentId,
            religionCombinationId: combination.id,
            religionCombinationCode: combination.code,
            combinationQuestionProportion: Number(combination.questionProportion),
            questionCount: invitation.assessment.questionCount,
            requiredLanguages,
            assessmentType,
            ...(selectedCategoryIds.length > 0
              ? { categoryIds: selectedCategoryIds }
              : {}),
            startingDisplayOrder: 1,
          });
        }
      }

      const claimAssessment = await tx.assessment.updateMany({
        where: {
          id: invitation.assessmentId,
          status: AssessmentStatus.DRAFT,
        },
        data: {
          status: AssessmentStatus.ACTIVE,
          ...(resolvedCombinationId
            ? { religionCombinationId: resolvedCombinationId }
            : {}),
          acceptedAt: now,
          startedAt: now,
        },
      });

      if (claimAssessment.count !== 1) {
        throw new AppError(
          'Assessment is no longer available for activation',
          409,
          { code: 'ALREADY_PROCESSED' },
        );
      }

      if (!isUnboundDraft) {
        await tx.assessmentParticipant.updateMany({
          where: {
            assessmentId: invitation.assessmentId,
            userId: freshRecipient.id,
            role: ParticipantRole.INVITED,
          },
          data: {
            status: ParticipantStatus.ACCEPTED,
            joinedAt: now,
          },
        });
      }

      return {
        creator: freshCreator,
        recipient: freshRecipient,
        assessmentType,
      };
    });

    const creatorMessages = getBotMessages(txResult.creator.preferredLanguage);
    const recipientMessages = getBotMessages(txResult.recipient.preferredLanguage);

    if (txResult.assessmentType === AssessmentType.GETTING_TO_KNOW_EACH_OTHER) {
      await sendTelegramNotification(
        txResult.creator.telegramId,
        creatorMessages.invitationAcceptedCreatorReceiverOnly(
          txResult.recipient.displayName,
        ),
      );
    } else {
      await sendTelegramNotification(
        txResult.creator.telegramId,
        creatorMessages.invitationAcceptedCreator(txResult.recipient.displayName),
        Markup.inlineKeyboard([
          [
            Markup.button.callback(
              creatorMessages.btnStartAnswering,
              `ans_start:${invitation.assessmentId}`,
            ),
          ],
        ]) as unknown as Record<string, unknown>,
      );
    }
    await sendTelegramNotification(
      txResult.recipient.telegramId,
      recipientMessages.invitationAcceptedRecipient(txResult.creator.displayName),
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            recipientMessages.btnStartAnswering,
            `ans_start:${invitation.assessmentId}`,
          ),
        ],
      ]) as unknown as Record<string, unknown>,
    );

    return {
      invitationStatus: InvitationStatus.ACCEPTED,
      assessmentId: invitation.assessmentId,
      assessmentStatus: AssessmentStatus.ACTIVE,
      acceptedAt: now,
    };
  },

  /**
   * Atomically declines a pending invitation, cancelling the assessment and notifying creator generically.
   */
  async declineInvitation(
    callerTelegramId: bigint,
    rawToken: string,
    now: Date = new Date(),
  ): Promise<DeclineInvitationResult> {
    const { caller, invitation, tokenHash } =
      await verifyInvitationRecipientAndValidity(callerTelegramId, rawToken, now);

    if (invitation.targetUserId === null) {
      throw new AppError(
        'Open shareable invitations can only be accepted or revoked by the creator',
        403,
        { code: 'WRONG_RECIPIENT' },
      );
    }

    await prisma.$transaction(async (tx) => {
      const claim = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          inviteToken: tokenHash,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: InvitationStatus.DECLINED,
          declinedAt: now,
        },
      });

      if (claim.count !== 1) {
        throw new AppError(
          'Invitation has already been processed or expired',
          409,
          { code: 'ALREADY_PROCESSED' },
        );
      }

      await tx.assessment.updateMany({
        where: {
          id: invitation.assessmentId,
          status: AssessmentStatus.DRAFT,
        },
        data: {
          status: AssessmentStatus.CANCELLED,
          cancelledAt: now,
          cancelledByUserId: caller.id,
          cancellationReason: 'Invitation declined by recipient',
        },
      });

      await tx.assessmentParticipant.updateMany({
        where: {
          assessmentId: invitation.assessmentId,
          userId: caller.id,
          role: ParticipantRole.INVITED,
        },
        data: {
          status: ParticipantStatus.DECLINED,
        },
      });

      await allowanceService.refundAllowanceForAssessmentInTx(tx, {
        assessmentId: invitation.assessmentId,
        invitationId: invitation.id,
        reason: 'Invitation declined by recipient',
        now,
      });
    });

    // Generic notification to creator (no private explanation exposed)
    await sendTelegramNotification(
      invitation.creator.telegramId,
      getBotMessages(invitation.creator.preferredLanguage).invitationDeclinedCreator,
    );
    await sendTelegramNotification(
      caller.telegramId,
      getBotMessages(caller.preferredLanguage).invitationDeclinedRecipient,
    );

    return {
      invitationStatus: InvitationStatus.DECLINED,
      assessmentId: invitation.assessmentId,
      assessmentStatus: AssessmentStatus.CANCELLED,
      declinedAt: now,
    };
  },

  /**
   * Allows the assessment creator to revoke a pending invitation before acceptance.
   */
  async revokeInvitation(
    creatorTelegramId: bigint,
    invitationId: string,
    now: Date = new Date(),
  ): Promise<RevokeInvitationResult> {
    const creator = await prisma.user.findUnique({
      where: { telegramId: creatorTelegramId },
      select: { id: true, telegramId: true, preferredLanguage: true, accountStatus: true },
    });

    if (!creator) {
      throw new AppError('Registered user not found', 403);
    }

    if (creator.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('Your account is not active', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const invitation = await prisma.invitation.findUnique({
      where: { id: invitationId },
      include: {
        targetUser: {
          select: { id: true, telegramId: true, preferredLanguage: true },
        },
      },
    });

    if (!invitation) {
      throw new AppError('Invitation not found', 404);
    }

    if (invitation.creatorId !== creator.id) {
      throw new AppError(
        'Only the assessment creator can revoke this invitation',
        403,
      );
    }

    if (
      invitation.status === InvitationStatus.PENDING &&
      invitation.expiresAt.getTime() <= now.getTime()
    ) {
      await expireSingleInvitation(invitation.id, invitation.assessmentId, now);
      throw new AppError('Invitation already expired before revocation', 409, {
        code: 'EXPIRED',
      });
    }

    await prisma.$transaction(async (tx) => {
      const claim = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: InvitationStatus.REVOKED,
          revokedAt: now,
        },
      });

      if (claim.count !== 1) {
        throw new AppError(
          'Invitation cannot be revoked because it is no longer pending',
          409,
        );
      }

      await tx.assessment.updateMany({
        where: {
          id: invitation.assessmentId,
          status: AssessmentStatus.DRAFT,
        },
        data: {
          status: AssessmentStatus.CANCELLED,
          cancelledAt: now,
          cancelledByUserId: creator.id,
          cancellationReason: 'Invitation revoked by creator',
        },
      });

      await tx.assessmentParticipant.updateMany({
        where: {
          assessmentId: invitation.assessmentId,
          role: ParticipantRole.INVITED,
          status: ParticipantStatus.PENDING,
        },
        data: {
          status: ParticipantStatus.CANCELLED,
        },
      });

      await allowanceService.refundAllowanceForAssessmentInTx(tx, {
        assessmentId: invitation.assessmentId,
        invitationId: invitation.id,
        reason: 'Invitation revoked by creator',
        now,
      });
    });

    await sendTelegramNotification(
      creator.telegramId,
      getBotMessages(creator.preferredLanguage).invitationRevokedCreator,
    );
    if (invitation.targetUser) {
      await sendTelegramNotification(
        invitation.targetUser.telegramId,
        getBotMessages(
          invitation.targetUser.preferredLanguage,
        ).invitationRevokedRecipient,
      );
    }

    return {
      invitationId: invitation.id,
      invitationStatus: InvitationStatus.REVOKED,
      assessmentId: invitation.assessmentId,
      assessmentStatus: AssessmentStatus.CANCELLED,
      revokedAt: now,
    };
  },

  /**
   * Processes overdue PENDING invitations, marking both invitation and assessment EXPIRED.
   */
  async expirePendingInvitations(now: Date = new Date()): Promise<number> {
    const overdue = await prisma.invitation.findMany({
      where: {
        status: InvitationStatus.PENDING,
        expiresAt: { lte: now },
      },
      select: {
        id: true,
        assessmentId: true,
      },
    });

    let expiredCount = 0;
    for (const inv of overdue) {
      const res = await expireSingleInvitation(inv.id, inv.assessmentId, now);
      if (res.expired) {
        expiredCount += 1;
      }
    }

    return expiredCount;
  },

  /**
   * Lists pending invitations created by a user.
   */
  async listCreatorPendingInvitations(
    creatorUserId: string,
  ): Promise<InvitationSummaryDto[]> {
    const rows = await prisma.invitation.findMany({
      where: {
        creatorId: creatorUserId,
        status: InvitationStatus.PENDING,
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map(toInvitationSummaryDto);
  },

  /**
   * Lists DRAFT assessments created by a user that do not yet have a pending/accepted invitation.
   */
  async listDraftAssessmentsWithoutPendingInvitation(
    creatorUserId: string,
  ): Promise<Array<{ id: string; questionCount: number; partnerUsername: string | null }>> {
    const drafts = await prisma.assessment.findMany({
      where: {
        creatorId: creatorUserId,
        status: AssessmentStatus.DRAFT,
        deletedAt: null,
        invitations: {
          none: {
            status: { in: [InvitationStatus.PENDING, InvitationStatus.ACCEPTED] },
          },
        },
      },
      include: {
        participants: {
          where: { role: ParticipantRole.INVITED },
          include: { user: { select: { telegramUsername: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return drafts.map((d) => ({
      id: d.id,
      questionCount: d.questionCount,
      partnerUsername: d.participants[0]?.user.telegramUsername ?? null,
    }));
  },
};
