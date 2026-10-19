import { Router } from 'express';
import type { PrismaClient, Prisma, SocialProfile } from '@prisma/client';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { authenticated, requireAuth, requireCsrf } from './auth';
import { asyncRoute, HttpError } from '../lib/http';
import { idSchema, paginationSchema } from '../lib/validation';
import { studyDay, weekStart } from '../lib/study-time';
import { streakMetrics } from './engagement-rules';
import { academicRank } from './gamification';
import { lockXpUser } from './xp';
import { rateLimit } from '../middlewares/rate-limit';
import { LEASE_MS } from './study-sessions';

const avatar = z.enum(['owl', 'olive', 'column', 'sophia', 'atlas', 'athena', 'hermes', 'apollo', 'artemis', 'socrates', 'laurel', 'cosmos']);
const settings = z.object({ handle: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, 'Use 3–30 letras sem acento, números ou _.').optional(), avatar: avatar.optional(),
  visibility: z.enum(['PUBLIC','FRIENDS','PRIVATE']).optional(), shareXp: z.boolean().optional(), shareTime: z.boolean().optional(), shareStreak: z.boolean().optional(), shareAchievements: z.boolean().optional(),
  dailyQuestions: z.number().int().min(1).max(100).optional(), dailyMinutes: z.number().int().min(5).max(240).optional(), weeklyMinutes: z.number().int().min(30).max(1680).optional() }).strict();
const groupInput = z.object({ name: z.string().trim().min(3).max(60), description: z.string().trim().max(500), image: avatar,
  weeklyGoalMinutes: z.number().int().min(30).max(10080) }).strict();
const pair = (a: string, b: string) => { const [userAId, userBId] = [a,b].sort(); return { userAId, userBId }; };
const participant = (id: string) => ({ OR: [{ userAId: id }, { userBId: id }] });
const safeProfile = { userId: true, handle: true, avatar: true } as const;
const missing = () => new HttpError(404, 'not_found', 'Registro não encontrado.');

export function socialRoutes(db: PrismaClient): Router {
  const router = Router(); router.use('/social', requireAuth);
  async function profile(userId: string) {
    return db.socialProfile.upsert({ where: { userId }, create: { userId, handle: `estudante_${randomUUID().replace(/-/g, '').slice(0,16)}` }, update: {} });
  }
  async function visible(viewer: string, owner: string, p: SocialProfile) {
    return viewer === owner || p.visibility === 'PUBLIC' || (p.visibility === 'FRIENDS' && Boolean(await db.friendship.findFirst({ where: { ...pair(viewer, owner), status: 'ACCEPTED' } })));
  }
  async function special(tx: Prisma.TransactionClient, userId: string, code: string, xpReward: number) {
    const existing = await tx.studyReward.findUnique({ where: { userId_code_period: { userId, code, period: 'lifetime' } } });
    if (existing?.completedAt) return;
    await tx.studyReward.upsert({ where: { userId_code_period: { userId, code, period: 'lifetime' } },
      create: { userId, code, period: 'lifetime', category: 'SPECIAL', target: 1, progress: 1, xpReward, completedAt: new Date() }, update: { progress: 1, completedAt: new Date() } });
  }
  async function validateReferrals(userId: string) {
    const candidates = await db.referral.findMany({ where: { inviterId: userId, validatedAt: null, invitee: { createdAt: { lte: new Date(Date.now() - 86400000) } } }, take: 50 });
    for (const item of candidates) {
      const [metrics] = await db.$queryRaw<{ questions: number; days: number }[]>`SELECT COUNT(DISTINCT "questionId")::int AS questions, COUNT(DISTINCT day)::int AS days FROM learning_activities WHERE "userId" = ${item.inviteeId} AND kind = 'QUESTION' AND "questionId" IS NOT NULL AND "occurredAt" >= ${item.createdAt}`;
      if (metrics.questions < 10 || metrics.days < 2) continue;
      await db.$transaction(async tx => { await lockXpUser(tx, userId); await tx.referral.update({ where: { inviteeId: item.inviteeId }, data: { validatedAt: new Date() } }); await special(tx, userId, 'VALID_INVITE', 25); });
    }
  }
  router.get('/social/me', asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id; await validateReferrals(userId);
    const p = await profile(userId), today = studyDay(new Date()), monday = weekStart(today);
    const [daily, week, questions] = await Promise.all([db.dailyStudy.findUnique({ where: { userId_day: { userId, day: today } } }), db.dailyStudy.aggregate({ where: { userId, day: { gte: monday, lte: today } }, _sum: { focusMs: true } }), db.learningActivity.findMany({ where: { userId, day: today, kind: 'QUESTION' }, distinct: ['questionId'], select: { questionId: true } })]);
    res.json({ ...p, personalProgress: { questions: questions.filter(q => q.questionId).length, todayMinutes: Math.floor((daily?.focusMs || 0) / 60000), weekMinutes: Math.floor((week._sum.focusMs || 0) / 60000) } });
  }));
  router.patch('/social/me', requireCsrf, asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = settings.parse(req.body); await profile(userId);
    res.json(await db.socialProfile.update({ where: { userId }, data: input }));
  }));
  router.get('/social/users', rateLimit(60, 60000, true), asyncRoute(async (req, res) => {
    const input = paginationSchema.extend({ q: z.string().trim().transform(value => value.replace(/^@/, '')).pipe(z.string().min(2).max(80)) }).parse(req.query), userId = authenticated(res).user.id;
    const where = { userId: { not: userId }, visibility: { in: ['PUBLIC','FRIENDS'] }, OR: [{ handle: { contains: input.q, mode: 'insensitive' as const } }, { user: { name: { contains: input.q, mode: 'insensitive' as const } } }] };
    const [total, users] = await db.$transaction([db.socialProfile.count({ where }), db.socialProfile.findMany({ where, select: { ...safeProfile, user: { select: { name: true } } }, orderBy: { handle: 'asc' }, skip: (input.page - 1) * input.pageSize, take: input.pageSize })]);
    res.json({ total, ...input, users: users.map(p => ({ id: p.userId, name: p.user.name, handle: p.handle, avatar: p.avatar })) });
  }));
  router.get('/social/profiles/:id', asyncRoute(async (req, res) => {
    const owner = idSchema.parse(req.params.id), viewer = authenticated(res).user.id;
    const p = await db.socialProfile.findUnique({ where: { userId: owner }, include: { user: { select: { name: true } } } });
    if (!p || !await visible(viewer, owner, p)) throw missing();
    const [xp, daily, badges, membership] = await Promise.all([
      p.shareXp || owner === viewer ? db.xpEvent.aggregate({ where: { userId: owner }, _sum: { amount: true } }) : null,
      p.shareTime || p.shareStreak || owner === viewer ? db.dailyStudy.findMany({ where: { userId: owner } }) : [],
      p.shareAchievements || owner === viewer ? db.userAchievement.findMany({ where: { userId: owner }, include: { achievement: { select: { title: true, description: true } } }, take: 50, orderBy: { unlockedAt: 'desc' } }) : null,
      db.agoraMember.findUnique({ where: { userId: owner }, select: { agora: { select: { id: true, name: true } } } }),
    ]);
    const protections = p.shareStreak || owner === viewer ? await db.streakProtection.findMany({ where: { userId: owner }, select: { day: true } }) : [];
    const streak = streakMetrics(daily.filter(d => d.qualifiedAt || d.focusMs >= 600000).map(d => d.day), protections.map(d => d.day), studyDay(new Date()));
    res.json({ id: owner, name: p.user.name, handle: p.handle, avatar: p.avatar, agora: membership?.agora ?? null,
      xp: xp ? xp._sum.amount || 0 : null, level: xp ? academicRank(xp._sum.amount || 0) : null,
      totalMinutes: p.shareTime || owner === viewer ? Math.floor(daily.reduce((n,d) => n + d.focusMs, 0) / 60000) : null,
      streak: p.shareStreak || owner === viewer ? { current: streak.current, longest: streak.longest } : null, achievements: badges?.map(b => b.achievement) ?? null });
  }));
  router.get('/social/friends', asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = paginationSchema.parse(req.query), where = participant(userId);
    const [total, rows] = await db.$transaction([db.friendship.count({ where }), db.friendship.findMany({ where, include: { userA: { select: { name: true, socialProfile: { select: safeProfile } } }, userB: { select: { name: true, socialProfile: { select: safeProfile } } } }, orderBy: [{ createdAt: 'desc' }, { userAId: 'asc' }, { userBId: 'asc' }], skip: (input.page - 1) * input.pageSize, take: input.pageSize })]);
    res.json({ total, ...input, friends: rows.map(r => { const other = r.userAId === userId ? r.userB : r.userA; return { id: r.userAId === userId ? r.userBId : r.userAId, name: other.name, handle: other.socialProfile?.handle, avatar: other.socialProfile?.avatar, status: r.status, incoming: r.requesterId !== userId }; }) });
  }));
  router.post('/social/friends/:id', requireCsrf, rateLimit(30, 3600000, true), asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, other = idSchema.parse(req.params.id); if (other === userId) throw new HttpError(400, 'self_friend', 'Escolha outra pessoa.');
    const p = await db.socialProfile.findUnique({ where: { userId: other } }); if (!p || p.visibility === 'PRIVATE') throw missing();
    await profile(userId);
    const result = await db.friendship.upsert({ where: { userAId_userBId: pair(userId, other) }, create: { ...pair(userId, other), requesterId: userId }, update: {} });
    res.json({ status: result.status });
  }));
  router.patch('/social/friends/:id', requireCsrf, asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, other = idSchema.parse(req.params.id);
    z.object({ accept: z.literal(true) }).strict().parse(req.body);
    const changed = await db.friendship.updateMany({ where: { ...pair(userId, other), status: 'PENDING', requesterId: other }, data: { status: 'ACCEPTED' } });
    if (!changed.count) throw missing(); res.json({ status: 'ACCEPTED' });
  }));
  router.delete('/social/friends/:id', requireCsrf, asyncRoute(async (req, res) => {
    await db.friendship.deleteMany({ where: pair(authenticated(res).user.id, idSchema.parse(req.params.id)) }); res.status(204).end();
  }));
  router.post('/social/referrals', requireCsrf, rateLimit(10, 3600000, true), asyncRoute(async (req, res) => {
    const user = authenticated(res).user, { code } = z.object({ code: z.string().uuid() }).strict().parse(req.body);
    const inviter = await db.socialProfile.findUnique({ where: { referralCode: code } });
    if (!inviter || inviter.userId === user.id || Date.now() - user.createdAt.getTime() > 86400000) throw new HttpError(400, 'invalid_invite', 'Use um convite válido nas primeiras 24 horas da sua conta.');
    await db.$transaction(async tx => { await lockXpUser(tx, user.id); const previous = await tx.referral.findUnique({ where: { inviteeId: user.id } }); if (previous && previous.inviterId !== inviter.userId) throw new HttpError(409, 'already_referred', 'Sua conta já possui uma indicação.'); await tx.referral.upsert({ where: { inviteeId: user.id }, create: { inviteeId: user.id, inviterId: inviter.userId }, update: {} }); });
    res.json({ registered: true });
  }));
  router.get('/social/agora', asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = paginationSchema.parse(req.query), today = studyDay(new Date()), monday = weekStart(today);
    const membership = await db.agoraMember.findUnique({ where: { userId }, include: { agora: true } });
    if (!membership) { res.json({ agora: null }); return; }
    const members = await db.agoraMember.findMany({ where: { agoraId: membership.agoraId }, include: { user: { select: { name: true, socialProfile: true } } }, orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }] });
    const ids = members.map(m => m.userId);
    const [activities, credits, totalCredits] = await Promise.all([
      db.learningActivity.findMany({ where: { userId: { in: ids }, day: { gte: monday, lte: today }, kind: 'FOCUS' }, select: { userId: true, day: true, occurredAt: true, durationMs: true } }),
      db.xpEvent.findMany({ where: { userId: { in: ids }, day: { gte: monday, lte: today } }, select: { userId: true, earnedAt: true, amount: true } }),
      db.xpEvent.groupBy({ by: ['userId'], where: { userId: { in: ids } }, _sum: { amount: true } }),
    ]);
    let totalMs = 0;
    const rows = await Promise.all(members.map(async m => {
      const activity = activities.filter(a => a.userId === m.userId && a.occurredAt >= m.joinedAt), weekMs = activity.reduce((n,a) => n+a.durationMs, 0); totalMs += weekMs;
      const p = m.user.socialProfile, allowed = p && await visible(userId, m.userId, p);
      return { id: m.userId, name: m.user.name, handle: p?.handle, avatar: p?.avatar, role: m.role,
        totalXp: m.userId === userId || (allowed && p?.shareXp) ? totalCredits.find(c => c.userId === m.userId)?._sum.amount || 0 : null,
        todayMinutes: m.userId === userId || (allowed && p?.shareTime) ? Math.floor(activity.filter(a => a.day === today).reduce((n,a) => n+a.durationMs, 0)/60000) : null,
        weekXp: m.userId === userId || (allowed && p?.shareXp) ? credits.filter(c => c.userId === m.userId && c.earnedAt >= m.joinedAt).reduce((n,c) => n+c.amount, 0) : null };
    }));
    rows.sort((a,b) => (b.weekXp ?? -1) - (a.weekXp ?? -1) || a.id.localeCompare(b.id));
    const admin = ['OWNER','ADMIN'].includes(membership.role), { inviteCode, ...agora } = membership.agora;
    res.json({ agora: { ...agora, ...(admin ? { inviteCode } : {}), role: membership.role, weekStart: monday, totalMinutes: Math.floor(totalMs/60000) },
      total: rows.length, ...input, members: rows.slice((input.page-1)*input.pageSize,input.page*input.pageSize) });
  }));
  router.get('/social/agora/room', asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id, now = new Date();
    const membership = await db.agoraMember.findUnique({ where: { userId }, select: { agoraId: true, agora: { select: { id: true, name: true, image: true } } } });
    if (!membership) { res.json({ agora: null, serverNow: now, refreshMs: 10000, activeCount: 0, members: [] }); return; }
    const members = await db.agoraMember.findMany({ where: { agoraId: membership.agoraId },
      select: { userId: true, role: true, joinedAt: true, user: { select: { name: true, socialProfile: { select: { handle: true, avatar: true } } } } },
      orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }] });
    const cutoff = new Date(now.getTime() - LEASE_MS);
    const sessions = await db.studySession.findMany({ where: { userId: { in: members.map(member => member.userId) }, status: 'RUNNING', lastHeartbeatAt: { gte: cutoff }, attentionDueAt: { gt: now } },
      select: { userId: true, targetMs: true, confirmedMs: true, lastHeartbeatAt: true }, orderBy: { startedAt: 'desc' } });
    const activeByUser = new Map<string, typeof sessions[number]>();
    for (const session of sessions) if (session.confirmedMs < session.targetMs && !activeByUser.has(session.userId)) activeByUser.set(session.userId, session);
    const rows = members.map(member => {
      const session = activeByUser.get(member.userId), heartbeatDelta = session?.lastHeartbeatAt ? Math.max(0, now.getTime() - session.lastHeartbeatAt.getTime()) : 0;
      const elapsedMs = session ? Math.min(session.targetMs, session.confirmedMs + heartbeatDelta) : 0;
      return { id: member.userId, name: member.user.name, handle: member.user.socialProfile?.handle ?? null,
        avatar: member.user.socialProfile?.avatar ?? 'owl', role: member.role, studying: Boolean(session), elapsedMs,
        targetMs: session?.targetMs ?? null, remainingMs: session ? Math.max(0, session.targetMs - elapsedMs) : null };
    }).sort((a, b) => Number(b.studying) - Number(a.studying) || Number(b.id === userId) - Number(a.id === userId) || a.name.localeCompare(b.name, 'pt-BR'));
    res.json({ agora: membership.agora, serverNow: now, refreshMs: 10000, activeCount: rows.filter(member => member.studying).length, members: rows });
  }));
  router.post('/social/agoras', requireCsrf, rateLimit(10, 3600000, true), asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = groupInput.parse(req.body); await profile(userId);
    const agora = await db.$transaction(async tx => { await lockXpUser(tx, userId); if (await tx.agoraMember.findUnique({ where: { userId } })) throw new HttpError(409, 'already_member', 'Saia da sua Ágora antes de criar outra.');
      const a = await tx.agora.create({ data: { ...input, ownerId: userId, members: { create: { userId, role: 'OWNER' } } } }); await special(tx, userId, 'JOIN_AGORA', 10); return a; });
    res.status(201).json({ id: agora.id });
  }));
  router.post('/social/agora/join', requireCsrf, rateLimit(20, 3600000, true), asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, { code } = z.object({ code: z.string().uuid() }).strict().parse(req.body); await profile(userId);
    await db.$transaction(async tx => {
      const a = await tx.agora.findUnique({ where: { inviteCode: code } }); if (!a) throw missing();
      await tx.$queryRaw`SELECT id FROM agoras WHERE id = ${a.id} FOR UPDATE`; await lockXpUser(tx, userId);
      if (!await tx.agora.findFirst({ where: { id: a.id, inviteCode: code } })) throw missing();
      const current = await tx.agoraMember.findUnique({ where: { userId } });
      if (current?.agoraId === a.id) return;
      if (current) throw new HttpError(409, 'already_member', 'Você já participa de uma Ágora.');
      if (await tx.agoraMember.count({ where: { agoraId: a.id } }) >= 100) throw new HttpError(409, 'agora_full', 'Esta Ágora atingiu 100 participantes.');
      await tx.agoraMember.create({ data: { userId, agoraId: a.id } }); await special(tx, userId, 'JOIN_AGORA', 10);
    }); res.json({ joined: true });
  }));
  router.patch('/social/agora', requireCsrf, asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = groupInput.partial().extend({ rotateInvite: z.boolean().optional() }).strict().parse(req.body);
    await db.$transaction(async tx => {
      const m = await tx.agoraMember.findUnique({ where: { userId } }); if (!m) throw missing();
      await tx.$queryRaw`SELECT id FROM agoras WHERE id = ${m.agoraId} FOR UPDATE`;
      const current = await tx.agoraMember.findUnique({ where: { userId } }); if (!current || current.agoraId !== m.agoraId || !['ADMIN','OWNER'].includes(current.role)) throw new HttpError(403, 'forbidden', 'Somente administradores podem editar a Ágora.');
      const { rotateInvite, ...data } = input;
      await tx.agora.update({ where: { id: m.agoraId }, data: { ...data, ...(rotateInvite ? { inviteCode: randomUUID() } : {}), ...(data.weeklyGoalMinutes ? { goalUpdatedAt: new Date() } : {}) } });
    }); res.json({ saved: true });
  }));
  router.delete('/social/agora', requireCsrf, asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id;
    await db.$transaction(async tx => {
      const m = await tx.agoraMember.findUnique({ where: { userId } }); if (!m) throw missing();
      await tx.$queryRaw`SELECT id FROM agoras WHERE id = ${m.agoraId} FOR UPDATE`;
      const a = await tx.agora.findUniqueOrThrow({ where: { id: m.agoraId } });
      if (a.ownerId !== userId || await tx.agoraMember.count({ where: { agoraId: a.id } }) !== 1) throw new HttpError(409, 'transfer_required', 'Transfira a responsabilidade antes de sair de uma Ágora com outros integrantes.');
      await tx.agora.delete({ where: { id: a.id } });
    }); res.status(204).end();
  }));
  router.patch('/social/agora/members/:id', requireCsrf, asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, target = idSchema.parse(req.params.id), { role } = z.object({ role: z.enum(['MEMBER','ADMIN','OWNER']) }).strict().parse(req.body);
    await db.$transaction(async tx => {
      const m = await tx.agoraMember.findUnique({ where: { userId } }); if (!m) throw missing();
      await tx.$queryRaw`SELECT id FROM agoras WHERE id = ${m.agoraId} FOR UPDATE`;
      const a = await tx.agora.findUniqueOrThrow({ where: { id: m.agoraId } }); if (a.ownerId !== userId || target === userId) throw new HttpError(403, 'forbidden', 'Somente o responsável pode alterar os papéis dos outros membros.');
      const other = await tx.agoraMember.findUnique({ where: { userId: target } }); if (other?.agoraId !== a.id) throw missing();
      if (role === 'OWNER') { await tx.agora.update({ where: { id: a.id }, data: { ownerId: target } }); await tx.agoraMember.update({ where: { userId }, data: { role: 'ADMIN' } }); }
      await tx.agoraMember.update({ where: { userId: target }, data: { role } });
    }); res.json({ saved: true });
  }));
  router.delete('/social/agora/members/:id', requireCsrf, asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, target = idSchema.parse(req.params.id);
    await db.$transaction(async tx => {
      const m = await tx.agoraMember.findUnique({ where: { userId } }); if (!m) throw missing();
      await tx.$queryRaw`SELECT id FROM agoras WHERE id = ${m.agoraId} FOR UPDATE`;
      const [current, other] = await Promise.all([tx.agoraMember.findUnique({ where: { userId } }), tx.agoraMember.findUnique({ where: { userId: target } })]);
      if (!current || current.agoraId !== m.agoraId || other?.agoraId !== m.agoraId) throw missing();
      if (other.role === 'OWNER' || (target !== userId && (current.role === 'MEMBER' || (current.role === 'ADMIN' && other.role === 'ADMIN')))) throw new HttpError(403, 'forbidden', 'Transfira a responsabilidade antes de sair. Administradores não podem remover outros administradores.');
      await tx.agoraMember.delete({ where: { userId: target } });
    }); res.status(204).end();
  }));
  router.get('/social/ranking', asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = paginationSchema.parse(req.query), today = studyDay(new Date()), monday = weekStart(today);
    const friends = await db.friendship.findMany({ where: { ...participant(userId), status: 'ACCEPTED' } });
    const ids = [userId, ...friends.map(f => f.userAId === userId ? f.userBId : f.userAId)];
    const profiles = await db.socialProfile.findMany({ where: { userId: { in: ids }, OR: [{ userId }, { visibility: { in: ['PUBLIC','FRIENDS'] }, shareXp: true }] }, include: { user: { select: { name: true } } } });
    const credits = await db.xpEvent.groupBy({ by: ['userId'], where: { userId: { in: profiles.map(p => p.userId) }, day: { gte: monday, lte: today } }, _sum: { amount: true } });
    const ranking = profiles.map(p => ({ id: p.userId, name: p.user.name, xp: credits.find(c => c.userId === p.userId)?._sum.amount || 0 })).sort((a,b) => b.xp-a.xp || a.id.localeCompare(b.id));
    res.json({ weekStart: monday, total: ranking.length, ...input, ranking: ranking.slice((input.page-1)*input.pageSize,input.page*input.pageSize).map((r,i) => ({ ...r, position: (input.page-1)*input.pageSize+i+1 })) });
  }));
  return router;
}
