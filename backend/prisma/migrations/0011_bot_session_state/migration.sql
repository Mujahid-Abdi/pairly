-- 0011_bot_session_state
-- Additive table for persisting active Telegram bot wizard and answering sessions
-- across backend restarts while avoiding in-memory-only session loss.

CREATE TABLE "BotSessionState" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "telegramId" BIGINT NOT NULL,
  "flowKind" TEXT NOT NULL,
  "state" JSONB NOT NULL,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "BotSessionState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BotSessionState_telegramId_flowKind_key"
  ON "BotSessionState" ("telegramId", "flowKind");

CREATE INDEX "BotSessionState_expiresAt_idx"
  ON "BotSessionState" ("expiresAt");
