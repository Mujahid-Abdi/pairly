import { InvitationType, Language } from '@prisma/client';
import { Markup, type Context } from 'telegraf';
import { invitationService } from '../modules/invitations/invitation.service';
import { invitationSettingsService } from '../modules/invitations/invitation.settings.service';
import { buildTelegramInvitationLink } from '../modules/invitations/invitation.token';
import { AppError } from '../utils/AppError';
import { getBotMessages } from './i18n';
import { getActiveBotUsername } from './notifications';
import { registrationService } from './registration.service';

export interface InvitationDraftState {
  creatorUserId: string;
  creatorLanguage: Language;
  assessmentId: string;
  invitationType: InvitationType;
  maxLength: number;
}

const invitationDraftsByTelegramId = new Map<bigint, InvitationDraftState>();

export function clearInvitationDraft(telegramId: bigint): void {
  invitationDraftsByTelegramId.delete(telegramId);
}

function mapInvitationError(err: unknown, language: Language): string {
  const messages = getBotMessages(language);
  if (!(err instanceof AppError)) {
    return messages.genericError;
  }

  const details = err.details as { code?: string; maxLength?: number } | undefined;
  switch (details?.code) {
    case 'UNREGISTERED':
      return messages.invitationRegisterFirst;
    case 'SELF_ACCEPT':
      return messages.invitationSelfAcceptError;
    case 'WRONG_RECIPIENT':
      return messages.invitationWrongRecipient;
    case 'ACCOUNT_CHANGED':
      return messages.invitationAccountChangedInvalid;
    case 'INVALID_TOKEN':
    case 'EXPIRED':
    case 'NOT_ACTIVE':
    case 'ALREADY_PROCESSED':
      return messages.invitationInvalidOrUsed;
    case 'BLOCKED':
      return messages.partnerBlocked;
    case 'ACCOUNT_INACTIVE':
      return messages.accountInactiveNotice;
    case 'MESSAGE_TOO_LONG':
      return messages.invitationMessageTooLong(details.maxLength ?? 500);
    default:
      if (err.statusCode === 503) {
        return messages.invitationSettingMissing;
      }
      return err.message;
  }
}

async function requireRegisteredUserForInvitation(
  ctx: Context,
  telegramId: bigint,
  isDeepLink = false,
) {
  const state = await registrationService.getState(telegramId);
  if (state.kind !== 'REGISTERED') {
    const lang =
      state.kind === 'IN_PROGRESS' && state.progress.preferredLanguage
        ? state.progress.preferredLanguage
        : Language.ENGLISH;
    const messages = getBotMessages(lang);
    await ctx.reply(
      isDeepLink ? messages.invitationRegisterFirst : messages.useStartFirst,
    );
    return null;
  }
  if (state.user.accountStatus !== 'ACTIVE') {
    const messages = getBotMessages(state.user.preferredLanguage);
    await ctx.reply(messages.accountInactiveNotice);
    return null;
  }
  return state.user;
}

async function createAndDeliverInvitation(
  ctx: Context,
  telegramId: bigint,
  draft: InvitationDraftState,
  personalMessage?: string,
): Promise<void> {
  const messages = getBotMessages(draft.creatorLanguage);
  try {
    const result = await invitationService.createInvitation({
      creatorUserId: draft.creatorUserId,
      assessmentId: draft.assessmentId,
      invitationType: draft.invitationType,
      ...(personalMessage !== undefined ? { personalMessage } : {}),
    });

    invitationDraftsByTelegramId.delete(telegramId);
    const expiresAtIso = result.invitation.expiresAt.toISOString();

    if (draft.invitationType === InvitationType.SHAREABLE_LINK) {
      const link = buildTelegramInvitationLink(
        getActiveBotUsername(),
        result.shareToken,
      );
      await ctx.reply(messages.invitationCreatedWithLink(link, expiresAtIso));
    } else {
      await ctx.reply(
        messages.invitationSentToUsername(
          result.invitation.targetTelegramUsername ?? 'partner',
          expiresAtIso,
        ),
      );
    }
  } catch (err) {
    if (err instanceof AppError) {
      const details = err.details as { code?: string } | undefined;
      if (details?.code === 'MESSAGE_TOO_LONG') {
        await ctx.reply(mapInvitationError(err, draft.creatorLanguage));
        return;
      }
      invitationDraftsByTelegramId.delete(telegramId);
      await ctx.reply(mapInvitationError(err, draft.creatorLanguage));
      return;
    }
    throw err;
  }
}

export async function handleInvitationDeepLink(
  ctx: Context,
  telegramId: bigint,
  rawToken: string,
): Promise<void> {
  const user = await requireRegisteredUserForInvitation(ctx, telegramId, true);
  if (!user) {
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const preview = await invitationService.previewInvitationByToken(
      telegramId,
      rawToken,
    );

    const card = messages.invitationPreviewCard({
      creatorDisplayName: preview.creatorDisplayName,
      creatorGender: preview.creatorGender,
      creatorReligion: preview.creatorReligion,
      totalQuestionCount: preview.totalQuestionCount,
      estimatedCompletionMinutes: preview.estimatedCompletionMinutes,
      personalMessage: preview.personalMessage,
      expiresAtIso: preview.expiresAt.toISOString(),
    });

    await ctx.reply(
      card,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            messages.btnAcceptInvitation,
            `inv_acc:${rawToken}`,
          ),
          Markup.button.callback(
            messages.btnDeclineInvitation,
            `inv_dec:${rawToken}`,
          ),
        ],
      ]),
    );
  } catch (err) {
    await ctx.reply(mapInvitationError(err, user.preferredLanguage));
  }
}

export async function handleInvitationsCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await requireRegisteredUserForInvitation(ctx, telegramId);
  if (!user) {
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  const [pendingInvitations, drafts] = await Promise.all([
    invitationService.listCreatorPendingInvitations(user.id),
    invitationService.listDraftAssessmentsWithoutPendingInvitation(user.id),
  ]);

  if (pendingInvitations.length === 0 && drafts.length === 0) {
    await ctx.reply(messages.noPendingInvitationsOrDrafts);
    return;
  }

  if (pendingInvitations.length > 0) {
    await ctx.reply(messages.pendingInvitationsHeader);
    for (const inv of pendingInvitations) {
      const targetLabel = inv.targetTelegramUsername
        ? `@${inv.targetTelegramUsername}`
        : inv.invitationType;
      await ctx.reply(
        `• ${targetLabel} (expires: ${inv.expiresAt.toISOString()})`,
        Markup.inlineKeyboard([
          [
            Markup.button.callback(
              messages.btnRevokeInvitation,
              `inv_rev:${inv.id}`,
            ),
          ],
        ]),
      );
    }
  }

  if (drafts.length > 0) {
    await ctx.reply(messages.draftAssessmentsReadyHeader);
    for (const draft of drafts) {
      const buttons = [
        ...(draft.partnerUsername
          ? [
              [
                Markup.button.callback(
                  messages.btnRegenerateQuestions,
                  `asmt_regen:${draft.id}`,
                ),
              ],
              [
                Markup.button.callback(
                  messages.btnSendUsernameInvitation,
                  `inv_send_user:${draft.id}`,
                ),
              ],
            ]
          : []),
        [
          Markup.button.callback(
            messages.btnCreateShareableLink,
            `inv_send_link:${draft.id}`,
          ),
        ],
      ];
      await ctx.reply(
        `• Draft ${draft.id} (${draft.questionCount} questions)`,
        Markup.inlineKeyboard(buttons),
      );
    }
  }
}

export async function handleStartSendInvitationAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
  invitationType: InvitationType,
): Promise<void> {
  const user = await requireRegisteredUserForInvitation(ctx, telegramId);
  if (!user) {
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  let maxLength: number;
  try {
    await invitationSettingsService.getInvitationExpiryMs();
    maxLength = await invitationSettingsService.getMaxPersonalMessageLength();
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 503) {
      await ctx.reply(messages.invitationSettingMissing);
      return;
    }
    throw err;
  }

  invitationDraftsByTelegramId.set(telegramId, {
    creatorUserId: user.id,
    creatorLanguage: user.preferredLanguage,
    assessmentId,
    invitationType,
    maxLength,
  });

  await ctx.reply(
    messages.askInvitationPersonalMessage(maxLength),
    Markup.inlineKeyboard([
      [Markup.button.callback(messages.btnSkipMessage, 'inv_skip_msg')],
      [Markup.button.callback(messages.btnCancel, 'asmt:cancel')],
    ]),
  );
}

export async function handleSkipPersonalMessageAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const draft = invitationDraftsByTelegramId.get(telegramId);
  if (!draft) {
    const user = await requireRegisteredUserForInvitation(ctx, telegramId);
    if (user) {
      await ctx.reply(
        getBotMessages(user.preferredLanguage).unexpectedMessageWhenRegistered,
      );
    }
    return;
  }

  await createAndDeliverInvitation(ctx, telegramId, draft, undefined);
}

export async function handleInvitationWizardTextInput(
  ctx: Context,
  telegramId: bigint,
  text: string,
): Promise<boolean> {
  const draft = invitationDraftsByTelegramId.get(telegramId);
  if (!draft) {
    return false;
  }

  await createAndDeliverInvitation(ctx, telegramId, draft, text.trim());
  return true;
}

export async function handleAcceptInvitationAction(
  ctx: Context,
  telegramId: bigint,
  rawToken: string,
): Promise<void> {
  const user = await requireRegisteredUserForInvitation(ctx, telegramId, true);
  if (!user) {
    return;
  }

  try {
    await invitationService.acceptInvitation(telegramId, rawToken);
  } catch (err) {
    await ctx.reply(mapInvitationError(err, user.preferredLanguage));
  }
}

export async function handleDeclineInvitationAction(
  ctx: Context,
  telegramId: bigint,
  rawToken: string,
): Promise<void> {
  const user = await requireRegisteredUserForInvitation(ctx, telegramId, true);
  if (!user) {
    return;
  }

  try {
    await invitationService.declineInvitation(telegramId, rawToken);
  } catch (err) {
    await ctx.reply(mapInvitationError(err, user.preferredLanguage));
  }
}

export async function handleRevokeInvitationAction(
  ctx: Context,
  telegramId: bigint,
  invitationId: string,
): Promise<void> {
  const user = await requireRegisteredUserForInvitation(ctx, telegramId);
  if (!user) {
    return;
  }

  try {
    await invitationService.revokeInvitation(telegramId, invitationId);
  } catch (err) {
    await ctx.reply(mapInvitationError(err, user.preferredLanguage));
  }
}
