import {
  AccountStatus,
  AssessmentGenerationMode,
  AssessmentType,
  Gender,
  InvitationType,
  Language,
  RegistrationStep,
  Religion,
  type RegistrationProgress,
} from '@prisma/client';
import { Markup, type Context, type Telegraf } from 'telegraf';
import { logger } from '../config/logger';
import { telegramAuthService } from '../modules/auth/telegramAuth.service';
import {
  formatLanguageDisplayName,
  languageSettingsService,
} from '../modules/questions/languageSettings.service';
import { AppError } from '../utils/AppError';
import {
  clearAnsweringSession,
  handleAssessmentsCommand,
  handleCancelActiveAssessmentAction,
  handleConfirmAnswerSubmissionAction,
  handleDeleteAssessmentCopyAction,
  handleFinishMultiSelectQuestionAction,
  handleRequestAnonymousReportAction,
  handleRequestAnonymousReportWithChannelAction,
  handleSelectAnswerOptionAction,
  handleSetVisibilityAction,
  handleStartAnsweringAction,
  handleSubmissionStatusAction,
  handleViewPartnerAnswersAction,
  handleViewResultsAction,
} from './assessmentParticipationHandlers';
import {
  clearProfileDraft,
  handleLanguageCommand,
  handleProfileAction,
  handleProfileCommand,
  handleProfileWizardTextInput,
  handleRequestGenderChangeAction,
  handleRequestReligionChangeAction,
  handleSetLanguagePreferenceAction,
} from './profileHandlers';
import {
  handleCancelWizardCommand,
  handleDeleteTemplateAction,
  handleNewAssessmentCommand,
  handleOpenShareableLinkAction,
  handleQuantitySelection,
  handleRegenerateAssessmentAction,
  handleSetAssessmentTypeAction,
  handleSetGenerationModeAction,
  handleTemplatesCommand,
  handleToggleCategoryAction,
  handleUseTemplateAction,
  handleWizardAction,
  handleWizardTextInput,
} from './assessmentWizard';
import {
  clearModerationDraft,
  handleBlockCommand,
  handleBlockedCommand,
  handleContactAdminCommand,
  handleModerationWizardTextInput,
  handleReportCommand,
  handleReportSkipAction,
  handleSelectReportCategoryAction,
  handleUnblockCommand,
  handleUnblockUserAction,
} from './moderationHandlers';
import {
  clearBillingDraft,
  handleBillingMediaInput,
  handleBillingWizardTextInput,
  handleBuyCommand,
  handleBuyPackageAction,
  handleHistoryCommand,
  handleMyPlanCommand,
  handlePaymentCommand,
  handlePlansCommand,
  handleSelectPaymentMethodAction,
  handleStartPaymentAction,
} from './billingHandlers';
import {
  getBotMessages,
  LANGUAGE_BUTTON_LABELS,
  LANGUAGE_SELECTION_PROMPT,
} from './i18n';
import {
  clearInvitationDraft,
  handleAcceptInvitationAction,
  handleDeclineInvitationAction,
  handleInvitationDeepLink,
  handleInvitationsCommand,
  handleInvitationWizardTextInput,
  handleRevokeInvitationAction,
  handleSkipPersonalMessageAction,
  handleStartSendInvitationAction,
} from './invitationHandlers';
import {
  clearSoloGameDraft,
  handleDeleteSoloSessionAction,
  handleOpenDailyQuestionAction,
  handlePickWouldYouRatherAction,
  handlePlayTogetherComingSoonAction,
  handleSkipQuickFireAction,
  handleSkipWouldYouRatherAction,
  handleSoloDailyHistoryAction,
  handleSoloGameTextInput,
  handleSoloHistoryAction,
  handleSoloMenuCommand,
  handleSoloSessionDetailAction,
  handleStartDailyAnswerAction,
  handleStartQuickFireAction,
  handleStartWouldYouRatherAction,
} from './soloGameHandlers';
import { buildMainMenuKeyboard, resolveMainMenuAction } from './mainMenu';
import { registrationService } from './registration.service';

interface TelegramIdentity {
  telegramId: bigint;
  telegramUsername: string | null;
}

function extractTelegramIdentity(ctx: Context): TelegramIdentity | null {
  if (!ctx.from || ctx.from.is_bot) {
    return null;
  }

  return {
    telegramId: BigInt(ctx.from.id),
    telegramUsername: ctx.from.username ?? null,
  };
}

async function buildLanguageKeyboard() {
  const activeLanguages = await languageSettingsService.getActiveLanguages();
  return Markup.inlineKeyboard(
    activeLanguages.map((lang) => [
      Markup.button.callback(LANGUAGE_BUTTON_LABELS[lang], `lang:${lang}`),
    ]),
  );
}

function buildReligionKeyboard(language: Language) {
  const messages = getBotMessages(language);
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(messages.religionMuslim, `religion:${Religion.MUSLIM}`),
      Markup.button.callback(
        messages.religionChristian,
        `religion:${Religion.CHRISTIAN}`,
      ),
    ],
  ]);
}

function buildGenderKeyboard(language: Language) {
  const messages = getBotMessages(language);
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(messages.genderMale, `gender:${Gender.MALE}`),
      Markup.button.callback(messages.genderFemale, `gender:${Gender.FEMALE}`),
    ],
  ]);
}

async function promptForStep(ctx: Context, progress: RegistrationProgress): Promise<void> {
  const language = progress.preferredLanguage ?? Language.ENGLISH;
  const messages = getBotMessages(language);

  switch (progress.currentStep) {
    case RegistrationStep.LANGUAGE:
      await ctx.reply(LANGUAGE_SELECTION_PROMPT, await buildLanguageKeyboard());
      return;
    case RegistrationStep.DISPLAY_NAME:
      await ctx.reply(messages.askDisplayName);
      return;
    case RegistrationStep.RELIGION:
      await ctx.reply(messages.askReligion, buildReligionKeyboard(language));
      return;
    case RegistrationStep.GENDER:
      await ctx.reply(messages.askGender, buildGenderKeyboard(language));
      return;
    case RegistrationStep.DATE_OF_BIRTH:
      await ctx.reply(messages.askDateOfBirth);
      return;
  }
}

async function safeAnswerCallbackQuery(ctx: Context): Promise<void> {
  if ('answerCbQuery' in ctx && typeof ctx.answerCbQuery === 'function') {
    await ctx.answerCbQuery().catch(() => undefined);
  }
}

async function safeReplyError(ctx: Context, err: unknown): Promise<void> {
  logger.error(
    {
      updateType: ctx.updateType,
      errorMessage: err instanceof Error ? err.message : 'Unknown bot error',
    },
    'Error processing Telegram bot update',
  );

  try {
    const identity = extractTelegramIdentity(ctx);
    let language: Language = Language.ENGLISH;
    if (identity) {
      const state = await registrationService.getState(identity.telegramId);
      if (state.kind === 'REGISTERED') {
        language = state.user.preferredLanguage;
      } else if (state.kind === 'IN_PROGRESS' && state.progress.preferredLanguage) {
        language = state.progress.preferredLanguage;
      }
    }
    await ctx.reply(getBotMessages(language).genericError);
  } catch {
    // Swallow secondary Telegram API errors so backend process stays healthy
  }
}

export async function handleStartCommand(ctx: Context): Promise<void> {
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  // Check if `/start` was invoked with an invitation deep-link payload (`inv_...`)
  const startPayload =
    'startPayload' in ctx && typeof ctx.startPayload === 'string'
      ? ctx.startPayload.trim()
      : '';
  if (startPayload.startsWith('inv_')) {
    await handleInvitationDeepLink(ctx, identity.telegramId, startPayload);
    return;
  }

  const result = await registrationService.handleStart(
    identity.telegramId,
    identity.telegramUsername,
  );

  if (result.kind === 'REGISTERED') {
    const messages = getBotMessages(result.user.preferredLanguage);
    if (result.user.accountStatus !== AccountStatus.ACTIVE) {
      await ctx.reply(messages.accountInactiveNotice);
      return;
    }
    await ctx.reply(
      messages.welcomeBack(result.user.displayName),
      buildMainMenuKeyboard(result.user.preferredLanguage),
    );
    return;
  }

  const { progress, isResumed } = result;
  if (
    isResumed &&
    progress.preferredLanguage &&
    progress.currentStep !== RegistrationStep.LANGUAGE
  ) {
    const messages = getBotMessages(progress.preferredLanguage);
    const stepLabel = messages.stepLabels[progress.currentStep];
    await ctx.reply(messages.resumingRegistration(stepLabel));
  }

  await promptForStep(ctx, progress);
}

export async function handleHelpCommand(ctx: Context): Promise<void> {
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  const state = await registrationService.getState(identity.telegramId);
  let language: Language = Language.ENGLISH;

  if (state.kind === 'REGISTERED') {
    language = state.user.preferredLanguage;
  } else if (state.kind === 'IN_PROGRESS' && state.progress.preferredLanguage) {
    language = state.progress.preferredLanguage;
  }

  await ctx.reply(getBotMessages(language).helpText);
}

export async function handleAuthCommand(ctx: Context): Promise<void> {
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  try {
    const issued = await telegramAuthService.issueAuthCodeForTelegramUser(
      identity.telegramId,
    );
    const messages = getBotMessages(issued.preferredLanguage);
    await ctx.reply(
      messages.telegramAuthCodeIssued(issued.rawCode, issued.expiresInSeconds),
    );
  } catch (err) {
    if (err instanceof AppError) {
      const code = (err.details as { code?: string } | undefined)?.code;
      if (code === 'UNREGISTERED') {
        const state = await registrationService.getState(identity.telegramId);
        const lang =
          state.kind === 'IN_PROGRESS' && state.progress.preferredLanguage
            ? state.progress.preferredLanguage
            : Language.ENGLISH;
        await ctx.reply(getBotMessages(lang).useStartFirst);
        return;
      }
      await ctx.reply(err.message);
      return;
    }
    throw err;
  }
}

export async function handleLanguageSelection(
  ctx: Context,
  language: Language,
): Promise<void> {
  await safeAnswerCallbackQuery(ctx);
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  const state = await registrationService.getState(identity.telegramId);
  if (state.kind === 'REGISTERED') {
    const messages = getBotMessages(state.user.preferredLanguage);
    if (state.user.accountStatus !== AccountStatus.ACTIVE) {
      await ctx.reply(messages.accountInactiveNotice);
      return;
    }
    await ctx.reply(
      messages.welcomeBack(state.user.displayName),
      buildMainMenuKeyboard(state.user.preferredLanguage),
    );
    return;
  }

  const available = await languageSettingsService.isLanguageAvailable(language);
  if (!available) {
    const fallbackLang =
      state.kind === 'IN_PROGRESS' && state.progress.preferredLanguage
        ? state.progress.preferredLanguage
        : Language.ENGLISH;
    await ctx.reply(
      getBotMessages(fallbackLang).languageTemporarilyUnavailable(
        formatLanguageDisplayName(language),
      ),
    );
    return;
  }

  const progress = await registrationService.setLanguage(
    identity.telegramId,
    language,
    identity.telegramUsername,
  );

  await promptForStep(ctx, progress);
}

export async function handleReligionSelection(
  ctx: Context,
  religion: Religion,
): Promise<void> {
  await safeAnswerCallbackQuery(ctx);
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  const state = await registrationService.getState(identity.telegramId);
  if (state.kind === 'REGISTERED') {
    const messages = getBotMessages(state.user.preferredLanguage);
    if (state.user.accountStatus !== AccountStatus.ACTIVE) {
      await ctx.reply(messages.accountInactiveNotice);
      return;
    }
    await ctx.reply(
      messages.welcomeBack(state.user.displayName),
      buildMainMenuKeyboard(state.user.preferredLanguage),
    );
    return;
  }

  if (state.kind === 'UNREGISTERED') {
    await ctx.reply(getBotMessages(Language.ENGLISH).useStartFirst);
    return;
  }

  if (state.progress.currentStep !== RegistrationStep.RELIGION) {
    await promptForStep(ctx, state.progress);
    return;
  }

  const updated = await registrationService.setReligion(identity.telegramId, religion);
  await promptForStep(ctx, updated);
}

export async function handleGenderSelection(
  ctx: Context,
  gender: Gender,
): Promise<void> {
  await safeAnswerCallbackQuery(ctx);
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  const state = await registrationService.getState(identity.telegramId);
  if (state.kind === 'REGISTERED') {
    const messages = getBotMessages(state.user.preferredLanguage);
    if (state.user.accountStatus !== AccountStatus.ACTIVE) {
      await ctx.reply(messages.accountInactiveNotice);
      return;
    }
    await ctx.reply(
      messages.welcomeBack(state.user.displayName),
      buildMainMenuKeyboard(state.user.preferredLanguage),
    );
    return;
  }

  if (state.kind === 'UNREGISTERED') {
    await ctx.reply(getBotMessages(Language.ENGLISH).useStartFirst);
    return;
  }

  if (state.progress.currentStep !== RegistrationStep.GENDER) {
    await promptForStep(ctx, state.progress);
    return;
  }

  const updated = await registrationService.setGender(identity.telegramId, gender);
  await promptForStep(ctx, updated);
}

async function dispatchMainMenuButton(
  ctx: Context,
  telegramId: bigint,
  text: string,
): Promise<boolean> {
  const action = resolveMainMenuAction(text);
  if (!action) {
    return false;
  }

  clearBillingDraft(telegramId);
  clearModerationDraft(telegramId);
  clearInvitationDraft(telegramId);
  clearProfileDraft(telegramId);
  clearSoloGameDraft(telegramId);

  switch (action) {
    case 'NEW_ASSESSMENT':
      await handleNewAssessmentCommand(ctx, telegramId);
      return true;
    case 'MY_INVITATIONS':
      await handleInvitationsCommand(ctx, telegramId);
      return true;
    case 'MY_ASSESSMENTS':
      await handleAssessmentsCommand(ctx, telegramId);
      return true;
    case 'MY_PROFILE':
      await handleProfileCommand(ctx, telegramId);
      return true;
    case 'CHANGE_LANGUAGE':
      await handleLanguageCommand(ctx, telegramId);
      return true;
    case 'PLANS_AND_PACKAGES':
      await handlePlansCommand(ctx, telegramId);
      return true;
    case 'HELP':
      await handleHelpCommand(ctx);
      return true;
    case 'SOLO_GAMES':
      await handleSoloMenuCommand(ctx, telegramId);
      return true;
    case 'PLAY_TOGETHER_SOON':
      await handlePlayTogetherComingSoonAction(ctx, telegramId);
      return true;
  }
}

export async function handleTextMessage(ctx: Context, text: string): Promise<void> {
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  const trimmed = text.trim();
  const state = await registrationService.getState(identity.telegramId);

  if (state.kind === 'UNREGISTERED') {
    await ctx.reply(getBotMessages(Language.ENGLISH).useStartFirst);
    return;
  }

  if (state.kind === 'REGISTERED') {
    if (state.user.accountStatus !== AccountStatus.ACTIVE) {
      clearBillingDraft(identity.telegramId);
      clearModerationDraft(identity.telegramId);
      clearInvitationDraft(identity.telegramId);
      clearAnsweringSession(identity.telegramId);
      clearProfileDraft(identity.telegramId);
      clearSoloGameDraft(identity.telegramId);
      await ctx.reply(
        getBotMessages(state.user.preferredLanguage).accountInactiveNotice,
      );
      return;
    }

    if (!trimmed.startsWith('/')) {
      const handledByMainMenu = await dispatchMainMenuButton(
        ctx,
        identity.telegramId,
        trimmed,
      );
      if (handledByMainMenu) {
        return;
      }

      const handledBySoloGame = await handleSoloGameTextInput(
        ctx,
        identity.telegramId,
        trimmed,
      );
      if (handledBySoloGame) {
        return;
      }

      const handledByProfileWizard = await handleProfileWizardTextInput(
        ctx,
        identity.telegramId,
        trimmed,
      );
      if (handledByProfileWizard) {
        return;
      }

      const handledByBillingWizard = await handleBillingWizardTextInput(
        ctx,
        identity.telegramId,
        trimmed,
      );
      if (handledByBillingWizard) {
        return;
      }

      const handledByModerationWizard = await handleModerationWizardTextInput(
        ctx,
        identity.telegramId,
        trimmed,
      );
      if (handledByModerationWizard) {
        return;
      }

      const handledByInvitationWizard = await handleInvitationWizardTextInput(
        ctx,
        identity.telegramId,
        trimmed,
      );
      if (handledByInvitationWizard) {
        return;
      }

      const handledByWizard = await handleWizardTextInput(
        ctx,
        identity.telegramId,
        trimmed,
      );
      if (handledByWizard) {
        return;
      }
    }

    const messages = getBotMessages(state.user.preferredLanguage);
    await ctx.reply(messages.unexpectedMessageWhenRegistered);
    return;
  }

  const { progress } = state;
  const language = progress.preferredLanguage ?? Language.ENGLISH;
  const messages = getBotMessages(language);

  if (trimmed.startsWith('/')) {
    await ctx.reply(messages.unexpectedMessageWhileRegistering(progress.currentStep));
    return;
  }

  if (progress.currentStep === RegistrationStep.DISPLAY_NAME) {
    const result = await registrationService.setDisplayName(
      identity.telegramId,
      trimmed,
    );
    if (!result.ok) {
      await ctx.reply(messages.invalidDisplayName);
      return;
    }
    await promptForStep(ctx, result.progress);
    return;
  }

  if (progress.currentStep === RegistrationStep.DATE_OF_BIRTH) {
    const result = await registrationService.completeRegistrationWithDob(
      identity.telegramId,
      trimmed,
      identity.telegramUsername,
    );

    if (!result.ok) {
      if (result.progress.currentStep !== RegistrationStep.DATE_OF_BIRTH) {
        await promptForStep(ctx, result.progress);
        return;
      }

      if (result.reason === 'FUTURE_DATE') {
        await ctx.reply(messages.futureDateError);
      } else if (result.reason === 'UNDER_AGE') {
        await ctx.reply(messages.underAgeError);
      } else {
        await ctx.reply(messages.invalidDateFormat);
      }
      return;
    }

    const userMessages = getBotMessages(result.user.preferredLanguage);
    await ctx.reply(
      userMessages.registrationComplete(result.user.displayName),
      buildMainMenuKeyboard(result.user.preferredLanguage),
    );
    return;
  }

  await ctx.reply(messages.unexpectedMessageWhileRegistering(progress.currentStep));
  await promptForStep(ctx, progress);
}

export async function handleUnexpectedNonTextMessage(ctx: Context): Promise<void> {
  const identity = extractTelegramIdentity(ctx);
  if (!identity) {
    return;
  }

  const state = await registrationService.getState(identity.telegramId);

  if (state.kind === 'UNREGISTERED') {
    await ctx.reply(getBotMessages(Language.ENGLISH).useStartFirst);
    return;
  }

  if (state.kind === 'REGISTERED') {
    if (state.user.accountStatus !== AccountStatus.ACTIVE) {
      clearBillingDraft(identity.telegramId);
      clearSoloGameDraft(identity.telegramId);
      await ctx.reply(
        getBotMessages(state.user.preferredLanguage).accountInactiveNotice,
      );
      return;
    }

    const handledBillingMedia = await handleBillingMediaInput(
      ctx,
      identity.telegramId,
    );
    if (handledBillingMedia) {
      return;
    }

    await ctx.reply(
      getBotMessages(state.user.preferredLanguage).unexpectedMessageWhenRegistered,
    );
    return;
  }

  const language = state.progress.preferredLanguage ?? Language.ENGLISH;
  await ctx.reply(
    getBotMessages(language).unexpectedMessageWhileRegistering(
      state.progress.currentStep,
    ),
  );
}

/**
 * Registers all Telegram bot commands, inline keyboard actions, and fallback message handlers.
 */
export function registerBotHandlers(bot: Telegraf): void {
  bot.start(async (ctx) => {
    try {
      await handleStartCommand(ctx);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.help(async (ctx) => {
    try {
      await handleHelpCommand(ctx);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('new_assessment', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleNewAssessmentCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('templates', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleTemplatesCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('cancel', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      clearBillingDraft(identity.telegramId);
      clearModerationDraft(identity.telegramId);
      clearInvitationDraft(identity.telegramId);
      clearAnsweringSession(identity.telegramId);
      clearProfileDraft(identity.telegramId);
      clearSoloGameDraft(identity.telegramId);
      await handleCancelWizardCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('profile', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleProfileCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('language', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleLanguageCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^lang_set:(ENGLISH|AFAN_OROMO|AMHARIC)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSetLanguagePreferenceAction(
        ctx,
        identity.telegramId,
        ctx.match[1] as Language,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(
    /^prof:(edit_name|edit_ai_profile|lang|req_religion|req_gender|req_dob)$/,
    async (ctx) => {
      try {
        await safeAnswerCallbackQuery(ctx);
        const identity = extractTelegramIdentity(ctx);
        if (!identity) return;
        await handleProfileAction(
          ctx,
          identity.telegramId,
          ctx.match[1] as
            | 'edit_name'
            | 'edit_ai_profile'
            | 'lang'
            | 'req_religion'
            | 'req_gender'
            | 'req_dob',
        );
      } catch (err) {
        await safeReplyError(ctx, err);
      }
    },
  );

  bot.action(/^prof_rel:(MUSLIM|CHRISTIAN)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleRequestReligionChangeAction(
        ctx,
        identity.telegramId,
        ctx.match[1] as Religion,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^prof_gen:(MALE|FEMALE)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleRequestGenderChangeAction(
        ctx,
        identity.telegramId,
        ctx.match[1] as Gender,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('myplan', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleMyPlanCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('plans', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handlePlansCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('buy', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleBuyCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('payment', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handlePaymentCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('history', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleHistoryCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('report', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleReportCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('contactadmin', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleContactAdminCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('block', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      const arg = ctx.message.text.replace(/^\/block(?:@\S+)?\s*/i, '').trim();
      await handleBlockCommand(ctx, identity.telegramId, arg || undefined);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('unblock', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      const arg = ctx.message.text.replace(/^\/unblock(?:@\S+)?\s*/i, '').trim();
      await handleUnblockCommand(ctx, identity.telegramId, arg || undefined);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('blocked', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleBlockedCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(
    /^rpt_cat:(INAPPROPRIATE_BEHAVIOR|SUSPICIOUS_ACCOUNT|MISUSE|INAPPROPRIATE_CUSTOM_QUESTION|PRIVACY_VIOLATION|OTHER)$/,
    async (ctx) => {
      try {
        await safeAnswerCallbackQuery(ctx);
        const identity = extractTelegramIdentity(ctx);
        if (!identity) return;
        await handleSelectReportCategoryAction(
          ctx,
          identity.telegramId,
          ctx.match[1] as Parameters<typeof handleSelectReportCategoryAction>[2],
        );
      } catch (err) {
        await safeReplyError(ctx, err);
      }
    },
  );

  bot.action('rpt_skip', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleReportSkipAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^unblk:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleUnblockUserAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^buy_pkg:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleBuyPackageAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^pay_start:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartPaymentAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^pay_method:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSelectPaymentMethodAction(
        ctx,
        identity.telegramId,
        ctx.match[1]!,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('assessments', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleAssessmentsCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('games', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSoloMenuCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:menu', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSoloMenuCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:qf', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartQuickFireAction(ctx, identity.telegramId, false);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:qf_new', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartQuickFireAction(ctx, identity.telegramId, true);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^solo:qf_s:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSkipQuickFireAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:wyr', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartWouldYouRatherAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:wyr_new', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartWouldYouRatherAction(ctx, identity.telegramId, {
        startFresh: true,
      });
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^solo:wyr_n:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartWouldYouRatherAction(ctx, identity.telegramId, {
        sessionId: ctx.match[1]!,
      });
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^solo:wyr_p:([0-9a-fA-F-]{36}):(A|B)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      const choiceKey = ctx.match[2] === 'A' ? 'CHOICE_A' : 'CHOICE_B';
      await handlePickWouldYouRatherAction(
        ctx,
        identity.telegramId,
        ctx.match[1]!,
        choiceKey,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^solo:wyr_s:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSkipWouldYouRatherAction(
        ctx,
        identity.telegramId,
        ctx.match[1]!,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:daily', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleOpenDailyQuestionAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:daily_ans', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartDailyAnswerAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:hist', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSoloHistoryAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:hist_d', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSoloDailyHistoryAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^solo:hv:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSoloSessionDetailAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^solo:hd:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleDeleteSoloSessionAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('solo:pt_soon', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handlePlayTogetherComingSoonAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('auth', async (ctx) => {
    try {
      await handleAuthCommand(ctx);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^ans_start:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartAnsweringAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^ans_opt:(\d+):(\d+)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSelectAnswerOptionAction(
        ctx,
        identity.telegramId,
        Number(ctx.match[1]),
        Number(ctx.match[2]),
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^ans_next:(\d+)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleFinishMultiSelectQuestionAction(
        ctx,
        identity.telegramId,
        Number(ctx.match[1]),
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^ans_confirm:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleConfirmAnswerSubmissionAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^ans_status:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSubmissionStatusAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^res_view:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleViewResultsAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^vis_yes:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSetVisibilityAction(ctx, identity.telegramId, ctx.match[1]!, true);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^vis_no:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSetVisibilityAction(ctx, identity.telegramId, ctx.match[1]!, false);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^ans_partner:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleViewPartnerAnswersAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^anon_req:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleRequestAnonymousReportAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^anon_req_ch:([0-9a-fA-F-]{36}):([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleRequestAnonymousReportWithChannelAction(
        ctx,
        identity.telegramId,
        ctx.match[1]!,
        ctx.match[2]!,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^asmt_cancel:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleCancelActiveAssessmentAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^asmt_del:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleDeleteAssessmentCopyAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^asmt_regen:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleRegenerateAssessmentAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.command('invitations', async (ctx) => {
    try {
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleInvitationsCommand(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^inv_send_user:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartSendInvitationAction(
        ctx,
        identity.telegramId,
        ctx.match[1]!,
        InvitationType.TELEGRAM_USERNAME,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^inv_send_link:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleStartSendInvitationAction(
        ctx,
        identity.telegramId,
        ctx.match[1]!,
        InvitationType.SHAREABLE_LINK,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('inv_skip_msg', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleSkipPersonalMessageAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^inv_prev:(inv_[A-Za-z0-9_-]+)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleInvitationDeepLink(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^inv_acc:(inv_[A-Za-z0-9_-]+)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleAcceptInvitationAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^inv_dec:(inv_[A-Za-z0-9_-]+)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleDeclineInvitationAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^inv_rev:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleRevokeInvitationAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^qty:(\d+)$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleQuantitySelection(
        ctx,
        identity.telegramId,
        Number(ctx.match[1]),
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action('asmt:open_link', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleOpenShareableLinkAction(ctx, identity.telegramId);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(
    /^asmt_mode:(PREGENERATED|PERSONALIZED_AI)$/,
    async (ctx) => {
      try {
        await safeAnswerCallbackQuery(ctx);
        const identity = extractTelegramIdentity(ctx);
        if (!identity) return;
        await handleSetGenerationModeAction(
          ctx,
          identity.telegramId,
          ctx.match[1] as AssessmentGenerationMode,
        );
      } catch (err) {
        await safeReplyError(ctx, err);
      }
    },
  );

  bot.action(/^asmt_cat:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleToggleCategoryAction(
        ctx,
        identity.telegramId,
        ctx.match[1]!,
      );
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(
    /^asmt_type:(PARTNERS|GIRLFRIEND_BOYFRIEND|GETTING_TO_KNOW_EACH_OTHER)$/,
    async (ctx) => {
      try {
        await safeAnswerCallbackQuery(ctx);
        const identity = extractTelegramIdentity(ctx);
        if (!identity) return;
        await handleSetAssessmentTypeAction(
          ctx,
          identity.telegramId,
          ctx.match[1] as AssessmentType,
        );
      } catch (err) {
        await safeReplyError(ctx, err);
      }
    },
  );

  bot.action(
    /^asmt:(add_custom|add_notes|select_categories|cat_done|save_tpl_create|confirm|cancel)$/,
    async (ctx) => {
      try {
        await safeAnswerCallbackQuery(ctx);
        const identity = extractTelegramIdentity(ctx);
        if (!identity) return;
        const action = ctx.match[1] as
          | 'add_custom'
          | 'add_notes'
          | 'select_categories'
          | 'cat_done'
          | 'save_tpl_create'
          | 'confirm'
          | 'cancel';
        if (action === 'cancel') {
          clearInvitationDraft(identity.telegramId);
          clearAnsweringSession(identity.telegramId);
        }
        await handleWizardAction(ctx, identity.telegramId, action);
      } catch (err) {
        await safeReplyError(ctx, err);
      }
    },
  );

  bot.action(/^tpl_use:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleUseTemplateAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^tpl_del:([0-9a-fA-F-]{36})$/, async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) return;
      await handleDeleteTemplateAction(ctx, identity.telegramId, ctx.match[1]!);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^lang:(ENGLISH|AFAN_OROMO|AMHARIC)$/, async (ctx) => {
    try {
      const selected = ctx.match[1] as Language;
      await handleLanguageSelection(ctx, selected);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^religion:(MUSLIM|CHRISTIAN)$/, async (ctx) => {
    try {
      const selected = ctx.match[1] as Religion;
      await handleReligionSelection(ctx, selected);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.action(/^gender:(MALE|FEMALE)$/, async (ctx) => {
    try {
      const selected = ctx.match[1] as Gender;
      await handleGenderSelection(ctx, selected);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.on('callback_query', async (ctx) => {
    try {
      await safeAnswerCallbackQuery(ctx);
      const identity = extractTelegramIdentity(ctx);
      if (!identity) {
        return;
      }
      const state = await registrationService.getState(identity.telegramId);
      if (state.kind === 'IN_PROGRESS') {
        await promptForStep(ctx, state.progress);
      } else if (state.kind === 'REGISTERED') {
        const messages = getBotMessages(state.user.preferredLanguage);
        await ctx.reply(
          state.user.accountStatus !== AccountStatus.ACTIVE
            ? messages.accountInactiveNotice
            : messages.unexpectedMessageWhenRegistered,
        );
      } else {
        await ctx.reply(getBotMessages(Language.ENGLISH).useStartFirst);
      }
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.on('text', async (ctx) => {
    try {
      await handleTextMessage(ctx, ctx.message.text);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });

  bot.on('message', async (ctx) => {
    try {
      await handleUnexpectedNonTextMessage(ctx);
    } catch (err) {
      await safeReplyError(ctx, err);
    }
  });
}
