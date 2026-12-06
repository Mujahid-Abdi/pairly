import type {
  GameAnswerType,
  GameContentSource,
  GameContentTone,
  GameDifficulty,
  GameType,
  Language,
  QuestionStatus,
} from '@prisma/client';

export interface GameCategoryDto {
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

export interface GameQuestionTranslationDto {
  id: string;
  language: Language;
  text: string;
  promptHint: string | null;
  isActive: boolean;
}

export interface GameQuestionChoiceTranslationDto {
  id: string;
  language: Language;
  label: string;
}

export interface GameQuestionChoiceDto {
  id: string;
  choiceKey: string;
  displayOrder: number;
  isActive: boolean;
  translations: GameQuestionChoiceTranslationDto[];
}

export interface GameModerationRecordDto {
  id: string;
  moderatorAdminId: string;
  moderatorName?: string | null;
  fromStatus: QuestionStatus;
  toStatus: QuestionStatus;
  reason: string | null;
  createdAt: Date;
}

export interface GameDuplicateConflictDto {
  existingQuestionId: string;
  existingStatus: QuestionStatus;
  gameType: GameType;
  language: Language;
  similarity: number;
  existingText: string;
}

export interface GameQuestionDto {
  id: string;
  gameType: GameType;
  categoryId: string;
  categoryCode: string | null;
  categoryNameEn: string | null;
  answerType: GameAnswerType;
  tone: GameContentTone;
  difficulty: GameDifficulty;
  tags: string[];
  source: GameContentSource;
  moderationStatus: QuestionStatus;
  isActive: boolean;
  hasProhibitedTermMatch: boolean;
  prohibitedTermMatches: unknown;
  duplicateConflicts: GameDuplicateConflictDto[] | null;
  aiBatchId: string | null;
  createdByAdminId: string | null;
  createdByUserId: string | null;
  reviewedByAdminId: string | null;
  reviewedAt: Date | null;
  reviewNotes: string | null;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  translations: GameQuestionTranslationDto[];
  choices: GameQuestionChoiceDto[];
  languageCompleteness: 'COMPLETE_TRILINGUAL' | 'PARTIAL';
  availableLanguages: Language[];
  moderationRecords?: GameModerationRecordDto[];
}

export interface GameOverviewStatsDto {
  totalQuestions: number;
  approvedQuestions: number;
  draftQuestions: number;
  pendingReviewQuestions: number;
  rejectedQuestions: number;
  archivedQuestions: number;
  activeApprovedQuestions: number;
  byGameType: Record<GameType, number>;
  byLanguage: Record<Language, number>;
  byTone: Record<GameContentTone, number>;
  funnyPlayfulPercent: number;
  thoughtfulPercent: number;
}

export interface DailyGameQuestionResultDto {
  dateKey: string;
  timezone: string;
  language: Language;
  reusedFromLibrary: boolean;
  question: {
    id: string;
    gameType: GameType;
    categoryCode: string | null;
    categoryNameEn: string | null;
    answerType: GameAnswerType;
    tone: GameContentTone;
    difficulty: GameDifficulty;
    tags: string[];
    text: string;
    promptHint: string | null;
    choices: Array<{
      choiceKey: string;
      displayOrder: number;
      label: string;
    }>;
  } | null;
}

export interface DailyChallengeDto {
  id: string;
  titleEn: string;
  titleOm: string;
  titleAm: string;
  description: string | null;
  scheduledDate: string | null;
  difficulty: GameDifficulty;
  moderationStatus: QuestionStatus;
  isActive: boolean;
  items: Array<{
    id: string;
    displayOrder: number;
    gameQuestionId: string;
    gameType: GameType;
    previewEn: string;
  }>;
  createdAt: Date;
  updatedAt: Date;
}
