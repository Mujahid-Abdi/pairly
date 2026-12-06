import {
  AccountStatus,
  Gender,
  Language,
  RegistrationStep,
  Religion,
  type RegistrationProgress,
} from '@prisma/client';
import { Telegraf, Telegram, type Context } from 'telegraf';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface InMemoryUser {
  id: string;
  telegramId: bigint;
  telegramUsername: string | null;
  displayName: string;
  preferredLanguage: Language;
  religion: Religion;
  gender: Gender;
  dateOfBirth: Date;
  accountStatus: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const { usersByTelegramId, progressByTelegramId, allowanceBuckets, allowanceTransactions, mockPrisma } = vi.hoisted(() => {
  const users = new Map<bigint, InMemoryUser>();
  const progresses = new Map<bigint, RegistrationProgress>();
  const buckets = new Map<string, any>();
  const transactions = new Map<string, any>();
  let idSeq = 1;

  const client = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { telegramId?: bigint; id?: string } }) => {
        if (where.telegramId !== undefined) {
          return users.get(where.telegramId) ?? null;
        }
        if (where.id !== undefined) {
          for (const u of users.values()) {
            if (u.id === where.id) return u;
          }
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Omit<InMemoryUser, 'id' | 'createdAt' | 'updatedAt'> }) => {
        if (users.has(data.telegramId)) {
          throw new Error('Unique constraint failed on telegramId');
        }
        const now = new Date();
        const created: InMemoryUser = {
          id: `user-${idSeq++}`,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        users.set(data.telegramId, created);
        return created;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<InMemoryUser>;
        }) => {
          for (const [tgId, u] of users.entries()) {
            if (u.id === where.id) {
              const updated = { ...u, ...data, updatedAt: new Date() };
              users.set(tgId, updated);
              return updated;
            }
          }
          throw new Error('User not found');
        },
      ),
    },
    registrationProgress: {
      findUnique: vi.fn(async ({ where }: { where: { telegramId: bigint } }) => {
        return progresses.get(where.telegramId) ?? null;
      }),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            telegramId: bigint;
            telegramUsername?: string | null;
            currentStep?: RegistrationStep;
            preferredLanguage?: Language | null;
            displayName?: string | null;
            religion?: Religion | null;
            gender?: Gender | null;
          };
        }) => {
          const now = new Date();
          const record: RegistrationProgress = {
            id: `prog-${idSeq++}`,
            telegramId: data.telegramId,
            telegramUsername: data.telegramUsername ?? null,
            currentStep: data.currentStep ?? RegistrationStep.LANGUAGE,
            preferredLanguage: data.preferredLanguage ?? null,
            displayName: data.displayName ?? null,
            religion: data.religion ?? null,
            gender: data.gender ?? null,
            createdAt: now,
            updatedAt: now,
          };
          progresses.set(data.telegramId, record);
          return record;
        },
      ),
      upsert: vi.fn(
        async ({
          where,
          update,
          create,
        }: {
          where: { telegramId: bigint };
          update: Partial<RegistrationProgress>;
          create: {
            telegramId: bigint;
            telegramUsername?: string | null;
            currentStep?: RegistrationStep;
          };
        }) => {
          const existing = progresses.get(where.telegramId);
          if (existing) {
            const updated = { ...existing, ...update, updatedAt: new Date() };
            progresses.set(where.telegramId, updated);
            return updated;
          }
          const now = new Date();
          const created: RegistrationProgress = {
            id: `prog-${idSeq++}`,
            telegramId: create.telegramId,
            telegramUsername: create.telegramUsername ?? null,
            currentStep: create.currentStep ?? RegistrationStep.LANGUAGE,
            preferredLanguage: null,
            displayName: null,
            religion: null,
            gender: null,
            createdAt: now,
            updatedAt: now,
          };
          progresses.set(where.telegramId, created);
          return created;
        },
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { telegramId: bigint };
          data: Partial<RegistrationProgress>;
        }) => {
          const existing = progresses.get(where.telegramId);
          if (!existing) {
            throw new Error('RegistrationProgress not found');
          }
          const updated = { ...existing, ...data, updatedAt: new Date() };
          progresses.set(where.telegramId, updated);
          return updated;
        },
      ),
      deleteMany: vi.fn(async ({ where }: { where: { telegramId: bigint } }) => {
        const existed = progresses.delete(where.telegramId);
        return { count: existed ? 1 : 0 };
      }),
    },
    systemSetting: {
      findUnique: vi.fn(async () => null),
    },
    allowanceBucket: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: `bucket-${idSeq++}`,
          remainingAmount: 0,
          isActive: true,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        buckets.set(created.id, created);
        return created;
      }),
    },
    allowanceTransaction: {
      findUnique: vi.fn(async ({ where }: { where: { idempotencyKey?: string } }) => {
        if (!where.idempotencyKey) return null;
        for (const tx of transactions.values()) {
          if (tx.idempotencyKey === where.idempotencyKey) return tx;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: `tx-${idSeq++}`,
          ...data,
          createdAt: new Date(),
        };
        transactions.set(created.id, created);
        return created;
      }),
    },
    notification: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: `notif-${idSeq++}`,
        ...data,
        createdAt: new Date(),
      })),
      update: vi.fn(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(client)),
  };

  return {
    usersByTelegramId: users,
    progressByTelegramId: progresses,
    allowanceBuckets: buckets,
    allowanceTransactions: transactions,
    mockPrisma: client,
  };
});

vi.mock('../src/database/prisma', () => ({
  prisma: mockPrisma,
  disconnectDatabase: vi.fn(),
}));

import { startBotPolling, stopBot } from '../src/bot/bot';
import { getBotMessages } from '../src/bot/i18n';
import {
  COMMAND_MENU_TARGETS,
  PAIRLY_BOT_COMMANDS,
  registerBotCommandMenu,
} from '../src/bot/commands';
import {
  handleGenderSelection,
  handleHelpCommand,
  handleLanguageSelection,
  handleReligionSelection,
  handleStartCommand,
  handleTextMessage,
  handleUnexpectedNonTextMessage,
  registerBotHandlers,
} from '../src/bot/handlers';

function createMockContext(telegramId: number, username?: string) {
  const replies: Array<{ text: string; extra?: unknown }> = [];
  const ctx = {
    from: {
      id: telegramId,
      is_bot: false,
      first_name: 'Tester',
      username,
    },
    updateType: 'message',
    reply: vi.fn(async (text: string, extra?: unknown) => {
      replies.push({ text, extra });
      return {};
    }),
    answerCbQuery: vi.fn(async () => true),
  } as unknown as Context;

  return { ctx, replies };
}

describe('Telegram Bot Registration Flow', () => {
  beforeEach(() => {
    usersByTelegramId.clear();
    progressByTelegramId.clear();
    vi.clearAllMocks();
  });

  it('completes new user registration in English with Muslim + Male and persists User', async () => {
    const { ctx, replies } = createMockContext(10001, 'ahmad_user');

    await handleStartCommand(ctx);
    expect(replies[0]?.text).toContain('Please choose your preferred language');
    expect(progressByTelegramId.get(10001n)?.currentStep).toBe(RegistrationStep.LANGUAGE);

    await handleLanguageSelection(ctx, Language.ENGLISH);
    expect(replies.at(-1)?.text).toContain('display name');
    expect(progressByTelegramId.get(10001n)?.currentStep).toBe(RegistrationStep.DISPLAY_NAME);

    await handleTextMessage(ctx, 'Ahmad Ali');
    expect(replies.at(-1)?.text).toContain('select your religion');
    expect(progressByTelegramId.get(10001n)?.currentStep).toBe(RegistrationStep.RELIGION);

    await handleReligionSelection(ctx, Religion.MUSLIM);
    expect(replies.at(-1)?.text).toContain('select your gender');
    expect(progressByTelegramId.get(10001n)?.currentStep).toBe(RegistrationStep.GENDER);

    await handleGenderSelection(ctx, Gender.MALE);
    expect(replies.at(-1)?.text).toContain('YYYY-MM-DD');
    expect(progressByTelegramId.get(10001n)?.currentStep).toBe(RegistrationStep.DATE_OF_BIRTH);

    await handleTextMessage(ctx, '1997-04-15');
    const completionReply = replies.at(-1);
    expect(completionReply?.text).toContain('Registration complete! Welcome to Pairly, Ahmad Ali.');
    expect(completionReply?.text).toContain('Understand Each Other Better');
    expect(completionReply?.text).not.toContain('/new_assessment');
    expect(completionReply?.text).not.toContain('/invitations');
    expect(completionReply?.text).not.toContain('1997-04-15');
    const completionMarkup = (completionReply?.extra as { reply_markup?: any })?.reply_markup;
    expect(completionMarkup?.resize_keyboard).toBe(true);
    expect(completionMarkup?.is_persistent).toBe(true);
    expect(completionMarkup?.keyboard?.flat().map((btn: any) => btn.text ?? btn)).toEqual([
      '💑 New Assessment',
      '💌 My Invitations',
      '📊 My Assessments',
      '👤 My Profile',
      '🌍 Change Language',
      '🎁 Plans & Packages',
      '❓ Help',
      '🎮 Solo Games',
      '👫 Play Together (Coming Soon)',
    ]);

    const savedUser = usersByTelegramId.get(10001n);
    expect(savedUser).toBeDefined();
    expect(savedUser).toMatchObject({
      telegramId: 10001n,
      telegramUsername: 'ahmad_user',
      displayName: 'Ahmad Ali',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.MUSLIM,
      gender: Gender.MALE,
      accountStatus: AccountStatus.ACTIVE,
    });
    expect(savedUser?.dateOfBirth).toEqual(new Date('1997-04-15T00:00:00.000Z'));
    expect(progressByTelegramId.has(10001n)).toBe(false);
  });

  it('supports Afan Oromo and Amharic registration with Christian and Female selections', async () => {
    // Afan Oromo + Christian + Female
    const oromo = createMockContext(20001, 'chaltu');
    await handleStartCommand(oromo.ctx);
    await handleLanguageSelection(oromo.ctx, Language.AFAN_OROMO);
    expect(oromo.replies.at(-1)?.text).toContain('maqaa mulʼatu');
    await handleTextMessage(oromo.ctx, 'Chaltu Gemechu');
    expect(oromo.replies.at(-1)?.text).toContain('amantii keessan filadhaa');
    await handleReligionSelection(oromo.ctx, Religion.CHRISTIAN);
    expect(oromo.replies.at(-1)?.text).toContain('saala keessan filadhaa');
    await handleGenderSelection(oromo.ctx, Gender.FEMALE);
    await handleTextMessage(oromo.ctx, '1999-08-20');
    expect(oromo.replies.at(-1)?.text).toContain('Galmeen keessan milkaaʼinaan xumurameera');
    expect(usersByTelegramId.get(20001n)?.preferredLanguage).toBe(Language.AFAN_OROMO);
    expect(usersByTelegramId.get(20001n)?.religion).toBe(Religion.CHRISTIAN);
    expect(usersByTelegramId.get(20001n)?.gender).toBe(Gender.FEMALE);

    // Amharic + Muslim + Female
    const amharic = createMockContext(20002);
    await handleStartCommand(amharic.ctx);
    await handleLanguageSelection(amharic.ctx, Language.AMHARIC);
    expect(amharic.replies.at(-1)?.text).toContain('የሚታይ ስምዎን');
    await handleTextMessage(amharic.ctx, 'Selamawit Bekele');
    expect(amharic.replies.at(-1)?.text).toContain('ሃይማኖትዎን ይምረጡ');
    await handleReligionSelection(amharic.ctx, Religion.MUSLIM);
    expect(amharic.replies.at(-1)?.text).toContain('ጾታዎን ይምረጡ');
    await handleGenderSelection(amharic.ctx, Gender.FEMALE);
    await handleTextMessage(amharic.ctx, '2000-01-10');
    expect(amharic.replies.at(-1)?.text).toContain('ምዝገባዎ በተሳካ ሁኔታ ተጠናቋል');
    expect(usersByTelegramId.get(20002n)?.preferredLanguage).toBe(Language.AMHARIC);
    expect(usersByTelegramId.get(20002n)?.telegramUsername).toBeNull();
  });

  it('rejects invalid calendar dates, future dates, and under-18 dates without registering', async () => {
    const { ctx, replies } = createMockContext(30001);
    await handleStartCommand(ctx);
    await handleLanguageSelection(ctx, Language.ENGLISH);
    await handleTextMessage(ctx, 'Young User');
    await handleReligionSelection(ctx, Religion.MUSLIM);
    await handleGenderSelection(ctx, Gender.MALE);

    await handleTextMessage(ctx, '2000-02-30');
    expect(replies.at(-1)?.text).toContain('valid calendar date');
    expect(usersByTelegramId.has(30001n)).toBe(false);

    await handleTextMessage(ctx, '2099-01-01');
    expect(replies.at(-1)?.text).toContain('cannot be in the future');
    expect(usersByTelegramId.has(30001n)).toBe(false);

    await handleTextMessage(ctx, '2015-05-10');
    expect(replies.at(-1)?.text).toContain('at least 18 years old');
    expect(usersByTelegramId.has(30001n)).toBe(false);
    expect(progressByTelegramId.get(30001n)?.currentStep).toBe(
      RegistrationStep.DATE_OF_BIRTH,
    );
  });

  it('resumes incomplete registration at the missing step and avoids duplicates on repeated /start', async () => {
    const { ctx, replies } = createMockContext(40001, 'resume_user');

    await handleStartCommand(ctx);
    await handleStartCommand(ctx);
    expect(progressByTelegramId.size).toBe(1);

    await handleLanguageSelection(ctx, Language.ENGLISH);
    await handleTextMessage(ctx, 'Dawit Tesfaye');
    await handleReligionSelection(ctx, Religion.CHRISTIAN);

    // Simulate user sending /start again after bot restart while at GENDER
    const restartCtx = createMockContext(40001, 'resume_user');
    await handleStartCommand(restartCtx.ctx);

    expect(restartCtx.replies[0]?.text).toContain('incomplete registration');
    expect(restartCtx.replies[0]?.text).toContain('Gender');
    expect(restartCtx.replies[1]?.text).toContain('select your gender');
    expect(progressByTelegramId.get(40001n)?.currentStep).toBe(RegistrationStep.GENDER);
    expect(replies.length).toBeGreaterThan(0);
  });

  it('welcomes back existing registered users in their saved language and prevents duplicate users', async () => {
    usersByTelegramId.set(50001n, {
      id: 'user-existing-1',
      telegramId: 50001n,
      telegramUsername: 'old_name',
      displayName: 'Biftu',
      preferredLanguage: Language.AFAN_OROMO,
      religion: Religion.MUSLIM,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1996-02-14T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const { ctx, replies } = createMockContext(50001, 'new_name');
    await handleStartCommand(ctx);
    await handleStartCommand(ctx);

    expect(replies[0]?.text).toContain('Baga nagaan deebitan, Biftu!');
    expect(replies[0]?.text).toContain('Wal Hubachuu Caalaa');
    expect(replies[0]?.text).not.toContain('/new_assessment');
    const oromoMarkup = (replies[0]?.extra as { reply_markup?: any })?.reply_markup;
    expect(oromoMarkup?.resize_keyboard).toBe(true);
    expect(oromoMarkup?.is_persistent).toBe(true);
    expect(oromoMarkup?.keyboard?.flat().map((btn: any) => btn.text ?? btn)).toEqual([
      getBotMessages(Language.AFAN_OROMO).menuNewAssessment,
      getBotMessages(Language.AFAN_OROMO).menuMyInvitations,
      getBotMessages(Language.AFAN_OROMO).menuMyAssessments,
      getBotMessages(Language.AFAN_OROMO).menuMyProfile,
      getBotMessages(Language.AFAN_OROMO).menuChangeLanguage,
      getBotMessages(Language.AFAN_OROMO).menuPlansAndPackages,
      getBotMessages(Language.AFAN_OROMO).menuHelp,
      getBotMessages(Language.AFAN_OROMO).menuSoloGames,
      getBotMessages(Language.AFAN_OROMO).menuPlayTogetherSoon,
    ]);
    expect(usersByTelegramId.size).toBe(1);
    expect(usersByTelegramId.get(50001n)?.telegramUsername).toBe('new_name');
    expect(progressByTelegramId.has(50001n)).toBe(false);
  });

  it('handles /help with only currently available features and handles unexpected messages safely', async () => {
    const unregistered = createMockContext(60001);
    await handleTextMessage(unregistered.ctx, 'hello');
    expect(unregistered.replies[0]?.text).toContain('/start');

    await handleUnexpectedNonTextMessage(unregistered.ctx);
    expect(unregistered.replies[1]?.text).toContain('/start');

    usersByTelegramId.set(60002n, {
      id: 'user-existing-2',
      telegramId: 60002n,
      telegramUsername: 'help_user',
      displayName: 'Hana',
      preferredLanguage: Language.ENGLISH,
      religion: Religion.CHRISTIAN,
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1995-03-20T00:00:00.000Z'),
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const registered = createMockContext(60002);
    await handleHelpCommand(registered.ctx);
    const helpReply = registered.replies[0]?.text ?? '';
    expect(helpReply).toContain('/start');
    expect(helpReply).toContain('/help');
    expect(helpReply).toContain('/new_assessment');
    expect(helpReply).toContain('/invitations');
    expect(helpReply).toContain('/assessments');
    expect(helpReply).toContain('/profile');
    expect(helpReply).toContain('/language');
    expect(helpReply).toContain('/templates');
    expect(helpReply).toContain('/myplan');
    expect(helpReply).toContain('/plans');
    expect(helpReply).toContain('/buy');
    expect(helpReply).toContain('/payment');
    expect(helpReply).toContain('/history');
    expect(helpReply).toContain('Telegram Menu button');
    expect(helpReply.toLowerCase()).not.toContain('scoring');

    await handleUnexpectedNonTextMessage(registered.ctx);
    expect(registered.replies[1]?.text).toContain('/help');
  });

  it('does not start polling without a valid token and prevents duplicate bot initialization', async () => {
    stopBot('test');
    expect(startBotPolling(undefined)).toBeNull();
    expect(startBotPolling('your-telegram-bot-token')).toBeNull();

    const setMyCommandsSpy = vi
      .spyOn(Telegram.prototype, 'setMyCommands')
      .mockResolvedValue(true);
    const launchSpy = vi
      .spyOn(Telegraf.prototype, 'launch')
      .mockResolvedValue(undefined as never);
    const stopSpy = vi
      .spyOn(Telegraf.prototype, 'stop')
      .mockImplementation(() => undefined);

    const first = startBotPolling('123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11');
    const second = startBotPolling('123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11');

    expect(first).not.toBeNull();
    expect(second).toBe(first);
    expect(launchSpy).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => {
      expect(setMyCommandsSpy).toHaveBeenCalledTimes(COMMAND_MENU_TARGETS.length);
    });

    stopBot('test');
    expect(stopSpy).toHaveBeenCalledTimes(1);
    setMyCommandsSpy.mockRestore();
    launchSpy.mockRestore();
    stopSpy.mockRestore();
  });

  it('registers localized Telegram menus via setMyCommands and maps 1:1 to working handlers', async () => {
    const bot = new Telegraf('123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11');
    const registeredCommands = new Set<string>();

    const startSpy = vi.spyOn(bot, 'start').mockImplementation((...args) => {
      registeredCommands.add('start');
      return bot;
    });
    const helpSpy = vi.spyOn(bot, 'help').mockImplementation((...args) => {
      registeredCommands.add('help');
      return bot;
    });
    const commandSpy = vi.spyOn(bot, 'command').mockImplementation((cmd) => {
      if (Array.isArray(cmd)) {
        for (const item of cmd) {
          registeredCommands.add(String(item));
        }
      } else {
        registeredCommands.add(String(cmd));
      }
      return bot;
    });

    registerBotHandlers(bot);

    const menuCommandNames = PAIRLY_BOT_COMMANDS.map((item) => item.command);
    expect(menuCommandNames).toEqual([
      'start',
      'new_assessment',
      'invitations',
      'assessments',
      'games',
      'profile',
      'language',
      'myplan',
      'plans',
      'buy',
      'payment',
      'history',
      'report',
      'contactadmin',
      'block',
      'unblock',
      'blocked',
      'auth',
      'templates',
      'cancel',
      'help',
    ]);

    for (const item of PAIRLY_BOT_COMMANDS) {
      expect(registeredCommands.has(item.command)).toBe(true);
      expect(item.command).toMatch(/^[a-z0-9_]{1,32}$/);
      expect(item.descriptions.en.length).toBeGreaterThanOrEqual(3);
      expect(item.descriptions.am.length).toBeGreaterThanOrEqual(3);
      expect(item.descriptions.om.length).toBeGreaterThanOrEqual(3);
    }
    expect(registeredCommands.size).toBe(menuCommandNames.length);

    startSpy.mockRestore();
    helpSpy.mockRestore();
    commandSpy.mockRestore();

    const setMyCommandsSpy = vi
      .spyOn(bot.telegram, 'setMyCommands')
      .mockResolvedValue(true);

    const results = await registerBotCommandMenu(bot);
    expect(results).toHaveLength(4);
    expect(results.every((entry) => entry.registered)).toBe(true);
    expect(setMyCommandsSpy).toHaveBeenCalledTimes(4);

    expect(setMyCommandsSpy).toHaveBeenNthCalledWith(
      1,
      expect.arrayContaining([
        expect.objectContaining({ command: 'start' }),
        expect.objectContaining({ command: 'profile' }),
        expect.objectContaining({ command: 'language' }),
      ]),
      { scope: { type: 'default' } },
    );
    expect(setMyCommandsSpy).toHaveBeenNthCalledWith(2, expect.any(Array), {
      scope: { type: 'default' },
      language_code: 'en',
    });
    expect(setMyCommandsSpy).toHaveBeenNthCalledWith(3, expect.any(Array), {
      scope: { type: 'default' },
      language_code: 'am',
    });
    expect(setMyCommandsSpy).toHaveBeenNthCalledWith(4, expect.any(Array), {
      scope: { type: 'default' },
      language_code: 'om',
    });

    setMyCommandsSpy.mockRestore();
  });
});
