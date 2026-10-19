import { Router } from 'express';
import type { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { asyncRoute, HttpError } from '../lib/http';
import { authenticated, requireAuth, requireCsrf } from './auth';
import { idSchema, paginationSchema } from '../lib/validation';
import { lockXpUser, syncLegacyXp, awardAnswers } from './xp';
import { rateLimit } from '../middlewares/rate-limit';
import { refreshEngagement } from './engagement';
import { addDays, STUDY_TIME_ZONE, studyDay } from '../lib/study-time';
import { publicQuestion } from './questions/routes';
import { subjects } from './questions/taxonomy';

export function learningRoutes(db: PrismaClient, clock: () => Date = () => new Date()): Router {
  const router = Router(); router.use(requireAuth);
  router.get('/daily-question', asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id, day = studyDay(clock()), recentCutoff = addDays(day, -60);
    await db.$executeRaw`
      INSERT INTO "daily_questions" ("day", "questionId", "selectedAt")
      SELECT ${day}, q.id, CURRENT_TIMESTAMP FROM "questions" q
      WHERE q."isAvailable" = true AND q.provider = 'enem-dev' AND q.content IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM "daily_questions" previous WHERE previous."questionId" = q.id AND previous.day >= ${recentCutoff})
      ORDER BY CASE WHEN EXISTS (SELECT 1 FROM "question_classifications" classification
        WHERE classification."questionId" = q.id AND classification.status IN ('APPROVED', 'AUTOMATIC')) THEN 0 ELSE 1 END,
        md5(q.id || ${day}) LIMIT 1 ON CONFLICT (day) DO NOTHING`;
    let daily = await db.dailyQuestion.findUnique({ where: { day }, include: { question: { include: { classification: true } } } });
    if (!daily) {
      await db.$executeRaw`
        INSERT INTO "daily_questions" ("day", "questionId", "selectedAt")
        SELECT ${day}, q.id, CURRENT_TIMESTAMP FROM "questions" q
        WHERE q."isAvailable" = true AND q.provider = 'enem-dev' AND q.content IS NOT NULL
        ORDER BY md5(q.id || ${day}) LIMIT 1 ON CONFLICT (day) DO NOTHING`;
      daily = await db.dailyQuestion.findUnique({ where: { day }, include: { question: { include: { classification: true } } } });
    }
    if (!daily) throw new HttpError(503, 'catalog_empty', 'A questÃ£o do dia ficarÃ¡ disponÃ­vel assim que o catÃ¡logo for preparado.');
    const answer = await db.studyAnswer.findFirst({ where: { userId, questionId: daily.questionId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
    res.json({ day, timeZone: STUDY_TIME_ZONE, selectedAt: daily.selectedAt, question: publicQuestion(daily.question), answer: answer ? {
      selectedKey: answer.selectedKey, isCorrect: answer.isCorrect, correctKey: daily.question.correctKey,
      explanation: daily.question.explanation, xpEarned: answer.xpEarned, answeredAt: answer.createdAt,
    } : null });
  }));
  router.post('/questions/:id/answer', requireCsrf, rateLimit(60, 60000, true), asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, questionId = idSchema.parse(req.params.id);
    const input = z.object({ selectedKey: z.enum(['A','B','C','D','E']), requestKey: z.string().uuid() }).strict().parse(req.body);
    const result = await db.$transaction(async tx => {
      // Catalog lock also serializes reimports; never change an exam snapshot.
      await tx.$queryRaw`SELECT "id" FROM "questions" WHERE "id" = ${questionId} FOR SHARE`;
      await lockXpUser(tx, userId); await syncLegacyXp(tx, userId);
      const question = await tx.question.findFirst({ where: { id: questionId, isAvailable: true, provider: 'enem-dev' }, include: { classification: true } });
      if (!question) throw new HttpError(404, 'not_found', 'Questão não encontrada.');
      if (await tx.simuladoItem.findFirst({ where: { questionId, simulado: { userId, attempt: { status: 'IN_PROGRESS', expiresAt: { gt: new Date() } } } } }))
        throw new HttpError(409, 'exam_in_progress', 'Esta questão faz parte de um simulado em andamento. Finalize a prova para consultar sua correção.');
      const previous = await tx.studyAnswer.findUnique({ where: { userId_requestKey: { userId, requestKey: input.requestKey } } });
      if (previous && (previous.questionId !== questionId || previous.selectedKey !== input.selectedKey)) throw new HttpError(409, 'request_conflict', 'Envio já utilizado em outra resposta.');
      let answer = previous;
      if (!answer) {
        const now = new Date();
        answer = await tx.studyAnswer.create({ data: { userId, questionId, ...input, isCorrect: input.selectedKey === question.correctKey } });
        const xpEarned = await awardAnswers(tx, { userId, studyAnswerId: answer.id, finishedAt: now, items: [{ id: answer.id, questionId, area: question.area,
          topicIds: question.classification && ['APPROVED','AUTOMATIC'].includes(question.classification.status) ? question.classification.topicIds : [], isCorrect: answer.isCorrect, questionOrder: 1 }] });
        answer = await tx.studyAnswer.update({ where: { id: answer.id }, data: { xpEarned } });
        await refreshEngagement(tx, userId, now, [studyDay(now)]);
      }
      return { id: answer.id, selectedKey: answer.selectedKey, isCorrect: answer.isCorrect, correctKey: question.correctKey, explanation: question.explanation, xpEarned: answer.xpEarned };
    });
    res.json(result);
  }));
  router.get('/questions/:id/difficulty', asyncRoute(async (req, res) => {
    const questionId = idSchema.parse(req.params.id), userId = authenticated(res).user.id;
    const [totals, mine] = await db.$transaction([db.difficultyRating.aggregate({ where: { questionId }, _avg: { value: true }, _count: true }), db.difficultyRating.findUnique({ where: { userId_questionId: { userId, questionId } } })]);
    res.json({ average: totals._avg.value, count: totals._count, mine: mine?.value ?? null, label: 'Dificuldade percebida pelos estudantes' });
  }));
  router.put('/questions/:id/difficulty', requireCsrf, asyncRoute(async (req, res) => {
    const questionId = idSchema.parse(req.params.id), userId = authenticated(res).user.id;
    const { value } = z.object({ value: z.number().int().min(0).max(10) }).strict().parse(req.body);
    if (!await db.studyAnswer.findFirst({ where: { userId, questionId } })) throw new HttpError(403, 'answer_required', 'Responda a questão no modo de estudo antes de avaliar.');
    await db.difficultyRating.upsert({ where: { userId_questionId: { userId, questionId } }, create: { userId, questionId, value }, update: { value } });
    const totals = await db.difficultyRating.aggregate({ where: { questionId }, _avg: { value: true }, _count: true });
    res.json({ average: totals._avg.value, count: totals._count, mine: value });
  }));
  router.get('/users/me/learning-progress', asyncRoute(async (_req, res) => {
    const userId = authenticated(res).user.id;
    const rows = await db.$queryRaw<{ area: string; topicIds: string[]; answered: number; correct: number }[]>`
      WITH latest AS (SELECT DISTINCT ON ("questionId") "questionId", "topicIds", area, "isCorrect"
        FROM learning_activities WHERE "userId" = ${userId} AND kind = 'QUESTION'
        ORDER BY "questionId", "occurredAt" DESC, id DESC)
      SELECT area::text AS area, "topicIds", COUNT(*)::int AS answered, COUNT(*) FILTER (WHERE "isCorrect")::int AS correct FROM latest GROUP BY area, "topicIds"`;
    const bySubject = new Map<string, { id: string; name: string; answered: number; correct: number }>();
    for (const row of rows) {
      const matches = subjects.filter(s => s.topics.some(t => row.topicIds.includes(t.id)) || (row.area === 'MATEMATICA' && s.id === 'matematica')).map(s => ({ id: s.id, name: s.name }));
      if (!matches.length) matches.push({ id: 'unclassified', name: 'Sem disciplina confirmada' });
      for (const subject of matches) { const entry = bySubject.get(subject.id) || { id: subject.id, name: subject.name, answered: 0, correct: 0 }; entry.answered += row.answered; entry.correct += row.correct; bySubject.set(subject.id, entry); }
    }
    res.json({ subjects: [...bySubject.values()].map(s => ({ ...s, accuracy: s.answered ? s.correct / s.answered * 100 : 0 })), rule: 'Última resposta de cada questão. Disciplina baseada no conteúdo publicado; não é medida oficial de domínio.' });
  }));
  router.get('/users/me/review-questions', asyncRoute(async (req, res) => {
    const userId = authenticated(res).user.id, input = paginationSchema.parse(req.query);
    const rows = await db.$queryRaw<{ questionId: string }[]>`
      SELECT "questionId" FROM (SELECT DISTINCT ON ("questionId") "questionId", "isCorrect", "occurredAt" FROM learning_activities
        WHERE "userId" = ${userId} AND kind = 'QUESTION' ORDER BY "questionId", "occurredAt" DESC, id DESC) latest
      WHERE "isCorrect" = false ORDER BY "occurredAt" DESC, "questionId"`;
    const ids = rows.map(r => r.questionId), where = { id: { in: ids }, isAvailable: true, provider: 'enem-dev' };
    const available = await db.question.findMany({ where, select: { id: true } });
    const allowed = new Set(available.map(q => q.id)), ordered = ids.filter(id => allowed.has(id));
    const pageIds = ordered.slice((input.page - 1) * input.pageSize, input.page * input.pageSize);
    const questions = await db.question.findMany({ where: { id: { in: pageIds } }, include: { classification: true } });
    res.json({ total: ordered.length, ...input, questions: pageIds.map(id => publicQuestion(questions.find(q => q.id === id)!)) });
  }));
  return router;
}
