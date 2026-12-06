import type {
  AssessmentType,
  Language,
  QuestionAnswerType,
  QuestionStatus,
  Religion,
  ReligionCombinationCode,
} from '@prisma/client';

export interface QuestionCategoryDto {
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
}

export interface LanguageAvailabilityDto {
  language: Language;
  isActive: boolean;
}

export interface QuestionTranslationDto {
  id: string;
  language: Language;
  text: string;
  helpText: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AnswerOptionTranslationDto {
  id: string;
  language: Language;
  label: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AnswerOptionDto {
  id: string;
  questionId: string;
  optionKey: string;
  displayOrder: number;
  isActive: boolean;
  translations: AnswerOptionTranslationDto[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ReligionCombinationDto {
  id: string;
  code: ReligionCombinationCode;
  religionA: Religion;
  religionB: Religion;
  questionProportion: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface QuestionApplicabilityDto {
  id: string;
  questionId: string;
  religionCombinationId: string;
  religionCombinationCode: ReligionCombinationCode;
  isApplicable: boolean;
  proportionWeight: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface QuestionDto {
  id: string;
  code: string | null;
  categoryId: string | null;
  category: QuestionCategoryDto | null;
  answerType: QuestionAnswerType;
  applicableAssessmentType: AssessmentType | null;
  importanceWeight: string;
  status: QuestionStatus;
  isActive: boolean;
  version: number;
  createdByAdminId: string | null;
  deletedAt: Date | null;
  deletedByAdminId: string | null;
  translations: QuestionTranslationDto[];
  answerOptions: AnswerOptionDto[];
  applicabilities: QuestionApplicabilityDto[];
  createdAt: Date;
  updatedAt: Date;
}

export interface DeleteQuestionResultDto {
  action: 'DELETED' | 'ARCHIVED';
  questionId: string;
  referenceCount: number;
  question?: QuestionDto;
}

export interface CreateQuestionTranslationInput {
  language: Language;
  text: string;
  helpText?: string | null;
  isActive?: boolean;
}

export interface CreateAnswerOptionTranslationInput {
  language: Language;
  label: string;
  isActive?: boolean;
}

export interface CreateAnswerOptionInput {
  optionKey: string;
  displayOrder: number;
  isActive?: boolean;
  translations?: CreateAnswerOptionTranslationInput[];
}

export interface UpdateAnswerOptionInput {
  optionKey?: string;
  displayOrder?: number;
  isActive?: boolean;
  translations?: CreateAnswerOptionTranslationInput[];
}

export interface CreateQuestionApplicabilityInput {
  religionCombinationCode: ReligionCombinationCode;
  isApplicable: boolean;
  proportionWeight?: number | null;
}

export interface UpdateQuestionApplicabilityInput {
  isApplicable?: boolean;
  proportionWeight?: number | null;
}

export interface CreateQuestionInput {
  code?: string;
  categoryId?: string | null;
  answerType?: QuestionAnswerType;
  applicableAssessmentType?: AssessmentType | null;
  importanceWeight?: number;
  status?: QuestionStatus;
  isActive?: boolean;
  translations: CreateQuestionTranslationInput[];
  options?: CreateAnswerOptionInput[];
  applicabilities?: CreateQuestionApplicabilityInput[];
}

export interface UpdateQuestionInput {
  code?: string | null;
  categoryId?: string | null;
  answerType?: QuestionAnswerType;
  applicableAssessmentType?: AssessmentType | null;
  importanceWeight?: number;
  status?: QuestionStatus;
  isActive?: boolean;
}

export interface CreateQuestionCategoryInput {
  code: string;
  nameEn: string;
  nameOm: string;
  nameAm: string;
  description?: string | null;
  isActive?: boolean;
  displayOrder?: number;
}

export interface UpdateQuestionCategoryInput {
  nameEn?: string;
  nameOm?: string;
  nameAm?: string;
  description?: string | null;
  isActive?: boolean;
  displayOrder?: number;
}

export interface UpdateReligionCombinationProportionInput {
  questionProportion?: number;
  isActive?: boolean;
}

export interface ListQuestionsFilter {
  isActive?: boolean;
  status?: QuestionStatus;
  language?: Language;
  categoryId?: string;
  answerType?: QuestionAnswerType;
  applicableAssessmentType?: AssessmentType;
  religionCombinationCode?: ReligionCombinationCode;
  includeDeleted?: boolean;
}
