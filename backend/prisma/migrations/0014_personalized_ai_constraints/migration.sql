-- 0014_personalized_ai_constraints
-- Separated into migration 0014 because PostgreSQL requires newly added enum values
-- ('PERSONALIZED_AI' on AssessmentQuestionSource in 0013) to commit before being
-- referenced inside CHECK constraints.

ALTER TABLE "AssessmentQuestion"
  DROP CONSTRAINT IF EXISTS "AssessmentQuestion_source_consistency_chk";

ALTER TABLE "AssessmentQuestion"
  ADD CONSTRAINT "AssessmentQuestion_source_consistency_chk"
  CHECK (
    ("sourceType" = 'STANDARD' AND "standardQuestionId" IS NOT NULL AND "customQuestionId" IS NULL AND "personalizedQuestionId" IS NULL)
    OR
    ("sourceType" = 'CUSTOM' AND "customQuestionId" IS NOT NULL AND "standardQuestionId" IS NULL AND "personalizedQuestionId" IS NULL)
    OR
    ("sourceType" = 'PERSONALIZED_AI' AND "personalizedQuestionId" IS NOT NULL AND "standardQuestionId" IS NULL AND "customQuestionId" IS NULL)
  );

ALTER TABLE "AssessmentAnswer"
  DROP CONSTRAINT IF EXISTS "AssessmentAnswer_single_option_source_chk";

ALTER TABLE "AssessmentAnswer"
  ADD CONSTRAINT "AssessmentAnswer_single_option_source_chk"
  CHECK (
    (CASE WHEN "selectedStandardOptionId" IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN "selectedCustomOptionId" IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN "selectedPersonalizedOptionId" IS NOT NULL THEN 1 ELSE 0 END)
    <= 1
  );
