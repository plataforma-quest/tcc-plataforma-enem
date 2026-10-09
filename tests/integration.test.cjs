const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../dist/app');
const bcrypt = require('bcryptjs');
const url = process.env.TEST_DATABASE_URL;

test('MVP HTTP flow with real PostgreSQL', { skip: !url, timeout: 90000 }, async t => {
  assert.ok(new URL(url).pathname.endsWith('_test'), 'Use only a dedicated *_test database');
  const db = new PrismaClient({ datasources: { db: { url } } });
  const config = { databaseUrl: url, production: false, port: 3333, origin: 'http://localhost:3333', sessionDays: 7, mediaDir: path.resolve('storage/media') };
  const server = createApp(db, config).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const suffix = randomUUID(); const users = [], questionIds = [], simuladoIds = [];
  const first = { cookie: '', csrf: '' }, second = { cookie: '', csrf: '' };
  let simulado, attempt;
  async function call(client, endpoint, method = 'GET', body, extra = {}) {
    const headers = { ...(client?.cookie ? { Cookie: client.cookie } : {}), ...extra };
    if (method !== 'GET') { headers['Content-Type'] = 'application/json'; if (client?.csrf && !('X-CSRF-Token' in extra)) headers['X-CSRF-Token'] = client.csrf; }
    const r = await fetch(base + endpoint, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = r.status === 204 ? null : await r.json();
    const cookie = r.headers.get('set-cookie');
    if (cookie && client) client.cookie = cookie.split(';')[0];
    if (data?.csrfToken && client) client.csrf = data.csrfToken;
    return { status: r.status, data, headers: r.headers };
  }
  t.after(async () => {
    server.close(); await once(server, 'close');
    await db.simuladoAnswer.deleteMany({ where: { simuladoId: { in: simuladoIds } } });
    await db.simuladoAttempt.deleteMany({ where: { simuladoId: { in: simuladoIds } } });
    await db.simuladoItem.deleteMany({ where: { simuladoId: { in: simuladoIds } } });
    await db.simulado.deleteMany({ where: { id: { in: simuladoIds } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    await db.question.deleteMany({ where: { id: { in: questionIds } } });
    await db.$disconnect();
  });
  for (let i = 0; i < 3; i++) {
    const content = { title: `Fixture ${i}`, context: 'Enunciado original π ≠ 🧠', introduction: 'Selecione uma alternativa', files: [],
      alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: `Opção ${letter}`, file: null })) };
    const q = await db.question.create({ data: { statement: content.context, options: content.alternatives, content,
      correctKey: 'B', area: 'MATEMATICA', year: 2020, provider: 'enem-dev', examKey: 'enem', language: 'none',
      externalKey: `fixture:${suffix}:${i}`, externalIndex: i + 1, isAvailable: true } });
    questionIds.push(q.id);
  }
  await t.test('health and security headers', async () => {
    const r = await fetch(base.replace('/api/v1', '/health'));
    assert.equal(r.status, 200); assert.deepEqual(await r.json(), { status: 'ok', database: 'connected' });
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.ok(r.headers.get('content-security-policy'));
  });
  await t.test('registration normalizes email, hashes passwords and sets HttpOnly cookie', async () => {
    for (const [client, index] of [[first, 1], [second, 2]]) {
      const r = await call(client, '/auth/register', 'POST', { name: `Aluno ${index}`, email: `ALUNO${index}-${suffix}@EXAMPLE.COM`, password: 'senha-segura-123' });
      assert.equal(r.status, 201); users.push(r.data.user.id); assert.ok(r.headers.get('set-cookie').includes('HttpOnly'));
      assert.ok(r.headers.get('set-cookie').includes('SameSite=Lax'));
      const user = await db.user.findUniqueOrThrow({ where: { id: r.data.user.id } });
      assert.equal(user.email, `aluno${index}-${suffix}@example.com`);
      assert.notEqual(user.passwordHash, 'senha-segura-123'); assert.ok(await bcrypt.compare('senha-segura-123', user.passwordHash));
      assert.equal(JSON.stringify(r.data).includes('passwordHash'), false);
      const stored = await db.session.findFirstOrThrow({ where: { userId: user.id } });
      assert.notEqual(stored.tokenHash, client.cookie.split('=')[1]);
    }
  });
  await t.test('private routes, CSRF, origin and malformed input', async () => {
    assert.equal((await call(null, '/users/me')).status, 401);
    assert.equal((await call(first, '/users/me', 'PATCH', { name: 'Novo nome' }, { 'X-CSRF-Token': '' })).status, 403);
    assert.equal((await call(first, '/users/me', 'PATCH', { name: 'Novo nome' }, { Origin: 'https://attacker.example' })).status, 403);
    assert.equal((await call(first, '/users/me', 'PATCH', { name: 'Novo nome', role: 'ADMIN' })).status, 400);
    assert.equal((await call(first, '/questions?year=2020&page=-1')).status, 400);
    const r = await call(first, '/users/me', 'PATCH', { name: '<img src=x onerror=alert(1)>' }); assert.equal(r.status, 200);
  });
  await t.test('login errors, duplicate email and expired sessions', async () => {
    assert.equal((await call(null, '/auth/login', 'POST', { email: `aluno1-${suffix}@example.com`, password: 'wrong-password' })).status, 401);
    assert.equal((await call(null, '/auth/register', 'POST', { name: 'Duplicado', email: `aluno1-${suffix}@example.com`, password: 'senha-segura-123' })).status, 409);
    assert.equal((await call(second, '/auth/session')).status, 200);
    await db.session.updateMany({ where: { userId: users[1] }, data: { expiresAt: new Date(0) } });
    assert.equal((await call(second, '/auth/session')).status, 401);
    assert.equal((await call(second, '/auth/login', 'POST', { email: `aluno2-${suffix}@example.com`, password: 'senha-segura-123' })).status, 200);
  });
  await t.test('catalog pagination and answer-key redaction', async () => {
    const r = await call(first, '/questions?year=2020&area=MATEMATICA&pageSize=2'); assert.equal(r.status, 200);
    assert.ok(r.data.total >= 3); assert.equal(r.data.questions.length, 2);
    assert.equal(JSON.stringify(r.data).includes('correctKey'), false); assert.equal(JSON.stringify(r.data).includes('isCorrect'), false);
    const detail = await call(first, `/questions/${questionIds[0]}`); assert.equal(detail.status, 200);
    assert.equal(JSON.stringify(detail.data).includes('correctKey'), false);
  });
  await t.test('create and start with unique immutable items; no result before finish', async () => {
    const input = { year: 2020, areas: ['MATEMATICA'], language: 'none', questionCount: 3, durationMin: 10 };
    assert.equal((await call(first, '/simulados', 'POST', { ...input, areas: ['HUMANAS'], questionCount: 50 })).status, 422);
    const r = await call(first, '/simulados', 'POST', input); assert.equal(r.status, 201); simulado = r.data; simuladoIds.push(simulado.id);
    const start = await call(first, `/simulados/${simulado.id}/attempts`, 'POST', {}); assert.equal(start.status, 201); attempt = start.data;
    assert.equal(attempt.items.length, 3); assert.equal(new Set(attempt.items.map(i => i.id)).size, 3);
    assert.equal(JSON.stringify(attempt).includes('correctKey'), false);
    assert.equal((await call(first, `/attempts/${attempt.id}/result`)).status, 409);
    assert.equal((await call(first, `/simulados/${simulado.id}/attempts`, 'POST', {})).status, 409);
  });
  await t.test('ownership isolation for reading, answering, starting and finishing', async () => {
    for (const [endpoint, method, body] of [
      [`/simulados/${simulado.id}`, 'GET'], [`/simulados/${simulado.id}/attempts`, 'POST', {}],
      [`/attempts/${attempt.id}`, 'GET'], [`/attempts/${attempt.id}/finish`, 'POST', {}],
      [`/attempts/${attempt.id}/answers/${attempt.items[0].id}`, 'PUT', { selectedKey: 'B' }],
    ]) assert.equal((await call(second, endpoint, method, body)).status, 404);
  });
  await t.test('answer validation, autosave and clearing', async () => {
    const endpoint = `/attempts/${attempt.id}/answers/${attempt.items[0].id}`;
    assert.equal((await call(first, endpoint, 'PUT', { selectedKey: 'Z' })).status, 400);
    assert.equal((await call(first, `/attempts/${attempt.id}/answers/${randomUUID()}`, 'PUT', { selectedKey: 'B' })).status, 404);
    assert.equal((await call(first, endpoint, 'PUT', { selectedKey: 'B' })).status, 200);
    assert.equal((await call(first, '/attempts/' + attempt.id)).data.items[0].selectedKey, 'B');
    assert.equal((await call(first, endpoint, 'PUT', { selectedKey: null })).status, 200);
    assert.equal((await call(first, '/attempts/' + attempt.id)).data.items[0].selectedKey, null);
    await call(first, endpoint, 'PUT', { selectedKey: 'B' });
    await call(first, `/attempts/${attempt.id}/answers/${attempt.items[1].id}`, 'PUT', { selectedKey: 'A' });
  });
  await t.test('foreign keys reject answers to items of a different simulado', async () => {
    const r = await call(first, '/simulados', 'POST', { year: 2020, areas: ['MATEMATICA'], language: 'none', questionCount: 1, durationMin: 1 });
    simuladoIds.push(r.data.id); const other = await call(first, `/simulados/${r.data.id}/attempts`, 'POST', {});
    await assert.rejects(db.simuladoAnswer.create({ data: { attemptId: attempt.id, itemId: other.data.items[0].id, simuladoId: simulado.id, selectedKey: 'B' } }), e => e.code === 'P2003');
  });
  await t.test('catalog edits do not alter history; simultaneous finishes award XP once', async () => {
    for (const id of questionIds) await db.question.update({ where: { id }, data: { correctKey: 'E', content: {
      title: 'Alterada', context: 'Outro enunciado', introduction: null, files: [], alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: letter, file: null })),
    }, isAvailable: false } });
    const results = await Promise.all(Array.from({ length: 5 }, () => call(first, `/attempts/${attempt.id}/finish`, 'POST', {})));
    for (const r of results) {
      assert.equal(r.status, 200); assert.equal(r.data.correctCount, 1); assert.equal(r.data.wrongCount, 1);
      assert.equal(r.data.unansweredCount, 1); assert.equal(r.data.xpEarned, 4); assert.equal(r.data.items[0].correctKey, 'B');
      assert.equal(r.data.items[0].content.context, 'Enunciado original π ≠ 🧠');
    }
    assert.equal((await call(first, `/attempts/${attempt.id}/answers/${attempt.items[0].id}`, 'PUT', { selectedKey: 'E' })).status, 409);
    assert.equal((await call(first, '/users/me/xp')).data.xp, 4);
  });
  await t.test('expiry commits auto-finalization even when the late save is rejected', async () => {
    const expiring = await db.simuladoAttempt.findUniqueOrThrow({ where: { simuladoId: simuladoIds[1] } });
    await db.simuladoAttempt.update({ where: { id: expiring.id }, data: { startedAt: new Date(Date.now() - 120000), expiresAt: new Date(Date.now() - 60000) } });
    const item = await db.simuladoItem.findFirstOrThrow({ where: { simuladoId: simuladoIds[1] } });
    assert.equal((await call(first, `/attempts/${expiring.id}/answers/${item.id}`, 'PUT', { selectedKey: 'B' })).status, 409);
    const result = await call(first, `/attempts/${expiring.id}/result`);
    assert.equal(result.status, 200); assert.equal(result.data.status, 'FINISHED'); assert.equal(result.data.answeredCount, 0); assert.equal(result.data.xpEarned, 0);
  });
  await t.test('statistics, history and public ranking contain consistent totals without emails', async () => {
    const stats = await call(first, '/users/me/stats'); assert.equal(stats.data.answeredCount, 2); assert.equal(stats.data.correctCount, 1);
    assert.equal(stats.data.accuracy, 50); assert.equal(stats.data.completedSimulados, 2); assert.equal(stats.data.xp, 4);
    const history = await call(first, '/users/me/history'); assert.equal(history.data.total, 2);
    assert.equal((await call(second, '/users/me/history')).data.total, 0);
    const rank = await call(null, '/ranking'); assert.equal(rank.status, 200);
    assert.equal(JSON.stringify(rank.data).includes('@example.com'), false); assert.ok(rank.data.ranking.some(r => r.xp === 4));
  });
  await t.test('save versus finish race produces a result consistent with the accepted answer', async () => {
    await db.question.updateMany({ where: { id: { in: questionIds } }, data: { isAvailable: true } });
    const created = await call(first, '/simulados', 'POST', { year: 2020, areas: ['MATEMATICA'], language: 'none', questionCount: 1, durationMin: 5 });
    assert.equal(created.status, 201); simuladoIds.push(created.data.id);
    const start = await call(first, `/simulados/${created.data.id}/attempts`, 'POST', {});
    const id = start.data.id, itemId = start.data.items[0].id;
    const [save, finish] = await Promise.all([
      call(first, `/attempts/${id}/answers/${itemId}`, 'PUT', { selectedKey: 'E' }),
      call(first, `/attempts/${id}/finish`, 'POST', {}),
    ]);
    assert.ok([200, 409].includes(save.status)); assert.equal(finish.status, 200);
    assert.equal(finish.data.answeredCount, save.status === 200 ? 1 : 0);
    assert.equal(finish.data.correctCount, save.status === 200 ? 1 : 0);
    assert.equal(finish.data.xpEarned, save.status === 200 ? 3 : 0);
    assert.equal((await call(first, `/attempts/${id}/finish`, 'POST', {})).data.xpEarned, finish.data.xpEarned);
    assert.equal((await call(first, '/users/me/xp')).data.xp, 4 + finish.data.xpEarned);
  });
  await t.test('logout revokes the old cookie server-side and login rate limiting is enforced', async () => {
    const oldCookie = first.cookie;
    assert.equal((await call(first, '/auth/logout', 'POST', {})).status, 204);
    assert.equal((await call({ cookie: oldCookie }, '/users/me')).status, 401);
    let limited;
    for (let i = 0; i < 11; i++) limited = await call(null, '/auth/login', 'POST', { email: 'unknown@example.com', password: 'wrong-password' });
    assert.equal(limited.status, 429); assert.ok(limited.headers.get('retry-after'));
  });
});
