const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../dist/app');
const { answerMetrics, streakMetrics } = require('../dist/modules/engagement-rules');
const { studyDay, addDays } = require('../dist/lib/study-time');

test('missions use the first answer of each different question and classified disciplines', () => {
  const a = (id, correct, topic = 'matematica.porcentagem') => ({ questionId: id, isCorrect: correct, topicIds: [topic], area: 'HUMANAS' });
  const metrics = answerMetrics([a('1', false), a('1', true, 'historia.era-vargas'), ...['2','3','4','5','6'].map(id => a(id, true)), a('7', true, 'historia.era-vargas')]);
  assert.deepEqual(metrics, { answered: 7, correct: 6, bestRun: 6, subjects: 2, accuracy: 85 });
  assert.equal(answerMetrics([a('1', false), a('1', true)]).correct, 0);
});
test('streaks retain yesterday, break at gaps, exclude protected days from counts and preserve the best', () => {
  const days = ['2026-10-01','2026-10-02','2026-10-03','2026-10-05'];
  assert.equal(streakMetrics(days, [], '2026-10-04').current, 3);
  assert.equal(streakMetrics(days, [], '2026-10-05').current, 1);
  const protectedResult = streakMetrics([...days, '2026-10-05'], ['2026-10-04'], '2026-10-05');
  assert.equal(protectedResult.current, 4); assert.equal(protectedResult.longest, 4);
  assert.equal(streakMetrics(days, ['2026-10-04'], '2026-10-07').current, 0);
  assert.equal(streakMetrics(days, ['2026-10-04'], '2026-10-07').longest, 4);
});

test('engagement integrates authoritative activities, rewards, streaks and limited protection', { skip: !process.env.TEST_DATABASE_URL, timeout: 90000 }, async t => {
  const url = process.env.TEST_DATABASE_URL; assert.ok(new URL(url).pathname.endsWith('_test'));
  const db = new PrismaClient({ datasources: { db: { url } } }); let now = new Date('2026-10-19T15:00:00Z');
  const config = { databaseUrl: url, production: false, origin: 'http://localhost:3333', port: 3333, sessionDays: 7, mediaDir: path.resolve('storage/media') };
  const server = createApp(db, config, { now: () => new Date(now) }).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`, users = [], simIds = [], questions = [];
  const content = { title: 'Questão', context: 'Questão de teste.', introduction: null, files: [], alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: letter, file: null })) };
  async function client() {
    const user = await db.user.create({ data: { name: 'Estudante da Jornada', email: `${randomUUID()}@example.com`, passwordHash: 'unused' } }); users.push(user.id);
    const token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex');
    await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), csrfToken: csrf, expiresAt: new Date(Date.now() + 600000) } });
    return { id: user.id, cookie: `enem_session=${token}`, csrf };
  }
  async function call(c, endpoint = '/engagement', method = 'GET', body, extra = {}) {
    const r = await fetch(base + endpoint, { method, headers: { ...(c ? { Cookie: c.cookie, 'X-CSRF-Token': c.csrf } : {}), ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, data: await r.json() };
  }
  async function view(c) { const r = await call(c); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; }
  async function focus(c, days, ms = 600000) {
    for (const day of days) {
      const id = randomUUID(), at = new Date(`${day}T15:00:00Z`);
      await db.studySession.create({ data: { id, userId: c.id, createKey: randomUUID(), controllerId: randomUUID(), status: 'FINISHED', targetMs: Math.max(ms, 300000), confirmedMs: ms, startedAt: new Date(at.getTime() - ms), finishedAt: at } });
      await db.learningActivity.create({ data: { userId: c.id, sourceKey: `focus:${id}:${day}`, kind: 'FOCUS', sessionId: id, day, occurredAt: at, durationMs: ms } });
      await db.dailyStudy.upsert({ where: { userId_day: { userId: c.id, day } }, create: { userId: c.id, day, focusMs: ms }, update: { focusMs: { increment: ms } } });
    }
  }
  let answerSequence = 0;
  async function answers(c, day, indices, correct = indices.length, draft = false) {
    const at = new Date(new Date(`${day}T15:00:00Z`).getTime() + ++answerSequence), startedAt = draft ? new Date(Date.now() - 60000) : new Date(at.getTime() - 60000);
    const sim = await db.simulado.create({ data: { userId: c.id, title: 'Caderno de teste', durationMin: 10, filters: {}, items: { create: indices.map((q, order) => ({ questionId: questions[q], order: order + 1, area: q % 2 ? 'HUMANAS' : 'MATEMATICA', topicIds: [q % 2 ? 'historia.era-vargas' : 'matematica.porcentagem'], snapshot: content, correctKey: 'B' })) } }, include: { items: { orderBy: { order: 'asc' } } } });
    simIds.push(sim.id);
    const attempt = await db.simuladoAttempt.create({ data: { simuladoId: sim.id, xpRuleVersion: 2, startedAt, expiresAt: new Date(startedAt.getTime() + 600000), ...(draft ? {} : { status: 'FINISHED', finishedAt: at, answeredCount: indices.length, correctCount: correct }) } });
    await db.simuladoAnswer.createMany({ data: sim.items.map((item, i) => ({ attemptId: attempt.id, itemId: item.id, simuladoId: sim.id, selectedKey: i < correct ? 'B' : 'A', isCorrect: draft ? null : i < correct })) });
    if (!draft) {
      await db.learningActivity.createMany({ data: sim.items.map((item, i) => ({ userId: c.id, sourceKey: `answer:${attempt.id}:${item.id}`, kind: 'QUESTION', questionId: item.questionId, attemptId: attempt.id, day, occurredAt: at, area: item.area, topicIds: item.topicIds, isCorrect: i < correct, questionOrder: item.order })) });
      await db.dailyStudy.upsert({ where: { userId_day: { userId: c.id, day } }, create: { userId: c.id, day, answeredCount: indices.length, correctCount: correct }, update: { answeredCount: { increment: indices.length }, correctCount: { increment: correct } } });
    }
    return attempt;
  }
  const reward = (data, code) => data.rewards.find(r => r.code === code);
  const claim = (c, r, extra) => call(c, `/engagement/rewards/${r.id}/claim`, 'POST', {}, extra);
  t.after(async () => {
    server.close(); await once(server, 'close');
    await db.simuladoAnswer.deleteMany({ where: { simuladoId: { in: simIds } } }); await db.simuladoAttempt.deleteMany({ where: { simuladoId: { in: simIds } } });
    await db.simuladoItem.deleteMany({ where: { simuladoId: { in: simIds } } }); await db.simulado.deleteMany({ where: { id: { in: simIds } } });
    await db.user.deleteMany({ where: { id: { in: users } } }); await db.question.deleteMany({ where: { id: { in: questions } } }); await db.$disconnect();
  });
  for (let i = 0; i < 105; i++) { const q = await db.question.create({ data: { statement: 'Fixture', options: content.alternatives, correctKey: 'B', area: i % 2 ? 'HUMANAS' : 'MATEMATICA' } }); questions.push(q.id); }
  const a = await client(), b = await client();
  await t.test('authentication, CSRF, origin, isolation and strict claims; presence never maintains a streak', async () => {
    assert.equal((await call(null)).status, 401);
    const initial = await view(a), presence = reward(initial, 'DAILY_PRESENCE');
    assert.equal(initial.rewards.length, 20); assert.equal(initial.streak.current, 0); assert.equal(initial.calendar.length, 35);
    assert.equal(reward(initial, 'DAILY_GOAL').state, 'IN_PROGRESS');
    assert.equal((await claim(a, presence, { 'X-CSRF-Token': '' })).status, 403);
    assert.equal((await claim(a, presence, { Origin: 'https://attacker.example' })).status, 403);
    assert.equal((await call(a, `/engagement/rewards/${presence.id}/claim`, 'POST', { xpReward: 999 })).status, 400);
    assert.equal((await claim(b, presence)).status, 404);
    assert.equal((await claim(a, reward(initial, 'DAILY_GOAL'))).status, 409);
    assert.equal((await claim(a, { id: randomUUID() })).status, 404);
    assert.equal((await claim(a, presence)).data.xpEarned, 1); assert.equal((await claim(a, presence)).data.xpEarned, 0);
    assert.equal((await view(a)).streak.current, 0); assert.equal(await db.xpEvent.count({ where: { userId: a.id } }), 1);
  });
  await t.test('duplicates do not fulfill a daily goal; focus must reach ten confirmed minutes', async () => {
    for (let i = 0; i < 6; i++) await answers(b, '2026-10-19', [0]);
    let v = await view(b); assert.equal(v.goal.questions, 1); assert.equal(v.streak.current, 0); assert.equal(reward(v, 'DAILY_QUESTIONS').progress, 1);
    await focus(b, ['2026-10-19'], 599999); v = await view(b); assert.equal(v.streak.todayComplete, false);
    await focus(b, ['2026-10-19'], 1); v = await view(b); assert.equal(v.streak.current, 1); assert.equal(reward(v, 'DAILY_GOAL').state, 'READY');
    await view(b); assert.equal((await view(b)).streak.current, 1);
  });
  await t.test('finishing a real attempt saves missions before opening the page; concurrent claims credit once', async () => {
    const c = await client(); now = new Date(); const day = studyDay(now);
    const attempt = await answers(c, day, Array.from({ length: 10 }, (_, i) => i), 10, true);
    const finish = await call(c, `/attempts/${attempt.id}/finish`, 'POST', {}); assert.equal(finish.status, 200); assert.equal(finish.data.xpEarned, 30);
    now = new Date(Date.now() + 1000);
    const record = await db.studyReward.findUniqueOrThrow({ where: { userId_code_period: { userId: c.id, code: 'DAILY_QUESTIONS', period: day } } }); assert.ok(record.completedAt);
    const claims = await Promise.all(Array.from({ length: 6 }, () => claim(c, record)));
    assert.ok(claims.every(r => r.status === 200)); assert.equal(claims.reduce((sum, r) => sum + r.data.xpEarned, 0), 10);
    assert.equal(await db.xpEvent.count({ where: { userId: c.id, sourceKey: `reward:${record.id}` } }), 1);
    let v = await view(c); assert.equal(reward(v, 'DAILY_CONSECUTIVE').state, 'READY'); assert.equal(reward(v, 'DAILY_SUBJECTS').state, 'READY');
    assert.equal(reward(v, 'FIRST_SIMULADO').state, 'READY'); assert.equal(v.streak.current, 1);
    now = new Date(addDays(day, 1) + 'T15:00:00Z'); v = await view(c);
    assert.equal(reward(v, 'DAILY_QUESTIONS').progress, 0); assert.equal(v.streak.current, 1);
    const pending = await call(c, '/engagement?pageSize=1'); assert.equal(pending.data.pending.rewards.length, 1); assert.ok(pending.data.pending.total >= 3);
    assert.ok(v.pending.rewards.some(r => r.period === day && r.state === 'READY'));
    assert.equal((await claim(c, v.pending.rewards[0])).status, 200);
  });
  await t.test('protection bridges one missed day per month after three study days, never adding a study day', async () => {
    const c = await client(); await focus(c, ['2026-10-01','2026-10-02','2026-10-03']); now = new Date('2026-10-03T16:00:00Z');
    let v = await view(c); assert.equal(v.streak.current, 3); assert.equal(reward(v, 'STREAK_3').state, 'READY');
    assert.equal((await claim(c, reward(v, 'STREAK_3'))).data.xpEarned, 10);
    now = new Date('2026-10-05T16:00:00Z'); v = await view(c); assert.equal(v.streak.current, 0); assert.equal(v.streak.recoveryAvailable, true);
    await focus(c, ['2026-10-05']); v = await view(c); assert.equal(v.streak.current, 4); assert.equal(v.streak.longest, 4);
    assert.equal(v.calendar.find(d => d.day === '2026-10-04').protected, true); assert.equal(v.streak.protectionAvailable, false);
    assert.equal(await db.streakProtection.count({ where: { userId: c.id } }), 1);
    await focus(c, ['2026-10-07']); now = new Date('2026-10-07T16:00:00Z'); v = await view(c); assert.equal(v.streak.current, 1); assert.equal(v.streak.longest, 4);
    assert.equal(await db.streakProtection.count({ where: { userId: c.id } }), 1);
    await focus(c, ['2026-10-29','2026-10-30','2026-10-31','2026-11-02']); now = new Date('2026-11-02T16:00:00Z');
    v = await view(c); assert.equal(v.streak.current, 4); assert.equal(await db.streakProtection.count({ where: { userId: c.id } }), 2);
    assert.equal(await db.userAchievement.count({ where: { userId: c.id, achievement: { code: 'NOESIS_STREAK_3' } } }), 1);
  });
  await t.test('weekly goals aggregate confirmed study, distinct answers and five actual days; accuracy cannot be farmed by retry', async () => {
    const c = await client(); now = new Date('2026-10-19T16:00:00Z');
    await answers(c, '2026-10-19', Array.from({ length: 20 }, (_, i) => i), 10);
    await answers(c, '2026-10-19', Array.from({ length: 20 }, (_, i) => i));
    let v = await view(c); assert.equal(reward(v, 'WEEKLY_ACCURACY').progress, 50); assert.equal(reward(v, 'WEEKLY_QUESTIONS').progress, 20);
    await answers(c, '2026-10-19', Array.from({ length: 80 }, (_, i) => i + 20), 60);
    await focus(c, ['2026-10-19','2026-10-20','2026-10-21','2026-10-22','2026-10-23'], 3600000);
    now = new Date('2026-10-23T16:00:00Z'); v = await view(c);
    for (const code of ['WEEKLY_FOCUS','WEEKLY_QUESTIONS','WEEKLY_DAYS','WEEKLY_ACCURACY']) assert.equal(reward(v, code).state, 'READY', code);
    const results = await Promise.all(v.rewards.filter(r => r.category === 'WEEKLY').map(r => claim(c, r)));
    assert.equal(results.reduce((sum, r) => sum + r.data.xpEarned, 0), 135);
    assert.equal((await call(c, '/users/me/xp')).data.xp, 135);
    now = new Date('2026-10-26T16:00:00Z'); v = await view(c); assert.equal(reward(v, 'WEEKLY_QUESTIONS').progress, 0);
  });
  await t.test('all six streak milestones unlock once, preserve best after a break and award only on collection', async () => {
    const c = await client(), start = '2026-06-01', days = Array.from({ length: 100 }, (_, i) => addDays(start, i));
    await focus(c, days); now = new Date(days.at(-1) + 'T16:00:00Z');
    let v = await view(c); assert.equal(v.streak.current, 100); const earned = v.rewards.filter(r => r.category === 'STREAK');
    assert.equal(earned.length, 6); assert.ok(earned.every(r => r.state === 'READY'));
    assert.equal(await db.xpEvent.count({ where: { userId: c.id } }), 0);
    const claims = await Promise.all(earned.map(r => claim(c, r))); assert.equal(claims.reduce((sum, r) => sum + r.data.xpEarned, 0), 540);
    now = new Date(addDays(days.at(-1), 3) + 'T16:00:00Z'); v = await view(c); assert.equal(v.streak.current, 0); assert.equal(v.streak.longest, 100);
    assert.ok(v.rewards.filter(r => r.category === 'STREAK').every(r => r.state === 'CLAIMED'));
    assert.equal(await db.userAchievement.count({ where: { userId: c.id, achievement: { code: { startsWith: 'NOESIS_STREAK_' } } } }), 6);
  });
});
