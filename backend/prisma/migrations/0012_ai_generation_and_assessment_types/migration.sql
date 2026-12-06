-- 0012_ai_generation_and_assessment_types
-- Additive migration for:
--   1. Three assessment types (PARTNERS, GIRLFRIEND_BOYFRIEND, GETTING_TO_KNOW_EACH_OTHER)
--      and receiver-only optional pairwise/participantA score columns on AssessmentResult
--   2. Saved UserProfile for AI-tailored generation context (separate from per-assessment customInstructions)
--   3. OpenRouter AI question generation batches, moderation queue, and Question provenance fields

CREATE TYPE "AssessmentType" AS ENUM (
  'PARTNERS',
  'GIRLFRIEND_BOYFRIEND',
  'GETTING_TO_KNOW_EACH_OTHER'
);

CREATE TYPE "QuestionGenerationSource" AS ENUM (
  'ADMIN',
  'AI'
);

CREATE TYPE "AiGenerationTarget" AS ENUM (
  'STANDARD_BANK',
  'ASSESSMENT_TAILORED'
);

CREATE TYPE "AiQuestionReviewStatus" AS ENUM (
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED'
);

ALTER TYPE "SystemSettingKey" ADD VALUE IF NOT EXISTS 'AI_GENERATION_CONFIG';

ALTER TABLE "Question"
  ADD COLUMN "isBankEligible" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "generationSource" "QuestionGenerationSource" NOT NULL DEFAULT 'ADMIN',
  ADD COLUMN "applicableAssessmentType" "AssessmentType";

CREATE INDEX "Question_generationSource_status_idx"
  ON "Question" ("generationSource", "status");

ALTER TABLE "Assessment"
  ADD COLUMN "assessmentType" "AssessmentType" NOT NULL DEFAULT 'PARTNERS',
  ADD COLUMN "customInstructions" TEXT;

CREATE INDEX "Assessment_assessmentType_idx"
  ON "Assessment" ("assessmentType");

ALTER TABLE "AssessmentResult"
  ALTER COLUMN "participantAIndividualScore" DROP NOT NULL,
  ALTER COLUMN "pairwiseCompatibilityScore" DROP NOT NULL;

ALTER TABLE "AssessmentResult"
  DROP CONSTRAINT IF EXISTS "AssessmentResult_scores_non_negative_chk";

ALTER TABLE "AssessmentResult"
  ADD CONSTRAINT "AssessmentResult_scores_non_negative_chk"
  CHECK (
    ("participantAIndividualScore" IS NULL OR "participantAIndividualScore" >= 0)
    AND "participantBIndividualScore" >= 0
    AND ("pairwiseCompatibilityScore" IS NULL OR "pairwiseCompatibilityScore" >= 0)
    AND "averageIndividualScore" >= 0
    AND ("maxPossibleIndividualScore" IS NULL OR "maxPossibleIndividualScore" >= 0)
    AND ("maxPossibleCompatibilityScore" IS NULL OR "maxPossibleCompatibilityScore" >= 0)
  );

CREATE TABLE "UserProfile" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "personalSummary" TEXT,
  "personalityTraits" TEXT,
  "valuesAndPriorities" TEXT,
  "relationshipExpectations" TEXT,
  "isCompleted" BOOLEAN NOT NULL DEFAULT false,
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "UserProfile_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "UserProfile_userId_key"
  ON "UserProfile" ("userId");

CREATE INDEX "UserProfile_isCompleted_idx"
  ON "UserProfile" ("isCompleted");

CREATE TABLE "AiGenerationBatch" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "target" "AiGenerationTarget" NOT NULL,
  "assessmentType" "AssessmentType" NOT NULL,
  "religionCombinationCode" "ReligionCombinationCode",
  "assessmentId" UUID,
  "requestedByAdminId" UUID,
  "requestedByUserId" UUID,
  "model" TEXT NOT NULL,
  "requestedCount" INTEGER NOT NULL,
  "promptInstructions" TEXT,
  "rawResponseSummary" TEXT,
  "status" TEXT NOT NULL DEFAULT 'COMPLETED',
  "errorMessage" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiGenerationBatch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiGenerationBatch_requestedCount_positive_chk" CHECK ("requestedCount" > 0),
  CONSTRAINT "AiGenerationBatch_assessmentId_fkey"
    FOREIGN KEY ("assessmentId") REFERENCES "Assessment" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AiGenerationBatch_requestedByAdminId_fkey"
    FOREIGN KEY ("requestedByAdminId") REFERENCES "AdminUser" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AiGenerationBatch_requestedByUserId_fkey"
    FOREIGN KEY ("requestedByUserId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "AiGenerationBatch_assessmentId_idx"
  ON "AiGenerationBatch" ("assessmentId");

CREATE INDEX "AiGenerationBatch_target_type_createdAt_idx"
  ON "AiGenerationBatch" ("target", "assessmentType", "createdAt");

CREATE INDEX "AiGenerationBatch_requestedByAdminId_idx"
  ON "AiGenerationBatch" ("requestedByAdminId");

CREATE INDEX "AiGenerationBatch_requestedByUserId_idx"
  ON "AiGenerationBatch" ("requestedByUserId");

CREATE TABLE "AiGeneratedQuestion" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "batchId" UUID NOT NULL,
  "assessmentId" UUID,
  "target" "AiGenerationTarget" NOT NULL,
  "assessmentType" "AssessmentType" NOT NULL,
  "reviewStatus" "AiQuestionReviewStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "translationsJson" JSONB NOT NULL,
  "optionsJson" JSONB NOT NULL,
  "rationale" TEXT,
  "hasProhibitedTermMatch" BOOLEAN NOT NULL DEFAULT false,
  "prohibitedTermMatches" JSONB,
  "reviewedByAdminId" UUID,
  "reviewedAt" TIMESTAMPTZ(6),
  "reviewNotes" TEXT,
  "approvedQuestionId" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AiGeneratedQuestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AiGeneratedQuestion_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "AiGenerationBatch" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiGeneratedQuestion_assessmentId_fkey"
    FOREIGN KEY ("assessmentId") REFERENCES "Assessment" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AiGeneratedQuestion_reviewedByAdminId_fkey"
    FOREIGN KEY ("reviewedByAdminId") REFERENCES "AdminUser" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AiGeneratedQuestion_approvedQuestionId_fkey"
    FOREIGN KEY ("approvedQuestionId") REFERENCES "Question" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AiGeneratedQuestion_approvedQuestionId_key"
  ON "AiGeneratedQuestion" ("approvedQuestionId");

CREATE INDEX "AiGeneratedQuestion_batchId_idx"
  ON "AiGeneratedQuestion" ("batchId");

CREATE INDEX "AiGeneratedQuestion_assessmentId_idx"
  ON "AiGeneratedQuestion" ("assessmentId");

CREATE INDEX "AiGeneratedQuestion_reviewStatus_idx"
  ON "AiGeneratedQuestion" ("reviewStatus");

CREATE INDEX "AiGeneratedQuestion_reviewedByAdminId_idx"
  ON "AiGeneratedQuestion" ("reviewedByAdminId");
