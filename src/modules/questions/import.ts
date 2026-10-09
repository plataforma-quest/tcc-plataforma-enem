import type { PrismaClient } from '@prisma/client';
import { areaMap, type QuestionContent, type QuestionProvider } from './model';
import { archiveMedia } from './media';
import { z } from 'zod';
import type { NormalizedQuestion } from './model';

export async function importQuestions(db: PrismaClient, provider: QuestionProvider, options: {
  year: number; limit: number; language: string; mediaDir: string;
  archive?: (content: QuestionContent, directory: string) => Promise<QuestionContent>;
}) {
  const exams = await provider.listExams();
  const exam = exams.find(e => e.year === options.year);
  if (!exam) throw new Error('Ano não disponível na fonte ENEM.');
  if (options.language !== 'none' && !exam.languages.includes(options.language)) throw new Error('Idioma não disponível neste ano.');
  const refs = (await provider.listQuestionRefs(options.year)).filter(r => !r.language || r.language === options.language);
  const areas = Object.keys(areaMap);
  // Round-robin selects a balanced sample, even when some records are invalid.
  const groups = areas.map(area => refs.filter(r => r.discipline === area));
  const queue: typeof refs = [];
  for (let index = 0; groups.some(g => index < g.length); index++) {
    for (const group of groups) if (group[index]) queue.push(group[index]);
  }
  const report = { imported: 0, skipped: 0, failures: [] as { index: number; language: string | null; reason: string }[] };
  for (const ref of queue) {
    if (report.imported >= options.limit) break;
    let normalized: NormalizedQuestion;
    let content: QuestionContent;
    try {
      normalized = await provider.getQuestion(options.year, ref.index, ref.language);
      content = await (options.archive || archiveMedia)(normalized.content, options.mediaDir);
    } catch (error) {
      report.skipped++;
      report.failures.push({ index: ref.index, language: ref.language,
        reason: error instanceof z.ZodError ? error.issues.map(i => i.message).join('; ')
          : error instanceof Error ? error.message : 'Falha de validação' });
      // An upstream outage must not result in hundreds of additional requests.
      if (typeof error === 'object' && error !== null && 'status' in error && error.status === 503) throw error;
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
    try { await db.question.upsert({ where: { externalKey: normalized.externalKey }, create: data, update: data }); }
    catch { throw new Error('Não foi possível gravar o catálogo. Confira migrations, conexão e encoding UTF8 do banco.'); }
    report.imported++;
  }
  return report;
}
