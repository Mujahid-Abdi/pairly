import type { BotCommand, BotCommandScope } from 'telegraf/types';
import type { Telegraf } from 'telegraf';
import { logger } from '../config/logger';

export type TelegramMenuLanguageCode = 'en' | 'am' | 'om';

export interface PairlyCommandDefinition {
  command: string;
  descriptions: Record<TelegramMenuLanguageCode, string>;
}

/**
 * Authoritative list of ordinary-user commands implemented in `handlers.ts`.
 * Every entry must correspond 1:1 to an existing bot handler and expose no admin-only commands.
 */
export const PAIRLY_BOT_COMMANDS: readonly PairlyCommandDefinition[] = [
  {
    command: 'start',
    descriptions: {
      en: 'Register or open the Pairly main menu',
      am: 'መለያ ይመዝገቡ ወይም ዋናውን ሜኑ ይክፈቱ',
      om: 'Galmaaʼaa ykn menuu guddaa Pairly banaa',
    },
  },
  {
    command: 'new_assessment',
    descriptions: {
      en: 'Create a new compatibility assessment',
      am: 'አዲስ የግምገማ ጥያቄ ይፍጠሩ',
      om: 'Qorannoo walsimannaa haaraa uumaa',
    },
  },
  {
    command: 'invitations',
    descriptions: {
      en: 'Send, view, or manage assessment invitations',
      am: 'የግምገማ ግብዣዎችን ይላኩ ወይም ያስተዳድሩ',
      om: 'Affeerraa ergaa, ilaalaa ykn bulchaa',
    },
  },
  {
    command: 'assessments',
    descriptions: {
      en: 'Answer active assessments and view results',
      am: 'ንቁ ግምገማዎችን ይመልሱ እና ውጤት ይመልከቱ',
      om: 'Qorannoo hojiirra jiru deebisaa fi buʼaa ilaalaa',
    },
  },
  {
    command: 'games',
    descriptions: {
      en: 'Play Solo games and answer today’s Daily Question',
      am: 'የግል (Solo) ጨዋታዎችን ይጫወቱ እና የዕለቱን ጥያቄ ይመልሱ',
      om: 'Taphoota kophaa taphadhaa fi gaaffii guyyaa deebisaa',
    },
  },
  {
    command: 'profile',
    descriptions: {
      en: 'View or update your profile and AI summary',
      am: 'መገለጫዎን እና የAI መረጃዎን ያስተዳድሩ',
      om: 'Piroofaayilii fi odeeffannoo AI keessan ilaalaa',
    },
  },
  {
    command: 'language',
    descriptions: {
      en: 'Change your preferred bot language',
      am: 'የቦት ቋንቋ ምርጫዎን ይቀይሩ',
      om: 'Afaan boottii filattan jijjiiraa',
    },
  },
  {
    command: 'myplan',
    descriptions: {
      en: 'Check your assessment allowances and plan',
      am: 'ቀሪ የግምገማ ፈቃዶችዎን እና እቅድዎን ይመልከቱ',
      om: 'Hayyama qorannoo fi karoora keessan ilaalaa',
    },
  },
  {
    command: 'plans',
    descriptions: {
      en: 'Browse available assessment packages',
      am: 'የሚገኙ የግምገማ ጥቅሎችን ይመልከቱ',
      om: 'Paakeejiiwwan qorannoo jiran ilaalaa',
    },
  },
  {
    command: 'buy',
    descriptions: {
      en: 'Start purchasing an assessment package',
      am: 'የግምገማ ጥቅል ግዢ ይጀምሩ',
      om: 'Bittaa paakeejii qorannoo jalqabaa',
    },
  },
  {
    command: 'payment',
    descriptions: {
      en: 'Submit payment reference and receipt proof',
      am: 'የክፍያ መለያ እና ደረሰኝ ያስገቡ',
      om: 'Lakk. jijjiirraa fi ragaa kaffaltii ergaa',
    },
  },
  {
    command: 'history',
    descriptions: {
      en: 'View allowance, purchase, and payment history',
      am: 'የፈቃድ፣ ግዢ እና ክፍያ ታሪክዎን ይመልከቱ',
      om: 'Seenaa hayyamaa, bittaa fi kaffaltii ilaalaa',
    },
  },
  {
    command: 'report',
    descriptions: {
      en: 'Report abuse, suspicious users, or questions',
      am: 'ጥሰትን፣ አጠራጣሪ ተጠቃሚን ወይም ጥያቄን ሪፖርት ያድርጉ',
      om: 'Gocha sirrii hin taane ykn gaaffii gabaasaa',
    },
  },
  {
    command: 'contactadmin',
    descriptions: {
      en: 'Send a support message to administrators',
      am: 'ለአስተዳዳሪዎች የድጋፍ መልዕክት ይላኩ',
      om: 'Ergaa deeggarsaa gara bulchaatti ergaa',
    },
  },
  {
    command: 'block',
    descriptions: {
      en: 'Block a user from interacting with you',
      am: 'ተጠቃሚን ከእርስዎ ጋር እንዳይገናኝ ያግዱ',
      om: 'Fayyadamaa biroo qunnamtii irraa dhorkaa',
    },
  },
  {
    command: 'unblock',
    descriptions: {
      en: 'Unblock a previously blocked user',
      am: 'ቀድመው ያገዱትን ተጠቃሚ እገዳ ያንሱ',
      om: 'Fayyadamaa duraan dhorkame hiikaa',
    },
  },
  {
    command: 'blocked',
    descriptions: {
      en: 'View your list of blocked users',
      am: 'ያገዷቸውን ተጠቃሚዎች ዝርዝር ይመልከቱ',
      om: 'Tarree fayyadamtoota dhorkaman ilaalaa',
    },
  },
  {
    command: 'auth',
    descriptions: {
      en: 'Generate a one-time API login code',
      am: 'አንድ ጊዜ የሚያገለግል የAPI መግቢያ ኮድ ያግኙ',
      om: 'Koodii seenumsaa API yeroo tokkoo argadhaa',
    },
  },
  {
    command: 'templates',
    descriptions: {
      en: 'Reuse or manage saved assessment templates',
      am: 'የተቀመጡ የግምገማ አብነቶችን ያስተዳድሩ',
      om: 'Qophiiwwan kuufaman fayyadamaa ykn haqaa',
    },
  },
  {
    command: 'cancel',
    descriptions: {
      en: 'Cancel your current active bot flow',
      am: 'በሂደት ላይ ያለውን ተግባር ይሰርዙ',
      om: 'Adeemsa ammaa hojiirra jiru haqaa',
    },
  },
  {
    command: 'help',
    descriptions: {
      en: 'Show help and how to use Pairly',
      am: 'እገዛ እና የPairly አጠቃቀም መረጃ ይመልከቱ',
      om: 'Gargaarsaa fi akkaataa itti fayyadama ilaalaa',
    },
  },
];

export interface CommandMenuRegistrationTarget {
  scope: BotCommandScope;
  language_code?: TelegramMenuLanguageCode;
  sourceLanguage: TelegramMenuLanguageCode;
}

export const COMMAND_MENU_TARGETS: readonly CommandMenuRegistrationTarget[] = [
  { scope: { type: 'default' }, sourceLanguage: 'en' },
  { scope: { type: 'default' }, language_code: 'en', sourceLanguage: 'en' },
  { scope: { type: 'default' }, language_code: 'am', sourceLanguage: 'am' },
  { scope: { type: 'default' }, language_code: 'om', sourceLanguage: 'om' },
];

export interface CommandMenuRegistrationResult {
  scope: BotCommandScope;
  languageCode: string;
  commandCount: number;
  registered: boolean;
  errorMessage?: string;
}

/**
 * Builds the Telegram `BotCommand[]` payload for the requested language code.
 */
export function buildTelegramBotCommands(
  language: TelegramMenuLanguageCode,
): BotCommand[] {
  return PAIRLY_BOT_COMMANDS.map((item) => ({
    command: item.command,
    description: item.descriptions[language],
  }));
}

/**
 * Registers the default all-user Telegram command menu and localized
 * English, Amharic, and Afaan Oromo menus using `setMyCommands`.
 */
export async function registerBotCommandMenu(
  bot: Telegraf,
): Promise<CommandMenuRegistrationResult[]> {
  const results: CommandMenuRegistrationResult[] = [];

  for (const target of COMMAND_MENU_TARGETS) {
    const commands = buildTelegramBotCommands(target.sourceLanguage);
    try {
      await bot.telegram.setMyCommands(commands, {
        scope: target.scope,
        ...(target.language_code ? { language_code: target.language_code } : {}),
      });
      results.push({
        scope: target.scope,
        languageCode: target.language_code ?? 'default',
        commandCount: commands.length,
        registered: true,
      });
    } catch (err: unknown) {
      const errorMessage =
        err instanceof Error ? err.message : 'Unknown Telegram API error';
      logger.warn(
        {
          scope: target.scope.type,
          languageCode: target.language_code ?? 'default',
          errorMessage,
        },
        'Failed to register Telegram command menu entry',
      );
      results.push({
        scope: target.scope,
        languageCode: target.language_code ?? 'default',
        commandCount: commands.length,
        registered: false,
        errorMessage,
      });
    }
  }

  const succeededCount = results.filter((entry) => entry.registered).length;
  logger.info(
    {
      totalTargets: results.length,
      succeededCount,
      commandCount: PAIRLY_BOT_COMMANDS.length,
    },
    'Synchronized Telegram bot command menus',
  );

  return results;
}
