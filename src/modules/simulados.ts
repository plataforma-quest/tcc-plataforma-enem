import { randomInt } from 'node:crypto';
import { Router } from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../lib/http';
import { idSchema, letterSchema, paginationSchema, simuladoSchema } from '../lib/validation';
import { authenticated, requireAuth, requireCsrf } from './auth';
import { contentSchema } from './questions/model';
import { rateLimit } from '../middlewares/rate-limit';

const include = { simulado: { include: { items: { orderBy: { order: 'asc' as const } } } }, answers: true } as const;
type FullAttempt = Prisma.SimuladoAttemptGetPayload<{ include: typeof include }>;

async function lockAttempt(tx: Prisma.TransactionClient, id: string, userId: string): Promise<FullAttempt> {
  // Save and finish acquire the same row lock. Parameterized SQL + ownership check.
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT a."id" FROM "simulado_attempts" a
    JOIN "simulados" s ON s."id" = a."simuladoId"
    WHERE a."id" = ${id} AND s."userId" = ${userId} FOR UPDATE OF a`;
  if (!rows.length) throw new HttpError(404, 'not_found', 'Tentativa não encontrada.');
  return tx.simuladoAttempt.findUniqueOrThrow({ where: { id }, include });
}

async function finishLocked(tx: Prisma.TransactionClient, attempt: FullAttempt): Promise<FullAttempt> {
  if (attempt.status === 'FINISHED') return attempt;
  let answeredCount = 0; let correctCount = 0;
  for (const item of attempt.simulado.items) {
    const answer = attempt.answers.find(a => a.itemId === item.id);
    const selected = answer?.selectedKey;
    const correct = Boolean(selected && selected === item.correctKey);
    if (selected) answeredCount++;
    if (correct) correctCount++;
    if (answer) await tx.simuladoAnswer.update({ where: { attemptId_itemId: { attemptId: attempt.id, itemId: item.id } }, data: { isCorrect: selected ? correct : null } });
  }
  const finishedAt = new Date(Math.min(Date.now(), attempt.expiresAt.getTime()));
  // XP is stored once on this unique attempt; totals are computed from attempts.
  await tx.simuladoAttempt.update({ where: { id: attempt.id }, data: {
    status: 'FINISHED', finishedAt, answeredCount, correctCount, xpEarned: answeredCount + correctCount * 2,
  } });
  await tx.simulado.update({ where: { id: attempt.simuladoId }, data: {
    isCompleted: true, finishedAt, score: correctCount / attempt.simulado.items.length * 100,
  } });
  return tx.simuladoAttempt.findUniqueOrThrow({ where: { id: attempt.id }, include });
}

function present(attempt: FullAttempt, correction = false) {
  const total = attempt.simulado.items.length;
  return {
    id: attempt.id, simuladoId: attempt.simuladoId, title: attempt.simulado.title, status: attempt.status,
    startedAt: attempt.startedAt, expiresAt: attempt.expiresAt, finishedAt: attempt.finishedAt,
    totalQuestions: total,
    ...(correction ? { answeredCount: attempt.answeredCount, correctCount: attempt.correctCount,
      wrongCount: attempt.answeredCount! - attempt.correctCount!, unansweredCount: total - attempt.answeredCount!,
      percentage: attempt.correctCount! / total * 100, xpEarned: attempt.xpEarned } : {}),
    items: attempt.simulado.items.map(item => {
      const answer = attempt.answers.find(a => a.itemId === item.id);
      return { id: item.id, position: item.order, area: item.area, externalKey: item.externalKey,
        content: contentSchema.parse(item.snapshot), selectedKey: answer?.selectedKey ?? null,
        ...(correction ? { correctKey: item.correctKey, isCorrect: answer?.isCorrect ?? null, explanation: item.explanation } : {}),
      };
    }),
  };
}

export function simuladoRoutes(db: PrismaClient): Router {
  const router = Router(); router.use(requireAuth);
  router.post('/simulados', requireCsrf, rateLimit(30, 3600000), asyncRoute(async (req, res) => {
    const input = simuladoSchema.parse(req.body);
    const userId = authenticated(res).user.id;
    const simulado = await db.$transaction(async tx => {
      const questions = await tx.question.findMany({ where: {
        provider: 'enem-dev', year: input.year, area: { in: input.areas }, isAvailable: true,
        language: { in: input.language === 'none' ? ['none'] : ['none', input.language] },
      } });
      if (questions.length < input.questionCount) throw new HttpError(422, 'insufficient_questions',
        `Há ${questions.length} questões disponíveis para estes filtros.`);
      for (let i = questions.length - 1; i > 0; i--) {
        const j = randomInt(i + 1); [questions[i], questions[j]] = [questions[j], questions[i]];
      }
      const selected = questions.slice(0, input.questionCount);
      return tx.simulado.create({ data: {
        userId, title: input.title, durationMin: input.durationMin, filters: input,
        items: { create: selected.map((q, order) => ({
          questionId: q.id, order: order + 1, area: q.area, externalKey: q.externalKey,
          snapshot: contentSchema.parse(q.content), correctKey: q.correctKey, explanation: q.explanation,
        })) },
      }, select: { id: true, title: true, durationMin: true, filters: true, createdAt: true } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    res.status(201).json(simulado);
  }));
  router.get('/simulados', asyncRoute(async (req, res) => {
    const input = paginationSchema.parse(req.query);
    const where = { userId: authenticated(res).user.id, filters: { not: Prisma.DbNull } };
    const [total, simulados] = await db.$transaction([
      db.simulado.count({ where }), db.simulado.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize,
        select: { id: true, title: true, durationMin: true, filters: true, createdAt: true,
          attempt: { select: { id: true, status: true, expiresAt: true } } },
      }),
    ]);
    res.json({ simulados, total, ...input });
  }));
  router.get('/simulados/:id', asyncRoute(async (req, res) => {
    const simulado = await db.simulado.findFirst({ where: {
      id: idSchema.parse(req.params.id), userId: authenticated(res).user.id, filters: { not: Prisma.DbNull },
    }, select: { id: true, title: true, filters: true, durationMin: true, createdAt: true,
      attempt: { select: { id: true, status: true, expiresAt: true } } } });
    if (!simulado) throw new HttpError(404, 'not_found', 'Simulado não encontrado.');
    res.json(simulado);
  }));
  router.post('/simulados/:id/attempts', requireCsrf, asyncRoute(async (req, res) => {
    const id = idSchema.parse(req.params.id); const userId = authenticated(res).user.id;
    const attempt = await db.$transaction(async tx => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "simulados" WHERE "id" = ${id} AND "userId" = ${userId} AND "filters" IS NOT NULL FOR UPDATE`;
      if (!rows.length) throw new HttpError(404, 'not_found', 'Simulado não encontrado.');
      const simulado = await tx.simulado.findUniqueOrThrow({ where: { id }, include: { attempt: true } });
      if (simulado.attempt) throw new HttpError(409, 'already_started', 'Este simulado já foi iniciado. Abra a tentativa existente.');
      const startedAt = new Date();
      const created = await tx.simuladoAttempt.create({ data: { simuladoId: id, startedAt,
        expiresAt: new Date(startedAt.getTime() + simulado.durationMin * 60000) }, include });
      await tx.simulado.update({ where: { id }, data: { startedAt } });
      return created;
    });
    res.status(201).json(present(attempt));
  }));
  router.get('/attempts/:id', asyncRoute(async (req, res) => {
    const id = idSchema.parse(req.params.id); const userId = authenticated(res).user.id;
    const attempt = await db.$transaction(async tx => {
      const current = await lockAttempt(tx, id, userId);
      return current.status === 'IN_PROGRESS' && current.expiresAt.getTime() <= Date.now() ? finishLocked(tx, current) : current;
    });
    res.json(present(attempt));
  }));
  router.put('/attempts/:id/answers/:itemId', requireCsrf, asyncRoute(async (req, res) => {
    const id = idSchema.parse(req.params.id); const itemId = idSchema.parse(req.params.itemId);
    const input = z.object({ selectedKey: letterSchema.nullable() }).strict().parse(req.body);
    const outcome = await db.$transaction(async tx => {
      const attempt = await lockAttempt(tx, id, authenticated(res).user.id);
      if (attempt.status === 'FINISHED') return { closed: true } as const;
      if (attempt.expiresAt.getTime() <= Date.now()) { await finishLocked(tx, attempt); return { closed: true } as const; }
      if (!attempt.simulado.items.some(item => item.id === itemId)) throw new HttpError(404, 'not_found', 'Questão não pertence à tentativa.');
      const answer = await tx.simuladoAnswer.upsert({
        where: { attemptId_itemId: { attemptId: id, itemId } },
        create: { attemptId: id, itemId, simuladoId: attempt.simuladoId, selectedKey: input.selectedKey },
        update: { selectedKey: input.selectedKey, answeredAt: new Date() },
        select: { itemId: true, selectedKey: true, answeredAt: true },
      });
      return { closed: false, answer } as const;
    });
    // Throw outside transaction so auto-finalization isn't rolled back.
    if (outcome.closed) throw new HttpError(409, 'attempt_closed', 'Tentativa finalizada ou tempo esgotado.');
    res.json(outcome.answer);
  }));
  router.post('/attempts/:id/finish', requireCsrf, asyncRoute(async (req, res) => {
    const id = idSchema.parse(req.params.id); const userId = authenticated(res).user.id;
    const attempt = await db.$transaction(async tx => finishLocked(tx, await lockAttempt(tx, id, userId)));
    res.json(present(attempt, true));
  }));
  router.get('/attempts/:id/result', asyncRoute(async (req, res) => {
    const id = idSchema.parse(req.params.id); const userId = authenticated(res).user.id;
    const attempt = await db.$transaction(async tx => {
      const current = await lockAttempt(tx, id, userId);
      return current.status === 'IN_PROGRESS' && current.expiresAt.getTime() <= Date.now() ? finishLocked(tx, current) : current;
    });
    if (attempt.status !== 'FINISHED') throw new HttpError(409, 'not_finished', 'Finalize o simulado para consultar o gabarito.');
    res.json(present(attempt, true));
  }));
  return router;
}
