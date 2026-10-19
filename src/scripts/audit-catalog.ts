import { PrismaClient } from '@prisma/client';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '../config';
import { blueBookletArea, QUALITY_SOURCES } from '../modules/questions/catalog-quality';
import { classificationHash, suggestClassification } from '../modules/questions/classification';
import { contentSchema } from '../modules/questions/model';

async function main() {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } });
  const db = new PrismaClient({ datasources: { db: { url: loadConfig().databaseUrl } } });
  try {
    const questions = await db.question.findMany({ where: { provider: 'enem-dev', isAvailable: true }, include: { classification: true }, orderBy: { id: 'asc' } });
    const dir = path.resolve('storage/quality', new Date().toISOString().replace(/[:.]/g, '-')); await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'catalog-before.json'), JSON.stringify(questions, null, 2)); // Private local backup; never served.
    const entries = questions.map(q => {
      const content = contentSchema.parse(q.content), expectedArea = q.year && q.externalIndex ? blueBookletArea(q.year, q.externalIndex) : null;
      const text = [content.context, content.introduction, ...content.alternatives.map(a => a.text)].filter(Boolean).join('\n');
      return { questionId: q.id, year: q.year, index: q.externalIndex, area: q.area, expectedArea,
        wrongArea: Boolean(expectedArea && expectedArea !== q.area), hash: classificationHash(q),
        ambiguousTopic: Boolean((q.classification?.evidence as { needsReview?: boolean } | null)?.needsReview),
        formatIssues: [/\^\{|\u200b/.test(text) ? 'source-math-clipboard' : null,
          /<\/?(?:sub|sup|p|strong)\b/i.test(text) ? 'legacy-html' : null,
          // Ambiguous duplicate radicand: cannot safely infer the intended value.
          /\d√\d{2}[\s\u200b]/.test(text) ? 'ambiguous-radical' : null].filter(Boolean) };
    });
    let correctedAreas = 0, withdrawn = 0, conflicts = 0;
    if (values.apply) for (const entry of entries.filter(e => e.wrongArea || e.formatIssues.includes('ambiguous-radical'))) {
      const result = await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM questions WHERE id = ${entry.questionId} FOR UPDATE`;
        const q = await tx.question.findUniqueOrThrow({ where: { id: entry.questionId } });
        if (!q.isAvailable || classificationHash(q) !== entry.hash) return 'conflict';
        const withdraw = entry.formatIssues.includes('ambiguous-radical');
        const updated = await tx.question.update({ where: { id: q.id }, data: { ...(entry.wrongArea ? { area: entry.expectedArea! } : {}), ...(withdraw ? { isAvailable: false } : {}) } });
        await suggestClassification(tx, updated);
        return withdraw ? 'withdrawn' : 'corrected';
      });
      if (result === 'corrected') correctedAreas++; else if (result === 'withdrawn') withdrawn++; else conflicts++;
    }
    const report = { scanned: entries.length, wrongAreas: entries.filter(e => e.wrongArea).length, ambiguousTopics: entries.filter(e => e.ambiguousTopic).length,
      correctedAreas, withdrawn, conflicts, applied: values.apply, sources: QUALITY_SOURCES, entries };
    await writeFile(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ...report, entries: undefined, reportPath: path.join(dir, 'report.json') }, null, 2));
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha na auditoria.'); process.exitCode = 1; });
