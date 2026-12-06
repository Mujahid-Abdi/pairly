import {
  AccountStatus,
  ChangeRequestType,
  Gender,
  Language,
  Religion,
} from '@prisma/client';
import { Markup, type Context } from 'telegraf';
import { prisma } from '../database/prisma';
import {
  formatLanguageDisplayName,
  languageSettingsService,
} from '../modules/questions/languageSettings.service';
import { userService } from '../modules/users/user.service';
import { AppError } from '../utils/AppError';
import { getBotMessages, LANGUAGE_BUTTON_LABELS } from './i18n';
import { buildMainMenuKeyboard } from './mainMenu';
import {
  deleteBotSessionState,
  loadBotSessionState,
  saveBotSessionState,
} from './sessionStore';

export type ProfileWizardDraft =
  | { kind: 'EDIT_DISPLAY_NAME'; userId: string; language: Language }
  | { kind: 'REQUEST_DOB'; userId: string; language: Language }
  | {
      kind: 'AI_PROFILE';
      userId: string;
      language: Language;
      step:
        | 'PERSONAL_SUMMARY'
        | 'PERSONALITY_TRAITS'
        | 'VALUES_AND_PRIORITIES'
        | 'RELATIONSHIP_EXPECTATIONS';
      personalSummary?: string;
      personalityTraits?: string;
      valuesAndPriorities?: string;
    };

const FLOW_KIND = 'PROFILE_WIZARD';
const profileDrafts = new Map<string, ProfileWizardDraft>();

export function clearProfileDraft(telegramId: bigint): void {
  profileDrafts.delete(telegramId.toString());
  void deleteBotSessionState(telegramId, FLOW_KIND).catch(() => undefined);
}

async function setProfileDraft(
  telegramId: bigint,
  draft: ProfileWizardDraft,
): Promise<void> {
  profileDrafts.set(telegramId.toString(), draft);
  await saveBotSessionState(telegramId, FLOW_KIND, draft);
}

async function getProfileDraft(
  telegramId: bigint,
): Promise<ProfileWizardDraft | null> {
  const cached = profileDrafts.get(telegramId.toString());
  if (cached) return cached;
  const loaded = await loadBotSessionState<ProfileWizardDraft>(telegramId, FLOW_KIND);
  if (loaded) {
    profileDrafts.set(telegramId.toString(), loaded);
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
      religion: true,
      gender: true,
      accountStatus: true,
    },
  });

  if (!user) {
    await ctx.reply(getBotMessages(Language.ENGLISH).useStartFirst);
    return null;
  }

  if (user.accountStatus !== AccountStatus.ACTIVE) {
    clearProfileDraft(telegramId);
    await ctx.reply(getBotMessages(user.preferredLanguage).accountInactiveNotice);
    return null;
  }

  return user;
}

function localizeReligionLabel(language: Language, religion: Religion): string {
  const messages = getBotMessages(language);
  return religion === Religion.MUSLIM
    ? messages.religionMuslim
    : messages.religionChristian;
}

function localizeGenderLabel(language: Language, gender: Gender): string {
  const messages = getBotMessages(language);
  return gender === Gender.MALE ? messages.genderMale : messages.genderFemale;
}

export async function handleLanguageCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  const activeLanguages = await languageSettingsService.getActiveLanguages();
  await ctx.reply(
    messages.chooseLanguagePrompt,
    Markup.inlineKeyboard(
      activeLanguages.map((lang) => [
        Markup.button.callback(LANGUAGE_BUTTON_LABELS[lang], `lang_set:${lang}`),
      ]),
    ),
  );
}

export async function handleSetLanguagePreferenceAction(
  ctx: Context,
  telegramId: bigint,
  language: Language,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const available = await languageSettingsService.isLanguageAvailable(language);
  if (!available) {
    const messages = getBotMessages(user.preferredLanguage);
    await ctx.reply(
      messages.languageTemporarilyUnavailable(formatLanguageDisplayName(language)),
    );
    return;
  }

  await userService.updateUserProfile(user.id, { preferredLanguage: language });
  const newMessages = getBotMessages(language);
  await ctx.reply(
    newMessages.languageUpdatedNotice(newMessages.languageName),
    buildMainMenuKeyboard(language),
  );
}

export async function handleProfileCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  clearProfileDraft(telegramId);
  const messages = getBotMessages(user.preferredLanguage);
  let aiProfileCompleted = false;
  const profileRepo = (prisma as typeof prisma).userProfile;
  if (profileRepo && typeof profileRepo.findUnique === 'function') {
    const saved = await profileRepo.findUnique({
      where: { userId: user.id },
      select: { isCompleted: true },
    });
    aiProfileCompleted = saved?.isCompleted ?? false;
  }

  const summary = [
    messages.profileSummary({
      displayName: user.displayName,
      languageName: messages.languageName,
      religion: localizeReligionLabel(user.preferredLanguage, user.religion),
      gender: localizeGenderLabel(user.preferredLanguage, user.gender),
    }),
    messages.aiProfileStatusLine(aiProfileCompleted),
  ].join('\n');

  await ctx.reply(
    summary,
    Markup.inlineKeyboard([
      [
        Markup.button.callback(messages.btnEditDisplayName, 'prof:edit_name'),
        Markup.button.callback(messages.btnChangeLanguage, 'prof:lang'),
      ],
      [
        Markup.button.callback(
          messages.btnEditAiProfile,
          'prof:edit_ai_profile',
        ),
      ],
      [
        Markup.button.callback(
          messages.btnRequestReligionChange,
          'prof:req_religion',
        ),
      ],
      [
        Markup.button.callback(messages.btnRequestGenderChange, 'prof:req_gender'),
      ],
      [Markup.button.callback(messages.btnRequestDobChange, 'prof:req_dob')],
    ]),
  );
}

export async function handleProfileAction(
  ctx: Context,
  telegramId: bigint,
  action:
    | 'edit_name'
    | 'edit_ai_profile'
    | 'lang'
    | 'req_religion'
    | 'req_gender'
    | 'req_dob',
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);

  if (action === 'lang') {
    await handleLanguageCommand(ctx, telegramId);
    return;
  }

  if (action === 'edit_ai_profile') {
    await setProfileDraft(telegramId, {
      kind: 'AI_PROFILE',
      userId: user.id,
      language: user.preferredLanguage,
      step: 'PERSONAL_SUMMARY',
    });
    await ctx.reply(messages.askAiPersonalSummary);
    return;
  }

  if (action === 'edit_name') {
    await setProfileDraft(telegramId, {
      kind: 'EDIT_DISPLAY_NAME',
      userId: user.id,
      language: user.preferredLanguage,
    });
    await ctx.reply(messages.askNewDisplayName);
    return;
  }

  if (action === 'req_religion') {
    await ctx.reply(
      messages.askNewReligion,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(
            messages.religionMuslim,
            `prof_rel:${Religion.MUSLIM}`,
          ),
          Markup.button.callback(
            messages.religionChristian,
            `prof_rel:${Religion.CHRISTIAN}`,
          ),
        ],
      ]),
    );
    return;
  }

  if (action === 'req_gender') {
    await ctx.reply(
      messages.askNewGender,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(messages.genderMale, `prof_gen:${Gender.MALE}`),
          Markup.button.callback(
            messages.genderFemale,
            `prof_gen:${Gender.FEMALE}`,
          ),
        ],
      ]),
    );
    return;
  }

  await setProfileDraft(telegramId, {
    kind: 'REQUEST_DOB',
    userId: user.id,
    language: user.preferredLanguage,
  });
  await ctx.reply(messages.askNewBirthDate);
}

export async function handleRequestReligionChangeAction(
  ctx: Context,
  telegramId: bigint,
  religion: Religion,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const req = await userService.createProtectedChangeRequest(user.id, {
      requestType: ChangeRequestType.RELIGION,
      requestedReligion: religion,
    });
    await ctx.reply(messages.changeRequestSubmittedNotice(req.id, req.requestType));
  } catch (err) {
    if (err instanceof AppError) {
      await ctx.reply(err.message);
      return;
    }
    throw err;
  }
}

export async function handleRequestGenderChangeAction(
  ctx: Context,
  telegramId: bigint,
  gender: Gender,
): Promise<void> {
  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) return;

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const req = await userService.createProtectedChangeRequest(user.id, {
      requestType: ChangeRequestType.GENDER,
      requestedGender: gender,
    });
    await ctx.reply(messages.changeRequestSubmittedNotice(req.id, req.requestType));
  } catch (err) {
    if (err instanceof AppError) {
      await ctx.reply(err.message);
      return;
    }
    throw err;
  }
}

export async function handleProfileWizardTextInput(
  ctx: Context,
  telegramId: bigint,
  text: string,
): Promise<boolean> {
  const draft = await getProfileDraft(telegramId);
  if (!draft) {
    return false;
  }

  const user = await loadActiveRegisteredUser(ctx, telegramId);
  if (!user) {
    clearProfileDraft(telegramId);
    return true;
  }

  const messages = getBotMessages(user.preferredLanguage);
  const trimmed = text.trim();

  if (draft.kind === 'EDIT_DISPLAY_NAME') {
    if (trimmed.length < 2 || trimmed.length > 100 || trimmed.startsWith('/')) {
      await ctx.reply(messages.invalidDisplayNamePrompt);
      return true;
    }
    const updated = await userService.updateUserProfile(user.id, {
      displayName: trimmed,
    });
    clearProfileDraft(telegramId);
    await ctx.reply(messages.displayNameUpdatedNotice(updated.displayName));
    return true;
  }

  if (draft.kind === 'AI_PROFILE') {
    if (trimmed.length < 3 || trimmed.length > 1000 || trimmed.startsWith('/')) {
      await ctx.reply(messages.aiProfileInputTooShort);
      return true;
    }

    if (draft.step === 'PERSONAL_SUMMARY') {
      await setProfileDraft(telegramId, {
        ...draft,
        step: 'PERSONALITY_TRAITS',
        personalSummary: trimmed,
      });
      await ctx.reply(messages.askAiPersonalityTraits);
      return true;
    }

    if (draft.step === 'PERSONALITY_TRAITS') {
      await setProfileDraft(telegramId, {
        ...draft,
        step: 'VALUES_AND_PRIORITIES',
        personalityTraits: trimmed,
      });
      await ctx.reply(messages.askAiValuesAndPriorities);
      return true;
    }

    if (draft.step === 'VALUES_AND_PRIORITIES') {
      await setProfileDraft(telegramId, {
        ...draft,
        step: 'RELATIONSHIP_EXPECTATIONS',
        valuesAndPriorities: trimmed,
      });
      await ctx.reply(messages.askAiRelationshipExpectations);
      return true;
    }

    await userService.upsertSavedAiProfile(user.id, {
      personalSummary: draft.personalSummary ?? trimmed,
      personalityTraits: draft.personalityTraits ?? trimmed,
      valuesAndPriorities: draft.valuesAndPriorities ?? trimmed,
      relationshipExpectations: trimmed,
    });
    clearProfileDraft(telegramId);
    await ctx.reply(messages.aiProfileSavedNotice);
    return true;
  }

  try {
    const req = await userService.createProtectedChangeRequest(user.id, {
      requestType: ChangeRequestType.DATE_OF_BIRTH,
      requestedDateOfBirth: trimmed,
    });
    clearProfileDraft(telegramId);
    await ctx.reply(messages.changeRequestSubmittedNotice(req.id, req.requestType));
  } catch (err) {
    if (err instanceof AppError) {
      await ctx.reply(err.message);
      return true;
    }
    throw err;
  }

  return true;
}
