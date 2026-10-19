const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../dist/app');
const { studyDay, weekStart, splitStudyInterval } = require('../dist/lib/study-time');

test('study days use Sao Paulo calendar boundaries, Monday weeks and real midnight including DST', () => {
  assert.equal(studyDay(new Date('2026-10-19T02:59:59Z')), '2026-10-18');
  assert.equal(studyDay(new Date('2026-10-19T03:00:00Z')), '2026-10-19');
  assert.equal(weekStart('2026-10-18'), '2026-10-12'); assert.equal(weekStart('2026-10-19'), '2026-10-19');
  assert.deepEqual(splitStudyInterval(new Date('2026-10-19T02:59:50Z'), new Date('2026-10-19T03:00:05Z')), [{ day: '2026-10-18', milliseconds: 10000 }, { day: '2026-10-19', milliseconds: 5000 }]);
  assert.deepEqual(splitStudyInterval(new Date('2018-11-04T02:59:50Z'), new Date('2018-11-04T03:00:10Z')), [{ day: '2018-11-03', milliseconds: 10000 }, { day: '2018-11-04', milliseconds: 10000 }]);
});

test('focus sessions enforce confirmed time, ownership, idempotency, recovery and XP caps', { skip: !process.env.TEST_DATABASE_URL, timeout: 60000 }, async t => {
  const url = process.env.TEST_DATABASE_URL; assert.ok(new URL(url).pathname.endsWith('_test'));
  const db = new PrismaClient({ datasources: { db: { url } } }); let now = new Date('2026-10-18T15:00:00Z');
  const config = { databaseUrl: url, production: false, origin: 'http://localhost:3333', port: 3333, sessionDays: 7, mediaDir: path.resolve('storage/media') };
  const server = createApp(db, config, { now: () => new Date(now) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`, users = [];
  async function client() {
    const user = await db.user.create({ data: { name: 'Foco', email: `${randomUUID()}@example.com`, passwordHash: 'unused' } }); users.push(user.id);
    const token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex');
    await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), csrfToken: csrf, expiresAt: new Date(Date.now() + 600000) } });
    return { id: user.id, cookie: `enem_session=${token}`, csrf, tab: randomUUID() };
  }
  async function call(c, endpoint, method = 'GET', body, extra = {}) {
    const r = await fetch(base + endpoint, { method, headers: { ...(c ? { Cookie: c.cookie, 'X-CSRF-Token': c.csrf } : {}), ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, data: await r.json() };
  }
  const a = await client(), b = await client(); let s;
  const advance = ms => { now = new Date(now.getTime() + ms); };
  const control = (c, session, extra = {}) => ({ clientId: c.tab, revision: session.revision, requestId: randomUUID(), ...extra });
  async function action(c, name, input) { const result = await call(c, `/study-sessions/${s.id}/${name}`, 'POST', input || control(c, s)); assert.equal(result.status, 200, JSON.stringify(result.data)); s = result.data.session; return result; }
  t.after(async () => { server.close(); await once(server, 'close'); await db.user.deleteMany({ where: { id: { in: users } } }); await db.$disconnect(); });
  await t.test('strict input, CSRF, origin and a single open session across concurrent starts', async () => {
    const input = { clientId: a.tab, createKey: randomUUID(), durationMin: 5 };
    assert.equal((await call(null, '/study-sessions/current')).status, 401);
    assert.equal((await call(a, '/study-sessions', 'POST', input, { 'X-CSRF-Token': '' })).status, 403);
    assert.equal((await call(a, '/study-sessions', 'POST', input, { Origin: 'https://attacker.example' })).status, 403);
    assert.equal((await call(a, '/study-sessions', 'POST', { ...input, confirmedMs: 900000 })).status, 400);
    assert.equal((await call(a, '/study-sessions', 'POST', { ...input, durationMin: 4 })).status, 400);
    const starts = await Promise.all([call(a, '/study-sessions', 'POST', input), call(a, '/study-sessions', 'POST', { ...input, createKey: randomUUID() })]);
    assert.deepEqual(starts.map(r => r.status).sort(), [201,409]); s = starts.find(r => r.status === 201).data.session;
    assert.equal(s.confirmedMs, 0);
    assert.equal((await call(b, `/study-sessions/${s.id}/finish`, 'POST', control(b, s))).status, 404);
  });
  await t.test('duplicate and conflicting heartbeats never credit twice; pause excludes elapsed time', async () => {
    advance(15000); const request = control(a, s); await action(a, 'heartbeat', request); assert.equal(s.confirmedMs, 15000);
    advance(5000); await action(a, 'heartbeat', request); assert.equal(s.confirmedMs, 15000);
    const results = await Promise.all([call(a, `/study-sessions/${s.id}/heartbeat`, 'POST', control(a, s)), call(a, `/study-sessions/${s.id}/heartbeat`, 'POST', control(a, s))]);
    assert.deepEqual(results.map(r => r.status).sort(), [200,409]); s = results.find(r => r.status === 200).data.session; assert.equal(s.confirmedMs, 20000);
    await action(a, 'pause'); advance(7200000); await action(a, 'resume'); assert.equal(s.confirmedMs, 20000);
    advance(15000); await action(a, 'heartbeat'); assert.equal(s.confirmedMs, 35000);
    advance(5000); await action(a, 'resume'); assert.equal(s.confirmedMs, 35000, 'explicit recovery drops the unconfirmed interval, even after a short outage');
  });
  await t.test('outage and abandoned sessions pause without backdated credit; another tab invalidates the controller', async () => {
    advance(31000); s = (await call(a, '/study-sessions/current')).data.session; assert.equal(s.status, 'PAUSED'); assert.equal(s.confirmedMs, 35000);
    await action(a, 'resume'); const old = { ...s }; const other = { ...a, tab: randomUUID() }; advance(5000);
    await action(other, 'resume'); assert.equal(s.confirmedMs, 35000);
    assert.equal((await call(a, `/study-sessions/${s.id}/heartbeat`, 'POST', control(a, old))).status, 409);
    advance(15000); await action(other, 'heartbeat'); assert.equal(s.confirmedMs, 50000);
    advance(600000); s = (await call(other, '/study-sessions/current')).data.session; assert.equal(s.status, 'PAUSED'); assert.equal(s.confirmedMs, 50000);
    await action(other, 'finish'); assert.equal(s.xpEarned, 0); const before = { ...s }; await action(other, 'finish'); assert.deepEqual(s, before);
    await action(a, 'restart', control(a, s, { createKey: randomUUID() })); assert.equal(s.confirmedMs, 0);
    assert.equal((await db.studySession.findUniqueOrThrow({ where: { id: before.id } })).status, 'FINISHED'); await action(a, 'finish');
  });
  await t.test('confirmed intervals split at midnight and summaries use the Monday-based week', async () => {
    now = new Date('2026-10-19T02:59:50Z');
    s = (await call(a, '/study-sessions', 'POST', { clientId: a.tab, createKey: randomUUID(), durationMin: 5 })).data.session;
    advance(15000); await action(a, 'heartbeat'); await action(a, 'finish');
    const sunday = await db.learningActivity.findFirstOrThrow({ where: { sessionId: s.id, day: '2026-10-18' } }); assert.equal(sunday.durationMs, 10000); assert.equal(studyDay(sunday.occurredAt), sunday.day);
    const summary = await call(a, '/users/me/study-summary'); assert.equal(summary.data.todayMs, 5000); assert.equal(summary.data.weekMs, 5000); assert.equal(summary.data.weekStart, '2026-10-19');
  });
  await t.test('continuous heartbeats still require attention confirmation after ten minutes', async () => {
    s = (await call(a, '/study-sessions', 'POST', { clientId: a.tab, createKey: randomUUID(), durationMin: 25 })).data.session;
    for (let tick = 0; tick < 39; tick++) { advance(15000); await action(a, 'heartbeat'); }
    assert.equal(s.confirmedMs, 585000);
    advance(15000); await action(a, 'heartbeat'); assert.equal(s.status, 'PAUSED'); assert.equal(s.confirmedMs, 585000);
    await action(a, 'resume'); advance(15000); await action(a, 'heartbeat'); assert.equal(s.confirmedMs, 600000);
    const goal = await db.studyReward.findUniqueOrThrow({ where: { userId_code_period: { userId: a.id, code: 'DAILY_GOAL', period: studyDay(now) } } });
    assert.ok(goal.completedAt, 'a confirmed heartbeat persists the daily goal without opening the journey');
    await action(a, 'finish'); assert.equal(s.xpEarned, 2);
  });
  await t.test('completion grants time XP once and the daily cap survives restarting and concurrent finishes', async () => {
    s = (await call(b, '/study-sessions', 'POST', { clientId: b.tab, createKey: randomUUID(), durationMin: 120 })).data.session;
    advance(7185000);
    // Seed already-confirmed intervals so the real daily limit can be tested without 480 HTTP ticks.
    const day = studyDay(now), from = new Date(now.getTime() - 7185000);
    await db.studySession.update({ where: { id: s.id }, data: { confirmedMs: 7185000, lastHeartbeatAt: now, attentionDueAt: new Date(now.getTime() + 600000) } });
    await db.studyInterval.updateMany({ where: { sessionId: s.id }, data: { confirmedUntilAt: now } });
    await db.dailyStudy.create({ data: { userId: b.id, day, focusMs: 7185000 } });
    await db.learningActivity.create({ data: { userId: b.id, sourceKey: `focus:${s.id}:${day}`, kind: 'FOCUS', sessionId: s.id, day, occurredAt: now, durationMs: now.getTime() - from.getTime() } });
    advance(15000); await action(b, 'heartbeat'); assert.equal(s.status, 'FINISHED'); assert.equal(s.xpEarned, 24);
    const results = await Promise.all([call(b, `/study-sessions/${s.id}/finish`, 'POST', control(b, s)), call(b, `/study-sessions/${s.id}/finish`, 'POST', control(b, s))]);
    assert.ok(results.every(r => r.status === 200 && r.data.session.xpEarned === 24));
    await action(b, 'restart', control(b, s, { createKey: randomUUID() }));
    for (let i = 0; i < 20; i++) { advance(15000); await action(b, 'heartbeat'); }
    await action(b, 'finish'); assert.equal(s.xpEarned, 0);
    assert.equal((await db.xpEvent.aggregate({ where: { userId: b.id }, _sum: { amount: true } }))._sum.amount, 24);
    const xp = await call(b, '/users/me/xp'); assert.equal(xp.data.xp, 24);
    const ledger = await call(b, '/users/me/xp-events?pageSize=5'); assert.equal(ledger.data.total, 24); assert.equal(ledger.data.events.length, 5);
    assert.equal((await call(b, '/study-sessions?pageSize=1')).data.sessions.length, 1);
    assert.equal((await call(a, '/users/me/study-summary?days=100')).status, 400);
  });
});
