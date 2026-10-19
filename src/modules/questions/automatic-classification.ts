import type { PrismaClient, Question } from '@prisma/client';
import { z } from 'zod';
import { classificationHash } from './classification';
import { contentSchema } from './model';
import { subjects, topics, topicIdsSchema } from './taxonomy';

export const AUTOMATIC_VERSION = 'semantic-minilm-context-v3-conservative';
export const SEMANTIC_MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
export const MODEL_REVISION = '2c4055b12046f11709e9df2c122e59ffbdc2f900';
type CatalogQuestion = Pick<Question, 'id' | 'area' | 'language' | 'content'>;
export const automaticEntrySchema = z.object({
  questionId: z.string().uuid(), contentHash: z.string().regex(/^[a-f0-9]{64}$/), revision: z.number().int().nonnegative(),
  topicIds: topicIdsSchema.refine(ids => ids.length > 0),
  needsReview: z.boolean(),
  ranking: z.array(z.object({ topicId: z.string(), similarity: z.number().finite().min(-1).max(1),
    matches: z.array(z.string()) }).strict()).min(1).max(3),
}).strict();
export type AutomaticEntry = z.infer<typeof automaticEntrySchema>;

export function semanticCandidates(q: CatalogQuestion) {
  const language = q.area === 'LINGUAGENS' && ['ingles', 'espanhol'].includes(q.language || '') ? q.language : null;
  return topics.filter(t => t.area === q.area && (language ? t.id === `${language}.leitura` : !['ingles', 'espanhol'].includes(t.subjectId)));
}
export function semanticLabel(topic: typeof topics[number]) {
  const name = subjects.find(s => s.id === topic.subjectId)!.name;
  return `Questão de ${name} sobre ${topic.name}. ${topic.keywords.join(', ')}.`;
}
export function semanticInputs(q: CatalogQuestion) {
  const content = contentSchema.parse(q.content);
  const clean = (text: string) => text.replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ').replace(/Disponível em:[^\n]+/gi, ' ').replace(/Acesso em:[^\n]+/gi, ' ').replace(/\s+/g, ' ').trim();
  const context = clean(content.context || '');
  const task = clean([content.introduction, ...content.alternatives.map(a => a.text)].filter(Boolean).join(' '));
  // Preserve the beginning and end of long passages, plus the question and alternatives.
  // Image URLs, question number, answer key and correctness never enter the model.
  const passages = context.length > 1800 ? [context.slice(0, 1500), context.slice(-1500)] : [context];
  if (task) passages.push(task.slice(0, 1800));
  return passages.filter(Boolean);
}
export function rankAutomaticTopics(q: CatalogQuestion, similarities: Map<string, number>) {
  const content = contentSchema.parse(q.content);
  const normalize = (text: string) => ' ' + text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ') + ' ';
  const text = normalize((content.context || '').replace(/!\[[^\]]*\]\([^)]+\)/g, ' ').replace(/https?:\/\/\S+/g, ' '));
  const task = normalize(content.introduction || '');
  const weakWords = new Set(['%', 'grafico', 'acido', 'base', 'mol', 'proteina', 'fungo', 'moral', 'etica', 'territorio', 'genero', 'diversidade', 'narrador', 'verso', 'musica', 'cancao', 'concentracao']);
  const extraTerms: Record<string, string[]> = {
    'biologia.genetica': ['rna', 'nucleotideo', 'nucleotideos', 'codon', 'codons', 'gene', 'genes', 'mutacao', 'mutacoes', 'cromossomo', 'cromossomos'],
    'biologia.biotecnologia': ['pcr', 'polimerase', 'sequenciamento'],
    'historia.patrimonio': ['memoria', 'patrimonio', 'museu', 'museus', 'representacao historica'],
    'historia.era-vargas': ['vargas'],
    'matematica.exponenciais-logaritmos': ['exponenciais', 'logaritmos'],
    'matematica.regra-de-tres': ['proporcional', 'proporcionalmente', 'razao entre'],
    'matematica.estatistica': ['media', 'moda', 'mediana', 'dados estatisticos', 'amostra'],
    'matematica.funcao-quadratica': ['segundo grau', 'quadratica', 'quadratico'],
    'matematica.geometria-plana': ['area do', 'area da', 'perimetro', 'diametro'],
    'matematica.geometria-espacial': ['volume', 'cilindrico', 'esferico', 'cubico'],
    'portugues.generos': ['genero', 'relatorio', 'noticia', 'reportagem', 'carta'],
    'portugues.argumentacao': ['argumentativo', 'convencer', 'persuadir'],
    'portugues.figuras': ['ironico', 'ironia', 'metaforico'],
    'sociologia.genero-raca': ['mulheres', 'mulher', 'racial', 'raciais', 'orientacao sexual'],
    'geografia.geopolitica': ['internacional', 'paises industrializados', 'paises desenvolvidos'],
  };
  if (/\blog\s*\d*\s*[a-z(]|logaritm/.test(text + task)) extraTerms['matematica.exponenciais-logaritmos'].push('log10x', 'log', 'log10');
  extraTerms['matematica.estatistica'].push('media por', 'media anual', 'maior media', 'menor media');
  const literary = / poema | poesia | conto | romance | cronica | soneto | literatur[a-z]* | eu lirico | versos? /.test(text + task) ||
    topics.filter(t => t.subjectId === 'literatura').some(t => t.keywords.some(k => text.includes(normalize(k))));
  const ranking = semanticCandidates(q).map(t => {
    // A keyword in a distractor must not drive the published topic.
    const matches = [...new Set([...t.keywords, ...(extraTerms[t.id] || [])])].filter(k => k === '%' ? text.includes('%') || task.includes('%') : text.includes(normalize(k)) || task.includes(normalize(k)));
    const termScore = matches.reduce((sum, k) => sum + (weakWords.has(k) ? .15 : 1.5) * (task.includes(normalize(k)) ? 3 : 1), 0);
    const similarity = similarities.get(t.id);
    if (similarity === undefined || !Number.isFinite(similarity) || similarity < -1 || similarity > 1) throw new Error('Similaridade semântica inválida.');
    const explicit = t.id === 'matematica.exponenciais-logaritmos' && /\blog\s*\d*\s*[a-z(]|logaritm/.test(text + task)
      || t.id === 'matematica.estatistica' && / (?:media por|media anual|maior media|menor media|mediana|desvio padrao) /.test(text + task);
    return { topicId: t.id, similarity, matches, score: similarity + .08 * Math.log1p(termScore) + (explicit ? .35 : 0) - (t.subjectId === 'literatura' && !literary ? .15 : 0) };
  }).sort((a, b) => b.score - a.score || a.topicId.localeCompare(b.topicId));
  if (!ranking.length) throw new Error('Nenhum conteúdo compatível com a área.');
  const first = ranking[0];
  // Publish one primary content; retain alternatives as evidence for later review.
  const imageDependent = content.files.length > 0 && text.trim().length < 100;
  const technical = first.matches.some(k => !weakWords.has(k));
  return { topicIds: [first.topicId], needsReview: imageDependent || first.similarity < .3 || !technical && first.similarity < .65 || (ranking.length > 1 && first.score - ranking[1].score < .08),
    ranking: ranking.slice(0, 3).map(({ topicId, similarity, matches }) => ({ topicId, similarity, matches })) };
}
export function automaticIsCurrent(q: CatalogQuestion, classification: { status: string; contentHash: string; evidence: unknown } | null) {
  if (!classification) return false;
  if (['APPROVED', 'REJECTED'].includes(classification.status)) return true;
  const evidence = classification.evidence as { version?: string } | null;
  return ['AUTOMATIC', 'PENDING'].includes(classification.status) && classification.contentHash === classificationHash(q) && evidence?.version === AUTOMATIC_VERSION;
}
export async function saveAutomaticClassification(db: PrismaClient, raw: AutomaticEntry) {
  const input = automaticEntrySchema.parse(raw);
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "questions" WHERE "id" = ${input.questionId} FOR UPDATE`;
    const question = await tx.question.findUnique({ where: { id: input.questionId }, include: { classification: true } });
    if (!question?.isAvailable || question.provider !== 'enem-dev') return 'conflict' as const;
    if (automaticIsCurrent(question, question.classification)) return 'preserved' as const;
    if (classificationHash(question) !== input.contentHash || (question.classification?.revision ?? 0) !== input.revision) return 'conflict' as const;
    const candidates = semanticCandidates(question);
    if (input.topicIds.some(id => !candidates.some(t => t.id === id)) || input.ranking.some(r => !candidates.some(t => t.id === r.topicId))) {
      throw new Error('Classificação incompatível com a área ou idioma da questão.');
    }
    const data = { topicIds: input.topicIds, status: input.needsReview ? 'PENDING' as const : 'AUTOMATIC' as const, contentHash: input.contentHash, reviewedById: null, reviewedAt: null,
      evidence: { version: AUTOMATIC_VERSION, method: 'local-semantic-embedding', model: SEMANTIC_MODEL, modelRevision: MODEL_REVISION,
        needsReview: input.needsReview, ranking: input.ranking, reasons: input.ranking.map(r => ({ topicId: r.topicId, matches: r.matches })),
        classifiedAt: new Date().toISOString() } };
    await tx.questionClassification.upsert({ where: { questionId: input.questionId },
      create: { questionId: input.questionId, ...data }, update: { ...data, revision: { increment: 1 } } });
    return 'changed' as const;
  });
}
