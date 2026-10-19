-- CreateEnum
CREATE TYPE "StudySessionStatus" AS ENUM ('RUNNING', 'PAUSED', 'FINISHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LearningActivityKind" AS ENUM ('QUESTION', 'FOCUS');

-- AlterTable
ALTER TABLE "simulado_attempts" ADD COLUMN     "xpRuleVersion" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "simulado_items" ADD COLUMN     "topicIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "study_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createKey" TEXT NOT NULL,
    "status" "StudySessionStatus" NOT NULL DEFAULT 'RUNNING',
    "targetMs" INTEGER NOT NULL,
    "confirmedMs" INTEGER NOT NULL DEFAULT 0,
    "xpEarned" INTEGER NOT NULL DEFAULT 0,
    "controllerId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "lastRequestId" TEXT,
    "lastHeartbeatAt" TIMESTAMP(3),
    "attentionDueAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "study_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "study_intervals" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "confirmedUntilAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "study_intervals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_activities" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "kind" "LearningActivityKind" NOT NULL,
    "questionId" TEXT,
    "attemptId" TEXT,
    "sessionId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "day" CHAR(10) NOT NULL,
    "area" "Area",
    "topicIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isCorrect" BOOLEAN,
    "durationMs" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "learning_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "xp_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "ruleVersion" INTEGER NOT NULL,
    "earnedAt" TIMESTAMP(3) NOT NULL,
    "day" CHAR(10) NOT NULL,
    "attemptId" TEXT,
    "sessionId" TEXT,

    CONSTRAINT "xp_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_study" (
    "userId" TEXT NOT NULL,
    "day" CHAR(10) NOT NULL,
    "focusMs" INTEGER NOT NULL DEFAULT 0,
    "focusXp" INTEGER NOT NULL DEFAULT 0,
    "answeredCount" INTEGER NOT NULL DEFAULT 0,
    "correctCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "daily_study_pkey" PRIMARY KEY ("userId","day")
);

-- CreateIndex
CREATE INDEX "study_sessions_userId_startedAt_idx" ON "study_sessions"("userId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "study_sessions_userId_createKey_key" ON "study_sessions"("userId", "createKey");

-- CreateIndex
CREATE INDEX "study_intervals_sessionId_startedAt_idx" ON "study_intervals"("sessionId", "startedAt");

-- CreateIndex
CREATE INDEX "learning_activities_userId_occurredAt_idx" ON "learning_activities"("userId", "occurredAt");

-- CreateIndex
CREATE INDEX "learning_activities_userId_questionId_occurredAt_idx" ON "learning_activities"("userId", "questionId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "learning_activities_userId_sourceKey_key" ON "learning_activities"("userId", "sourceKey");

-- CreateIndex
CREATE INDEX "xp_events_userId_earnedAt_idx" ON "xp_events"("userId", "earnedAt");

-- CreateIndex
CREATE UNIQUE INDEX "xp_events_userId_sourceKey_key" ON "xp_events"("userId", "sourceKey");

-- AddForeignKey
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_intervals" ADD CONSTRAINT "study_intervals_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "study_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_activities" ADD CONSTRAINT "learning_activities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_activities" ADD CONSTRAINT "learning_activities_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_activities" ADD CONSTRAINT "learning_activities_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "simulado_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_activities" ADD CONSTRAINT "learning_activities_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "study_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "simulado_attempts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "study_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_study" ADD CONSTRAINT "daily_study_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Database-enforced ownership-independent limits, including concurrent tabs/devices.
CREATE UNIQUE INDEX "study_sessions_one_open_per_user" ON "study_sessions" ("userId") WHERE "status" IN ('RUNNING','PAUSED');
CREATE UNIQUE INDEX "study_intervals_one_open_per_session" ON "study_intervals" ("sessionId") WHERE "endedAt" IS NULL;
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_valid_time" CHECK (
  "targetMs" BETWEEN 300000 AND 7200000 AND "confirmedMs" BETWEEN 0 AND "targetMs" AND "xpEarned" >= 0 AND "revision" >= 0
  AND (("status" IN ('FINISHED','CANCELLED')) = ("finishedAt" IS NOT NULL)));
ALTER TABLE "study_intervals" ADD CONSTRAINT "study_intervals_valid_time" CHECK (
  "confirmedUntilAt" >= "startedAt" AND ("endedAt" IS NULL OR "endedAt" = "confirmedUntilAt"));
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_positive_amount" CHECK ("amount" > 0 AND "ruleVersion" > 0);
ALTER TABLE "daily_study" ADD CONSTRAINT "daily_study_valid_totals" CHECK (
  "focusMs" BETWEEN 0 AND 86400000 AND "focusXp" BETWEEN 0 AND 24 AND "answeredCount" >= "correctCount" AND "correctCount" >= 0);
ALTER TABLE "learning_activities" ADD CONSTRAINT "learning_activities_valid_kind" CHECK (
  ("kind" = 'QUESTION' AND "questionId" IS NOT NULL AND "attemptId" IS NOT NULL AND "sessionId" IS NULL AND "isCorrect" IS NOT NULL AND "durationMs" = 0)
  OR ("kind" = 'FOCUS' AND "sessionId" IS NOT NULL AND "questionId" IS NULL AND "attemptId" IS NULL AND "isCorrect" IS NULL AND "durationMs" > 0));

-- Preserve every historical XP amount; do not recalculate or credit legacy User.xp.
INSERT INTO "xp_events" ("id","userId","sourceKey","kind","amount","ruleVersion","earnedAt","day","attemptId")
SELECT md5('legacy-xp:' || a."id")::uuid::text, s."userId", 'legacy-attempt:' || a."id", 'LEGACY', a."xpEarned", 1,
  a."finishedAt", to_char(a."finishedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD'), a."id"
FROM "simulado_attempts" a JOIN "simulados" s ON s."id" = a."simuladoId"
WHERE a."status" = 'FINISHED' AND a."xpEarned" > 0
ON CONFLICT ("userId","sourceKey") DO NOTHING;

INSERT INTO "learning_activities" ("id","userId","sourceKey","kind","questionId","attemptId","occurredAt","day","area","topicIds","isCorrect","durationMs")
SELECT md5('legacy-activity:' || ans."attemptId" || ':' || ans."itemId")::uuid::text, s."userId",
  'answer:' || a."id" || ':' || i."id", 'QUESTION', i."questionId", a."id", a."finishedAt",
  to_char(a."finishedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD'), i."area", i."topicIds", ans."isCorrect", 0
FROM "simulado_answers" ans JOIN "simulado_attempts" a ON a."id" = ans."attemptId"
JOIN "simulados" s ON s."id" = a."simuladoId" JOIN "simulado_items" i ON i."id" = ans."itemId"
WHERE a."status" = 'FINISHED' AND ans."selectedKey" IS NOT NULL
ON CONFLICT ("userId","sourceKey") DO NOTHING;

INSERT INTO "daily_study" ("userId","day","answeredCount","correctCount")
SELECT "userId","day",COUNT(*)::int,COUNT(*) FILTER (WHERE "isCorrect" = true)::int
FROM "learning_activities" WHERE "kind" = 'QUESTION' GROUP BY "userId","day";
