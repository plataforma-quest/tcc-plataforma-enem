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
  await t.test('exam presets enforce historical days, 45 per area, language and official order', async () => {
    const areas = ['LINGUAGENS', 'HUMANAS', 'NATUREZA', 'MATEMATICA'];
    const content = { title: 'Questão de prova completa', context: 'Enunciado', introduction: null, files: [],
      alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: letter, file: null })) };
    const rows = [];
    for (const year of [2016, 2017]) for (const [areaIndex, area] of areas.entries()) for (let index = 1; index <= 45; index++) {
      rows.push({ id: randomUUID(), year, area, externalIndex: areaIndex * 45 + index, language: area === 'LINGUAGENS' && index <= 5 ? 'ingles' : 'none',
        provider: 'enem-dev', externalKey: `preset:${suffix}:${year}:${area}:${index}`, content, statement: 'Enunciado', options: content.alternatives, correctKey: 'B', isAvailable: true });
    }
    await db.question.createMany({ data: rows }); questionIds.push(...rows.map(q => q.id));
    for (const [year, preset, expected] of [[2016, 'day1', ['HUMANAS', 'NATUREZA']], [2016, 'day2', ['LINGUAGENS', 'MATEMATICA']],
      [2017, 'day1', ['LINGUAGENS', 'HUMANAS']], [2017, 'day2', ['NATUREZA', 'MATEMATICA']], [2017, 'linguagens45', ['LINGUAGENS']], [2017, 'matematica45', ['MATEMATICA']]]) {
      const created = await call(first, '/simulados', 'POST', { year, preset, language: 'ingles', areas: ['MATEMATICA'], questionCount: 1, durationMin: 1, orderMode: 'official' });
      assert.equal(created.status, 201); simuladoIds.push(created.data.id);
      assert.deepEqual(created.data.filters.areas, expected); assert.equal(created.data.filters.questionCount, expected.length * 45);
      const started = await call(first, `/simulados/${created.data.id}/attempts`, 'POST', {});
      assert.equal(started.status, 201); assert.equal(started.data.items.length, expected.length * 45);
      for (const area of expected) assert.equal(started.data.items.filter(item => item.area === area).length, 45);
      assert.equal(new Set(started.data.items.map(item => item.externalKey)).size, started.data.items.length);
      const indices = started.data.items.map(item => Number(item.externalKey.split(':').at(-1)) + areas.indexOf(item.area) * 45);
      assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
      assert.equal(JSON.stringify(started.data).includes('correctKey'), false);
    }
    assert.equal((await call(first, '/simulados', 'POST', { year: 2017, preset: 'day1', areas: ['HUMANAS'], questionCount: 1, durationMin: 1 })).data.error.code, 'language_required');
    const query = await call(first, '/questions?year=2016&day=1&pageSize=50');
    assert.equal(query.status, 200); assert.equal(query.data.total, 90); assert.ok(query.data.questions.every(q => ['HUMANAS','NATUREZA'].includes(q.area)));
    const multi = await call(first, '/questions?year=2017&areas=HUMANAS,MATEMATICA');
    assert.equal(multi.data.total, 90); assert.ok(multi.data.questions.every(q => ['HUMANAS','MATEMATICA'].includes(q.area)));
    assert.equal((await call(first, '/questions?year=2017&day=1&area=MATEMATICA')).status, 400);
    assert.equal((await call(first, '/questions?year=2017&day=3')).status, 400);
    assert.equal((await call(first, '/questions?year=2017&areas=INVALID')).status, 400);
    // A day with 90 total but an uneven distribution must fail rather than borrow from the other area.
    const removed = rows.filter(q => q.year === 2017 && q.area === 'HUMANAS').at(-1);
    await db.question.update({ where: { id: removed.id }, data: { area: 'LINGUAGENS' } });
    const unavailable = await call(first, '/simulados', 'POST', { year: 2017, preset: 'day1', language: 'ingles', areas: ['HUMANAS'], questionCount: 1, durationMin: 1 });
    assert.equal(unavailable.status, 422); assert.equal(unavailable.data.error.code, 'insufficient_questions');
  });
  await t.test('multi-year filters resolve each historical day and enforce exact coverage and limits', async () => {
    const query = await call(first, '/questions?years=2016,2017&day=1&language=ingles&pageSize=50');
    assert.equal(query.status, 200); assert.equal(query.data.total, 180);
    const availability = await call(first, '/questions/availability?years=2016,2017&day=1&language=ingles&questionCount=9');
    assert.equal(availability.status, 200); assert.equal(availability.data.completeExamAvailable, false);
    assert.equal(availability.data.quotas.length, 3); assert.ok(availability.data.quotas.every(quota => quota.required === 3));
    const created = await call(first, '/simulados', 'POST', { years: [2016,2017], day: 1, language: 'ingles', questionCount: 9, durationMin: 330 });
    assert.equal(created.status, 201); simuladoIds.push(created.data.id);
    const started = await call(first, `/simulados/${created.data.id}/attempts`, 'POST', {});
    assert.equal(started.data.items.length, 9);
    for (const area of ['LINGUAGENS','HUMANAS','NATUREZA']) assert.equal(started.data.items.filter(item => item.area === area).length, 3);
    const official = await call(first, '/simulados', 'POST', { years: [2016,2017], areas: ['MATEMATICA'], questionCount: 90, durationMin: 330, orderMode: 'official' });
    assert.equal(official.status, 201); simuladoIds.push(official.data.id);
    const items = (await call(first, `/simulados/${official.data.id}/attempts`, 'POST', {})).data.items;
    assert.equal(items.length, 90); assert.ok(items.slice(0,45).every(item => item.externalKey.includes(':2017:')));
    const baseInput = { years: [2016,2017], areas: ['MATEMATICA'], questionCount: 1, durationMin: 10 };
    assert.equal((await call(first, '/simulados', 'POST', { ...baseInput, year: 2017 })).status, 400);
    assert.equal((await call(first, '/simulados', 'POST', { ...baseInput, years: [2017,2017] })).status, 400);
    assert.equal((await call(first, '/simulados', 'POST', { ...baseInput, questionCount: 91 })).status, 400);
    assert.equal((await call(first, '/simulados', 'POST', { ...baseInput, durationMin: 331 })).status, 400);
    assert.equal((await call(first, '/simulados', 'POST', { years: [2016,2017], preset: 'day1', language: 'ingles', completeExam: true })).status, 400);
    assert.equal((await call(first, '/questions?year=2016&years=2017')).status, 400);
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
    for (const id of questionIds.slice(0, 3)) await db.question.update({ where: { id }, data: { correctKey: 'E', content: {
      title: 'Alterada', context: 'Outro enunciado', introduction: null, files: [], alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: letter, file: null })),
    }, isAvailable: false } });
    const results = await Promise.all(Array.from({ length: 5 }, () => call(first, `/attempts/${attempt.id}/finish`, 'POST', {})));
    for (const r of results) {
      assert.equal(r.status, 200); assert.equal(r.data.correctCount, 1); assert.equal(r.data.wrongCount, 1);
      assert.equal(r.data.unansweredCount, 1); assert.equal(r.data.xpEarned, 3); assert.equal(r.data.items[0].correctKey, 'B');
      assert.equal(r.data.items[0].content.context, 'Enunciado original π ≠ 🧠');
    }
    assert.equal((await call(first, `/attempts/${attempt.id}/answers/${attempt.items[0].id}`, 'PUT', { selectedKey: 'E' })).status, 409);
    assert.equal((await call(first, '/users/me/xp')).data.xp, 3);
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
    assert.equal(stats.data.accuracy, 50); assert.equal(stats.data.completedSimulados, 2); assert.equal(stats.data.xp, 3);
    const history = await call(first, '/users/me/history'); assert.equal(history.data.total, 2);
    assert.equal((await call(second, '/users/me/history')).data.total, 0);
    await call(first, '/social/me'); await call(first, '/social/me', 'PATCH', { visibility: 'PUBLIC', shareXp: true });
    const rank = await call(null, '/ranking'); assert.equal(rank.status, 200);
    assert.equal(JSON.stringify(rank.data).includes('@example.com'), false); assert.ok(rank.data.ranking.some(r => r.name === '<img src=x onerror=alert(1)>' && r.xp === 3));
  });
  await t.test('save versus finish race produces a result consistent with the accepted answer', async () => {
    await db.question.updateMany({ where: { id: { in: questionIds } }, data: { isAvailable: true } });
    const created = await call(first, '/simulados', 'POST', { year: 2020, areas: ['MATEMATICA'], language: 'none', questionCount: 1, durationMin: 5 });
    assert.equal(created.status, 201); simuladoIds.push(created.data.id);
    const start = await call(first, `/simulados/${created.data.id}/attempts`, 'POST', {});
    const id = start.data.id, itemId = start.data.items[0].id;
    const item = await db.simuladoItem.findUniqueOrThrow({ where: { id: itemId } });
    const previousCorrect = await db.learningActivity.findFirst({ where: { userId: users[0], questionId: item.questionId, isCorrect: true } });
    const [save, finish] = await Promise.all([
      call(first, `/attempts/${id}/answers/${itemId}`, 'PUT', { selectedKey: 'E' }),
      call(first, `/attempts/${id}/finish`, 'POST', {}),
    ]);
    assert.ok([200, 409].includes(save.status)); assert.equal(finish.status, 200);
    assert.equal(finish.data.answeredCount, save.status === 200 ? 1 : 0);
    assert.equal(finish.data.correctCount, save.status === 200 ? 1 : 0);
    assert.equal(finish.data.xpEarned, save.status === 200 && !previousCorrect ? 3 : 0);
    assert.equal((await call(first, `/attempts/${id}/finish`, 'POST', {})).data.xpEarned, finish.data.xpEarned);
    assert.equal((await call(first, '/users/me/xp')).data.xp, 3 + finish.data.xpEarned);
  });
  await t.test('new XP rewards unique correct answers and delayed error review only once across concurrent attempts', async () => {
    const template = await db.simuladoItem.findUniqueOrThrow({ where: { id: attempt.items[0].id } });
    async function ready(questionId, selectedKey = 'B') {
      const sim = await db.simulado.create({ data: { userId: users[1], title: 'XP fixture', filters: {}, durationMin: 5,
        items: { create: { questionId, order: 1, snapshot: template.snapshot, correctKey: 'B', area: 'MATEMATICA', topicIds: ['matematica.porcentagem'] } } } });
      simuladoIds.push(sim.id);
      const start = await call(second, `/simulados/${sim.id}/attempts`, 'POST', {});
      assert.equal(start.status, 201);
      assert.equal((await db.simuladoAttempt.findUniqueOrThrow({ where: { id: start.data.id } })).xpRuleVersion, 2);
      assert.equal((await call(second, `/attempts/${start.data.id}/answers/${start.data.items[0].id}`, 'PUT', { selectedKey })).status, 200);
      return start.data.id;
    }
    const ids = await Promise.all([ready(questionIds[0]), ready(questionIds[0])]);
    const finishes = await Promise.all(ids.map(id => call(second, `/attempts/${id}/finish`, 'POST', {})));
    assert.ok(finishes.every(r => r.status === 200));
    assert.deepEqual(finishes.map(r => r.data.xpEarned).sort(), [0, 3]);
    const wrong = await ready(questionIds[1], 'A');
    assert.equal((await call(second, `/attempts/${wrong}/finish`, 'POST', {})).data.xpEarned, 0);
    const early = await ready(questionIds[1]);
    assert.equal((await call(second, `/attempts/${early}/finish`, 'POST', {})).data.xpEarned, 3);
    await db.learningActivity.updateMany({ where: { attemptId: wrong }, data: { occurredAt: new Date(Date.now() - 25 * 3600000) } });
    const delayed = await ready(questionIds[1]);
    assert.equal((await call(second, `/attempts/${delayed}/finish`, 'POST', {})).data.xpEarned, 1);
    const repeated = await ready(questionIds[1]);
    assert.equal((await call(second, `/attempts/${repeated}/finish`, 'POST', {})).data.xpEarned, 0);
    assert.equal((await call(second, '/users/me/xp')).data.xp, 7);
    assert.equal(await db.xpEvent.count({ where: { userId: users[1] } }), 3);
    const activity = await db.learningActivity.findFirstOrThrow({ where: { attemptId: delayed } });
    assert.deepEqual(activity.topicIds, ['matematica.porcentagem']);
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
