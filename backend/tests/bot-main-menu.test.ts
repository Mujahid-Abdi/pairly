import { AccountStatus, Gender, Language, Religion } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from 'telegraf';
import { Telegraf } from 'telegraf';

const { usersByTelegramId, mockPrisma, handlerSpies } = vi.hoisted(() => {
  const users = new Map<bigint, any>();

  const client = {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.telegramId !== undefined) {
          return users.get(where.telegramId) ?? null;
        }
        if (where?.id !== undefined) {
          for (const u of users.values()) {
            if (u.id === where.id) return u;
          }
        }
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        for (const [tgId, u] of users.entries()) {
          if (u.id === where.id || tgId === where.telegramId) {
            const updated = { ...u, ...data, updatedAt: new Date() };
            users.set(tgId, updated);
            return updated;
          }
        }
        return null;
      }),
    },
    registrationProgress: {
      findUnique: vi.fn(async () => null),
    },
    botSessionState: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async () => null),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
  };

  const spies = {
    handleNewAssessmentCommand: vi.fn(async () => undefined),
    handleInvitationsCommand: vi.fn(async () => undefined),
    handleAssessmentsCommand: vi.fn(async () => undefined),
    handleProfileCommand: vi.fn(async () => undefined),
    handleLanguageCommand: vi.fn(async () => undefined),
    handlePlansCommand: vi.fn(async () => undefined),
    handleSoloMenuCommand: vi.fn(async () => undefined),
    handlePlayTogetherComingSoonAction: vi.fn(async () => undefined),
    clearBillingDraft: vi.fn(),
    clearModerationDraft: vi.fn(),
    clearInvitationDraft: vi.fn(),
    clearProfileDraft: vi.fn(),
    clearSoloGameDraft: vi.fn(),
    clearAnsweringSession: vi.fn(),
    handleWizardTextInput: vi.fn(async () => false),
    handleSoloGameTextInput: vi.fn(async () => false),
    handleProfileWizardTextInput: vi.fn(async () => false),
    handleBillingWizardTextInput: vi.fn(async () => false),
    handleModerationWizardTextInput: vi.fn(async () => false),
    handleInvitationWizardTextInput: vi.fn(async () => false),
  };

  return { usersByTelegramId: users, mockPrisma: client, handlerSpies: spies };
});

vi.mock('../src/database/prisma', () => ({
  prisma: mockPrisma,
  disconnectDatabase: vi.fn(),
}));

vi.mock('../src/modules/questions/languageSettings.service', () => ({
  formatLanguageDisplayName: vi.fn((lang: Language) => String(lang)),
  languageSettingsService: {
    getActiveLanguages: vi.fn(async () => [
      Language.ENGLISH,
      Language.AFAN_OROMO,
      Language.AMHARIC,
    ]),
    isLanguageAvailable: vi.fn(async () => true),
  },
}));

vi.mock('../src/modules/users/user.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/modules/users/user.service')>();
  return {
    userService: {
      ...actual.userService,
      updateUserProfile: vi.fn(async (userId: string, patch: { preferredLanguage?: Language }) => {
        for (const [tgId, u] of usersByTelegramId.entries()) {
          if (u.id === userId) {
            const updated = { ...u, ...patch, updatedAt: new Date() };
            usersByTelegramId.set(tgId, updated);
            return updated;
          }
        }
        return null;
      }),
    },
  };
});

vi.mock('../src/bot/assessmentWizard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/bot/assessmentWizard')>();
  return {
    ...actual,
    handleNewAssessmentCommand: handlerSpies.handleNewAssessmentCommand,
    handleWizardTextInput: handlerSpies.handleWizardTextInput,
  };
});

vi.mock('../src/bot/invitationHandlers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/bot/invitationHandlers')>();
  return {
    ...actual,
    clearInvitationDraft: handlerSpies.clearInvitationDraft,
    handleInvitationsCommand: handlerSpies.handleInvitationsCommand,
    handleInvitationWizardTextInput: handlerSpies.handleInvitationWizardTextInput,
  };
});

vi.mock('../src/bot/assessmentParticipationHandlers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/bot/assessmentParticipationHandlers')>();
  return {
    ...actual,
    clearAnsweringSession: handlerSpies.clearAnsweringSession,
    handleAssessmentsCommand: handlerSpies.handleAssessmentsCommand,
  };
});

vi.mock('../src/bot/profileHandlers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/bot/profileHandlers')>();
  return {
    ...actual,
    clearProfileDraft: handlerSpies.clearProfileDraft,
    handleProfileCommand: handlerSpies.handleProfileCommand,
    handleLanguageCommand: handlerSpies.handleLanguageCommand,
    handleProfileWizardTextInput: handlerSpies.handleProfileWizardTextInput,
  };
});

vi.mock('../src/bot/billingHandlers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/bot/billingHandlers')>();
  return {
    ...actual,
    clearBillingDraft: handlerSpies.clearBillingDraft,
    handlePlansCommand: handlerSpies.handlePlansCommand,
    handleBillingWizardTextInput: handlerSpies.handleBillingWizardTextInput,
  };
});

vi.mock('../src/bot/moderationHandlers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/bot/moderationHandlers')>();
  return {
    ...actual,
    clearModerationDraft: handlerSpies.clearModerationDraft,
    handleModerationWizardTextInput: handlerSpies.handleModerationWizardTextInput,
  };
});

vi.mock('../src/bot/soloGameHandlers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/bot/soloGameHandlers')>();
  return {
    ...actual,
    clearSoloGameDraft: handlerSpies.clearSoloGameDraft,
    handleSoloMenuCommand: handlerSpies.handleSoloMenuCommand,
    handlePlayTogetherComingSoonAction: handlerSpies.handlePlayTogetherComingSoonAction,
    handleSoloGameTextInput: handlerSpies.handleSoloGameTextInput,
  };
});

import {
  handleStartCommand,
  handleTextMessage,
  registerBotHandlers,
} from '../src/bot/handlers';
import { getBotMessages } from '../src/bot/i18n';
import {
  buildMainMenuKeyboard,
  resolveMainMenuAction,
} from '../src/bot/mainMenu';
import { handleSetLanguagePreferenceAction } from '../src/bot/profileHandlers';

function makeMockCtx(telegramId: number, displayName = 'Mujahid') {
  const replies: Array<{ text: string; extra?: any }> = [];
  const ctx = {
    from: {
      id: telegramId,
      is_bot: false,
      first_name: displayName,
      username: 'mujahid_test',
    },
    updateType: 'message',
    reply: vi.fn(async (text: string, extra?: any) => {
      replies.push({ text, extra });
      return {};
    }),
    answerCbQuery: vi.fn(async () => true),
  } as unknown as Context;
  return { ctx, replies };
}

describe('Pairly Telegram Main Menu Redesign', () => {
  const telegramId = 88001n;

  beforeEach(() => {
    usersByTelegramId.clear();
    vi.clearAllMocks();
    usersByTelegramId.set(telegramId, {
      id: 'user-main-menu-1',
      telegramId,
      telegramUsername: 'mujahid_test',
      displayName: 'Mujahid',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      dateOfBirth: new Date('1996-01-01T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it('sends clean welcome message without slash-command list and renders balanced mobile reply keyboard across EN, OM, and AM', async () => {
    for (const [lang, expectedGreeting] of [
      [Language.ENGLISH, '👋 Welcome back, Mujahid!'],
      [Language.AFAN_OROMO, '👋 Baga nagaan deebitan, Mujahid!'],
      [Language.AMHARIC, '👋 እንኳን በደህና ተመለሱ፣ Mujahid!'],
    ] as const) {
      usersByTelegramId.get(telegramId).preferredLanguage = lang;
      const { ctx, replies } = makeMockCtx(Number(telegramId));

      await handleStartCommand(ctx);

      expect(replies).toHaveLength(1);
      const reply = replies[0]!;
      expect(reply.text).toContain(expectedGreeting);
      expect(reply.text).not.toContain('/new_assessment');
      expect(reply.text).not.toContain('/invitations');
      expect(reply.text).not.toContain('/assessments');
      expect(reply.text).not.toContain('/plans');
      expect(reply.text).not.toContain('/help');

      const markup = reply.extra?.reply_markup;
      expect(markup?.resize_keyboard).toBe(true);
      expect(markup?.is_persistent).toBe(true);

      const m = getBotMessages(lang);
      const rows = markup.keyboard.map((row: any[]) =>
        row.map((btn: any) => btn.text ?? btn),
      );
      expect(rows).toEqual([
        [m.menuNewAssessment, m.menuMyInvitations],
        [m.menuMyAssessments, m.menuMyProfile],
        [m.menuChangeLanguage, m.menuPlansAndPackages],
        [m.menuHelp],
        [m.menuSoloGames],
        [m.menuPlayTogetherSoon],
      ]);

      // Verify compact mobile-friendly two-column rows (none exceed 22 chars in 2-col rows)
      for (const twoColRow of rows.slice(0, 3)) {
        for (const label of twoColRow) {
          expect(label.length).toBeLessThanOrEqual(22);
        }
      }
    }
  });

  it('routes every Assessment button, Solo Games button, and Play Together button to its existing handler in EN, OM, and AM', async () => {
    for (const lang of [Language.ENGLISH, Language.AFAN_OROMO, Language.AMHARIC]) {
      usersByTelegramId.get(telegramId).preferredLanguage = lang;
      const m = getBotMessages(lang);
      const { ctx, replies } = makeMockCtx(Number(telegramId));

      await handleTextMessage(ctx, m.menuNewAssessment);
      expect(handlerSpies.handleNewAssessmentCommand).toHaveBeenLastCalledWith(ctx, telegramId);

      await handleTextMessage(ctx, m.menuMyInvitations);
      expect(handlerSpies.handleInvitationsCommand).toHaveBeenLastCalledWith(ctx, telegramId);

      await handleTextMessage(ctx, m.menuMyAssessments);
      expect(handlerSpies.handleAssessmentsCommand).toHaveBeenLastCalledWith(ctx, telegramId);

      await handleTextMessage(ctx, m.menuMyProfile);
      expect(handlerSpies.handleProfileCommand).toHaveBeenLastCalledWith(ctx, telegramId);

      await handleTextMessage(ctx, m.menuChangeLanguage);
      expect(handlerSpies.handleLanguageCommand).toHaveBeenLastCalledWith(ctx, telegramId);

      await handleTextMessage(ctx, m.menuPlansAndPackages);
      expect(handlerSpies.handlePlansCommand).toHaveBeenLastCalledWith(ctx, telegramId);

      await handleTextMessage(ctx, m.menuHelp);
      expect(replies.at(-1)?.text).toBe(m.helpText);

      await handleTextMessage(ctx, m.menuSoloGames);
      expect(handlerSpies.handleSoloMenuCommand).toHaveBeenLastCalledWith(ctx, telegramId);

      await handleTextMessage(ctx, m.menuPlayTogetherSoon);
      expect(handlerSpies.handlePlayTogetherComingSoonAction).toHaveBeenLastCalledWith(ctx, telegramId);
    }

    // Main-menu buttons are intercepted BEFORE active text wizards (e.g. Solo Quick Fire answer input)
    expect(handlerSpies.handleSoloGameTextInput).not.toHaveBeenCalled();
  });

  it('refreshes the localized reply keyboard when user changes preferred language and keeps cross-language lookup + slash commands intact', async () => {
    const { ctx, replies } = makeMockCtx(Number(telegramId));
    await handleSetLanguagePreferenceAction(ctx, telegramId, Language.AMHARIC);

    expect(replies).toHaveLength(1);
    const updatedMarkup = replies[0]?.extra?.reply_markup;
    expect(updatedMarkup?.keyboard).toEqual(
      buildMainMenuKeyboard(Language.AMHARIC).reply_markup.keyboard,
    );

    // Even if user taps an English button right before keyboard sync, resolver still matches it
    expect(resolveMainMenuAction('💑 New Assessment')).toBe('NEW_ASSESSMENT');
    expect(resolveMainMenuAction('🎮 Taphoota Kophaa')).toBe('SOLO_GAMES');
    expect(resolveMainMenuAction('❓ እገዛ')).toBe('HELP');

    // Verify existing Telegraf slash command handlers still register without duplicates
    const bot = new Telegraf('123456:TEST-TOKEN');
    const commands = new Set<string>();
    vi.spyOn(bot, 'start').mockImplementation(() => {
      commands.add('start');
      return bot;
    });
    vi.spyOn(bot, 'help').mockImplementation(() => {
      commands.add('help');
      return bot;
    });
    vi.spyOn(bot, 'command').mockImplementation((cmd) => {
      commands.add(String(cmd));
      return bot;
    });

    registerBotHandlers(bot);
    for (const expectedCmd of [
      'start',
      'new_assessment',
      'invitations',
      'assessments',
      'games',
      'profile',
      'language',
      'plans',
      'help',
    ]) {
      expect(commands.has(expectedCmd)).toBe(true);
    }
  });
});
