import type {
  AssessmentGenerationMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  Gender,
  Language,
  ParticipantRole,
  ParticipantStatus,
  Religion,
  ReligionCombinationCode,
} from '@prisma/client';

export interface QuestionQuantityOption {
  count: number;
  isEnabled: boolean;
}

export interface QuestionQuantityConfig {
  quantities: QuestionQuantityOption[];
}

export interface CustomQuestionDefaultWeightConfig {
  defaultWeight: number;
}

export interface CreateCustomAnswerOptionTranslationInput {
  language: Language;
  label: string;
}

export interface CreateCustomAnswerOptionInput {
  optionText: string;
  displayOrder: number;
  translations?: CreateCustomAnswerOptionTranslationInput[];
}

export interface CreateCustomQuestionTranslationInput {
  language: Language;
  text: string;
}

export interface CreateCustomQuestionInput {
  sourceLanguage?: Language;
  questionText: string;
  options: CreateCustomAnswerOptionInput[];
  translations?: CreateCustomQuestionTranslationInput[];
}

export interface CreateAssessmentInput {
  creatorUserId: string;
  partnerUserId?: string;
  assessmentType?: AssessmentType;
  generationMode?: AssessmentGenerationMode;
  categoryIds?: string[];
  questionCount: number;
  customQuestions?: CreateCustomQuestionInput[];
  customInstructions?: string;
  saveAsTemplateName?: string;
  sourceTemplateId?: string;
}

export interface CreateTemplateInput {
  ownerUserId: string;
  name: string;
  customQuestions: CreateCustomQuestionInput[];
}

export interface UseTemplateInput {
  ownerUserId: string;
  templateId: string;
  partnerUserId?: string;
  assessmentType?: AssessmentType;
  generationMode?: AssessmentGenerationMode;
  categoryIds?: string[];
  questionCount: number;
  customInstructions?: string;
  customQuestionsOverride?: CreateCustomQuestionInput[];
}

export interface AssessmentParticipantDto {
  id: string;
  userId: string;
  role: ParticipantRole;
  status: ParticipantStatus;
  languageSnapshot: Language;
  religionSnapshot: Religion;
  genderSnapshot: Gender;
  createdAt: Date;
}

export interface AssessmentQuestionDto {
  id: string;
  sourceType: AssessmentQuestionSource;
  standardQuestionId: string | null;
  customQuestionId: string | null;
  personalizedQuestionId?: string | null;
  displayOrder: number;
  importanceWeightSnapshot: string;
  questionTranslationsSnapshot: unknown;
  answerOptionsSnapshot: unknown;
  customModerationStatus?: string | null;
  createdAt: Date;
}

export interface AssessmentDetailDto {
  id: string;
  creatorId: string;
  status: AssessmentStatus;
  assessmentType: AssessmentType;
  generationMode: AssessmentGenerationMode;
  selectedCategoryIds: string[];
  customInstructions: string | null;
  religionCombinationCode: ReligionCombinationCode | null;
  sourceTemplateId: string | null;
  questionCount: number;
  participants: AssessmentParticipantDto[];
  questions: AssessmentQuestionDto[];
  createdAt: Date;
  updatedAt: Date;
}

export interface TemplateCustomQuestionDto {
  id: string;
  slotNumber: number;
  sourceLanguage: Language | null;
  questionText: string;
  translationsSnapshot: unknown;
  optionsSnapshot: unknown;
  createdAt: Date;
}

export interface SavedTemplateDto {
  id: string;
  ownerId: string;
  name: string;
  customQuestions: TemplateCustomQuestionDto[];
  createdAt: Date;
}
