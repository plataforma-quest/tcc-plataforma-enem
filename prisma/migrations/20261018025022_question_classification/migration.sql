-- CreateEnum
CREATE TYPE "ClassificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "question_classifications" (
    "questionId" TEXT NOT NULL,
    "topicIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ClassificationStatus" NOT NULL DEFAULT 'PENDING',
    "evidence" JSONB NOT NULL,
    "contentHash" CHAR(64) NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "question_classifications_pkey" PRIMARY KEY ("questionId")
);

-- CreateIndex
CREATE INDEX "question_classifications_status_updatedAt_idx" ON "question_classifications"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "question_classifications_topicIds_idx" ON "question_classifications" USING GIN ("topicIds");

-- AddForeignKey
ALTER TABLE "question_classifications" ADD CONSTRAINT "question_classifications_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "question_classifications" ADD CONSTRAINT "question_classifications_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
