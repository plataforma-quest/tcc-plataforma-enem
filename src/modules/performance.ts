import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute } from '../lib/http';
import { paginationSchema } from '../lib/validation';
import { authenticated, requireAuth } from './auth';
import { academicRank } from './gamification';
import { backfillXp, XP_RULE } from './xp';
import { questionStreak, studyDay, STUDY_TIME_ZONE } from '../lib/study-time';

export function performanceRoutes(db: PrismaClient, clock: () => Date = () => new Date()): Router {
  const router = Router();
  router.get('/users/me/progress', requireAuth, asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id, today = studyDay(clock());
    await backfillXp(db, userId);
    const [credits, days] = await db.$transaction([
      db.xpEvent.aggregate({ where: { userId }, _sum: { amount: true } }),
      db.learningActivity.groupBy({ by: ['day'], orderBy: { day: 'asc' }, where: { userId, kind: 'QUESTION', day: { lte: today } } }),
    ]);
    const xp = credits._sum.amount || 0;
    res.json({ xp, level: academicRank(xp), streak: questionStreak(days.map(d => d.day), today),
      day: today, timeZone: STUDY_TIME_ZONE });
  }));
  router.get('/users/me/continue-study', requireAuth, asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id;
    const current = await db.simuladoAttempt.findFirst({ where: { status: 'IN_PROGRESS', expiresAt: { gt: new Date() }, simulado: { userId } }, orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], select: { id: true, simulado: { select: { title: true } } } });
    res.json({ attempt: current ? { id: current.id, title: current.simulado.title } : null });
  }));
  router.get('/users/me/history', requireAuth, asyncRoute(async (req, res) => {
    const input = paginationSchema.parse(req.query);
    const where = { status: 'FINISHED' as const, simulado: { userId: authenticated(res).user.id } };
    const [total, attempts] = await db.$transaction([
      db.simuladoAttempt.count({ where }),
      db.simuladoAttempt.findMany({ where, orderBy: [{ finishedAt: 'desc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize,
        select: { id: true, simuladoId: true, startedAt: true, finishedAt: true, answeredCount: true, correctCount: true, xpEarned: true,
          simulado: { select: { title: true, filters: true, _count: { select: { items: true } } } } },
      }),
    ]);
    res.json({ total, ...input, attempts: attempts.map(a => ({ id: a.id, simuladoId: a.simuladoId, title: a.simulado.title,
      filters: a.simulado.filters, startedAt: a.startedAt, finishedAt: a.finishedAt, answeredCount: a.answeredCount,
      correctCount: a.correctCount, totalQuestions: a.simulado._count.items,
      percentage: a.correctCount! / a.simulado._count.items * 100, xpEarned: a.xpEarned })) });
  }));
  router.get('/users/me/stats', requireAuth, asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id;
    await backfillXp(db, userId);
    const where: Prisma.SimuladoAttemptWhereInput = { status: 'FINISHED', simulado: { userId } };
    const [totals, totalQuestions, evolution, areas, xpTotal] = await db.$transaction([
      db.simuladoAttempt.aggregate({ where, _count: true, _sum: { answeredCount: true, correctCount: true, xpEarned: true } }),
      db.simuladoItem.count({ where: { simulado: { userId, attempt: { status: 'FINISHED' } } } }),
      db.simuladoAttempt.findMany({ where, orderBy: [{ finishedAt: 'desc' }, { id: 'asc' }], take: 20,
        select: { id: true, finishedAt: true, correctCount: true, simulado: { select: { _count: { select: { items: true } } } } } }),
      db.$queryRaw<{ area: string; answered: number; correct: number }[]>`
        SELECT i."area"::text AS area, COUNT(*)::int AS answered,
        COUNT(*) FILTER (WHERE a."isCorrect" = true)::int AS correct
        FROM "simulado_answers" a JOIN "simulado_items" i ON i."id" = a."itemId"
        JOIN "simulado_attempts" t ON t."id" = a."attemptId"
        JOIN "simulados" s ON s."id" = t."simuladoId"
        WHERE s."userId" = ${userId} AND t."status" = 'FINISHED' AND a."selectedKey" IS NOT NULL
        GROUP BY i."area"`,
      db.xpEvent.aggregate({ where: { userId }, _sum: { amount: true } }),
    ]);
    const [studyAnswers, studyAreas] = await Promise.all([
      db.studyAnswer.groupBy({ by: ['isCorrect'], where: { userId }, _count: true }),
      db.$queryRaw<{ area: string; answered: number; correct: number }[]>`SELECT q.area::text AS area, COUNT(*)::int AS answered, COUNT(*) FILTER (WHERE a."isCorrect")::int AS correct FROM study_answers a JOIN questions q ON q.id = a."questionId" WHERE a."userId" = ${userId} GROUP BY q.area`,
    ]);
    const studyTotal = studyAnswers.reduce((sum, row) => sum + row._count, 0), studyCorrect = studyAnswers.find(row => row.isCorrect)?._count || 0;
    for (const row of studyAreas) { const area = areas.find(a => a.area === row.area); if (area) { area.answered += row.answered; area.correct += row.correct; } else areas.push(row); }
    const answered = (totals._sum.answeredCount || 0) + studyTotal; const correct = (totals._sum.correctCount || 0) + studyCorrect;
    res.json({ completedSimulados: totals._count, answeredCount: answered, correctCount: correct,
      wrongCount: answered - correct, unansweredCount: totalQuestions - (totals._sum.answeredCount || 0), studyAnsweredCount: studyTotal,
      accuracy: answered ? correct / answered * 100 : 0, xp: xpTotal._sum.amount || 0,
      patent: academicRank(xpTotal._sum.amount || 0),
      areas: areas.map(a => ({ ...a, accuracy: a.answered ? a.correct / a.answered * 100 : 0 })),
      evolution: evolution.reverse().map(a => ({ id: a.id, finishedAt: a.finishedAt,
        percentage: a.correctCount! / a.simulado._count.items * 100 })),
    });
  }));
  router.get('/users/me/xp', requireAuth, asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id; await backfillXp(db, userId);
    const result = await db.xpEvent.aggregate({ where: { userId }, _sum: { amount: true } });
    res.json({ xp: result._sum.amount || 0, rule: XP_RULE });
  }));
  router.get('/ranking', asyncRoute(async (req, res) => {
    const input = paginationSchema.extend({ pageSize: z.coerce.number().int().min(1).max(50).default(10) }).parse(req.query);
    const offset = (input.page - 1) * input.pageSize;
    // All sources use the same credit ledger; legacy User.xp/RankingEntry stay unused.
    const ranking = await db.$queryRaw<{ name: string; xp: number; position: number }[]>`
      SELECT u."name", SUM(a."amount")::int AS xp,
        ROW_NUMBER() OVER (ORDER BY SUM(a."amount") DESC, u."createdAt", u."id")::int AS position
      FROM "users" u JOIN "xp_events" a ON a."userId" = u."id"
      JOIN "social_profiles" p ON p."userId" = u.id AND p.visibility = 'PUBLIC' AND p."shareXp" = true
      WHERE u."role" = 'STUDENT' GROUP BY u."id"
      ORDER BY SUM(a."amount") DESC, u."createdAt", u."id"
      LIMIT ${input.pageSize} OFFSET ${offset}`;
    res.json({ ranking: ranking.map(row => ({ ...row, patent: academicRank(row.xp) })), ...input });
  }));
  return router;
}
