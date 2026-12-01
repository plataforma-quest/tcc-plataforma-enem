import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { asyncRoute, HttpError } from '../lib/http';
import { authenticated, requireAuth, requireCsrf } from './auth';
import { z } from 'zod';

// Progression uses the XP ledger (including preserved historical attempt credits).
export const patents = [
  { code: 'aprendiz', title: 'Aprendiz', minXp: 0 },
  { code: 'iniciado', title: 'Iniciado', minXp: 100 },
  { code: 'estudioso', title: 'Estudioso', minXp: 300 },
  { code: 'pesquisador', title: 'Pesquisador', minXp: 700 },
  { code: 'inventor', title: 'Inventor', minXp: 1500 },
  { code: 'especialista', title: 'Especialista', minXp: 3000 },
  { code: 'mestre', title: 'Mestre da Academia', minXp: 6000 },
  { code: 'luminar', title: 'Luminar', minXp: 10000 },
].map(p => ({ ...p, iconUrl: `/assets/patents/${p.code}.svg` }));

export function academicRank(xp: number) {
  const index = patents.reduce((found, p, i) => xp >= p.minXp ? i : found, 0);
  const current = patents[Math.max(0, index)], next = patents[index + 1] ?? null;
  return { ...current, xp, next, xpToNext: next ? Math.max(0, next.minXp - xp) : 0,
    progressXp: xp - current.minXp, rangeXp: next ? next.minXp - current.minXp : null,
    progressPercent: next ? Math.min(100, (xp - current.minXp) / (next.minXp - current.minXp) * 100) : 100 };
}

export const achievements = [
  { code: 'PILTOVER_FIRST', title: 'Primeira Engrenagem', description: 'Conclua seu primeiro simulado com pelo menos uma resposta.', target: 1, symbol: 'engrenagem' },
  { code: 'PILTOVER_ANSWERS', title: 'Caderno de Campo', description: 'Acumule 50 respostas em simulados finalizados.', target: 50, symbol: 'caderno' },
  { code: 'PILTOVER_PRECISION', title: 'Método e Precisão', description: 'Acerte pelo menos 80% do total em um simulado com 10 ou mais questões.', target: 1, symbol: 'lente' },
  { code: 'PILTOVER_PERFECT', title: 'Obra-Prima', description: 'Acerte todas as questões de um simulado com 10 ou mais itens.', target: 1, symbol: 'estrela' },
  { code: 'PILTOVER_CONTINUITY', title: 'Pesquisa Continuada', description: 'Conclua 5 simulados com pelo menos 5 respostas em cada um.', target: 5, symbol: 'pena' },
  { code: 'PILTOVER_LINGUAGENS', title: 'Domínio das Linguagens', description: 'Acumule 25 acertos em Linguagens nos simulados finalizados.', target: 25, symbol: 'livro' },
  { code: 'PILTOVER_HUMANAS', title: 'Visão Humanista', description: 'Acumule 25 acertos em Ciências Humanas nos simulados finalizados.', target: 25, symbol: 'globo' },
  { code: 'PILTOVER_NATUREZA', title: 'Método Científico', description: 'Acumule 25 acertos em Ciências da Natureza nos simulados finalizados.', target: 25, symbol: 'frasco' },
  { code: 'PILTOVER_MATEMATICA', title: 'Precisão Matemática', description: 'Acumule 25 acertos em Matemática nos simulados finalizados.', target: 25, symbol: 'compasso' },
].map(a => ({ ...a, iconUrl: `/assets/medals/${a.code.toLowerCase()}.svg`, xpReward: 0 }));

const historySelect = { id: true, finishedAt: true, startedAt: true, answeredCount: true, correctCount: true,
  simulado: { select: { items: { select: { id: true, area: true } } } },
  answers: { select: { itemId: true, selectedKey: true, isCorrect: true } } } as const;
type AcademicAttempt = Prisma.SimuladoAttemptGetPayload<{ select: typeof historySelect }>;

export function achievementProgress(history: AcademicAttempt[]) {
  const values: Record<string, number> = Object.fromEntries(achievements.map(a => [a.code, 0]));
  const dates = new Map<string, Date>();
  for (const attempt of history) {
    const answered = attempt.answeredCount ?? 0, correct = attempt.correctCount ?? 0, total = attempt.simulado.items.length;
    if (answered > 0) values.PILTOVER_FIRST = 1;
    values.PILTOVER_ANSWERS += answered;
    if (total >= 10 && correct / total >= .8) values.PILTOVER_PRECISION = 1;
    if (total >= 10 && correct === total) values.PILTOVER_PERFECT = 1;
    if (answered >= 5) values.PILTOVER_CONTINUITY++;
    for (const answer of attempt.answers) if (answer.selectedKey && answer.isCorrect) {
      const area = attempt.simulado.items.find(item => item.id === answer.itemId)?.area;
      if (area && `PILTOVER_${area}` in values) values[`PILTOVER_${area}`]++;
    }
    for (const medal of achievements) if (values[medal.code] >= medal.target && !dates.has(medal.code)) {
      dates.set(medal.code, attempt.finishedAt ?? attempt.startedAt);
    }
  }
  return achievements.map(medal => ({ ...medal, progress: Math.min(values[medal.code], medal.target), earnedAt: dates.get(medal.code) ?? null }));
}

export async function unlockAchievements(tx: Prisma.TransactionClient, userId: string) {
  // Different attempts of the same student also serialize their achievement aggregation.
  await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;
  const history = await tx.simuladoAttempt.findMany({ where: { status: 'FINISHED', simulado: { userId } },
    orderBy: [{ finishedAt: 'asc' }, { id: 'asc' }], select: historySelect });
  const progress = achievementProgress(history);
  const catalog: { id: string; code: string }[] = [];
  for (const { code, title, description, iconUrl, xpReward } of achievements) {
    catalog.push(await tx.achievement.upsert({ where: { code }, create: { code, title, description, iconUrl, xpReward },
      update: { title, description, iconUrl, xpReward }, select: { id: true, code: true } }));
  }
  const earned = progress.filter(a => a.earnedAt);
  const result = await tx.userAchievement.createMany({ data: earned.map(a => ({ userId,
    achievementId: catalog.find(c => c.code === a.code)!.id, unlockedAt: a.earnedAt! })), skipDuplicates: true });
  return result.count;
}

export async function backfillAchievements(db: PrismaClient, userId?: string) {
  let cursor: string | undefined, users = 0, unlocked = 0;
  for (;;) {
    const batch = await db.user.findMany({ where: { ...(userId ? { id: userId } : {}),
      simulados: { some: { attempt: { status: 'FINISHED' } } } }, orderBy: { id: 'asc' }, take: 100,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), select: { id: true } });
    if (!batch.length) break;
    for (const user of batch) {
      unlocked += await db.$transaction(tx => unlockAchievements(tx, user.id), { timeout: 30000 }); users++;
    }
    cursor = batch.at(-1)!.id;
  }
  return { users, unlocked };
}

export function gamificationRoutes(db: PrismaClient): Router {
  const router = Router();
  const frames = [
    { code: 'base', name: 'Essencial', required: 0 },
    { code: 'orbita', name: 'Órbita', required: 1 },
    { code: 'constelacao', name: 'Constelação', required: 3 },
  ];
  router.put('/users/me/frame', requireCsrf, asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id;
    const { frame } = z.object({ frame: z.enum(['base', 'orbita', 'constelacao']) }).strict().parse(req.body);
    const earned = await db.userAchievement.count({ where: { userId, achievement: { code: { in: achievements.map(a => a.code) } } } });
    if (earned < frames.find(f => f.code === frame)!.required) throw new HttpError(403, 'locked_frame', 'Esta moldura ainda está bloqueada.');
    await db.profileAppearance.upsert({ where: { userId }, create: { userId, frame }, update: { frame } });
    res.json({ frame });
  }));
  router.get('/users/me/photo', requireAuth, asyncRoute(async (_req, res) => {
    const row = await db.profileAppearance.findUnique({ where: { userId: authenticated(res).user.id }, select: { photo: true } });
    if (!row?.photo) throw new HttpError(404, 'no_photo', 'Nenhuma foto de perfil.');
    res.type('jpeg').send(Buffer.from(row.photo));
  }));
  router.delete('/users/me/photo', requireCsrf, asyncRoute(async (_req, res) => {
    await db.profileAppearance.updateMany({ where: { userId: authenticated(res).user.id }, data: { photo: null, photoUpdatedAt: null } });
    res.status(204).end();
  }));
  router.get('/achievements', (_req, res) => { res.json({ achievements, patents }); });
  router.get('/users/me/achievements', requireAuth, asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id;
    const [history, unlocked, appearance, xp] = await db.$transaction([
      db.simuladoAttempt.findMany({ where: { status: 'FINISHED', simulado: { userId } },
        orderBy: [{ finishedAt: 'asc' }, { id: 'asc' }], select: historySelect }),
      db.userAchievement.findMany({ where: { userId, achievement: { code: { in: achievements.map(a => a.code) } } },
        select: { unlockedAt: true, achievement: { select: { code: true } } } }),
      db.profileAppearance.findUnique({ where: { userId }, select: { frame: true, photoUpdatedAt: true } }),
      db.xpEvent.aggregate({ where: { userId }, _sum: { amount: true } }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    res.json({ frame: appearance?.frame ?? 'base', photoUpdatedAt: appearance?.photoUpdatedAt ?? null, frames,
      level: academicRank(xp._sum.amount ?? 0), achievements: achievementProgress(history).map(({ earnedAt: _earnedAt, ...medal }) => {
      const record = unlocked.find(a => a.achievement.code === medal.code);
      return { ...medal, unlocked: Boolean(record), unlockedAt: record?.unlockedAt ?? null };
    }) });
  }));
  return router;
}
