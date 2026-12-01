const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { PrismaClient } = require('@prisma/client');
const { academicRank, achievementProgress, backfillAchievements } = require('../dist/modules/gamification');
const { createApp } = require('../dist/app');
const { importQuestions } = require('../dist/modules/questions/import');
const path = require('node:path');

test('patent boundaries promote exactly once without subdivisions; final rank has a full progress bar', () => {
  for (const [xp, title, remaining] of [[0,'Aprendiz',100], [99,'Aprendiz',1], [100,'Iniciado',200], [299,'Iniciado',1],
    [300,'Estudioso',400], [700,'Pesquisador',800], [1500,'Inventor',1500], [3000,'Especialista',3000], [6000,'Mestre da Academia',4000], [10000,'Luminar',0]]) {
    const rank = academicRank(xp); assert.equal(rank.title, title); assert.equal(rank.xpToNext, remaining);
    assert.ok(rank.progressPercent >= 0 && rank.progressPercent <= 100);
  }
  assert.equal(academicRank(10000).next, null); assert.equal(academicRank(12000).progressPercent, 100);
});

test('medal conditions use total items, minimum sizes, answered attempts and frozen item areas', () => {
  const attempt = (total, answered, correct) => ({ id: randomUUID(), answeredCount: answered, correctCount: correct, startedAt: new Date(), finishedAt: new Date(),
    simulado: { items: Array.from({ length: total }, (_, i) => ({ id: String(i), area: 'MATEMATICA' })) },
    answers: Array.from({ length: answered }, (_, i) => ({ itemId: String(i), selectedKey: 'B', isCorrect: i < correct })) });
  const byCode = history => Object.fromEntries(achievementProgress(history).map(a => [a.code, a]));
  let medals = byCode([attempt(10, 0, 0), attempt(9, 9, 9)]);
  assert.equal(medals.PILTOVER_FIRST.progress, 1); assert.equal(medals.PILTOVER_PERFECT.progress, 0);
  medals = byCode([attempt(10, 8, 8)]); assert.equal(medals.PILTOVER_PRECISION.progress, 1); assert.equal(medals.PILTOVER_PERFECT.progress, 0);
  medals = byCode([attempt(20, 10, 8)]); assert.equal(medals.PILTOVER_PRECISION.progress, 0);
  medals = byCode(Array.from({ length: 5 }, () => attempt(10, 10, 10)));
  for (const code of ['FIRST','ANSWERS','PRECISION','PERFECT','CONTINUITY','MATEMATICA']) assert.ok(medals[`PILTOVER_${code}`].earnedAt);
  assert.equal(medals.PILTOVER_LINGUAGENS.progress, 0);
});

const url = process.env.TEST_DATABASE_URL;
test('academy HTTP, atomic unlocks, concurrent finishes, historical backfill and reimport with real PostgreSQL', { skip: !url, timeout: 90000 }, async t => {
  assert.ok(new URL(url).pathname.endsWith('_test'));
  const db = new PrismaClient({ datasources: { db: { url } } });
  const config = { databaseUrl: url, production: false, port: 3333, origin: 'http://localhost:3333', sessionDays: 7, mediaDir: path.resolve('storage/media') };
  const server = createApp(db, config).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`, suffix = randomUUID(), users = [], questionIds = [], simulados = [];
  const content = { title: 'Questão acadêmica', context: 'Enunciado histórico', introduction: null, files: [], alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: letter, file: null })) };
  async function call(client, endpoint, method = 'GET', body) {
    const headers = { ...(client?.cookie ? { Cookie: client.cookie } : {}), ...(method !== 'GET' ? { 'Content-Type': 'application/json', ...(client?.csrf ? { 'X-CSRF-Token': client.csrf } : {}) } : {}) };
    const response = await fetch(base + endpoint, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
    const data = await response.json(); return { status: response.status, data, cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  async function register() {
    const r = await call(null, '/auth/register', 'POST', { name: 'Estudante da Academia', email: `${randomUUID()}@example.com`, password: 'senha-academica-123' });
    assert.equal(r.status, 201); users.push(r.data.user.id); return { id: r.data.user.id, cookie: r.cookie, csrf: r.data.csrfToken };
  }
  const rows = Array.from({ length: 40 }, (_, i) => ({ id: randomUUID(), statement: content.context, options: content.alternatives, content, correctKey: 'B',
    area: 'MATEMATICA', year: 2088, provider: 'enem-dev', language: 'none', externalIndex: i + 1, externalKey: `academy:${suffix}:${i}`, isAvailable: true }));
  await db.question.createMany({ data: rows }); questionIds.push(...rows.map(q => q.id));
  async function attemptFor(user, count, answered, correct, finished, day = 1) {
    const startedAt = finished ? new Date(Date.UTC(2025, 0, day)) : new Date();
    const simulado = await db.simulado.create({ data: { userId: user.id, title: 'Experimento', durationMin: 10, filters: { years: [2088] },
      items: { create: rows.slice(0, count).map((q, i) => ({ questionId: q.id, order: i + 1, area: q.area, externalKey: q.externalKey, correctKey: 'B', snapshot: content })) } }, include: { items: { orderBy: { order: 'asc' } } } });
    simulados.push(simulado.id);
    const attempt = await db.simuladoAttempt.create({ data: { simuladoId: simulado.id, startedAt, expiresAt: new Date(startedAt.getTime() + 600000),
      ...(finished ? { status: 'FINISHED', finishedAt: new Date(startedAt.getTime() + 2000), answeredCount: answered, correctCount: correct, xpEarned: answered + 2 * correct } : {}) } });
    await db.simuladoAnswer.createMany({ data: simulado.items.slice(0, answered).map((item, i) => ({ attemptId: attempt.id, simuladoId: simulado.id, itemId: item.id, selectedKey: i < correct ? 'B' : 'A', ...(finished ? { isCorrect: i < correct } : {}) })) });
    return attempt;
  }
  t.after(async () => {
    server.close(); await once(server, 'close');
    await db.simuladoAnswer.deleteMany({ where: { simuladoId: { in: simulados } } });
    await db.simuladoAttempt.deleteMany({ where: { simuladoId: { in: simulados } } });
    await db.simuladoItem.deleteMany({ where: { simuladoId: { in: simulados } } });
    await db.simulado.deleteMany({ where: { id: { in: simulados } } });
    await db.user.deleteMany({ where: { id: { in: users } } }); await db.question.deleteMany({ where: { id: { in: questionIds } } }); await db.$disconnect();
  });
  const historical = await register(), student = await register(), concurrent = await register();
  await t.test('profile customization requires session, valid image and earned frames', async () => {
    assert.equal((await call(null, '/users/me/photo')).status, 401);
    assert.equal((await call(student, '/users/me/photo')).status, 404);
    assert.equal((await call(student, '/users/me/photo', 'PUT', { image: 'AAAA' })).status, 400);
    assert.equal((await call(student, '/users/me/frame', 'PUT', { frame: 'orbita' })).status, 403);
    assert.equal((await call(student, '/users/me/frame', 'PUT', { frame: 'base' })).status, 200);
    assert.equal((await call({ cookie: student.cookie }, '/users/me/frame', 'PUT', { frame: 'base' })).status, 403);
  });
  await t.test('public catalog and private access', async () => {
    const catalog = await call(null, '/achievements'); assert.equal(catalog.data.achievements.length, 9); assert.equal(catalog.data.patents.length, 8);
    assert.ok(catalog.data.achievements.every(a => a.xpReward === 0)); assert.equal((await call(null, '/users/me/achievements')).status, 401);
  });
  await t.test('backfill recognizes milestones once with historical unlock dates and ignores legacy XP', async () => {
    await attemptFor(historical, 10, 10, 10, true, 1); await attemptFor(historical, 40, 40, 30, true, 2);
    for (const day of [3,4,5]) await attemptFor(historical, 5, 5, 5, true, day);
    await db.user.update({ where: { id: historical.id }, data: { xp: 999999 } });
    assert.equal((await call(historical, '/users/me/achievements')).data.achievements.filter(a => a.unlocked).length, 0);
    assert.deepEqual(await backfillAchievements(db, historical.id), { users: 1, unlocked: 6 });
    assert.deepEqual(await backfillAchievements(db, historical.id), { users: 1, unlocked: 0 });
    const medals = (await call(historical, '/users/me/achievements')).data.achievements;
    assert.equal(medals.filter(a => a.unlocked).length, 6);
    assert.equal(medals.find(a => a.code === 'PILTOVER_FIRST').unlockedAt, '2025-01-01T00:00:02.000Z');
    assert.equal(medals.find(a => a.code === 'PILTOVER_CONTINUITY').unlockedAt, '2025-01-05T00:00:02.000Z');
    const stats = (await call(historical, '/users/me/stats')).data; assert.equal(stats.xp, 175); assert.equal(stats.patent.title, 'Iniciado');
    assert.equal(stats.patent.xpToNext, 125);
  });
  await t.test('finish crosses a patent boundary and repeating finish never duplicates a distinction or XP', async () => {
    await attemptFor(student, 30, 30, 20, true);
    assert.equal((await call(student, '/users/me/stats')).data.patent.title, 'Aprendiz');
    const active = await attemptFor(student, 10, 10, 10, false);
    const results = await Promise.all(Array.from({ length: 4 }, () => call(student, `/attempts/${active.id}/finish`, 'POST', {})));
    assert.ok(results.every(r => r.status === 200 && r.data.xpEarned === 30));
    const stats = (await call(student, '/users/me/stats')).data; assert.equal(stats.xp, 100); assert.equal(stats.patent.title, 'Iniciado');
    const records = await db.userAchievement.findMany({ where: { userId: student.id } }); assert.equal(records.length, 4);
    assert.equal(new Set(records.map(r => r.achievementId)).size, 4);
  });
  await t.test('different attempts finishing concurrently recognize combined milestones atomically', async () => {
    const a = await attemptFor(concurrent, 25, 25, 25, false), b = await attemptFor(concurrent, 25, 25, 25, false);
    const results = await Promise.all([a,b].map(attempt => call(concurrent, `/attempts/${attempt.id}/finish`, 'POST', {})));
    assert.ok(results.every(r => r.status === 200));
    assert.equal((await call(concurrent, '/users/me/stats')).data.xp, 150);
    assert.equal((await call(concurrent, '/users/me/achievements')).data.achievements.filter(a => a.unlocked).length, 5);
    const ranking = (await call(null, '/ranking')).data; assert.ok(ranking.ranking.every(row => row.patent && !row.email));
  });
  await t.test('reimport keeps IDs and frozen snapshots; inconsistent records are withdrawn without touching history', async () => {
    const externalKey = 'enem-dev:enem:2088:91:none';
    const provider = { listExams: async () => [{ year: 2088, languages: [] }], listQuestionRefs: async () => [{ index: 91, language: null, discipline: 'matematica' }],
      getQuestion: async () => ({ year: 2088, index: 91, language: 'none', externalKey, area: 'MATEMATICA', content, correctKey: 'B', sourceUrl: 'https://api.enem.dev/v1/exams/2088/questions/91' }) };
    const options = { year: 2088, language: 'none', limit: 1, mediaDir: config.mediaDir, archive: async content => content };
    await importQuestions(db, provider, options); const original = await db.question.findUniqueOrThrow({ where: { externalKey } }); questionIds.push(original.id);
    const simulado = await db.simulado.create({ data: { userId: student.id, title: 'Snapshot', filters: {}, items: { create: { questionId: original.id, order: 1, area: original.area, correctKey: original.correctKey, externalKey, snapshot: original.content } } }, include: { items: true } }); simulados.push(simulado.id);
    provider.getQuestion = async () => ({ year: 2088, index: 91, language: 'none', externalKey, area: 'MATEMATICA', content: { ...content, context: 'Enunciado novo' }, correctKey: 'A', sourceUrl: 'https://api.enem.dev' });
    await importQuestions(db, provider, options); assert.equal((await db.question.findUniqueOrThrow({ where: { externalKey } })).id, original.id);
    assert.equal((await db.simuladoItem.findUniqueOrThrow({ where: { id: simulado.items[0].id } })).snapshot.context, 'Enunciado histórico');
    provider.getQuestion = async () => ({ year: 2088, index: 91, language: 'none', externalKey, area: 'HUMANAS', content, correctKey: 'B', sourceUrl: 'https://api.enem.dev' });
    const report = await importQuestions(db, provider, options); assert.equal(report.pendingReview, 1); assert.equal(report.imported, 0);
    assert.equal((await db.question.findUniqueOrThrow({ where: { externalKey } })).isAvailable, false);
    assert.equal((await db.simuladoItem.findUniqueOrThrow({ where: { id: simulado.items[0].id } })).correctKey, 'B');
  });
});
