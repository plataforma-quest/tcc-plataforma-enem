import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { loadConfig } from '../config';
import { emailSchema } from '../lib/validation';

async function main() {
  const { values } = parseArgs({ options: { email: { type: 'string' } } });
  const email = emailSchema.parse(values.email);
  const db = new PrismaClient({ datasources: { db: { url: loadConfig().databaseUrl } } });
  try {
    const user = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) throw new Error('Cadastre primeiro essa conta na Noesis.');
    await db.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } });
    console.log('Conta autorizada a revisar conteúdos. Atualize a página para acessar a fila.');
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao autorizar revisor.'); process.exitCode = 1; });
