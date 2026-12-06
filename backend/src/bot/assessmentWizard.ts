import {
  AccountStatus,
  AssessmentGenerationMode,
  AssessmentType,
  Language,
} from '@prisma/client';
import { Markup, type Context } from 'telegraf';
import { assessmentService } from '../modules/assessments/assessment.service';
import { assessmentSettingsService } from '../modules/assessments/assessment.settings.service';
import type { CreateCustomQuestionInput } from '../modules/assessments/assessment.types';
import { questionService } from '../modules/questions/question.service';
import { AppError } from '../utils/AppError';
import { getBotMessages } from './i18n';
import { registrationService } from './registration.service';
import {
  deleteBotSessionState,
  loadBotSessionState,
  saveBotSessionState,
} from './sessionStore';

export type WizardStep =
  | 'PARTNER_USERNAME'
  | 'QUANTITY'
  | 'CATEGORIES'
  | 'CUSTOM_OR_CONFIRM'
  | 'ASSESSMENT_CUSTOM_INSTRUCTIONS'
  | 'CUSTOM_QUESTION_TEXT'
  | 'CUSTOM_QUESTION_TRANSLATION'
  | 'CUSTOM_QUESTION_OPTIONS'
  | 'CUSTOM_OPTION_TRANSLATIONS'
  | 'TEMPLATE_NAME'
  | 'TEMPLATE_QUESTION_TRANSLATION'
  | 'TEMPLATE_OPTION_TRANSLATIONS';

export interface AssessmentDraftState {
  creatorUserId: string;
  creatorLanguage: Language;
  step: WizardStep;
  assessmentType?: AssessmentType;
  generationMode?: AssessmentGenerationMode;
  categoryIds?: string[];
  customInstructions?: string;
  isOpenShareableLink?: boolean;
  partnerUserId?: string;
  partnerLanguage?: Language;
  questionCount?: number;
  customQuestions: CreateCustomQuestionInput[];
  pendingQuestionText?: string;
  pendingQuestionTranslation?: string;
  pendingOptions?: string[];
  templateId?: string;
  templateTranslationCursor?: number;
}

const WIZARD_FLOW_KIND = 'ASSESSMENT_WIZARD';
const draftsByTelegramId = new Map<bigint, AssessmentDraftState>();

export function clearAssessmentDraft(telegramId: bigint): void {
  draftsByTelegramId.delete(telegramId);
  void deleteBotSessionState(telegramId, WIZARD_FLOW_KIND).catch(() => undefined);
}

export function getAssessmentDraft(
  telegramId: bigint,
): AssessmentDraftState | undefined {
  return draftsByTelegramId.get(telegramId);
}

async function setAssessmentDraft(
  telegramId: bigint,
  draft: AssessmentDraftState,
): Promise<void> {
  draftsByTelegramId.set(telegramId, draft);
  await saveBotSessionState(telegramId, WIZARD_FLOW_KIND, draft);
}

async function getOrLoadAssessmentDraft(
  telegramId: bigint,
): Promise<AssessmentDraftState | undefined> {
  const cached = draftsByTelegramId.get(telegramId);
  if (cached) return cached;
  const loaded = await loadBotSessionState<AssessmentDraftState>(
    telegramId,
    WIZARD_FLOW_KIND,
  );
  if (loaded) {
    draftsByTelegramId.set(telegramId, loaded);
    return loaded;
  }
  return undefined;
}

function buildQuantityKeyboard(quantities: number[], language: Language) {
  const messages = getBotMessages(language);
  const rows = quantities.map((count) => [
    Markup.button.callback(String(count), `qty:${count}`),
  ]);
  rows.push([Markup.button.callback(messages.btnCancel, 'asmt:cancel')]);
  return Markup.inlineKeyboard(rows);
}

function buildCustomOrConfirmKeyboard(
  draft: AssessmentDraftState,
  maxCustom: number,
) {
  const messages = getBotMessages(draft.creatorLanguage);
  const mode = draft.generationMode ?? AssessmentGenerationMode.PREGENERATED;
  const selectedType = draft.assessmentType ?? AssessmentType.PARTNERS;
  const selectedCatsCount = draft.categoryIds?.length ?? 0;

  const rows = [
    [
      Markup.button.callback(
        `${mode === AssessmentGenerationMode.PREGENERATED ? '✓ ' : ''}${messages.btnModePregenerated}`,
        `asmt_mode:${AssessmentGenerationMode.PREGENERATED}`,
      ),
      Markup.button.callback(
        `${mode === AssessmentGenerationMode.PERSONALIZED_AI ? '✓ ' : ''}${messages.btnModePersonalizedAi}`,
        `asmt_mode:${AssessmentGenerationMode.PERSONALIZED_AI}`,
      ),
    ],
    [
      Markup.button.callback(
        `${messages.btnSelectCategories} (${selectedCatsCount})`,
        'asmt:select_categories',
      ),
    ],
    [
      Markup.button.callback(
        `${selectedType === AssessmentType.PARTNERS ? '✓ ' : ''}${messages.btnTypePartners}`,
        `asmt_type:${AssessmentType.PARTNERS}`,
      ),
      Markup.button.callback(
        `${selectedType === AssessmentType.GIRLFRIEND_BOYFRIEND ? '✓ ' : ''}${messages.btnTypeGirlfriendBoyfriend}`,
        `asmt_type:${AssessmentType.GIRLFRIEND_BOYFRIEND}`,
      ),
    ],
    [
      Markup.button.callback(
        `${selectedType === AssessmentType.GETTING_TO_KNOW_EACH_OTHER ? '✓ ' : ''}${messages.btnTypeGettingToKnow}`,
        `asmt_type:${AssessmentType.GETTING_TO_KNOW_EACH_OTHER}`,
      ),
    ],
    [
      Markup.button.callback(messages.btnAddAssessmentNotes, 'asmt:add_notes'),
    ],
  ];

  if (!draft.templateId && draft.customQuestions.length < maxCustom) {
    rows.push([
      Markup.button.callback(messages.btnAddCustomQuestion, 'asmt:add_custom'),
    ]);
  }

  if (!draft.templateId && draft.customQuestions.length > 0) {
    rows.push([
      Markup.button.callback(
        messages.btnSaveTemplateAndCreate,
        'asmt:save_tpl_create',
      ),
    ]);
  }

  rows.push([
    Markup.button.callback(messages.btnCreateAssessment, 'asmt:confirm'),
  ]);
  rows.push([Markup.button.callback(messages.btnCancel, 'asmt:cancel')]);

  return Markup.inlineKeyboard(rows);
}

async function requireRegisteredUser(ctx: Context, telegramId: bigint) {
  const state = await registrationService.getState(telegramId);
  if (state.kind !== 'REGISTERED') {
    const lang =
      state.kind === 'IN_PROGRESS' && state.progress.preferredLanguage
        ? state.progress.preferredLanguage
        : ('ENGLISH' as Language);
    await ctx.reply(getBotMessages(lang).useStartFirst);
    return null;
  }
  if (state.user.accountStatus !== AccountStatus.ACTIVE) {
    clearAssessmentDraft(telegramId);
    await ctx.reply(getBotMessages(state.user.preferredLanguage).accountInactiveNotice);
    return null;
  }
  return state.user;
}

function mapPartnerErrorMessage(err: unknown, language: Language): string {
  const messages = getBotMessages(language);
  if (!(err instanceof AppError)) {
    return messages.genericError;
  }

  const lower = err.message.toLowerCase();
  if (err.statusCode === 404 || lower.includes('no registered user')) {
    return messages.partnerNotFound;
  }
  if (lower.includes('distinct')) {
    return messages.partnerSameUser;
  }
  if (lower.includes('same-gender') || lower.includes('male-female')) {
    return messages.partnerSameGender;
  }
  if (lower.includes('block')) {
    return messages.partnerBlocked;
  }
  if (lower.includes('18') || lower.includes('not active')) {
    return messages.partnerUnderAgeOrInactive;
  }

  return err.message;
}

async function showQuantityStep(
  ctx: Context,
  draft: AssessmentDraftState,
): Promise<void> {
  const messages = getBotMessages(draft.creatorLanguage);
  let quantities: number[];
  try {
    quantities = await assessmentSettingsService.getEnabledQuestionQuantities();
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 503) {
      clearAssessmentDraft(BigInt(ctx.from!.id));
      await ctx.reply(messages.quantityConfigUnavailable);
      return;
    }
    throw err;
  }

  draft.step = 'QUANTITY';
  if (ctx.from?.id) {
    await setAssessmentDraft(BigInt(ctx.from.id), draft);
  }
  await ctx.reply(
    messages.askQuestionQuantity,
    buildQuantityKeyboard(quantities, draft.creatorLanguage),
  );
}

function findNextMissingTemplateTranslationIndex(
  customQuestions: CreateCustomQuestionInput[],
  partnerLanguage: Language,
): number {
  for (let i = 0; i < customQuestions.length; i += 1) {
    const cq = customQuestions[i]!;
    if (cq.sourceLanguage === partnerLanguage) {
      continue;
    }
    const hasQ = Boolean(
      cq.translations?.some(
        (tr) => tr.language === partnerLanguage && tr.text.trim().length > 0,
      ),
    );
    const hasAllOpts = cq.options.every((opt) =>
      Boolean(
        opt.translations?.some(
          (tr) => tr.language === partnerLanguage && tr.label.trim().length > 0,
        ),
      ),
    );
    if (!hasQ || !hasAllOpts) {
      return i;
    }
  }
  return -1;
}

function formatCategoryLabel(
  category: { nameEn: string; nameOm: string; nameAm: string },
  language: Language,
): string {
  if (language === Language.AFAN_OROMO) return category.nameOm;
  if (language === Language.AMHARIC) return category.nameAm;
  return category.nameEn;
}

async function showCategorySelectionStep(
  ctx: Context,
  draft: AssessmentDraftState,
): Promise<void> {
  const messages = getBotMessages(draft.creatorLanguage);
  const categories = await questionService.listCategories(false);
  if (categories.length === 0) {
    await ctx.reply(messages.noActiveCategoriesNotice);
    await showCustomOrConfirmStep(ctx, draft);
    return;
  }

  draft.step = 'CATEGORIES';
  const selectedSet = new Set(draft.categoryIds ?? []);
  if (ctx.from?.id) {
    await setAssessmentDraft(BigInt(ctx.from.id), draft);
  }

  const rows = categories.map((cat) => [
    Markup.button.callback(
      `${selectedSet.has(cat.id) ? '✓ ' : ''}${formatCategoryLabel(cat, draft.creatorLanguage)}`,
      `asmt_cat:${cat.id}`,
    ),
  ]);
  rows.push([
    Markup.button.callback(messages.btnCategoriesDone, 'asmt:cat_done'),
  ]);
  rows.push([Markup.button.callback(messages.btnCancel, 'asmt:cancel')]);

  await ctx.reply(
    messages.askSelectCategories(selectedSet.size),
    Markup.inlineKeyboard(rows),
  );
}

async function showCustomOrConfirmStep(
  ctx: Context,
  draft: AssessmentDraftState,
): Promise<void> {
  const messages = getBotMessages(draft.creatorLanguage);
  if (draft.templateId && draft.partnerLanguage) {
    const missingIdx = findNextMissingTemplateTranslationIndex(
      draft.customQuestions,
      draft.partnerLanguage,
    );
    if (missingIdx >= 0) {
      draft.templateTranslationCursor = missingIdx;
      draft.step = 'TEMPLATE_QUESTION_TRANSLATION';
      const targetLangName = getBotMessages(draft.partnerLanguage).languageName;
      await ctx.reply(messages.templateMissingTranslationNotice(targetLangName));
      await ctx.reply(
        messages.askCustomQuestionTranslation(missingIdx + 1, targetLangName),
      );
      return;
    }
  }

  const maxCustom = await assessmentSettingsService.getMaxCustomQuestions();
  draft.step = 'CUSTOM_OR_CONFIRM';
  if (ctx.from?.id) {
    await setAssessmentDraft(BigInt(ctx.from.id), draft);
  }

  await ctx.reply(
    messages.askCustomOrConfirm(
      draft.questionCount ?? 0,
      draft.customQuestions.length,
    ),
    buildCustomOrConfirmKeyboard(draft, maxCustom),
  );
}

function mapTranslationErrorMessage(err: AppError, creatorLanguage: Language): string {
  const messages = getBotMessages(creatorLanguage);
  const details = err.details as
    | {
        target?: string;
        slotNumber?: number;
        optionDisplayOrder?: number;
        missingLanguage?: Language;
      }
    | undefined;

  if (details?.missingLanguage && details.slotNumber !== undefined) {
    const langName = getBotMessages(details.missingLanguage).languageName;
    if (details.target === 'CUSTOM_QUESTION') {
      return messages.missingCustomQuestionTranslation(details.slotNumber, langName);
    }
    if (
      details.target === 'CUSTOM_ANSWER_OPTION' &&
      details.optionDisplayOrder !== undefined
    ) {
      return messages.missingCustomOptionTranslation(
        details.slotNumber,
        details.optionDisplayOrder,
        langName,
      );
    }
  }

  const code = (err.details as { code?: string } | undefined)?.code;
  if (code === 'CREATOR_PROFILE_INCOMPLETE') {
    return messages.creatorProfileIncompleteNotice;
  }
  if (code === 'PARTNER_PROFILE_INCOMPLETE') {
    return messages.partnerProfileIncompleteNotice;
  }
  if (
    code === 'AI_GENERATION_DISABLED' ||
    code === 'OPENROUTER_API_KEY_MISSING'
  ) {
    return messages.personalizedAiUnavailableNotice;
  }
  if (code === 'PERSONALIZED_QUESTION_NOT_APPROVED') {
    return messages.personalizedModerationBlockedNotice;
  }

  return err.message;
}

async function finalizeAssessmentCreation(
  ctx: Context,
  telegramId: bigint,
  draft: AssessmentDraftState,
  saveAsTemplateName?: string,
): Promise<void> {
  const messages = getBotMessages(draft.creatorLanguage);
  if ((!draft.partnerUserId && !draft.isOpenShareableLink) || !draft.questionCount) {
    clearAssessmentDraft(telegramId);
    await ctx.reply(messages.genericError);
    return;
  }

  const generationMode =
    draft.generationMode ?? AssessmentGenerationMode.PREGENERATED;
  const selectedCategoryIds =
    draft.categoryIds && draft.categoryIds.length > 0
      ? draft.categoryIds
      : undefined;

  let assessment;
  try {
    assessment = draft.templateId
      ? await assessmentService.createAssessmentFromTemplate({
          ownerUserId: draft.creatorUserId,
          templateId: draft.templateId,
          ...(draft.partnerUserId ? { partnerUserId: draft.partnerUserId } : {}),
          ...(draft.assessmentType ? { assessmentType: draft.assessmentType } : {}),
          generationMode,
          ...(selectedCategoryIds ? { categoryIds: selectedCategoryIds } : {}),
          ...(draft.customInstructions
            ? { customInstructions: draft.customInstructions }
            : {}),
          questionCount: draft.questionCount,
          customQuestionsOverride: draft.customQuestions,
        })
      : await assessmentService.createAssessment({
          creatorUserId: draft.creatorUserId,
          ...(draft.partnerUserId ? { partnerUserId: draft.partnerUserId } : {}),
          ...(draft.assessmentType ? { assessmentType: draft.assessmentType } : {}),
          generationMode,
          ...(selectedCategoryIds ? { categoryIds: selectedCategoryIds } : {}),
          ...(draft.customInstructions
            ? { customInstructions: draft.customInstructions }
            : {}),
          questionCount: draft.questionCount,
          customQuestions: draft.customQuestions,
          saveAsTemplateName,
        });
  } catch (err) {
    if (
      err instanceof AppError &&
      (err.statusCode === 400 ||
        err.statusCode === 409 ||
        err.statusCode === 502 ||
        err.statusCode === 503)
    ) {
      clearAssessmentDraft(telegramId);
      await ctx.reply(mapTranslationErrorMessage(err, draft.creatorLanguage));
      return;
    }
    throw err;
  }

  clearAssessmentDraft(telegramId);
  const customQuestions = assessment.questions.filter(
    (q) => q.sourceType === 'CUSTOM',
  );
  const customCount = customQuestions.length;
  const hasPendingModeration = customQuestions.some(
    (q) => q.customModerationStatus === 'PENDING',
  );

  if (hasPendingModeration) {
    await ctx.reply(
      messages.assessmentCreatedPendingModeration(
        assessment.id,
        assessment.questionCount,
        customCount,
      ),
    );
    return;
  }

  const actionRows = [
    ...(draft.partnerUserId
      ? [
          [
            Markup.button.callback(
              messages.btnRegenerateQuestions,
              `asmt_regen:${assessment.id}`,
            ),
          ],
          [
            Markup.button.callback(
              messages.btnSendUsernameInvitation,
              `inv_send_user:${assessment.id}`,
            ),
          ],
        ]
      : []),
    [
      Markup.button.callback(
        messages.btnCreateShareableLink,
        `inv_send_link:${assessment.id}`,
      ),
    ],
  ];

  await ctx.reply(
    messages.assessmentCreatedSummary(
      assessment.id,
      assessment.questionCount,
      customCount,
    ),
    Markup.inlineKeyboard(actionRows),
  );
}

/**
 * Regenerates questions for an eligible DRAFT assessment without duplicating
 * assessments, altering settings/allowances, or losing the active invitation UI.
 */
export async function handleRegenerateAssessmentAction(
  ctx: Context,
  telegramId: bigint,
  assessmentId: string,
): Promise<void> {
  const user = await requireRegisteredUser(ctx, telegramId);
  if (!user) {
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  try {
    const refreshed = await assessmentService.regenerateAssessmentQuestions(
      assessmentId,
      user.id,
    );

    const previewLines = refreshed.questions
      .filter((q) => q.sourceType !== 'CUSTOM')
      .slice(0, 5)
      .map((q) => {
        const snap = q.questionTranslationsSnapshot as Record<
          string,
          { text?: string }
        >;
        return (
          snap[user.preferredLanguage]?.text ??
          snap[Language.ENGLISH]?.text ??
          'Question ready'
        );
      });

    const hasBoundPartner = refreshed.participants.some(
      (p) => p.role === 'INVITED',
    );
    const buttons = [
      [
        Markup.button.callback(
          messages.btnRegenerateQuestions,
          `asmt_regen:${refreshed.id}`,
        ),
      ],
      ...(hasBoundPartner
        ? [
            [
              Markup.button.callback(
                messages.btnSendUsernameInvitation,
                `inv_send_user:${refreshed.id}`,
              ),
            ],
          ]
        : []),
      [
        Markup.button.callback(
          messages.btnCreateShareableLink,
          `inv_send_link:${refreshed.id}`,
        ),
      ],
    ];

    await ctx.reply(
      messages.questionsRegeneratedSummary(
        refreshed.questionCount,
        previewLines,
      ),
      Markup.inlineKeyboard(buttons),
    );
  } catch (err) {
    if (
      err instanceof AppError &&
      (err.statusCode === 400 ||
        err.statusCode === 403 ||
        err.statusCode === 404 ||
        err.statusCode === 409 ||
        err.statusCode === 502 ||
        err.statusCode === 503)
    ) {
      await ctx.reply(mapTranslationErrorMessage(err, user.preferredLanguage));
      return;
    }
    throw err;
  }
}

export async function handleNewAssessmentCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await requireRegisteredUser(ctx, telegramId);
  if (!user) {
    return;
  }

  // Ensure quantity configuration exists before starting the wizard
  const messages = getBotMessages(user.preferredLanguage);
  try {
    await assessmentSettingsService.getEnabledQuestionQuantities();
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 503) {
      await ctx.reply(messages.quantityConfigUnavailable);
      return;
    }
    throw err;
  }

  await setAssessmentDraft(telegramId, {
    creatorUserId: user.id,
    creatorLanguage: user.preferredLanguage,
    assessmentType: AssessmentType.PARTNERS,
    generationMode: AssessmentGenerationMode.PREGENERATED,
    categoryIds: [],
    step: 'PARTNER_USERNAME',
    customQuestions: [],
  });

  await ctx.reply(
    messages.askPartnerUsername,
    Markup.inlineKeyboard([
      [
        Markup.button.callback(
          messages.btnCreateShareableLink,
          'asmt:open_link',
        ),
      ],
      [Markup.button.callback(messages.btnCancel, 'asmt:cancel')],
    ]),
  );
}

export async function handleOpenShareableLinkAction(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  if (!draft || draft.step !== 'PARTNER_USERNAME') {
    const user = await requireRegisteredUser(ctx, telegramId);
    if (user) {
      await ctx.reply(
        getBotMessages(user.preferredLanguage).unexpectedMessageWhenRegistered,
      );
    }
    return;
  }

  draft.isOpenShareableLink = true;
  draft.partnerUserId = undefined;
  draft.partnerLanguage = undefined;
  await showQuantityStep(ctx, draft);
}

export async function handleTemplatesCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const user = await requireRegisteredUser(ctx, telegramId);
  if (!user) {
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  const templates = await assessmentService.listTemplatesByOwner(user.id);

  if (templates.length === 0) {
    await ctx.reply(messages.noSavedTemplates);
    return;
  }

  await ctx.reply(messages.savedTemplatesHeader);
  for (const tpl of templates) {
    await ctx.reply(
      `${tpl.name} (${tpl.customQuestions.length} custom questions)`,
      Markup.inlineKeyboard([
        [
          Markup.button.callback(messages.btnUseTemplate, `tpl_use:${tpl.id}`),
          Markup.button.callback(messages.btnDeleteTemplate, `tpl_del:${tpl.id}`),
        ],
      ]),
    );
  }
}

export async function handleCancelWizardCommand(
  ctx: Context,
  telegramId: bigint,
): Promise<void> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  clearAssessmentDraft(telegramId);

  const user = await requireRegisteredUser(ctx, telegramId);
  const lang = draft?.creatorLanguage ?? user?.preferredLanguage ?? 'ENGLISH';
  await ctx.reply(getBotMessages(lang).assessmentCreationCancelled);
}

export async function handleUseTemplateAction(
  ctx: Context,
  telegramId: bigint,
  templateId: string,
): Promise<void> {
  const user = await requireRegisteredUser(ctx, telegramId);
  if (!user) {
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  let template;
  try {
    template = await assessmentService.getTemplateById(user.id, templateId);
  } catch (err) {
    if (err instanceof AppError && (err.statusCode === 403 || err.statusCode === 404)) {
      await ctx.reply(messages.templateNotFoundOrForbidden);
      return;
    }
    throw err;
  }

  await setAssessmentDraft(telegramId, {
    creatorUserId: user.id,
    creatorLanguage: user.preferredLanguage,
    step: 'PARTNER_USERNAME',
    templateId: template.id,
    customQuestions: template.customQuestions.map((tcq) => {
      const qTranslations: Array<{ language: Language; text: string }> = [];
      if (
        tcq.translationsSnapshot &&
        typeof tcq.translationsSnapshot === 'object' &&
        !Array.isArray(tcq.translationsSnapshot)
      ) {
        for (const [langKey, entry] of Object.entries(
          tcq.translationsSnapshot as Record<string, unknown>,
        )) {
          if (
            entry &&
            typeof entry === 'object' &&
            typeof (entry as { text?: unknown }).text === 'string'
          ) {
            qTranslations.push({
              language: langKey as Language,
              text: (entry as { text: string }).text,
            });
          }
        }
      }

      const rawOptions = Array.isArray(tcq.optionsSnapshot)
        ? (tcq.optionsSnapshot as Array<{
            displayOrder: number;
            optionText: string;
            translations?: Record<string, { label?: unknown }>;
          }>)
        : [];

      return {
        ...(tcq.sourceLanguage ? { sourceLanguage: tcq.sourceLanguage } : {}),
        questionText: tcq.questionText,
        ...(qTranslations.length > 0 ? { translations: qTranslations } : {}),
        options: rawOptions.map((opt) => {
          const optTranslations: Array<{ language: Language; label: string }> = [];
          if (opt.translations && typeof opt.translations === 'object') {
            for (const [langKey, entry] of Object.entries(opt.translations)) {
              if (
                entry &&
                typeof entry === 'object' &&
                typeof entry.label === 'string'
              ) {
                optTranslations.push({
                  language: langKey as Language,
                  label: entry.label,
                });
              }
            }
          }
          return {
            displayOrder: opt.displayOrder,
            optionText: opt.optionText,
            ...(optTranslations.length > 0
              ? { translations: optTranslations }
              : {}),
          };
        }),
      };
    }),
  });

  await ctx.reply(
    messages.askPartnerUsername,
    Markup.inlineKeyboard([
      [
        Markup.button.callback(
          messages.btnCreateShareableLink,
          'asmt:open_link',
        ),
      ],
      [Markup.button.callback(messages.btnCancel, 'asmt:cancel')],
    ]),
  );
}

export async function handleDeleteTemplateAction(
  ctx: Context,
  telegramId: bigint,
  templateId: string,
): Promise<void> {
  const user = await requireRegisteredUser(ctx, telegramId);
  if (!user) {
    return;
  }

  const messages = getBotMessages(user.preferredLanguage);
  try {
    await assessmentService.deleteTemplate(user.id, templateId);
    await ctx.reply(messages.templateDeleted);
  } catch (err) {
    if (err instanceof AppError && (err.statusCode === 403 || err.statusCode === 404)) {
      await ctx.reply(messages.templateNotFoundOrForbidden);
      return;
    }
    throw err;
  }
}

export async function handleQuantitySelection(
  ctx: Context,
  telegramId: bigint,
  count: number,
): Promise<void> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  if (!draft || draft.step !== 'QUANTITY') {
    const user = await requireRegisteredUser(ctx, telegramId);
    if (user) {
      await ctx.reply(
        getBotMessages(user.preferredLanguage).unexpectedMessageWhenRegistered,
      );
    }
    return;
  }

  const enabled = await assessmentSettingsService.getEnabledQuestionQuantities();
  if (!enabled.includes(count)) {
    await showQuantityStep(ctx, draft);
    return;
  }

  draft.questionCount = count;
  await showCustomOrConfirmStep(ctx, draft);
}

export async function handleSetAssessmentTypeAction(
  ctx: Context,
  telegramId: bigint,
  assessmentType: AssessmentType,
): Promise<void> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  if (!draft) {
    const user = await requireRegisteredUser(ctx, telegramId);
    if (user) {
      await ctx.reply(
        getBotMessages(user.preferredLanguage).unexpectedMessageWhenRegistered,
      );
    }
    return;
  }

  draft.assessmentType = assessmentType;
  await setAssessmentDraft(telegramId, draft);
  const messages = getBotMessages(draft.creatorLanguage);
  await ctx.reply(messages.assessmentTypeLabel(assessmentType));
  await showCustomOrConfirmStep(ctx, draft);
}

export async function handleSetGenerationModeAction(
  ctx: Context,
  telegramId: bigint,
  mode: AssessmentGenerationMode,
): Promise<void> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  if (!draft) {
    const user = await requireRegisteredUser(ctx, telegramId);
    if (user) {
      await ctx.reply(
        getBotMessages(user.preferredLanguage).unexpectedMessageWhenRegistered,
      );
    }
    return;
  }

  draft.generationMode = mode;
  await setAssessmentDraft(telegramId, draft);
  const messages = getBotMessages(draft.creatorLanguage);
  await ctx.reply(messages.generationModeSelectedNotice(mode));

  if (
    mode === AssessmentGenerationMode.PERSONALIZED_AI &&
    (!draft.categoryIds || draft.categoryIds.length === 0)
  ) {
    await showCategorySelectionStep(ctx, draft);
    return;
  }

  await showCustomOrConfirmStep(ctx, draft);
}

export async function handleToggleCategoryAction(
  ctx: Context,
  telegramId: bigint,
  categoryId: string,
): Promise<void> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  if (!draft) {
    const user = await requireRegisteredUser(ctx, telegramId);
    if (user) {
      await ctx.reply(
        getBotMessages(user.preferredLanguage).unexpectedMessageWhenRegistered,
      );
    }
    return;
  }

  const current = new Set(draft.categoryIds ?? []);
  if (current.has(categoryId)) {
    current.delete(categoryId);
  } else {
    current.add(categoryId);
  }
  draft.categoryIds = Array.from(current);
  await setAssessmentDraft(telegramId, draft);
  await showCategorySelectionStep(ctx, draft);
}

export async function handleWizardAction(
  ctx: Context,
  telegramId: bigint,
  action:
    | 'add_custom'
    | 'add_notes'
    | 'select_categories'
    | 'cat_done'
    | 'save_tpl_create'
    | 'confirm'
    | 'cancel',
): Promise<void> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  if (!draft) {
    const user = await requireRegisteredUser(ctx, telegramId);
    if (user) {
      await ctx.reply(
        getBotMessages(user.preferredLanguage).unexpectedMessageWhenRegistered,
      );
    }
    return;
  }

  const messages = getBotMessages(draft.creatorLanguage);

  if (action === 'cancel') {
    clearAssessmentDraft(telegramId);
    await ctx.reply(messages.assessmentCreationCancelled);
    return;
  }

  if (action === 'select_categories') {
    await showCategorySelectionStep(ctx, draft);
    return;
  }

  if (action === 'cat_done') {
    if (
      draft.generationMode === AssessmentGenerationMode.PERSONALIZED_AI &&
      (!draft.categoryIds || draft.categoryIds.length === 0)
    ) {
      await showCategorySelectionStep(ctx, draft);
      return;
    }
    await showCustomOrConfirmStep(ctx, draft);
    return;
  }

  if (action === 'add_notes') {
    draft.step = 'ASSESSMENT_CUSTOM_INSTRUCTIONS';
    await setAssessmentDraft(telegramId, draft);
    await ctx.reply(messages.askAssessmentNotesPrompt);
    return;
  }

  if (action === 'add_custom') {
    const maxCustom = await assessmentSettingsService.getMaxCustomQuestions();
    if (draft.customQuestions.length >= maxCustom || draft.templateId) {
      await showCustomOrConfirmStep(ctx, draft);
      return;
    }
    draft.step = 'CUSTOM_QUESTION_TEXT';
    await setAssessmentDraft(telegramId, draft);
    await ctx.reply(messages.askCustomQuestionText(draft.customQuestions.length + 1));
    return;
  }

  if (action === 'save_tpl_create') {
    if (draft.customQuestions.length === 0 || draft.templateId) {
      await showCustomOrConfirmStep(ctx, draft);
      return;
    }
    draft.step = 'TEMPLATE_NAME';
    await setAssessmentDraft(telegramId, draft);
    await ctx.reply(messages.askTemplateName);
    return;
  }

  if (action === 'confirm') {
    if (
      draft.generationMode === AssessmentGenerationMode.PERSONALIZED_AI &&
      (!draft.categoryIds || draft.categoryIds.length === 0)
    ) {
      await showCategorySelectionStep(ctx, draft);
      return;
    }
    await finalizeAssessmentCreation(ctx, telegramId, draft);
  }
}

export async function handleWizardTextInput(
  ctx: Context,
  telegramId: bigint,
  text: string,
): Promise<boolean> {
  const draft = await getOrLoadAssessmentDraft(telegramId);
  if (!draft) {
    return false;
  }

  const messages = getBotMessages(draft.creatorLanguage);
  const trimmed = text.trim();

  if (draft.step === 'PARTNER_USERNAME') {
    try {
      const partner = await assessmentService.resolvePartnerByTelegramUsername(
        draft.creatorUserId,
        trimmed,
      );
      draft.partnerUserId = partner.id;
      draft.partnerLanguage = partner.preferredLanguage;
      await showQuantityStep(ctx, draft);
    } catch (err) {
      await ctx.reply(mapPartnerErrorMessage(err, draft.creatorLanguage));
    }
    return true;
  }

  if (draft.step === 'ASSESSMENT_CUSTOM_INSTRUCTIONS') {
    if (trimmed.length === 0 || trimmed.length > 1000 || trimmed.startsWith('/')) {
      await ctx.reply(messages.askAssessmentNotesPrompt);
      return true;
    }
    draft.customInstructions = trimmed;
    await ctx.reply(messages.assessmentNotesSavedNotice);
    await showCustomOrConfirmStep(ctx, draft);
    return true;
  }

  if (draft.step === 'CUSTOM_QUESTION_TEXT') {
    if (trimmed.length === 0 || trimmed.length > 2000) {
      await ctx.reply(
        messages.askCustomQuestionText(draft.customQuestions.length + 1),
      );
      return true;
    }
    draft.pendingQuestionText = trimmed;
    draft.pendingQuestionTranslation = undefined;

    if (draft.partnerLanguage && draft.partnerLanguage !== draft.creatorLanguage) {
      draft.step = 'CUSTOM_QUESTION_TRANSLATION';
      const targetLangName = getBotMessages(draft.partnerLanguage).languageName;
      await ctx.reply(
        messages.askCustomQuestionTranslation(
          draft.customQuestions.length + 1,
          targetLangName,
        ),
      );
      return true;
    }

    draft.step = 'CUSTOM_QUESTION_OPTIONS';
    await ctx.reply(messages.askCustomQuestionOptions);
    return true;
  }

  if (draft.step === 'CUSTOM_QUESTION_TRANSLATION') {
    if (trimmed.length === 0 || trimmed.length > 2000) {
      const targetLangName = draft.partnerLanguage
        ? getBotMessages(draft.partnerLanguage).languageName
        : '';
      await ctx.reply(
        messages.askCustomQuestionTranslation(
          draft.customQuestions.length + 1,
          targetLangName,
        ),
      );
      return true;
    }
    draft.pendingQuestionTranslation = trimmed;
    draft.step = 'CUSTOM_QUESTION_OPTIONS';
    await ctx.reply(messages.askCustomQuestionOptions);
    return true;
  }

  if (draft.step === 'CUSTOM_QUESTION_OPTIONS') {
    const parts = trimmed
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (parts.length < 2 || parts.length > 10 || !draft.pendingQuestionText) {
      await ctx.reply(messages.invalidCustomQuestionOptions);
      return true;
    }

    if (draft.partnerLanguage && draft.partnerLanguage !== draft.creatorLanguage) {
      draft.pendingOptions = parts;
      draft.step = 'CUSTOM_OPTION_TRANSLATIONS';
      const targetLangName = getBotMessages(draft.partnerLanguage).languageName;
      await ctx.reply(
        messages.askCustomOptionTranslations(parts.length, targetLangName),
      );
      return true;
    }

    draft.customQuestions.push({
      sourceLanguage: draft.creatorLanguage,
      questionText: draft.pendingQuestionText,
      options: parts.map((optionText, idx) => ({
        optionText,
        displayOrder: idx + 1,
      })),
    });
    draft.pendingQuestionText = undefined;
    draft.pendingQuestionTranslation = undefined;
    draft.pendingOptions = undefined;
    await showCustomOrConfirmStep(ctx, draft);
    return true;
  }

  if (draft.step === 'CUSTOM_OPTION_TRANSLATIONS') {
    const expectedCount = draft.pendingOptions?.length ?? 0;
    const translatedParts = trimmed
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (
      !draft.pendingQuestionText ||
      !draft.pendingQuestionTranslation ||
      !draft.pendingOptions ||
      !draft.partnerLanguage ||
      translatedParts.length !== expectedCount
    ) {
      await ctx.reply(messages.invalidCustomOptionTranslationCount(expectedCount));
      return true;
    }

    const partnerLang = draft.partnerLanguage;
    draft.customQuestions.push({
      sourceLanguage: draft.creatorLanguage,
      questionText: draft.pendingQuestionText,
      translations: [
        {
          language: partnerLang,
          text: draft.pendingQuestionTranslation,
        },
      ],
      options: draft.pendingOptions.map((optionText, idx) => ({
        optionText,
        displayOrder: idx + 1,
        translations: [
          {
            language: partnerLang,
            label: translatedParts[idx]!,
          },
        ],
      })),
    });
    draft.pendingQuestionText = undefined;
    draft.pendingQuestionTranslation = undefined;
    draft.pendingOptions = undefined;
    await showCustomOrConfirmStep(ctx, draft);
    return true;
  }

  if (draft.step === 'TEMPLATE_NAME') {
    if (trimmed.length < 2 || trimmed.length > 100) {
      await ctx.reply(messages.invalidTemplateName);
      return true;
    }

    await finalizeAssessmentCreation(ctx, telegramId, draft, trimmed);
    return true;
  }

  if (draft.step === 'TEMPLATE_QUESTION_TRANSLATION') {
    const idx = draft.templateTranslationCursor ?? 0;
    const cq = draft.customQuestions[idx];
    const partnerLang = draft.partnerLanguage;
    if (!cq || !partnerLang) {
      await showCustomOrConfirmStep(ctx, draft);
      return true;
    }
    if (trimmed.length === 0 || trimmed.length > 2000) {
      await ctx.reply(
        messages.askCustomQuestionTranslation(
          idx + 1,
          getBotMessages(partnerLang).languageName,
        ),
      );
      return true;
    }
    const existingTranslations = (cq.translations ?? []).filter(
      (tr) => tr.language !== partnerLang,
    );
    existingTranslations.push({ language: partnerLang, text: trimmed });
    cq.translations = existingTranslations;
    draft.step = 'TEMPLATE_OPTION_TRANSLATIONS';
    await ctx.reply(
      messages.askCustomOptionTranslations(
        cq.options.length,
        getBotMessages(partnerLang).languageName,
      ),
    );
    return true;
  }

  if (draft.step === 'TEMPLATE_OPTION_TRANSLATIONS') {
    const idx = draft.templateTranslationCursor ?? 0;
    const cq = draft.customQuestions[idx];
    const partnerLang = draft.partnerLanguage;
    if (!cq || !partnerLang) {
      await showCustomOrConfirmStep(ctx, draft);
      return true;
    }
    const translatedParts = trimmed
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (translatedParts.length !== cq.options.length) {
      await ctx.reply(
        messages.invalidCustomOptionTranslationCount(cq.options.length),
      );
      return true;
    }
    cq.options = cq.options.map((opt, optIdx) => {
      const existingOptTrs = (opt.translations ?? []).filter(
        (tr) => tr.language !== partnerLang,
      );
      existingOptTrs.push({
        language: partnerLang,
        label: translatedParts[optIdx]!,
      });
      return { ...opt, translations: existingOptTrs };
    });
    await showCustomOrConfirmStep(ctx, draft);
    return true;
  }

  if (draft.step === 'QUANTITY') {
    await showQuantityStep(ctx, draft);
    return true;
  }

  await showCustomOrConfirmStep(ctx, draft);
  return true;
}
