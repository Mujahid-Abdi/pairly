import { ReportCategory } from '@prisma/client';
import { Markup, type Context } from 'telegraf';
import { prisma } from '../database/prisma';
import { moderationService } from '../modules/moderation/moderation.service';
import { getBotMessages } from './i18n';

type ModerationWizardDraft =
  | {
      kind: 'REPORT';
      userId: string;
      step: 'TARGET' | 'EXPLANATION';
      category: ReportCategory;
      reportedTelegramUsername?: string;
    }
  | {
      kind: 'CONTACT_ADMIN';
      userId: string;
    }
  | {
      kind: 'BLOCK';
      userId: string;
    }
  | {
      kind: 'UNBLOCK';
      userId: string;
    };

const moderationDrafts = new Map<string, ModerationWizardDraft>();

export function clearModerationDraft(telegramId: bigint): void {
  moderationDrafts.delete(telegramId.toString());
}

async function loadActiveUser(ctx: Context, telegramId: bigint) {
  const user = await prisma.user.findUnique({
    where: { telegramId },
    select: {
      id: true,
      telegramId: true,
      preferredLanguage: true,
      accountStatus: true,
    },
  });

  if (!user) {
    await ctx.reply(getBotMessages().useStartFirst);
    return null;
  }

  if (user.accountStatus !== 'ACTIVE') {
    clearModerationDraft(telegramId);
    await ctx.reply(getBotMessages(user.preferredLanguage).accountInactiveNotice);
    return null;
  }

  return user;
}

export async function handleReportCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveUser(ctx, telegramId);
  if (!user) return;

  clearModerationDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);

  const categories: ReportCategory[] = [
    ReportCategory.INAPPROPRIATE_BEHAVIOR,
    ReportCategory.SUSPICIOUS_ACCOUNT,
    ReportCategory.MISUSE,
    ReportCategory.INAPPROPRIATE_CUSTOM_QUESTION,
    ReportCategory.PRIVACY_VIOLATION,
    ReportCategory.OTHER,
  ];

  await ctx.reply(
    messages.reportChooseCategory,
    Markup.inlineKeyboard(
      categories.map((cat) => [
        Markup.button.callback(
          messages.reportCategoryLabel(cat),
          `rpt_cat:${cat}`,
        ),
      ]),
    ),
  );
}

export async function handleSelectReportCategoryAction(
  ctx: Context,
  telegramId: bigint,
  category: ReportCategory,
): Promise<void> {
  const user = await loadActiveUser(ctx, telegramId);
  if (!user) return;

  moderationDrafts.set(telegramId.toString(), {
    kind: 'REPORT',
    userId: user.id,
    step: 'TARGET',
    category,
  });

  const messages = getBotMessages(user.preferredLanguage);
  await ctx.reply(
    messages.reportAskTargetOrSkip,
    Markup.inlineKeyboard([
      [Markup.button.callback(messages.btnSkip, 'rpt_skip')],
    ]),
  );
}

export async function handleReportSkipAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const draft = moderationDrafts.get(telegramId.toString());
  if (!draft || draft.kind !== 'REPORT') {
    return;
  }

  const user = await loadActiveUser(ctx, telegramId);
  if (!user) {
    clearModerationDraft(telegramId);
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);

  if (draft.step === 'TARGET') {
    draft.step = 'EXPLANATION';
    await ctx.reply(
      messages.reportAskExplanation,
      Markup.inlineKeyboard([
        [Markup.button.callback(messages.btnSkipAndSubmit, 'rpt_skip')],
      ]),
    );
    return;
  }

  const created = await moderationService.createUserReport(user.id, {
    category: draft.category,
    reportedTelegramUsername: draft.reportedTelegramUsername,
  });
  clearModerationDraft(telegramId);
  await ctx.reply(
    messages.reportSubmittedNotice(created.id, created.category),
  );
}

export async function handleContactAdminCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveUser(ctx, telegramId);
  if (!user) return;

  moderationDrafts.set(telegramId.toString(), {
    kind: 'CONTACT_ADMIN',
    userId: user.id,
  });

  await ctx.reply(getBotMessages(user.preferredLanguage).contactAdminPrompt);
}

export async function handleBlockCommand(
  ctx: Context,
  telegramId: bigint,
  argumentText?: string,
): Promise<void> {
  const user = await loadActiveUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const handle = argumentText?.trim();
  if (handle && handle.length >= 2) {
    const res = await moderationService.blockUser(user.id, {
      targetTelegramUsername: handle,
    });
    clearModerationDraft(telegramId);
    await ctx.reply(
      messages.userBlockedNotice(res.displayName, res.cancelledAssessments),
    );
    return;
  }

  moderationDrafts.set(telegramId.toString(), {
    kind: 'BLOCK',
    userId: user.id,
  });
  await ctx.reply(messages.askBlockTargetUsername);
}

export async function handleUnblockCommand(
  ctx: Context,
  telegramId: bigint,
  argumentText?: string,
): Promise<void> {
  const user = await loadActiveUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const handle = argumentText?.trim();
  if (handle && handle.length >= 2) {
    const res = await moderationService.unblockUser(user.id, {
      targetTelegramUsername: handle,
    });
    clearModerationDraft(telegramId);
    await ctx.reply(messages.userUnblockedNotice(res.displayName));
    return;
  }

  moderationDrafts.set(telegramId.toString(), {
    kind: 'UNBLOCK',
    userId: user.id,
  });
  await ctx.reply(messages.askUnblockTargetUsername);
}

export async function handleUnblockUserAction(
  ctx: Context,
  telegramId: bigint,
  targetUserId: string,
): Promise<void> {
  const user = await loadActiveUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const res = await moderationService.unblockUser(user.id, {
    targetUserId,
  });
  await ctx.reply(messages.userUnblockedNotice(res.displayName));
}

export async function handleBlockedCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const list = await moderationService.listBlockedUsers(user.id);

  if (list.length === 0) {
    await ctx.reply(messages.noBlockedUsersNotice);
    return;
  }

  const lines = [messages.blockedUsersHeader, ''];
  const buttons = list.map((b) => {
    lines.push(
      `• ${b.displayName}${b.telegramUsername ? ` (@${b.telegramUsername})` : ''}`,
    );
    return [
      Markup.button.callback(
        messages.btnUnblockUser(b.displayName),
        `unblk:${b.blockedUserId}`,
      ),
    ];
  });

  await ctx.reply(lines.join('\n'), Markup.inlineKeyboard(buttons));
}

export async function handleModerationWizardTextInput(
  ctx: Context,
  telegramId: bigint,
  text: string,
): Promise<boolean> {
  const draft = moderationDrafts.get(telegramId.toString());
  if (!draft) {
    return false;
  }

  const user = await loadActiveUser(ctx, telegramId);
  if (!user) {
    clearModerationDraft(telegramId);
    return true;
  }

  const messages = getBotMessages(user.preferredLanguage);

  if (draft.kind === 'CONTACT_ADMIN') {
    const created = await moderationService.createUserReport(user.id, {
      category: ReportCategory.OTHER,
      explanation: text.trim(),
    });
    clearModerationDraft(telegramId);
    await ctx.reply(messages.contactAdminSubmittedNotice(created.id));
    return true;
  }

  if (draft.kind === 'BLOCK') {
    const res = await moderationService.blockUser(user.id, {
      targetTelegramUsername: text.trim(),
    });
    clearModerationDraft(telegramId);
    await ctx.reply(
      messages.userBlockedNotice(res.displayName, res.cancelledAssessments),
    );
    return true;
  }

  if (draft.kind === 'UNBLOCK') {
    const res = await moderationService.unblockUser(user.id, {
      targetTelegramUsername: text.trim(),
    });
    clearModerationDraft(telegramId);
    await ctx.reply(messages.userUnblockedNotice(res.displayName));
    return true;
  }

  if (draft.kind === 'REPORT') {
    if (draft.step === 'TARGET') {
      draft.reportedTelegramUsername = text.trim();
      draft.step = 'EXPLANATION';
      await ctx.reply(
        messages.reportAskExplanation,
        Markup.inlineKeyboard([
          [Markup.button.callback('Skip & Submit', 'rpt_skip')],
        ]),
      );
      return true;
    }

    const created = await moderationService.createUserReport(user.id, {
      category: draft.category,
      reportedTelegramUsername: draft.reportedTelegramUsername,
      explanation: text.trim(),
    });
    clearModerationDraft(telegramId);
    await ctx.reply(
      messages.reportSubmittedNotice(created.id, created.category),
    );
    return true;
  }

  return false;
}
