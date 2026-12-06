-- 0015_translation_activation_and_answer_types
-- Additive migration for:
-- 1. Independent translation activation controls (isActive on QuestionTranslation & AnswerOptionTranslation)
-- 2. Flexible question answer types (QuestionAnswerType enum on Question & AssessmentQuestion)
-- 3. Safe question deletion / archiving columns (deletedAt, deletedByAdminId on Question)
-- 4. Multi-select option selections table (AssessmentAnswerSelection) preserving single-row AssessmentAnswer constraints

CREATE TYPE "QuestionAnswerType" AS ENUM (
  'YES_NO',
  'MULTIPLE_CHOICE',
  'MULTIPLE_SELECT',
  'CUSTOM'
);

ALTER TABLE "Question"
  ADD COLUMN IF NOT EXISTS "answerType" "QuestionAnswerType" NOT NULL DEFAULT 'YES_NO',
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "deletedByAdminId" UUID;

ALTER TABLE "Question"
  ADD CONSTRAINT "Question_deletedByAdminId_fkey"
  FOREIGN KEY ("deletedByAdminId") REFERENCES "AdminUser"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "Question_deletedAt_idx" ON "Question"("deletedAt");
CREATE INDEX IF NOT EXISTS "Question_answerType_idx" ON "Question"("answerType");

ALTER TABLE "QuestionTranslation"
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "QuestionTranslation_questionId_isActive_idx"
  ON "QuestionTranslation"("questionId", "isActive");

ALTER TABLE "AnswerOptionTranslation"
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "AssessmentQuestion"
  ADD COLUMN IF NOT EXISTS "answerType" "QuestionAnswerType" NOT NULL DEFAULT 'YES_NO';

CREATE TABLE IF NOT EXISTS "AssessmentAnswerSelection" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "assessmentAnswerId" UUID NOT NULL,
  "answerOptionId" UUID NOT NULL,
  "optionKey" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AssessmentAnswerSelection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AssessmentAnswerSelection_answerId_fkey"
    FOREIGN KEY ("assessmentAnswerId") REFERENCES "AssessmentAnswer"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AssessmentAnswerSelection_answerOptionId_fkey"
    FOREIGN KEY ("answerOptionId") REFERENCES "AnswerOption"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "AssessmentAnswerSelection_answerId_answerOptionId_key"
  ON "AssessmentAnswerSelection"("assessmentAnswerId", "answerOptionId");

CREATE INDEX IF NOT EXISTS "AssessmentAnswerSelection_answerOptionId_idx"
  ON "AssessmentAnswerSelection"("answerOptionId");
