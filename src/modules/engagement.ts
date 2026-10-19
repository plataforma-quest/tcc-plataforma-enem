import { Router } from 'express';
import { Prisma, type PrismaClient, type StudyReward } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../lib/http';
import { idSchema, paginationSchema } from '../lib/validation';
import { addDays, STUDY_TIME_ZONE, studyDay, weekStart } from '../lib/study-time';
import { authenticated, requireAuth, requireCsrf } from './auth';
import { answerMetrics, definitionByCode, milestones, streakMetrics, STUDY_GOAL } from './engagement-rules';
import { creditXp, lockXpUser, syncLegacyXp } from './xp';

async function qualifyDays(tx: Prisma.TransactionClient, userId: string, today: string) {
  return tx.$queryRaw<{ day: string }[]>`
    UPDATE daily_study d SET "qualifiedAt" = COALESCE((SELECT MAX(a."occurredAt") FROM learning_activities a WHERE a."userId" = d."userId" AND a.day = d.day), NOW() AT TIME ZONE 'UTC')
    WHERE d."userId" = ${userId} AND d."qualifiedAt" IS NULL AND d.day <= ${today}
      AND (d."focusMs" >= 600000 OR (d."answeredCount" >= 5 AND
        (SELECT COUNT(DISTINCT a."questionId") FROM learning_activities a WHERE a."userId" = d."userId" AND a.day = d.day AND a.kind = 'QUESTION') >= 5))
    RETURNING d.day`;
}
async function streakState(tx: Prisma.TransactionClient, userId: string, today: string) {
  const [days, protections] = await Promise.all([
    tx.dailyStudy.findMany({ where: { userId, qualifiedAt: { not: null }, day: { lte: today } }, select: { day: true } }),
    tx.streakProtection.findMany({ where: { userId, day: { lte: today } }, select: { day: true, month: true } }),
  ]);
  return { ...streakMetrics(days.map(d => d.day), protections.map(p => p.day), today), days, protections };
}

async function saveReward(tx: Prisma.TransactionClient, userId: string, code: string, period: string, periodEnd: string | null, progress: number, now: Date) {
  const def = definitionByCode.get(code)!;
  const value = Math.max(0, Math.min(def.target, Math.floor(progress)));
  const existing = await tx.studyReward.findUnique({ where: { userId_code_period: { userId, code, period } } });
  if (existing?.completedAt || existing?.progress === value) return;
  const completedAt = value >= def.target ? now : null;
  await tx.studyReward.upsert({ where: { userId_code_period: { userId, code, period } },
    create: { userId, code, period, periodEnd, category: def.category, progress: value, target: def.target, xpReward: def.xp, completedAt },
    update: { progress: value, completedAt } });
}

// Caller holds the user lock. This is part of the study transaction, so a
// completed mission survives midnight even if its page was never opened.
export async function refreshEngagement(tx: Prisma.TransactionClient, userId: string, now: Date, dirtyDays: string[] = []) {
  const today = studyDay(now), changed = await qualifyDays(tx, userId, today);
  let streak = await streakState(tx, userId, today);
  const missed = addDays(today, -1), month = missed.slice(0, 7);
  if (changed.some(d => d.day === today) && !streak.yesterdayComplete && streak.beforeMissedDay >= 3 && !streak.protections.some(p => p.month === month)) {
    await tx.streakProtection.createMany({ data: { userId, day: missed, month, usedAt: now }, skipDuplicates: true });
    streak = await streakState(tx, userId, today);
  }
  const periods = [...new Set([today, ...dirtyDays.filter(d => d <= today)])];
  const weeks = [...new Set(periods.map(weekStart))];
  for (const monday of weeks) {
    const end = addDays(monday, 7);
    const [answers, days] = await Promise.all([
      tx.learningActivity.findMany({ where: { userId, kind: 'QUESTION', day: { gte: monday, lt: end } },
        select: { questionId: true, isCorrect: true, topicIds: true, area: true, day: true },
        orderBy: [{ occurredAt: 'asc' }, { attemptId: 'asc' }, { questionOrder: 'asc' }, { id: 'asc' }] }),
      tx.dailyStudy.findMany({ where: { userId, day: { gte: monday, lt: end } } }),
    ]);
    const weekly = answerMetrics(answers);
    const weekValues = { WEEKLY_FOCUS: days.reduce((sum, d) => sum + d.focusMs, 0) / 60000,
      WEEKLY_QUESTIONS: weekly.answered, WEEKLY_DAYS: days.filter(d => d.qualifiedAt).length,
      WEEKLY_ACCURACY: weekly.answered >= 20 ? weekly.accuracy : 0 };
    for (const [code, value] of Object.entries(weekValues)) await saveReward(tx, userId, code, monday, end, value, now);
    for (const day of periods.filter(d => weekStart(d) === monday)) {
      const daily = answerMetrics(answers.filter(a => a.day === day)), record = days.find(d => d.day === day);
      const values = { DAILY_QUESTIONS: daily.answered, DAILY_CONSECUTIVE: daily.bestRun, DAILY_FOCUS: (record?.focusMs ?? 0) / 60000,
        DAILY_SUBJECTS: daily.subjects, DAILY_GOAL: record?.qualifiedAt ? 1 : 0 };
      for (const [code, value] of Object.entries(values)) await saveReward(tx, userId, code, day, addDays(day, 1), value, now);
    }
  }
  const [first, total] = await Promise.all([
    tx.simuladoAttempt.findFirst({ where: { status: 'FINISHED', answeredCount: { gte: 5 }, simulado: { userId } }, select: { id: true } }),
    tx.$queryRaw<{ count: number }[]>`SELECT COUNT(DISTINCT "questionId")::int AS count FROM learning_activities WHERE "userId" = ${userId} AND kind = 'QUESTION'`,
  ]);
  await saveReward(tx, userId, 'FIRST_SIMULADO', 'lifetime', null, first ? 1 : 0, now);
  await saveReward(tx, userId, 'FIFTY_QUESTIONS', 'lifetime', null, total[0].count, now);
  await saveReward(tx, userId, 'JOIN_AGORA', 'lifetime', null, 0, now);
  await saveReward(tx, userId, 'VALID_INVITE', 'lifetime', null, 0, now);
  await saveReward(tx, userId, 'DAILY_PRESENCE', today, addDays(today, 1), 1, now);
  for (const milestone of milestones) {
    await saveReward(tx, userId, `STREAK_${milestone.days}`, 'lifetime', null, streak.longest, now);
    if (streak.longest >= milestone.days) {
      const code = `NOESIS_STREAK_${milestone.days}`, def = definitionByCode.get(`STREAK_${milestone.days}`)!;
      const achievement = await tx.achievement.upsert({ where: { code },
        create: { code, title: milestone.title, description: def.description, xpReward: milestone.xp, iconUrl: '/assets/patents/luminar.svg' }, update: {} });
      await tx.userAchievement.createMany({ data: { userId, achievementId: achievement.id, unlockedAt: now }, skipDuplicates: true });
    }
  }
  return streak;
}

function present(reward: StudyReward, today: string) {
  const def = definitionByCode.get(reward.code);
  return { id: reward.id, code: reward.code, category: reward.category, period: reward.period, periodEnd: reward.periodEnd,
    title: def?.title ?? 'Recompensa de estudo', description: def?.description ?? '', unit: def?.unit ?? '',
    progress: reward.progress, target: reward.target, xpReward: reward.xpReward, completedAt: reward.completedAt, claimedAt: reward.claimedAt,
    state: reward.claimedAt ? 'CLAIMED' : reward.completedAt ? 'READY' : reward.periodEnd && reward.periodEnd <= today ? 'EXPIRED' : 'IN_PROGRESS' };
}

export function engagementRoutes(db: PrismaClient, clock: () => Date = () => new Date()) {
  const router = Router(); router.use('/engagement', requireAuth);
  router.get('/engagement', asyncRoute(async (req, res) => {
    const pagination = paginationSchema.extend({ pageSize: z.coerce.number().int().min(1).max(20).default(6) }).parse(req.query);
    const userId = authenticated(res).user.id, now = clock(), today = studyDay(now), monday = weekStart(today);
    const result = await db.$transaction(async tx => {
      await lockXpUser(tx, userId); await syncLegacyXp(tx, userId);
      const streak = await refreshEngagement(tx, userId, now);
      const currentWhere: Prisma.StudyRewardWhereInput = { userId, OR: [
        { category: { in: ['DAILY', 'GOAL', 'PRESENCE'] }, period: today }, { category: 'WEEKLY', period: monday },
        { category: { in: ['SPECIAL', 'STREAK'] } },
      ] };
      const pendingWhere: Prisma.StudyRewardWhereInput = { userId, completedAt: { not: null }, claimedAt: null,
        NOT: { OR: currentWhere.OR } };
      const [rewards, pendingTotal, pending, daily] = await Promise.all([
        tx.studyReward.findMany({ where: currentWhere, orderBy: [{ category: 'asc' }, { code: 'asc' }] }),
        tx.studyReward.count({ where: pendingWhere }),
        tx.studyReward.findMany({ where: pendingWhere, orderBy: [{ completedAt: 'desc' }, { id: 'asc' }], take: pagination.pageSize, skip: (pagination.page - 1) * pagination.pageSize }),
        tx.dailyStudy.findUnique({ where: { userId_day: { userId, day: today } } }),
      ]);
      const [counts] = await tx.$queryRaw<{ count: number }[]>`SELECT COUNT(DISTINCT "questionId")::int AS count FROM learning_activities WHERE "userId" = ${userId} AND day = ${today} AND kind = 'QUESTION'`;
      const calendarStart = addDays(monday, -28), missedDay = addDays(today, -1);
      const protectionAvailable = !streak.protections.some(p => p.month === missedDay.slice(0, 7));
      return { today, timeZone: STUDY_TIME_ZONE, weekStart: monday, serverNow: now,
        streak: { current: streak.current, longest: streak.longest, todayComplete: streak.todayComplete,
          protectionAvailable, recoveryAvailable: !streak.todayComplete && !streak.yesterdayComplete && streak.beforeMissedDay >= 3 && protectionAvailable },
        goal: { questions: counts.count, questionTarget: STUDY_GOAL.questions, focusMs: daily?.focusMs ?? 0, focusTargetMs: STUDY_GOAL.focusMs },
        calendar: Array.from({ length: 35 }, (_, i) => { const day = addDays(calendarStart, i); return { day, studied: streak.days.some(d => d.day === day), protected: streak.protections.some(p => p.day === day), future: day > today }; }),
        rewards: rewards.map(r => present(r, today)), pending: { total: pendingTotal, ...pagination, rewards: pending.map(r => present(r, today)) } };
    }, { timeout: 20000 });
    res.json(result);
  }));
  router.post('/engagement/rewards/:id/claim', requireCsrf, asyncRoute(async (req, res) => {
    const id = idSchema.parse(req.params.id), userId = authenticated(res).user.id;
    z.object({}).strict().parse(req.body);
    const result = await db.$transaction(async tx => {
      await lockXpUser(tx, userId);
      const reward = await tx.studyReward.findFirst({ where: { id, userId } });
      if (!reward) throw new HttpError(404, 'not_found', 'Recompensa não encontrada.');
      const now = clock(), today = studyDay(now);
      if (reward.claimedAt) return { reward: present(reward, today), xpEarned: 0, alreadyClaimed: true };
      // Refresh from authoritative study records, never client-supplied progress.
      await refreshEngagement(tx, userId, now);
      const current = await tx.studyReward.findUniqueOrThrow({ where: { id } });
      if (!current.completedAt) throw new HttpError(409, 'reward_not_ready', 'Conclua a atividade antes de coletar a recompensa.');
      const kind = current.category === 'STREAK' ? 'STREAK' : current.category === 'PRESENCE' ? 'PRESENCE' : current.category === 'GOAL' ? 'DAILY_GOAL' : 'MISSION';
      const amount = await creditXp(tx, { userId, sourceKey: `reward:${id}`, kind, amount: current.xpReward, earnedAt: now });
      const claimed = await tx.studyReward.update({ where: { id }, data: { claimedAt: now } });
      return { reward: present(claimed, today), xpEarned: amount, alreadyClaimed: false };
    }, { timeout: 20000 });
    res.json(result);
  }));
  return router;
}
