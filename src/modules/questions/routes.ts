import { Router } from 'express';
import type { PrismaClient, Prisma, Question } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../../lib/http';
import { areaSchema, idSchema, paginationSchema } from '../../lib/validation';
import { requireAuth } from '../auth';
import { contentSchema } from './model';

export function publicQuestion(q: Question) {
  // Parse and allowlist: never serialize the complete Prisma record.
  return { id: q.id, year: q.year, area: q.area, language: q.language,
    provider: q.provider, externalKey: q.externalKey, content: contentSchema.parse(q.content) };
}

export function questionRoutes(db: PrismaClient): Router {
  const router = Router();
  router.get('/exams', asyncRoute(async (_req, res) => {
    const groups = await db.question.groupBy({ by: ['year', 'area', 'language'],
      where: { provider: 'enem-dev', isAvailable: true }, _count: { _all: true }, orderBy: { year: 'desc' } });
    const years = [...new Set(groups.map(g => g.year))];
    res.json({ exams: years.map(year => ({ year,
      areas: [...new Set(groups.filter(g => g.year === year).map(g => g.area))],
      languages: [...new Set(groups.filter(g => g.year === year && g.language !== 'none').map(g => g.language))],
      availability: groups.filter(g => g.year === year).map(g => ({ area: g.area, language: g.language, count: g._count._all })),
    })), source: 'local_catalog', message: years.length ? null : 'Catálogo vazio. Execute questions:import.' });
  }));
  router.get('/questions', requireAuth, asyncRoute(async (req, res) => {
    const input = paginationSchema.extend({ year: z.coerce.number().int().min(2009).max(2100),
      area: areaSchema.optional(), language: z.enum(['ingles', 'espanhol', 'none']).default('none'),
    }).parse(req.query);
    const where: Prisma.QuestionWhereInput = { provider: 'enem-dev', isAvailable: true, year: input.year,
      area: input.area, language: { in: input.language === 'none' ? ['none'] : ['none', input.language] } };
    const [total, questions] = await db.$transaction([
      db.question.count({ where }), db.question.findMany({ where, orderBy: [{ externalIndex: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
    ]);
    res.json({ questions: questions.map(publicQuestion), total, page: input.page, pageSize: input.pageSize });
  }));
  router.get('/questions/:id', requireAuth, asyncRoute(async (req, res) => {
    const question = await db.question.findFirst({ where: { id: idSchema.parse(req.params.id), isAvailable: true, provider: 'enem-dev' } });
    if (!question) throw new HttpError(404, 'not_found', 'Questão não encontrada.');
    res.json(publicQuestion(question));
  }));
  return router;
}
