import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { loadConfig } from '../config';
import { EnemProvider } from '../modules/questions/enem-provider';
import { importQuestions } from '../modules/questions/import';

async function main() {
  const config = loadConfig();
  const { values } = parseArgs({ options: {
    year: { type: 'string', default: '2023' }, limit: { type: 'string', default: '40' },
    language: { type: 'string', default: 'ingles' },
  } });
  const input = z.object({ year: z.coerce.number().int().min(2009).max(2100),
    limit: z.coerce.number().int().min(1).max(200), language: z.enum(['ingles', 'espanhol', 'none']),
  }).parse(values);
  const db = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  try {
    const report = await importQuestions(db, new EnemProvider(), { ...input, mediaDir: config.mediaDir });
    console.log(JSON.stringify(report, null, 2));
    if (!report.imported) process.exitCode = 1;
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Importação falhou.'); process.exitCode = 1; });
