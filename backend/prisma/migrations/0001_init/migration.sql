-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Language" AS ENUM ('ENGLISH', 'AFAN_OROMO', 'AMHARIC');

-- CreateEnum
CREATE TYPE "Religion" AS ENUM ('MUSLIM', 'CHRISTIAN');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED', 'DEACTIVATED', 'DELETED');

-- CreateEnum
CREATE TYPE "ChangeRequestType" AS ENUM ('RELIGION', 'GENDER', 'DATE_OF_BIRTH', 'TELEGRAM_ACCOUNT');

-- CreateEnum
CREATE TYPE "ChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AdminRoleCode" AS ENUM ('SUPER_ADMIN', 'QUESTION_ADMIN', 'SCORING_ADMIN', 'MODERATOR', 'PAYMENT_ADMIN');

-- CreateEnum
CREATE TYPE "ReligionCombinationCode" AS ENUM ('MUSLIM_MUSLIM', 'CHRISTIAN_CHRISTIAN', 'MUSLIM_CHRISTIAN');

-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'WAITING', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ParticipantRole" AS ENUM ('CREATOR', 'INVITED');

-- CreateEnum
CREATE TYPE "ParticipantStatus" AS ENUM ('PENDING', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AssessmentQuestionSource" AS ENUM ('STANDARD', 'CUSTOM');

-- CreateEnum
CREATE TYPE "AnswerVisibilityMode" AS ENUM ('HIDDEN', 'VISIBLE_TO_PARTNER');

-- CreateEnum
CREATE TYPE "InvitationType" AS ENUM ('TELEGRAM_USERNAME', 'SHAREABLE_LINK');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CustomQuestionModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AllowanceType" AS ENUM ('WELCOME', 'MONTHLY_FREE', 'PAID_PACKAGE', 'ADMIN_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "AllowanceTransactionType" AS ENUM ('GRANT', 'MONTHLY_RENEWAL', 'DEDUCTION', 'REFUND', 'EXPIRY', 'ADMIN_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "UserPackageStatus" AS ENUM ('PENDING_ACTIVATION', 'ACTIVE', 'EXHAUSTED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('ETB');

-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('BANK_TRANSFER', 'MOBILE_MONEY');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('PENDING_PAYMENT', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PaymentSubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReportCategory" AS ENUM ('INAPPROPRIATE_BEHAVIOR', 'SUSPICIOUS_ACCOUNT', 'MISUSE', 'INAPPROPRIATE_CUSTOM_QUESTION', 'PRIVACY_VIOLATION', 'OTHER');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('PENDING', 'REVIEWING', 'RESOLVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ModerationActionType" AS ENUM ('WARNING', 'SUSPEND_USER', 'UNSUSPEND_USER', 'APPROVE_CUSTOM_QUESTION', 'REJECT_CUSTOM_QUESTION', 'RESOLVE_REPORT', 'REJECT_REPORT', 'INTERNAL_NOTE', 'OTHER');

-- CreateEnum
CREATE TYPE "QuestionModerationDecision" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AnonymousReportRequestStatus" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SystemSettingKey" AS ENUM ('AVAILABLE_QUESTION_QUANTITIES', 'RELIGION_QUESTION_PROPORTIONS', 'INVITATION_EXPIRY', 'ASSESSMENT_COMPLETION_TIMEOUT', 'MAX_CUSTOM_QUESTIONS', 'AVERAGE_ANSWERING_TIME', 'REMINDER_SCHEDULES', 'SUPPORTED_LANGUAGES', 'CUSTOM_QUESTION_DEFAULT_WEIGHT', 'ANONYMOUS_REPORT_CONFIG', 'PACKAGE_AND_ALLOWANCE_CONFIG');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "telegramUsername" TEXT,
    "displayName" TEXT NOT NULL,
    "preferredLanguage" "Language" NOT NULL DEFAULT 'ENGLISH',
    "religion" "Religion" NOT NULL,
    "gender" "Gender" NOT NULL,
    "dateOfBirth" DATE NOT NULL,
    "accountStatus" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "deletedAt" TIMESTAMPTZ(6),
    "anonymizedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserAccountChangeRequest" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "requestType" "ChangeRequestType" NOT NULL,
    "status" "ChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
    "previousSnapshot" JSONB,
    "requestedReligion" "Religion",
    "requestedGender" "Gender",
    "requestedDateOfBirth" DATE,
    "requestedTelegramId" BIGINT,
    "requestedTelegramUsername" TEXT,
    "reason" TEXT,
    "reviewNote" TEXT,
    "reviewedByAdminId" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UserAccountChangeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserBlock" (
    "id" UUID NOT NULL,
    "blockerId" UUID NOT NULL,
    "blockedId" UUID NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "blockedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unblockedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminUser" (
    "id" UUID NOT NULL,
    "supabaseAuthId" UUID NOT NULL,
    "email" TEXT,
    "displayName" TEXT NOT NULL,
    "roleId" UUID NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AdminUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminRole" (
    "id" UUID NOT NULL,
    "code" "AdminRoleCode" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AdminRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminPermission" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminPermission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminRolePermission" (
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,
    "assignedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminRolePermission_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" UUID NOT NULL,
    "adminUserId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReligionCombination" (
    "id" UUID NOT NULL,
    "code" "ReligionCombinationCode" NOT NULL,
    "religionA" "Religion" NOT NULL,
    "religionB" "Religion" NOT NULL,
    "questionProportion" DECIMAL(5,2) NOT NULL DEFAULT 100.00,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ReligionCombination_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" UUID NOT NULL,
    "code" TEXT,
    "importanceWeight" DECIMAL(8,2) NOT NULL DEFAULT 1.00,
    "status" "QuestionStatus" NOT NULL DEFAULT 'DRAFT',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdByAdminId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionTranslation" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "language" "Language" NOT NULL,
    "text" TEXT NOT NULL,
    "helpText" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "QuestionTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerOption" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "optionKey" TEXT NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AnswerOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerOptionTranslation" (
    "id" UUID NOT NULL,
    "answerOptionId" UUID NOT NULL,
    "language" "Language" NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AnswerOptionTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionApplicability" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "religionCombinationId" UUID NOT NULL,
    "isApplicable" BOOLEAN NOT NULL DEFAULT true,
    "proportionWeight" DECIMAL(6,2),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "QuestionApplicability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IndividualScoringRule" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "answerOptionId" UUID NOT NULL,
    "points" DECIMAL(8,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "IndividualScoringRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompatibilityScoringRule" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "optionAId" UUID NOT NULL,
    "optionBId" UUID NOT NULL,
    "religionCombinationId" UUID,
    "compatibilityPoints" DECIMAL(8,2) NOT NULL,
    "isExactMatch" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CompatibilityScoringRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "religionCombinationId" UUID,
    "sourceTemplateId" UUID,
    "questionCount" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(6),
    "acceptedAt" TIMESTAMPTZ(6),
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "cancelledAt" TIMESTAMPTZ(6),
    "cancelledByUserId" UUID,
    "cancellationReason" TEXT,
    "deletedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentParticipant" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "ParticipantRole" NOT NULL,
    "status" "ParticipantStatus" NOT NULL DEFAULT 'PENDING',
    "languageSnapshot" "Language" NOT NULL,
    "religionSnapshot" "Religion" NOT NULL,
    "genderSnapshot" "Gender" NOT NULL,
    "joinedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AssessmentParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentQuestion" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "sourceType" "AssessmentQuestionSource" NOT NULL,
    "standardQuestionId" UUID,
    "customQuestionId" UUID,
    "displayOrder" INTEGER NOT NULL,
    "importanceWeightSnapshot" DECIMAL(8,2) NOT NULL,
    "questionTranslationsSnapshot" JSONB NOT NULL,
    "answerOptionsSnapshot" JSONB NOT NULL,
    "scoringRulesSnapshot" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssessmentQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentAnswer" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "participantId" UUID NOT NULL,
    "assessmentQuestionId" UUID NOT NULL,
    "selectedOptionKey" TEXT NOT NULL,
    "selectedStandardOptionId" UUID,
    "selectedCustomOptionId" UUID,
    "selectedOptionSnapshot" JSONB NOT NULL,
    "answeredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AssessmentAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentResult" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "participantAId" UUID NOT NULL,
    "participantBId" UUID NOT NULL,
    "participantAIndividualScore" DECIMAL(8,2) NOT NULL,
    "participantBIndividualScore" DECIMAL(8,2) NOT NULL,
    "pairwiseCompatibilityScore" DECIMAL(8,2) NOT NULL,
    "averageIndividualScore" DECIMAL(8,2) NOT NULL,
    "maxPossibleIndividualScore" DECIMAL(8,2),
    "maxPossibleCompatibilityScore" DECIMAL(8,2),
    "scoringMetadata" JSONB,
    "calculatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AssessmentResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnswerVisibilityPreference" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "participantId" UUID NOT NULL,
    "shareAnswersWithPartner" BOOLEAN NOT NULL DEFAULT false,
    "visibilityMode" "AnswerVisibilityMode" NOT NULL DEFAULT 'HIDDEN',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AnswerVisibilityPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "invitationType" "InvitationType" NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "inviteToken" TEXT NOT NULL,
    "targetTelegramUsername" TEXT,
    "targetTelegramId" BIGINT,
    "targetUserId" UUID,
    "acceptedByUserId" UUID,
    "acceptedByTelegramId" BIGINT,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(6),
    "declinedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomQuestion" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "creatorId" UUID NOT NULL,
    "slotNumber" INTEGER NOT NULL,
    "sourceLanguage" "Language",
    "questionText" TEXT NOT NULL,
    "defaultWeightSnapshot" DECIMAL(8,2) NOT NULL,
    "moderationStatus" "CustomQuestionModerationStatus" NOT NULL DEFAULT 'APPROVED',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CustomQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomAnswerOption" (
    "id" UUID NOT NULL,
    "customQuestionId" UUID NOT NULL,
    "displayOrder" INTEGER NOT NULL,
    "optionText" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomAnswerOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomQuestionTranslation" (
    "id" UUID NOT NULL,
    "customQuestionId" UUID NOT NULL,
    "language" "Language" NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CustomQuestionTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedTemplate" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TemplateCustomQuestion" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "slotNumber" INTEGER NOT NULL,
    "sourceLanguage" "Language",
    "questionText" TEXT NOT NULL,
    "optionsSnapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TemplateCustomQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Package" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "assessmentCredits" INTEGER NOT NULL,
    "priceEtb" DECIMAL(12,2) NOT NULL,
    "validityDays" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPackage" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "purchaseId" UUID NOT NULL,
    "initialCredits" INTEGER NOT NULL,
    "status" "UserPackageStatus" NOT NULL DEFAULT 'ACTIVE',
    "purchasedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMPTZ(6),
    "expiresAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UserPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllowanceBucket" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "allowanceType" "AllowanceType" NOT NULL,
    "userPackageId" UUID,
    "periodStart" TIMESTAMPTZ(6),
    "periodEnd" TIMESTAMPTZ(6),
    "expiresAt" TIMESTAMPTZ(6),
    "initialAmount" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AllowanceBucket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllowanceTransaction" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "bucketId" UUID NOT NULL,
    "transactionType" "AllowanceTransactionType" NOT NULL,
    "delta" INTEGER NOT NULL,
    "assessmentId" UUID,
    "invitationId" UUID,
    "adminUserId" UUID,
    "reason" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllowanceTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentMethod" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "methodType" "PaymentMethodType" NOT NULL,
    "accountName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "instructions" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "PaymentMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Purchase" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "packageId" UUID NOT NULL,
    "purchaseReference" TEXT NOT NULL,
    "amountEtb" DECIMAL(12,2) NOT NULL,
    "currency" "Currency" NOT NULL DEFAULT 'ETB',
    "status" "PurchaseStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "approvedAt" TIMESTAMPTZ(6),
    "approvedByAdminId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Purchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentSubmission" (
    "id" UUID NOT NULL,
    "purchaseId" UUID NOT NULL,
    "submittedByUserId" UUID NOT NULL,
    "paymentMethodId" UUID NOT NULL,
    "transactionId" TEXT NOT NULL,
    "amountPaidEtb" DECIMAL(12,2) NOT NULL,
    "receiptFileUrl" TEXT,
    "receiptTelegramFileId" TEXT,
    "status" "PaymentSubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "reviewedByAdminId" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "submittedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "PaymentSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserReport" (
    "id" UUID NOT NULL,
    "reporterUserId" UUID NOT NULL,
    "reportedUserId" UUID,
    "assessmentId" UUID,
    "customQuestionId" UUID,
    "category" "ReportCategory" NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "explanation" TEXT,
    "internalNotes" TEXT,
    "assignedAdminId" UUID,
    "resolvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "UserReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModerationAction" (
    "id" UUID NOT NULL,
    "reportId" UUID,
    "targetUserId" UUID,
    "adminUserId" UUID NOT NULL,
    "actionType" "ModerationActionType" NOT NULL,
    "reason" TEXT,
    "internalNote" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModerationAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProhibitedTerm" (
    "id" UUID NOT NULL,
    "term" TEXT NOT NULL,
    "language" "Language",
    "isRegex" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdByAdminId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ProhibitedTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionModerationRecord" (
    "id" UUID NOT NULL,
    "questionId" UUID,
    "customQuestionId" UUID,
    "decision" "QuestionModerationDecision" NOT NULL,
    "reason" TEXT,
    "internalNotes" TEXT,
    "reviewedByAdminId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuestionModerationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApprovedTelegramChannel" (
    "id" UUID NOT NULL,
    "telegramChannelId" BIGINT NOT NULL,
    "channelUsername" TEXT,
    "channelTitle" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "approvedByAdminId" UUID NOT NULL,
    "approvedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ApprovedTelegramChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnonymousReportRequest" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "requestedByParticipantId" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "status" "AnonymousReportRequestStatus" NOT NULL DEFAULT 'PENDING',
    "failureReason" TEXT,
    "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMPTZ(6),

    CONSTRAINT "AnonymousReportRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnonymousReportConsent" (
    "id" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "participantId" UUID NOT NULL,
    "consented" BOOLEAN NOT NULL,
    "consentedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(6),
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "AnonymousReportConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnonymousReportPublication" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "channelId" UUID NOT NULL,
    "pairwiseCompatibilityScore" DECIMAL(8,2) NOT NULL,
    "averageIndividualScore" DECIMAL(8,2) NOT NULL,
    "telegramMessageId" BIGINT,
    "publishedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnonymousReportPublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "id" UUID NOT NULL,
    "key" "SystemSettingKey" NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "updatedByAdminId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_telegramId_key" ON "User"("telegramId");

-- CreateIndex
CREATE INDEX "User_telegramUsername_idx" ON "User"("telegramUsername");

-- CreateIndex
CREATE INDEX "User_accountStatus_idx" ON "User"("accountStatus");

-- CreateIndex
CREATE INDEX "User_religion_gender_idx" ON "User"("religion", "gender");

-- CreateIndex
CREATE INDEX "UserAccountChangeRequest_userId_status_idx" ON "UserAccountChangeRequest"("userId", "status");

-- CreateIndex
CREATE INDEX "UserAccountChangeRequest_status_requestType_idx" ON "UserAccountChangeRequest"("status", "requestType");

-- CreateIndex
CREATE INDEX "UserAccountChangeRequest_reviewedByAdminId_idx" ON "UserAccountChangeRequest"("reviewedByAdminId");

-- CreateIndex
CREATE INDEX "UserBlock_blockerId_isActive_idx" ON "UserBlock"("blockerId", "isActive");

-- CreateIndex
CREATE INDEX "UserBlock_blockedId_isActive_idx" ON "UserBlock"("blockedId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "UserBlock_blockerId_blockedId_key" ON "UserBlock"("blockerId", "blockedId");

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_supabaseAuthId_key" ON "AdminUser"("supabaseAuthId");

-- CreateIndex
CREATE UNIQUE INDEX "AdminUser_email_key" ON "AdminUser"("email");

-- CreateIndex
CREATE INDEX "AdminUser_roleId_idx" ON "AdminUser"("roleId");

-- CreateIndex
CREATE INDEX "AdminUser_isActive_idx" ON "AdminUser"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "AdminRole_code_key" ON "AdminRole"("code");

-- CreateIndex
CREATE UNIQUE INDEX "AdminPermission_code_key" ON "AdminPermission"("code");

-- CreateIndex
CREATE INDEX "AdminAuditLog_adminUserId_createdAt_idx" ON "AdminAuditLog"("adminUserId", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_entityType_entityId_idx" ON "AdminAuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReligionCombination_code_key" ON "ReligionCombination"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Question_code_key" ON "Question"("code");

-- CreateIndex
CREATE INDEX "Question_status_isActive_idx" ON "Question"("status", "isActive");

-- CreateIndex
CREATE INDEX "QuestionTranslation_language_idx" ON "QuestionTranslation"("language");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionTranslation_questionId_language_key" ON "QuestionTranslation"("questionId", "language");

-- CreateIndex
CREATE INDEX "AnswerOption_questionId_isActive_idx" ON "AnswerOption"("questionId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerOption_questionId_optionKey_key" ON "AnswerOption"("questionId", "optionKey");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerOption_questionId_displayOrder_key" ON "AnswerOption"("questionId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerOption_questionId_id_key" ON "AnswerOption"("questionId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerOptionTranslation_answerOptionId_language_key" ON "AnswerOptionTranslation"("answerOptionId", "language");

-- CreateIndex
CREATE INDEX "QuestionApplicability_religionCombinationId_isApplicable_idx" ON "QuestionApplicability"("religionCombinationId", "isApplicable");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionApplicability_questionId_religionCombinationId_key" ON "QuestionApplicability"("questionId", "religionCombinationId");

-- CreateIndex
CREATE UNIQUE INDEX "IndividualScoringRule_questionId_answerOptionId_key" ON "IndividualScoringRule"("questionId", "answerOptionId");

-- CreateIndex
CREATE INDEX "CompatibilityScoringRule_questionId_optionAId_optionBId_idx" ON "CompatibilityScoringRule"("questionId", "optionAId", "optionBId");

-- CreateIndex
CREATE UNIQUE INDEX "CompatibilityScoringRule_questionId_optionAId_optionBId_rel_key" ON "CompatibilityScoringRule"("questionId", "optionAId", "optionBId", "religionCombinationId");

-- CreateIndex
CREATE INDEX "Assessment_creatorId_status_idx" ON "Assessment"("creatorId", "status");

-- CreateIndex
CREATE INDEX "Assessment_status_expiresAt_idx" ON "Assessment"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Assessment_createdAt_idx" ON "Assessment"("createdAt");

-- CreateIndex
CREATE INDEX "AssessmentParticipant_userId_status_idx" ON "AssessmentParticipant"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentParticipant_assessmentId_userId_key" ON "AssessmentParticipant"("assessmentId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentParticipant_assessmentId_role_key" ON "AssessmentParticipant"("assessmentId", "role");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentParticipant_assessmentId_id_key" ON "AssessmentParticipant"("assessmentId", "id");

-- CreateIndex
CREATE INDEX "AssessmentQuestion_assessmentId_idx" ON "AssessmentQuestion"("assessmentId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentQuestion_assessmentId_displayOrder_key" ON "AssessmentQuestion"("assessmentId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentQuestion_assessmentId_standardQuestionId_key" ON "AssessmentQuestion"("assessmentId", "standardQuestionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentQuestion_assessmentId_customQuestionId_key" ON "AssessmentQuestion"("assessmentId", "customQuestionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentQuestion_assessmentId_id_key" ON "AssessmentQuestion"("assessmentId", "id");

-- CreateIndex
CREATE INDEX "AssessmentAnswer_assessmentId_participantId_idx" ON "AssessmentAnswer"("assessmentId", "participantId");

-- CreateIndex
CREATE INDEX "AssessmentAnswer_assessmentQuestionId_idx" ON "AssessmentAnswer"("assessmentQuestionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentAnswer_participantId_assessmentQuestionId_key" ON "AssessmentAnswer"("participantId", "assessmentQuestionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentResult_assessmentId_key" ON "AssessmentResult"("assessmentId");

-- CreateIndex
CREATE INDEX "AssessmentResult_participantAId_idx" ON "AssessmentResult"("participantAId");

-- CreateIndex
CREATE INDEX "AssessmentResult_participantBId_idx" ON "AssessmentResult"("participantBId");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerVisibilityPreference_participantId_key" ON "AnswerVisibilityPreference"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerVisibilityPreference_assessmentId_participantId_key" ON "AnswerVisibilityPreference"("assessmentId", "participantId");

-- CreateIndex
CREATE UNIQUE INDEX "Invitation_inviteToken_key" ON "Invitation"("inviteToken");

-- CreateIndex
CREATE INDEX "Invitation_assessmentId_status_idx" ON "Invitation"("assessmentId", "status");

-- CreateIndex
CREATE INDEX "Invitation_creatorId_status_idx" ON "Invitation"("creatorId", "status");

-- CreateIndex
CREATE INDEX "Invitation_targetTelegramUsername_idx" ON "Invitation"("targetTelegramUsername");

-- CreateIndex
CREATE INDEX "Invitation_targetUserId_status_idx" ON "Invitation"("targetUserId", "status");

-- CreateIndex
CREATE INDEX "Invitation_status_expiresAt_idx" ON "Invitation"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "CustomQuestion_creatorId_idx" ON "CustomQuestion"("creatorId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomQuestion_assessmentId_slotNumber_key" ON "CustomQuestion"("assessmentId", "slotNumber");

-- CreateIndex
CREATE UNIQUE INDEX "CustomQuestion_assessmentId_id_key" ON "CustomQuestion"("assessmentId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CustomAnswerOption_customQuestionId_displayOrder_key" ON "CustomAnswerOption"("customQuestionId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "CustomQuestionTranslation_customQuestionId_language_key" ON "CustomQuestionTranslation"("customQuestionId", "language");

-- CreateIndex
CREATE INDEX "SavedTemplate_ownerId_createdAt_idx" ON "SavedTemplate"("ownerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TemplateCustomQuestion_templateId_slotNumber_key" ON "TemplateCustomQuestion"("templateId", "slotNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Package_code_key" ON "Package"("code");

-- CreateIndex
CREATE INDEX "Package_isActive_displayOrder_idx" ON "Package"("isActive", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "UserPackage_purchaseId_key" ON "UserPackage"("purchaseId");

-- CreateIndex
CREATE INDEX "UserPackage_userId_status_expiresAt_idx" ON "UserPackage"("userId", "status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AllowanceBucket_userPackageId_key" ON "AllowanceBucket"("userPackageId");

-- CreateIndex
CREATE INDEX "AllowanceBucket_userId_allowanceType_isActive_idx" ON "AllowanceBucket"("userId", "allowanceType", "isActive");

-- CreateIndex
CREATE INDEX "AllowanceBucket_userId_expiresAt_idx" ON "AllowanceBucket"("userId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AllowanceTransaction_idempotencyKey_key" ON "AllowanceTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "AllowanceTransaction_userId_createdAt_idx" ON "AllowanceTransaction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "AllowanceTransaction_bucketId_createdAt_idx" ON "AllowanceTransaction"("bucketId", "createdAt");

-- CreateIndex
CREATE INDEX "AllowanceTransaction_assessmentId_idx" ON "AllowanceTransaction"("assessmentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethod_code_key" ON "PaymentMethod"("code");

-- CreateIndex
CREATE INDEX "PaymentMethod_isActive_methodType_idx" ON "PaymentMethod"("isActive", "methodType");

-- CreateIndex
CREATE UNIQUE INDEX "Purchase_purchaseReference_key" ON "Purchase"("purchaseReference");

-- CreateIndex
CREATE INDEX "Purchase_userId_status_idx" ON "Purchase"("userId", "status");

-- CreateIndex
CREATE INDEX "Purchase_status_createdAt_idx" ON "Purchase"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentSubmission_transactionId_idx" ON "PaymentSubmission"("transactionId");

-- CreateIndex
CREATE INDEX "PaymentSubmission_purchaseId_status_idx" ON "PaymentSubmission"("purchaseId", "status");

-- CreateIndex
CREATE INDEX "PaymentSubmission_status_submittedAt_idx" ON "PaymentSubmission"("status", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSubmission_paymentMethodId_transactionId_key" ON "PaymentSubmission"("paymentMethodId", "transactionId");

-- CreateIndex
CREATE INDEX "UserReport_status_category_idx" ON "UserReport"("status", "category");

-- CreateIndex
CREATE INDEX "UserReport_reportedUserId_idx" ON "UserReport"("reportedUserId");

-- CreateIndex
CREATE INDEX "UserReport_reporterUserId_idx" ON "UserReport"("reporterUserId");

-- CreateIndex
CREATE INDEX "UserReport_assignedAdminId_idx" ON "UserReport"("assignedAdminId");

-- CreateIndex
CREATE INDEX "ModerationAction_reportId_createdAt_idx" ON "ModerationAction"("reportId", "createdAt");

-- CreateIndex
CREATE INDEX "ModerationAction_targetUserId_createdAt_idx" ON "ModerationAction"("targetUserId", "createdAt");

-- CreateIndex
CREATE INDEX "ModerationAction_adminUserId_createdAt_idx" ON "ModerationAction"("adminUserId", "createdAt");

-- CreateIndex
CREATE INDEX "ProhibitedTerm_isActive_language_idx" ON "ProhibitedTerm"("isActive", "language");

-- CreateIndex
CREATE UNIQUE INDEX "ProhibitedTerm_term_language_key" ON "ProhibitedTerm"("term", "language");

-- CreateIndex
CREATE INDEX "QuestionModerationRecord_questionId_createdAt_idx" ON "QuestionModerationRecord"("questionId", "createdAt");

-- CreateIndex
CREATE INDEX "QuestionModerationRecord_customQuestionId_createdAt_idx" ON "QuestionModerationRecord"("customQuestionId", "createdAt");

-- CreateIndex
CREATE INDEX "QuestionModerationRecord_reviewedByAdminId_idx" ON "QuestionModerationRecord"("reviewedByAdminId");

-- CreateIndex
CREATE UNIQUE INDEX "ApprovedTelegramChannel_telegramChannelId_key" ON "ApprovedTelegramChannel"("telegramChannelId");

-- CreateIndex
CREATE INDEX "ApprovedTelegramChannel_isActive_idx" ON "ApprovedTelegramChannel"("isActive");

-- CreateIndex
CREATE INDEX "AnonymousReportRequest_assessmentId_status_idx" ON "AnonymousReportRequest"("assessmentId", "status");

-- CreateIndex
CREATE INDEX "AnonymousReportRequest_channelId_status_idx" ON "AnonymousReportRequest"("channelId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AnonymousReportConsent_assessmentId_participantId_key" ON "AnonymousReportConsent"("assessmentId", "participantId");

-- CreateIndex
CREATE UNIQUE INDEX "AnonymousReportPublication_requestId_key" ON "AnonymousReportPublication"("requestId");

-- CreateIndex
CREATE INDEX "AnonymousReportPublication_channelId_publishedAt_idx" ON "AnonymousReportPublication"("channelId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SystemSetting_key_key" ON "SystemSetting"("key");

-- AddForeignKey
ALTER TABLE "UserAccountChangeRequest" ADD CONSTRAINT "UserAccountChangeRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAccountChangeRequest" ADD CONSTRAINT "UserAccountChangeRequest_reviewedByAdminId_fkey" FOREIGN KEY ("reviewedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminUser" ADD CONSTRAINT "AdminUser_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "AdminRole"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminRolePermission" ADD CONSTRAINT "AdminRolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "AdminRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminRolePermission" ADD CONSTRAINT "AdminRolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "AdminPermission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminAuditLog" ADD CONSTRAINT "AdminAuditLog_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionTranslation" ADD CONSTRAINT "QuestionTranslation_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerOption" ADD CONSTRAINT "AnswerOption_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerOptionTranslation" ADD CONSTRAINT "AnswerOptionTranslation_answerOptionId_fkey" FOREIGN KEY ("answerOptionId") REFERENCES "AnswerOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionApplicability" ADD CONSTRAINT "QuestionApplicability_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionApplicability" ADD CONSTRAINT "QuestionApplicability_religionCombinationId_fkey" FOREIGN KEY ("religionCombinationId") REFERENCES "ReligionCombination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndividualScoringRule" ADD CONSTRAINT "IndividualScoringRule_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndividualScoringRule" ADD CONSTRAINT "IndividualScoringRule_questionId_answerOptionId_fkey" FOREIGN KEY ("questionId", "answerOptionId") REFERENCES "AnswerOption"("questionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompatibilityScoringRule" ADD CONSTRAINT "CompatibilityScoringRule_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompatibilityScoringRule" ADD CONSTRAINT "CompatibilityScoringRule_questionId_optionAId_fkey" FOREIGN KEY ("questionId", "optionAId") REFERENCES "AnswerOption"("questionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompatibilityScoringRule" ADD CONSTRAINT "CompatibilityScoringRule_questionId_optionBId_fkey" FOREIGN KEY ("questionId", "optionBId") REFERENCES "AnswerOption"("questionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompatibilityScoringRule" ADD CONSTRAINT "CompatibilityScoringRule_religionCombinationId_fkey" FOREIGN KEY ("religionCombinationId") REFERENCES "ReligionCombination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_cancelledByUserId_fkey" FOREIGN KEY ("cancelledByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_religionCombinationId_fkey" FOREIGN KEY ("religionCombinationId") REFERENCES "ReligionCombination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_sourceTemplateId_fkey" FOREIGN KEY ("sourceTemplateId") REFERENCES "SavedTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentParticipant" ADD CONSTRAINT "AssessmentParticipant_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentParticipant" ADD CONSTRAINT "AssessmentParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentQuestion" ADD CONSTRAINT "AssessmentQuestion_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentQuestion" ADD CONSTRAINT "AssessmentQuestion_standardQuestionId_fkey" FOREIGN KEY ("standardQuestionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentQuestion" ADD CONSTRAINT "AssessmentQuestion_assessmentId_customQuestionId_fkey" FOREIGN KEY ("assessmentId", "customQuestionId") REFERENCES "CustomQuestion"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAnswer" ADD CONSTRAINT "AssessmentAnswer_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAnswer" ADD CONSTRAINT "AssessmentAnswer_assessmentId_participantId_fkey" FOREIGN KEY ("assessmentId", "participantId") REFERENCES "AssessmentParticipant"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAnswer" ADD CONSTRAINT "AssessmentAnswer_assessmentId_assessmentQuestionId_fkey" FOREIGN KEY ("assessmentId", "assessmentQuestionId") REFERENCES "AssessmentQuestion"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAnswer" ADD CONSTRAINT "AssessmentAnswer_selectedStandardOptionId_fkey" FOREIGN KEY ("selectedStandardOptionId") REFERENCES "AnswerOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAnswer" ADD CONSTRAINT "AssessmentAnswer_selectedCustomOptionId_fkey" FOREIGN KEY ("selectedCustomOptionId") REFERENCES "CustomAnswerOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentResult" ADD CONSTRAINT "AssessmentResult_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentResult" ADD CONSTRAINT "AssessmentResult_assessmentId_participantAId_fkey" FOREIGN KEY ("assessmentId", "participantAId") REFERENCES "AssessmentParticipant"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentResult" ADD CONSTRAINT "AssessmentResult_assessmentId_participantBId_fkey" FOREIGN KEY ("assessmentId", "participantBId") REFERENCES "AssessmentParticipant"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerVisibilityPreference" ADD CONSTRAINT "AnswerVisibilityPreference_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerVisibilityPreference" ADD CONSTRAINT "AnswerVisibilityPreference_assessmentId_participantId_fkey" FOREIGN KEY ("assessmentId", "participantId") REFERENCES "AssessmentParticipant"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomQuestion" ADD CONSTRAINT "CustomQuestion_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomQuestion" ADD CONSTRAINT "CustomQuestion_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomAnswerOption" ADD CONSTRAINT "CustomAnswerOption_customQuestionId_fkey" FOREIGN KEY ("customQuestionId") REFERENCES "CustomQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomQuestionTranslation" ADD CONSTRAINT "CustomQuestionTranslation_customQuestionId_fkey" FOREIGN KEY ("customQuestionId") REFERENCES "CustomQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedTemplate" ADD CONSTRAINT "SavedTemplate_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TemplateCustomQuestion" ADD CONSTRAINT "TemplateCustomQuestion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "SavedTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPackage" ADD CONSTRAINT "UserPackage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPackage" ADD CONSTRAINT "UserPackage_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPackage" ADD CONSTRAINT "UserPackage_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllowanceBucket" ADD CONSTRAINT "AllowanceBucket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllowanceBucket" ADD CONSTRAINT "AllowanceBucket_userPackageId_fkey" FOREIGN KEY ("userPackageId") REFERENCES "UserPackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllowanceTransaction" ADD CONSTRAINT "AllowanceTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllowanceTransaction" ADD CONSTRAINT "AllowanceTransaction_bucketId_fkey" FOREIGN KEY ("bucketId") REFERENCES "AllowanceBucket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllowanceTransaction" ADD CONSTRAINT "AllowanceTransaction_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllowanceTransaction" ADD CONSTRAINT "AllowanceTransaction_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "Invitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllowanceTransaction" ADD CONSTRAINT "AllowanceTransaction_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_approvedByAdminId_fkey" FOREIGN KEY ("approvedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentSubmission" ADD CONSTRAINT "PaymentSubmission_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentSubmission" ADD CONSTRAINT "PaymentSubmission_submittedByUserId_fkey" FOREIGN KEY ("submittedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentSubmission" ADD CONSTRAINT "PaymentSubmission_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "PaymentMethod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentSubmission" ADD CONSTRAINT "PaymentSubmission_reviewedByAdminId_fkey" FOREIGN KEY ("reviewedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_reportedUserId_fkey" FOREIGN KEY ("reportedUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_customQuestionId_fkey" FOREIGN KEY ("customQuestionId") REFERENCES "CustomQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserReport" ADD CONSTRAINT "UserReport_assignedAdminId_fkey" FOREIGN KEY ("assignedAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModerationAction" ADD CONSTRAINT "ModerationAction_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "UserReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModerationAction" ADD CONSTRAINT "ModerationAction_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModerationAction" ADD CONSTRAINT "ModerationAction_adminUserId_fkey" FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProhibitedTerm" ADD CONSTRAINT "ProhibitedTerm_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionModerationRecord" ADD CONSTRAINT "QuestionModerationRecord_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionModerationRecord" ADD CONSTRAINT "QuestionModerationRecord_customQuestionId_fkey" FOREIGN KEY ("customQuestionId") REFERENCES "CustomQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionModerationRecord" ADD CONSTRAINT "QuestionModerationRecord_reviewedByAdminId_fkey" FOREIGN KEY ("reviewedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApprovedTelegramChannel" ADD CONSTRAINT "ApprovedTelegramChannel_approvedByAdminId_fkey" FOREIGN KEY ("approvedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnonymousReportRequest" ADD CONSTRAINT "AnonymousReportRequest_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnonymousReportRequest" ADD CONSTRAINT "AnonymousReportRequest_assessmentId_requestedByParticipant_fkey" FOREIGN KEY ("assessmentId", "requestedByParticipantId") REFERENCES "AssessmentParticipant"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnonymousReportRequest" ADD CONSTRAINT "AnonymousReportRequest_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ApprovedTelegramChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnonymousReportConsent" ADD CONSTRAINT "AnonymousReportConsent_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnonymousReportConsent" ADD CONSTRAINT "AnonymousReportConsent_assessmentId_participantId_fkey" FOREIGN KEY ("assessmentId", "participantId") REFERENCES "AssessmentParticipant"("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnonymousReportPublication" ADD CONSTRAINT "AnonymousReportPublication_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AnonymousReportRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnonymousReportPublication" ADD CONSTRAINT "AnonymousReportPublication_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "ApprovedTelegramChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SystemSetting" ADD CONSTRAINT "SystemSetting_updatedByAdminId_fkey" FOREIGN KEY ("updatedByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

