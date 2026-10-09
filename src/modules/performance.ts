import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute } from '../lib/http';
import { paginationSchema } from '../lib/validation';
import { authenticated, requireAuth } from './auth';

export function performanceRoutes(db: PrismaClient): Router {
  const router = Router();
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
    const where: Prisma.SimuladoAttemptWhereInput = { status: 'FINISHED', simulado: { userId } };
    const [totals, totalQuestions, evolution, areas] = await db.$transaction([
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
    ]);
    const answered = totals._sum.answeredCount || 0; const correct = totals._sum.correctCount || 0;
    res.json({ completedSimulados: totals._count, answeredCount: answered, correctCount: correct,
      wrongCount: answered - correct, unansweredCount: totalQuestions - answered,
      accuracy: answered ? correct / answered * 100 : 0, xp: totals._sum.xpEarned || 0,
      areas: areas.map(a => ({ ...a, accuracy: a.answered ? a.correct / a.answered * 100 : 0 })),
      evolution: evolution.reverse().map(a => ({ id: a.id, finishedAt: a.finishedAt,
        percentage: a.correctCount! / a.simulado._count.items * 100 })),
    });
  }));
  router.get('/users/me/xp', requireAuth, asyncRoute(async (_req, res) => {
    const result = await db.simuladoAttempt.aggregate({ where: { status: 'FINISHED', simulado: { userId: authenticated(res).user.id } }, _sum: { xpEarned: true } });
    res.json({ xp: result._sum.xpEarned || 0, rule: '1 XP por resposta + 2 XP por acerto, uma vez por tentativa.' });
  }));
  router.get('/ranking', asyncRoute(async (req, res) => {
    const input = paginationSchema.extend({ pageSize: z.coerce.number().int().min(1).max(50).default(10) }).parse(req.query);
    const offset = (input.page - 1) * input.pageSize;
    // Derive totals from the immutable finished attempts; no duplicated XP cache.
    const ranking = await db.$queryRaw<{ name: string; xp: number; position: number }[]>`
      SELECT u."name", SUM(a."xpEarned")::int AS xp,
        ROW_NUMBER() OVER (ORDER BY SUM(a."xpEarned") DESC, u."createdAt", u."id")::int AS position
      FROM "users" u JOIN "simulados" s ON s."userId" = u."id"
      JOIN "simulado_attempts" a ON a."simuladoId" = s."id" AND a."status" = 'FINISHED'
      WHERE u."role" = 'STUDENT' GROUP BY u."id"
      ORDER BY SUM(a."xpEarned") DESC, u."createdAt", u."id"
      LIMIT ${input.pageSize} OFFSET ${offset}`;
    res.json({ ranking, ...input });
  }));
  return router;
}
