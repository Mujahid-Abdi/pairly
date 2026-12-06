import type {
  AccountStatus,
  CustomQuestionModerationStatus,
  Language,
  ModerationActionType,
  ReportCategory,
  ReportStatus,
} from '@prisma/client';

export interface ProhibitedTermDto {
  id: string;
  term: string;
  language: Language | null;
  isRegex: boolean;
  isActive: boolean;
  createdByAdminId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BlockedUserDto {
  id: string;
  blockedUserId: string;
  displayName: string;
  telegramUsername: string | null;
  blockedAt: Date;
}

export interface ParticipantReportDto {
  id: string;
  category: ReportCategory;
  status: ReportStatus;
  explanation: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
}

export interface ModerationActionDto {
  id: string;
  reportId: string | null;
  targetUserId: string | null;
  adminUserId: string;
  adminDisplayName: string;
  actionType: ModerationActionType;
  reason: string | null;
  internalNote: string | null;
  createdAt: Date;
}

export interface AdminUserReportDto {
  id: string;
  reporterUserId: string;
  reporterDisplayName: string;
  reportedUserId: string | null;
  reportedDisplayName: string | null;
  assessmentId: string | null;
  customQuestionId: string | null;
  category: ReportCategory;
  status: ReportStatus;
  explanation: string | null;
  internalNotes: string | null;
  assignedAdminId: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  moderationActions: ModerationActionDto[];
}

export interface AdminCustomQuestionModerationDto {
  id: string;
  assessmentId: string;
  creatorId: string;
  creatorDisplayName: string;
  slotNumber: number;
  sourceLanguage: Language | null;
  questionText: string;
  moderationStatus: CustomQuestionModerationStatus;
  options: Array<{ id: string; displayOrder: number; optionText: string }>;
  translations: Array<{ language: Language; text: string }>;
  moderationRecords: Array<{
    id: string;
    decision: string;
    reason: string | null;
    internalNotes: string | null;
    reviewedByAdminId: string;
    createdAt: Date;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface ModerateUserAccountResult {
  userId: string;
  previousStatus: AccountStatus;
  newStatus: AccountStatus;
  cancelledOpenAssessments: number;
  actionId: string;
}
