-- 0010_audit_remediation_constraints
-- Additive constraint refinements from Pairly V1 Audit Remediation:
-- 1. Replace table-wide PaymentSubmission uniqueness with active-only partial unique indexes
--    so users can resubmit rejected proofs with the same transactionId while blocking duplicate
--    PENDING or APPROVED transaction IDs.
-- 2. Allow target-less support/contact-admin inquiries (`category = 'OTHER'` with non-empty explanation)
--    on UserReport without violating UserReport_target_present_chk.

DROP INDEX IF EXISTS "PaymentSubmission_paymentMethodId_transactionId_key";
DROP INDEX IF EXISTS "PaymentSubmission_method_normalized_tx_unique_idx";

CREATE UNIQUE INDEX "PaymentSubmission_method_tx_active_unique_idx"
  ON "PaymentSubmission" ("paymentMethodId", "transactionId")
  WHERE "status" <> 'REJECTED';

CREATE UNIQUE INDEX "PaymentSubmission_method_norm_tx_active_unique_idx"
  ON "PaymentSubmission" ("paymentMethodId", LOWER(BTRIM("transactionId")))
  WHERE "status" <> 'REJECTED';

ALTER TABLE "UserReport"
  DROP CONSTRAINT IF EXISTS "UserReport_target_present_chk";

ALTER TABLE "UserReport"
  ADD CONSTRAINT "UserReport_target_or_category_chk"
  CHECK (
    "reportedUserId" IS NOT NULL
    OR "assessmentId" IS NOT NULL
    OR "customQuestionId" IS NOT NULL
    OR ("category" = 'OTHER' AND NULLIF(BTRIM("explanation"), '') IS NOT NULL)
  );
