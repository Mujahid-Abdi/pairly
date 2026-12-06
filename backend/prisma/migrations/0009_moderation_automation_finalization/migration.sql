-- Moderation, account banning, notification retry tracking, and automation finalization

-- AlterEnum
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'BANNED';
ALTER TYPE "ModerationActionType" ADD VALUE IF NOT EXISTS 'BAN_USER';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'MODERATION_REPORT_UPDATED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ACCOUNT_MODERATION';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CUSTOM_QUESTION_MODERATED';

-- AlterTable
ALTER TABLE "Notification"
  ADD COLUMN IF NOT EXISTS "retryCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastAttemptAt" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notification_status_retryCount_idx" ON "Notification"("status", "retryCount");

-- AddCheckConstraint
ALTER TABLE "Notification"
  ADD CONSTRAINT "Notification_retryCount_non_negative_chk"
  CHECK ("retryCount" >= 0);
