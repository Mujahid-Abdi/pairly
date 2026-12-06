import {
  AnonymousReportRequestStatus,
  AnswerVisibilityMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  QuestionAnswerType,
} from '@prisma/client';
import { Markup } from 'telegraf';
import { getBotMessages } from '../../bot/i18n';
import { sendTelegramNotification } from '../../bot/notifications';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import {
  formatLanguageDisplayName,
  languageSettingsService,
} from '../questions/languageSettings.service';
import type {
  AnonymousReportRequestResult,
  AnswerVisibilityDto,
  ApprovedAnonymousChannelOption,
  AssessmentResultDto,
  CancelActiveAssessmentResult,
  DeleteAssessmentCopyResult,
  ParticipantAnswerDto,
  ParticipantAssessmentListItemDto,
  ParticipantQuestionPromptDto,
  ParticipantSubmissionStatusDto,
  PartnerRevealedAnswersDto,
  RequestAnonymousReportInput,
  SubmitAnswersInput,
  SubmitAnswersResultDto,
} from './assessment.participation.types';
import {
  buildAnonymousPublicReportPayload,
  calculateAssessmentScores,
  COMPATIBILITY_DISCLAIMER,
  formatScoreDecimal,
} from './assessment.scoring.service';

interface SnapshotStandardOption {
  id: string;
  optionKey: string;
  displayOrder: number;
  translations?: Record<string, { label?: string }>;
}

interface SnapshotCustomOption {
  id: string;
  displayOrder: number;
  optionText?: string;
  translations?: Record<string, { label?: string }>;
}

const DELETABLE_ASSESSMENT_STATUSES = new Set<AssessmentStatus>([
  AssessmentStatus.COMPLETED,
  AssessmentStatus.CANCELLED,
  AssessmentStatus.EXPIRED,
]);

function extractQuestionTextFromSnapshot(
  snapshot: unknown,
  language: Language,
): { text: string; helpText: string | null } {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new AppError('Assessment question translation snapshot is invalid', 500);
  }
  const record = snapshot as Record<string, unknown>;
  const entry = record[language];
  if (
    !entry ||
    typeof entry !== 'object' ||
    typeof (entry as { text?: unknown }).text !== 'string'
  ) {
    throw new AppError(
      `${formatLanguageDisplayName(language)} is temporarily unavailable for this question`,
      409,
      { code: 'LANGUAGE_UNAVAILABLE', language },
    );
  }

  const typed = entry as { text: string; helpText?: unknown };
  return {
    text: typed.text,
    helpText: typeof typed.helpText === 'string' ? typed.helpText : null,
  };
}

function extractOptionLabelFromSnapshot(
  optionSnapshot: unknown,
  language: Language,
): string {
  if (!optionSnapshot || typeof optionSnapshot !== 'object') {
    throw new AppError('Answer option snapshot is invalid', 500);
  }

  const maybeMulti = optionSnapshot as {
    multiSelect?: unknown;
    selectedOptions?: unknown[];
  };
  if (maybeMulti.multiSelect && Array.isArray(maybeMulti.selectedOptions)) {
    return maybeMulti.selectedOptions
      .map((entry) => extractOptionLabelFromSnapshot(entry, language))
      .join(', ');
  }

  const opt = optionSnapshot as {
    optionText?: unknown;
    translations?: Record<string, { label?: unknown }>;
  };

  const localized = opt.translations?.[language]?.label;
  if (typeof localized === 'string' && localized.trim().length > 0) {
    return localized;
  }

  if (typeof opt.optionText === 'string' && opt.optionText.trim().length > 0) {
    return opt.optionText;
  }

  throw new AppError(
    `${formatLanguageDisplayName(language)} is temporarily unavailable for this answer option`,
    409,
    { code: 'LANGUAGE_UNAVAILABLE', language },
  );
}

function parseQuestionOptionsSnapshot(
  sourceType: AssessmentQuestionSource,
  rawOptions: unknown,
): Array<SnapshotStandardOption | SnapshotCustomOption> {
  if (!Array.isArray(rawOptions)) {
    return [];
  }
  return (rawOptions as Array<SnapshotStandardOption | SnapshotCustomOption>)
    .filter((o) => o && typeof o.id === 'string')
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

function toAssessmentResultDto(params: {
  result: {
    id: string;
    assessmentId: string;
    participantAId: string;
    participantBId: string;
    participantAIndividualScore: Prisma.Decimal | null;
    participantBIndividualScore: Prisma.Decimal;
    pairwiseCompatibilityScore: Prisma.Decimal | null;
    averageIndividualScore: Prisma.Decimal;
    maxPossibleIndividualScore: Prisma.Decimal | null;
    maxPossibleCompatibilityScore: Prisma.Decimal | null;
    scoringMetadata: unknown;
    calculatedAt: Date;
  };
  assessmentType?: AssessmentType;
  callerRole: ParticipantRole;
  myAnswersShared: boolean;
  partnerAnswersShared: boolean;
}): AssessmentResultDto {
  const { result, callerRole, myAnswersShared, partnerAnswersShared } = params;
  const resolvedType = params.assessmentType ?? AssessmentType.PARTNERS;
  const participantAScore =
    result.participantAIndividualScore !== null
      ? formatScoreDecimal(result.participantAIndividualScore)
      : null;
  const participantBScore = formatScoreDecimal(result.participantBIndividualScore);
  const isCreatorCaller = callerRole === ParticipantRole.CREATOR;

  return {
    id: result.id,
    assessmentId: result.assessmentId,
    assessmentType: resolvedType,
    participantAId: result.participantAId,
    participantBId: result.participantBId,
    callerRole,
    participantAIndividualScore: participantAScore,
    participantBIndividualScore: participantBScore,
    callerIndividualScore: isCreatorCaller ? participantAScore : participantBScore,
    partnerIndividualScore: isCreatorCaller ? participantBScore : participantAScore,
    pairwiseCompatibilityScore:
      result.pairwiseCompatibilityScore !== null
        ? formatScoreDecimal(result.pairwiseCompatibilityScore)
        : null,
    averageIndividualScore: formatScoreDecimal(result.averageIndividualScore),
    maxPossibleIndividualScore:
      result.maxPossibleIndividualScore !== null
        ? formatScoreDecimal(result.maxPossibleIndividualScore)
        : null,
    maxPossibleCompatibilityScore:
      result.maxPossibleCompatibilityScore !== null
        ? formatScoreDecimal(result.maxPossibleCompatibilityScore)
        : null,
    myAnswersShared,
    partnerAnswersShared,
    disclaimer: COMPATIBILITY_DISCLAIMER,
    calculatedAt: result.calculatedAt,
    scoringMetadata: result.scoringMetadata,
  };
}

function formatParticipantAnswerDto(
  ans: {
    id: string;
    assessmentId: string;
    assessmentQuestionId: string;
    selectedOptionKey: string;
    selectedStandardOptionId: string | null;
    selectedCustomOptionId: string | null;
    selectedOptionSnapshot: unknown;
    answeredAt: Date;
    assessmentQuestion: {
      displayOrder: number;
      sourceType: AssessmentQuestionSource;
      questionTranslationsSnapshot: unknown;
    };
  },
  displayLanguage: Language,
): ParticipantAnswerDto {
  const { text: questionText } = extractQuestionTextFromSnapshot(
    ans.assessmentQuestion.questionTranslationsSnapshot,
    displayLanguage,
  );
  const selectedOptionLabel = extractOptionLabelFromSnapshot(
    ans.selectedOptionSnapshot,
    displayLanguage,
  );

  const selectedIds = Array.isArray(
    (ans.selectedOptionSnapshot as { selectedOptions?: Array<{ id?: string }> } | null)
      ?.selectedOptions,
  )
    ? (
        ans.selectedOptionSnapshot as {
          selectedOptions: Array<{ id?: string }>;
        }
      ).selectedOptions
        .map((o) => o.id)
        .filter((id): id is string => typeof id === 'string')
    : undefined;

  return {
    id: ans.id,
    assessmentId: ans.assessmentId,
    assessmentQuestionId: ans.assessmentQuestionId,
    displayOrder: ans.assessmentQuestion.displayOrder,
    sourceType: ans.assessmentQuestion.sourceType,
    selectedOptionKey: ans.selectedOptionKey,
    selectedStandardOptionId: ans.selectedStandardOptionId,
    selectedCustomOptionId: ans.selectedCustomOptionId,
    ...(selectedIds ? { selectedOptionIds: selectedIds } : {}),
    questionText,
    selectedOptionLabel,
    answeredAt: ans.answeredAt,
  };
}

function isSharedFlag(
  pref: {
    shareAnswersWithPartner: boolean;
    visibilityMode: AnswerVisibilityMode;
  } | null | undefined,
): boolean {
  return Boolean(
    pref &&
      pref.shareAnswersWithPartner &&
      pref.visibilityMode === AnswerVisibilityMode.VISIBLE_TO_PARTNER,
  );
}

async function requireActiveParticipantAssessment(
  db: Prisma.TransactionClient | typeof prisma,
  assessmentId: string,
  userId: string,
) {
  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      participants: {
        include: {
          user: {
            select: {
              id: true,
              telegramId: true,
              displayName: true,
              preferredLanguage: true,
              accountStatus: true,
            },
          },
          visibilityPreference: true,
        },
      },
      questions: {
        orderBy: { displayOrder: 'asc' },
      },
    },
  });

  if (!assessment || assessment.deletedAt !== null) {
    throw new AppError('Assessment not found', 404, { code: 'ASSESSMENT_NOT_FOUND' });
  }

  const callerParticipant = assessment.participants.find((p) => p.userId === userId);
  if (!callerParticipant) {
    throw new AppError(
      'You are not a participant in this assessment',
      403,
      { code: 'NOT_PARTICIPANT' },
    );
  }

  if (
    callerParticipant.user?.accountStatus &&
    callerParticipant.user.accountStatus !== 'ACTIVE'
  ) {
    throw new AppError(
      'Your account is not active',
      403,
      { code: 'ACCOUNT_INACTIVE' },
    );
  }

  if (callerParticipant.deletedAt !== null) {
    throw new AppError(
      'This assessment copy has been deleted for your account',
      404,
      { code: 'PARTICIPANT_COPY_DELETED' },
    );
  }

  const partnerParticipant = assessment.participants.find(
    (p) => p.userId !== userId && p.role !== callerParticipant.role,
  );

  return { assessment, callerParticipant, partnerParticipant };
}

export const assessmentParticipationService = {
  /**
   * Lists assessments retained by `userId` (excluding copies deleted by this user).
   */
  async listParticipantAssessments(
    userId: string,
  ): Promise<ParticipantAssessmentListItemDto[]> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, accountStatus: true },
    });

    if (!user || user.accountStatus !== 'ACTIVE') {
      throw new AppError('Your account is not active', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const participations = await prisma.assessmentParticipant.findMany({
      where: {
        userId,
        deletedAt: null,
        assessment: {
          deletedAt: null,
          status: {
            in: [
              AssessmentStatus.ACTIVE,
              AssessmentStatus.COMPLETED,
              AssessmentStatus.CANCELLED,
              AssessmentStatus.EXPIRED,
            ],
          },
        },
      },
      include: {
        visibilityPreference: true,
        answers: { select: { id: true } },
        assessment: {
          include: {
            questions: { select: { id: true } },
            participants: {
              include: {
                user: { select: { id: true, displayName: true } },
                visibilityPreference: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return participations.map((p) => {
      const partner = p.assessment.participants.find(
        (other) => other.id !== p.id,
      );
      return {
        assessmentId: p.assessmentId,
        assessmentType:
          (p.assessment as { assessmentType?: AssessmentType }).assessmentType ??
          AssessmentType.PARTNERS,
        assessmentStatus: p.assessment.status,
        participantId: p.id,
        participantRole: p.role,
        participantStatus: p.status,
        answeredCount: p.answers.length,
        totalQuestions: p.assessment.questions.length,
        partnerDisplayName: partner?.user.displayName ?? 'Partner',
        myAnswersShared: isSharedFlag(p.visibilityPreference),
        partnerAnswersShared: isSharedFlag(partner?.visibilityPreference),
        createdAt: p.assessment.createdAt,
        completedAt: p.assessment.completedAt,
      };
    });
  },

  /**
   * Returns unanswered questions for `userId` in an ACTIVE assessment,
   * localized strictly from the participant's saved language snapshot.
   */
  async getUnansweredQuestionsForParticipant(
    assessmentId: string,
    userId: string,
  ): Promise<{
    participantLanguage: Language;
    totalQuestions: number;
    answeredCount: number;
    questions: ParticipantQuestionPromptDto[];
  }> {
    const { assessment, callerParticipant } =
      await requireActiveParticipantAssessment(prisma, assessmentId, userId);

    if (assessment.status !== AssessmentStatus.ACTIVE) {
      throw new AppError(
        'Questions can only be answered while the assessment is ACTIVE',
        409,
        { code: 'ASSESSMENT_NOT_ACTIVE' },
      );
    }

    const assessmentType =
      (assessment as { assessmentType?: AssessmentType }).assessmentType ??
      AssessmentType.PARTNERS;
    if (
      assessmentType === AssessmentType.GETTING_TO_KNOW_EACH_OTHER &&
      callerParticipant.role === ParticipantRole.CREATOR
    ) {
      throw new AppError(
        'Only the invited recipient answers a Getting to Know Each Other assessment',
        403,
        { code: 'RECEIVER_ONLY_ASSESSMENT' },
      );
    }

    if (
      callerParticipant.status === ParticipantStatus.COMPLETED ||
      callerParticipant.completedAt !== null
    ) {
      return {
        participantLanguage: callerParticipant.languageSnapshot,
        totalQuestions: assessment.questions.length,
        answeredCount: assessment.questions.length,
        questions: [],
      };
    }

    const existingAnswers = await prisma.assessmentAnswer.findMany({
      where: {
        assessmentId,
        participantId: callerParticipant.id,
      },
      select: { assessmentQuestionId: true },
    });

    const answeredSet = new Set(existingAnswers.map((a) => a.assessmentQuestionId));
    const displayLanguage = callerParticipant.languageSnapshot;

    await languageSettingsService.assertLanguageAvailable(displayLanguage, prisma);

    const stdIds = assessment.questions
      .filter(
        (q) =>
          q.sourceType === AssessmentQuestionSource.STANDARD &&
          q.standardQuestionId,
      )
      .map((q) => q.standardQuestionId!);
    const qTransRepo = (prisma as typeof prisma).questionTranslation;
    const inactiveTranslationQuestionIds = new Set<string>();
    if (
      stdIds.length > 0 &&
      qTransRepo &&
      typeof qTransRepo.findMany === 'function'
    ) {
      const inactiveRows = await qTransRepo.findMany({
        where: {
          questionId: { in: stdIds },
          language: displayLanguage,
          isActive: false,
        },
        select: { questionId: true },
      });
      for (const row of inactiveRows) {
        inactiveTranslationQuestionIds.add(row.questionId);
      }
    }

    const prompts: ParticipantQuestionPromptDto[] = [];
    for (const q of assessment.questions) {
      if (answeredSet.has(q.id)) {
        continue;
      }

      if (
        q.standardQuestionId &&
        inactiveTranslationQuestionIds.has(q.standardQuestionId)
      ) {
        throw new AppError(
          `${formatLanguageDisplayName(displayLanguage)} translation is temporarily unavailable for question #${q.displayOrder}`,
          409,
          { code: 'LANGUAGE_UNAVAILABLE', language: displayLanguage },
        );
      }

      const { text, helpText } = extractQuestionTextFromSnapshot(
        q.questionTranslationsSnapshot,
        displayLanguage,
      );
      const rawOptions = parseQuestionOptionsSnapshot(
        q.sourceType,
        q.answerOptionsSnapshot,
      );

      prompts.push({
        assessmentQuestionId: q.id,
        displayOrder: q.displayOrder,
        sourceType: q.sourceType,
        answerType:
          (q as { answerType?: QuestionAnswerType }).answerType ??
          QuestionAnswerType.YES_NO,
        questionText: text,
        helpText,
        options: rawOptions.map((opt) => ({
          id: opt.id,
          displayOrder: opt.displayOrder,
          label: extractOptionLabelFromSnapshot(opt, displayLanguage),
        })),
      });
    }

    return {
      participantLanguage: displayLanguage,
      totalQuestions: assessment.questions.length,
      answeredCount: existingAnswers.length,
      questions: prompts,
    };
  },

  /**
   * Submits independent answers for `userId` on an ACTIVE assessment.
   * Transitions assessment to COMPLETED and persists scores only once both participants finish.
   */
  async submitAnswers(
    input: SubmitAnswersInput,
    now: Date = new Date(),
  ): Promise<SubmitAnswersResultDto> {
    if (input.answers.length === 0) {
      throw new AppError('At least one answer is required', 400);
    }

    // Check for duplicate question IDs inside payload before DB calls
    const payloadQuestionIds = new Set<string>();
    for (const item of input.answers) {
      if (payloadQuestionIds.has(item.assessmentQuestionId)) {
        throw new AppError(
          `Duplicate answer submitted for question ${item.assessmentQuestionId}`,
          400,
          { code: 'DUPLICATE_ANSWER' },
        );
      }
      payloadQuestionIds.add(item.assessmentQuestionId);
    }

    const txOutcome = await prisma.$transaction(async (tx) => {
      const { assessment, callerParticipant, partnerParticipant } =
        await requireActiveParticipantAssessment(tx, input.assessmentId, input.userId);

      if (assessment.status !== AssessmentStatus.ACTIVE) {
        throw new AppError(
          'Answers can only be submitted while the assessment is ACTIVE',
          409,
          { code: 'ASSESSMENT_NOT_ACTIVE' },
        );
      }

      const assessmentType =
        (assessment as { assessmentType?: AssessmentType }).assessmentType ??
        AssessmentType.PARTNERS;
      if (
        assessmentType === AssessmentType.GETTING_TO_KNOW_EACH_OTHER &&
        callerParticipant.role === ParticipantRole.CREATOR
      ) {
        throw new AppError(
          'Only the invited recipient answers a Getting to Know Each Other assessment',
          403,
          { code: 'RECEIVER_ONLY_ASSESSMENT' },
        );
      }

      if (
        callerParticipant.status === ParticipantStatus.COMPLETED ||
        callerParticipant.completedAt !== null
      ) {
        throw new AppError(
          'You have already completed and submitted all answers for this assessment',
          409,
          { code: 'ALREADY_SUBMITTED' },
        );
      }

      if (
        callerParticipant.status !== ParticipantStatus.ACCEPTED &&
        callerParticipant.status !== ParticipantStatus.IN_PROGRESS
      ) {
        throw new AppError(
          'Participant is not in an eligible status to submit answers',
          409,
          { code: 'PARTICIPANT_NOT_ELIGIBLE' },
        );
      }

      const existingAnswers = await tx.assessmentAnswer.findMany({
        where: {
          assessmentId: assessment.id,
          participantId: callerParticipant.id,
        },
        select: { assessmentQuestionId: true },
      });
      const existingQuestionIds = new Set(
        existingAnswers.map((a) => a.assessmentQuestionId),
      );

      const questionsById = new Map(assessment.questions.map((q) => [q.id, q]));

      for (const item of input.answers) {
        const question = questionsById.get(item.assessmentQuestionId);
        if (!question) {
          throw new AppError(
            `Question ${item.assessmentQuestionId} does not belong to this assessment`,
            400,
            { code: 'CROSS_ASSESSMENT_OR_INVALID_QUESTION' },
          );
        }

        if (existingQuestionIds.has(question.id)) {
          throw new AppError(
            `Duplicate answer submission for question #${question.displayOrder}`,
            409,
            { code: 'DUPLICATE_ANSWER' },
          );
        }

        const snapshotOptions = parseQuestionOptionsSnapshot(
          question.sourceType,
          question.answerOptionsSnapshot,
        );
        const answerType =
          (question as { answerType?: QuestionAnswerType }).answerType ??
          QuestionAnswerType.YES_NO;
        const submittedOptionIds =
          item.selectedOptionIds && item.selectedOptionIds.length > 0
            ? item.selectedOptionIds
            : item.selectedOptionId
              ? [item.selectedOptionId]
              : [];

        if (submittedOptionIds.length === 0) {
          throw new AppError(
            `At least one option must be selected for question #${question.displayOrder}`,
            400,
            { code: 'INVALID_OPTION' },
          );
        }

        const uniqueOptionIds = Array.from(new Set(submittedOptionIds));
        if (uniqueOptionIds.length !== submittedOptionIds.length) {
          throw new AppError(
            `Duplicate answer options submitted for question #${question.displayOrder}`,
            400,
            { code: 'DUPLICATE_OPTION' },
          );
        }

        if (
          answerType !== QuestionAnswerType.MULTIPLE_SELECT &&
          uniqueOptionIds.length > 1
        ) {
          throw new AppError(
            `Question #${question.displayOrder} allows only one answer selection`,
            400,
            { code: 'SINGLE_OPTION_REQUIRED' },
          );
        }

        const matchedSnapshotOptions = uniqueOptionIds.map((optId) => {
          const found = snapshotOptions.find((opt) => opt.id === optId);
          if (!found) {
            throw new AppError(
              `Selected answer option ${optId} does not belong to question #${question.displayOrder}`,
              400,
              { code: 'INVALID_OPTION' },
            );
          }
          return found;
        });
        const primarySnapshotOption = matchedSnapshotOptions[0]!;
        const primaryOptionId = uniqueOptionIds[0]!;

        if (question.sourceType === AssessmentQuestionSource.STANDARD) {
          if (!question.standardQuestionId) {
            throw new AppError('Standard question reference is missing', 500);
          }

          let dbOptions: Array<{ id: string; optionKey: string }> = [];
          if (uniqueOptionIds.length === 1) {
            const dbOption = await tx.answerOption.findFirst({
              where: {
                id: primaryOptionId,
                questionId: question.standardQuestionId,
              },
              select: { id: true, optionKey: true },
            });
            if (!dbOption) {
              throw new AppError(
                'Selected standard answer option does not belong to this question',
                400,
                { code: 'INVALID_OPTION' },
              );
            }
            dbOptions = [dbOption];
          } else {
            const optionRepo = tx.answerOption;
            const rows =
              typeof optionRepo.findMany === 'function'
                ? await optionRepo.findMany({
                    where: {
                      id: { in: uniqueOptionIds },
                      questionId: question.standardQuestionId,
                    },
                    select: { id: true, optionKey: true },
                  })
                : (
                    await Promise.all(
                      uniqueOptionIds.map((id) =>
                        optionRepo.findFirst({
                          where: { id, questionId: question.standardQuestionId! },
                          select: { id: true, optionKey: true },
                        }),
                      ),
                    )
                  ).filter((row): row is { id: string; optionKey: string } => Boolean(row));

            if (rows.length !== uniqueOptionIds.length) {
              throw new AppError(
                'One or more selected standard answer options do not belong to this question',
                400,
                { code: 'INVALID_OPTION' },
              );
            }
            const byId = new Map(rows.map((r) => [r.id, r]));
            dbOptions = uniqueOptionIds.map((id) => byId.get(id)!);
          }

          const snapshotPayload =
            answerType === QuestionAnswerType.MULTIPLE_SELECT ||
            matchedSnapshotOptions.length > 1
              ? {
                  multiSelect: true,
                  selectedOptions: matchedSnapshotOptions,
                }
              : primarySnapshotOption;

          const createdAnswer = await tx.assessmentAnswer.create({
            data: {
              assessmentId: assessment.id,
              participantId: callerParticipant.id,
              assessmentQuestionId: question.id,
              selectedOptionKey:
                dbOptions.length > 1
                  ? dbOptions.map((o) => o.optionKey).join(',')
                  : 'optionKey' in primarySnapshotOption
                    ? primarySnapshotOption.optionKey
                    : dbOptions[0]!.optionKey,
              selectedStandardOptionId: dbOptions[0]!.id,
              selectedCustomOptionId: null,
              selectedPersonalizedOptionId: null,
              selectedOptionSnapshot:
                snapshotPayload as unknown as Prisma.InputJsonValue,
              answeredAt: now,
            },
          });

          const selectionRepo = (tx as typeof prisma).assessmentAnswerSelection;
          if (
            selectionRepo &&
            typeof selectionRepo.createMany === 'function' &&
            (answerType === QuestionAnswerType.MULTIPLE_SELECT ||
              dbOptions.length > 1)
          ) {
            await selectionRepo.createMany({
              data: dbOptions.map((opt) => ({
                assessmentAnswerId: createdAnswer.id,
                answerOptionId: opt.id,
                optionKey: opt.optionKey,
              })),
            });
          }
        } else if (
          question.sourceType === AssessmentQuestionSource.PERSONALIZED_AI
        ) {
          const personalizedQuestionId = (
            question as { personalizedQuestionId?: string | null }
          ).personalizedQuestionId;
          if (!personalizedQuestionId) {
            throw new AppError(
              'Personalized question reference is missing',
              500,
            );
          }

          const dbPersonalizedOption = await (
            tx as typeof prisma
          ).personalizedAnswerOption.findFirst({
            where: {
              id: primaryOptionId,
              personalizedQuestionId,
            },
            select: { id: true, optionKey: true },
          });
          if (!dbPersonalizedOption) {
            throw new AppError(
              'Selected personalized answer option does not belong to this question',
              400,
              { code: 'INVALID_OPTION' },
            );
          }

          await tx.assessmentAnswer.create({
            data: {
              assessmentId: assessment.id,
              participantId: callerParticipant.id,
              assessmentQuestionId: question.id,
              selectedOptionKey: dbPersonalizedOption.optionKey,
              selectedStandardOptionId: null,
              selectedCustomOptionId: null,
              selectedPersonalizedOptionId: dbPersonalizedOption.id,
              selectedOptionSnapshot:
                primarySnapshotOption as unknown as Prisma.InputJsonValue,
              answeredAt: now,
            },
          });
        } else {
          if (!question.customQuestionId) {
            throw new AppError('Custom question reference is missing', 500);
          }

          const dbCustomOption = await tx.customAnswerOption.findFirst({
            where: {
              id: primaryOptionId,
              customQuestionId: question.customQuestionId,
            },
            select: { id: true, displayOrder: true },
          });
          if (!dbCustomOption) {
            throw new AppError(
              'Selected custom answer option does not belong to this question',
              400,
              { code: 'INVALID_OPTION' },
            );
          }

          await tx.assessmentAnswer.create({
            data: {
              assessmentId: assessment.id,
              participantId: callerParticipant.id,
              assessmentQuestionId: question.id,
              selectedOptionKey: `custom_opt_${primarySnapshotOption.displayOrder}`,
              selectedStandardOptionId: null,
              selectedCustomOptionId: dbCustomOption.id,
              selectedPersonalizedOptionId: null,
              selectedOptionSnapshot:
                primarySnapshotOption as unknown as Prisma.InputJsonValue,
              answeredAt: now,
            },
          });
        }

        existingQuestionIds.add(question.id);
      }

      const answeredCount = existingQuestionIds.size;
      const totalQuestions = assessment.questions.length;

      if (answeredCount < totalQuestions) {
        if (callerParticipant.status === ParticipantStatus.ACCEPTED) {
          await tx.assessmentParticipant.updateMany({
            where: {
              id: callerParticipant.id,
              assessmentId: assessment.id,
              status: ParticipantStatus.ACCEPTED,
            },
            data: { status: ParticipantStatus.IN_PROGRESS },
          });
        }

        return {
          dto: {
            assessmentId: assessment.id,
            participantId: callerParticipant.id,
            participantStatus: ParticipantStatus.IN_PROGRESS,
            assessmentStatus: AssessmentStatus.ACTIVE,
            answeredCount,
            totalQuestions,
            justCompletedParticipant: false,
            assessmentCompleted: false,
            result: null,
          } satisfies SubmitAnswersResultDto,
          justTransitionedToCompleted: false,
          partnerToNotify: null,
        };
      }

      // Atomically claim participant completion
      const participantClaim = await tx.assessmentParticipant.updateMany({
        where: {
          id: callerParticipant.id,
          assessmentId: assessment.id,
          status: {
            in: [ParticipantStatus.ACCEPTED, ParticipantStatus.IN_PROGRESS],
          },
          completedAt: null,
        },
        data: {
          status: ParticipantStatus.COMPLETED,
          completedAt: now,
        },
      });

      if (participantClaim.count !== 1) {
        throw new AppError(
          'Participant submission was already completed concurrently',
          409,
          { code: 'ALREADY_SUBMITTED' },
        );
      }

      // Initialize caller's privacy preference to HIDDEN if not yet created
      const callerPref = await tx.answerVisibilityPreference.upsert({
        where: { participantId: callerParticipant.id },
        update: {},
        create: {
          assessmentId: assessment.id,
          participantId: callerParticipant.id,
          shareAnswersWithPartner: false,
          visibilityMode: AnswerVisibilityMode.HIDDEN,
        },
      });

      const refreshedParticipants = await tx.assessmentParticipant.findMany({
        where: { assessmentId: assessment.id },
      });

      const allParticipantsCompleted =
        assessmentType === AssessmentType.GETTING_TO_KNOW_EACH_OTHER
          ? refreshedParticipants.some(
              (p) =>
                p.role === ParticipantRole.INVITED &&
                p.status === ParticipantStatus.COMPLETED,
            )
          : refreshedParticipants.length === 2 &&
            refreshedParticipants.every(
              (p) => p.status === ParticipantStatus.COMPLETED,
            );

      if (!allParticipantsCompleted) {
        return {
          dto: {
            assessmentId: assessment.id,
            participantId: callerParticipant.id,
            participantStatus: ParticipantStatus.COMPLETED,
            assessmentStatus: AssessmentStatus.ACTIVE,
            answeredCount,
            totalQuestions,
            justCompletedParticipant: true,
            assessmentCompleted: false,
            result: null,
          } satisfies SubmitAnswersResultDto,
          justTransitionedToCompleted: false,
          partnerToNotify: null,
        };
      }

      // Both participants have completed — atomically transition assessment to COMPLETED
      // and calculate + persist AssessmentResult once.
      const assessmentClaim = await tx.assessment.updateMany({
        where: {
          id: assessment.id,
          status: AssessmentStatus.ACTIVE,
        },
        data: {
          status: AssessmentStatus.COMPLETED,
          completedAt: now,
        },
      });

      let persistedResult = await tx.assessmentResult.findUnique({
        where: { assessmentId: assessment.id },
      });

      let justTransitionedToCompleted = false;
      if (assessmentClaim.count === 1 && !persistedResult) {
        const computed = await calculateAssessmentScores(tx, assessment.id);
        persistedResult = await tx.assessmentResult.create({
          data: {
            assessmentId: assessment.id,
            participantAId: computed.participantAId,
            participantBId: computed.participantBId,
            participantAIndividualScore: computed.participantAIndividualScore,
            participantBIndividualScore: computed.participantBIndividualScore,
            pairwiseCompatibilityScore: computed.pairwiseCompatibilityScore,
            averageIndividualScore: computed.averageIndividualScore,
            maxPossibleIndividualScore: computed.maxPossibleIndividualScore,
            maxPossibleCompatibilityScore: computed.maxPossibleCompatibilityScore,
            scoringMetadata: computed.scoringMetadata,
            calculatedAt: now,
          },
        });
        justTransitionedToCompleted = true;
      } else if (!persistedResult) {
        persistedResult = await tx.assessmentResult.findUnique({
          where: { assessmentId: assessment.id },
        });
      }

      if (!persistedResult) {
        throw new AppError('Failed to persist or retrieve assessment result', 500);
      }

      const partnerPref = partnerParticipant
        ? await tx.answerVisibilityPreference.findUnique({
            where: { participantId: partnerParticipant.id },
          })
        : null;

      return {
        dto: {
          assessmentId: assessment.id,
          participantId: callerParticipant.id,
          participantStatus: ParticipantStatus.COMPLETED,
          assessmentStatus: AssessmentStatus.COMPLETED,
          answeredCount,
          totalQuestions,
          justCompletedParticipant: true,
          assessmentCompleted: true,
          result: toAssessmentResultDto({
            result: persistedResult,
            assessmentType,
            callerRole: callerParticipant.role,
            myAnswersShared: isSharedFlag(callerPref),
            partnerAnswersShared: isSharedFlag(partnerPref),
          }),
        } satisfies SubmitAnswersResultDto,
        justTransitionedToCompleted,
        partnerToNotify: partnerParticipant?.user ?? null,
      };
    });

    if (txOutcome.justTransitionedToCompleted && txOutcome.partnerToNotify) {
      const partnerMessages = getBotMessages(
        txOutcome.partnerToNotify.preferredLanguage,
      );
      await sendTelegramNotification(
        txOutcome.partnerToNotify.telegramId,
        partnerMessages.assessmentCompletedNotification,
        Markup.inlineKeyboard([
          [
            Markup.button.callback(
              partnerMessages.btnViewResults,
              `res_view:${input.assessmentId}`,
            ),
          ],
        ]) as unknown as Record<string, unknown>,
      );
    }

    return txOutcome.dto;
  },

  /**
   * Returns caller's own submission status without leaking partner answers.
   */
  async getParticipantSubmissionStatus(
    assessmentId: string,
    userId: string,
  ): Promise<ParticipantSubmissionStatusDto> {
    const { assessment, callerParticipant } =
      await requireActiveParticipantAssessment(prisma, assessmentId, userId);

    const existingAnswers = await prisma.assessmentAnswer.findMany({
      where: {
        assessmentId,
        participantId: callerParticipant.id,
      },
      select: { assessmentQuestionId: true },
    });
    const answeredSet = new Set(existingAnswers.map((a) => a.assessmentQuestionId));

    const unansweredQuestionIds = assessment.questions
      .filter((q) => !answeredSet.has(q.id))
      .map((q) => q.id);

    return {
      assessmentId,
      assessmentStatus: assessment.status,
      participantId: callerParticipant.id,
      participantRole: callerParticipant.role,
      participantStatus: callerParticipant.status,
      answeredCount: existingAnswers.length,
      totalQuestions: assessment.questions.length,
      unansweredQuestionIds,
      completedAt: callerParticipant.completedAt,
    };
  },

  /**
   * Returns ONLY the requesting participant's own submitted answers.
   */
  async getOwnAnswers(
    assessmentId: string,
    userId: string,
  ): Promise<ParticipantAnswerDto[]> {
    const { callerParticipant } = await requireActiveParticipantAssessment(
      prisma,
      assessmentId,
      userId,
    );

    const rows = await prisma.assessmentAnswer.findMany({
      where: {
        assessmentId,
        participantId: callerParticipant.id,
      },
      include: {
        assessmentQuestion: {
          select: {
            displayOrder: true,
            sourceType: true,
            questionTranslationsSnapshot: true,
          },
        },
      },
    });

    return rows
      .sort(
        (a, b) =>
          a.assessmentQuestion.displayOrder - b.assessmentQuestion.displayOrder,
      )
      .map((row) =>
        formatParticipantAnswerDto(row, callerParticipant.languageSnapshot),
      );
  },

  /**
   * Reads persisted results for a COMPLETED assessment without recalculating
   * and without exposing private raw answers.
   */
  async getAssessmentResults(
    assessmentId: string,
    userId: string,
  ): Promise<AssessmentResultDto> {
    const { assessment, callerParticipant, partnerParticipant } =
      await requireActiveParticipantAssessment(prisma, assessmentId, userId);

    if (assessment.status !== AssessmentStatus.COMPLETED) {
      throw new AppError(
        'Results are available only after both participants submit all answers',
        409,
        { code: 'ASSESSMENT_NOT_COMPLETED' },
      );
    }

    const result = await prisma.assessmentResult.findUnique({
      where: { assessmentId },
    });
    if (!result) {
      throw new AppError('Assessment results not found', 404);
    }

    const [callerPref, partnerPref] = await Promise.all([
      prisma.answerVisibilityPreference.findUnique({
        where: { participantId: callerParticipant.id },
      }),
      partnerParticipant
        ? prisma.answerVisibilityPreference.findUnique({
            where: { participantId: partnerParticipant.id },
          })
        : Promise.resolve(null),
    ]);

    return toAssessmentResultDto({
      result,
      assessmentType:
        (assessment as { assessmentType?: AssessmentType }).assessmentType ??
        AssessmentType.PARTNERS,
      callerRole: callerParticipant.role,
      myAnswersShared: isSharedFlag(callerPref),
      partnerAnswersShared: isSharedFlag(partnerPref),
    });
  },

  /**
   * Allows a participant to independently reveal or hide ONLY their own answers
   * after the assessment is COMPLETED. Never alters the other participant's preference.
   */
  async updateAnswerVisibilityPreference(
    assessmentId: string,
    userId: string,
    shareAnswersWithPartner: boolean,
  ): Promise<AnswerVisibilityDto> {
    const { assessment, callerParticipant } =
      await requireActiveParticipantAssessment(prisma, assessmentId, userId);

    if (assessment.status !== AssessmentStatus.COMPLETED) {
      throw new AppError(
        'Answer reveal preference can only be updated after both participants complete the assessment',
        409,
        { code: 'ASSESSMENT_NOT_COMPLETED' },
      );
    }

    const mode = shareAnswersWithPartner
      ? AnswerVisibilityMode.VISIBLE_TO_PARTNER
      : AnswerVisibilityMode.HIDDEN;

    const updated = await prisma.answerVisibilityPreference.upsert({
      where: { participantId: callerParticipant.id },
      update: {
        shareAnswersWithPartner,
        visibilityMode: mode,
      },
      create: {
        assessmentId: assessment.id,
        participantId: callerParticipant.id,
        shareAnswersWithPartner,
        visibilityMode: mode,
      },
    });

    return {
      assessmentId: updated.assessmentId,
      participantId: updated.participantId,
      shareAnswersWithPartner: updated.shareAnswersWithPartner,
      visibilityMode: updated.visibilityMode,
      updatedAt: updated.updatedAt,
    };
  },

  /**
   * Returns the other participant's answers ONLY after BOTH participants have submitted
   * AND the other participant has explicitly opted to reveal their answers.
   */
  async getPartnerRevealedAnswers(
    assessmentId: string,
    userId: string,
  ): Promise<PartnerRevealedAnswersDto> {
    const { assessment, callerParticipant, partnerParticipant } =
      await requireActiveParticipantAssessment(prisma, assessmentId, userId);

    if (assessment.status !== AssessmentStatus.COMPLETED) {
      throw new AppError(
        'Other participant answers remain private until both participants submit and complete the assessment',
        403,
        { code: 'ASSESSMENT_NOT_COMPLETED' },
      );
    }

    if (!partnerParticipant) {
      throw new AppError('Partner participant record not found', 404);
    }

    const userBlockRepo = (prisma as typeof prisma).userBlock;
    if (userBlockRepo && typeof userBlockRepo.findFirst === 'function') {
      const activeBlock = await userBlockRepo.findFirst({
        where: {
          isActive: true,
          OR: [
            { blockerId: userId, blockedId: partnerParticipant.userId },
            { blockerId: partnerParticipant.userId, blockedId: userId },
          ],
        },
      });
      if (activeBlock) {
        throw new AppError(
          'Cannot view revealed partner answers while a user block is active',
          403,
          { code: 'BLOCKED' },
        );
      }
    }

    const partnerPref = await prisma.answerVisibilityPreference.findUnique({
      where: { participantId: partnerParticipant.id },
    });

    if (!isSharedFlag(partnerPref)) {
      throw new AppError(
        'The other participant has not agreed to reveal their answers',
        403,
        { code: 'PARTNER_ANSWERS_HIDDEN' },
      );
    }

    const partnerAnswers = await prisma.assessmentAnswer.findMany({
      where: {
        assessmentId,
        participantId: partnerParticipant.id,
      },
      include: {
        assessmentQuestion: {
          select: {
            displayOrder: true,
            sourceType: true,
            questionTranslationsSnapshot: true,
          },
        },
      },
    });

    return {
      assessmentId,
      partnerDisplayName: partnerParticipant.user.displayName,
      answers: partnerAnswers
        .sort(
          (a, b) =>
            a.assessmentQuestion.displayOrder - b.assessmentQuestion.displayOrder,
        )
        .map((row) =>
          formatParticipantAnswerDto(row, callerParticipant.languageSnapshot),
        ),
    };
  },

  /**
   * Soft-deletes ONLY the requesting participant's copy of a COMPLETED, CANCELLED,
   * or EXPIRED assessment. Preserves the other participant's copy, results, and history.
   */
  async deleteParticipantAssessmentCopy(
    assessmentId: string,
    userId: string,
    now: Date = new Date(),
  ): Promise<DeleteAssessmentCopyResult> {
    return prisma.$transaction(async (tx) => {
      const { assessment, callerParticipant } =
        await requireActiveParticipantAssessment(tx, assessmentId, userId);

      if (assessment.status === AssessmentStatus.ACTIVE) {
        throw new AppError(
          'An active assessment cannot be directly deleted. It must first be cancelled using the cancellation flow.',
          409,
          { code: 'ACTIVE_CANNOT_DELETE' },
        );
      }

      if (!DELETABLE_ASSESSMENT_STATUSES.has(assessment.status)) {
        throw new AppError(
          `Assessment copy cannot be deleted while assessment status is ${assessment.status}`,
          409,
          { code: 'STATUS_NOT_DELETABLE' },
        );
      }

      const claim = await tx.assessmentParticipant.updateMany({
        where: {
          id: callerParticipant.id,
          assessmentId,
          userId,
          deletedAt: null,
        },
        data: { deletedAt: now },
      });

      if (claim.count !== 1) {
        throw new AppError(
          'This assessment copy has already been deleted for your account',
          404,
          { code: 'PARTICIPANT_COPY_DELETED' },
        );
      }

      return {
        assessmentId,
        participantId: callerParticipant.id,
        deletedAt: now,
        sharedDataRetainedForPartner: true,
      };
    });
  },

  /**
   * Cancels an ACTIVE assessment at either participant's request.
   * Invitations have already been accepted, so zero allowance refund is issued.
   */
  async cancelActiveAssessment(
    assessmentId: string,
    userId: string,
    reason?: string,
    now: Date = new Date(),
  ): Promise<CancelActiveAssessmentResult> {
    const outcome = await prisma.$transaction(async (tx) => {
      const { assessment, callerParticipant, partnerParticipant } =
        await requireActiveParticipantAssessment(tx, assessmentId, userId);

      if (assessment.status !== AssessmentStatus.ACTIVE) {
        throw new AppError(
          'Only ACTIVE assessments can be cancelled through this action',
          409,
          { code: 'ASSESSMENT_NOT_ACTIVE' },
        );
      }

      const claim = await tx.assessment.updateMany({
        where: {
          id: assessmentId,
          status: AssessmentStatus.ACTIVE,
        },
        data: {
          status: AssessmentStatus.CANCELLED,
          cancelledAt: now,
          cancelledByUserId: userId,
          cancellationReason:
            reason?.trim() || 'Cancelled by assessment participant',
        },
      });

      if (claim.count !== 1) {
        throw new AppError(
          'Assessment status changed concurrently and could not be cancelled',
          409,
          { code: 'CONCURRENT_MODIFICATION' },
        );
      }

      await tx.assessmentParticipant.updateMany({
        where: {
          assessmentId,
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

      return {
        callerName: callerParticipant.user.displayName,
        partnerUser: partnerParticipant?.user ?? null,
      };
    });

    if (outcome.partnerUser) {
      const partnerMessages = getBotMessages(outcome.partnerUser.preferredLanguage);
      await sendTelegramNotification(
        outcome.partnerUser.telegramId,
        partnerMessages.assessmentCancelledByPartner(outcome.callerName),
      );
    }

    return {
      assessmentId,
      status: 'CANCELLED',
      cancelledAt: now,
      cancelledByUserId: userId,
      refundedAllowance: false,
    };
  },

  /**
   * Lists active approved Telegram channels available for anonymous report publication requests.
   */
  async listActiveAnonymousChannels(): Promise<ApprovedAnonymousChannelOption[]> {
    const repo = prisma.approvedTelegramChannel as typeof prisma.approvedTelegramChannel & {
      findMany?: typeof prisma.approvedTelegramChannel.findMany;
    };
    if (typeof repo.findMany === 'function') {
      return repo.findMany({
        where: { isActive: true, revokedAt: null },
        orderBy: { approvedAt: 'asc' },
        select: {
          id: true,
          channelTitle: true,
          channelUsername: true,
        },
      });
    }

    const first = await repo.findFirst({
      where: { isActive: true, revokedAt: null },
      orderBy: { approvedAt: 'asc' },
      select: {
        id: true,
        channelTitle: true,
        channelUsername: true,
      },
    });
    return first ? [first] : [];
  },

  /**
   * Allows either participant independently to request anonymous publication
   * of a COMPLETED assessment (without requiring mutual consent or auto-publishing).
   */
  async requestAnonymousReport(
    input: RequestAnonymousReportInput,
    now: Date = new Date(),
  ): Promise<AnonymousReportRequestResult> {
    return prisma.$transaction(async (tx) => {
      const { assessment, callerParticipant } =
        await requireActiveParticipantAssessment(tx, input.assessmentId, input.userId);

      if (assessment.status !== AssessmentStatus.COMPLETED) {
        throw new AppError(
          'Anonymous report publication can only be requested for completed assessments',
          409,
          { code: 'ASSESSMENT_NOT_COMPLETED' },
        );
      }

      const assessmentType =
        (assessment as { assessmentType?: AssessmentType }).assessmentType ??
        AssessmentType.PARTNERS;
      if (assessmentType === AssessmentType.GETTING_TO_KNOW_EACH_OTHER) {
        throw new AppError(
          'Anonymous compatibility reports are only supported for two-participant mutual assessments',
          400,
          { code: 'ANONYMOUS_REPORT_UNSUPPORTED_FOR_TYPE' },
        );
      }

      const result = await tx.assessmentResult.findUnique({
        where: { assessmentId: assessment.id },
      });
      if (!result) {
        throw new AppError('Assessment results not found', 404);
      }

      const channel = input.channelId
        ? await tx.approvedTelegramChannel.findUnique({
            where: { id: input.channelId },
          })
        : await tx.approvedTelegramChannel.findFirst({
            where: { isActive: true, revokedAt: null },
            orderBy: { approvedAt: 'asc' },
          });

      if (!channel) {
        throw new AppError(
          input.channelId
            ? 'Approved Telegram channel not found'
            : 'No active approved Telegram channel is configured for anonymous reports',
          input.channelId ? 404 : 503,
          { code: 'CHANNEL_UNAVAILABLE' },
        );
      }

      if (!channel.isActive || channel.revokedAt !== null) {
        throw new AppError(
          'Selected Telegram channel is not active or has been revoked',
          400,
          { code: 'CHANNEL_INACTIVE' },
        );
      }

      const existingActive = await tx.anonymousReportRequest.findFirst({
        where: {
          assessmentId: assessment.id,
          requestedByParticipantId: callerParticipant.id,
          channelId: channel.id,
          status: {
            in: [
              AnonymousReportRequestStatus.PENDING,
              AnonymousReportRequestStatus.PUBLISHED,
            ],
          },
        },
      });

      if (existingActive) {
        throw new AppError(
          'An anonymous report request has already been submitted for this assessment',
          409,
          { code: 'ANONYMOUS_REQUEST_EXISTS' },
        );
      }

      const consentRepo = (tx as typeof prisma).anonymousReportConsent;
      if (consentRepo && typeof consentRepo.upsert === 'function') {
        await consentRepo.upsert({
          where: {
            assessmentId_participantId: {
              assessmentId: assessment.id,
              participantId: callerParticipant.id,
            },
          },
          update: {
            consented: true,
            consentedAt: now,
            revokedAt: null,
          },
          create: {
            assessmentId: assessment.id,
            participantId: callerParticipant.id,
            consented: true,
            consentedAt: now,
          },
        });
      }

      const created = await tx.anonymousReportRequest.create({
        data: {
          assessmentId: assessment.id,
          requestedByParticipantId: callerParticipant.id,
          channelId: channel.id,
          status: AnonymousReportRequestStatus.PENDING,
          requestedAt: now,
        },
      });

      return {
        id: created.id,
        assessmentId: created.assessmentId,
        requestedByParticipantId: created.requestedByParticipantId,
        channelId: channel.id,
        channelTitle: channel.channelTitle,
        status: created.status,
        requestedAt: created.requestedAt,
        mutualConsentRequired: false,
        publicReportPreview: buildAnonymousPublicReportPayload({
          pairwiseCompatibilityScore: result.pairwiseCompatibilityScore ?? 0,
          averageIndividualScore: result.averageIndividualScore,
        }),
      };
    });
  },
};
