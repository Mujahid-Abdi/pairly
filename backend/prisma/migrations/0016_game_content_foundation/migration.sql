-- 0016_game_content_foundation
-- Additive migration for Pairly Game Content Management System (Foundation).
-- Preserves all existing tables, data, assessment snapshots, and scoring rules untouched.

CREATE TYPE "GameType" AS ENUM (
  'QUICK_FIRE',
  'WOULD_YOU_RATHER',
  'WHO_IS_MORE_LIKELY',
  'DAILY_QUESTION',
  'DAILY_CHALLENGE'
);

CREATE TYPE "GameAnswerType" AS ENUM (
  'OPEN_ENDED',
  'TWO_CHOICES',
  'PLAYER_SELECTION',
  'CHALLENGE_SET'
);

CREATE TYPE "GameContentSource" AS ENUM (
  'ADMIN',
  'AI',
  'USER'
);

CREATE TYPE "GameDifficulty" AS ENUM (
  'EASY',
  'MEDIUM',
  'HARD'
);

CREATE TYPE "GameContentTone" AS ENUM (
  'FUNNY_PLAYFUL',
  'THOUGHTFUL'
);

CREATE TABLE IF NOT EXISTS "GameCategory" (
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

  CONSTRAINT "GameCategory_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GameCategory_code_key" ON "GameCategory"("code");
CREATE INDEX IF NOT EXISTS "GameCategory_isActive_displayOrder_idx" ON "GameCategory"("isActive", "displayOrder");

CREATE TABLE IF NOT EXISTS "GameAiGenerationBatch" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "gameType" "GameType" NOT NULL,
  "categoryId" UUID NOT NULL,
  "targetLanguages" "Language"[] NOT NULL,
  "requestedCount" INTEGER NOT NULL,
  "model" TEXT NOT NULL,
  "promptSummary" TEXT,
  "rawResponseSummary" TEXT,
  "status" TEXT NOT NULL DEFAULT 'COMPLETED',
  "errorMessage" TEXT,
  "requestedByAdminId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameAiGenerationBatch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameAiGenerationBatch_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "GameCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "GameAiGenerationBatch_requestedByAdminId_fkey"
    FOREIGN KEY ("requestedByAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GameAiGenerationBatch_gameType_createdAt_idx" ON "GameAiGenerationBatch"("gameType", "createdAt");
CREATE INDEX IF NOT EXISTS "GameAiGenerationBatch_categoryId_idx" ON "GameAiGenerationBatch"("categoryId");
CREATE INDEX IF NOT EXISTS "GameAiGenerationBatch_requestedByAdminId_idx" ON "GameAiGenerationBatch"("requestedByAdminId");

CREATE TABLE IF NOT EXISTS "GameQuestion" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "gameType" "GameType" NOT NULL,
  "categoryId" UUID NOT NULL,
  "answerType" "GameAnswerType" NOT NULL,
  "tone" "GameContentTone" NOT NULL DEFAULT 'FUNNY_PLAYFUL',
  "difficulty" "GameDifficulty" NOT NULL DEFAULT 'EASY',
  "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "source" "GameContentSource" NOT NULL DEFAULT 'ADMIN',
  "moderationStatus" "QuestionStatus" NOT NULL DEFAULT 'DRAFT',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "hasProhibitedTermMatch" BOOLEAN NOT NULL DEFAULT false,
  "prohibitedTermMatches" JSONB,
  "duplicateConflicts" JSONB,
  "aiBatchId" UUID,
  "createdByAdminId" UUID,
  "createdByUserId" UUID,
  "reviewedByAdminId" UUID,
  "reviewedAt" TIMESTAMPTZ(6),
  "reviewNotes" TEXT,
  "archivedAt" TIMESTAMPTZ(6),
  "archivedByAdminId" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameQuestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameQuestion_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "GameCategory"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "GameQuestion_aiBatchId_fkey"
    FOREIGN KEY ("aiBatchId") REFERENCES "GameAiGenerationBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "GameQuestion_createdByAdminId_fkey"
    FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "GameQuestion_createdByUserId_fkey"
    FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "GameQuestion_reviewedByAdminId_fkey"
    FOREIGN KEY ("reviewedByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "GameQuestion_archivedByAdminId_fkey"
    FOREIGN KEY ("archivedByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GameQuestion_gameType_moderationStatus_isActive_idx"
  ON "GameQuestion"("gameType", "moderationStatus", "isActive");
CREATE INDEX IF NOT EXISTS "GameQuestion_categoryId_idx" ON "GameQuestion"("categoryId");
CREATE INDEX IF NOT EXISTS "GameQuestion_source_idx" ON "GameQuestion"("source");
CREATE INDEX IF NOT EXISTS "GameQuestion_tone_idx" ON "GameQuestion"("tone");
CREATE INDEX IF NOT EXISTS "GameQuestion_createdAt_idx" ON "GameQuestion"("createdAt");

CREATE TABLE IF NOT EXISTS "GameQuestionTranslation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "gameQuestionId" UUID NOT NULL,
  "language" "Language" NOT NULL,
  "text" TEXT NOT NULL,
  "promptHint" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameQuestionTranslation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameQuestionTranslation_gameQuestionId_fkey"
    FOREIGN KEY ("gameQuestionId") REFERENCES "GameQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "GameQuestionTranslation_gameQuestionId_language_key"
  ON "GameQuestionTranslation"("gameQuestionId", "language");
CREATE INDEX IF NOT EXISTS "GameQuestionTranslation_language_isActive_idx"
  ON "GameQuestionTranslation"("language", "isActive");

CREATE TABLE IF NOT EXISTS "GameQuestionChoice" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "gameQuestionId" UUID NOT NULL,
  "choiceKey" TEXT NOT NULL,
  "displayOrder" INTEGER NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameQuestionChoice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameQuestionChoice_gameQuestionId_fkey"
    FOREIGN KEY ("gameQuestionId") REFERENCES "GameQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "GameQuestionChoice_gameQuestionId_choiceKey_key"
  ON "GameQuestionChoice"("gameQuestionId", "choiceKey");
CREATE UNIQUE INDEX IF NOT EXISTS "GameQuestionChoice_gameQuestionId_displayOrder_key"
  ON "GameQuestionChoice"("gameQuestionId", "displayOrder");

CREATE TABLE IF NOT EXISTS "GameQuestionChoiceTranslation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "choiceId" UUID NOT NULL,
  "language" "Language" NOT NULL,
  "label" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameQuestionChoiceTranslation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameQuestionChoiceTranslation_choiceId_fkey"
    FOREIGN KEY ("choiceId") REFERENCES "GameQuestionChoice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "GameQuestionChoiceTranslation_choiceId_language_key"
  ON "GameQuestionChoiceTranslation"("choiceId", "language");

CREATE TABLE IF NOT EXISTS "GameModerationRecord" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "gameQuestionId" UUID NOT NULL,
  "moderatorAdminId" UUID NOT NULL,
  "fromStatus" "QuestionStatus" NOT NULL,
  "toStatus" "QuestionStatus" NOT NULL,
  "reason" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameModerationRecord_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameModerationRecord_gameQuestionId_fkey"
    FOREIGN KEY ("gameQuestionId") REFERENCES "GameQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GameModerationRecord_moderatorAdminId_fkey"
    FOREIGN KEY ("moderatorAdminId") REFERENCES "AdminUser"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GameModerationRecord_gameQuestionId_createdAt_idx"
  ON "GameModerationRecord"("gameQuestionId", "createdAt");
CREATE INDEX IF NOT EXISTS "GameModerationRecord_moderatorAdminId_idx"
  ON "GameModerationRecord"("moderatorAdminId");

CREATE TABLE IF NOT EXISTS "DailyChallenge" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "titleEn" TEXT NOT NULL,
  "titleOm" TEXT NOT NULL,
  "titleAm" TEXT NOT NULL,
  "description" TEXT,
  "scheduledDate" TEXT,
  "difficulty" "GameDifficulty" NOT NULL DEFAULT 'EASY',
  "moderationStatus" "QuestionStatus" NOT NULL DEFAULT 'DRAFT',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdByAdminId" UUID,
  "reviewedByAdminId" UUID,
  "reviewedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DailyChallenge_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DailyChallenge_createdByAdminId_fkey"
    FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "DailyChallenge_reviewedByAdminId_fkey"
    FOREIGN KEY ("reviewedByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "DailyChallenge_moderationStatus_isActive_idx"
  ON "DailyChallenge"("moderationStatus", "isActive");
CREATE INDEX IF NOT EXISTS "DailyChallenge_scheduledDate_idx"
  ON "DailyChallenge"("scheduledDate");

CREATE TABLE IF NOT EXISTS "DailyChallengeItem" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "challengeId" UUID NOT NULL,
  "gameQuestionId" UUID NOT NULL,
  "displayOrder" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DailyChallengeItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DailyChallengeItem_challengeId_fkey"
    FOREIGN KEY ("challengeId") REFERENCES "DailyChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "DailyChallengeItem_gameQuestionId_fkey"
    FOREIGN KEY ("gameQuestionId") REFERENCES "GameQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DailyChallengeItem_challengeId_gameQuestionId_key"
  ON "DailyChallengeItem"("challengeId", "gameQuestionId");
CREATE UNIQUE INDEX IF NOT EXISTS "DailyChallengeItem_challengeId_displayOrder_key"
  ON "DailyChallengeItem"("challengeId", "displayOrder");
CREATE INDEX IF NOT EXISTS "DailyChallengeItem_gameQuestionId_idx"
  ON "DailyChallengeItem"("gameQuestionId");

CREATE TABLE IF NOT EXISTS "DailyGameQuestionSelection" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "dateKey" TEXT NOT NULL,
  "timezone" TEXT NOT NULL,
  "language" "Language" NOT NULL,
  "gameQuestionId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DailyGameQuestionSelection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DailyGameQuestionSelection_gameQuestionId_fkey"
    FOREIGN KEY ("gameQuestionId") REFERENCES "GameQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DailyGameQuestionSelection_dateKey_language_key"
  ON "DailyGameQuestionSelection"("dateKey", "language");
CREATE INDEX IF NOT EXISTS "DailyGameQuestionSelection_gameQuestionId_createdAt_idx"
  ON "DailyGameQuestionSelection"("gameQuestionId", "createdAt");
