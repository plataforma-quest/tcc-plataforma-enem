import { Router } from 'express';
import type { PrismaClient, Prisma } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../../lib/http';
import { idSchema, paginationSchema, areaSchema } from '../../lib/validation';
import { authenticated, requireAuth, requireCsrf } from '../auth';
import { classificationHash } from './classification';
import { publicQuestion } from './routes';
import { topicIdsSchema, topics } from './taxonomy';

const reviewSchema = z.object({ topicIds: topicIdsSchema, status: z.enum(['APPROVED', 'REJECTED']), revision: z.number().int().nonnegative() }).strict()
  .refine(v => v.status !== 'APPROVED' || v.topicIds.length > 0, 'Selecione pelo menos um conteúdo para aprovar.');
export function classificationRoutes(db: PrismaClient) {
  const router = Router(); router.use('/classification', requireAuth, (_req, res, next) => {
    if (authenticated(res).user.role !== 'ADMIN') { next(new HttpError(403, 'forbidden', 'A revisão é restrita à equipe autorizada.')); return; }
    next();
  });
  router.get('/classification/questions', asyncRoute(async (req, res) => {
    const input = paginationSchema.extend({ status: z.enum(['PENDING', 'AUTOMATIC', 'APPROVED', 'REJECTED', 'UNCLASSIFIED']).default('PENDING'), area: areaSchema.optional() }).parse(req.query);
    const where: Prisma.QuestionWhereInput = { provider: 'enem-dev', isAvailable: true, ...(input.area ? { area: input.area } : {}),
      ...(input.status === 'UNCLASSIFIED' ? { classification: null } : input.status === 'PENDING'
        ? { OR: [{ classification: null }, { classification: { status: 'PENDING' } }] } : { classification: { status: input.status } }) };
    const [total, questions] = await db.$transaction([db.question.count({ where }), db.question.findMany({ where,
      include: { classification: true }, orderBy: [{ year: 'desc' }, { externalIndex: 'asc' }, { id: 'asc' }],
      skip: (input.page - 1) * input.pageSize, take: input.pageSize })]);
    res.json({ total, page: input.page, pageSize: input.pageSize, questions: questions.map(q => ({ ...publicQuestion(q), classification: q.classification
      ? { topicIds: q.classification.topicIds, status: q.classification.status, revision: q.classification.revision,
        evidence: q.classification.evidence, reviewedAt: q.classification.reviewedAt } : null })) });
  }));
  router.put('/classification/questions/:id', requireCsrf, asyncRoute(async (req, res) => {
    const id = idSchema.parse(req.params.id), input = reviewSchema.parse(req.body), reviewer = authenticated(res).user.id;
    const result = await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "questions" WHERE "id" = ${id} FOR UPDATE`;
      const q = await tx.question.findFirst({ where: { id, provider: 'enem-dev', isAvailable: true }, include: { classification: true } });
      if (!q) throw new HttpError(404, 'not_found', 'Questão não encontrada.');
      if ((q.classification?.revision ?? 0) !== input.revision || (q.classification && q.classification.contentHash !== classificationHash(q))) {
        throw new HttpError(409, 'classification_changed', 'A questão ou sua classificação mudou. Atualize a fila antes de revisar.');
      }
      if (input.topicIds.some(id => topics.find(t => t.id === id)!.area !== q.area)) {
        throw new HttpError(400, 'invalid_topic_area', 'O conteúdo deve pertencer à área da questão.');
      }
      const data = { topicIds: input.status === 'REJECTED' ? [] : input.topicIds, status: input.status, contentHash: classificationHash(q), reviewedById: reviewer, reviewedAt: new Date() };
      const saved = await tx.questionClassification.upsert({ where: { questionId: id },
        create: { questionId: id, ...data, evidence: { version: 'manual', reasons: [] } }, update: { ...data, revision: { increment: 1 } } });
      return { questionId: saved.questionId, status: saved.status, topicIds: saved.topicIds, revision: saved.revision };
    });
    res.json(result);
  }));
  return router;
}
