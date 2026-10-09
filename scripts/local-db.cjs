// Development-only PostgreSQL process. Never provisions production infrastructure.
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const net = require('node:net');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('db:local é exclusivo de desenvolvimento.');
  if (!process.env.DATABASE_URL) throw new Error('Execute npm run env:init primeiro.');
  const url = new URL(process.env.DATABASE_URL);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !/^postgres(?:ql)?:$/.test(url.protocol)) throw new Error('db:local aceita somente PostgreSQL local.');
  const user = decodeURIComponent(url.username), password = decodeURIComponent(url.password);
  const database = url.pathname.slice(1), port = Number(url.port || 5432);
  if (!user || !password || !/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/.test(database) || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Confira usuário, senha, nome de banco e porta na DATABASE_URL.');
  const inUse = await new Promise(resolve => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    socket.setTimeout(1000);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false)); socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
  if (inUse) throw new Error(`A porta ${port} já está em uso. Use o PostgreSQL existente ou altere DATABASE_URL.`);
  if (process.platform === 'win32') {
    // npm 12 may block dependency postinstall. Run the package's documented setup explicitly.
    const packageRoot = path.resolve(path.dirname(require.resolve('@embedded-postgres/windows-x64')), '..');
    const hydration = spawnSync(process.execPath, [path.join(packageRoot, 'scripts/hydrate-symlinks.js')], { stdio: 'inherit' });
    if (hydration.status !== 0) throw new Error('Não foi possível preparar os binários PostgreSQL.');
  }
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const databaseDir = path.resolve(__dirname, '../storage/postgres');
  const pg = new EmbeddedPostgres({ databaseDir, user, password, port, persistent: true,
    authMethod: 'scram-sha-256', postgresFlags: ['-h', 'localhost'], initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: message => { if (String(message).includes('ready to accept connections')) console.log('PostgreSQL pronto.'); },
    onError: () => console.error('Falha no PostgreSQL local. Confira permissões e porta.'),
  });
  if (!fs.existsSync(path.join(databaseDir, 'PG_VERSION'))) await pg.initialise();
  await pg.start();
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await pg.stop(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  try {
    const client = pg.getPgClient('postgres', '127.0.0.1'); await client.connect();
    try {
      const found = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
      const createDatabase = name => client.query(`CREATE DATABASE ${client.escapeIdentifier(name)} WITH TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`);
      if (!found.rowCount) await createDatabase(database);
      const encoding = await client.query('SELECT pg_encoding_to_char(encoding) AS encoding FROM pg_database WHERE datname = $1', [database]);
      if (encoding.rows[0].encoding !== 'UTF8') throw new Error('O banco existente não está em UTF8. Faça migração lógica para um banco UTF8; os dados não foram alterados.');
      const testDatabase = `${database}_test`;
      if (testDatabase.length <= 63) {
        const test = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [testDatabase]);
        if (!test.rowCount) await createDatabase(testDatabase);
      }
    } finally { await client.end(); }
    console.log(`PostgreSQL de desenvolvimento em 127.0.0.1:${port}. Mantenha este terminal aberto. Ctrl+C encerra sem apagar os dados.`);
  } catch (error) { await pg.stop(); throw error; }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Falha no banco local.'); process.exitCode = 1; });
