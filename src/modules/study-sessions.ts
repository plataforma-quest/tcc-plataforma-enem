import { Router } from 'express';
import type { Prisma, PrismaClient, StudySession } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../lib/http';
import { idSchema, paginationSchema } from '../lib/validation';
import { addDays, splitStudyInterval, STUDY_TIME_ZONE, studyDay, weekStart } from '../lib/study-time';
import { authenticated, requireAuth, requireCsrf } from './auth';
import { awardFocus, lockXpUser } from './xp';
import { refreshEngagement } from './engagement';

export const HEARTBEAT_MS = 15000, LEASE_MS = 30000, ATTENTION_MS = 600000;
const controlSchema = z.object({ clientId: idSchema, requestId: idSchema, revision: z.number().int().nonnegative() }).strict();
const createSchema = z.object({ clientId: idSchema, createKey: idSchema, durationMin: z.number().int().min(5).max(120) }).strict();
const openStatuses = ['RUNNING', 'PAUSED'] as const;
function present(s: StudySession) {
  return { id: s.id, status: s.status, targetMs: s.targetMs, confirmedMs: s.confirmedMs, remainingMs: s.targetMs - s.confirmedMs,
    xpEarned: s.xpEarned, completed: s.confirmedMs >= s.targetMs, revision: s.revision, controllerId: s.controllerId,
    lastHeartbeatAt: s.lastHeartbeatAt, attentionDueAt: s.attentionDueAt, startedAt: s.startedAt, finishedAt: s.finishedAt };
}
async function locked(tx: Prisma.TransactionClient, id: string, userId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "study_sessions" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`;
  if (!rows.length) throw new HttpError(404, 'not_found', 'Sessão de foco não encontrada.');
  return tx.studySession.findUniqueOrThrow({ where: { id } });
}
async function closeInterval(tx: Prisma.TransactionClient, sessionId: string) {
  const interval = await tx.studyInterval.findFirst({ where: { sessionId, endedAt: null } });
  if (interval) await tx.studyInterval.update({ where: { id: interval.id }, data: { endedAt: interval.confirmedUntilAt } });
}
async function expire(tx: Prisma.TransactionClient, s: StudySession, now: Date) {
  if (s.status !== 'RUNNING') return s;
  const delta = now.getTime() - (s.lastHeartbeatAt?.getTime() ?? 0);
  if (delta >= 0 && delta <= LEASE_MS && s.attentionDueAt && now < s.attentionDueAt) return s;
  await closeInterval(tx, s.id);
  return tx.studySession.update({ where: { id: s.id }, data: { status: 'PAUSED', lastHeartbeatAt: null, attentionDueAt: null, revision: { increment: 1 }, lastRequestId: null } });
}
async function confirmTime(tx: Prisma.TransactionClient, s: StudySession, now: Date) {
  if (s.status !== 'RUNNING' || !s.lastHeartbeatAt) return s;
  const delta = Math.min(s.targetMs - s.confirmedMs, Math.max(0, now.getTime() - s.lastHeartbeatAt.getTime()));
  if (!delta) return s;
  const until = new Date(s.lastHeartbeatAt.getTime() + delta);
  let cursor = s.lastHeartbeatAt.getTime();
  for (const part of splitStudyInterval(s.lastHeartbeatAt, until)) {
    await tx.dailyStudy.upsert({ where: { userId_day: { userId: s.userId, day: part.day } },
      create: { userId: s.userId, day: part.day, focusMs: part.milliseconds }, update: { focusMs: { increment: part.milliseconds } } });
    const sourceKey = `focus:${s.id}:${part.day}`;
    const at = new Date(cursor + part.milliseconds - 1); cursor += part.milliseconds;
    await tx.learningActivity.upsert({ where: { userId_sourceKey: { userId: s.userId, sourceKey } },
      create: { userId: s.userId, sourceKey, kind: 'FOCUS', sessionId: s.id, day: part.day, occurredAt: at, durationMs: part.milliseconds },
      update: { durationMs: { increment: part.milliseconds }, occurredAt: at } });
  }
  await tx.studyInterval.updateMany({ where: { sessionId: s.id, endedAt: null }, data: { confirmedUntilAt: until } });
  const updated = await tx.studySession.update({ where: { id: s.id }, data: { confirmedMs: { increment: delta }, lastHeartbeatAt: until } });
  await refreshEngagement(tx, s.userId, now, splitStudyInterval(s.lastHeartbeatAt, until).map(part => part.day));
  return updated;
}
async function finish(tx: Prisma.TransactionClient, s: StudySession, status: 'FINISHED' | 'CANCELLED', now: Date) {
  await closeInterval(tx, s.id);
  const xp = await awardFocus(tx, s.userId, s.id);
  return tx.studySession.update({ where: { id: s.id }, data: { status, finishedAt: now, lastHeartbeatAt: null, attentionDueAt: null, xpEarned: { increment: xp } } });
}
async function create(tx: Prisma.TransactionClient, userId: string, clientId: string, createKey: string, durationMin: number, now: Date) {
  const session = await tx.studySession.create({ data: { userId, controllerId: clientId, createKey, targetMs: durationMin * 60000,
    startedAt: now, lastHeartbeatAt: now, attentionDueAt: new Date(now.getTime() + ATTENTION_MS),
    intervals: { create: { startedAt: now, confirmedUntilAt: now } } } });
  return session;
}
export function studySessionRoutes(db: PrismaClient, clock: () => Date = () => new Date()) {
  const router = Router();
  router.use('/study-sessions', requireAuth);
  const envelope = (session: StudySession | null) => ({ session: session ? present(session) : null, serverNow: clock(),
    settings: { heartbeatMs: HEARTBEAT_MS, leaseMs: LEASE_MS, attentionMs: ATTENTION_MS, timeZone: STUDY_TIME_ZONE } });
  router.get('/study-sessions/current', asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id;
    const session = await db.$transaction(async tx => {
      const current = await tx.studySession.findFirst({ where: { userId, status: { in: [...openStatuses] } } });
      return current ? expire(tx, await locked(tx, current.id, userId), clock()) : null;
    });
    res.json(envelope(session));
  }));
  router.post('/study-sessions', requireCsrf, asyncRoute(async (req, res) => {
    const input = createSchema.parse(req.body), userId = authenticated(res).user.id;
    const session = await db.$transaction(async tx => {
      await lockXpUser(tx, userId);
      const same = await tx.studySession.findUnique({ where: { userId_createKey: { userId, createKey: input.createKey } } });
      if (same) return same;
      if (await tx.studySession.findFirst({ where: { userId, status: { in: [...openStatuses] } } })) throw new HttpError(409, 'focus_exists', 'Você já tem uma sessão de foco. Continue ou finalize a sessão atual.');
      return create(tx, userId, input.clientId, input.createKey, input.durationMin, clock());
    });
    res.status(201).json(envelope(session));
  }));
  for (const action of ['heartbeat', 'pause', 'resume', 'finish', 'restart'] as const) {
    router.post(`/study-sessions/:id/${action}`, requireCsrf, asyncRoute(async (req, res) => {
      const id = idSchema.parse(req.params.id), userId = authenticated(res).user.id;
      const input = (action === 'restart' ? controlSchema.extend({ createKey: idSchema }) : controlSchema).parse(req.body);
      const session = await db.$transaction(async tx => {
        let s = await locked(tx, id, userId);
        await lockXpUser(tx, userId); // Entity row, then user: same ordering as simulado correction.
        const now = clock(), terminal = s.status === 'FINISHED' || s.status === 'CANCELLED';
        if (action === 'restart' && 'createKey' in input && typeof input.createKey === 'string') {
          const same = await tx.studySession.findUnique({ where: { userId_createKey: { userId, createKey: input.createKey } } });
          if (same) return same;
        }
        if ((terminal && action !== 'restart') || s.lastRequestId === input.requestId) return s;
        if (s.revision !== input.revision) throw new HttpError(409, 'focus_changed', 'A sessão mudou. Atualize o estado antes de continuar.');
        if (['heartbeat', 'pause'].includes(action) && s.controllerId !== input.clientId) throw new HttpError(409, 'focus_other_tab', 'A sessão está em outra aba. Use Continuar aqui para assumir o controle.');
        s = await expire(tx, s, now);
        if (action === 'resume') {
          await closeInterval(tx, s.id);
          await tx.studyInterval.create({ data: { sessionId: s.id, startedAt: now, confirmedUntilAt: now } });
          s = await tx.studySession.update({ where: { id }, data: { status: 'RUNNING', controllerId: input.clientId,
            lastHeartbeatAt: now, attentionDueAt: new Date(now.getTime() + ATTENTION_MS) } });
        } else {
          if (s.controllerId === input.clientId) s = await confirmTime(tx, s, now);
          if (!terminal && (action === 'finish' || action === 'restart' || s.confirmedMs >= s.targetMs)) s = await finish(tx, s, action === 'restart' ? 'CANCELLED' : 'FINISHED', now);
          else if (action === 'pause' && s.status === 'RUNNING') {
            await closeInterval(tx, id);
            s = await tx.studySession.update({ where: { id }, data: { status: 'PAUSED', lastHeartbeatAt: null, attentionDueAt: null } });
          }
        }
        s = await tx.studySession.update({ where: { id }, data: { revision: { increment: 1 }, lastRequestId: input.requestId } });
        if (action === 'restart' && 'createKey' in input && typeof input.createKey === 'string') {
          if (await tx.studySession.findFirst({ where: { userId, status: { in: [...openStatuses] } } })) throw new HttpError(409, 'focus_exists', 'Já existe outra sessão aberta.');
          return create(tx, userId, input.clientId, input.createKey, s.targetMs / 60000, now);
        }
        return s;
      });
      res.json(envelope(session));
    }));
  }
  router.get('/study-sessions', asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = paginationSchema.parse(req.query);
    const [total, sessions] = await db.$transaction([db.studySession.count({ where: { userId } }), db.studySession.findMany({ where: { userId },
      orderBy: [{ startedAt: 'desc' }, { id: 'asc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize })]);
    res.json({ total, ...input, sessions: sessions.map(present) });
  }));
  router.get('/users/me/study-summary', requireAuth, asyncRoute(async (req, res) => {
    const days = z.coerce.number().int().min(7).max(90).default(14).parse(req.query.days), userId = authenticated(res).user.id;
    const today = studyDay(clock()), monday = weekStart(today), start = addDays(today, -(days - 1));
    const [daily, total] = await db.$transaction([db.dailyStudy.findMany({ where: { userId, day: { gte: start, lte: today } }, orderBy: { day: 'asc' } }),
      db.dailyStudy.aggregate({ where: { userId }, _sum: { focusMs: true } })]);
    const history = Array.from({ length: days }, (_, i) => { const day = addDays(start, i), row = daily.find(r => r.day === day);
      return { day, focusMs: row?.focusMs ?? 0, answeredCount: row?.answeredCount ?? 0, correctCount: row?.correctCount ?? 0, focusXp: row?.focusXp ?? 0 }; });
    res.json({ timeZone: STUDY_TIME_ZONE, today, weekStart: monday, todayMs: daily.find(d => d.day === today)?.focusMs ?? 0,
      weekMs: daily.filter(d => d.day >= monday).reduce((sum, d) => sum + d.focusMs, 0), totalMs: total._sum.focusMs ?? 0, history });
  }));
  router.get('/users/me/xp-events', requireAuth, asyncRoute(async (req, res) => {
    const input = paginationSchema.parse(req.query), userId = authenticated(res).user.id;
    const [total, events] = await db.$transaction([db.xpEvent.count({ where: { userId } }), db.xpEvent.findMany({ where: { userId },
      select: { id: true, kind: true, amount: true, earnedAt: true, day: true, ruleVersion: true }, orderBy: [{ earnedAt: 'desc' }, { id: 'asc' }],
      skip: (input.page - 1) * input.pageSize, take: input.pageSize })]);
    res.json({ total, ...input, events });
  }));
  return router;
}
