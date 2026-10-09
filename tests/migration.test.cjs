const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const url = process.env.TEST_DATABASE_URL;

test('additive migration preserves an existing initial-schema dataset', { skip: !url, timeout: 60000 }, async () => {
  assert.ok(new URL(url).pathname.endsWith('_test'));
  const schema = `migration_${randomUUID().replaceAll('-', '')}`;
  const admin = new PrismaClient({ datasources: { db: { url } } });
  const isolatedUrl = new URL(url); isolatedUrl.searchParams.set('schema', schema);
  const db = new PrismaClient({ datasources: { db: { url: isolatedUrl.href } } });
  function cli(args) {
    const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), ...args], {
      env: { ...process.env, DATABASE_URL: isolatedUrl.href }, encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  }
  try {
    // Identifier is generated locally from a UUID, never from external input.
    await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    cli(['db', 'execute', '--file', 'prisma/migrations/20260929023921_init/migration.sql', '--url', isolatedUrl.href]);
    await db.$executeRaw`INSERT INTO "users" ("id", "name", "email", "passwordHash", "updatedAt", "xp") VALUES ('legacy-user', 'Original', 'legacy@example.com', 'legacy-hash', NOW(), 17)`;
    await db.$executeRaw`INSERT INTO "questions" ("id", "statement", "options", "correctKey", "area", "subject") VALUES ('legacy-question', 'Original statement', '[]'::jsonb, 'A', 'MATEMATICA', 'Álgebra')`;
    await db.$executeRaw`INSERT INTO "simulados" ("id", "title", "userId") VALUES ('legacy-simulado', 'Original simulado', 'legacy-user')`;
    await db.$executeRaw`INSERT INTO "simulado_items" ("id", "simuladoId", "questionId", "order", "selectedKey", "isCorrect") VALUES ('legacy-item', 'legacy-simulado', 'legacy-question', 1, 'A', true)`;
    cli(['migrate', 'resolve', '--applied', '20260929023921_init']);
    cli(['migrate', 'deploy']);
    const user = await db.user.findUniqueOrThrow({ where: { id: 'legacy-user' } }); assert.equal(user.xp, 17); assert.equal(user.name, 'Original');
    const q = await db.question.findUniqueOrThrow({ where: { id: 'legacy-question' } }); assert.equal(q.statement, 'Original statement'); assert.equal(q.subject, 'Álgebra'); assert.equal(q.isAvailable, false);
    const item = await db.simuladoItem.findUniqueOrThrow({ where: { id: 'legacy-item' } }); assert.equal(item.selectedKey, 'A'); assert.equal(item.isCorrect, true); assert.equal(item.snapshot, null);
  } finally {
    await db.$disconnect(); await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await admin.$disconnect();
  }
});
