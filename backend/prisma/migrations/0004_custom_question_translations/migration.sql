-- Add CustomAnswerOptionTranslation table and TemplateCustomQuestion.translationsSnapshot column

-- AlterTable
ALTER TABLE "TemplateCustomQuestion" ADD COLUMN "translationsSnapshot" JSONB;

-- CreateTable
CREATE TABLE "CustomAnswerOptionTranslation" (
    "id" UUID NOT NULL,
    "customAnswerOptionId" UUID NOT NULL,
    "language" "Language" NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CustomAnswerOptionTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CustomAnswerOptionTranslation_customAnswerOptionId_language_key"
  ON "CustomAnswerOptionTranslation"("customAnswerOptionId", "language");

-- AddForeignKey
ALTER TABLE "CustomAnswerOptionTranslation"
  ADD CONSTRAINT "CustomAnswerOptionTranslation_customAnswerOptionId_fkey"
  FOREIGN KEY ("customAnswerOptionId") REFERENCES "CustomAnswerOption"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "CustomAnswerOptionTranslation"
  ADD CONSTRAINT "CustomAnswerOptionTranslation_label_non_empty_chk"
  CHECK (BTRIM("label") <> '');
