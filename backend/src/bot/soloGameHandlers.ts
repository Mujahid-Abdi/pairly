import {
  AccountStatus,
  GameAnswerStatus,
  GameSessionStatus,
  GameType,
  Language,
} from '@prisma/client';
import { Markup, type Context } from 'telegraf';
import { prisma } from '../database/prisma';
import {
  soloGameService,
  type SoloPromptDto,
  type SoloQuickFireSummaryDto,
} from '../modules/games/soloGame.service';
import { AppError } from '../utils/AppError';
import { getBotMessages, type BotMessages } from './i18n';
import {
  deleteBotSessionState,
  loadBotSessionState,
  saveBotSessionState,
} from './sessionStore';

export type SoloGameInputDraft =
  | {
      kind: 'QUICK_FIRE';
      userId: string;
      language: Language;
      sessionId: string;
      answerId: string;
    }
  | {
      kind: 'DAILY_QUESTION';
      userId: string;
      language: Language;
      gameQuestionId: string;
      dateKey: string;
    };

const FLOW_KIND = 'SOLO_GAME_INPUT';
const soloDrafts = new Map<string, SoloGameInputDraft>();

export function clearSoloGameDraft(telegramId: bigint): void {
  soloDrafts.delete(telegramId.toString());
  void deleteBotSessionState(telegramId, FLOW_KIND).catch(() => undefined);
}

async function setSoloGameDraft(
  telegramId: bigint,
  draft: SoloGameInputDraft,
): Promise<void> {
  soloDrafts.set(telegramId.toString(), draft);
  await saveBotSessionState(telegramId, FLOW_KIND, draft);
}

async function getSoloGameDraft(
  telegramId: bigint,
): Promise<SoloGameInputDraft | null> {
  const cached = soloDrafts.get(telegramId.toString());
  if (cached) return cached;
  const loaded = await loadBotSessionState<SoloGameInputDraft>(
    telegramId,
    FLOW_KIND,
  );
  if (loaded) {
    soloDrafts.set(telegramId.toString(), loaded);
  }
  return loaded;
}

async function loadActiveRegisteredUser(ctx: Context, telegramId: bigint) {
  const user = await prisma.user.findUnique({
    where: { telegramId },
    select: {
      id: true,
      telegramId: true,
      displayName: true,
      preferredLanguage: true,
      accountStatus: true,
    },
  });

  if (!user) {
    await ctx.reply(getBotMessages(Language.ENGLISH).useStartFirst);
    return null;
  }

  if (user.accountStatus !== AccountStatus.ACTIVE) {
    clearSoloGameDraft(telegramId);
    await ctx.reply(getBotMessages(user.preferredLanguage).accountInactiveNotice);
    return null;
  }

  return user;
}

function getGameLabel(messages: BotMessages, gameType: GameType): string {
  switch (gameType) {
    case GameType.QUICK_FIRE:
      return messages.soloGameLabelQuickFire;
    case GameType.WOULD_YOU_RATHER:
      return messages.soloGameLabelWouldYouRather;
    case GameType.DAILY_QUESTION:
    case GameType.DAILY_CHALLENGE:
    default:
      return messages.soloGameLabelDailyQuestion;
  }
}

function getSessionStatusLabel(
  messages: BotMessages,
  status: GameSessionStatus,
): string {
  switch (status) {
    case GameSessionStatus.COMPLETED:
      return messages.soloSessionStatusCompleted;
    case GameSessionStatus.ABANDONED:
      return messages.soloSessionStatusAbandoned;
    case GameSessionStatus.IN_PROGRESS:
    default:
      return messages.soloSessionStatusInProgress;
  }
}

function getAnswerStatusLabel(
  messages: BotMessages,
  status: GameAnswerStatus,
): string {
  switch (status) {
    case GameAnswerStatus.ANSWERED:
      return messages.soloAnswerStatusAnswered;
    case GameAnswerStatus.SKIPPED:
      return messages.soloAnswerStatusSkipped;
    case GameAnswerStatus.TIMED_OUT:
    default:
      return messages.soloAnswerStatusTimedOut;
  }
}

function buildSoloMenuKeyboard(messages: BotMessages) {
  return Markup.inlineKeyboard([
    [Markup.button.callback(messages.btnSoloQuickFire, 'solo:qf')],
    [Markup.button.callback(messages.btnSoloWouldYouRather, 'solo:wyr')],
    [Markup.button.callback(messages.btnSoloDailyQuestion, 'solo:daily')],
    [Markup.button.callback(messages.btnSoloHistory, 'solo:hist')],
    [Markup.button.callback(messages.btnSoloPlayTogetherSoon, 'solo:pt_soon')],
  ]);
}

function buildBackToSoloMenuKeyboard(messages: BotMessages) {
  return Markup.inlineKeyboard([
    [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
  ]);
}

function pickPlayfulLine(items: string[], seedText: string): string {
  if (items.length === 0) return '';
  let sum = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    sum = (sum + seedText.charCodeAt(i)) % items.length;
  }
  return items[sum] ?? items[0] ?? '';
}

async function sendQuickFirePrompt(
  ctx: Context,
  telegramId: bigint,
  userId: string,
  language: Language,
  prompt: SoloPromptDto,
): Promise<void> {
  const messages = getBotMessages(language);
  await setSoloGameDraft(telegramId, {
    kind: 'QUICK_FIRE',
    userId,
    language,
    sessionId: prompt.sessionId,
    answerId: prompt.answerId,
  });

  const remainingSeconds = prompt.timerDeadlineAt
    ? Math.max(1, Math.ceil((prompt.timerDeadlineAt.getTime() - Date.now()) / 1000))
    : (prompt.timerSeconds ?? 15);

  await ctx.reply(
    messages.soloQuickFirePrompt(
      prompt.questionOrder,
      prompt.totalQuestions,
      prompt.text,
      remainingSeconds,
    ),
    Markup.inlineKeyboard([
      [
        Markup.button.callback(
          messages.btnSoloSkip,
          `solo:qf_s:${prompt.answerId}`,
        ),
        Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu'),
      ],
    ]),
  );
}

async function sendQuickFireSummary(
  ctx: Context,
  telegramId: bigint,
  language: Language,
  summary: SoloQuickFireSummaryDto,
): Promise<void> {
  clearSoloGameDraft(telegramId);
  const messages = getBotMessages(language);
  const playfulNote = pickPlayfulLine(
    messages.soloQuickFirePlayfulNotes,
    summary.sessionId,
  );

  await ctx.reply(
    messages.soloQuickFireSummary(summary, playfulNote),
    Markup.inlineKeyboard([
      [Markup.button.callback(messages.btnSoloPlayAgain, 'solo:qf_new')],
      [
        Markup.button.callback(
          messages.btnSoloViewAnswers,
          `solo:hv:${summary.sessionId}`,
        ),
      ],
      [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
    ]),
  );
}

async function sendWouldYouRatherPrompt(
  ctx: Context,
  language: Language,
  prompt: SoloPromptDto,
): Promise<void> {
  const messages = getBotMessages(language);
  const labelA =
    prompt.choices.find((c) => c.choiceKey === 'CHOICE_A')?.label ?? 'Option A';
  const labelB =
    prompt.choices.find((c) => c.choiceKey === 'CHOICE_B')?.label ?? 'Option B';

  await ctx.reply(
    messages.soloWouldYouRatherPrompt(prompt.questionOrder, prompt.text),
    Markup.inlineKeyboard([
      [
        Markup.button.callback(
          `🅰️ ${labelA}`,
          `solo:wyr_p:${prompt.answerId}:A`,
        ),
      ],
      [
        Markup.button.callback(
          `🅱️ ${labelB}`,
          `solo:wyr_p:${prompt.answerId}:B`,
        ),
      ],
      [
        Markup.button.callback(
          messages.btnSoloSkip,
          `solo:wyr_s:${prompt.answerId}`,
        ),
        Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu'),
      ],
    ]),
  );
}

async function handleSoloError(
  ctx: Context,
  telegramId: bigint,
  language: Language,
  gameType: GameType,
  err: unknown,
): Promise<void> {
  const messages = getBotMessages(language);
  if (err instanceof AppError) {
    const errorCode =
      typeof err.details === 'object' &&
      err.details !== null &&
      'code' in err.details
        ? String((err.details as { code?: unknown }).code ?? '')
        : '';

    if (
      errorCode === 'SOLO_NO_QUESTIONS_IN_LANGUAGE' ||
      errorCode === 'SOLO_TRANSLATION_UNAVAILABLE'
    ) {
      await ctx.reply(
        messages.soloNoQuestionsInLanguage(
          getGameLabel(messages, gameType),
          messages.languageName,
        ),
        buildBackToSoloMenuKeyboard(messages),
      );
      return;
    }

    if (errorCode === 'DAILY_QUESTION_MISMATCH') {
      clearSoloGameDraft(telegramId);
      await ctx.reply(messages.soloDailyAnswerMismatch);
      await handleOpenDailyQuestionAction(ctx, telegramId);
      return;
    }

    if (errorCode === 'DAILY_QUESTION_ALREADY_ANSWERED') {
      clearSoloGameDraft(telegramId);
      await handleOpenDailyQuestionAction(ctx, telegramId);
      return;
    }

    await ctx.reply(err.message, buildBackToSoloMenuKeyboard(messages));
    return;
  }

  throw err;
}

export async function handleSoloMenuCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  clearSoloGameDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);
  await ctx.reply(messages.soloMenuTitle, buildSoloMenuKeyboard(messages));
}

export async function handleStartQuickFireAction(
  ctx: Context,
  telegramId: bigint,
  startFresh = false,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  clearSoloGameDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);

  try {
    const result = await soloGameService.startOrResumeQuickFire({
      userId: user.id,
      language: user.preferredLanguage,
      startFresh,
    });

    if (result.kind === 'COMPLETED') {
      await sendQuickFireSummary(ctx, telegramId, user.preferredLanguage, result.summary);
      return;
    }

    const intro = result.resumed
      ? messages.soloQuickFireResumedNotice
      : messages.soloQuickFireStartedNotice(
          result.prompt.totalQuestions,
          result.prompt.timerSeconds ?? 15,
        );
    await ctx.reply(intro);
    await sendQuickFirePrompt(
      ctx,
      telegramId,
      user.id,
      user.preferredLanguage,
      result.prompt,
    );
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.QUICK_FIRE,
      err,
    );
  }
}

export async function handleSkipQuickFireAction(
  ctx: Context,
  telegramId: bigint,
  answerId: string,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const answerRow = await prisma.gameAnswer.findUnique({
      where: { id: answerId },
      select: { sessionId: true },
    });
    if (!answerRow) {
      await ctx.reply(
        messages.soloQuickFireAlreadyProcessedNotice,
        buildBackToSoloMenuKeyboard(messages),
      );
      return;
    }

    const result = await soloGameService.skipQuickFireQuestion({
      userId: user.id,
      sessionId: answerRow.sessionId,
      answerId,
    });

    if ('nextPrompt' in result) {
      await sendQuickFirePrompt(
        ctx,
        telegramId,
        user.id,
        user.preferredLanguage,
        result.nextPrompt,
      );
      return;
    }

    await sendQuickFireSummary(
      ctx,
      telegramId,
      user.preferredLanguage,
      result.summary,
    );
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.QUICK_FIRE,
      err,
    );
  }
}

export async function handleStartWouldYouRatherAction(
  ctx: Context,
  telegramId: bigint,
  options: { sessionId?: string; startFresh?: boolean } = {},
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  clearSoloGameDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);

  try {
    const result = await soloGameService.startOrNextWouldYouRather({
      userId: user.id,
      language: user.preferredLanguage,
      sessionId: options.sessionId,
      startFresh: options.startFresh,
    });

    if (result.kind === 'EXHAUSTED') {
      await ctx.reply(
        messages.soloWouldYouRatherExhausted(result.answeredCount),
        Markup.inlineKeyboard([
          [Markup.button.callback(messages.btnSoloPlayAgain, 'solo:wyr_new')],
          [
            Markup.button.callback(
              messages.btnSoloViewAnswers,
              `solo:hv:${result.sessionId}`,
            ),
          ],
          [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
        ]),
      );
      return;
    }

    await sendWouldYouRatherPrompt(ctx, user.preferredLanguage, result.prompt);
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.WOULD_YOU_RATHER,
      err,
    );
  }
}

export async function handlePickWouldYouRatherAction(
  ctx: Context,
  telegramId: bigint,
  answerId: string,
  choiceKey: 'CHOICE_A' | 'CHOICE_B',
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const answerRow = await prisma.gameAnswer.findUnique({
      where: { id: answerId },
      select: { sessionId: true },
    });
    if (!answerRow) {
      await ctx.reply(
        messages.soloQuickFireAlreadyProcessedNotice,
        buildBackToSoloMenuKeyboard(messages),
      );
      return;
    }

    const picked = await soloGameService.submitWouldYouRatherChoice({
      userId: user.id,
      sessionId: answerRow.sessionId,
      answerId,
      choiceKey,
    });

    const reaction = pickPlayfulLine(
      messages.soloWouldYouRatherReactions,
      `${answerId}:${choiceKey}`,
    );

    await ctx.reply(
      messages.soloWouldYouRatherChosen(picked.selectedChoiceLabel, reaction),
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            messages.btnSoloNextQuestion,
            `solo:wyr_n:${picked.sessionId}`,
          ),
        ],
        [
          Markup.button.callback(
            messages.btnSoloViewAnswers,
            `solo:hv:${picked.sessionId}`,
          ),
        ],
        [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
      ]),
    );
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.WOULD_YOU_RATHER,
      err,
    );
  }
}

export async function handleSkipWouldYouRatherAction(
  ctx: Context,
  telegramId: bigint,
  answerId: string,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const answerRow = await prisma.gameAnswer.findUnique({
      where: { id: answerId },
      select: { sessionId: true },
    });
    if (!answerRow) {
      await ctx.reply(
        messages.soloQuickFireAlreadyProcessedNotice,
        buildBackToSoloMenuKeyboard(messages),
      );
      return;
    }

    const result = await soloGameService.skipWouldYouRatherQuestion({
      userId: user.id,
      sessionId: answerRow.sessionId,
      answerId,
    });

    if (result.kind === 'EXHAUSTED') {
      await ctx.reply(
        messages.soloWouldYouRatherExhausted(result.answeredCount),
        Markup.inlineKeyboard([
          [Markup.button.callback(messages.btnSoloPlayAgain, 'solo:wyr_new')],
          [
            Markup.button.callback(
              messages.btnSoloViewAnswers,
              `solo:hv:${result.sessionId}`,
            ),
          ],
          [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
        ]),
      );
      return;
    }

    await sendWouldYouRatherPrompt(ctx, user.preferredLanguage, result.prompt);
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.WOULD_YOU_RATHER,
      err,
    );
  }
}

export async function handleOpenDailyQuestionAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  clearSoloGameDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);

  try {
    const { daily, existingAnswer } = await soloGameService.openDailyQuestionSolo({
      userId: user.id,
      language: user.preferredLanguage,
    });

    const questionText = daily.question?.text ?? '';

    if (existingAnswer) {
      const savedText =
        existingAnswer.textAnswer ?? existingAnswer.selectedChoiceKey ?? '-';
      await ctx.reply(
        messages.soloDailyQuestionAlreadyAnswered(
          daily.dateKey,
          questionText,
          savedText,
        ),
        Markup.inlineKeyboard([
          [
            Markup.button.callback(
              messages.btnSoloViewDailyHistory,
              'solo:hist_d',
            ),
          ],
          [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
        ]),
      );
      return;
    }

    await ctx.reply(
      messages.soloDailyQuestionPrompt(daily.dateKey, questionText),
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            messages.btnSoloAnswerDailyQuestion,
            'solo:daily_ans',
          ),
        ],
        [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
      ]),
    );
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.DAILY_QUESTION,
      err,
    );
  }
}

export async function handleStartDailyAnswerAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const { daily, existingAnswer } = await soloGameService.openDailyQuestionSolo({
      userId: user.id,
      language: user.preferredLanguage,
    });

    if (existingAnswer || !daily.question) {
      await handleOpenDailyQuestionAction(ctx, telegramId);
      return;
    }

    await setSoloGameDraft(telegramId, {
      kind: 'DAILY_QUESTION',
      userId: user.id,
      language: user.preferredLanguage,
      gameQuestionId: daily.question.id,
      dateKey: daily.dateKey,
    });

    await ctx.reply(messages.soloDailyAnswerAskText(daily.question.text));
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.DAILY_QUESTION,
      err,
    );
  }
}

export async function handleSoloHistoryAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  clearSoloGameDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);
  const sessions = await soloGameService.listUserGameHistory(user.id);

  if (sessions.length === 0) {
    await ctx.reply(
      messages.soloHistoryEmpty,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            messages.btnSoloViewDailyHistory,
            'solo:hist_d',
          ),
        ],
        [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
      ]),
    );
    return;
  }

  const rows = sessions.slice(0, 10).map((item) => {
    const dateStr = item.startedAt.toISOString().slice(0, 10);
    const label = `${getGameLabel(messages, item.gameType)} • ${dateStr} (${item.answeredCount}/${item.targetCount})`;
    return [Markup.button.callback(label, `solo:hv:${item.sessionId}`)];
  });
  rows.push([
    Markup.button.callback(messages.btnSoloViewDailyHistory, 'solo:hist_d'),
  ]);
  rows.push([Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')]);

  await ctx.reply(messages.soloHistoryHeader, Markup.inlineKeyboard(rows));
}

export async function handleSoloDailyHistoryAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const entries = await soloGameService.listUserDailyQuestionHistory(user.id);

  if (entries.length === 0) {
    await ctx.reply(
      messages.soloDailyHistoryEmpty,
      Markup.inlineKeyboard([
        [Markup.button.callback(messages.btnSoloDailyQuestion, 'solo:daily')],
        [Markup.button.callback(messages.btnSoloHistory, 'solo:hist')],
        [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
      ]),
    );
    return;
  }

  const lines = entries.slice(0, 10).map((entry, idx) =>
    `${idx + 1}. [${entry.dateKey}] ${entry.questionText}\n   → ${entry.textAnswer ?? '-'}`,
  );

  await ctx.reply(
    [messages.soloDailyHistoryHeader, '', ...lines].join('\n'),
    Markup.inlineKeyboard([
      [Markup.button.callback(messages.btnSoloHistory, 'solo:hist')],
      [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
    ]),
  );
}

export async function handleSoloSessionDetailAction(
  ctx: Context,
  telegramId: bigint,
  sessionId: string,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const detail = await soloGameService.getUserSessionDetail(user.id, sessionId);
    const dateStr = detail.startedAt.toISOString().slice(0, 10);
    const header = messages.soloSessionDetailHeader(
      getGameLabel(messages, detail.gameType),
      getSessionStatusLabel(messages, detail.status),
      dateStr,
    );

    const lines = detail.items.map((ans) => {
      const answerValue =
        ans.selectedChoiceLabel ?? ans.textAnswer ?? getAnswerStatusLabel(messages, ans.answerStatus);
      return `${ans.questionOrder}. ${ans.questionText}\n   → ${answerValue}`;
    });

    await ctx.reply(
      [header, '', ...lines].join('\n'),
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            messages.btnSoloDeleteSession,
            `solo:hd:${detail.sessionId}`,
          ),
        ],
        [Markup.button.callback(messages.btnSoloHistory, 'solo:hist')],
        [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
      ]),
    );
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.QUICK_FIRE,
      err,
    );
  }
}

export async function handleDeleteSoloSessionAction(
  ctx: Context,
  telegramId: bigint,
  sessionId: string,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const draft = await getSoloGameDraft(telegramId);
    if (draft?.kind === 'QUICK_FIRE' && draft.sessionId === sessionId) {
      clearSoloGameDraft(telegramId);
    }

    await soloGameService.deleteUserGameSession(user.id, sessionId);
    await ctx.reply(messages.soloSessionDeletedNotice);
    await handleSoloHistoryAction(ctx, telegramId);
  } catch (err) {
    await handleSoloError(
      ctx,
      telegramId,
      user.preferredLanguage,
      GameType.QUICK_FIRE,
      err,
    );
  }
}

export async function handlePlayTogetherComingSoonAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  await ctx.reply(
    messages.soloPlayTogetherComingSoon,
    buildBackToSoloMenuKeyboard(messages),
  );
}

export async function handleSoloGameTextInput(
  ctx: Context,
  telegramId: bigint,
  text: string,
): Promise<boolean> {
  const draft = await getSoloGameDraft(telegramId);
  if (!draft) {
    return false;
  }

  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) {
    return true;
  }

  const messages = getBotMessages(user.preferredLanguage);
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 500 || trimmed.startsWith('/')) {
    await ctx.reply(messages.soloTextAnswerRequired);
    return true;
  }

  if (draft.kind === 'QUICK_FIRE') {
    try {
      const result = await soloGameService.submitQuickFireAnswer({
        userId: user.id,
        sessionId: draft.sessionId,
        answerId: draft.answerId,
        textAnswer: trimmed,
      });

      if (result.outcome === 'TIMED_OUT') {
        await ctx.reply(messages.soloQuickFireTimedOutNotice);
      } else if (result.outcome === 'ALREADY_PROCESSED') {
        await ctx.reply(messages.soloQuickFireAlreadyProcessedNotice);
      } else {
        await ctx.reply(messages.soloQuickFireSavedNotice);
      }

      if ('nextPrompt' in result) {
        await sendQuickFirePrompt(
          ctx,
          telegramId,
          user.id,
          user.preferredLanguage,
          result.nextPrompt,
        );
        return true;
      }

      await sendQuickFireSummary(
        ctx,
        telegramId,
        user.preferredLanguage,
        result.summary,
      );
      return true;
    } catch (err) {
      await handleSoloError(
        ctx,
        telegramId,
        user.preferredLanguage,
        GameType.QUICK_FIRE,
        err,
      );
      return true;
    }
  }

  if (draft.kind === 'DAILY_QUESTION') {
    try {
      const saved = await soloGameService.submitDailyQuestionAnswer({
        userId: user.id,
        language: draft.language,
        gameQuestionId: draft.gameQuestionId,
        dateKey: draft.dateKey,
        textAnswer: trimmed,
      });

      clearSoloGameDraft(telegramId);
      await ctx.reply(
        messages.soloDailyAnswerSaved(saved.dateKey, saved.textAnswer),
        Markup.inlineKeyboard([
          [
            Markup.button.callback(
              messages.btnSoloViewDailyHistory,
              'solo:hist_d',
            ),
          ],
          [Markup.button.callback(messages.btnSoloBackToMenu, 'solo:menu')],
        ]),
      );
      return true;
    } catch (err) {
      await handleSoloError(
        ctx,
        telegramId,
        user.preferredLanguage,
        GameType.DAILY_QUESTION,
        err,
      );
      return true;
    }
  }

  return false;
}
