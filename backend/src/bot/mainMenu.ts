import { Language } from '@prisma/client';
import { Markup } from 'telegraf';
import { getBotMessages } from './i18n';

export type MainMenuAction =
  | 'NEW_ASSESSMENT'
  | 'MY_INVITATIONS'
  | 'MY_ASSESSMENTS'
  | 'MY_PROFILE'
  | 'CHANGE_LANGUAGE'
  | 'PLANS_AND_PACKAGES'
  | 'HELP'
  | 'SOLO_GAMES'
  | 'PLAY_TOGETHER_SOON';

const SUPPORTED_LANGUAGES: readonly Language[] = [
  Language.ENGLISH,
  Language.AFAN_OROMO,
  Language.AMHARIC,
];

/**
 * Builds the persistent, mobile-friendly Telegram reply keyboard for registered users
 * with localized Assessment and Games sections.
 */
export function buildMainMenuKeyboard(language: Language) {
  const m = getBotMessages(language);
  return Markup.keyboard([
    [m.menuNewAssessment, m.menuMyInvitations],
    [m.menuMyAssessments, m.menuMyProfile],
    [m.menuChangeLanguage, m.menuPlansAndPackages],
    [m.menuHelp],
    [m.menuSoloGames],
    [m.menuPlayTogetherSoon],
  ])
    .resize()
    .persistent();
}

/**
 * Resolves a reply-keyboard button press across English, Afan Oromo, and Amharic
 * to its underlying Pairly menu action so buttons always route to existing handlers
 * even right after a language change.
 */
export function resolveMainMenuAction(text: string): MainMenuAction | null {
  const normalized = text.trim();
  if (!normalized) {
    return null;
  }

  for (const lang of SUPPORTED_LANGUAGES) {
    const m = getBotMessages(lang);
    if (normalized === m.menuNewAssessment) return 'NEW_ASSESSMENT';
    if (normalized === m.menuMyInvitations) return 'MY_INVITATIONS';
    if (normalized === m.menuMyAssessments) return 'MY_ASSESSMENTS';
    if (normalized === m.menuMyProfile) return 'MY_PROFILE';
    if (normalized === m.menuChangeLanguage) return 'CHANGE_LANGUAGE';
    if (normalized === m.menuPlansAndPackages) return 'PLANS_AND_PACKAGES';
    if (normalized === m.menuHelp) return 'HELP';
    if (normalized === m.menuSoloGames) return 'SOLO_GAMES';
    if (normalized === m.menuPlayTogetherSoon) return 'PLAY_TOGETHER_SOON';
  }

  return null;
}
