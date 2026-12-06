-- 0013_question_categories_and_personalized_ai
-- Additive schema for:
--   1. QuestionCategory organization for shared bank and personalized assessments
--   2. AssessmentGenerationMode (PREGENERATED | PERSONALIZED_AI) & category selections
--   3. Isolated assessment-scoped PersonalizedQuestion & PersonalizedAnswerOption tables
--      with optional promotedQuestionId trace (separate from Question bank)
--   4. Enum value addition for AssessmentQuestionSource ('PERSONALIZED_AI')

CREATE TYPE "AssessmentGenerationMode" AS ENUM (
  'PREGENERATED',
  'PERSONALIZED_AI'
);

ALTER TYPE "AssessmentQuestionSource" ADD VALUE IF NOT EXISTS 'PERSONALIZED_AI';

CREATE TABLE "QuestionCategory" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "nameEn" TEXT NOT NULL,
  "nameOm" TEXT NOT NULL,
  "nameAm" TEXT NOT NULL,
  "description" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "displayOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "QuestionCategory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "QuestionCategory_code_key"
  ON "QuestionCategory" ("code");

CREATE INDEX "QuestionCategory_isActive_displayOrder_idx"
  ON "QuestionCategory" ("isActive", "displayOrder");

ALTER TABLE "Question"
  ADD COLUMN "categoryId" UUID;

ALTER TABLE "Question"
  ADD CONSTRAINT "Question_categoryId_fkey"
  FOREIGN KEY ("categoryId") REFERENCES "QuestionCategory" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Question_categoryId_idx"
  ON "Question" ("categoryId");

ALTER TABLE "AiGeneratedQuestion"
  ADD COLUMN "categoryId" UUID;

ALTER TABLE "AiGeneratedQuestion"
  ADD CONSTRAINT "AiGeneratedQuestion_categoryId_fkey"
  FOREIGN KEY ("categoryId") REFERENCES "QuestionCategory" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "AiGeneratedQuestion_categoryId_idx"
  ON "AiGeneratedQuestion" ("categoryId");

ALTER TABLE "Assessment"
  ADD COLUMN "generationMode" "AssessmentGenerationMode" NOT NULL DEFAULT 'PREGENERATED';

CREATE INDEX "Assessment_generationMode_idx"
  ON "Assessment" ("generationMode");

CREATE TABLE "AssessmentCategorySelection" (
  "assessmentId" UUID NOT NULL,
  "categoryId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AssessmentCategorySelection_pkey" PRIMARY KEY ("assessmentId", "categoryId"),
  CONSTRAINT "AssessmentCategorySelection_assessmentId_fkey"
    FOREIGN KEY ("assessmentId") REFERENCES "Assessment" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AssessmentCategorySelection_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "QuestionCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "AssessmentCategorySelection_categoryId_idx"
  ON "AssessmentCategorySelection" ("categoryId");

CREATE TABLE "PersonalizedQuestion" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "assessmentId" UUID NOT NULL,
  "creatorId" UUID NOT NULL,
  "categoryId" UUID,
  "assessmentType" "AssessmentType" NOT NULL,
  "religionCombinationCode" "ReligionCombinationCode",
  "translationsJson" JSONB NOT NULL,
  "rationale" TEXT,
  "moderationStatus" "CustomQuestionModerationStatus" NOT NULL DEFAULT 'APPROVED',
  "prohibitedTermMatches" JSONB,
  "promotedQuestionId" UUID,
  "promotedAt" TIMESTAMPTZ(6),
  "promotedByAdminId" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PersonalizedQuestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PersonalizedQuestion_assessmentId_fkey"
    FOREIGN KEY ("assessmentId") REFERENCES "Assessment" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PersonalizedQuestion_creatorId_fkey"
    FOREIGN KEY ("creatorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "PersonalizedQuestion_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "QuestionCategory" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PersonalizedQuestion_promotedQuestionId_fkey"
    FOREIGN KEY ("promotedQuestionId") REFERENCES "Question" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "PersonalizedQuestion_promotedByAdminId_fkey"
    FOREIGN KEY ("promotedByAdminId") REFERENCES "AdminUser" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PersonalizedQuestion_assessmentId_id_key"
  ON "PersonalizedQuestion" ("assessmentId", "id");

CREATE INDEX "PersonalizedQuestion_assessmentId_idx"
  ON "PersonalizedQuestion" ("assessmentId");

CREATE INDEX "PersonalizedQuestion_categoryId_idx"
  ON "PersonalizedQuestion" ("categoryId");

CREATE INDEX "PersonalizedQuestion_creatorId_idx"
  ON "PersonalizedQuestion" ("creatorId");

CREATE INDEX "PersonalizedQuestion_promotedQuestionId_idx"
  ON "PersonalizedQuestion" ("promotedQuestionId");

CREATE TABLE "PersonalizedAnswerOption" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "personalizedQuestionId" UUID NOT NULL,
  "optionKey" TEXT NOT NULL,
  "displayOrder" INTEGER NOT NULL,
  "translationsJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "PersonalizedAnswerOption_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PersonalizedAnswerOption_pqId_fkey"
    FOREIGN KEY ("personalizedQuestionId") REFERENCES "PersonalizedQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PersonalizedAnswerOption_pqId_displayOrder_key"
  ON "PersonalizedAnswerOption" ("personalizedQuestionId", "displayOrder");

CREATE UNIQUE INDEX "PersonalizedAnswerOption_pqId_optionKey_key"
  ON "PersonalizedAnswerOption" ("personalizedQuestionId", "optionKey");

CREATE UNIQUE INDEX "PersonalizedAnswerOption_pqId_id_key"
  ON "PersonalizedAnswerOption" ("personalizedQuestionId", "id");

ALTER TABLE "AssessmentQuestion"
  ADD COLUMN "personalizedQuestionId" UUID;

CREATE UNIQUE INDEX "AssessmentQuestion_assessmentId_personalizedQuestionId_key"
  ON "AssessmentQuestion" ("assessmentId", "personalizedQuestionId");

ALTER TABLE "AssessmentQuestion"
  ADD CONSTRAINT "AssessmentQuestion_pqId_fkey"
  FOREIGN KEY ("assessmentId", "personalizedQuestionId")
  REFERENCES "PersonalizedQuestion" ("assessmentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AssessmentAnswer"
  ADD COLUMN "selectedPersonalizedOptionId" UUID;

CREATE INDEX "AssessmentAnswer_selectedPersonalizedOptionId_idx"
  ON "AssessmentAnswer" ("selectedPersonalizedOptionId");

ALTER TABLE "AssessmentAnswer"
  ADD CONSTRAINT "AssessmentAnswer_selectedPersonalizedOptionId_fkey"
  FOREIGN KEY ("selectedPersonalizedOptionId")
  REFERENCES "PersonalizedAnswerOption" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
