import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { loadConfig } from '../config';
import { suggestCatalog } from '../modules/questions/classification';

async function main() {
  const { values } = parseArgs({ options: { limit: { type: 'string' } } });
  const limit = values.limit ? z.coerce.number().int().min(1).max(100000).parse(values.limit) : undefined;
  const db = new PrismaClient({ datasources: { db: { url: loadConfig().databaseUrl } } });
  try { console.log(JSON.stringify(await suggestCatalog(db, limit), null, 2)); }
  finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha na classificação.'); process.exitCode = 1; });
