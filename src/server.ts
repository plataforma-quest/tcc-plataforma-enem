import { PrismaClient } from '@prisma/client';
import { loadConfig } from './config';
import { createApp } from './app';

async function main() {
  const config = loadConfig();
  const db = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  try { await db.$connect(); }
  catch { await db.$disconnect(); throw new Error('Não foi possível conectar ao PostgreSQL. Confira DATABASE_URL.'); }
  const encoding = await db.$queryRaw<{ server_encoding: string }[]>`SHOW server_encoding`;
  if (encoding[0]?.server_encoding !== 'UTF8') {
    await db.$disconnect(); throw new Error('O PostgreSQL deve usar UTF8 para preservar o conteúdo das questões.');
  }
  const server = createApp(db, config).listen(config.port, () => {
    console.log(`Servidor e interface de teste: http://localhost:${config.port}`);
  });
  let shuttingDown = false;
  const shutdown = (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const timer = setTimeout(() => process.exit(1), 10000); timer.unref();
    server.close(() => { db.$disconnect().then(() => process.exit(exitCode)).catch(() => process.exit(1)); });
  };
  process.on('SIGINT', () => shutdown()); process.on('SIGTERM', () => shutdown());
  server.on('error', () => { console.error('Não foi possível abrir a porta HTTP.'); shutdown(1); });
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha ao iniciar.'); process.exitCode = 1; });
