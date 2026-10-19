import { Router } from 'express';
import type { PrismaClient, Question, QuestionClassification } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../../lib/http';
import { areaSchema, idSchema, paginationSchema } from '../../lib/validation';
import { requireAuth } from '../auth';
import { contentSchema } from './model';
import { examPresets } from './exam-format';
import { areaQuotas, catalogWhere, filterAreas } from './filters';
import { publicTaxonomy, subjectSchema, topicIdsSchema, validTopicSubject } from './taxonomy';

const catalogQuery = paginationSchema.extend({
  year: z.coerce.number().int().min(2009).max(2100).optional(),
  years: z.string().transform(value => value.split(',')).pipe(z.array(z.coerce.number().int().min(2009).max(2100)).min(1).max(100)
    .refine(values => new Set(values).size === values.length, 'Anos repetidos.')).optional(),
  area: areaSchema.optional(), language: z.enum(['ingles', 'espanhol', 'none']).default('none'),
  areas: z.string().transform(value => value.split(',')).pipe(z.array(areaSchema).min(1).max(4)).optional(),
  day: z.coerce.number().pipe(z.union([z.literal(1), z.literal(2)])).optional(),
  questionCount: z.coerce.number().int().min(1).max(90).default(1),
  subject: subjectSchema.optional(),
  topics: z.string().transform(v => v.split(',')).pipe(topicIdsSchema.refine(ids => ids.length > 0, 'Selecione conteúdos.')).optional(),
}).refine(value => [value.area, value.areas, value.day].filter(v => v !== undefined).length <= 1, 'Use apenas um filtro: area, areas ou day.')
  .refine(validTopicSubject, 'Conteúdo incompatível com a disciplina selecionada.')
  .refine(value => Boolean(value.year) !== Boolean(value.years), 'Informe year ou years, exclusivamente.')
  .transform(value => ({ ...value, years: value.years ?? [value.year!], areas: value.areas ?? (value.area ? [value.area] : undefined) }));

export function publicQuestion(q: Question & { classification?: QuestionClassification | null }) {
  // Parse and allowlist: never serialize the complete Prisma record.
  return { id: q.id, year: q.year, area: q.area, language: q.language,
    provider: q.provider, externalKey: q.externalKey, content: contentSchema.parse(q.content),
    topics: q.classification && ['APPROVED', 'AUTOMATIC'].includes(q.classification.status) ? q.classification.topicIds : [],
    classificationMethod: q.classification?.status === 'AUTOMATIC' ? 'automatic' : q.classification?.status === 'APPROVED' ? 'reviewed' : null };
}

export function questionRoutes(db: PrismaClient): Router {
  const router = Router();
  router.get('/questions/taxonomy', requireAuth, (_req, res) => { res.json({ subjects: publicTaxonomy() }); });
  router.get('/exams', asyncRoute(async (_req, res) => {
    const groups = await db.question.groupBy({ by: ['year', 'area', 'language'],
      where: { provider: 'enem-dev', isAvailable: true }, _count: { _all: true }, orderBy: { year: 'desc' } });
    const years = [...new Set(groups.map(g => g.year))].filter((year): year is number => year !== null);
    res.json({ exams: years.map(year => ({ year,
      presets: examPresets(year),
      areas: [...new Set(groups.filter(g => g.year === year).map(g => g.area))],
      languages: [...new Set(groups.filter(g => g.year === year && g.language !== 'none').map(g => g.language))],
      availability: groups.filter(g => g.year === year).map(g => ({ area: g.area, language: g.language, count: g._count._all })),
    })), source: 'local_catalog', message: years.length ? null : 'Catálogo vazio. Execute questions:import.' });
  }));
  router.get('/questions', requireAuth, asyncRoute(async (req, res) => {
    const input = catalogQuery.parse(req.query), where = catalogWhere(input);
    const [total, questions] = await db.$transaction([
      db.question.count({ where }), db.question.findMany({ where, include: { classification: true }, orderBy: [{ year: 'desc' }, { externalIndex: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize, take: input.pageSize }),
    ]);
    res.json({ questions: questions.map(publicQuestion), total, page: input.page, pageSize: input.pageSize });
  }));
  router.get('/questions/availability', requireAuth, asyncRoute(async (req, res) => {
    const input = catalogQuery.parse(req.query);
    const groups = await db.question.groupBy({ by: ['area'], where: catalogWhere(input), _count: { _all: true } });
    const areas = filterAreas(input), counts = groups.map(group => ({ area: group.area, count: group._count._all }));
    const quotas = input.day ? areaQuotas(areas, input.questionCount) : [];
    res.json({ total: counts.reduce((sum, group) => sum + group.count, 0), areas: counts, quotas,
      completeExamAvailable: Boolean(!input.subject && !input.topics?.length && input.day && input.years.length === 1 && areas.every(area => counts.some(group => group.area === area && group.count >= 45))),
      years: input.years });
  }));
  router.get('/questions/:id', requireAuth, asyncRoute(async (req, res) => {
    const question = await db.question.findFirst({ where: { id: idSchema.parse(req.params.id), isAvailable: true, provider: 'enem-dev' }, include: { classification: true } });
    if (!question) throw new HttpError(404, 'not_found', 'Questão não encontrada.');
    res.json(publicQuestion(question));
  }));
  return router;
}
