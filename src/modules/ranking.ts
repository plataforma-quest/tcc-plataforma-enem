import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../lib/http';
import { paginationSchema } from '../lib/validation';
import { addDays, studyDay, STUDY_TIME_ZONE, weekStart } from '../lib/study-time';
import { authenticated, requireAuth, requireCsrf } from './auth';
import { academicRank } from './gamification';
import { backfillXp } from './xp';

type RankedStudent = { id: string; name: string; xp: number; totalXp: number; position: number };

export function rankingRoutes(db: PrismaClient, clock: () => Date = () => new Date()): Router {
  const router = Router();
  router.get('/users/me/ranking', requireAuth, asyncRoute(async (_req, res) => {
    const user = authenticated(res).user;
    const profile = await db.socialProfile.findUnique({ where: { userId: user.id } });
    res.json({ eligible: user.role === 'STUDENT', participating: user.role === 'STUDENT' && profile?.visibility === 'PUBLIC' && profile.shareXp });
  }));
  router.put('/users/me/ranking', requireCsrf, asyncRoute(async (req, res) => {
    const user = authenticated(res).user;
    if (user.role !== 'STUDENT') throw new HttpError(403, 'student_required', 'O ranking é exclusivo para estudantes.');
    const { participating } = z.object({ participating: z.boolean() }).strict().parse(req.body);
    await backfillXp(db, user.id);
    // Reuse existing public-profile consent. Leaving never changes other sharing preferences.
    await db.socialProfile.upsert({ where: { userId: user.id },
      create: { userId: user.id, handle: `estudante_${randomUUID().replace(/-/g, '').slice(0, 16)}`, visibility: participating ? 'PUBLIC' : 'PRIVATE', shareXp: participating },
      update: { shareXp: participating, ...(participating ? { visibility: 'PUBLIC' } : {}) } });
    res.json({ eligible: true, participating });
  }));
  router.get('/ranking', asyncRoute(async (req, res) => {
    const input = paginationSchema.extend({ pageSize: z.coerce.number().int().min(1).max(50).default(10),
      period: z.enum(['all', 'week']).default('all') }).parse(req.query);
    const now = clock(), today = studyDay(now), monday = weekStart(today);
    const userId: string | null = res.locals.auth?.user.id ?? null;
    const score = input.period === 'week'
      // Prisma stores DateTime as UTC timestamp without time zone; keep raw comparisons in UTC too.
      ? Prisma.sql`COALESCE(SUM(a.amount) FILTER (WHERE a.day >= ${monday} AND a.day <= ${today} AND a."earnedAt" <= ${now.toISOString()}::timestamp), 0)::int`
      : Prisma.sql`COALESCE(SUM(a.amount), 0)::int`;
    const ranked = Prisma.sql`WITH scores AS (
      SELECT u.id, u.name, u."createdAt", ${score} AS xp, COALESCE(SUM(a.amount), 0)::int AS "totalXp"
      FROM users u JOIN social_profiles p ON p."userId" = u.id AND p.visibility = 'PUBLIC' AND p."shareXp" = true
      LEFT JOIN xp_events a ON a."userId" = u.id
      WHERE u.role = 'STUDENT' GROUP BY u.id
    ), ranked AS (
      SELECT id, name, xp, "totalXp", ROW_NUMBER() OVER (ORDER BY xp DESC, "createdAt", id)::int AS position FROM scores
    )`;
    const [rows, counts, own] = await db.$transaction([
      db.$queryRaw<RankedStudent[]>(Prisma.sql`${ranked} SELECT * FROM ranked ORDER BY position LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}`),
      db.socialProfile.count({ where: { visibility: 'PUBLIC', shareXp: true, user: { role: 'STUDENT' } } }),
      db.$queryRaw<RankedStudent[]>(Prisma.sql`${ranked} SELECT * FROM ranked WHERE id = ${userId}`),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const publicRow = (row: RankedStudent) => ({ name: row.name, xp: row.xp, position: row.position,
      patent: academicRank(row.totalXp), isMe: row.id === userId });
    res.json({ ...input, total: counts, ranking: rows.map(publicRow), me: own[0] ? publicRow(own[0]) : null,
      weekStart: monday, weekEnd: addDays(monday, 6), timeZone: STUDY_TIME_ZONE });
  }));
  return router;
}
