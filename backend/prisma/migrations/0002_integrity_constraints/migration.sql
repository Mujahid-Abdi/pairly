-- Pairly custom PostgreSQL integrity constraints & partial unique indexes
-- Complements Prisma schema definitions where Prisma DSL does not support
-- CHECK constraints, partial unique indexes for nullable columns, or expression indexes.

-- ============================================================================
-- 2. USER MANAGEMENT
-- ============================================================================

ALTER TABLE "UserBlock"
  ADD CONSTRAINT "UserBlock_no_self_block_chk"
  CHECK ("blockerId" <> "blockedId");

-- ============================================================================
-- 4. QUESTION MANAGEMENT & SCORING RULES
-- ============================================================================

ALTER TABLE "ReligionCombination"
  ADD CONSTRAINT "ReligionCombination_questionProportion_range_chk"
  CHECK ("questionProportion" >= 0 AND "questionProportion" <= 100);

ALTER TABLE "Question"
  ADD CONSTRAINT "Question_importanceWeight_non_negative_chk"
  CHECK ("importanceWeight" >= 0);

ALTER TABLE "AnswerOption"
  ADD CONSTRAINT "AnswerOption_displayOrder_positive_chk"
  CHECK ("displayOrder" > 0);

ALTER TABLE "QuestionApplicability"
  ADD CONSTRAINT "QuestionApplicability_proportionWeight_non_negative_chk"
  CHECK ("proportionWeight" IS NULL OR "proportionWeight" >= 0);

ALTER TABLE "IndividualScoringRule"
  ADD CONSTRAINT "IndividualScoringRule_points_non_negative_chk"
  CHECK ("points" >= 0);

ALTER TABLE "CompatibilityScoringRule"
  ADD CONSTRAINT "CompatibilityScoringRule_points_non_negative_chk"
  CHECK ("compatibilityPoints" >= 0);

-- Prevent duplicate unscoped (religionCombinationId IS NULL) compatibility rules
CREATE UNIQUE INDEX "CompatibilityScoringRule_unscoped_unique_idx"
  ON "CompatibilityScoringRule" ("questionId", "optionAId", "optionBId")
  WHERE "religionCombinationId" IS NULL;

-- ============================================================================
-- 5. ASSESSMENT MANAGEMENT & 6. INVITATIONS
-- ============================================================================

ALTER TABLE "Assessment"
  ADD CONSTRAINT "Assessment_questionCount_positive_chk"
  CHECK ("questionCount" > 0);

ALTER TABLE "AssessmentQuestion"
  ADD CONSTRAINT "AssessmentQuestion_displayOrder_positive_chk"
  CHECK ("displayOrder" > 0);

ALTER TABLE "AssessmentQuestion"
  ADD CONSTRAINT "AssessmentQuestion_importanceWeightSnapshot_non_negative_chk"
  CHECK ("importanceWeightSnapshot" >= 0);

ALTER TABLE "AssessmentQuestion"
  ADD CONSTRAINT "AssessmentQuestion_source_consistency_chk"
  CHECK (
    ("sourceType" = 'STANDARD' AND "standardQuestionId" IS NOT NULL AND "customQuestionId" IS NULL)
    OR
    ("sourceType" = 'CUSTOM' AND "customQuestionId" IS NOT NULL AND "standardQuestionId" IS NULL)
  );

ALTER TABLE "AssessmentAnswer"
  ADD CONSTRAINT "AssessmentAnswer_single_option_source_chk"
  CHECK (NOT ("selectedStandardOptionId" IS NOT NULL AND "selectedCustomOptionId" IS NOT NULL));

ALTER TABLE "AssessmentResult"
  ADD CONSTRAINT "AssessmentResult_distinct_participants_chk"
  CHECK ("participantAId" <> "participantBId");

ALTER TABLE "AssessmentResult"
  ADD CONSTRAINT "AssessmentResult_scores_non_negative_chk"
  CHECK (
    "participantAIndividualScore" >= 0
    AND "participantBIndividualScore" >= 0
    AND "pairwiseCompatibilityScore" >= 0
    AND "averageIndividualScore" >= 0
    AND ("maxPossibleIndividualScore" IS NULL OR "maxPossibleIndividualScore" >= 0)
    AND ("maxPossibleCompatibilityScore" IS NULL OR "maxPossibleCompatibilityScore" >= 0)
  );

ALTER TABLE "Invitation"
  ADD CONSTRAINT "Invitation_no_self_accept_chk"
  CHECK ("acceptedByUserId" IS NULL OR "creatorId" <> "acceptedByUserId");

ALTER TABLE "Invitation"
  ADD CONSTRAINT "Invitation_no_self_target_chk"
  CHECK ("targetUserId" IS NULL OR "creatorId" <> "targetUserId");

-- ============================================================================
-- 7. CUSTOM QUESTIONS AND TEMPLATES
-- ============================================================================

ALTER TABLE "CustomQuestion"
  ADD CONSTRAINT "CustomQuestion_slotNumber_range_chk"
  CHECK ("slotNumber" BETWEEN 1 AND 3);

ALTER TABLE "CustomQuestion"
  ADD CONSTRAINT "CustomQuestion_defaultWeightSnapshot_non_negative_chk"
  CHECK ("defaultWeightSnapshot" >= 0);

ALTER TABLE "CustomAnswerOption"
  ADD CONSTRAINT "CustomAnswerOption_displayOrder_positive_chk"
  CHECK ("displayOrder" > 0);

ALTER TABLE "TemplateCustomQuestion"
  ADD CONSTRAINT "TemplateCustomQuestion_slotNumber_range_chk"
  CHECK ("slotNumber" BETWEEN 1 AND 3);

-- ============================================================================
-- 8. ALLOWANCES, PACKAGES & 9. PAYMENTS
-- ============================================================================

ALTER TABLE "Package"
  ADD CONSTRAINT "Package_non_negative_values_chk"
  CHECK (
    "assessmentCredits" >= 0
    AND "priceEtb" >= 0
    AND ("validityDays" IS NULL OR "validityDays" > 0)
  );

ALTER TABLE "UserPackage"
  ADD CONSTRAINT "UserPackage_initialCredits_non_negative_chk"
  CHECK ("initialCredits" >= 0);

ALTER TABLE "AllowanceBucket"
  ADD CONSTRAINT "AllowanceBucket_initialAmount_non_negative_chk"
  CHECK ("initialAmount" >= 0);

ALTER TABLE "Purchase"
  ADD CONSTRAINT "Purchase_amountEtb_non_negative_chk"
  CHECK ("amountEtb" >= 0);

ALTER TABLE "PaymentSubmission"
  ADD CONSTRAINT "PaymentSubmission_amountPaidEtb_non_negative_chk"
  CHECK ("amountPaidEtb" >= 0);

ALTER TABLE "PaymentSubmission"
  ADD CONSTRAINT "PaymentSubmission_transactionId_non_empty_chk"
  CHECK (BTRIM("transactionId") <> '');

CREATE UNIQUE INDEX "PaymentSubmission_method_normalized_tx_unique_idx"
  ON "PaymentSubmission" ("paymentMethodId", LOWER(BTRIM("transactionId")));

-- ============================================================================
-- 10. MODERATION & 11. ANONYMOUS REPORTS
-- ============================================================================

ALTER TABLE "UserReport"
  ADD CONSTRAINT "UserReport_target_present_chk"
  CHECK (
    "reportedUserId" IS NOT NULL
    OR "assessmentId" IS NOT NULL
    OR "customQuestionId" IS NOT NULL
  );

ALTER TABLE "QuestionModerationRecord"
  ADD CONSTRAINT "QuestionModerationRecord_single_target_chk"
  CHECK (
    ("questionId" IS NOT NULL AND "customQuestionId" IS NULL)
    OR
    ("questionId" IS NULL AND "customQuestionId" IS NOT NULL)
  );

-- Prevent duplicate global (language IS NULL) or language-scoped prohibited terms
CREATE UNIQUE INDEX "ProhibitedTerm_global_term_unique_idx"
  ON "ProhibitedTerm" (LOWER(BTRIM("term")))
  WHERE "language" IS NULL;

CREATE UNIQUE INDEX "ProhibitedTerm_scoped_term_unique_idx"
  ON "ProhibitedTerm" (LOWER(BTRIM("term")), "language")
  WHERE "language" IS NOT NULL;

ALTER TABLE "AnonymousReportPublication"
  ADD CONSTRAINT "AnonymousReportPublication_scores_non_negative_chk"
  CHECK (
    "pairwiseCompatibilityScore" >= 0
    AND "averageIndividualScore" >= 0
  );
