-- Add Telegram participant one-time authentication code table,
-- CUSTOM_QUESTION_SCORING_RULES SystemSettingKey, and custom question scoring rule tables.

-- AlterEnum
ALTER TYPE "SystemSettingKey" ADD VALUE 'CUSTOM_QUESTION_SCORING_RULES';

-- CreateTable
CREATE TABLE "TelegramAuthCode" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "consumedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramAuthCode_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TelegramAuthCode_codeHash_key" ON "TelegramAuthCode"("codeHash");

-- CreateIndex
CREATE INDEX "TelegramAuthCode_userId_expiresAt_idx" ON "TelegramAuthCode"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "TelegramAuthCode_telegramId_expiresAt_idx" ON "TelegramAuthCode"("telegramId", "expiresAt");

-- AddForeignKey
ALTER TABLE "TelegramAuthCode"
  ADD CONSTRAINT "TelegramAuthCode_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "TelegramAuthCode"
  ADD CONSTRAINT "TelegramAuthCode_expires_after_created_chk"
  CHECK ("expiresAt" > "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CustomAnswerOption_customQuestionId_id_key" ON "CustomAnswerOption"("customQuestionId", "id");

-- CreateTable
CREATE TABLE "CustomIndividualScoringRule" (
    "id" UUID NOT NULL,
    "customQuestionId" UUID NOT NULL,
    "customAnswerOptionId" UUID NOT NULL,
    "points" DECIMAL(8,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CustomIndividualScoringRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomCompatibilityScoringRule" (
    "id" UUID NOT NULL,
    "customQuestionId" UUID NOT NULL,
    "optionAId" UUID NOT NULL,
    "optionBId" UUID NOT NULL,
    "compatibilityPoints" DECIMAL(8,2) NOT NULL,
    "isExactMatch" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CustomCompatibilityScoringRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomIndividualScoringRule_customQuestionId_customAnswerOptionId_key"
  ON "CustomIndividualScoringRule"("customQuestionId", "customAnswerOptionId");

-- CreateIndex
CREATE INDEX "CustomCompatibilityScoringRule_cqId_optionAId_optionBId_idx"
  ON "CustomCompatibilityScoringRule"("customQuestionId", "optionAId", "optionBId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomCompatibilityScoringRule_cqId_optionAId_optionBId_key"
  ON "CustomCompatibilityScoringRule"("customQuestionId", "optionAId", "optionBId");

-- AddForeignKey
ALTER TABLE "CustomIndividualScoringRule"
  ADD CONSTRAINT "CustomIndividualScoringRule_customQuestionId_fkey"
  FOREIGN KEY ("customQuestionId") REFERENCES "CustomQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomIndividualScoringRule"
  ADD CONSTRAINT "CustomIndividualScoringRule_customQuestionId_customAnswerOptionId_fkey"
  FOREIGN KEY ("customQuestionId", "customAnswerOptionId") REFERENCES "CustomAnswerOption"("customQuestionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "CustomIndividualScoringRule"
  ADD CONSTRAINT "CustomIndividualScoringRule_points_non_negative_chk"
  CHECK ("points" >= 0);

-- AddForeignKey
ALTER TABLE "CustomCompatibilityScoringRule"
  ADD CONSTRAINT "CustomCompatibilityScoringRule_customQuestionId_fkey"
  FOREIGN KEY ("customQuestionId") REFERENCES "CustomQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomCompatibilityScoringRule"
  ADD CONSTRAINT "CustomCompatibilityScoringRule_customQuestionId_optionAId_fkey"
  FOREIGN KEY ("customQuestionId", "optionAId") REFERENCES "CustomAnswerOption"("customQuestionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomCompatibilityScoringRule"
  ADD CONSTRAINT "CustomCompatibilityScoringRule_customQuestionId_optionBId_fkey"
  FOREIGN KEY ("customQuestionId", "optionBId") REFERENCES "CustomAnswerOption"("customQuestionId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "CustomCompatibilityScoringRule"
  ADD CONSTRAINT "CustomCompatibilityScoringRule_points_non_negative_chk"
  CHECK ("compatibilityPoints" >= 0);
