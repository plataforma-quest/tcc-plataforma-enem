import { createHash } from 'node:crypto';
import type { Prisma, PrismaClient, Question } from '@prisma/client';
import { contentSchema } from './model';
import { topics } from './taxonomy';

export const CLASSIFIER_VERSION = 'keywords-v1.1';
type CatalogQuestion = Pick<Question, 'id' | 'area' | 'language' | 'content'>;
export function classificationHash(q: CatalogQuestion) {
  return createHash('sha256').update(JSON.stringify([q.area, q.language, q.content])).digest('hex');
}
function normalize(text: string) { return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim(); }
export function suggestTopics(q: CatalogQuestion) {
  const content = contentSchema.parse(q.content);
  // Exclude source citations, image paths, title, and answer key from matching.
  const text = ' ' + normalize([content.context, content.introduction, ...content.alternatives.map(a => a.text)]
    .filter(Boolean).join(' ').replace(/!\[[^\]]*\]\([^)]+\)/g, ' ').replace(/https?:\/\/\S+/g, ' ')) + ' ';
  const evidence = topics.filter(t => t.area === q.area).map(t => ({ topicId: t.id,
    matches: t.keywords.filter(keyword => keyword === '%' ? text.includes('%') : text.includes(' ' + normalize(keyword) + ' ')) } )).filter(t => t.matches.length > 0);
  // Foreign-language metadata supports a broad reading suggestion, never a finer guess.
  if (q.area === 'LINGUAGENS' && ['ingles', 'espanhol'].includes(q.language || '')) {
    const id = q.language === 'ingles' ? 'ingles.leitura' : 'espanhol.leitura';
    return { topicIds: [id], evidence: [{ topicId: id, matches: ['Idioma informado pela fonte'] }] };
  }
  const ranked = evidence.sort((a, b) => b.matches.length - a.matches.length || a.topicId.localeCompare(b.topicId)).slice(0, 12);
  return { topicIds: ranked.map(t => t.topicId), evidence: ranked };
}
export async function suggestClassification(tx: Prisma.TransactionClient, q: CatalogQuestion) {
  const hash = classificationHash(q), previous = await tx.questionClassification.findUnique({ where: { questionId: q.id } });
  const previousVersion = previous?.evidence && typeof previous.evidence === 'object' && !Array.isArray(previous.evidence) ? previous.evidence.version : null;
  if (previous?.contentHash === hash && (previous.status !== 'PENDING' || previousVersion === CLASSIFIER_VERSION)) return false;
  const suggestion = suggestTopics(q);
  const data = { topicIds: suggestion.topicIds, evidence: { version: CLASSIFIER_VERSION, reasons: suggestion.evidence },
    contentHash: hash, status: 'PENDING' as const, reviewedAt: null, reviewedById: null };
  // The caller locks the question row; reimports and reviews serialize on that row.
  await tx.questionClassification.upsert({ where: { questionId: q.id }, create: { questionId: q.id, ...data },
    update: { ...data, revision: { increment: 1 } } });
  return true;
}
export async function suggestCatalog(db: PrismaClient, limit = 100000) {
  let cursor: string | undefined, scanned = 0, changed = 0;
  while (scanned < limit) {
    const batch: { id: string }[] = await db.question.findMany({ where: { provider: 'enem-dev', isAvailable: true },
      select: { id: true }, orderBy: { id: 'asc' }, take: Math.min(100, limit - scanned), ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    if (!batch.length) break;
    for (const { id } of batch) {
      const updated = await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT "id" FROM "questions" WHERE "id" = ${id} FOR UPDATE`;
        const q = await tx.question.findUnique({ where: { id } });
        return q?.isAvailable && q.provider === 'enem-dev' ? suggestClassification(tx, q) : false;
      });
      scanned++; if (updated) changed++;
    }
    cursor = batch[batch.length - 1].id;
  }
  return { scanned, changed, preserved: scanned - changed, classifier: CLASSIFIER_VERSION };
}
