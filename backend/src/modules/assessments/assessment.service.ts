import {
  AccountStatus,
  AiGenerationTarget,
  AssessmentGenerationMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  CustomQuestionModerationStatus,
  Gender,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Prisma,
  Religion,
  ReligionCombinationCode,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { aiService } from '../ai/ai.service';
import { moderationService } from '../moderation/moderation.service';
import { validateMinimumAge } from '../users/user.service';
import { assessmentSettingsService } from './assessment.settings.service';
import {
  customScoringService,
  type CustomQuestionScoringConfig,
} from './customScoring.service';
import type {
  AssessmentDetailDto,
  CreateAssessmentInput,
  CreateCustomQuestionInput,
  CreateTemplateInput,
  SavedTemplateDto,
  UseTemplateInput,
} from './assessment.types';
import { MAX_CUSTOM_QUESTIONS_LIMIT } from './assessment.validation';
import {
  determineReligionCombinationCode,
  questionSelectionService,
} from './questionSelection.service';

interface EligibilityUserRecord {
  id: string;
  accountStatus: AccountStatus;
  preferredLanguage: Language;
  religion: Religion;
  gender: Gender;
  dateOfBirth: Date;
}

const assessmentInclude = {
  religionCombination: true,
  selectedCategories: {
    select: { categoryId: true },
  },
  participants: {
    orderBy: { role: 'asc' },
  },
  questions: {
    orderBy: { displayOrder: 'asc' },
    include: {
      customQuestion: {
        select: { moderationStatus: true },
      },
    },
  },
} as const;

type AssessmentWithDetails = Prisma.AssessmentGetPayload<{
  include: typeof assessmentInclude;
}>;

function toAssessmentDetailDto(assessment: AssessmentWithDetails): AssessmentDetailDto {
  return {
    id: assessment.id,
    creatorId: assessment.creatorId,
    status: assessment.status,
    assessmentType:
      (assessment as { assessmentType?: AssessmentType }).assessmentType ??
      AssessmentType.PARTNERS,
    generationMode:
      (assessment as { generationMode?: AssessmentGenerationMode }).generationMode ??
      AssessmentGenerationMode.PREGENERATED,
    selectedCategoryIds: Array.isArray(
      (assessment as { selectedCategories?: Array<{ categoryId: string }> })
        .selectedCategories,
    )
      ? (
          assessment as {
            selectedCategories: Array<{ categoryId: string }>;
          }
        ).selectedCategories.map((c) => c.categoryId)
      : [],
    customInstructions:
      (assessment as { customInstructions?: string | null }).customInstructions ??
      null,
    religionCombinationCode: assessment.religionCombination?.code ?? null,
    sourceTemplateId: assessment.sourceTemplateId,
    questionCount: assessment.questionCount,
    participants: assessment.participants.map((p) => ({
      id: p.id,
      userId: p.userId,
      role: p.role,
      status: p.status,
      languageSnapshot: p.languageSnapshot,
      religionSnapshot: p.religionSnapshot,
      genderSnapshot: p.genderSnapshot,
      createdAt: p.createdAt,
    })),
    questions: assessment.questions.map((q) => ({
      id: q.id,
      sourceType: q.sourceType,
      standardQuestionId: q.standardQuestionId,
      customQuestionId: q.customQuestionId,
      personalizedQuestionId:
        (q as { personalizedQuestionId?: string | null }).personalizedQuestionId ??
        null,
      displayOrder: q.displayOrder,
      importanceWeightSnapshot: q.importanceWeightSnapshot.toString(),
      questionTranslationsSnapshot: q.questionTranslationsSnapshot,
      answerOptionsSnapshot: q.answerOptionsSnapshot,
      customModerationStatus:
        (q as { customQuestion?: { moderationStatus?: string } | null }).customQuestion
          ?.moderationStatus ?? null,
      createdAt: q.createdAt,
    })),
    createdAt: assessment.createdAt,
    updatedAt: assessment.updatedAt,
  };
}

function toSavedTemplateDto(template: {
  id: string;
  ownerId: string;
  name: string;
  createdAt: Date;
  customQuestions: Array<{
    id: string;
    slotNumber: number;
    sourceLanguage: Language | null;
    questionText: string;
    translationsSnapshot: unknown;
    optionsSnapshot: unknown;
    createdAt: Date;
  }>;
}): SavedTemplateDto {
  return {
    id: template.id,
    ownerId: template.ownerId,
    name: template.name,
    customQuestions: template.customQuestions.map((cq) => ({
      id: cq.id,
      slotNumber: cq.slotNumber,
      sourceLanguage: cq.sourceLanguage,
      questionText: cq.questionText,
      translationsSnapshot: cq.translationsSnapshot,
      optionsSnapshot: cq.optionsSnapshot,
      createdAt: cq.createdAt,
    })),
    createdAt: template.createdAt,
  };
}

interface NormalizedCustomQuestionData {
  slotNumber: number;
  sourceLang: Language;
  questionText: string;
  questionTranslationsMap: Record<Language, string>;
  options: Array<{
    displayOrder: number;
    optionText: string;
    translationsMap: Record<Language, string>;
  }>;
}

function normalizeCustomQuestionMaps(
  cq: CreateCustomQuestionInput,
  slotNumber: number,
  fallbackLanguage: Language,
): NormalizedCustomQuestionData {
  const sourceLang = cq.sourceLanguage ?? fallbackLanguage;
  const questionTranslationsMap = {} as Record<Language, string>;

  if (cq.questionText.trim().length > 0) {
    questionTranslationsMap[sourceLang] = cq.questionText.trim();
  }

  if (cq.translations) {
    for (const tr of cq.translations) {
      if (tr.text.trim().length > 0) {
        questionTranslationsMap[tr.language] = tr.text.trim();
      }
    }
  }

  const orderedOptions = [...cq.options]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((opt) => {
      const translationsMap = {} as Record<Language, string>;
      if (opt.optionText.trim().length > 0) {
        translationsMap[sourceLang] = opt.optionText.trim();
      }
      if (opt.translations) {
        for (const tr of opt.translations) {
          if (tr.label.trim().length > 0) {
            translationsMap[tr.language] = tr.label.trim();
          }
        }
      }
      return {
        displayOrder: opt.displayOrder,
        optionText: opt.optionText.trim(),
        translationsMap,
      };
    });

  return {
    slotNumber,
    sourceLang,
    questionText: cq.questionText.trim(),
    questionTranslationsMap,
    options: orderedOptions,
  };
}

function validateAndNormalizeCustomQuestions(
  customQuestions: CreateCustomQuestionInput[],
  fallbackLanguage: Language,
  requiredLanguages: Language[],
): NormalizedCustomQuestionData[] {
  const normalizedList: NormalizedCustomQuestionData[] = [];

  for (let i = 0; i < customQuestions.length; i++) {
    const slotNumber = i + 1;
    const normalized = normalizeCustomQuestionMaps(
      customQuestions[i]!,
      slotNumber,
      fallbackLanguage,
    );

    for (const lang of requiredLanguages) {
      const text = normalized.questionTranslationsMap[lang];
      if (!text || text.trim().length === 0) {
        throw new AppError(
          `Custom question #${slotNumber} is missing a required translation for ${lang}`,
          400,
          {
            target: 'CUSTOM_QUESTION',
            slotNumber,
            missingLanguage: lang,
          },
        );
      }

      for (const opt of normalized.options) {
        const label = opt.translationsMap[lang];
        if (!label || label.trim().length === 0) {
          throw new AppError(
            `Custom question #${slotNumber}, answer option #${opt.displayOrder} is missing a required translation for ${lang}`,
            400,
            {
              target: 'CUSTOM_ANSWER_OPTION',
              slotNumber,
              optionDisplayOrder: opt.displayOrder,
              missingLanguage: lang,
            },
          );
        }
      }
    }

    normalizedList.push(normalized);
  }

  return normalizedList;
}

function buildTemplateCustomQuestionRecords(
  customQuestions: CreateCustomQuestionInput[],
  fallbackLanguage: Language,
) {
  return customQuestions.map((cq, idx) => {
    const normalized = normalizeCustomQuestionMaps(cq, idx + 1, fallbackLanguage);
    const translationsSnapshot: Record<string, { text: string }> = {};
    for (const [lang, text] of Object.entries(normalized.questionTranslationsMap)) {
      translationsSnapshot[lang] = { text };
    }

    const optionsSnapshot = normalized.options.map((opt) => {
      const translations: Record<string, { label: string }> = {};
      for (const [lang, label] of Object.entries(opt.translationsMap)) {
        translations[lang] = { label };
      }
      return {
        displayOrder: opt.displayOrder,
        optionText: opt.optionText,
        translations,
      };
    });

    return {
      slotNumber: normalized.slotNumber,
      sourceLanguage: normalized.sourceLang,
      questionText: normalized.questionText,
      translationsSnapshot: translationsSnapshot as unknown as Prisma.InputJsonValue,
      optionsSnapshot: optionsSnapshot as unknown as Prisma.InputJsonValue,
    };
  });
}

/**
 * Validates that both participants are eligible for assessment creation:
 * - Distinct active registered users
 * - Both at least 18 years old
 * - Male-Female pairing only (same-gender pairings rejected)
 */
export function validateParticipantsEligibility(
  creator: EligibilityUserRecord,
  partner: EligibilityUserRecord,
  referenceDate: Date = new Date(),
): void {
  if (creator.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError('Creator account is not active', 403);
  }
  if (partner.accountStatus !== AccountStatus.ACTIVE) {
    throw new AppError('Intended partner account is not active', 400);
  }
  if (creator.id === partner.id) {
    throw new AppError('Creator and intended partner must be distinct users', 400);
  }

  // Enforce >= 18 on both verified user profiles
  validateMinimumAge(creator.dateOfBirth, 18, referenceDate);
  validateMinimumAge(partner.dateOfBirth, 18, referenceDate);

  if (!creator.religion || !partner.religion || !creator.gender || !partner.gender) {
    throw new AppError(
      'Both participants must have completed profiles with religion and gender',
      400,
    );
  }

  if (creator.gender === partner.gender) {
    throw new AppError(
      'Same-gender pairings are not permitted; only male-female pairings are allowed',
      400,
    );
  }
}

export async function validateAndLoadCategoriesInTx(
  tx: Prisma.TransactionClient,
  categoryIds: string[] | undefined,
  requireAtLeastOne: boolean,
): Promise<Array<{ id: string; code: string; nameEn: string }>> {
  const normalizedIds = categoryIds
    ? Array.from(new Set(categoryIds.map((id) => id.trim()).filter(Boolean)))
    : undefined;

  if (requireAtLeastOne && (!normalizedIds || normalizedIds.length === 0)) {
    throw new AppError(
      'Select at least one active question category',
      400,
      { code: 'CATEGORY_REQUIRED' },
    );
  }

  if (!normalizedIds) {
    return [];
  }

  if (normalizedIds.length === 0) {
    throw new AppError(
      'Select at least one active question category',
      400,
      { code: 'CATEGORY_REQUIRED' },
    );
  }

  const categoryRepo = (tx as typeof prisma).questionCategory;
  if (!categoryRepo || typeof categoryRepo.findMany !== 'function') {
    throw new AppError('Question categories are not configured', 503);
  }

  const categories = await categoryRepo.findMany({
    where: { id: { in: normalizedIds }, isActive: true },
    select: { id: true, code: true, nameEn: true },
  });

  if (categories.length !== normalizedIds.length) {
    throw new AppError(
      'One or more selected question categories do not exist or are inactive',
      400,
      { code: 'INVALID_CATEGORY' },
    );
  }

  return categories;
}

/**
 * Generates assessment-specific personalized AI questions using OpenRouter, validates
 * moderation rules, saves `PersonalizedQuestion` + `PersonalizedAnswerOption` rows,
 * and writes immutable `AssessmentQuestion` snapshots (`sourceType = PERSONALIZED_AI`).
 * Never inserts into the reusable `Question` bank.
 */
export async function generateAndSnapshotPersonalizedQuestionsInTx(
  tx: Prisma.TransactionClient,
  params: {
    assessmentId: string;
    creatorUserId: string;
    partnerUserId: string;
    assessmentType: AssessmentType;
    religionCombinationCode: ReligionCombinationCode;
    selectedCategories: Array<{ id: string; code: string; nameEn: string }>;
    questionCount: number;
    customInstructions: string | null;
    startingDisplayOrder?: number;
    blockOnProhibitedTerms?: boolean;
    avoidQuestions?: string[];
    regenerationAttempt?: number;
    fetchImpl?: Parameters<
      typeof aiService.generatePersonalizedAssessmentBatch
    >[0]['fetchImpl'];
  },
): Promise<number> {
  const profileRepo = (tx as typeof prisma).userProfile;
  if (!profileRepo || typeof profileRepo.findUnique !== 'function') {
    throw new AppError('User profile repository is unavailable', 503);
  }

  const creatorProfile = await profileRepo.findUnique({
    where: { userId: params.creatorUserId },
    select: {
      isCompleted: true,
      personalSummary: true,
      personalityTraits: true,
      valuesAndPriorities: true,
      relationshipExpectations: true,
    },
  });
  if (!creatorProfile?.isCompleted) {
    throw new AppError(
      'Please complete and save your profile before creating this assessment',
      400,
      { code: 'CREATOR_PROFILE_INCOMPLETE' },
    );
  }

  let partnerProfile: {
    isCompleted: boolean;
    personalSummary: string | null;
    personalityTraits: string | null;
    valuesAndPriorities: string | null;
    relationshipExpectations: string | null;
  } | null = null;

  if (params.assessmentType !== AssessmentType.GETTING_TO_KNOW_EACH_OTHER) {
    partnerProfile = await profileRepo.findUnique({
      where: { userId: params.partnerUserId },
      select: {
        isCompleted: true,
        personalSummary: true,
        personalityTraits: true,
        valuesAndPriorities: true,
        relationshipExpectations: true,
      },
    });
    if (!partnerProfile?.isCompleted) {
      throw new AppError(
        'Your partner must complete their saved profile before creating this assessment',
        400,
        { code: 'PARTNER_PROFILE_INCOMPLETE' },
      );
    }
  }

  const batchResult = await aiService.generatePersonalizedAssessmentBatch({
    assessmentType: params.assessmentType,
    religionCombinationCode: params.religionCombinationCode,
    selectedCategories: params.selectedCategories,
    count: params.questionCount,
    customInstructions: params.customInstructions,
    avoidQuestions: params.avoidQuestions,
    regenerationAttempt: params.regenerationAttempt,
    creatorProfile,
    partnerProfile,
    fetchImpl: params.fetchImpl,
  });

  // Record generation batch metadata without storing private profile or question text
  const batchRepo = (tx as typeof prisma).aiGenerationBatch;
  if (batchRepo && typeof batchRepo.create === 'function') {
    await batchRepo.create({
      data: {
        target: AiGenerationTarget.ASSESSMENT_TAILORED,
        assessmentType: params.assessmentType,
        religionCombinationCode: params.religionCombinationCode,
        assessmentId: params.assessmentId,
        requestedByUserId: params.creatorUserId,
        model: batchResult.model,
        requestedCount: params.questionCount,
        promptInstructions: batchResult.promptInstructions,
        rawResponseSummary: batchResult.usageSummary,
        status: 'COMPLETED',
      },
    });
  }

  let displayOrder = params.startingDisplayOrder ?? 1;
  for (const candidate of batchResult.candidates) {
    const textsToScreen: Array<{ text: string; language?: Language | null }> = [];
    for (const lang of [
      Language.ENGLISH,
      Language.AFAN_OROMO,
      Language.AMHARIC,
    ] as const) {
      textsToScreen.push({
        text: candidate.translationsJson[lang].text,
        language: lang,
      });
      for (const opt of candidate.optionsJson) {
        textsToScreen.push({
          text: opt.translations[lang].label,
          language: lang,
        });
      }
    }

    const matchedTerms = await moderationService.findMatchingProhibitedTermsInTx(
      tx,
      textsToScreen,
    );

    if (params.blockOnProhibitedTerms && matchedTerms.length > 0) {
      throw new AppError(
        'Generated personalized question(s) did not pass content moderation checks',
        409,
        { code: 'PERSONALIZED_QUESTION_MODERATION_BLOCKED', matchedTerms },
      );
    }

    const moderationStatus =
      matchedTerms.length > 0
        ? CustomQuestionModerationStatus.PENDING
        : CustomQuestionModerationStatus.APPROVED;

    const sortedOptions = [...candidate.optionsJson].sort(
      (a, b) => a.displayOrder - b.displayOrder,
    );

    const createdPq = await tx.personalizedQuestion.create({
      data: {
        assessmentId: params.assessmentId,
        creatorId: params.creatorUserId,
        categoryId: candidate.categoryId,
        assessmentType: params.assessmentType,
        religionCombinationCode: params.religionCombinationCode,
        translationsJson:
          candidate.translationsJson as unknown as Prisma.InputJsonValue,
        rationale: candidate.rationale,
        moderationStatus,
        ...(matchedTerms.length > 0
          ? {
              prohibitedTermMatches:
                matchedTerms as unknown as Prisma.InputJsonValue,
            }
          : {}),
        options: {
          create: sortedOptions.map((opt) => ({
            optionKey: opt.optionKey,
            displayOrder: opt.displayOrder,
            translationsJson:
              opt.translations as unknown as Prisma.InputJsonValue,
          })),
        },
      },
      include: {
        options: { orderBy: { displayOrder: 'asc' } },
      },
    });

    const answerOptionsSnapshot = createdPq.options.map((opt) => ({
      id: opt.id,
      optionKey: opt.optionKey,
      displayOrder: opt.displayOrder,
      translations: opt.translationsJson,
    }));

    const scoringSnapshot =
      customScoringService.validateAndBuildSnapshotForOptions(
        createdPq.options.map((opt) => ({
          id: opt.id,
          displayOrder: opt.displayOrder,
        })),
        batchResult.scoringConfig,
      );

    await tx.assessmentQuestion.create({
      data: {
        assessmentId: params.assessmentId,
        sourceType: AssessmentQuestionSource.PERSONALIZED_AI,
        personalizedQuestionId: createdPq.id,
        displayOrder: displayOrder++,
        importanceWeightSnapshot: new Prisma.Decimal(batchResult.defaultWeight),
        questionTranslationsSnapshot:
          candidate.translationsJson as unknown as Prisma.InputJsonValue,
        answerOptionsSnapshot:
          answerOptionsSnapshot as unknown as Prisma.InputJsonValue,
        scoringRulesSnapshot:
          scoringSnapshot as unknown as Prisma.InputJsonValue,
      },
    });
  }

  return displayOrder;
}

/**
 * Selects random standard questions and snapshots their translations, options,
 * and current scoring rules onto `AssessmentQuestion` rows inside an active transaction.
 */
export async function selectAndSnapshotStandardQuestionsInTx(
  tx: Prisma.TransactionClient,
  params: {
    assessmentId: string;
    religionCombinationId: string;
    religionCombinationCode: ReligionCombinationCode;
    combinationQuestionProportion: number;
    questionCount: number;
    requiredLanguages: Language[];
    assessmentType?: AssessmentType;
    categoryIds?: string[];
    excludeQuestionIds?: string[];
    startingDisplayOrder?: number;
    randomFraction?: () => number;
  },
): Promise<number> {
  const selectedStandardQuestions =
    await questionSelectionService.selectRandomStandardQuestions({
      db: tx,
      religionCombinationId: params.religionCombinationId,
      religionCombinationCode: params.religionCombinationCode,
      combinationQuestionProportion: params.combinationQuestionProportion,
      questionCount: params.questionCount,
      requiredLanguages: params.requiredLanguages,
      assessmentType: params.assessmentType,
      categoryIds: params.categoryIds,
      excludeQuestionIds: params.excludeQuestionIds,
      randomFraction: params.randomFraction,
    });

  const stdQuestionIds = selectedStandardQuestions.map((sq) => sq.questionId);
  const indivRepo = (tx as typeof prisma).individualScoringRule;
  const compatRepo = (tx as typeof prisma).compatibilityScoringRule;
  const [stdIndivRules, stdCompatRules] =
    stdQuestionIds.length > 0 &&
    indivRepo &&
    typeof indivRepo.findMany === 'function' &&
    compatRepo &&
    typeof compatRepo.findMany === 'function'
      ? await Promise.all([
          indivRepo.findMany({
            where: { questionId: { in: stdQuestionIds } },
          }),
          compatRepo.findMany({
            where: {
              questionId: { in: stdQuestionIds },
              OR: [
                { religionCombinationId: params.religionCombinationId },
                { religionCombinationId: null },
              ],
            },
          }),
        ])
      : [[], []];

  const stdIndivByQuestionId = new Map<string, Record<string, number>>();
  for (const r of stdIndivRules) {
    const map = stdIndivByQuestionId.get(r.questionId) ?? {};
    map[r.answerOptionId] = Number(r.points);
    stdIndivByQuestionId.set(r.questionId, map);
  }

  const stdCompatByQuestionId = new Map<
    string,
    Array<{
      optionAId: string;
      optionBId: string;
      religionCombinationId: string | null;
      compatibilityPoints: number;
      isExactMatch: boolean;
    }>
  >();
  for (const r of stdCompatRules) {
    const list = stdCompatByQuestionId.get(r.questionId) ?? [];
    list.push({
      optionAId: r.optionAId,
      optionBId: r.optionBId,
      religionCombinationId: r.religionCombinationId,
      compatibilityPoints: Number(r.compatibilityPoints),
      isExactMatch: r.isExactMatch,
    });
    stdCompatByQuestionId.set(r.questionId, list);
  }

  let displayOrder = params.startingDisplayOrder ?? 1;
  for (const sq of selectedStandardQuestions) {
    const indivSnapshot = stdIndivByQuestionId.get(sq.questionId) ?? {};
    const compatSnapshot = stdCompatByQuestionId.get(sq.questionId) ?? [];
    const hasScoringSnapshot =
      Object.keys(indivSnapshot).length > 0 && compatSnapshot.length > 0;

    await tx.assessmentQuestion.create({
      data: {
        assessmentId: params.assessmentId,
        sourceType: AssessmentQuestionSource.STANDARD,
        ...(sq.answerType ? { answerType: sq.answerType } : {}),
        standardQuestionId: sq.questionId,
        displayOrder: displayOrder++,
        importanceWeightSnapshot: sq.importanceWeight,
        questionTranslationsSnapshot:
          sq.questionTranslationsSnapshot as unknown as Prisma.InputJsonValue,
        answerOptionsSnapshot:
          sq.answerOptionsSnapshot as unknown as Prisma.InputJsonValue,
        ...(hasScoringSnapshot
          ? {
              scoringRulesSnapshot: {
                individualByOptionId: indivSnapshot,
                compatibilityPairs: compatSnapshot,
              } as unknown as Prisma.InputJsonValue,
            }
          : {}),
      },
    });
  }

  return displayOrder;
}

export const assessmentService = {
  /**
   * Resolves an eligible partner user by Telegram username (case-insensitive) for a creator.
   */
  async resolvePartnerByTelegramUsername(
    creatorUserId: string,
    rawUsername: string,
  ): Promise<{
    id: string;
    telegramUsername: string | null;
    displayName: string;
    preferredLanguage: Language;
    religion: Religion;
    gender: Gender;
  }> {
    const normalized = rawUsername.trim().replace(/^@+/, '');
    if (normalized.length === 0) {
      throw new AppError('Telegram username cannot be empty', 400);
    }

    const [creator, partner] = await Promise.all([
      prisma.user.findUnique({
        where: { id: creatorUserId },
        select: {
          id: true,
          accountStatus: true,
          preferredLanguage: true,
          religion: true,
          gender: true,
          dateOfBirth: true,
        },
      }),
      prisma.user.findFirst({
        where: {
          telegramUsername: {
            equals: normalized,
            mode: 'insensitive',
          },
          accountStatus: {
            not: AccountStatus.DELETED,
          },
        },
        select: {
          id: true,
          telegramUsername: true,
          displayName: true,
          accountStatus: true,
          preferredLanguage: true,
          religion: true,
          gender: true,
          dateOfBirth: true,
        },
      }),
    ]);

    if (!creator) {
      throw new AppError('Creator user not found', 404);
    }
    if (!partner) {
      throw new AppError('No registered user found with that Telegram username', 404);
    }

    validateParticipantsEligibility(creator, partner);

    const activeBlock = await prisma.userBlock.findFirst({
      where: {
        isActive: true,
        OR: [
          { blockerId: creator.id, blockedId: partner.id },
          { blockerId: partner.id, blockedId: creator.id },
        ],
      },
    });
    if (activeBlock) {
      throw new AppError('Cannot create assessment due to an active user block', 403);
    }

    return {
      id: partner.id,
      telegramUsername: partner.telegramUsername,
      displayName: partner.displayName,
      preferredLanguage: partner.preferredLanguage,
      religion: partner.religion,
      gender: partner.gender,
    };
  },

  /**
   * Creates an independent DRAFT assessment with randomized standard questions,
   * optional custom questions (max 3), and optional template saving inside one transaction.
   */
  async createAssessment(
    input: CreateAssessmentInput,
    randomFraction?: () => number,
    fetchImpl?: Parameters<
      typeof aiService.generatePersonalizedAssessmentBatch
    >[0]['fetchImpl'],
  ): Promise<AssessmentDetailDto> {
    const customQuestions = input.customQuestions ?? [];
    if (customQuestions.length > MAX_CUSTOM_QUESTIONS_LIMIT) {
      throw new AppError(
        `Maximum ${MAX_CUSTOM_QUESTIONS_LIMIT} custom questions allowed per assessment`,
        400,
      );
    }

    const generationMode =
      input.generationMode ?? AssessmentGenerationMode.PREGENERATED;

    const runTx = async (tx: Prisma.TransactionClient): Promise<AssessmentDetailDto> => {
      const [creator, partner] = await Promise.all([
        tx.user.findUnique({
          where: { id: input.creatorUserId },
          select: {
            id: true,
            accountStatus: true,
            preferredLanguage: true,
            religion: true,
            gender: true,
            dateOfBirth: true,
          },
        }),
        input.partnerUserId
          ? tx.user.findUnique({
              where: { id: input.partnerUserId },
              select: {
                id: true,
                accountStatus: true,
                preferredLanguage: true,
                religion: true,
                gender: true,
                dateOfBirth: true,
              },
            })
          : Promise.resolve(null),
      ]);

      if (!creator) {
        throw new AppError('Creator user not found', 404);
      }

      if (input.partnerUserId) {
        if (!partner) {
          throw new AppError('Intended partner user not found', 404);
        }

        validateParticipantsEligibility(creator, partner);

        const activeBlock = await tx.userBlock.findFirst({
          where: {
            isActive: true,
            OR: [
              { blockerId: creator.id, blockedId: partner.id },
              { blockerId: partner.id, blockedId: creator.id },
            ],
          },
        });
        if (activeBlock) {
          throw new AppError('Cannot create assessment due to an active user block', 403);
        }
      } else {
        if (creator.accountStatus !== AccountStatus.ACTIVE) {
          throw new AppError('Creator account is not active', 403);
        }
        validateMinimumAge(creator.dateOfBirth, 18);
        if (!creator.religion || !creator.gender) {
          throw new AppError(
            'Participant profile must include religion and gender',
            400,
          );
        }
      }

      // Validate requested quantity against administrator-configured enabled quantities
      const enabledQuantities =
        await assessmentSettingsService.getEnabledQuestionQuantities(tx);
      if (!enabledQuantities.includes(input.questionCount)) {
        throw new AppError(
          `Requested question count ${input.questionCount} is not enabled. Enabled quantities: ${enabledQuantities.join(', ')}`,
          400,
        );
      }

      // Enforce admin-configured max custom questions, default weight, and scoring rules
      let customDefaultWeight = 0;
      let customScoringConfig: CustomQuestionScoringConfig | null = null;
      if (customQuestions.length > 0) {
        const maxCustom = await assessmentSettingsService.getMaxCustomQuestions(tx);
        if (customQuestions.length > maxCustom) {
          throw new AppError(
            `Maximum ${maxCustom} custom questions allowed per assessment`,
            400,
          );
        }
        customDefaultWeight =
          await assessmentSettingsService.getCustomQuestionDefaultWeight(tx);
        customScoringConfig =
          await customScoringService.getCustomQuestionScoringConfig(tx);
      }

      let combination: {
        id: string;
        code: ReligionCombinationCode;
        questionProportion: Prisma.Decimal;
        isActive: boolean;
      } | null = null;

      if (partner) {
        // Determine religion combination strictly from verified user profiles
        const combinationCode = determineReligionCombinationCode(
          creator.religion,
          partner.religion,
        );
        combination = await tx.religionCombination.findUnique({
          where: { code: combinationCode },
        });

        if (!combination || !combination.isActive) {
          throw new AppError(
            `Religion combination ${combinationCode} is not configured or inactive`,
            400,
          );
        }
      }

      const requiredLanguages = partner
        ? Array.from(new Set([creator.preferredLanguage, partner.preferredLanguage]))
        : [creator.preferredLanguage];

      // Validate custom question & option translation completeness and scoring rule coverage before DB writes
      const normalizedCustomQuestions = validateAndNormalizeCustomQuestions(
        customQuestions,
        creator.preferredLanguage,
        requiredLanguages,
      );

      if (customScoringConfig) {
        for (const cq of normalizedCustomQuestions) {
          customScoringService.validateAndBuildSnapshotForOptions(
            cq.options.map((opt) => ({
              id: `order_${opt.displayOrder}`,
              displayOrder: opt.displayOrder,
            })),
            customScoringConfig,
            cq.slotNumber,
          );
        }
      }

      const assessmentType = input.assessmentType ?? AssessmentType.PARTNERS;
      const selectedCategories = await validateAndLoadCategoriesInTx(
        tx,
        input.categoryIds,
        generationMode === AssessmentGenerationMode.PERSONALIZED_AI,
      );
      const selectedCategoryIds = selectedCategories.map((c) => c.id);

      const profileRepo = (tx as typeof prisma).userProfile;
      if (profileRepo && typeof profileRepo.findUnique === 'function') {
        const creatorProfile = await profileRepo.findUnique({
          where: { userId: creator.id },
          select: { isCompleted: true },
        });
        if (!creatorProfile?.isCompleted) {
          throw new AppError(
            'Please complete and save your profile before creating this assessment',
            400,
            { code: 'CREATOR_PROFILE_INCOMPLETE' },
          );
        }

        if (
          partner &&
          assessmentType !== AssessmentType.GETTING_TO_KNOW_EACH_OTHER
        ) {
          const partnerProfile = await profileRepo.findUnique({
            where: { userId: partner.id },
            select: { isCompleted: true },
          });
          if (!partnerProfile?.isCompleted) {
            throw new AppError(
              'Your partner must complete their saved profile before creating this assessment',
              400,
              { code: 'PARTNER_PROFILE_INCOMPLETE' },
            );
          }
        }
      }

      const createdAssessment = await tx.assessment.create({
        data: {
          creatorId: creator.id,
          status: AssessmentStatus.DRAFT,
          assessmentType,
          generationMode,
          customInstructions: input.customInstructions?.trim() || null,
          religionCombinationId: combination?.id ?? null,
          sourceTemplateId: input.sourceTemplateId ?? null,
          questionCount: input.questionCount,
          ...(selectedCategoryIds.length > 0
            ? {
                selectedCategories: {
                  create: selectedCategoryIds.map((categoryId) => ({ categoryId })),
                },
              }
            : {}),
        },
      });

      // Create CREATOR participant now; INVITED participant is created now if bound, or at link acceptance if unbound
      await tx.assessmentParticipant.create({
        data: {
          assessmentId: createdAssessment.id,
          userId: creator.id,
          role: ParticipantRole.CREATOR,
          status: ParticipantStatus.ACCEPTED,
          languageSnapshot: creator.preferredLanguage,
          religionSnapshot: creator.religion,
          genderSnapshot: creator.gender,
          joinedAt: new Date(),
        },
      });

      if (partner) {
        await tx.assessmentParticipant.create({
          data: {
            assessmentId: createdAssessment.id,
            userId: partner.id,
            role: ParticipantRole.INVITED,
            status: ParticipantStatus.PENDING,
            languageSnapshot: partner.preferredLanguage,
            religionSnapshot: partner.religion,
            genderSnapshot: partner.gender,
          },
        });
      }

      // When partner is known upfront, generate or select & snapshot questions now (displayOrder 1..questionCount).
      // For unbound shareable-link assessments, questions are generated or selected at link acceptance.
      let displayOrder = input.questionCount + 1;
      if (partner && combination) {
        if (generationMode === AssessmentGenerationMode.PERSONALIZED_AI) {
          displayOrder = await generateAndSnapshotPersonalizedQuestionsInTx(tx, {
            assessmentId: createdAssessment.id,
            creatorUserId: creator.id,
            partnerUserId: partner.id,
            assessmentType,
            religionCombinationCode: combination.code,
            selectedCategories,
            questionCount: input.questionCount,
            customInstructions: input.customInstructions?.trim() || null,
            startingDisplayOrder: 1,
            fetchImpl,
          });
        } else {
          displayOrder = await selectAndSnapshotStandardQuestionsInTx(tx, {
            assessmentId: createdAssessment.id,
            religionCombinationId: combination.id,
            religionCombinationCode: combination.code,
            combinationQuestionProportion: Number(combination.questionProportion),
            questionCount: input.questionCount,
            requiredLanguages,
            assessmentType,
            ...(selectedCategoryIds.length > 0
              ? { categoryIds: selectedCategoryIds }
              : {}),
            startingDisplayOrder: 1,
            randomFraction,
          });
        }
      }

      // Automatically screen submitted custom questions and options against admin-managed ProhibitedTerm rules.
      for (const normalizedCustom of normalizedCustomQuestions) {
        const questionTranslationEntries = Object.entries(
          normalizedCustom.questionTranslationsMap,
        ) as Array<[Language, string]>;

        const textsToScreen: Array<{ text: string; language?: Language | null }> = [
          { text: normalizedCustom.questionText, language: normalizedCustom.sourceLang },
          ...questionTranslationEntries.map(([lang, text]) => ({
            text,
            language: lang,
          })),
          ...normalizedCustom.options.flatMap((opt) => [
            { text: opt.optionText, language: normalizedCustom.sourceLang },
            ...Object.entries(opt.translationsMap).map(([lang, text]) => ({
              text,
              language: lang as Language,
            })),
          ]),
        ];

        const matchedTerms = await moderationService.findMatchingProhibitedTermsInTx(
          tx,
          textsToScreen,
        );
        const moderationStatus =
          matchedTerms.length > 0
            ? CustomQuestionModerationStatus.PENDING
            : CustomQuestionModerationStatus.APPROVED;

        const createdCustom = await tx.customQuestion.create({
          data: {
            assessmentId: createdAssessment.id,
            creatorId: creator.id,
            slotNumber: normalizedCustom.slotNumber,
            sourceLanguage: normalizedCustom.sourceLang,
            questionText: normalizedCustom.questionText,
            defaultWeightSnapshot: new Prisma.Decimal(customDefaultWeight),
            moderationStatus,
            options: {
              create: normalizedCustom.options.map((opt) => {
                const optionTranslationEntries = Object.entries(
                  opt.translationsMap,
                ) as Array<[Language, string]>;
                return {
                  displayOrder: opt.displayOrder,
                  optionText: opt.optionText,
                  translations: {
                    create: optionTranslationEntries.map(([language, label]) => ({
                      language,
                      label,
                    })),
                  },
                };
              }),
            },
            translations: {
              create: questionTranslationEntries.map(([language, text]) => ({
                language,
                text,
              })),
            },
          },
          include: {
            options: {
              orderBy: { displayOrder: 'asc' },
              include: { translations: true },
            },
            translations: true,
          },
        });

        const questionTranslationsSnapshot: Record<string, { text: string }> = {};
        for (const [lang, text] of questionTranslationEntries) {
          questionTranslationsSnapshot[lang] = { text };
        }

        const answerOptionsSnapshot = createdCustom.options.map((opt) => {
          const translations: Record<string, { label: string }> = {};
          for (const tr of opt.translations) {
            translations[tr.language] = { label: tr.label };
          }
          return {
            id: opt.id,
            displayOrder: opt.displayOrder,
            optionText: opt.optionText,
            translations,
          };
        });

        if (!customScoringConfig) {
          throw new AppError(
            'Custom question scoring rules are not configured by administrators',
            503,
            { code: 'CUSTOM_SCORING_NOT_CONFIGURED' },
          );
        }

        const customScoringSnapshot =
          customScoringService.validateAndBuildSnapshotForOptions(
            createdCustom.options.map((opt) => ({
              id: opt.id,
              displayOrder: opt.displayOrder,
            })),
            customScoringConfig,
            normalizedCustom.slotNumber,
          );

        for (const [optId, points] of Object.entries(
          customScoringSnapshot.individualByOptionId,
        )) {
          await tx.customIndividualScoringRule.create({
            data: {
              customQuestionId: createdCustom.id,
              customAnswerOptionId: optId,
              points: new Prisma.Decimal(points),
            },
          });
        }

        for (const pair of customScoringSnapshot.compatibilityPairs) {
          await tx.customCompatibilityScoringRule.create({
            data: {
              customQuestionId: createdCustom.id,
              optionAId: pair.optionAId,
              optionBId: pair.optionBId,
              compatibilityPoints: new Prisma.Decimal(pair.compatibilityPoints),
              isExactMatch: pair.isExactMatch,
            },
          });
        }

        await tx.assessmentQuestion.create({
          data: {
            assessmentId: createdAssessment.id,
            sourceType: AssessmentQuestionSource.CUSTOM,
            customQuestionId: createdCustom.id,
            displayOrder: displayOrder++,
            importanceWeightSnapshot: new Prisma.Decimal(customDefaultWeight),
            questionTranslationsSnapshot:
              questionTranslationsSnapshot as unknown as Prisma.InputJsonValue,
            answerOptionsSnapshot:
              answerOptionsSnapshot as unknown as Prisma.InputJsonValue,
            scoringRulesSnapshot:
              customScoringSnapshot as unknown as Prisma.InputJsonValue,
          },
        });
      }

      if (input.saveAsTemplateName) {
        if (customQuestions.length === 0) {
          throw new AppError(
            'Cannot save an empty template without custom questions',
            400,
          );
        }

        await tx.savedTemplate.create({
          data: {
            ownerId: creator.id,
            name: input.saveAsTemplateName,
            customQuestions: {
              create: buildTemplateCustomQuestionRecords(
                customQuestions,
                creator.preferredLanguage,
              ),
            },
          },
        });
      }

      const fullAssessment = await tx.assessment.findUnique({
        where: { id: createdAssessment.id },
        include: assessmentInclude,
      });

      if (!fullAssessment) {
        throw new AppError('Failed to load created assessment', 500);
      }

      return toAssessmentDetailDto(fullAssessment);
    };

    return generationMode === AssessmentGenerationMode.PERSONALIZED_AI
      ? prisma.$transaction(runTx, { timeout: 60000 })
      : prisma.$transaction(runTx);
  },

  /**
   * Regenerates fresh non-custom questions for an eligible DRAFT assessment before
   * acceptance or answer submission, preserving configuration, scoring rules,
   * custom questions, and allowances without duplicating assessment records.
   */
  async regenerateAssessmentQuestions(
    assessmentId: string,
    creatorUserId: string,
    randomFraction?: () => number,
    fetchImpl?: Parameters<
      typeof aiService.generatePersonalizedAssessmentBatch
    >[0]['fetchImpl'],
  ): Promise<AssessmentDetailDto> {
    const existing = await prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: assessmentInclude,
    });

    if (!existing || existing.deletedAt !== null) {
      throw new AppError('Assessment not found', 404);
    }

    if (existing.creatorId !== creatorUserId) {
      throw new AppError(
        'Only the assessment creator can regenerate questions',
        403,
      );
    }

    if (existing.status !== AssessmentStatus.DRAFT) {
      throw new AppError(
        'Questions can only be regenerated while the assessment is in DRAFT status',
        409,
        { code: 'REGENERATION_NOT_ELIGIBLE' },
      );
    }

    const answerRepo = (prisma as typeof prisma).assessmentAnswer;
    if (answerRepo && typeof answerRepo.count === 'function') {
      const submittedCount = await answerRepo.count({
        where: { assessmentId },
      });
      if (submittedCount > 0) {
        throw new AppError(
          'Cannot regenerate questions after answers have been submitted',
          409,
          { code: 'ANSWERS_ALREADY_SUBMITTED' },
        );
      }
    }

    const invitedParticipant = existing.participants.find(
      (p) => p.role === ParticipantRole.INVITED,
    );
    const creatorParticipant = existing.participants.find(
      (p) => p.role === ParticipantRole.CREATOR,
    );

    if (!creatorParticipant) {
      throw new AppError('Creator participant record missing', 500);
    }

    if (!invitedParticipant || !existing.religionCombination) {
      throw new AppError(
        'Shareable-link assessments generate fresh questions automatically when your partner joins',
        400,
        { code: 'PARTNER_NOT_BOUND_YET' },
      );
    }

    // Collect existing questions on this assessment + recent creator assessments to prevent repetition
    const avoidQuestionTexts: string[] = [];
    const excludeStandardQuestionIds: string[] = [];
    for (const aq of existing.questions) {
      if (aq.sourceType === AssessmentQuestionSource.CUSTOM) {
        continue;
      }
      if (aq.standardQuestionId) {
        excludeStandardQuestionIds.push(aq.standardQuestionId);
      }
      const snapshot = aq.questionTranslationsSnapshot as Record<
        string,
        { text?: string }
      > | null;
      const enText = snapshot?.[Language.ENGLISH]?.text?.trim();
      if (enText) {
        avoidQuestionTexts.push(enText);
      }
    }

    const aqRepo = (prisma as typeof prisma).assessmentQuestion;
    if (aqRepo && typeof aqRepo.findMany === 'function') {
      try {
        const recentAqs = await aqRepo.findMany({
          where: {
            assessment: {
              creatorId: creatorUserId,
              deletedAt: null,
            },
            sourceType: {
              not: AssessmentQuestionSource.CUSTOM,
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
          select: {
            standardQuestionId: true,
            questionTranslationsSnapshot: true,
          },
        });
        for (const row of recentAqs) {
          if (
            row.standardQuestionId &&
            !excludeStandardQuestionIds.includes(row.standardQuestionId)
          ) {
            excludeStandardQuestionIds.push(row.standardQuestionId);
          }
          const snap = row.questionTranslationsSnapshot as Record<
            string,
            { text?: string }
          > | null;
          const en = snap?.[Language.ENGLISH]?.text?.trim();
          if (en && !avoidQuestionTexts.includes(en)) {
            avoidQuestionTexts.push(en);
          }
        }
      } catch {
        // Recent-history de-duplication is best-effort for minimal test stubs
      }
    }

    let regenerationAttempt = 1;
    const batchRepo = (prisma as typeof prisma).aiGenerationBatch;
    if (batchRepo && typeof batchRepo.count === 'function') {
      try {
        regenerationAttempt =
          (await batchRepo.count({ where: { assessmentId } })) + 1;
      } catch {
        regenerationAttempt = 1;
      }
    }

    const generationMode =
      (existing as { generationMode?: AssessmentGenerationMode }).generationMode ??
      AssessmentGenerationMode.PREGENERATED;

    const selectedCategoryIds = Array.isArray(existing.selectedCategories)
      ? existing.selectedCategories.map((sc) => sc.categoryId)
      : [];

    if (generationMode === AssessmentGenerationMode.PERSONALIZED_AI) {
      const selectedCategories = await validateAndLoadCategoriesInTx(
        prisma,
        selectedCategoryIds,
        true,
      );

      const profileRepo = (prisma as typeof prisma).userProfile;
      if (!profileRepo || typeof profileRepo.findUnique !== 'function') {
        throw new AppError('User profile repository is unavailable', 503);
      }

      const creatorProfile = await profileRepo.findUnique({
        where: { userId: existing.creatorId },
        select: {
          isCompleted: true,
          personalSummary: true,
          personalityTraits: true,
          valuesAndPriorities: true,
          relationshipExpectations: true,
        },
      });
      if (!creatorProfile?.isCompleted) {
        throw new AppError(
          'Please complete and save your profile before creating this assessment',
          400,
          { code: 'CREATOR_PROFILE_INCOMPLETE' },
        );
      }

      let partnerProfile: {
        isCompleted: boolean;
        personalSummary: string | null;
        personalityTraits: string | null;
        valuesAndPriorities: string | null;
        relationshipExpectations: string | null;
      } | null = null;

      if (existing.assessmentType !== AssessmentType.GETTING_TO_KNOW_EACH_OTHER) {
        partnerProfile = await profileRepo.findUnique({
          where: { userId: invitedParticipant.userId },
          select: {
            isCompleted: true,
            personalSummary: true,
            personalityTraits: true,
            valuesAndPriorities: true,
            relationshipExpectations: true,
          },
        });
        if (!partnerProfile?.isCompleted) {
          throw new AppError(
            'Your partner must complete their saved profile before creating this assessment',
            400,
            { code: 'PARTNER_PROFILE_INCOMPLETE' },
          );
        }
      }

      // Generate & validate OUTSIDE the DB write transaction so existing questions are untouched on AI errors
      const batchResult = await aiService.generatePersonalizedAssessmentBatch({
        assessmentType: existing.assessmentType,
        religionCombinationCode: existing.religionCombination.code,
        selectedCategories,
        count: existing.questionCount,
        customInstructions: existing.customInstructions ?? null,
        avoidQuestions: avoidQuestionTexts,
        regenerationAttempt,
        creatorProfile,
        partnerProfile,
        fetchImpl,
      });

      return prisma.$transaction(
        async (tx) => {
          const fresh = await tx.assessment.findUnique({
            where: { id: assessmentId },
            select: { status: true, deletedAt: true },
          });
          if (
            !fresh ||
            fresh.deletedAt !== null ||
            fresh.status !== AssessmentStatus.DRAFT
          ) {
            throw new AppError(
              'Questions can only be regenerated while the assessment is in DRAFT status',
              409,
              { code: 'REGENERATION_NOT_ELIGIBLE' },
            );
          }

          await tx.assessmentQuestion.deleteMany({
            where: {
              assessmentId,
              sourceType: {
                in: [
                  AssessmentQuestionSource.STANDARD,
                  AssessmentQuestionSource.PERSONALIZED_AI,
                ],
              },
            },
          });

          const pqRepo = (tx as typeof prisma).personalizedQuestion;
          if (pqRepo && typeof pqRepo.deleteMany === 'function') {
            await pqRepo.deleteMany({
              where: {
                assessmentId,
                promotedQuestionId: null,
              },
            });
          }

          const txBatchRepo = (tx as typeof prisma).aiGenerationBatch;
          if (txBatchRepo && typeof txBatchRepo.create === 'function') {
            await txBatchRepo.create({
              data: {
                target: AiGenerationTarget.ASSESSMENT_TAILORED,
                assessmentType: existing.assessmentType,
                religionCombinationCode: existing.religionCombination!.code,
                assessmentId,
                requestedByUserId: creatorUserId,
                model: batchResult.model,
                requestedCount: existing.questionCount,
                promptInstructions: batchResult.promptInstructions,
                rawResponseSummary: batchResult.usageSummary,
                status: 'COMPLETED',
              },
            });
          }

          let displayOrder = 1;
          for (const candidate of batchResult.candidates) {
            const textsToScreen: Array<{
              text: string;
              language?: Language | null;
            }> = [];
            for (const lang of [
              Language.ENGLISH,
              Language.AFAN_OROMO,
              Language.AMHARIC,
            ] as const) {
              textsToScreen.push({
                text: candidate.translationsJson[lang].text,
                language: lang,
              });
              for (const opt of candidate.optionsJson) {
                textsToScreen.push({
                  text: opt.translations[lang].label,
                  language: lang,
                });
              }
            }

            const matchedTerms =
              await moderationService.findMatchingProhibitedTermsInTx(
                tx,
                textsToScreen,
              );

            const moderationStatus =
              matchedTerms.length > 0
                ? CustomQuestionModerationStatus.PENDING
                : CustomQuestionModerationStatus.APPROVED;

            const sortedOptions = [...candidate.optionsJson].sort(
              (a, b) => a.displayOrder - b.displayOrder,
            );

            const createdPq = await tx.personalizedQuestion.create({
              data: {
                assessmentId,
                creatorId: creatorUserId,
                categoryId: candidate.categoryId,
                assessmentType: existing.assessmentType,
                religionCombinationCode: existing.religionCombination!.code,
                translationsJson:
                  candidate.translationsJson as unknown as Prisma.InputJsonValue,
                rationale: candidate.rationale,
                moderationStatus,
                ...(matchedTerms.length > 0
                  ? {
                      prohibitedTermMatches:
                        matchedTerms as unknown as Prisma.InputJsonValue,
                    }
                  : {}),
                options: {
                  create: sortedOptions.map((opt) => ({
                    optionKey: opt.optionKey,
                    displayOrder: opt.displayOrder,
                    translationsJson:
                      opt.translations as unknown as Prisma.InputJsonValue,
                  })),
                },
              },
              include: {
                options: {
                  orderBy: { displayOrder: 'asc' },
                },
              },
            });

            const scoringSnapshot =
              customScoringService.validateAndBuildSnapshotForOptions(
                createdPq.options.map((o) => ({
                  id: o.id,
                  displayOrder: o.displayOrder,
                })),
                batchResult.scoringConfig,
              );

            const answerOptionsSnapshot = createdPq.options.map((o) => {
              const translations = o.translationsJson as Record<
                string,
                { label: string }
              >;
              return {
                id: o.id,
                optionKey: o.optionKey,
                displayOrder: o.displayOrder,
                optionText: translations[Language.ENGLISH]?.label ?? o.optionKey,
                translations,
              };
            });

            await tx.assessmentQuestion.create({
              data: {
                assessmentId,
                sourceType: AssessmentQuestionSource.PERSONALIZED_AI,
                personalizedQuestionId: createdPq.id,
                displayOrder: displayOrder++,
                importanceWeightSnapshot: new Prisma.Decimal(
                  batchResult.defaultWeight,
                ),
                questionTranslationsSnapshot:
                  candidate.translationsJson as unknown as Prisma.InputJsonValue,
                answerOptionsSnapshot:
                  answerOptionsSnapshot as unknown as Prisma.InputJsonValue,
                scoringRulesSnapshot:
                  scoringSnapshot as unknown as Prisma.InputJsonValue,
              },
            });
          }

          const refreshed = await tx.assessment.findUnique({
            where: { id: assessmentId },
            include: assessmentInclude,
          });
          if (!refreshed) {
            throw new AppError('Failed to load regenerated assessment', 500);
          }
          return toAssessmentDetailDto(refreshed);
        },
        { timeout: 60000 },
      );
    }

    // PREGENERATED regeneration
    const requiredLanguages = Array.from(
      new Set([
        creatorParticipant.languageSnapshot,
        invitedParticipant.languageSnapshot,
      ]),
    );

    return prisma.$transaction(async (tx) => {
      const fresh = await tx.assessment.findUnique({
        where: { id: assessmentId },
        select: { status: true, deletedAt: true },
      });
      if (
        !fresh ||
        fresh.deletedAt !== null ||
        fresh.status !== AssessmentStatus.DRAFT
      ) {
        throw new AppError(
          'Questions can only be regenerated while the assessment is in DRAFT status',
          409,
          { code: 'REGENERATION_NOT_ELIGIBLE' },
        );
      }

      if (selectedCategoryIds.length > 0) {
        await validateAndLoadCategoriesInTx(tx, selectedCategoryIds, true);
      }

      await tx.assessmentQuestion.deleteMany({
        where: {
          assessmentId,
          sourceType: {
            in: [
              AssessmentQuestionSource.STANDARD,
              AssessmentQuestionSource.PERSONALIZED_AI,
            ],
          },
        },
      });

      await selectAndSnapshotStandardQuestionsInTx(tx, {
        assessmentId,
        religionCombinationId: existing.religionCombination!.id,
        religionCombinationCode: existing.religionCombination!.code,
        combinationQuestionProportion: Number(
          existing.religionCombination!.questionProportion,
        ),
        questionCount: existing.questionCount,
        requiredLanguages,
        assessmentType: existing.assessmentType,
        ...(selectedCategoryIds.length > 0
          ? { categoryIds: selectedCategoryIds }
          : {}),
        excludeQuestionIds: excludeStandardQuestionIds,
        startingDisplayOrder: 1,
        randomFraction,
      });

      const refreshed = await tx.assessment.findUnique({
        where: { id: assessmentId },
        include: assessmentInclude,
      });
      if (!refreshed) {
        throw new AppError('Failed to load regenerated assessment', 500);
      }
      return toAssessmentDetailDto(refreshed);
    });
  },

  /**
   * Lists assessment metadata for admins without exposing private participant answers.
   */
  async listAssessmentsAdmin(filters: {
    status?: AssessmentStatus;
    search?: string;
  }) {
    const clean = filters.search?.trim();
    const matchedCombinationCode = clean
      ? (Object.values(ReligionCombinationCode).find(
          (code) => code === clean.toUpperCase(),
        ) ?? null)
      : null;

    const rows = await prisma.assessment.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(clean
          ? {
              OR: [
                {
                  participants: {
                    some: {
                      user: {
                        displayName: { contains: clean, mode: 'insensitive' },
                      },
                    },
                  },
                },
                ...(matchedCombinationCode
                  ? [
                      {
                        religionCombination: {
                          code: matchedCombinationCode,
                        },
                      },
                    ]
                  : []),
              ],
            }
          : {}),
      },
      include: {
        religionCombination: { select: { code: true } },
        participants: {
          select: {
            role: true,
            status: true,
            languageSnapshot: true,
            user: { select: { id: true, displayName: true } },
          },
        },
        _count: { select: { questions: true, customQuestions: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });

    return rows.map((a) => ({
      id: a.id,
      status: a.status,
      assessmentType:
        (a as { assessmentType?: AssessmentType }).assessmentType ??
        AssessmentType.PARTNERS,
      hasCustomInstructions: Boolean(
        (a as { customInstructions?: string | null }).customInstructions,
      ),
      religionCombinationCode: a.religionCombination?.code ?? null,
      questionCount: a._count.questions,
      customQuestionCount: a._count.customQuestions,
      participants: a.participants.map((p) => ({
        userId: p.user.id,
        displayName: p.user.displayName,
        role: p.role,
        status: p.status,
        language: p.languageSnapshot,
      })),
      createdAt: a.createdAt,
      acceptedAt: a.acceptedAt,
      startedAt: a.startedAt,
      completedAt: a.completedAt,
      expiresAt: a.expiresAt,
      cancelledAt: a.cancelledAt,
    }));
  },

  /**
   * Retrieves an independent assessment by ID (without exposing participant dateOfBirth).
   */
  async getAssessmentById(assessmentId: string): Promise<AssessmentDetailDto> {
    const assessment = await prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: assessmentInclude,
    });

    if (!assessment) {
      throw new AppError('Assessment not found', 404);
    }

    return toAssessmentDetailDto(assessment);
  },

  /**
   * Lists assessments created by a user.
   */
  async listAssessmentsByCreator(creatorUserId: string): Promise<AssessmentDetailDto[]> {
    const assessments = await prisma.assessment.findMany({
      where: { creatorId: creatorUserId, deletedAt: null },
      include: assessmentInclude,
      orderBy: { createdAt: 'desc' },
    });

    return assessments.map(toAssessmentDetailDto);
  },

  /**
   * Saves an immutable reusable custom-question template for a user.
   */
  async createTemplate(input: CreateTemplateInput): Promise<SavedTemplateDto> {
    if (
      input.customQuestions.length === 0 ||
      input.customQuestions.length > MAX_CUSTOM_QUESTIONS_LIMIT
    ) {
      throw new AppError(
        `Templates must contain between 1 and ${MAX_CUSTOM_QUESTIONS_LIMIT} custom questions`,
        400,
      );
    }

    const owner = await prisma.user.findUnique({
      where: { id: input.ownerUserId },
      select: { id: true, accountStatus: true, preferredLanguage: true },
    });

    if (!owner) {
      throw new AppError('Template owner user not found', 404);
    }
    if (owner.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('Only active users can create templates', 403);
    }

    const created = await prisma.savedTemplate.create({
      data: {
        ownerId: owner.id,
        name: input.name,
        customQuestions: {
          create: buildTemplateCustomQuestionRecords(
            input.customQuestions,
            owner.preferredLanguage,
          ),
        },
      },
      include: {
        customQuestions: {
          orderBy: { slotNumber: 'asc' },
        },
      },
    });

    return toSavedTemplateDto(created);
  },

  /**
   * Lists saved templates belonging exclusively to `ownerUserId`.
   */
  async listTemplatesByOwner(ownerUserId: string): Promise<SavedTemplateDto[]> {
    const owner = await prisma.user.findUnique({
      where: { id: ownerUserId },
      select: { id: true, accountStatus: true },
    });
    if (!owner || owner.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('Only active users can access templates', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const templates = await prisma.savedTemplate.findMany({
      where: { ownerId: ownerUserId },
      include: {
        customQuestions: {
          orderBy: { slotNumber: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return templates.map(toSavedTemplateDto);
  },

  /**
   * Retrieves a template while enforcing strict ownership protection.
   */
  async getTemplateById(
    ownerUserId: string,
    templateId: string,
  ): Promise<SavedTemplateDto> {
    const owner = await prisma.user.findUnique({
      where: { id: ownerUserId },
      select: { id: true, accountStatus: true },
    });
    if (!owner || owner.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('Only active users can access templates', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const template = await prisma.savedTemplate.findUnique({
      where: { id: templateId },
      include: {
        customQuestions: {
          orderBy: { slotNumber: 'asc' },
        },
      },
    });

    if (!template) {
      throw new AppError('Template not found', 404);
    }

    if (template.ownerId !== ownerUserId) {
      throw new AppError('You do not have permission to access this template', 403);
    }

    return toSavedTemplateDto(template);
  },

  /**
   * Deletes a saved template owned by `ownerUserId` without deleting assessments created from it.
   */
  async deleteTemplate(
    ownerUserId: string,
    templateId: string,
  ): Promise<{ deletedTemplateId: string }> {
    const owner = await prisma.user.findUnique({
      where: { id: ownerUserId },
      select: { id: true, accountStatus: true },
    });
    if (!owner || owner.accountStatus !== AccountStatus.ACTIVE) {
      throw new AppError('Only active users can manage templates', 403, {
        code: 'ACCOUNT_INACTIVE',
      });
    }

    const template = await prisma.savedTemplate.findUnique({
      where: { id: templateId },
      select: { id: true, ownerId: true },
    });

    if (!template) {
      throw new AppError('Template not found', 404);
    }

    if (template.ownerId !== ownerUserId) {
      throw new AppError('You do not have permission to delete this template', 403);
    }

    await prisma.savedTemplate.delete({
      where: { id: templateId },
    });

    return { deletedTemplateId: templateId };
  },

  /**
   * Creates a fresh independent assessment from a saved template with newly randomized standard questions.
   */
  async createAssessmentFromTemplate(
    input: UseTemplateInput,
    randomFraction?: () => number,
  ): Promise<AssessmentDetailDto> {
    const template = await this.getTemplateById(input.ownerUserId, input.templateId);

    const customQuestions: CreateCustomQuestionInput[] =
      input.customQuestionsOverride ??
      template.customQuestions.map((tcq) => {
        const translations: Array<{ language: Language; text: string }> = [];
        if (
          tcq.translationsSnapshot &&
          typeof tcq.translationsSnapshot === 'object' &&
          !Array.isArray(tcq.translationsSnapshot)
        ) {
          for (const [langKey, entry] of Object.entries(
            tcq.translationsSnapshot as Record<string, unknown>,
          )) {
            if (
              Object.values(Language).includes(langKey as Language) &&
              entry &&
              typeof entry === 'object' &&
              typeof (entry as { text?: unknown }).text === 'string'
            ) {
              translations.push({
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
          ...(translations.length > 0 ? { translations } : {}),
          options: rawOptions.map((opt) => {
            const optTranslations: Array<{ language: Language; label: string }> = [];
            if (opt.translations && typeof opt.translations === 'object') {
              for (const [langKey, entry] of Object.entries(opt.translations)) {
                if (
                  Object.values(Language).includes(langKey as Language) &&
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
      },
    );

    return this.createAssessment(
      {
        creatorUserId: input.ownerUserId,
        partnerUserId: input.partnerUserId,
        assessmentType: input.assessmentType,
        generationMode: input.generationMode,
        categoryIds: input.categoryIds,
        questionCount: input.questionCount,
        customQuestions,
        customInstructions: input.customInstructions,
        sourceTemplateId: template.id,
      },
      randomFraction,
    );
  },
};
