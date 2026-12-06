import type {
  AssessmentStatus,
  Gender,
  InvitationStatus,
  InvitationType,
  Language,
  Religion,
} from '@prisma/client';

export interface InvitationSummaryDto {
  id: string;
  assessmentId: string;
  creatorId: string;
  invitationType: InvitationType;
  status: InvitationStatus;
  targetTelegramUsername: string | null;
  personalMessage: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateInvitationInput {
  creatorUserId: string;
  assessmentId: string;
  invitationType: InvitationType;
  personalMessage?: string;
}

export interface CreateInvitationResult {
  invitation: InvitationSummaryDto;
  shareToken: string;
}

/**
 * Privacy-safe preview returned to the intended recipient before accepting.
 * Excludes internal DB IDs, dateOfBirth, telegramId, answers, results, and standard/custom breakdown.
 */
export interface InvitationPreviewDto {
  creatorDisplayName: string;
  creatorGender: Gender;
  creatorReligion: Religion;
  totalQuestionCount: number;
  estimatedCompletionMinutes: number;
  personalMessage: string | null;
  expiresAt: Date;
}

export interface AcceptInvitationResult {
  invitationStatus: InvitationStatus;
  assessmentId: string;
  assessmentStatus: AssessmentStatus;
  acceptedAt: Date;
}

export interface DeclineInvitationResult {
  invitationStatus: InvitationStatus;
  assessmentId: string;
  assessmentStatus: AssessmentStatus;
  declinedAt: Date;
}

export interface RevokeInvitationResult {
  invitationId: string;
  invitationStatus: InvitationStatus;
  assessmentId: string;
  assessmentStatus: AssessmentStatus;
  revokedAt: Date;
}

export interface InvitationRecipientProfile {
  id: string;
  telegramId: bigint;
  preferredLanguage: Language;
  displayName: string;
}
