import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute } from '../lib/http';
import { paginationSchema } from '../lib/validation';
import { addDays, studyDay, STUDY_TIME_ZONE, weekStart } from '../lib/study-time';
import { authenticated, requireAuth } from './auth';
import { academicRank } from './gamification';
import { readRanking } from './ranking-query';

export function rankingRoutes(db: PrismaClient, clock: () => Date = () => new Date()): Router {
  const router = Router();
  router.get('/users/me/ranking', requireAuth, asyncRoute(async (_req, res) => {
    const user = authenticated(res).user;
    res.json({ eligible: user.role === 'STUDENT', participating: user.role === 'STUDENT' });
  }));
  router.get('/ranking', asyncRoute(async (req, res) => {
    const input = paginationSchema.extend({ pageSize: z.coerce.number().int().min(1).max(50).default(10),
      period: z.enum(['all', 'week']).default('all') }).parse(req.query);
    const now = clock(), today = studyDay(now), monday = weekStart(today);
    const userId: string | null = res.locals.auth?.user.id ?? null;
    const { rows, own, total } = await readRanking(db, { ...input, monday, today, now, userId });
    const publicRow = (row: typeof rows[number]) => {
      const patent = academicRank(row.totalXp);
      return { name: row.name, xp: row.xp, position: row.position, patent, isMe: row.id === userId,
        frame: row.frame,
        medalCount: row.medalCount, level: { code: patent.code, title: patent.title, minXp: patent.minXp } };
    };
    res.json({ ...input, total, ranking: rows.map(publicRow), me: own ? publicRow(own) : null,
      weekStart: monday, weekEnd: addDays(monday, 6), timeZone: STUDY_TIME_ZONE });
  }));
  return router;
}
