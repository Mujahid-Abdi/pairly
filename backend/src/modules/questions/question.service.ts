import {
  AdminRoleCode,
  AssessmentType,
  Language,
  Prisma,
  QuestionAnswerType,
  QuestionStatus,
  type ReligionCombinationCode,
} from '@prisma/client';
import { prisma } from '../../database/prisma';
import { AppError } from '../../utils/AppError';
import { ADMIN_PERMISSIONS } from '../auth/auth.permissions';
import type { AuthenticatedAdmin } from '../auth/auth.types';
import type {
  AnswerOptionDto,
  AnswerOptionTranslationDto,
  CreateAnswerOptionInput,
  CreateAnswerOptionTranslationInput,
  CreateQuestionApplicabilityInput,
  CreateQuestionCategoryInput,
  CreateQuestionInput,
  CreateQuestionTranslationInput,
  DeleteQuestionResultDto,
  ListQuestionsFilter,
  QuestionApplicabilityDto,
  QuestionCategoryDto,
  QuestionDto,
  QuestionTranslationDto,
  ReligionCombinationDto,
  UpdateAnswerOptionInput,
  UpdateQuestionApplicabilityInput,
  UpdateQuestionCategoryInput,
  UpdateQuestionInput,
  UpdateReligionCombinationProportionInput,
} from './question.types';

function assertQuestionAdminAccess(actor: AuthenticatedAdmin): void {
  const authorized =
    actor.isActive &&
    (actor.role === AdminRoleCode.SUPER_ADMIN ||
      actor.role === AdminRoleCode.QUESTION_ADMIN ||
      actor.permissions.includes(ADMIN_PERMISSIONS.QUESTIONS_MANAGE));

  if (!authorized) {
    throw new AppError(
      'Insufficient permissions for question management',
      403,
    );
  }
}

const questionInclude = {
  translations: {
    orderBy: { language: 'asc' },
  },
  answerOptions: {
    orderBy: { displayOrder: 'asc' },
    include: {
      translations: {
        orderBy: { language: 'asc' },
      },
    },
  },
  applicabilities: {
    include: {
      religionCombination: true,
    },
    orderBy: { createdAt: 'asc' },
  },
  category: true,
} as const;

type QuestionWithRelations = Prisma.QuestionGetPayload<{
  include: typeof questionInclude;
}>;

const REQUIRED_TRILINGUAL_LANGUAGES = [
  Language.ENGLISH,
  Language.AFAN_OROMO,
  Language.AMHARIC,
] as const;

function validateQuestionCompletenessForApproval(params: {
  answerType: QuestionAnswerType;
  translations: Array<{ language: Language; text: string; isActive?: boolean }>;
  options: Array<{
    isActive?: boolean;
    translations: Array<{ language: Language; label: string; isActive?: boolean }>;
  }>;
}): void {
  const activeOptions = params.options.filter((o) => o.isActive !== false);
  if (params.answerType === QuestionAnswerType.YES_NO && activeOptions.length !== 2) {
    throw new AppError(
      'YES_NO questions must have exactly 2 active answer options before approval or activation',
      400,
      { code: 'INVALID_YES_NO_OPTIONS' },
    );
  }
  if (activeOptions.length < 2) {
    throw new AppError(
      'Questions must have at least 2 active answer options before approval or activation',
      400,
      { code: 'INSUFFICIENT_ANSWER_OPTIONS' },
    );
  }

  const qLangs = new Set(
    params.translations
      .filter((t) => t.text.trim().length > 0)
      .map((t) => t.language),
  );
  for (const lang of REQUIRED_TRILINGUAL_LANGUAGES) {
    if (!qLangs.has(lang)) {
      throw new AppError(
        `Question translation for ${lang} is required before approval or activation`,
        400,
        { code: 'MISSING_QUESTION_TRANSLATION', language: lang },
      );
    }
  }

  for (let idx = 0; idx < activeOptions.length; idx += 1) {
    const opt = activeOptions[idx]!;
    const optLangs = new Set(
      opt.translations
        .filter((tr) => tr.label.trim().length > 0)
        .map((tr) => tr.language),
    );
    for (const lang of REQUIRED_TRILINGUAL_LANGUAGES) {
      if (!optLangs.has(lang)) {
        throw new AppError(
          `Answer option #${idx + 1} is missing a ${lang} translation`,
          400,
          { code: 'MISSING_OPTION_TRANSLATION', language: lang, optionIndex: idx + 1 },
        );
      }
    }
  }
}

function toQuestionTranslationDto(t: {
  id: string;
  language: Language;
  text: string;
  helpText: string | null;
  isActive?: boolean;
  createdAt: Date;
  updatedAt: Date;
}): QuestionTranslationDto {
  return {
    id: t.id,
    language: t.language,
    text: t.text,
    helpText: t.helpText,
    isActive: t.isActive ?? true,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function toAnswerOptionDto(opt: {
  id: string;
  questionId: string;
  optionKey: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  translations: Array<{
    id: string;
    language: Language;
    label: string;
    isActive?: boolean;
    createdAt: Date;
    updatedAt: Date;
  }>;
}): AnswerOptionDto {
  return {
    id: opt.id,
    questionId: opt.questionId,
    optionKey: opt.optionKey,
    displayOrder: opt.displayOrder,
    isActive: opt.isActive,
    translations: opt.translations.map((tr) => ({
      id: tr.id,
      language: tr.language,
      label: tr.label,
      isActive: tr.isActive ?? true,
      createdAt: tr.createdAt,
      updatedAt: tr.updatedAt,
    })),
    createdAt: opt.createdAt,
    updatedAt: opt.updatedAt,
  };
}

function toApplicabilityDto(app: {
  id: string;
  questionId: string;
  religionCombinationId: string;
  isApplicable: boolean;
  proportionWeight: Prisma.Decimal | null;
  createdAt: Date;
  updatedAt: Date;
  religionCombination: {
    code: ReligionCombinationCode;
  };
}): QuestionApplicabilityDto {
  return {
    id: app.id,
    questionId: app.questionId,
    religionCombinationId: app.religionCombinationId,
    religionCombinationCode: app.religionCombination.code,
    isApplicable: app.isApplicable,
    proportionWeight:
      app.proportionWeight !== null ? app.proportionWeight.toString() : null,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
  };
}

function toCategoryDto(cat: {
  id: string;
  code: string;
  nameEn: string;
  nameOm: string;
  nameAm: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
}): QuestionCategoryDto {
  return {
    id: cat.id,
    code: cat.code,
    nameEn: cat.nameEn,
    nameOm: cat.nameOm,
    nameAm: cat.nameAm,
    description: cat.description,
    isActive: cat.isActive,
    displayOrder: cat.displayOrder,
    createdAt: cat.createdAt,
    updatedAt: cat.updatedAt,
  };
}

function toQuestionDto(q: QuestionWithRelations): QuestionDto {
  const categoryRecord = (
    q as unknown as {
      category?: Parameters<typeof toCategoryDto>[0] | null;
      categoryId?: string | null;
      answerType?: QuestionAnswerType;
      applicableAssessmentType?: AssessmentType | null;
      deletedAt?: Date | null;
      deletedByAdminId?: string | null;
    }
  );
  return {
    id: q.id,
    code: q.code,
    categoryId: categoryRecord.categoryId ?? null,
    category: categoryRecord.category ? toCategoryDto(categoryRecord.category) : null,
    answerType: categoryRecord.answerType ?? QuestionAnswerType.YES_NO,
    applicableAssessmentType: categoryRecord.applicableAssessmentType ?? null,
    importanceWeight: q.importanceWeight.toString(),
    status: q.status,
    isActive: q.isActive,
    version: q.version,
    createdByAdminId: q.createdByAdminId,
    deletedAt: categoryRecord.deletedAt ?? null,
    deletedByAdminId: categoryRecord.deletedByAdminId ?? null,
    translations: q.translations.map(toQuestionTranslationDto),
    answerOptions: q.answerOptions.map(toAnswerOptionDto),
    applicabilities: q.applicabilities.map(toApplicabilityDto),
    createdAt: q.createdAt,
    updatedAt: q.updatedAt,
  };
}

function toReligionCombinationDto(rc: {
  id: string;
  code: ReligionCombinationCode;
  religionA: 'MUSLIM' | 'CHRISTIAN';
  religionB: 'MUSLIM' | 'CHRISTIAN';
  questionProportion: Prisma.Decimal;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): ReligionCombinationDto {
  return {
    id: rc.id,
    code: rc.code,
    religionA: rc.religionA,
    religionB: rc.religionB,
    questionProportion: rc.questionProportion.toString(),
    isActive: rc.isActive,
    createdAt: rc.createdAt,
    updatedAt: rc.updatedAt,
  };
}

export const questionService = {
  /**
   * Creates a standard question with translations and optional initial options/applicabilities.
   */
  async createQuestion(
    actor: AuthenticatedAdmin,
    input: CreateQuestionInput,
    ipAddress?: string,
  ): Promise<QuestionDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      if (input.code) {
        const existingCode = await tx.question.findUnique({
          where: { code: input.code },
        });
        if (existingCode) {
          throw new AppError(`Question with code "${input.code}" already exists`, 409);
        }
      }

      const combinationByCode = new Map<ReligionCombinationCode, string>();
      if (input.applicabilities && input.applicabilities.length > 0) {
        const codes = input.applicabilities.map((a) => a.religionCombinationCode);
        const combinations = await tx.religionCombination.findMany({
          where: { code: { in: codes } },
        });
        for (const c of combinations) {
          combinationByCode.set(c.code, c.id);
        }
        for (const code of codes) {
          if (!combinationByCode.has(code)) {
            throw new AppError(
              `Religion combination ${code} is not configured in the database`,
              400,
            );
          }
        }
      }

      if (input.categoryId) {
        const category = await tx.questionCategory.findUnique({
          where: { id: input.categoryId },
        });
        if (!category) {
          throw new AppError('Selected question category not found', 404);
        }
      }

      if (input.answerType !== undefined) {
        const targetStatus = input.status ?? QuestionStatus.DRAFT;
        if (targetStatus === QuestionStatus.APPROVED) {
          validateQuestionCompletenessForApproval({
            answerType: input.answerType,
            translations: input.translations,
            options: (input.options ?? []).map((opt) => ({
              isActive: opt.isActive,
              translations: opt.translations ?? [],
            })),
          });
        } else if (
          input.answerType === QuestionAnswerType.YES_NO &&
          input.options &&
          input.options.length !== 2
        ) {
          throw new AppError(
            'YES_NO questions must define 2 options when options are supplied',
            400,
          );
        }
      }

      const created = await tx.question.create({
        data: {
          code: input.code ?? null,
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.answerType !== undefined ? { answerType: input.answerType } : {}),
          ...(input.applicableAssessmentType !== undefined
            ? { applicableAssessmentType: input.applicableAssessmentType }
            : {}),
          importanceWeight: new Prisma.Decimal(input.importanceWeight ?? 1),
          status: input.status ?? QuestionStatus.DRAFT,
          isActive: input.isActive ?? true,
          createdByAdminId: actor.id,
          translations: {
            create: input.translations.map((t) => ({
              language: t.language,
              text: t.text,
              helpText: t.helpText ?? null,
              ...(t.isActive !== undefined ? { isActive: t.isActive } : {}),
            })),
          },
          ...(input.options && input.options.length > 0
            ? {
                answerOptions: {
                  create: input.options.map((opt) => ({
                    optionKey: opt.optionKey,
                    displayOrder: opt.displayOrder,
                    isActive: opt.isActive ?? true,
                    ...(opt.translations && opt.translations.length > 0
                      ? {
                          translations: {
                            create: opt.translations.map((ot) => ({
                              language: ot.language,
                              label: ot.label,
                              ...(ot.isActive !== undefined
                                ? { isActive: ot.isActive }
                                : {}),
                            })),
                          },
                        }
                      : {}),
                  })),
                },
              }
            : {}),
          ...(input.applicabilities && input.applicabilities.length > 0
            ? {
                applicabilities: {
                  create: input.applicabilities.map((app) => ({
                    religionCombinationId: combinationByCode.get(
                      app.religionCombinationCode,
                    )!,
                    isApplicable: app.isApplicable,
                    proportionWeight:
                      app.proportionWeight !== undefined && app.proportionWeight !== null
                        ? new Prisma.Decimal(app.proportionWeight)
                        : null,
                  })),
                },
              }
            : {}),
        },
        include: questionInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_CREATED',
          entityType: 'Question',
          entityId: created.id,
          metadata: {
            code: created.code,
            languages: input.translations.map((t) => t.language),
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toQuestionDto(created);
    });
  },

  /**
   * Retrieves a question by ID with its translations, answer options, and religion applicability.
   */
  async getQuestionById(
    actor: AuthenticatedAdmin,
    questionId: string,
  ): Promise<QuestionDto> {
    assertQuestionAdminAccess(actor);

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      include: questionInclude,
    });

    if (!question) {
      throw new AppError('Question not found', 404);
    }

    return toQuestionDto(question);
  },

  /**
   * Lists questions with optional filters for status, activation, language, or religion combination.
   */
  async listQuestions(
    actor: AuthenticatedAdmin,
    filter: ListQuestionsFilter = {},
  ): Promise<QuestionDto[]> {
    assertQuestionAdminAccess(actor);

    const questions = await prisma.question.findMany({
      where: {
        ...(!filter.includeDeleted ? { deletedAt: null } : {}),
        ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
        ...(filter.status !== undefined ? { status: filter.status } : {}),
        ...(filter.categoryId !== undefined ? { categoryId: filter.categoryId } : {}),
        ...(filter.answerType !== undefined ? { answerType: filter.answerType } : {}),
        ...(filter.applicableAssessmentType !== undefined
          ? { applicableAssessmentType: filter.applicableAssessmentType }
          : {}),
        ...(filter.language !== undefined
          ? { translations: { some: { language: filter.language } } }
          : {}),
        ...(filter.religionCombinationCode !== undefined
          ? {
              applicabilities: {
                some: {
                  isApplicable: true,
                  religionCombination: {
                    code: filter.religionCombinationCode,
                  },
                },
              },
            }
          : {}),
      },
      include: questionInclude,
      orderBy: { createdAt: 'desc' },
    });

    return questions.map(toQuestionDto);
  },

  /**
   * Updates question metadata (code, importanceWeight, status, isActive).
   */
  async updateQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: UpdateQuestionInput,
    ipAddress?: string,
  ): Promise<QuestionDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.question.findUnique({
        where: { id: questionId },
        include: {
          translations: true,
          answerOptions: { include: { translations: true } },
        },
      });

      if (!existing) {
        throw new AppError('Question not found', 404);
      }

      const existingTyped = existing as {
        answerType?: QuestionAnswerType;
        deletedAt?: Date | null;
        translations?: Array<{ language: Language; text: string; isActive?: boolean }>;
        answerOptions?: Array<{
          isActive?: boolean;
          translations: Array<{ language: Language; label: string; isActive?: boolean }>;
        }>;
      };
      if (existingTyped.deletedAt) {
        throw new AppError('Cannot update an archived/deleted question', 409);
      }

      const nextStatus = input.status ?? existing.status;
      const nextAnswerType = input.answerType ?? existingTyped.answerType;
      if (
        nextStatus === QuestionStatus.APPROVED &&
        nextAnswerType !== undefined &&
        existingTyped.translations &&
        existingTyped.answerOptions &&
        (input.status === QuestionStatus.APPROVED || input.answerType !== undefined)
      ) {
        validateQuestionCompletenessForApproval({
          answerType: nextAnswerType,
          translations: existingTyped.translations,
          options: existingTyped.answerOptions,
        });
      }

      if (input.code && input.code !== existing.code) {
        const conflict = await tx.question.findUnique({
          where: { code: input.code },
        });
        if (conflict) {
          throw new AppError(`Question with code "${input.code}" already exists`, 409);
        }
      }

      if (input.categoryId) {
        const category = await tx.questionCategory.findUnique({
          where: { id: input.categoryId },
        });
        if (!category) {
          throw new AppError('Selected question category not found', 404);
        }
      }

      const updated = await tx.question.update({
        where: { id: questionId },
        data: {
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.answerType !== undefined ? { answerType: input.answerType } : {}),
          ...(input.applicableAssessmentType !== undefined
            ? { applicableAssessmentType: input.applicableAssessmentType }
            : {}),
          ...(input.importanceWeight !== undefined
            ? { importanceWeight: new Prisma.Decimal(input.importanceWeight) }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          version: { increment: 1 },
        },
        include: questionInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_UPDATED',
          entityType: 'Question',
          entityId: updated.id,
          metadata: {
            updatedFields: Object.keys(input),
            version: updated.version,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toQuestionDto(updated);
    });
  },

  /**
   * Activates or deactivates a question (soft toggle).
   */
  async setQuestionActivation(
    actor: AuthenticatedAdmin,
    questionId: string,
    isActive: boolean,
    ipAddress?: string,
  ): Promise<QuestionDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.question.findUnique({
        where: { id: questionId },
      });

      if (!existing) {
        throw new AppError('Question not found', 404);
      }

      if ((existing as { deletedAt?: Date | null }).deletedAt) {
        throw new AppError('Cannot reactivate a deleted/archived question', 409);
      }

      const updated = await tx.question.update({
        where: { id: questionId },
        data: { isActive },
        include: questionInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: isActive ? 'QUESTION_ACTIVATED' : 'QUESTION_DEACTIVATED',
          entityType: 'Question',
          entityId: updated.id,
          metadata: {
            previousIsActive: existing.isActive,
            isActive,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toQuestionDto(updated);
    });
  },

  /**
   * Safely deletes an unused question permanently, OR safely archives a question
   * that is already referenced by historical assessments/answers so snapshots and reports remain intact.
   */
  async deleteOrArchiveQuestion(
    actor: AuthenticatedAdmin,
    questionId: string,
    ipAddress?: string,
  ): Promise<DeleteQuestionResultDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.question.findUnique({
        where: { id: questionId },
      });

      if (!existing) {
        throw new AppError('Question not found', 404);
      }

      if ((existing as { deletedAt?: Date | null }).deletedAt) {
        throw new AppError('Question has already been archived/deleted', 409);
      }

      const aqRepo = (tx as typeof prisma).assessmentQuestion;
      const aaRepo = (tx as typeof prisma).assessmentAnswer;
      const [aqCount, answerCount] = await Promise.all([
        aqRepo && typeof aqRepo.count === 'function'
          ? aqRepo.count({ where: { standardQuestionId: questionId } })
          : Promise.resolve(0),
        aaRepo && typeof aaRepo.count === 'function'
          ? aaRepo.count({
              where: { selectedStandardOption: { questionId } },
            })
          : Promise.resolve(0),
      ]);

      const referenceCount = aqCount + answerCount;

      if (referenceCount === 0) {
        await tx.question.delete({
          where: { id: questionId },
        });

        await tx.adminAuditLog.create({
          data: {
            adminUserId: actor.id,
            action: 'QUESTION_DELETED',
            entityType: 'Question',
            entityId: questionId,
            metadata: {
              code: existing.code,
              previousStatus: existing.status,
              permanent: true,
            },
            ipAddress: ipAddress ?? null,
          },
        });

        return {
          action: 'DELETED',
          questionId,
          referenceCount: 0,
        };
      }

      const archived = await tx.question.update({
        where: { id: questionId },
        data: {
          status: QuestionStatus.ARCHIVED,
          isActive: false,
          isBankEligible: false,
          deletedAt: new Date(),
          deletedByAdminId: actor.id,
        },
        include: questionInclude,
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_ARCHIVED',
          entityType: 'Question',
          entityId: questionId,
          metadata: {
            code: existing.code,
            previousStatus: existing.status,
            referenceCount,
            permanent: false,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        action: 'ARCHIVED',
        questionId,
        referenceCount,
        question: toQuestionDto(archived),
      };
    });
  },

  /**
   * Independently activates or deactivates a single language translation on a question
   * without deleting its text or modifying historical assessment snapshots.
   */
  async setQuestionTranslationActivation(
    actor: AuthenticatedAdmin,
    questionId: string,
    language: Language,
    isActive: boolean,
    ipAddress?: string,
  ): Promise<QuestionTranslationDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.questionTranslation.findUnique({
        where: {
          questionId_language: {
            questionId,
            language,
          },
        },
      });

      if (!existing) {
        throw new AppError(
          `Translation for language ${language} not found on this question`,
          404,
        );
      }

      const updated = await tx.questionTranslation.update({
        where: { id: existing.id },
        data: { isActive },
      });

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: isActive
            ? 'QUESTION_TRANSLATION_ACTIVATED'
            : 'QUESTION_TRANSLATION_DEACTIVATED',
          entityType: 'QuestionTranslation',
          entityId: updated.id,
          metadata: {
            questionId,
            language,
            previousIsActive: (existing as { isActive?: boolean }).isActive ?? true,
            isActive,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toQuestionTranslationDto(updated);
    });
  },

  /**
   * Creates a translation for a question in a specific language (rejects duplicates).
   */
  async createQuestionTranslation(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: CreateQuestionTranslationInput,
    ipAddress?: string,
  ): Promise<QuestionTranslationDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const question = await tx.question.findUnique({
        where: { id: questionId },
      });
      if (!question) {
        throw new AppError('Question not found', 404);
      }

      const existing = await tx.questionTranslation.findUnique({
        where: {
          questionId_language: {
            questionId,
            language: input.language,
          },
        },
      });
      if (existing) {
        throw new AppError(
          `Translation for language ${input.language} already exists on this question`,
          409,
        );
      }

      const created = await tx.questionTranslation.create({
        data: {
          questionId,
          language: input.language,
          text: input.text,
          helpText: input.helpText ?? null,
        },
      });

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_TRANSLATION_CREATED',
          entityType: 'QuestionTranslation',
          entityId: created.id,
          metadata: {
            questionId,
            language: input.language,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toQuestionTranslationDto(created);
    });
  },

  /**
   * Updates an existing translation for a question in a given language.
   */
  async updateQuestionTranslation(
    actor: AuthenticatedAdmin,
    questionId: string,
    language: Language,
    input: { text?: string; helpText?: string | null; isActive?: boolean },
    ipAddress?: string,
  ): Promise<QuestionTranslationDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.questionTranslation.findUnique({
        where: {
          questionId_language: {
            questionId,
            language,
          },
        },
      });

      if (!existing) {
        throw new AppError(
          `Translation for language ${language} not found on this question`,
          404,
        );
      }

      const updated = await tx.questionTranslation.update({
        where: { id: existing.id },
        data: {
          ...(input.text !== undefined ? { text: input.text } : {}),
          ...(input.helpText !== undefined ? { helpText: input.helpText } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_TRANSLATION_UPDATED',
          entityType: 'QuestionTranslation',
          entityId: updated.id,
          metadata: {
            questionId,
            language,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toQuestionTranslationDto(updated);
    });
  },

  /**
   * Adds an answer option to an existing question.
   */
  async addAnswerOption(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: CreateAnswerOptionInput,
    ipAddress?: string,
  ): Promise<AnswerOptionDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const question = await tx.question.findUnique({
        where: { id: questionId },
      });
      if (!question) {
        throw new AppError('Question not found', 404);
      }

      const conflictKey = await tx.answerOption.findUnique({
        where: {
          questionId_optionKey: {
            questionId,
            optionKey: input.optionKey,
          },
        },
      });
      if (conflictKey) {
        throw new AppError(
          `Answer option with key "${input.optionKey}" already exists on this question`,
          409,
        );
      }

      const conflictOrder = await tx.answerOption.findUnique({
        where: {
          questionId_displayOrder: {
            questionId,
            displayOrder: input.displayOrder,
          },
        },
      });
      if (conflictOrder) {
        throw new AppError(
          `Answer option with displayOrder ${input.displayOrder} already exists on this question`,
          409,
        );
      }

      const created = await tx.answerOption.create({
        data: {
          questionId,
          optionKey: input.optionKey,
          displayOrder: input.displayOrder,
          isActive: input.isActive ?? true,
          ...(input.translations && input.translations.length > 0
            ? {
                translations: {
                  create: input.translations.map((tr) => ({
                    language: tr.language,
                    label: tr.label,
                  })),
                },
              }
            : {}),
        },
        include: {
          translations: { orderBy: { language: 'asc' } },
        },
      });

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ANSWER_OPTION_CREATED',
          entityType: 'AnswerOption',
          entityId: created.id,
          metadata: {
            questionId,
            optionKey: created.optionKey,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toAnswerOptionDto(created);
    });
  },

  /**
   * Updates an answer option belonging to a question.
   */
  async updateAnswerOption(
    actor: AuthenticatedAdmin,
    questionId: string,
    optionId: string,
    input: UpdateAnswerOptionInput,
    ipAddress?: string,
  ): Promise<AnswerOptionDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.answerOption.findFirst({
        where: { id: optionId, questionId },
      });

      if (!existing) {
        throw new AppError('Answer option not found for this question', 404);
      }

      if (input.optionKey && input.optionKey !== existing.optionKey) {
        const conflictKey = await tx.answerOption.findUnique({
          where: {
            questionId_optionKey: {
              questionId,
              optionKey: input.optionKey,
            },
          },
        });
        if (conflictKey) {
          throw new AppError(
            `Answer option with key "${input.optionKey}" already exists`,
            409,
          );
        }
      }

      if (
        input.displayOrder !== undefined &&
        input.displayOrder !== existing.displayOrder
      ) {
        const conflictOrder = await tx.answerOption.findUnique({
          where: {
            questionId_displayOrder: {
              questionId,
              displayOrder: input.displayOrder,
            },
          },
        });
        if (conflictOrder) {
          throw new AppError(
            `Answer option with displayOrder ${input.displayOrder} already exists`,
            409,
          );
        }
      }

      const updated = await tx.answerOption.update({
        where: { id: optionId },
        data: {
          ...(input.optionKey !== undefined ? { optionKey: input.optionKey } : {}),
          ...(input.displayOrder !== undefined
            ? { displayOrder: input.displayOrder }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
        include: {
          translations: { orderBy: { language: 'asc' } },
        },
      });

      if (input.translations && input.translations.length > 0) {
        for (const tr of input.translations) {
          await tx.answerOptionTranslation.upsert({
            where: {
              answerOptionId_language: {
                answerOptionId: optionId,
                language: tr.language,
              },
            },
            update: {
              label: tr.label,
              ...(tr.isActive !== undefined ? { isActive: tr.isActive } : {}),
            },
            create: {
              answerOptionId: optionId,
              language: tr.language,
              label: tr.label,
              ...(tr.isActive !== undefined ? { isActive: tr.isActive } : {}),
            },
          });
        }
        const reloaded = await tx.answerOption.findUnique({
          where: { id: optionId },
          include: { translations: { orderBy: { language: 'asc' } } },
        });
        if (reloaded) {
          updated.translations = reloaded.translations;
        }
      }

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ANSWER_OPTION_UPDATED',
          entityType: 'AnswerOption',
          entityId: updated.id,
          metadata: {
            questionId,
            updatedFields: Object.keys(input),
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toAnswerOptionDto(updated);
    });
  },

  /**
   * Safely removes an answer option only if it is not referenced by assessments or scoring rules.
   */
  async removeAnswerOption(
    actor: AuthenticatedAdmin,
    questionId: string,
    optionId: string,
    ipAddress?: string,
  ): Promise<{ deletedId: string }> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.answerOption.findFirst({
        where: { id: optionId, questionId },
      });

      if (!existing) {
        throw new AppError('Answer option not found for this question', 404);
      }

      const [answerRefCount, indivRuleCount, compatRuleCount] = await Promise.all([
        tx.assessmentAnswer.count({
          where: { selectedStandardOptionId: optionId },
        }),
        tx.individualScoringRule.count({
          where: { answerOptionId: optionId },
        }),
        tx.compatibilityScoringRule.count({
          where: {
            OR: [{ optionAId: optionId }, { optionBId: optionId }],
          },
        }),
      ]);

      if (answerRefCount > 0 || indivRuleCount > 0 || compatRuleCount > 0) {
        throw new AppError(
          'Answer option is referenced by assessment or scoring records and cannot be deleted; deactivate it instead',
          409,
        );
      }

      await tx.answerOption.delete({
        where: { id: optionId },
      });

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ANSWER_OPTION_DELETED',
          entityType: 'AnswerOption',
          entityId: optionId,
          metadata: {
            questionId,
            optionKey: existing.optionKey,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return { deletedId: optionId };
    });
  },

  /**
   * Creates a translation for an answer option (rejects duplicate language).
   */
  async createAnswerOptionTranslation(
    actor: AuthenticatedAdmin,
    questionId: string,
    optionId: string,
    input: CreateAnswerOptionTranslationInput,
    ipAddress?: string,
  ): Promise<AnswerOptionTranslationDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const option = await tx.answerOption.findFirst({
        where: { id: optionId, questionId },
      });
      if (!option) {
        throw new AppError('Answer option not found for this question', 404);
      }

      const existing = await tx.answerOptionTranslation.findUnique({
        where: {
          answerOptionId_language: {
            answerOptionId: optionId,
            language: input.language,
          },
        },
      });
      if (existing) {
        throw new AppError(
          `Translation for language ${input.language} already exists on this answer option`,
          409,
        );
      }

      const created = await tx.answerOptionTranslation.create({
        data: {
          answerOptionId: optionId,
          language: input.language,
          label: input.label,
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ANSWER_OPTION_TRANSLATION_CREATED',
          entityType: 'AnswerOptionTranslation',
          entityId: created.id,
          metadata: {
            questionId,
            answerOptionId: optionId,
            language: input.language,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        id: created.id,
        language: created.language,
        label: created.label,
        isActive: (created as { isActive?: boolean }).isActive ?? true,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
    });
  },

  /**
   * Updates an existing answer option translation for a given language.
   */
  async updateAnswerOptionTranslation(
    actor: AuthenticatedAdmin,
    questionId: string,
    optionId: string,
    language: Language,
    input: { label?: string; isActive?: boolean },
    ipAddress?: string,
  ): Promise<AnswerOptionTranslationDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const option = await tx.answerOption.findFirst({
        where: { id: optionId, questionId },
      });
      if (!option) {
        throw new AppError('Answer option not found for this question', 404);
      }

      const existing = await tx.answerOptionTranslation.findUnique({
        where: {
          answerOptionId_language: {
            answerOptionId: optionId,
            language,
          },
        },
      });
      if (!existing) {
        throw new AppError(
          `Translation for language ${language} not found on this answer option`,
          404,
        );
      }

      const updated = await tx.answerOptionTranslation.update({
        where: { id: existing.id },
        data: {
          ...(input.label !== undefined ? { label: input.label } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.question.update({
        where: { id: questionId },
        data: { version: { increment: 1 } },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'ANSWER_OPTION_TRANSLATION_UPDATED',
          entityType: 'AnswerOptionTranslation',
          entityId: updated.id,
          metadata: {
            questionId,
            answerOptionId: optionId,
            language,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return {
        id: updated.id,
        language: updated.language,
        label: updated.label,
        isActive: (updated as { isActive?: boolean }).isActive ?? true,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      };
    });
  },

  /**
   * Lists configured religion combinations and their question proportions.
   */
  async listReligionCombinations(
    actor: AuthenticatedAdmin,
  ): Promise<ReligionCombinationDto[]> {
    assertQuestionAdminAccess(actor);

    const combinations = await prisma.religionCombination.findMany({
      orderBy: { code: 'asc' },
    });

    return combinations.map(toReligionCombinationDto);
  },

  /**
   * Updates question proportion (0..100) or active flag for a religion combination.
   */
  async updateReligionCombination(
    actor: AuthenticatedAdmin,
    code: ReligionCombinationCode,
    input: UpdateReligionCombinationProportionInput,
    ipAddress?: string,
  ): Promise<ReligionCombinationDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.religionCombination.findUnique({
        where: { code },
      });

      if (!existing) {
        throw new AppError(`Religion combination ${code} not found`, 404);
      }

      const updated = await tx.religionCombination.update({
        where: { code },
        data: {
          ...(input.questionProportion !== undefined
            ? { questionProportion: new Prisma.Decimal(input.questionProportion) }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'RELIGION_COMBINATION_UPDATED',
          entityType: 'ReligionCombination',
          entityId: updated.id,
          metadata: {
            code,
            questionProportion: updated.questionProportion.toString(),
            isActive: updated.isActive,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toReligionCombinationDto(updated);
    });
  },

  /**
   * Retrieves religion applicability records for a specific question.
   */
  async getQuestionApplicabilities(
    actor: AuthenticatedAdmin,
    questionId: string,
  ): Promise<QuestionApplicabilityDto[]> {
    assertQuestionAdminAccess(actor);

    const question = await prisma.question.findUnique({
      where: { id: questionId },
      select: { id: true },
    });

    if (!question) {
      throw new AppError('Question not found', 404);
    }

    const rows = await prisma.questionApplicability.findMany({
      where: { questionId },
      include: { religionCombination: true },
      orderBy: { createdAt: 'asc' },
    });

    return rows.map(toApplicabilityDto);
  },

  /**
   * Creates a question applicability record for a religion combination (rejects duplicates).
   */
  async createQuestionApplicability(
    actor: AuthenticatedAdmin,
    questionId: string,
    input: CreateQuestionApplicabilityInput,
    ipAddress?: string,
  ): Promise<QuestionApplicabilityDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const question = await tx.question.findUnique({
        where: { id: questionId },
      });
      if (!question) {
        throw new AppError('Question not found', 404);
      }

      const combination = await tx.religionCombination.findUnique({
        where: { code: input.religionCombinationCode },
      });
      if (!combination) {
        throw new AppError(
          `Religion combination ${input.religionCombinationCode} not found`,
          404,
        );
      }

      const existing = await tx.questionApplicability.findUnique({
        where: {
          questionId_religionCombinationId: {
            questionId,
            religionCombinationId: combination.id,
          },
        },
      });

      if (existing) {
        throw new AppError(
          `Applicability record for ${input.religionCombinationCode} already exists on this question`,
          409,
        );
      }

      const created = await tx.questionApplicability.create({
        data: {
          questionId,
          religionCombinationId: combination.id,
          isApplicable: input.isApplicable,
          proportionWeight:
            input.proportionWeight !== undefined && input.proportionWeight !== null
              ? new Prisma.Decimal(input.proportionWeight)
              : null,
        },
        include: { religionCombination: true },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_APPLICABILITY_CREATED',
          entityType: 'QuestionApplicability',
          entityId: created.id,
          metadata: {
            questionId,
            religionCombinationCode: input.religionCombinationCode,
            isApplicable: created.isApplicable,
            proportionWeight:
              created.proportionWeight !== null
                ? created.proportionWeight.toString()
                : null,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toApplicabilityDto(created);
    });
  },

  /**
   * Updates an existing question applicability record for a religion combination.
   */
  async updateQuestionApplicability(
    actor: AuthenticatedAdmin,
    questionId: string,
    combinationCode: ReligionCombinationCode,
    input: UpdateQuestionApplicabilityInput,
    ipAddress?: string,
  ): Promise<QuestionApplicabilityDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const combination = await tx.religionCombination.findUnique({
        where: { code: combinationCode },
      });
      if (!combination) {
        throw new AppError(`Religion combination ${combinationCode} not found`, 404);
      }

      const existing = await tx.questionApplicability.findUnique({
        where: {
          questionId_religionCombinationId: {
            questionId,
            religionCombinationId: combination.id,
          },
        },
      });

      if (!existing) {
        throw new AppError(
          `Applicability record for ${combinationCode} not found on this question`,
          404,
        );
      }

      const updated = await tx.questionApplicability.update({
        where: { id: existing.id },
        data: {
          ...(input.isApplicable !== undefined
            ? { isApplicable: input.isApplicable }
            : {}),
          ...(input.proportionWeight !== undefined
            ? {
                proportionWeight:
                  input.proportionWeight !== null
                    ? new Prisma.Decimal(input.proportionWeight)
                    : null,
              }
            : {}),
        },
        include: { religionCombination: true },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_APPLICABILITY_UPDATED',
          entityType: 'QuestionApplicability',
          entityId: updated.id,
          metadata: {
            questionId,
            religionCombinationCode: combinationCode,
            isApplicable: updated.isApplicable,
            proportionWeight:
              updated.proportionWeight !== null
                ? updated.proportionWeight.toString()
                : null,
          },
          ipAddress: ipAddress ?? null,
        },
      });

      return toApplicabilityDto(updated);
    });
  },

  /**
   * Lists question categories (active-only for participant selection, or all for admins).
   */
  async listCategories(includeInactive = false): Promise<QuestionCategoryDto[]> {
    const repo = (prisma as typeof prisma).questionCategory;
    if (!repo || typeof repo.findMany !== 'function') {
      return [];
    }
    const rows = await repo.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toCategoryDto);
  },

  async createCategory(
    actor: AuthenticatedAdmin,
    input: CreateQuestionCategoryInput,
    ipAddress?: string,
  ): Promise<QuestionCategoryDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const normalizedCode = input.code.trim().toUpperCase();
      const existing = await tx.questionCategory.findUnique({
        where: { code: normalizedCode },
      });
      if (existing) {
        throw new AppError(`Category code "${normalizedCode}" already exists`, 409);
      }

      const created = await tx.questionCategory.create({
        data: {
          code: normalizedCode,
          nameEn: input.nameEn.trim(),
          nameOm: input.nameOm.trim(),
          nameAm: input.nameAm.trim(),
          description: input.description ?? null,
          isActive: input.isActive ?? true,
          displayOrder: input.displayOrder ?? 0,
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_CATEGORY_CREATED',
          entityType: 'QuestionCategory',
          entityId: created.id,
          metadata: { code: created.code },
          ipAddress: ipAddress ?? null,
        },
      });

      return toCategoryDto(created);
    });
  },

  async updateCategory(
    actor: AuthenticatedAdmin,
    categoryId: string,
    input: UpdateQuestionCategoryInput,
    ipAddress?: string,
  ): Promise<QuestionCategoryDto> {
    assertQuestionAdminAccess(actor);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.questionCategory.findUnique({
        where: { id: categoryId },
      });
      if (!existing) {
        throw new AppError('Question category not found', 404);
      }

      const updated = await tx.questionCategory.update({
        where: { id: categoryId },
        data: {
          ...(input.nameEn !== undefined ? { nameEn: input.nameEn.trim() } : {}),
          ...(input.nameOm !== undefined ? { nameOm: input.nameOm.trim() } : {}),
          ...(input.nameAm !== undefined ? { nameAm: input.nameAm.trim() } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.displayOrder !== undefined
            ? { displayOrder: input.displayOrder }
            : {}),
        },
      });

      await tx.adminAuditLog.create({
        data: {
          adminUserId: actor.id,
          action: 'QUESTION_CATEGORY_UPDATED',
          entityType: 'QuestionCategory',
          entityId: updated.id,
          metadata: { code: updated.code, isActive: updated.isActive },
          ipAddress: ipAddress ?? null,
        },
      });

      return toCategoryDto(updated);
    });
  },
};
