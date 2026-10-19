import type { PrismaClient } from '@prisma/client';
import { areaMap, contentSchema, QuestionReviewError, type QuestionContent, type QuestionProvider } from './model';
import { archiveMedia } from './media';
import { z } from 'zod';
import type { NormalizedQuestion } from './model';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { suggestClassification } from './classification';
import { blueBookletArea } from './catalog-quality';

export async function importQuestions(db: PrismaClient, provider: QuestionProvider, options: {
  year: number; limit?: number; language: string; mediaDir: string; resume?: boolean; verifiedLayout?: boolean;
  onProgress?: (report: ImportReport) => Promise<void> | void;
  archive?: (content: QuestionContent, directory: string) => Promise<QuestionContent>;
}) {
  const exams = await provider.listExams();
  const exam = exams.find(e => e.year === options.year);
  if (!exam) throw new Error('Ano não disponível na fonte ENEM.');
  if (!['none', 'all'].includes(options.language) && !exam.languages.includes(options.language)) throw new Error('Idioma não disponível neste ano.');
  const refs = (await provider.listQuestionRefs(options.year)).filter(r => !r.language || options.language === 'all' || r.language === options.language);
  const areas = Object.keys(areaMap);
  // Conservative review heuristic: do not silently relabel the minority in a well-covered 45-item block.
  const suspectAreas = new Map<number, string>();
  for (let block = 0; block < 4; block++) {
    const chunk = refs.filter(ref => ref.index > block * 45 && ref.index <= (block + 1) * 45);
    const votes = areas.map(area => ({ area, count: new Set(chunk.filter(ref => ref.discipline === area).map(ref => ref.index)).size })).sort((a, b) => b.count - a.count);
    if (!options.verifiedLayout && votes[0].count >= 35) for (const ref of chunk) if (ref.discipline !== votes[0].area) suspectAreas.set(ref.index, votes[0].area);
  }
  // Round-robin selects a balanced sample, even when some records are invalid.
  const groups = areas.map(area => refs.filter(r => r.discipline === area));
  const queue: typeof refs = [];
  for (let index = 0; groups.some(g => index < g.length); index++) {
    for (const group of groups) if (group[index]) queue.push(group[index]);
  }
  queue.push(...refs.filter(r => !areas.includes(r.discipline || '')));
  const report: ImportReport = { year: options.year, language: options.language, total: queue.length, imported: 0, existing: 0, skipped: 0, rejected: 0, pendingReview: 0, failures: [] };
  for (const ref of queue) {
    if (report.imported + report.existing >= (options.limit ?? Infinity)) break;
    if (options.resume && !suspectAreas.has(ref.index)) {
      const existing = await db.question.findUnique({ where: { externalKey: `enem-dev:enem:${options.year}:${ref.index}:${ref.language || 'none'}` } });
      const parsed = existing?.isAvailable ? contentSchema.safeParse(existing.content) : null;
      if (parsed?.success && (!options.verifiedLayout || !blueBookletArea(options.year, ref.index) || existing?.area === blueBookletArea(options.year, ref.index))) {
        const content = parsed.data;
        const files = new Set([...content.files, ...content.alternatives.flatMap(a => a.file ? [a.file] : []),
          ...[content.context, content.introduction, ...content.alternatives.map(a => a.text)].flatMap(text => [...(text || '').matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map(match => match[1]))]);
        const media = await Promise.all([...files].map(async file => {
          if (!/^\/media\/[a-f0-9]{64}\.(png|jpg|webp|gif|bmp)$/.test(file)) return false;
          try { await access(path.join(options.mediaDir, file.slice('/media/'.length))); return true; } catch { return false; }
        }));
        if (media.every(Boolean)) { report.existing++; await options.onProgress?.(report); continue; }
      }
    }
    let normalized: NormalizedQuestion;
    let content: QuestionContent;
    try {
      if (suspectAreas.has(ref.index)) throw new QuestionReviewError(`Área suspeita no bloco de 45 itens: predomina ${suspectAreas.get(ref.index)}, mas a fonte classifica como ${ref.discipline}. Revisão necessária; não foi feita reclassificação automática.`);
      normalized = await provider.getQuestion(options.year, ref.index, ref.language);
      if (normalized.externalKey !== `enem-dev:enem:${options.year}:${ref.index}:${ref.language || 'none'}` || normalized.year !== options.year || normalized.index !== ref.index || normalized.language !== (ref.language || 'none')) {
        throw new QuestionReviewError('Identidade divergente da referência da prova.');
      }
      const expectedArea = areaMap[ref.discipline as keyof typeof areaMap];
      if (!expectedArea || normalized.area !== expectedArea) throw new QuestionReviewError('Área ausente ou divergente entre referência e detalhe.');
      if (options.verifiedLayout) normalized.area = blueBookletArea(options.year, ref.index) ?? normalized.area;
      content = await (options.archive || archiveMedia)(normalized.content, options.mediaDir);
    } catch (error) {
      report.skipped++;
      const unavailable = typeof error === 'object' && error !== null && 'status' in error && error.status === 503;
      const review = unavailable || error instanceof QuestionReviewError || (error instanceof z.ZodError && error.issues.some(issue => ['discipline','year','index','language'].includes(String(issue.path[0]))));
      if (review) report.pendingReview++; else report.rejected++;
      report.failures.push({ index: ref.index, language: ref.language,
        classification: review ? 'review' : 'rejected',
        reason: error instanceof z.ZodError ? error.issues.map(i => i.message).join('; ')
          : error instanceof Error ? error.message : 'Falha de validação' });
      // An upstream outage must not result in hundreds of additional requests.
      await options.onProgress?.(report);
      if (unavailable) throw error;
      // Withdraw only the current catalog record; snapshots and historical media remain intact.
      await db.question.updateMany({ where: { externalKey: `enem-dev:enem:${options.year}:${ref.index}:${ref.language || 'none'}` }, data: { isAvailable: false } });
      continue;
    }
    const data = {
      statement: [content.context, content.introduction].filter(Boolean).join('\n\n'),
      options: content.alternatives, content, correctKey: normalized.correctKey,
      externalKey: normalized.externalKey, provider: 'enem-dev', examKey: 'enem',
      externalIndex: normalized.index, language: normalized.language, year: normalized.year,
      area: normalized.area, source: 'ENEM', sourceUrl: normalized.sourceUrl,
      subject: null, difficulty: null, fetchedAt: new Date(), isAvailable: true,
    };
    try { await db.$transaction(async tx => {
      const question = await tx.question.upsert({ where: { externalKey: normalized.externalKey }, create: data, update: data });
      await suggestClassification(tx, question);
    }); }
    catch { throw new Error('Não foi possível gravar o catálogo. Confira migrations, conexão e encoding UTF8 do banco.'); }
    report.imported++;
    await options.onProgress?.(report);
  }
  return report;
}

export type ImportReport = { year: number; language: string; total: number; imported: number; existing: number; skipped: number; rejected: number; pendingReview: number;
  failures: { index: number; language: string | null; reason: string; classification: 'review' | 'rejected' }[] };
