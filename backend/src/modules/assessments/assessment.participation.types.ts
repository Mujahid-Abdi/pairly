import type {
  AnswerVisibilityMode,
  AssessmentQuestionSource,
  AssessmentStatus,
  AssessmentType,
  AnonymousReportRequestStatus,
  ParticipantRole,
  ParticipantStatus,
  QuestionAnswerType,
} from '@prisma/client';

export interface SubmitAnswerItemInput {
  assessmentQuestionId: string;
  selectedOptionId?: string;
  selectedOptionIds?: string[];
}

export interface SubmitAnswersInput {
  assessmentId: string;
  userId: string;
  answers: SubmitAnswerItemInput[];
}

export interface ParticipantAnswerDto {
  id: string;
  assessmentId: string;
  assessmentQuestionId: string;
  displayOrder: number;
  sourceType: AssessmentQuestionSource;
  selectedOptionKey: string;
  selectedStandardOptionId: string | null;
  selectedCustomOptionId: string | null;
  selectedOptionIds?: string[];
  questionText: string;
  selectedOptionLabel: string;
  answeredAt: Date;
}

export interface ParticipantSubmissionStatusDto {
  assessmentId: string;
  assessmentStatus: AssessmentStatus;
  participantId: string;
  participantRole: ParticipantRole;
  participantStatus: ParticipantStatus;
  answeredCount: number;
  totalQuestions: number;
  unansweredQuestionIds: string[];
  completedAt: Date | null;
}

export interface AssessmentResultDto {
  id: string;
  assessmentId: string;
  assessmentType: AssessmentType;
  participantAId: string;
  participantBId: string;
  callerRole: ParticipantRole;
  participantAIndividualScore: string | null;
  participantBIndividualScore: string;
  callerIndividualScore: string | null;
  partnerIndividualScore: string | null;
  pairwiseCompatibilityScore: string | null;
  averageIndividualScore: string;
  maxPossibleIndividualScore: string | null;
  maxPossibleCompatibilityScore: string | null;
  myAnswersShared: boolean;
  partnerAnswersShared: boolean;
  disclaimer: string;
  calculatedAt: Date;
  scoringMetadata: unknown;
}

export interface SubmitAnswersResultDto {
  assessmentId: string;
  participantId: string;
  participantStatus: ParticipantStatus;
  assessmentStatus: AssessmentStatus;
  answeredCount: number;
  totalQuestions: number;
  justCompletedParticipant: boolean;
  assessmentCompleted: boolean;
  result: AssessmentResultDto | null;
}

export interface AnswerVisibilityDto {
  assessmentId: string;
  participantId: string;
  shareAnswersWithPartner: boolean;
  visibilityMode: AnswerVisibilityMode;
  updatedAt: Date;
}

export interface PartnerRevealedAnswersDto {
  assessmentId: string;
  partnerDisplayName: string;
  answers: ParticipantAnswerDto[];
}

export interface CancelActiveAssessmentResult {
  assessmentId: string;
  status: 'CANCELLED';
  cancelledAt: Date;
  cancelledByUserId: string;
  refundedAllowance: false;
}

export interface ApprovedAnonymousChannelOption {
  id: string;
  channelTitle: string;
  channelUsername: string | null;
}

export interface DeleteAssessmentCopyResult {
  assessmentId: string;
  participantId: string;
  deletedAt: Date;
  sharedDataRetainedForPartner: boolean;
}

export interface AnonymousPublicReportPayload {
  pairwiseCompatibilityScore: string;
  averageIndividualScore: string;
  disclaimer: string;
}

export interface RequestAnonymousReportInput {
  assessmentId: string;
  userId: string;
  channelId?: string;
}

export interface AnonymousReportRequestResult {
  id: string;
  assessmentId: string;
  requestedByParticipantId: string;
  channelId: string;
  channelTitle: string;
  status: AnonymousReportRequestStatus;
  requestedAt: Date;
  mutualConsentRequired: false;
  publicReportPreview: AnonymousPublicReportPayload;
}

export interface ParticipantQuestionPromptDto {
  assessmentQuestionId: string;
  displayOrder: number;
  sourceType: AssessmentQuestionSource;
  answerType: QuestionAnswerType;
  questionText: string;
  helpText: string | null;
  options: Array<{
    id: string;
    displayOrder: number;
    label: string;
  }>;
}

export interface ParticipantAssessmentListItemDto {
  assessmentId: string;
  assessmentType: AssessmentType;
  assessmentStatus: AssessmentStatus;
  participantId: string;
  participantRole: ParticipantRole;
  participantStatus: ParticipantStatus;
  answeredCount: number;
  totalQuestions: number;
  partnerDisplayName: string;
  myAnswersShared: boolean;
  partnerAnswersShared: boolean;
  createdAt: Date;
  completedAt: Date | null;
}
