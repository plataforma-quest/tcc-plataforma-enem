import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { loadConfig } from '../config';
import { topics } from '../modules/questions/taxonomy';
import { classificationHash } from '../modules/questions/classification';
import { AUTOMATIC_VERSION, SEMANTIC_MODEL, MODEL_REVISION, automaticIsCurrent, rankAutomaticTopics,
  semanticInputs, semanticLabel, saveAutomaticClassification, automaticEntrySchema, type AutomaticEntry } from '../modules/questions/automatic-classification';

async function main() {
  const { values } = parseArgs({ options: { limit: { type: 'string' }, plan: { type: 'string' }, apply: { type: 'boolean', default: false } } });
  if (values.plan && values.limit) throw new Error('Use --plan ou --limit, exclusivamente.');
  const limit = values.limit ? z.coerce.number().int().min(1).max(100000).parse(values.limit) : 100000;
  const db = new PrismaClient({ datasources: { db: { url: loadConfig().databaseUrl } } });
  try {
    const questions = await db.question.findMany({ where: { provider: 'enem-dev', isAvailable: true }, include: { classification: true }, orderBy: { id: 'asc' }, take: limit });
    const pending = questions.filter(q => !automaticIsCurrent(q, q.classification));
    const directory = path.resolve('storage/classification'); await mkdir(directory, { recursive: true });
    const runId = new Date().toISOString().replace(/[:.]/g, '-');
    // Back up metadata before any publication. Never export users, sessions or answer keys.
    const backupPath = path.join(directory, `before-${runId}.json`);
    await writeFile(backupPath, JSON.stringify(questions.map(q => ({ questionId: q.id, classification: q.classification })), null, 2));
    const reportPath = path.join(directory, `automatic-${runId}.json`);
    const entries: AutomaticEntry[] = values.plan ? z.object({ version: z.literal(AUTOMATIC_VERSION), model: z.literal(SEMANTIC_MODEL),
      modelRevision: z.literal(MODEL_REVISION), entries: z.array(automaticEntrySchema).max(100000) }).parse(JSON.parse(await readFile(path.resolve(values.plan), 'utf8'))).entries : [];
    if (!values.plan && pending.length) {
      console.log(`Preparando modelo local para ${pending.length} questões. Download inicial armazenado em storage/models.`);
      const { pipeline, env } = await import('@huggingface/transformers');
      env.cacheDir = path.resolve('storage/models');
      const extractor = await pipeline('feature-extraction', SEMANTIC_MODEL, { revision: MODEL_REVISION, dtype: 'q8', device: 'cpu', session_options: { intraOpNumThreads: 4 } });
      try {
        const labels = (await extractor(topics.map(semanticLabel), { pooling: 'mean', normalize: true })).tolist() as number[][];
        for (let index = 0; index < pending.length; index++) {
          const q = pending[index], passages = semanticInputs(q);
          if (!passages.length) throw new Error(`Questão ${q.id} sem texto classificável; nenhuma publicação foi feita.`);
          const vectors = (await extractor(passages, { pooling: 'mean', normalize: true })).tolist() as number[][];
          const vector = labels[0].map((_, i) => vectors.reduce((sum, v) => sum + v[i], 0) / vectors.length);
          const norm = Math.sqrt(vector.reduce((sum, n) => sum + n * n, 0));
          const similarities = new Map(topics.map((t, i) => [t.id, Math.max(-1, Math.min(1, labels[i].reduce((sum, n, k) => sum + n * vector[k], 0) / norm))]));
          entries.push({ questionId: q.id, contentHash: classificationHash(q), revision: q.classification?.revision ?? 0, ...rankAutomaticTopics(q, similarities) });
          if ((index + 1) % 100 === 0 || index + 1 === pending.length) console.log(`Analisadas ${index + 1}/${pending.length}.`);
        }
      } finally { await extractor.dispose(); }
    }
    const report = { version: AUTOMATIC_VERSION, model: SEMANTIC_MODEL, modelRevision: MODEL_REVISION, generatedAt: new Date().toISOString(),
      scanned: questions.length, previouslyClassified: questions.length - pending.length, needsReview: entries.filter(e => e.needsReview).length,
      applied: Boolean(values.apply), changed: 0, preserved: questions.length - pending.length, conflicts: 0, backupPath, entries };
    // Save a complete plan before applying; each write rechecks content/revision under a row lock.
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    if (values.apply) for (const entry of entries) {
      const outcome = await saveAutomaticClassification(db, entry);
      if (outcome === 'changed') report.changed++; else if (outcome === 'preserved') report.preserved++; else report.conflicts++;
    }
    await writeFile(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ scanned: report.scanned, analyzed: entries.length, changed: report.changed, preserved: report.preserved,
      conflicts: report.conflicts, needsReview: report.needsReview, applied: report.applied, reportPath, backupPath }, null, 2));
    if (report.conflicts) process.exitCode = 1;
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha na classificação automática.'); process.exitCode = 1; });
