-- 0017_solo_game_sessions_and_answers
-- Additive migration for Pairly Solo Mode session and answer persistence.
-- Preserves all shared GameQuestion records (onDelete Restrict) and isolates user game history.

CREATE TYPE "GameSessionMode" AS ENUM ('SOLO');

CREATE TYPE "GameSessionStatus" AS ENUM (
  'IN_PROGRESS',
  'COMPLETED',
  'ABANDONED'
);

CREATE TYPE "GameAnswerStatus" AS ENUM (
  'PENDING',
  'ANSWERED',
  'SKIPPED',
  'TIMED_OUT'
);

CREATE TABLE IF NOT EXISTS "GameSession" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL,
  "gameType" "GameType" NOT NULL,
  "mode" "GameSessionMode" NOT NULL DEFAULT 'SOLO',
  "language" "Language" NOT NULL,
  "status" "GameSessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "targetCount" INTEGER NOT NULL DEFAULT 1,
  "currentOrder" INTEGER NOT NULL DEFAULT 1,
  "perQuestionTimerSeconds" INTEGER,
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameSession_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "GameSession_userId_gameType_status_idx"
  ON "GameSession"("userId", "gameType", "status");
CREATE INDEX IF NOT EXISTS "GameSession_userId_createdAt_idx"
  ON "GameSession"("userId", "createdAt");

CREATE TABLE IF NOT EXISTS "GameAnswer" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "sessionId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "gameQuestionId" UUID NOT NULL,
  "questionOrder" INTEGER NOT NULL,
  "selectedChoiceKey" TEXT,
  "textAnswer" TEXT,
  "answerStatus" "GameAnswerStatus" NOT NULL DEFAULT 'PENDING',
  "startedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "timerDeadlineAt" TIMESTAMPTZ(6),
  "completedAt" TIMESTAMPTZ(6),
  "dateKey" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GameAnswer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GameAnswer_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES "GameSession"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GameAnswer_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GameAnswer_gameQuestionId_fkey"
    FOREIGN KEY ("gameQuestionId") REFERENCES "GameQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "GameAnswer_sessionId_gameQuestionId_key"
  ON "GameAnswer"("sessionId", "gameQuestionId");
CREATE UNIQUE INDEX IF NOT EXISTS "GameAnswer_sessionId_questionOrder_key"
  ON "GameAnswer"("sessionId", "questionOrder");
CREATE UNIQUE INDEX IF NOT EXISTS "GameAnswer_userId_dateKey_daily_key"
  ON "GameAnswer"("userId", "dateKey") WHERE "dateKey" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "GameAnswer_userId_gameQuestionId_idx"
  ON "GameAnswer"("userId", "gameQuestionId");
CREATE INDEX IF NOT EXISTS "GameAnswer_userId_dateKey_idx"
  ON "GameAnswer"("userId", "dateKey");
CREATE INDEX IF NOT EXISTS "GameAnswer_sessionId_answerStatus_questionOrder_idx"
  ON "GameAnswer"("sessionId", "answerStatus", "questionOrder");
