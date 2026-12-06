import {
  AccountStatus,
  AssessmentStatus,
  Language,
  ParticipantStatus,
  QuestionAnswerType,
} from '@prisma/client';
import { Markup, type Context } from 'telegraf';
import { assessmentParticipationService } from '../modules/assessments/assessment.participation.service';
import type { ParticipantQuestionPromptDto } from '../modules/assessments/assessment.participation.types';
import { AppError } from '../utils/AppError';
import { getBotMessages } from './i18n';
import { registrationService } from './registration.service';
import {
  deleteBotSessionState,
  loadBotSessionState,
  saveBotSessionState,
} from './sessionStore';

export interface AnsweringSessionState {
  assessmentId: string;
  userId: string;
  language: Language;
  questions: ParticipantQuestionPromptDto[];
  currentIndex: number;
  selectedOptionsByQuestionId: Map<string, string[]>;
}

interface SerializedAnsweringSession {
  assessmentId: string;
  userId: string;
  language: Language;
  questions: ParticipantQuestionPromptDto[];
  currentIndex: number;
  selectedOptionsEntries: Array<[string, string | string[]]>;
}

const ANSWERING_FLOW_KIND = 'ANSWERING_SESSION';
const answeringSessionsByTelegramId = new Map<bigint, AnsweringSessionState>();

export function clearAnsweringSession(telegramId: bigint): void {
  answeringSessionsByTelegramId.delete(telegramId);
  void deleteBotSessionState(telegramId, ANSWERING_FLOW_KIND).catch(() => undefined);
}

async function persistAnsweringSession(
  telegramId: bigint,
  session: AnsweringSessionState,
): Promise<void> {
  answeringSessionsByTelegramId.set(telegramId, session);
  const payload: SerializedAnsweringSession = {
    assessmentId: session.assessmentId,
    userId: session.userId,
    language: session.language,
    questions: session.questions,
    currentIndex: session.currentIndex,
    selectedOptionsEntries: Array.from(session.selectedOptionsByQuestionId.entries()),
  };
  await saveBotSessionState(telegramId, ANSWERING_FLOW_KIND, payload);
}

async function getOrLoadAnsweringSession(
  telegramId: bigint,
): Promise<AnsweringSessionState | null> {
  const cached = answeringSessionsByTelegramId.get(telegramId);
  if (cached) return cached;
  const loaded = await loadBotSessionState<SerializedAnsweringSession>(
    telegramId,
    ANSWERING_FLOW_KIND,
  );
  if (!loaded) return null;
  const normalizedEntries: Array<[string, string[]]> = (
    loaded.selectedOptionsEntries ?? []
  ).map(([k, v]) => [k, Array.isArray(v) ? v : v ? [v] : []]);
  const hydrated: AnsweringSessionState = {
    assessmentId: loaded.assessmentId,
    userId: loaded.userId,
    language: loaded.language,
    questions: loaded.questions,
    currentIndex: loaded.currentIndex,
    selectedOptionsByQuestionId: new Map(normalizedEntries),
  };
  answeringSessionsByTelegramId.set(telegramId, hydrated);
  return hydrated;
}

async function requireRegisteredUserForParticipation(
  ctx: Context,
  telegramId: bigint,
) {
  const state = await registrationService.getState(telegramId);
  if (state.kind !== 'REGISTERED') {
    const lang =
      state.kind === 'IN_PROGRESS' && state.progress.preferredLanguage
        ? state.progress.preferredLanguage
        : Language.ENGLISH;
    await ctx.reply(getBotMessages(lang).useStartFirst);
    return null;
  }
  if (state.user.accountStatus !== AccountStatus.ACTIVE) {
    answeringSessionsByTelegramId.delete(telegramId);
    await ctx.reply(getBotMessages(state.user.preferredLanguage).accountInactiveNotice);
    return null;
  }
  return state.user;
}

function mapParticipationError(err: unknown, language: Language): string {
  const messages = getBotMessages(language);
  if (!(err instanceof AppError)) {
    return messages.genericError;
  }

  const code = (err.details as { code?: string } | undefined)?.code;
  switch (code) {
    case 'ALREADY_SUBMITTED':
      return messages.answeringAlreadySubmitted;
    case 'PARTNER_ANSWERS_HIDDEN':
      return messages.partnerAnswersHiddenNotice;
    case 'ASSESSMENT_NOT_COMPLETED':
      return messages.partnerAnswersNotCompletedNotice;
    case 'RECEIVER_ONLY_ASSESSMENT':
      return messages.receiverOnlyAssessmentNotice;
    case 'LANGUAGE_UNAVAILABLE':
      return err.message;
    case 'ACTIVE_CANNOT_DELETE':
      return messages.assessmentActiveCannotDeleteNotice;
    default:
      return err.message;
  }
}

async function sendQuestionPrompt(
  ctx: Context,
  session: AnsweringSessionState,
): Promise<void> {
  const messages = getBotMessages(session.language);
  const question = session.questions[session.currentIndex];
  if (!question) {
    await ctx.reply(
      messages.answeringConfirmPrompt(session.selectedOptionsByQuestionId.size),
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            messages.btnConfirmSubmission,
            `ans_confirm:${session.assessmentId}`,
          ),
        ],
        [Markup.button.callback(messages.btnCancel, 'asmt:cancel')],
      ]),
    );
    return;
  }

  const isMultiSelect =
    question.answerType === QuestionAnswerType.MULTIPLE_SELECT;
  const selectedIds = new Set(
    session.selectedOptionsByQuestionId.get(question.assessmentQuestionId) ?? [],
  );

  const baseText = messages.answeringQuestionPrompt(
    session.currentIndex + 1,
    session.questions.length,
    question.questionText,
    question.helpText,
  );
  const text = isMultiSelect
    ? `${baseText}\n\n${messages.multiSelectPromptHint}`
    : baseText;

  const optionButtons = question.options.map((opt, optIdx) => [
    Markup.button.callback(
      `${isMultiSelect && selectedIds.has(opt.id) ? '✓ ' : ''}${opt.label}`,
      `ans_opt:${session.currentIndex}:${optIdx}`,
    ),
  ]);
  if (isMultiSelect) {
    optionButtons.push([
      Markup.button.callback(
        messages.btnDoneSelectingOptions,
        `ans_next:${session.currentIndex}`,
      ),
    ]);
  }
  optionButtons.push([Markup.button.callback(messages.btnCancel, 'asmt:cancel')]);

  await ctx.reply(text, Markup.inlineKeyboard(optionButtons));
}

function buildResultsKeyboard(
  assessmentId: string,
  myAnswersShared: boolean,
  language: Language,
) {
  const messages = getBotMessages(language);
  const visibilityButton = myAnswersShared
    ? Markup.button.callback(
        messages.btnKeepAnswersPrivate,
        `vis_no:${assessmentId}`,
      )
    : Markup.button.callback(
        messages.btnRevealMyAnswers,
        `vis_yes:${assessmentId}`,
      );

  return Markup.inlineKeyboard([
    [visibilityButton],
    [
      Markup.button.callback(
        messages.btnViewPartnerAnswers,
        `ans_partner:${assessmentId}`,
      ),
    ],
    [
      Markup.button.callback(
        messages.btnRequestAnonymousReport,
        `anon_req:${assessmentId}`,
      ),
    ],
    [
      Markup.button.callback(
        messages.btnDeleteAssessmentCopy,
        `asmt_del:${assessmentId}`,
      ),
    ],
  ]);
}

export async function handleAssessmentsCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const items = await assessmentParticipationService.listParticipantAssessments(
    user.id,
  );

  if (items.length === 0) {
    await ctx.reply(messages.noAssessmentsFound);
    return;
  }

  await ctx.reply(messages.yourAssessmentsHeader);

  for (const item of items) {
    const summaryLine = `• ${item.partnerDisplayName} — ${item.assessmentStatus} (${item.answeredCount}/${item.totalQuestions})`;
    const rows = [];

    if (item.assessmentStatus === AssessmentStatus.ACTIVE) {
      if (item.participantStatus !== ParticipantStatus.COMPLETED) {
        rows.push([
          Markup.button.callback(
            messages.btnStartAnswering,
            `ans_start:${item.assessmentId}`,
          ),
        ]);
      }
      rows.push([
        Markup.button.callback(
          messages.btnSubmissionStatus,
          `ans_status:${item.assessmentId}`,
        ),
      ]);
      rows.push([
        Markup.button.callback(
          messages.btnCancelAssessment,
          `asmt_cancel:${item.assessmentId}`,
        ),
      ]);
    } else if (item.assessmentStatus === AssessmentStatus.COMPLETED) {
      rows.push([
        Markup.button.callback(
          messages.btnViewResults,
          `res_view:${item.assessmentId}`,
        ),
      ]);
      rows.push([
        Markup.button.callback(
          item.myAnswersShared
            ? messages.btnKeepAnswersPrivate
            : messages.btnRevealMyAnswers,
          item.myAnswersShared
            ? `vis_no:${item.assessmentId}`
            : `vis_yes:${item.assessmentId}`,
        ),
      ]);
      rows.push([
        Markup.button.callback(
          messages.btnViewPartnerAnswers,
          `ans_partner:${item.assessmentId}`,
        ),
      ]);
      rows.push([
        Markup.button.callback(
          messages.btnRequestAnonymousReport,
          `anon_req:${item.assessmentId}`,
        ),
      ]);
      rows.push([
        Markup.button.callback(
          messages.btnDeleteAssessmentCopy,
          `asmt_del:${item.assessmentId}`,
        ),
      ]);
    } else if (
      item.assessmentStatus === AssessmentStatus.CANCELLED ||
      item.assessmentStatus === AssessmentStatus.EXPIRED
    ) {
      rows.push([
        Markup.button.callback(
          messages.btnDeleteAssessmentCopy,
          `asmt_del:${item.assessmentId}`,
        ),
      ]);
    }

    await ctx.reply(summaryLine, Markup.inlineKeyboard(rows));
  }
}

export async function handleStartAnsweringAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const data =
      await assessmentParticipationService.getUnansweredQuestionsForParticipant(
        assessmentId,
        user.id,
      );

    if (data.questions.length === 0) {
      await ctx.reply(messages.answeringAlreadySubmitted);
      return;
    }

    const session: AnsweringSessionState = {
      assessmentId,
      userId: user.id,
      language: data.participantLanguage,
      questions: data.questions,
      currentIndex: 0,
      selectedOptionsByQuestionId: new Map(),
    };

    await persistAnsweringSession(telegramId, session);
    await sendQuestionPrompt(ctx, session);
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleSelectAnswerOptionAction(
  ctx: Context,
  telegramId: bigint,
  questionIndex: number,
  optionIndex: number,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const session = await getOrLoadAnsweringSession(telegramId);
  const messages = getBotMessages(user.preferredLanguage);

  if (!session || questionIndex !== session.currentIndex) {
    await ctx.reply(messages.unexpectedMessageWhenRegistered);
    return;
  }

  const question = session.questions[questionIndex];
  const option = question?.options[optionIndex];
  if (!question || !option) {
    await ctx.reply(messages.genericError);
    return;
  }

  if (question.answerType === QuestionAnswerType.MULTIPLE_SELECT) {
    const existing = new Set(
      session.selectedOptionsByQuestionId.get(question.assessmentQuestionId) ?? [],
    );
    if (existing.has(option.id)) {
      existing.delete(option.id);
    } else {
      existing.add(option.id);
    }
    session.selectedOptionsByQuestionId.set(
      question.assessmentQuestionId,
      Array.from(existing),
    );
    await persistAnsweringSession(telegramId, session);
    await sendQuestionPrompt(ctx, session);
    return;
  }

  session.selectedOptionsByQuestionId.set(
    question.assessmentQuestionId,
    [option.id],
  );
  session.currentIndex += 1;

  await persistAnsweringSession(telegramId, session);
  await sendQuestionPrompt(ctx, session);
}

export async function handleFinishMultiSelectQuestionAction(
  ctx: Context,
  telegramId: bigint,
  questionIndex: number,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const session = await getOrLoadAnsweringSession(telegramId);
  const messages = getBotMessages(user.preferredLanguage);

  if (!session || questionIndex !== session.currentIndex) {
    await ctx.reply(messages.unexpectedMessageWhenRegistered);
    return;
  }

  const question = session.questions[questionIndex];
  if (!question) {
    await ctx.reply(messages.genericError);
    return;
  }

  const chosen =
    session.selectedOptionsByQuestionId.get(question.assessmentQuestionId) ?? [];
  if (chosen.length === 0) {
    await ctx.reply(messages.multiSelectSelectAtLeastOne);
    return;
  }

  session.currentIndex += 1;
  await persistAnsweringSession(telegramId, session);
  await sendQuestionPrompt(ctx, session);
}

export async function handleConfirmAnswerSubmissionAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const session = await getOrLoadAnsweringSession(telegramId);

  if (!session || session.assessmentId !== assessmentId) {
    await ctx.reply(messages.unexpectedMessageWhenRegistered);
    return;
  }

  const answers = session.questions
    .map((q) => {
      const chosenIds =
        session.selectedOptionsByQuestionId.get(q.assessmentQuestionId) ?? [];
      if (chosenIds.length === 0) return null;
      if (q.answerType === QuestionAnswerType.MULTIPLE_SELECT) {
        return {
          assessmentQuestionId: q.assessmentQuestionId,
          selectedOptionIds: chosenIds,
        };
      }
      return {
        assessmentQuestionId: q.assessmentQuestionId,
        selectedOptionId: chosenIds[0]!,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (answers.length === 0) {
    await ctx.reply(messages.genericError);
    return;
  }

  try {
    const outcome = await assessmentParticipationService.submitAnswers({
      assessmentId,
      userId: user.id,
      answers,
    });
    clearAnsweringSession(telegramId);

    if (outcome.assessmentCompleted && outcome.result) {
      await ctx.reply(
        messages.resultsSummaryMessage({
          assessmentType: outcome.result.assessmentType,
          callerIndividualScore: outcome.result.callerIndividualScore,
          partnerIndividualScore: outcome.result.partnerIndividualScore,
          pairwiseCompatibilityScore: outcome.result.pairwiseCompatibilityScore,
          averageIndividualScore: outcome.result.averageIndividualScore,
          myAnswersShared: outcome.result.myAnswersShared,
          partnerAnswersShared: outcome.result.partnerAnswersShared,
          disclaimer: outcome.result.disclaimer,
        }),
        buildResultsKeyboard(
          assessmentId,
          outcome.result.myAnswersShared,
          user.preferredLanguage,
        ),
      );
      return;
    }

    await ctx.reply(
      messages.answeringCompletedWaitingPartner(
        outcome.answeredCount,
        outcome.totalQuestions,
      ),
    );
  } catch (err) {
    clearAnsweringSession(telegramId);
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleSubmissionStatusAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const status =
      await assessmentParticipationService.getParticipantSubmissionStatus(
        assessmentId,
        user.id,
      );
    await ctx.reply(
      messages.submissionStatusSummary({
        assessmentStatus: status.assessmentStatus,
        participantStatus: status.participantStatus,
        answeredCount: status.answeredCount,
        totalQuestions: status.totalQuestions,
      }),
    );
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleViewResultsAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const result = await assessmentParticipationService.getAssessmentResults(
      assessmentId,
      user.id,
    );
    await ctx.reply(
      messages.resultsSummaryMessage({
        assessmentType: result.assessmentType,
        callerIndividualScore: result.callerIndividualScore,
        partnerIndividualScore: result.partnerIndividualScore,
        pairwiseCompatibilityScore: result.pairwiseCompatibilityScore,
        averageIndividualScore: result.averageIndividualScore,
        myAnswersShared: result.myAnswersShared,
        partnerAnswersShared: result.partnerAnswersShared,
        disclaimer: result.disclaimer,
      }),
      buildResultsKeyboard(
        assessmentId,
        result.myAnswersShared,
        user.preferredLanguage,
      ),
    );
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleSetVisibilityAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
  shareAnswersWithPartner: boolean,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    await assessmentParticipationService.updateAnswerVisibilityPreference(
      assessmentId,
      user.id,
      shareAnswersWithPartner,
    );
    await ctx.reply(
      shareAnswersWithPartner
        ? messages.visibilityUpdatedShared
        : messages.visibilityUpdatedHidden,
    );
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleViewPartnerAnswersAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const data =
      await assessmentParticipationService.getPartnerRevealedAnswers(
        assessmentId,
        user.id,
      );
    const lines = [
      messages.partnerAnswersHeader(data.partnerDisplayName),
      '',
      ...data.answers.map(
        (a) => `${a.displayOrder}. ${a.questionText}\n→ ${a.selectedOptionLabel}`,
      ),
    ];
    await ctx.reply(lines.join('\n'));
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleRequestAnonymousReportAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const channels =
      await assessmentParticipationService.listActiveAnonymousChannels();

    if (channels.length === 0) {
      await ctx.reply(messages.noAnonymousChannelsNotice);
      return;
    }

    if (channels.length > 1) {
      await ctx.reply(
        messages.chooseAnonymousChannelPrompt,
        Markup.inlineKeyboard(
          channels.map((c) => [
            Markup.button.callback(
              c.channelUsername
                ? `${c.channelTitle} (${c.channelUsername})`
                : c.channelTitle,
              `anon_req_ch:${assessmentId}:${c.id}`,
            ),
          ]),
        ),
      );
      return;
    }

    const req = await assessmentParticipationService.requestAnonymousReport({
      assessmentId,
      userId: user.id,
      channelId: channels[0]!.id,
    });
    await ctx.reply(
      messages.anonymousReportRequestedNotice(
        req.channelTitle,
        req.publicReportPreview.pairwiseCompatibilityScore,
        req.publicReportPreview.averageIndividualScore,
      ),
    );
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleRequestAnonymousReportWithChannelAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
  channelId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const req = await assessmentParticipationService.requestAnonymousReport({
      assessmentId,
      userId: user.id,
      channelId,
    });
    await ctx.reply(
      messages.anonymousReportRequestedNotice(
        req.channelTitle,
        req.publicReportPreview.pairwiseCompatibilityScore,
        req.publicReportPreview.averageIndividualScore,
      ),
    );
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleCancelActiveAssessmentAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    await assessmentParticipationService.cancelActiveAssessment(
      assessmentId,
      user.id,
    );
    clearAnsweringSession(telegramId);
    await ctx.reply(messages.assessmentCancelledSelfNotice);
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}

export async function handleDeleteAssessmentCopyAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUserForParticipation(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    await assessmentParticipationService.deleteParticipantAssessmentCopy(
      assessmentId,
      user.id,
    );
    await ctx.reply(messages.assessmentCopyDeletedNotice);
  } catch (err) {
    await ctx.reply(mapParticipationError(err, user.preferredLanguage));
  }
}
