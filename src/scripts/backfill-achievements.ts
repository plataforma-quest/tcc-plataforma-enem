import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { loadConfig } from '../config';
import { idSchema } from '../lib/validation';
import { backfillAchievements } from '../modules/gamification';

async function main() {
  const { values } = parseArgs({ options: { 'user-id': { type: 'string' } } });
  const userId = values['user-id'] ? idSchema.parse(values['user-id']) : undefined;
  const config = loadConfig(), db = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  try { console.log(JSON.stringify(await backfillAchievements(db, userId), null, 2)); }
  finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha no backfill.'); process.exitCode = 1; });
