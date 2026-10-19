-- CreateEnum
CREATE TYPE "RewardCategory" AS ENUM ('DAILY', 'WEEKLY', 'SPECIAL', 'STREAK', 'PRESENCE', 'GOAL');

-- AlterTable
ALTER TABLE "daily_study" ADD COLUMN     "qualifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "learning_activities" ADD COLUMN     "questionOrder" INTEGER;

-- CreateTable
CREATE TABLE "study_rewards" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "period" VARCHAR(10) NOT NULL,
    "periodEnd" CHAR(10),
    "category" "RewardCategory" NOT NULL,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "target" INTEGER NOT NULL,
    "xpReward" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "study_rewards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "streak_protections" (
    "userId" TEXT NOT NULL,
    "day" CHAR(10) NOT NULL,
    "month" CHAR(7) NOT NULL,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "streak_protections_pkey" PRIMARY KEY ("userId","day")
);

-- CreateIndex
CREATE INDEX "study_rewards_userId_claimedAt_category_idx" ON "study_rewards"("userId", "claimedAt", "category");

-- CreateIndex
CREATE UNIQUE INDEX "study_rewards_userId_code_period_key" ON "study_rewards"("userId", "code", "period");

-- CreateIndex
CREATE UNIQUE INDEX "streak_protections_userId_month_key" ON "streak_protections"("userId", "month");

-- CreateIndex
CREATE INDEX "learning_activities_userId_day_kind_idx" ON "learning_activities"("userId", "day", "kind");

-- AddForeignKey
ALTER TABLE "study_rewards" ADD CONSTRAINT "study_rewards_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "streak_protections" ADD CONSTRAINT "streak_protections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Preserve the order of historical exam items without altering their snapshots.
UPDATE learning_activities a SET "questionOrder" = i."order"
FROM simulado_items i WHERE a.kind = 'QUESTION' AND a."sourceKey" = 'answer:' || a."attemptId" || ':' || i.id;

-- Recognize real historical study days. No XP or rewards are granted by migration.
UPDATE daily_study d SET "qualifiedAt" = COALESCE((SELECT MAX(a."occurredAt") FROM learning_activities a
  WHERE a."userId" = d."userId" AND a.day = d.day), NOW() AT TIME ZONE 'UTC')
WHERE d."focusMs" >= 600000 OR (SELECT COUNT(DISTINCT a."questionId") FROM learning_activities a
  WHERE a."userId" = d."userId" AND a.day = d.day AND a.kind = 'QUESTION') >= 5;

ALTER TABLE study_rewards ADD CONSTRAINT study_rewards_valid_progress CHECK (
  target > 0 AND progress BETWEEN 0 AND target AND "xpReward" BETWEEN 1 AND 250
  AND (("completedAt" IS NOT NULL) = (progress = target))
  AND ("claimedAt" IS NULL OR ("completedAt" IS NOT NULL AND "claimedAt" >= "completedAt")));
ALTER TABLE study_rewards ADD CONSTRAINT study_rewards_valid_period CHECK (
  (category IN ('SPECIAL','STREAK') AND period = 'lifetime' AND "periodEnd" IS NULL)
  OR (category IN ('DAILY','WEEKLY','PRESENCE','GOAL') AND period ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND "periodEnd" > period));
ALTER TABLE streak_protections ADD CONSTRAINT streak_protections_valid_month CHECK (
  day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' AND month = left(day, 7));
ALTER TABLE learning_activities ADD CONSTRAINT learning_activities_valid_order CHECK (
  "questionOrder" IS NULL OR (kind = 'QUESTION' AND "questionOrder" > 0));
