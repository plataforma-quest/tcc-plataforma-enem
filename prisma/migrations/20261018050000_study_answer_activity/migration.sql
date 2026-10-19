-- AlterTable
-- Extend the source invariant; existing rows and exam relationships stay valid.
ALTER TABLE "learning_activities" DROP CONSTRAINT "learning_activities_valid_kind";
ALTER TABLE "learning_activities" ADD COLUMN     "studyAnswerId" TEXT;

ALTER TABLE "learning_activities" ADD CONSTRAINT "learning_activities_valid_kind" CHECK (
  ("kind" = 'QUESTION' AND "questionId" IS NOT NULL AND "sessionId" IS NULL AND "isCorrect" IS NOT NULL AND "durationMs" = 0
    AND (("attemptId" IS NOT NULL AND "studyAnswerId" IS NULL) OR ("attemptId" IS NULL AND "studyAnswerId" IS NOT NULL)))
  OR ("kind" = 'FOCUS' AND "sessionId" IS NOT NULL AND "questionId" IS NULL AND "attemptId" IS NULL AND "studyAnswerId" IS NULL AND "isCorrect" IS NULL AND "durationMs" > 0));

-- CreateIndex
CREATE UNIQUE INDEX "learning_activities_studyAnswerId_key" ON "learning_activities"("studyAnswerId");

-- AddForeignKey
ALTER TABLE "learning_activities" ADD CONSTRAINT "learning_activities_studyAnswerId_fkey" FOREIGN KEY ("studyAnswerId") REFERENCES "study_answers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

