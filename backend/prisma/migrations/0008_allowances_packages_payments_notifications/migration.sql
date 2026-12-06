-- Add AllowanceBucket.remainingAmount, PaymentSubmission verification/duplicate fields,
-- DuplicatePaymentFlag investigation model, and Notification model with integrity constraints.

-- CreateEnum
CREATE TYPE "DuplicateFlagStatus" AS ENUM ('OPEN', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM (
  'ALLOWANCE_DEDUCTION',
  'LOW_ALLOWANCE_BALANCE',
  'MONTHLY_ALLOWANCE_RENEWAL',
  'PAYMENT_SUBMISSION_RECEIVED',
  'PAYMENT_APPROVED',
  'PAYMENT_REJECTED',
  'PACKAGE_ACTIVATED',
  'PACKAGE_EXPIRED',
  'REMINDER'
);

-- CreateEnum
CREATE TYPE "NotificationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- AlterTable AllowanceBucket
ALTER TABLE "AllowanceBucket" ADD COLUMN "remainingAmount" INTEGER NOT NULL DEFAULT 0;

-- Backfill any pre-existing active buckets safely before CHECK constraint
UPDATE "AllowanceBucket"
SET "remainingAmount" = GREATEST(0, "initialAmount")
WHERE "remainingAmount" = 0 AND "initialAmount" > 0;

-- AddCheckConstraint
ALTER TABLE "AllowanceBucket"
  ADD CONSTRAINT "AllowanceBucket_remainingAmount_non_negative_chk"
  CHECK ("remainingAmount" >= 0);

-- CreateIndex
CREATE INDEX "AllowanceBucket_userId_allowanceType_isActive_expiresAt_idx"
  ON "AllowanceBucket"("userId", "allowanceType", "isActive", "expiresAt");

-- AlterTable PaymentSubmission
ALTER TABLE "PaymentSubmission"
  ADD COLUMN "internalVerificationNote" TEXT,
  ADD COLUMN "isDuplicateFlagged" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "duplicateFlagReason" TEXT;

-- CreateIndex
CREATE INDEX "PaymentSubmission_isDuplicateFlagged_status_idx"
  ON "PaymentSubmission"("isDuplicateFlagged", "status");

-- CreateTable DuplicatePaymentFlag
CREATE TABLE "DuplicatePaymentFlag" (
    "id" UUID NOT NULL,
    "purchaseId" UUID NOT NULL,
    "flaggedByUserId" UUID NOT NULL,
    "paymentMethodId" UUID NOT NULL,
    "submittedTransactionId" TEXT NOT NULL,
    "normalizedTransactionId" TEXT NOT NULL,
    "existingSubmissionId" UUID NOT NULL,
    "flaggedSubmissionId" UUID,
    "amountPaidEtb" DECIMAL(12,2) NOT NULL,
    "receiptFileUrl" TEXT,
    "receiptTelegramFileId" TEXT,
    "status" "DuplicateFlagStatus" NOT NULL DEFAULT 'OPEN',
    "flagReason" TEXT NOT NULL,
    "investigationNote" TEXT,
    "resolution" TEXT,
    "resolvedByAdminId" UUID,
    "resolvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "DuplicatePaymentFlag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DuplicatePaymentFlag_status_createdAt_idx" ON "DuplicatePaymentFlag"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DuplicatePaymentFlag_normalizedTransactionId_idx" ON "DuplicatePaymentFlag"("normalizedTransactionId");

-- CreateIndex
CREATE INDEX "DuplicatePaymentFlag_existingSubmissionId_idx" ON "DuplicatePaymentFlag"("existingSubmissionId");

-- AddForeignKey
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_purchaseId_fkey"
  FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_flaggedByUserId_fkey"
  FOREIGN KEY ("flaggedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_paymentMethodId_fkey"
  FOREIGN KEY ("paymentMethodId") REFERENCES "PaymentMethod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_existingSubmissionId_fkey"
  FOREIGN KEY ("existingSubmissionId") REFERENCES "PaymentSubmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_flaggedSubmissionId_fkey"
  FOREIGN KEY ("flaggedSubmissionId") REFERENCES "PaymentSubmission"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_resolvedByAdminId_fkey"
  FOREIGN KEY ("resolvedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_amountPaidEtb_non_negative_chk"
  CHECK ("amountPaidEtb" >= 0);

-- AddCheckConstraint
ALTER TABLE "DuplicatePaymentFlag"
  ADD CONSTRAINT "DuplicatePaymentFlag_normalizedTransactionId_non_empty_chk"
  CHECK (BTRIM("normalizedTransactionId") <> '');

-- CreateTable Notification
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "status" "NotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "idempotencyKey" TEXT,
    "scheduledFor" TIMESTAMPTZ(6),
    "sentAt" TIMESTAMPTZ(6),
    "failureReason" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_status_scheduledFor_idx" ON "Notification"("status", "scheduledFor");

-- AddForeignKey
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_title_non_empty_chk"
  CHECK (BTRIM("title") <> '');

-- AddCheckConstraint
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_message_non_empty_chk"
  CHECK (BTRIM("message") <> '');
