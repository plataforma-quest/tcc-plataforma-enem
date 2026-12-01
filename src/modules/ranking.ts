import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../lib/http';
import { paginationSchema } from '../lib/validation';
import { addDays, studyDay, STUDY_TIME_ZONE, weekStart } from '../lib/study-time';
import { authenticated, requireAuth } from './auth';
import { academicRank } from './gamification';

type RankedStudent = {
  id: string;
  name: string;
  xp: number;
  totalXp: number;
  position: number;
  frame: string;
  photoUpdatedAt: Date | null;
  medalCount: number;
};

export function rankingRoutes(db: PrismaClient, clock: () => Date = () => new Date()): Router {
  const router = Router();
  router.get('/users/me/ranking', requireAuth, asyncRoute(async (_req, res) => {
    const user = authenticated(res).user;
    res.json({ eligible: user.role === 'STUDENT', participating: user.role === 'STUDENT' });
  }));
  // Participation is automatic for every student; there is no opt-out.
  router.get('/users/me/ranking-photo/:id', asyncRoute(async (req, res) => {
    const id = z.string().uuid().parse(req.params.id);
    const profile = await db.socialProfile.findUnique({ where: { userId: id } });
    if (!profile?.visibility || !profile.shareXp) throw new HttpError(404, 'not_found', 'Foto não disponível.');
    const row = await db.profileAppearance.findUnique({ where: { userId: id }, select: { photo: true } });
    if (!row?.photo) throw new HttpError(404, 'not_found', 'Foto não disponível.');
    res.type('jpeg').send(Buffer.from(row.photo));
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
      SELECT u.id, u.name, u."createdAt", ${score} AS xp, COALESCE(SUM(a.amount), 0)::int AS "totalXp",
        COALESCE(pa.frame, 'base') AS frame, pa."photoUpdatedAt",
        COUNT(DISTINCT ua."achievementId")::int AS "medalCount"
      FROM users u
      LEFT JOIN profile_appearances pa ON pa."userId" = u.id
      LEFT JOIN user_achievements ua ON ua."userId" = u.id
      LEFT JOIN xp_events a ON a."userId" = u.id
      WHERE u.role = 'STUDENT' GROUP BY u.id, pa.frame, pa."photoUpdatedAt"
    ), ranked AS (
      SELECT id, name, xp, "totalXp", frame, "photoUpdatedAt", "medalCount", ROW_NUMBER() OVER (ORDER BY xp DESC, "createdAt", id)::int AS position FROM scores
    )`;
    const [rows, counts, own] = await db.$transaction([
      db.$queryRaw<RankedStudent[]>(Prisma.sql`${ranked} SELECT * FROM ranked ORDER BY position LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}`),
      db.user.count({ where: { role: 'STUDENT' } }),
      db.$queryRaw<RankedStudent[]>(Prisma.sql`${ranked} SELECT * FROM ranked WHERE id = ${userId}`),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const publicRow = (row: RankedStudent) => {
      const patent = academicRank(row.totalXp);
      return { name: row.name, xp: row.xp, position: row.position, patent, isMe: row.id === userId,
        frame: row.frame, photoUpdatedAt: row.photoUpdatedAt, photoUrl: row.photoUpdatedAt ? `/api/v1/users/me/ranking-photo/${row.id}` : null,
        medalCount: row.medalCount, level: { code: patent.code, title: patent.title, minXp: patent.minXp } };
    };
    res.json({ ...input, total: counts, ranking: rows.map(publicRow), me: own[0] ? publicRow(own[0]) : null,
      weekStart: monday, weekEnd: addDays(monday, 6), timeZone: STUDY_TIME_ZONE });
  }));
  return router;
}
