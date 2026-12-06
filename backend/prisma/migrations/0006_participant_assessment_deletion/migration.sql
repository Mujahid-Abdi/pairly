-- Add participant-specific soft-deletion column and index so deleting one participant's copy
-- preserves the other participant's independently retained assessment history and results.

-- AlterTable
ALTER TABLE "AssessmentParticipant" ADD COLUMN "deletedAt" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "AssessmentParticipant_userId_deletedAt_idx" ON "AssessmentParticipant"("userId", "deletedAt");
