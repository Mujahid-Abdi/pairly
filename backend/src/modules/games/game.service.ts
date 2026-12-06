import {
  AdminRoleCode,
  GameAnswerType,
  GameContentSource,
  GameContentTone,
  GameDifficulty,
  GameType,
  Language,
  Prisma,
  QuestionStatus,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import {
  generateGameQuestionsWithFallback,
  type FetchLike,
} from '../ai/ai.openrouter.client';
import { normalizeTextForComparison } from '../ai/ai.quality';
import { aiService } from '../ai/ai.service';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import { moderationService } from '../moderation/moderation.service';
import type {
  DailyChallengeDto,
  GameCategoryDto,
  GameDuplicateConflictDto,
  GameOverviewStatsDto,
  GameQuestionDto,
} from './game.types';
import { defaultAnswerTypeForGame } from './game.validation';
import { detectGameQuestionDuplicates } from './gameDuplicate.service';

function assertGameContentManageAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.role === AdminRoleCode.QUESTION_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.QUESTIONS_MANAGE));

  if (!authorized) {
    throw new AppError(
      'Insufficient permissions to manage Pairly game content',
      403,
    );
  }
}

const ALL_LANGUAGES: readonly Language[] = [
  Language.ENGLISH,
  Language.AFAN_OROMO,
  Language.AMHARIC,
];

const gameQuestionInclude = {
  category: {
    select: { code: true, nameEn: true },
  },
  translations: {
    orderBy: { language: 'asc' as const },
  },
  choices: {
    orderBy: { displayOrder: 'asc' as const },
    include: {
      translations: {
        orderBy: { language: 'asc' as const },
      },
    },
  },
  moderationRecords: {
    orderBy: { createdAt: 'desc' as const },
    include: {
      moderatorAdmin: {
        select: { displayName: true },
      },
    },
  },
};

function toGameQuestionDto(row: any): GameQuestionDto {
  const translations = (row.translations ?? []).map((t: any) => ({
    id: t.id,
    language: t.language as Language,
    text: t.text,
    promptHint: t.promptHint ?? null,
    isActive: Boolean(t.isActive),
  }));

  const availableLanguages = ALL_LANGUAGES.filter((lang) =>
    translations.some(
      (t: any) => t.language === lang && t.isActive && t.text.trim().length > 0,
    ),
  );

  const languageCompleteness =
    availableLanguages.length === ALL_LANGUAGES.length
      ? 'COMPLETE_TRILINGUAL'
      : 'PARTIAL';

  return {
    id: row.id,
    gameType: row.gameType,
    categoryId: row.categoryId,
    categoryCode: row.category?.code ?? null,
    categoryNameEn: row.category?.nameEn ?? null,
    answerType: row.answerType,
    tone: row.tone,
    difficulty: row.difficulty,
    tags: Array.isArray(row.tags) ? row.tags : [],
    source: row.source,
    moderationStatus: row.moderationStatus,
    isActive: Boolean(row.isActive),
    hasProhibitedTermMatch: Boolean(row.hasProhibitedTermMatch),
    prohibitedTermMatches: row.prohibitedTermMatches ?? null,
    duplicateConflicts: Array.isArray(row.duplicateConflicts)
      ? (row.duplicateConflicts as GameDuplicateConflictDto[])
      : null,
    aiBatchId: row.aiBatchId ?? null,
    createdByAdminId: row.createdByAdminId ?? null,
    createdByUserId: row.createdByUserId ?? null,
    reviewedByAdminId: row.reviewedByAdminId ?? null,
    reviewedAt: row.reviewedAt ?? null,
    reviewNotes: row.reviewNotes ?? null,
    archivedAt: row.archivedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    translations,
    choices: (row.choices ?? []).map((c: any) => ({
      id: c.id,
      choiceKey: c.choiceKey,
      displayOrder: c.displayOrder,
      isActive: Boolean(c.isActive),
      translations: (c.translations ?? []).map((ct: any) => ({
        id: ct.id,
        language: ct.language as Language,
        label: ct.label,
      })),
    })),
    languageCompleteness,
    availableLanguages,
    ...(Array.isArray(row.moderationRecords)
      ? {
          moderationRecords: row.moderationRecords.map((mr: any) => ({
            id: mr.id,
            moderatorAdminId: mr.moderatorAdminId,
            moderatorName: mr.moderatorAdmin?.displayName ?? null,
            fromStatus: mr.fromStatus,
            toStatus: mr.toStatus,
            reason: mr.reason ?? null,
            createdAt: mr.createdAt,
          })),
        }
      : {}),
  };
}

function validateChoicesMatchTranslations(
  gameType: GameType,
  translations: Array<{ language: Language; text: string }>,
  choices: Array<{
    choiceKey: string;
    displayOrder: number;
    translations: Array<{ language: Language; label: string }>;
  }>,
): void {
  if (gameType !== GameType.WOULD_YOU_RATHER) {
    return;
  }

  if (choices.length !== 2) {
    throw new AppError(
      'WOULD_YOU_RATHER questions must have strictly 2 choices (CHOICE_A and CHOICE_B)',
      400,
    );
  }

  const choiceA = choices.find((c) => c.choiceKey === 'CHOICE_A') ?? choices[0]!;
  const choiceB = choices.find((c) => c.choiceKey === 'CHOICE_B') ?? choices[1]!;

  for (const tr of translations) {
    const labelA = choiceA.translations.find((t) => t.language === tr.language)?.label?.trim();
    const labelB = choiceB.translations.find((t) => t.language === tr.language)?.label?.trim();
    if (!labelA || !labelB) {
      throw new AppError(
        `WOULD_YOU_RATHER choices must include ${tr.language} translations for both Choice A and Choice B`,
        400,
      );
    }
    if (normalizeTextForComparison(labelA) === normalizeTextForComparison(labelB)) {
      throw new AppError(
        `Choice A and Choice B must be distinct in ${tr.language}`,
        400,
      );
    }
  }
}

function collectGameModerationEntries(
  translations: Array<{ language: Language; text: string; promptHint?: string | null }>,
  choices: Array<{ translations: Array<{ language: Language; label: string }> }>,
): Array<{ text: string; language?: Language | null }> {
  const entries: Array<{ text: string; language?: Language | null }> = [];
  for (const tr of translations) {
    entries.push({ text: tr.text, language: tr.language });
    if (tr.promptHint) {
      entries.push({ text: tr.promptHint, language: tr.language });
    }
  }
  for (const choice of choices) {
    for (const ct of choice.translations) {
      entries.push({ text: ct.label, language: ct.language });
    }
  }
  return entries;
}

export const gameService = {
  async getOverview(actor: AuthenticatedAdmin): Promise<GameOverviewStatsDto> {
    assertGameContentManageAccess(actor);

    const rows = await prisma.gameQuestion.findMany({
      select: {
        id: true,
        gameType: true,
        tone: true,
        moderationStatus: true,
        isActive: true,
        translations: {
          select: {
            language: true,
            isActive: true,
          },
        },
      },
    });

    const byGameType: Record<GameType, number> = {
      QUICK_FIRE: 0,
      WOULD_YOU_RATHER: 0,
      WHO_IS_MORE_LIKELY: 0,
      DAILY_QUESTION: 0,
      DAILY_CHALLENGE: 0,
    };
    const byLanguage: Record<Language, number> = {
      ENGLISH: 0,
      AFAN_OROMO: 0,
      AMHARIC: 0,
    };
    const byTone: Record<GameContentTone, number> = {
      FUNNY_PLAYFUL: 0,
      THOUGHTFUL: 0,
    };

    let approvedQuestions = 0;
    let draftQuestions = 0;
    let pendingReviewQuestions = 0;
    let rejectedQuestions = 0;
    let archivedQuestions = 0;
    let activeApprovedQuestions = 0;

    for (const row of rows) {
      byGameType[row.gameType] += 1;
      byTone[row.tone] += 1;

      if (row.moderationStatus === QuestionStatus.APPROVED) {
        approvedQuestions += 1;
        if (row.isActive) activeApprovedQuestions += 1;
      } else if (row.moderationStatus === QuestionStatus.DRAFT) {
        draftQuestions += 1;
      } else if (row.moderationStatus === QuestionStatus.PENDING_REVIEW) {
        pendingReviewQuestions += 1;
      } else if (row.moderationStatus === QuestionStatus.REJECTED) {
        rejectedQuestions += 1;
      } else if (row.moderationStatus === QuestionStatus.ARCHIVED) {
        archivedQuestions += 1;
      }

      const seenLangs = new Set<Language>();
      for (const tr of row.translations) {
        if (tr.isActive && !seenLangs.has(tr.language)) {
          seenLangs.add(tr.language);
          byLanguage[tr.language] += 1;
        }
      }
    }

    const totalQuestions = rows.length;
    const funnyPlayfulPercent =
      totalQuestions > 0
        ? Math.round((byTone.FUNNY_PLAYFUL / totalQuestions) * 100)
        : 75;
    const thoughtfulPercent =
      totalQuestions > 0 ? 100 - funnyPlayfulPercent : 25;

    return {
      totalQuestions,
      approvedQuestions,
      draftQuestions,
      pendingReviewQuestions,
      rejectedQuestions,
      archivedQuestions,
      activeApprovedQuestions,
      byGameType,
      byLanguage,
      byTone,
      funnyPlayfulPercent,
      thoughtfulPercent,
    };
  },

  async listCategories(actor: AuthenticatedAdmin): Promise<GameCategoryDto[]> {
    assertGameContentManageAccess(actor);
    return prisma.gameCategory.findMany({
      orderBy: [{ displayOrder: 'asc' }, { nameEn: 'asc' }],
    });
  },

  async createCategory(
    actor: AuthenticatedAdmin,
    input: {
      code: string;
      nameEn: string;
      nameOm: string;
      nameAm: string;
      description?: string;
      displayOrder?: number;
      isActive?: boolean;
    },
    ipAddress?: string,
  ): Promise<GameCategoryDto> {
    assertGameContentManageAccess(actor);

    const existing = await prisma.gameCategory.findUnique({
      where: { code: input.code },
    });
    if (existing) {
      throw new AppError(`Game category ${input.code} already exists`, 409);
    }

    return prisma.$transaction(async (tx) => {
      const created = await tx.gameCategory.create({
        data: {
          code: input.code,
          nameEn: input.nameEn,
          nameOm: input.nameOm,
          nameAm: input.nameAm,
          description: input.description ?? null,
          displayOrder: input.displayOrder ?? 0,
          isActive: input.isActive ?? true,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_CATEGORY_CREATED',
          entityType: 'GameCategory',
          entityId: created.id,
          metadata: { code: created.code },
          ipAddress: ipAddress ?? null,
        },
      });

      return created;
    });
  },

  async updateCategory(
    actor: AuthenticatedAdmin,
    categoryId: string,
    input: {
      nameEn?: string;
      nameOm?: string;
      nameAm?: string;
      description?: string | null;
      displayOrder?: number;
      isActive?: boolean;
    },
    ipAddress?: string,
  ): Promise<GameCategoryDto> {
    assertGameContentManageAccess(actor);

    const existing = await prisma.gameCategory.findUnique({
      where: { id: categoryId },
    });
    if (!existing) {
      throw new AppError('Game category not found', 404);
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.gameCategory.update({
        where: { id: categoryId },
        data: input,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_CATEGORY_UPDATED',
          entityType: 'GameCategory',
          entityId: updated.id,
          metadata: { code: updated.code },
          ipAddress: ipAddress ?? null,
        },
      });

      return updated;
    });
  },

  async listQuestions(
    actor: AuthenticatedAdmin,
    filters: {
      gameType?: GameType;
      categoryId?: string;
      moderationStatus?: QuestionStatus;
      source?: GameContentSource;
      language?: Language;
      languageCompleteness?: 'COMPLETE_TRILINGUAL' | 'PARTIAL';
      isActive?: boolean;
      search?: string;
    },
  ): Promise<GameQuestionDto[]> {
    assertGameContentManageAccess(actor);

    const rows = await prisma.gameQuestion.findMany({
      where: {
        ...(filters.gameType ? { gameType: filters.gameType } : {}),
        ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        ...(filters.moderationStatus
          ? { moderationStatus: filters.moderationStatus }
          : {}),
        ...(filters.source ? { source: filters.source } : {}),
        ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
        ...(filters.language
          ? {
              translations: {
                some: { language: filters.language, isActive: true },
              },
            }
          : {}),
      },
      include: gameQuestionInclude,
      orderBy: [{ createdAt: 'desc' }],
      take: 300,
    });

    let dtos = rows.map(toGameQuestionDto);

    if (filters.languageCompleteness) {
      dtos = dtos.filter(
        (d) => d.languageCompleteness === filters.languageCompleteness,
      );
    }

    if (filters.search) {
      const clean = filters.search.trim().toLowerCase();
      dtos = dtos.filter((d) => {
        const inTranslations = d.translations.some(
          (t) =>
            t.text.toLowerCase().includes(clean) ||
            (t.promptHint?.toLowerCase().includes(clean) ?? false),
        );
        const inChoices = d.choices.some((c) =>
          c.translations.some((ct) => ct.label.toLowerCase().includes(clean)),
        );
        const inTags = d.tags.some((tag) => tag.toLowerCase().includes(clean));
        return inTranslations || inChoices || inTags;
      });
    }

    return dtos;
  },

  async getQuestionById(
    actor: AuthenticatedAdmin,
    questionId: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    const row = await prisma.gameQuestion.findUnique({
      where: { id: questionId },
      include: gameQuestionInclude,
    });
    if (!row) {
      throw new AppError('Game question not found', 404);
    }
    return toGameQuestionDto(row);
  },

  async createQuestion(
    actor: AuthenticatedAdmin,
    input: {
      gameType: GameType;
      categoryId: string;
      answerType?: GameAnswerType;
      tone: GameContentTone;
      difficulty: GameDifficulty;
      tags: string[];
      submitForReview?: boolean;
      allowDuplicateOverride?: boolean;
      translations: Array<{
        language: Language;
        text: string;
        promptHint?: string | null;
        isActive?: boolean;
      }>;
      choices: Array<{
        choiceKey: 'CHOICE_A' | 'CHOICE_B';
        displayOrder: number;
        isActive?: boolean;
        translations: Array<{ language: Language; label: string }>;
      }>;
    },
    ipAddress?: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    const category = await prisma.gameCategory.findUnique({
      where: { id: input.categoryId },
    });
    if (!category || !category.isActive) {
      throw new AppError('Selected game category is missing or inactive', 400);
    }

    const answerType = input.answerType ?? defaultAnswerTypeForGame(input.gameType);
    validateChoicesMatchTranslations(
      input.gameType,
      input.translations,
      input.choices,
    );

    const initialStatus = input.submitForReview
      ? QuestionStatus.PENDING_REVIEW
      : QuestionStatus.DRAFT;

    return prisma.$transaction(async (tx) => {
      const conflicts = await detectGameQuestionDuplicates(input.translations, {
        db: tx,
      });

      if (conflicts.length > 0 && !input.allowDuplicateOverride) {
        throw new AppError(
          'Duplicate or near-duplicate game question detected. Review conflicts or override explicitly.',
          409,
          { code: 'GAME_QUESTION_DUPLICATE_CONFLICT', conflicts },
        );
      }

      const modEntries = collectGameModerationEntries(
        input.translations,
        input.choices,
      );
      const prohibitedMatches =
        await moderationService.findMatchingProhibitedTermsInTx(tx, modEntries);

      const created = await tx.gameQuestion.create({
        data: {
          gameType: input.gameType,
          categoryId: input.categoryId,
          answerType,
          tone: input.tone,
          difficulty: input.difficulty,
          tags: Array.from(new Set(input.tags.map((t) => t.trim().toLowerCase()))),
          source: GameContentSource.ADMIN,
          moderationStatus: initialStatus,
          isActive: true,
          hasProhibitedTermMatch: prohibitedMatches.length > 0,
          prohibitedTermMatches:
            prohibitedMatches.length > 0
              ? (prohibitedMatches as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          duplicateConflicts:
            conflicts.length > 0
              ? (conflicts as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          createdByAdminId: actor.id,
          translations: {
            create: input.translations.map((t) => ({
              language: t.language,
              text: t.text,
              promptHint: t.promptHint ?? null,
              isActive: t.isActive ?? true,
            })),
          },
          ...(input.choices.length > 0
            ? {
                choices: {
                  create: input.choices.map((c) => ({
                    choiceKey: c.choiceKey,
                    displayOrder: c.displayOrder,
                    isActive: c.isActive ?? true,
                    translations: {
                      create: c.translations.map((ct) => ({
                        language: ct.language,
                        label: ct.label,
                      })),
                    },
                  })),
                },
              }
            : {}),
          ...(input.submitForReview
            ? {
                moderationRecords: {
                  create: {
                    moderatorAdminId: actor.id,
                    fromStatus: QuestionStatus.DRAFT,
                    toStatus: QuestionStatus.PENDING_REVIEW,
                    reason: 'Submitted for review on creation',
                  },
                },
              }
            : {}),
        },
        include: gameQuestionInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_QUESTION_CREATED',
          entityType: 'GameQuestion',
          entityId: created.id,
          metadata: {
            gameType: created.gameType,
            status: created.moderationStatus,
            duplicateConflictsCount: conflicts.length,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toGameQuestionDto(created);
    });
  },

  async updateQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: {
      categoryId?: string;
      tone?: GameContentTone;
      difficulty?: GameDifficulty;
      tags?: string[];
      isActive?: boolean;
      allowDuplicateOverride?: boolean;
      translations?: Array<{
        language: Language;
        text: string;
        promptHint?: string | null;
        isActive?: boolean;
      }>;
      choices?: Array<{
        choiceKey: 'CHOICE_A' | 'CHOICE_B';
        displayOrder: number;
        isActive?: boolean;
        translations: Array<{ language: Language; label: string }>;
      }>;
    },
    ipAddress?: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    const existing = await prisma.gameQuestion.findUnique({
      where: { id: questionId },
      include: gameQuestionInclude,
    });
    if (!existing) {
      throw new AppError('Game question not found', 404);
    }

    if (input.categoryId) {
      const cat = await prisma.gameCategory.findUnique({
        where: { id: input.categoryId },
      });
      if (!cat) {
        throw new AppError('Target game category not found', 404);
      }
    }

    const nextTranslations =
      input.translations ??
      existing.translations.map((t) => ({
        language: t.language,
        text: t.text,
        promptHint: t.promptHint,
        isActive: t.isActive,
      }));
    const nextChoices =
      input.choices ??
      existing.choices.map((c) => ({
        choiceKey: c.choiceKey as 'CHOICE_A' | 'CHOICE_B',
        displayOrder: c.displayOrder,
        isActive: c.isActive,
        translations: c.translations.map((ct) => ({
          language: ct.language,
          label: ct.label,
        })),
      }));

    validateChoicesMatchTranslations(
      existing.gameType,
      nextTranslations,
      nextChoices,
    );

    return prisma.$transaction(async (tx) => {
      const conflicts = await detectGameQuestionDuplicates(nextTranslations, {
        db: tx,
        excludeQuestionId: questionId,
      });

      if (conflicts.length > 0 && !input.allowDuplicateOverride) {
        throw new AppError(
          'Updated game question matches or closely resembles an existing question',
          409,
          { code: 'GAME_QUESTION_DUPLICATE_CONFLICT', conflicts },
        );
      }

      const modEntries = collectGameModerationEntries(
        nextTranslations,
        nextChoices,
      );
      const prohibitedMatches =
        await moderationService.findMatchingProhibitedTermsInTx(tx, modEntries);

      if (input.translations) {
        await tx.gameQuestionTranslation.deleteMany({
          where: { gameQuestionId: questionId },
        });
        await tx.gameQuestionTranslation.createMany({
          data: input.translations.map((t) => ({
            gameQuestionId: questionId,
            language: t.language,
            text: t.text,
            promptHint: t.promptHint ?? null,
            isActive: t.isActive ?? true,
          })),
        });
      }

      if (input.choices) {
        await tx.gameQuestionChoice.deleteMany({
          where: { gameQuestionId: questionId },
        });
        for (const c of input.choices) {
          await tx.gameQuestionChoice.create({
            data: {
              gameQuestionId: questionId,
              choiceKey: c.choiceKey,
              displayOrder: c.displayOrder,
              isActive: c.isActive ?? true,
              translations: {
                create: c.translations.map((ct) => ({
                  language: ct.language,
                  label: ct.label,
                })),
              },
            },
          });
        }
      }

      const updated = await tx.gameQuestion.update({
        where: { id: questionId },
        data: {
          ...(input.categoryId ? { categoryId: input.categoryId } : {}),
          ...(input.tone ? { tone: input.tone } : {}),
          ...(input.difficulty ? { difficulty: input.difficulty } : {}),
          ...(input.tags
            ? {
                tags: Array.from(
                  new Set(input.tags.map((t) => t.trim().toLowerCase())),
                ),
              }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          hasProhibitedTermMatch: prohibitedMatches.length > 0,
          prohibitedTermMatches:
            prohibitedMatches.length > 0
              ? (prohibitedMatches as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
          duplicateConflicts:
            conflicts.length > 0
              ? (conflicts as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
        },
        include: gameQuestionInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_QUESTION_UPDATED',
          entityType: 'GameQuestion',
          entityId: questionId,
          metadata: { hasProhibitedTermMatch: updated.hasProhibitedTermMatch },
          ipAddress: ipAddress ?? null,
        },
      });

      return toGameQuestionDto(updated);
    });
  },

  async setQuestionActiveStatus(
    actor: AuthenticatedAdmin,
    questionId: string,
    isActive: boolean,
    ipAddress?: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    const existing = await prisma.gameQuestion.findUnique({
      where: { id: questionId },
    });
    if (!existing) {
      throw new AppError('Game question not found', 404);
    }

    if (isActive && existing.moderationStatus === QuestionStatus.ARCHIVED) {
      throw new AppError(
        'Archived game questions cannot be activated directly',
        409,
      );
    }

    const updated = await prisma.gameQuestion.update({
      where: { id: questionId },
      data: { isActive },
      include: gameQuestionInclude,
    });

    await prisma.adminAuditLog.create({
      data: {
        adminUserId: actor.id,
        action: isActive
          ? 'GAME_QUESTION_ACTIVATED'
          : 'GAME_QUESTION_DEACTIVATED',
        entityType: 'GameQuestion',
        entityId: questionId,
        ipAddress: ipAddress ?? null,
      },
    });

    return toGameQuestionDto(updated);
  },

  async submitForReview(
    actor: AuthenticatedAdmin,
    questionId: string,
    ipAddress?: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.gameQuestion.findUnique({
        where: { id: questionId },
      });
      if (!existing) {
        throw new AppError('Game question not found', 404);
      }
      if (existing.moderationStatus === QuestionStatus.ARCHIVED) {
        throw new AppError('Archived questions cannot be submitted for review', 409);
      }

      const updated = await tx.gameQuestion.update({
        where: { id: questionId },
        data: { moderationStatus: QuestionStatus.PENDING_REVIEW },
        include: gameQuestionInclude,
      });

      await tx.gameModerationRecord.create({
        data: {
          gameQuestionId: questionId,
          moderatorAdminId: actor.id,
          fromStatus: existing.moderationStatus,
          toStatus: QuestionStatus.PENDING_REVIEW,
          reason: 'Submitted for moderation review',
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_QUESTION_SUBMITTED_FOR_REVIEW',
          entityType: 'GameQuestion',
          entityId: questionId,
          ipAddress: ipAddress ?? null,
        },
      });

      return toGameQuestionDto(updated);
    });
  },

  async approveQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: { reviewNotes?: string; forceApproveDuplicate?: boolean },
    ipAddress?: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.gameQuestion.findUnique({
        where: { id: questionId },
        include: gameQuestionInclude,
      });
      if (!existing) {
        throw new AppError('Game question not found', 404);
      }
      if (existing.moderationStatus === QuestionStatus.ARCHIVED) {
        throw new AppError('Archived questions cannot be approved', 409);
      }
      if (existing.hasProhibitedTermMatch) {
        throw new AppError(
          'Cannot approve game question with prohibited-term matches; edit content first',
          409,
          { code: 'PROHIBITED_TERM_MATCH' },
        );
      }

      const activeTranslations = existing.translations.filter(
        (t) => t.isActive && t.text.trim().length > 0,
      );
      if (activeTranslations.length === 0) {
        throw new AppError(
          'Game question must have at least one active translation before approval',
          400,
        );
      }

      validateChoicesMatchTranslations(
        existing.gameType,
        activeTranslations,
        existing.choices.map((c) => ({
          choiceKey: c.choiceKey as 'CHOICE_A' | 'CHOICE_B',
          displayOrder: c.displayOrder,
          translations: c.translations,
        })),
      );

      const conflicts = Array.isArray(existing.duplicateConflicts)
        ? (existing.duplicateConflicts as unknown as GameDuplicateConflictDto[])
        : [];
      if (conflicts.length > 0 && !input.forceApproveDuplicate) {
        throw new AppError(
          'Resolve or confirm duplicate conflicts before approving this game question',
          409,
          { code: 'UNRESOLVED_DUPLICATE_CONFLICT', conflicts },
        );
      }

      const updated = await tx.gameQuestion.update({
        where: { id: questionId },
        data: {
          moderationStatus: QuestionStatus.APPROVED,
          isActive: true,
          reviewedByAdminId: actor.id,
          reviewedAt: new Date(),
          ...(input.reviewNotes ? { reviewNotes: input.reviewNotes } : {}),
        },
        include: gameQuestionInclude,
      });

      await tx.gameModerationRecord.create({
        data: {
          gameQuestionId: questionId,
          moderatorAdminId: actor.id,
          fromStatus: existing.moderationStatus,
          toStatus: QuestionStatus.APPROVED,
          reason: input.reviewNotes ?? 'Approved into game library',
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_QUESTION_APPROVED',
          entityType: 'GameQuestion',
          entityId: questionId,
          metadata: { fromStatus: existing.moderationStatus },
          ipAddress: ipAddress ?? null,
        },
      });

      return toGameQuestionDto(updated);
    });
  },

  async rejectQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    reason: string,
    ipAddress?: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.gameQuestion.findUnique({
        where: { id: questionId },
      });
      if (!existing) {
        throw new AppError('Game question not found', 404);
      }

      const updated = await tx.gameQuestion.update({
        where: { id: questionId },
        data: {
          moderationStatus: QuestionStatus.REJECTED,
          reviewedByAdminId: actor.id,
          reviewedAt: new Date(),
          reviewNotes: reason,
        },
        include: gameQuestionInclude,
      });

      await tx.gameModerationRecord.create({
        data: {
          gameQuestionId: questionId,
          moderatorAdminId: actor.id,
          fromStatus: existing.moderationStatus,
          toStatus: QuestionStatus.REJECTED,
          reason,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_QUESTION_REJECTED',
          entityType: 'GameQuestion',
          entityId: questionId,
          metadata: { reason },
          ipAddress: ipAddress ?? null,
        },
      });

      return toGameQuestionDto(updated);
    });
  },

  async archiveQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    reason?: string,
    ipAddress?: string,
  ): Promise<GameQuestionDto> {
    assertGameContentManageAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.gameQuestion.findUnique({
        where: { id: questionId },
      });
      if (!existing) {
        throw new AppError('Game question not found', 404);
      }

      const updated = await tx.gameQuestion.update({
        where: { id: questionId },
        data: {
          moderationStatus: QuestionStatus.ARCHIVED,
          isActive: false,
          archivedAt: new Date(),
          archivedByAdminId: actor.id,
        },
        include: gameQuestionInclude,
      });

      await tx.gameModerationRecord.create({
        data: {
          gameQuestionId: questionId,
          moderatorAdminId: actor.id,
          fromStatus: existing.moderationStatus,
          toStatus: QuestionStatus.ARCHIVED,
          reason: reason ?? 'Archived by administrator',
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_QUESTION_ARCHIVED',
          entityType: 'GameQuestion',
          entityId: questionId,
          ipAddress: ipAddress ?? null,
        },
      });

      return toGameQuestionDto(updated);
    });
  },

  async bulkApproveQuestions(
    actor: AuthenticatedAdmin,
    questionIds: string[],
    reviewNotes?: string,
    ipAddress?: string,
  ): Promise<{ approvedIds: string[]; failed: Array<{ id: string; error: string }> }> {
    assertGameContentManageAccess(actor);

    const approvedIds: string[] = [];
    const failed: Array<{ id: string; error: string }> = [];

    for (const qId of questionIds) {
      try {
        await this.approveQuestion(actor, qId, { reviewNotes }, ipAddress);
        approvedIds.push(qId);
      } catch (err) {
        failed.push({
          id: qId,
          error: err instanceof Error ? err.message : 'Approval failed',
        });
      }
    }

    return { approvedIds, failed };
  },

  /**
   * Generates a batch of Pairly Game Content using the existing OpenRouter fallback pool
   * and entertainment quality pipeline. Stores drafts STRICTLY in GameAiGenerationBatch
   * and GameQuestion (`PENDING_REVIEW`) without touching assessment tables.
   */
  async generateGameQuestionBatch(
    actor: AuthenticatedAdmin,
    input: {
      gameType: GameType;
      categoryId: string;
      targetLanguages: Language[];
      count: number;
      focusTopic?: string;
    },
    ipAddress?: string,
    fetchImpl?: FetchLike,
  ): Promise<{
    batch: {
      id: string;
      gameType: GameType;
      categoryId: string;
      model: string;
      requestedCount: number;
      generatedCount: number;
      status: string;
    };
    questions: GameQuestionDto[];
    qualitySummary: {
      playfulCount: number;
      thoughtfulCount: number;
      playfulRatio: number;
    };
  }> {
    assertGameContentManageAccess(actor);

    const category = await prisma.gameCategory.findUnique({
      where: { id: input.categoryId },
    });
    if (!category || !category.isActive) {
      throw new AppError('Selected game category is missing or inactive', 400);
    }

    const { config, apiKey, persistTelemetry } =
      await aiService.resolveRuntimeOpenRouterConfig();

    const targetLanguages = Array.from(new Set(input.targetLanguages));

    // Fetch existing non-archived game prompts as avoid-list context so OpenRouter skips repeats
    const recentExisting = await prisma.gameQuestionTranslation.findMany({
      where: {
        language: Language.ENGLISH,
        gameQuestion: {
          moderationStatus: {
            in: [
              QuestionStatus.APPROVED,
              QuestionStatus.DRAFT,
              QuestionStatus.PENDING_REVIEW,
            ],
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: { text: true },
    });

    let generated: Awaited<ReturnType<typeof generateGameQuestionsWithFallback>>;
    try {
      generated = await generateGameQuestionsWithFallback(
        {
          apiKey,
          primaryModel: config.model,
          preferredModels: config.preferredModels,
          disabledModels: config.disabledModels,
          autoFallback: config.autoFallback,
          maxRetries: config.maxRetries,
          timeoutMs: config.timeoutMs,
          systemInstructions: config.systemInstructions,
          restrictions: config.restrictions,
          gameType: input.gameType,
          categoryCode: category.code,
          categoryName: category.nameEn,
          targetLanguages,
          count: input.count,
          focusTopic: input.focusTopic ?? null,
          avoidQuestions: recentExisting.map((r) => r.text),
        },
        fetchImpl,
      );
      await persistTelemetry();
    } catch (err) {
      await persistTelemetry();
      throw err;
    }

    const answerType = defaultAnswerTypeForGame(input.gameType);

    return prisma.$transaction(async (tx) => {
      const batch = await tx.gameAiGenerationBatch.create({
        data: {
          gameType: input.gameType,
          categoryId: category.id,
          targetLanguages,
          requestedCount: input.count,
          model: generated.model,
          promptSummary: [
            category.code,
            input.gameType,
            input.focusTopic ? `Topic: ${input.focusTopic}` : '',
          ]
            .filter(Boolean)
            .join(' | '),
          rawResponseSummary: generated.usageSummary,
          status: 'COMPLETED',
          requestedByAdminId: actor.id,
        },
      });

      const createdQuestions: GameQuestionDto[] = [];

      for (const candidate of generated.candidates) {
        const translationInputs = targetLanguages
          .map((lang) => {
            const entry = candidate.translations[lang];
            return entry
              ? {
                  language: lang,
                  text: entry.text.trim(),
                  promptHint: entry.promptHint ?? null,
                  isActive: true,
                }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x));

        const choiceInputs =
          input.gameType === GameType.WOULD_YOU_RATHER && candidate.choices
            ? [
                {
                  choiceKey: 'CHOICE_A' as const,
                  displayOrder: 1,
                  translations: targetLanguages
                    .map((lang) => {
                      const label =
                        candidate.choices?.choiceA.translations[lang]?.label?.trim();
                      return label ? { language: lang, label } : null;
                    })
                    .filter((x): x is NonNullable<typeof x> => Boolean(x)),
                },
                {
                  choiceKey: 'CHOICE_B' as const,
                  displayOrder: 2,
                  translations: targetLanguages
                    .map((lang) => {
                      const label =
                        candidate.choices?.choiceB.translations[lang]?.label?.trim();
                      return label ? { language: lang, label } : null;
                    })
                    .filter((x): x is NonNullable<typeof x> => Boolean(x)),
                },
              ]
            : [];

        const conflicts = await detectGameQuestionDuplicates(translationInputs, {
          db: tx,
        });

        const modEntries = collectGameModerationEntries(
          translationInputs,
          choiceInputs,
        );
        const prohibitedMatches =
          await moderationService.findMatchingProhibitedTermsInTx(tx, modEntries);

        const created = await tx.gameQuestion.create({
          data: {
            gameType: input.gameType,
            categoryId: category.id,
            answerType,
            tone: candidate.tone,
            difficulty: candidate.difficulty,
            tags: Array.from(
              new Set(candidate.tags.map((t) => t.trim().toLowerCase())),
            ),
            source: GameContentSource.AI,
            moderationStatus: QuestionStatus.PENDING_REVIEW,
            isActive: true,
            hasProhibitedTermMatch: prohibitedMatches.length > 0,
            prohibitedTermMatches:
              prohibitedMatches.length > 0
                ? (prohibitedMatches as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            duplicateConflicts:
              conflicts.length > 0
                ? (conflicts as unknown as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            aiBatchId: batch.id,
            createdByAdminId: actor.id,
            translations: {
              create: translationInputs,
            },
            ...(choiceInputs.length > 0
              ? {
                  choices: {
                    create: choiceInputs.map((c) => ({
                      choiceKey: c.choiceKey,
                      displayOrder: c.displayOrder,
                      isActive: true,
                      translations: {
                        create: c.translations,
                      },
                    })),
                  },
                }
              : {}),
            moderationRecords: {
              create: {
                moderatorAdminId: actor.id,
                fromStatus: QuestionStatus.DRAFT,
                toStatus: QuestionStatus.PENDING_REVIEW,
                reason: `Generated by AI batch (${generated.model}) awaiting review`,
              },
            },
          },
          include: gameQuestionInclude,
        });

        createdQuestions.push(toGameQuestionDto(created));
      }

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'GAME_AI_BATCH_GENERATED',
          entityType: 'GameAiGenerationBatch',
          entityId: batch.id,
          metadata: {
            gameType: input.gameType,
            categoryCode: category.code,
            model: generated.model,
            generatedCount: createdQuestions.length,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        batch: {
          id: batch.id,
          gameType: batch.gameType,
          categoryId: batch.categoryId,
          model: batch.model,
          requestedCount: batch.requestedCount,
          generatedCount: createdQuestions.length,
          status: batch.status,
        },
        questions: createdQuestions,
        qualitySummary: {
          playfulCount: generated.qualityReport.playfulCount,
          thoughtfulCount: generated.qualityReport.thoughtfulCount,
          playfulRatio: generated.qualityReport.playfulRatio,
        },
      };
    });
  },

  async listChallenges(actor: AuthenticatedAdmin): Promise<DailyChallengeDto[]> {
    assertGameContentManageAccess(actor);

    const rows = await prisma.dailyChallenge.findMany({
      include: {
        items: {
          orderBy: { displayOrder: 'asc' },
          include: {
            gameQuestion: {
              select: {
                id: true,
                gameType: true,
                translations: {
                  where: { language: Language.ENGLISH },
                  select: { text: true },
                },
              },
            },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });

    return rows.map((row) => ({
      id: row.id,
      titleEn: row.titleEn,
      titleOm: row.titleOm,
      titleAm: row.titleAm,
      description: row.description,
      scheduledDate: row.scheduledDate,
      difficulty: row.difficulty,
      moderationStatus: row.moderationStatus,
      isActive: row.isActive,
      items: row.items.map((item) => ({
        id: item.id,
        displayOrder: item.displayOrder,
        gameQuestionId: item.gameQuestionId,
        gameType: item.gameQuestion.gameType,
        previewEn:
          item.gameQuestion.translations[0]?.text ?? item.gameQuestionId,
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  },

  async createChallenge(
    actor: AuthenticatedAdmin,
    input: {
      titleEn: string;
      titleOm: string;
      titleAm: string;
      description?: string;
      scheduledDate?: string;
      difficulty: GameDifficulty;
      questionIds: string[];
      moderationStatus?: QuestionStatus;
      isActive?: boolean;
    },
    ipAddress?: string,
  ): Promise<DailyChallengeDto> {
    assertGameContentManageAccess(actor);

    const uniqueIds = Array.from(new Set(input.questionIds));
    const linkedQuestions = await prisma.gameQuestion.findMany({
      where: {
        id: { in: uniqueIds },
        moderationStatus: QuestionStatus.APPROVED,
        isActive: true,
      },
      select: { id: true },
    });

    if (linkedQuestions.length !== uniqueIds.length) {
      throw new AppError(
        'Daily challenges may only reference APPROVED and active game questions',
        400,
      );
    }

    const created = await prisma.dailyChallenge.create({
      data: {
        titleEn: input.titleEn,
        titleOm: input.titleOm,
        titleAm: input.titleAm,
        description: input.description ?? null,
        scheduledDate: input.scheduledDate ?? null,
        difficulty: input.difficulty,
        moderationStatus: input.moderationStatus ?? QuestionStatus.DRAFT,
        isActive: input.isActive ?? true,
        createdByAdminId: actor.id,
        ...(input.moderationStatus === QuestionStatus.APPROVED
          ? { reviewedByAdminId: actor.id, reviewedAt: new Date() }
          : {}),
        items: {
          create: uniqueIds.map((qId, idx) => ({
            gameQuestionId: qId,
            displayOrder: idx + 1,
          })),
        },
      },
      include: {
        items: {
          orderBy: { displayOrder: 'asc' },
          include: {
            gameQuestion: {
              select: {
                id: true,
                gameType: true,
                translations: {
                  where: { language: Language.ENGLISH },
                  select: { text: true },
                },
              },
            },
          },
        },
      },
    });

    await prisma.adminAuditLog.create({
      data: {
        adminUserId: actor.id,
        action: 'DAILY_CHALLENGE_CREATED',
        entityType: 'DailyChallenge',
        entityId: created.id,
        metadata: { itemCount: uniqueIds.length },
        ipAddress: ipAddress ?? null,
      },
    });

    return {
      id: created.id,
      titleEn: created.titleEn,
      titleOm: created.titleOm,
      titleAm: created.titleAm,
      description: created.description,
      scheduledDate: created.scheduledDate,
      difficulty: created.difficulty,
      moderationStatus: created.moderationStatus,
      isActive: created.isActive,
      items: created.items.map((item) => ({
        id: item.id,
        displayOrder: item.displayOrder,
        gameQuestionId: item.gameQuestionId,
        gameType: item.gameQuestion.gameType,
        previewEn:
          item.gameQuestion.translations[0]?.text ?? item.gameQuestionId,
      })),
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  },

  async updateChallenge(
    actor: AuthenticatedAdmin,
    challengeId: string,
    input: {
      titleEn?: string;
      titleOm?: string;
      titleAm?: string;
      description?: string | null;
      scheduledDate?: string | null;
      difficulty?: GameDifficulty;
      moderationStatus?: QuestionStatus;
      isActive?: boolean;
      questionIds?: string[];
    },
    ipAddress?: string,
  ): Promise<DailyChallengeDto> {
    assertGameContentManageAccess(actor);

    const existing = await prisma.dailyChallenge.findUnique({
      where: { id: challengeId },
    });
    if (!existing) {
      throw new AppError('Daily challenge not found', 404);
    }

    if (input.questionIds) {
      const uniqueIds = Array.from(new Set(input.questionIds));
      const approved = await prisma.gameQuestion.findMany({
        where: {
          id: { in: uniqueIds },
          moderationStatus: QuestionStatus.APPROVED,
          isActive: true,
        },
        select: { id: true },
      });
      if (approved.length !== uniqueIds.length) {
        throw new AppError(
          'Daily challenges may only include APPROVED and active game questions',
          400,
        );
      }
    }

    return prisma.$transaction(async (tx) => {
      if (input.questionIds) {
        const uniqueIds = Array.from(new Set(input.questionIds));
        await tx.dailyChallengeItem.deleteMany({
          where: { challengeId },
        });
        await tx.dailyChallengeItem.createMany({
          data: uniqueIds.map((qId, idx) => ({
            challengeId,
            gameQuestionId: qId,
            displayOrder: idx + 1,
          })),
        });
      }

      const updated = await tx.dailyChallenge.update({
        where: { id: challengeId },
        data: {
          ...(input.titleEn ? { titleEn: input.titleEn } : {}),
          ...(input.titleOm ? { titleOm: input.titleOm } : {}),
          ...(input.titleAm ? { titleAm: input.titleAm } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.scheduledDate !== undefined
            ? { scheduledDate: input.scheduledDate }
            : {}),
          ...(input.difficulty ? { difficulty: input.difficulty } : {}),
          ...(input.moderationStatus
            ? {
                moderationStatus: input.moderationStatus,
                ...(input.moderationStatus === QuestionStatus.APPROVED
                  ? { reviewedByAdminId: actor.id, reviewedAt: new Date() }
                  : {}),
              }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: {
          items: {
            orderBy: { displayOrder: 'asc' },
            include: {
              gameQuestion: {
                select: {
                  id: true,
                  gameType: true,
                  translations: {
                    where: { language: Language.ENGLISH },
                    select: { text: true },
                  },
                },
              },
            },
          },
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'DAILY_CHALLENGE_UPDATED',
          entityType: 'DailyChallenge',
          entityId: challengeId,
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        id: updated.id,
        titleEn: updated.titleEn,
        titleOm: updated.titleOm,
        titleAm: updated.titleAm,
        description: updated.description,
        scheduledDate: updated.scheduledDate,
        difficulty: updated.difficulty,
        moderationStatus: updated.moderationStatus,
        isActive: updated.isActive,
        items: updated.items.map((item) => ({
          id: item.id,
          displayOrder: item.displayOrder,
          gameQuestionId: item.gameQuestionId,
          gameType: item.gameQuestion.gameType,
          previewEn:
            item.gameQuestion.translations[0]?.text ?? item.gameQuestionId,
        })),
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      };
    });
  },
};
