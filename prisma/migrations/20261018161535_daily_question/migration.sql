-- CreateTable
CREATE TABLE "daily_questions" (
    "day" CHAR(10) NOT NULL,
    "questionId" TEXT NOT NULL,
    "selectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_questions_pkey" PRIMARY KEY ("day")
);

-- CreateIndex
CREATE INDEX "daily_questions_questionId_idx" ON "daily_questions"("questionId");

-- AddForeignKey
ALTER TABLE "daily_questions" ADD CONSTRAINT "daily_questions_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
