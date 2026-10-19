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
    for (let i = 2; i <= 5; i++) {
      await db.$executeRaw`INSERT INTO "questions" ("id", "statement", "options", "correctKey", "area", "subject") VALUES (${`legacy-question-${i}`}, 'Original statement', '[]'::jsonb, 'A', 'MATEMATICA', 'Álgebra')`;
      await db.$executeRaw`INSERT INTO "simulado_items" ("id", "simuladoId", "questionId", "order") VALUES (${`legacy-item-${i}`}, 'legacy-simulado', ${`legacy-question-${i}`}, ${i})`;
    }
    cli(['migrate', 'resolve', '--applied', '20260929023921_init']);
    cli(['db', 'execute', '--file', 'prisma/migrations/20261008000000_mvp_sessions_and_snapshots/migration.sql', '--url', isolatedUrl.href]);
    cli(['migrate', 'resolve', '--applied', '20261008000000_mvp_sessions_and_snapshots']);
    await db.$executeRaw`INSERT INTO "simulado_attempts" ("id", "simuladoId", "status", "startedAt", "expiresAt", "finishedAt", "answeredCount", "correctCount", "xpEarned")
      VALUES ('historical-attempt', 'legacy-simulado', 'FINISHED', '2026-10-17 02:00:00', '2026-10-17 02:30:00', '2026-10-17 02:10:00', 5, 5, 15)`;
    await db.$executeRaw`INSERT INTO "simulado_answers" ("attemptId", "itemId", "simuladoId", "selectedKey", "isCorrect") VALUES ('historical-attempt', 'legacy-item', 'legacy-simulado', 'A', true)`;
    for (let i = 2; i <= 5; i++) await db.$executeRaw`INSERT INTO "simulado_answers" ("attemptId", "itemId", "simuladoId", "selectedKey", "isCorrect") VALUES ('historical-attempt', ${`legacy-item-${i}`}, 'legacy-simulado', 'A', true)`;
    cli(['migrate', 'deploy']);
    const user = await db.user.findUniqueOrThrow({ where: { id: 'legacy-user' } }); assert.equal(user.xp, 17); assert.equal(user.name, 'Original');
    const q = await db.question.findUniqueOrThrow({ where: { id: 'legacy-question' } }); assert.equal(q.statement, 'Original statement'); assert.equal(q.subject, 'Álgebra'); assert.equal(q.isAvailable, false);
    const item = await db.simuladoItem.findUniqueOrThrow({ where: { id: 'legacy-item' } }); assert.equal(item.selectedKey, 'A'); assert.equal(item.isCorrect, true); assert.equal(item.snapshot, null);
    const event = await db.xpEvent.findFirstOrThrow(); assert.equal(event.amount, 15); assert.equal(event.kind, 'LEGACY'); assert.equal(event.day, '2026-10-16');
    assert.equal((await db.simuladoAttempt.findUniqueOrThrow({ where: { id: 'historical-attempt' } })).xpRuleVersion, 1);
    const activity = await db.learningActivity.findFirstOrThrow({ where: { questionId: 'legacy-question' } }); assert.equal(activity.isCorrect, true); assert.equal(activity.questionOrder, 1);
    const { backfillXp } = require('../dist/modules/xp'); await backfillXp(db, 'legacy-user'); await backfillXp(db, 'legacy-user');
    assert.equal(await db.xpEvent.count(), 1); assert.equal(await db.learningActivity.count(), 5);
    const daily = await db.dailyStudy.findFirstOrThrow(); assert.equal(daily.answeredCount, 5); assert.equal(daily.correctCount, 5); assert.equal(daily.qualifiedAt.toISOString(), '2026-10-17T02:10:00.000Z');
    assert.equal(await db.studyReward.count(), 0, 'migration recognizes historical study without awarding new rewards or XP');
  } finally {
    await db.$disconnect(); await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await admin.$disconnect();
  }
});
