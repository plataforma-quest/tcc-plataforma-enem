-- CreateTable
CREATE TABLE "study_answers" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "selectedKey" CHAR(1) NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "xpEarned" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "study_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "difficulty_ratings" (
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "difficulty_ratings_pkey" PRIMARY KEY ("userId","questionId")
);

-- CreateTable
CREATE TABLE "social_profiles" (
    "userId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "avatar" TEXT NOT NULL DEFAULT 'owl',
    "visibility" TEXT NOT NULL DEFAULT 'PRIVATE',
    "shareXp" BOOLEAN NOT NULL DEFAULT false,
    "shareTime" BOOLEAN NOT NULL DEFAULT false,
    "shareStreak" BOOLEAN NOT NULL DEFAULT false,
    "shareAchievements" BOOLEAN NOT NULL DEFAULT false,
    "dailyQuestions" INTEGER NOT NULL DEFAULT 5,
    "dailyMinutes" INTEGER NOT NULL DEFAULT 10,
    "weeklyMinutes" INTEGER NOT NULL DEFAULT 150,
    "referralCode" TEXT NOT NULL,

    CONSTRAINT "social_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "friendships" (
    "userAId" TEXT NOT NULL,
    "userBId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "friendships_pkey" PRIMARY KEY ("userAId","userBId")
);

-- CreateTable
CREATE TABLE "agoras" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "image" TEXT NOT NULL DEFAULT 'owl',
    "ownerId" TEXT NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "weeklyGoalMinutes" INTEGER NOT NULL DEFAULT 300,
    "goalUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agoras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agora_members" (
    "userId" TEXT NOT NULL,
    "agoraId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'MEMBER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agora_members_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "referrals" (
    "inviteeId" TEXT NOT NULL,
    "inviterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validatedAt" TIMESTAMP(3),

    CONSTRAINT "referrals_pkey" PRIMARY KEY ("inviteeId")
);

-- CreateIndex
CREATE INDEX "study_answers_userId_questionId_createdAt_idx" ON "study_answers"("userId", "questionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "study_answers_userId_requestKey_key" ON "study_answers"("userId", "requestKey");

-- CreateIndex
CREATE INDEX "difficulty_ratings_questionId_idx" ON "difficulty_ratings"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "social_profiles_handle_key" ON "social_profiles"("handle");

-- CreateIndex
CREATE UNIQUE INDEX "social_profiles_referralCode_key" ON "social_profiles"("referralCode");

-- CreateIndex
CREATE INDEX "friendships_userBId_status_idx" ON "friendships"("userBId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "agoras_inviteCode_key" ON "agoras"("inviteCode");

-- CreateIndex
CREATE INDEX "agora_members_agoraId_joinedAt_idx" ON "agora_members"("agoraId", "joinedAt");

-- CreateIndex
CREATE INDEX "referrals_inviterId_validatedAt_idx" ON "referrals"("inviterId", "validatedAt");

-- AddForeignKey
ALTER TABLE "study_answers" ADD CONSTRAINT "study_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "study_answers" ADD CONSTRAINT "study_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "difficulty_ratings" ADD CONSTRAINT "difficulty_ratings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "difficulty_ratings" ADD CONSTRAINT "difficulty_ratings_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_profiles" ADD CONSTRAINT "social_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_userAId_fkey" FOREIGN KEY ("userAId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_userBId_fkey" FOREIGN KEY ("userBId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agoras" ADD CONSTRAINT "agoras_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agora_members" ADD CONSTRAINT "agora_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agora_members" ADD CONSTRAINT "agora_members_agoraId_fkey" FOREIGN KEY ("agoraId") REFERENCES "agoras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referrals" ADD CONSTRAINT "referrals_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Domain invariants also apply to writes outside the API.
ALTER TABLE "study_answers" ADD CONSTRAINT "study_answers_choice_check" CHECK ("selectedKey" IN ('A','B','C','D','E') AND "xpEarned" >= 0);
ALTER TABLE "difficulty_ratings" ADD CONSTRAINT "difficulty_range_check" CHECK ("value" BETWEEN 0 AND 10);
ALTER TABLE "friendships" ADD CONSTRAINT "friendships_pair_check" CHECK ("userAId" < "userBId" AND "requesterId" IN ("userAId","userBId") AND "status" IN ('PENDING','ACCEPTED'));
ALTER TABLE "social_profiles" ADD CONSTRAINT "profile_preferences_check" CHECK ("visibility" IN ('PUBLIC','FRIENDS','PRIVATE') AND "dailyQuestions" BETWEEN 1 AND 100 AND "dailyMinutes" BETWEEN 5 AND 240 AND "weeklyMinutes" BETWEEN 30 AND 1680);
ALTER TABLE "agora_members" ADD CONSTRAINT "agora_role_check" CHECK ("role" IN ('OWNER','ADMIN','MEMBER'));
ALTER TABLE "agoras" ADD CONSTRAINT "agora_goal_check" CHECK ("weeklyGoalMinutes" BETWEEN 30 AND 10080);
ALTER TABLE "referrals" ADD CONSTRAINT "referral_self_check" CHECK ("inviteeId" <> "inviterId");
