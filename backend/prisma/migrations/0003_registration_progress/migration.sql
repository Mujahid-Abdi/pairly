-- CreateEnum
CREATE TYPE "RegistrationStep" AS ENUM ('LANGUAGE', 'DISPLAY_NAME', 'RELIGION', 'GENDER', 'DATE_OF_BIRTH');

-- CreateTable
CREATE TABLE "RegistrationProgress" (
    "id" UUID NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "telegramUsername" TEXT,
    "currentStep" "RegistrationStep" NOT NULL DEFAULT 'LANGUAGE',
    "preferredLanguage" "Language",
    "displayName" TEXT,
    "religion" "Religion",
    "gender" "Gender",
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "RegistrationProgress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RegistrationProgress_telegramId_key" ON "RegistrationProgress"("telegramId");

-- CreateIndex
CREATE INDEX "RegistrationProgress_currentStep_idx" ON "RegistrationProgress"("currentStep");

-- AddCheckConstraint
ALTER TABLE "RegistrationProgress"
  ADD CONSTRAINT "RegistrationProgress_displayName_non_empty_chk"
  CHECK ("displayName" IS NULL OR BTRIM("displayName") <> '');
