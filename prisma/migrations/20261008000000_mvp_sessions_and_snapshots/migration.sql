-- Generated with Prisma 6 migrate diff against the initial migration.
-- Additive: legacy records and tables are preserved.
CREATE TYPE "AttemptStatus" AS ENUM ('IN_PROGRESS', 'FINISHED');

ALTER TABLE "questions" ADD COLUMN "content" JSONB,
ADD COLUMN "examKey" TEXT, ADD COLUMN "externalIndex" INTEGER,
ADD COLUMN "externalKey" TEXT, ADD COLUMN "fetchedAt" TIMESTAMP(3),
ADD COLUMN "isAvailable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "language" TEXT, ADD COLUMN "provider" TEXT, ADD COLUMN "sourceUrl" TEXT,
ALTER COLUMN "subject" DROP NOT NULL, ALTER COLUMN "difficulty" DROP NOT NULL,
ALTER COLUMN "difficulty" DROP DEFAULT;

ALTER TABLE "simulado_items" ADD COLUMN "area" "Area", ADD COLUMN "correctKey" TEXT,
ADD COLUMN "externalKey" TEXT, ADD COLUMN "snapshot" JSONB, ADD COLUMN "explanation" TEXT;
ALTER TABLE "simulados" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "filters" JSONB;

CREATE TABLE "sessions" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "tokenHash" CHAR(64) NOT NULL,
  "csrfToken" CHAR(64) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "simulado_attempts" (
  "id" TEXT NOT NULL, "simuladoId" TEXT NOT NULL,
  "status" "AttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL,
  "finishedAt" TIMESTAMP(3), "answeredCount" INTEGER, "correctCount" INTEGER,
  "xpEarned" INTEGER NOT NULL DEFAULT 0, CONSTRAINT "simulado_attempts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "attempt_counts_check" CHECK (
    "xpEarned" >= 0 AND ("answeredCount" IS NULL OR "answeredCount" >= 0)
    AND ("correctCount" IS NULL OR ("correctCount" >= 0 AND "correctCount" <= "answeredCount"))
  ),
  CONSTRAINT "attempt_result_check" CHECK (
    ("status" = 'IN_PROGRESS' AND "finishedAt" IS NULL AND "answeredCount" IS NULL AND "correctCount" IS NULL AND "xpEarned" = 0)
    OR ("status" = 'FINISHED' AND "finishedAt" IS NOT NULL AND "answeredCount" IS NOT NULL AND "correctCount" IS NOT NULL)
  ),
  CONSTRAINT "attempt_time_check" CHECK ("expiresAt" > "startedAt")
);
CREATE TABLE "simulado_answers" (
  "attemptId" TEXT NOT NULL, "itemId" TEXT NOT NULL, "simuladoId" TEXT NOT NULL,
  "selectedKey" CHAR(1), "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "isCorrect" BOOLEAN, CONSTRAINT "simulado_answers_pkey" PRIMARY KEY ("attemptId", "itemId"),
  CONSTRAINT "answer_letter_check" CHECK ("selectedKey" IS NULL OR "selectedKey" IN ('A','B','C','D','E'))
);
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");
CREATE UNIQUE INDEX "simulado_attempts_simuladoId_key" ON "simulado_attempts"("simuladoId");
CREATE INDEX "simulado_attempts_status_expiresAt_idx" ON "simulado_attempts"("status", "expiresAt");
CREATE UNIQUE INDEX "simulado_attempts_id_simuladoId_key" ON "simulado_attempts"("id", "simuladoId");
CREATE INDEX "simulado_answers_itemId_simuladoId_idx" ON "simulado_answers"("itemId", "simuladoId");
CREATE UNIQUE INDEX "questions_externalKey_key" ON "questions"("externalKey");
CREATE INDEX "questions_provider_year_area_isAvailable_idx" ON "questions"("provider", "year", "area", "isAvailable");
CREATE UNIQUE INDEX "simulado_items_simuladoId_order_key" ON "simulado_items"("simuladoId", "order");
CREATE UNIQUE INDEX "simulado_items_id_simuladoId_key" ON "simulado_items"("id", "simuladoId");
CREATE INDEX "simulados_userId_createdAt_idx" ON "simulados"("userId", "createdAt");
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "simulado_attempts" ADD CONSTRAINT "simulado_attempts_simuladoId_fkey" FOREIGN KEY ("simuladoId") REFERENCES "simulados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "simulado_answers" ADD CONSTRAINT "simulado_answers_attemptId_simuladoId_fkey" FOREIGN KEY ("attemptId", "simuladoId") REFERENCES "simulado_attempts"("id", "simuladoId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "simulado_answers" ADD CONSTRAINT "simulado_answers_itemId_simuladoId_fkey" FOREIGN KEY ("itemId", "simuladoId") REFERENCES "simulado_items"("id", "simuladoId") ON DELETE RESTRICT ON UPDATE CASCADE;
