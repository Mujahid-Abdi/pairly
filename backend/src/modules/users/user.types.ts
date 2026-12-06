import type {
  AccountStatus,
  ChangeRequestStatus,
  ChangeRequestType,
  Gender,
  Language,
  Religion,
} from '@prisma/client';

export interface PublicUserProfile {
  id: string;
  telegramId: string;
  telegramUsername: string | null;
  displayName: string;
  preferredLanguage: Language;
  religion: Religion;
  gender: Gender;
  accountStatus: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface SavedUserAiProfileDto {
  userId: string;
  personalSummary: string | null;
  personalityTraits: string | null;
  valuesAndPriorities: string | null;
  relationshipExpectations: string | null;
  isCompleted: boolean;
  completedAt: Date | null;
  updatedAt: Date | null;
}

export interface UpsertSavedAiProfileInput {
  personalSummary: string;
  personalityTraits: string;
  valuesAndPriorities: string;
  relationshipExpectations: string;
}

export interface UpdateUserProfileInput {
  displayName?: string;
  preferredLanguage?: Language;
}

export interface CreateProtectedChangeRequestInput {
  requestType: 'RELIGION' | 'GENDER' | 'DATE_OF_BIRTH';
  requestedReligion?: Religion;
  requestedGender?: Gender;
  requestedDateOfBirth?: string;
  reason?: string;
}

export interface ReviewChangeRequestInput {
  decision: 'APPROVED' | 'REJECTED';
  reviewNote?: string;
}

export interface PublicChangeRequestDto {
  id: string;
  userId: string;
  requestType: ChangeRequestType;
  status: ChangeRequestStatus;
  requestedReligion: Religion | null;
  requestedGender: Gender | null;
  hasRequestedDateOfBirth: boolean;
  reason: string | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
