const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { once } = require('node:events');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../dist/app');
const { questionStreak, studyDay } = require('../dist/lib/study-time');

test('simple streak counts actual question days once, tolerates today pending and never bridges missing days', () => {
  const today = studyDay(new Date('2026-10-19T02:59:00Z'));
  assert.equal(today, '2026-10-18');
  assert.deepEqual(questionStreak(['2026-10-15','2026-10-16','2026-10-16','2026-10-18','2026-10-20'], today), { current: 1, longest: 2, todayComplete: true });
  assert.deepEqual(questionStreak(['2026-10-17','2026-10-18'], '2026-10-19'), { current: 2, longest: 2, todayComplete: false });
  assert.equal(questionStreak(['2026-10-17','2026-10-18'], '2026-10-20').current, 0);
  assert.deepEqual(questionStreak([], today), { current: 0, longest: 0, todayComplete: false });
});

test('simple progress is private, uses XP ledger, ignores focus/protection and has no reward side effects', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const url = process.env.TEST_DATABASE_URL; assert.ok(new URL(url).pathname.endsWith('_test'));
  const db = new PrismaClient({ datasources: { db: { url } } });
  const users = [], questions = []; let now = new Date('2026-10-19T02:59:00Z');
  const config = { databaseUrl: url, production: false, origin: 'http://127.0.0.1', port: 3333, sessionDays: 7, mediaDir: 'storage/media' };
  const server = createApp(db, config, { now: () => now }).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1/users/me/progress`;
  t.after(async () => { server.close(); await once(server, 'close'); await db.user.deleteMany({ where: { id: { in: users } } }); await db.question.deleteMany({ where: { id: { in: questions } } }); await db.$disconnect(); });
  assert.equal((await fetch(base)).status, 401);
  async function account() {
    const user = await db.user.create({ data: { name: 'Progresso simples', email: randomUUID() + '@example.com', passwordHash: 'unused', xp: 9999 } }); users.push(user.id);
    const token = randomBytes(32).toString('hex');
    await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), csrfToken: randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 600000) } });
    return { id: user.id, cookie: `enem_session=${token}` };
  }
  const owner = await account(), other = await account();
  const question = await db.question.create({ data: { statement: 'Fixture de progresso', options: [], correctKey: 'B', area: 'MATEMATICA' } }); questions.push(question.id);
  for (const day of ['2026-10-15','2026-10-16','2026-10-16','2026-10-18','2026-10-21']) {
    const answer = await db.studyAnswer.create({ data: { userId: owner.id, questionId: question.id, requestKey: randomUUID(), selectedKey: 'A', isCorrect: false } });
    await db.learningActivity.create({ data: { userId: owner.id, questionId: question.id, sourceKey: 'answer:' + answer.id, kind: 'QUESTION', studyAnswerId: answer.id, isCorrect: false, occurredAt: new Date(day + 'T15:00:00Z'), day, questionOrder: 1 } });
  }
  await db.streakProtection.create({ data: { userId: owner.id, day: '2026-10-17', month: '2026-10' } });
  await db.dailyStudy.create({ data: { userId: owner.id, day: '2026-10-19', focusMs: 600000 } });
  await db.xpEvent.create({ data: { userId: owner.id, sourceKey: 'preserved:' + randomUUID(), kind: 'LEGACY', amount: 123, ruleVersion: 1, earnedAt: now, day: '2026-10-18' } });
  async function read(account) { const r = await fetch(base, { headers: { Cookie: account.cookie } }); assert.equal(r.status, 200); return r.json(); }
  const first = await read(owner);
  assert.equal(first.xp, 123); assert.equal(first.level.title, 'Iniciado');
  assert.deepEqual(first.streak, { current: 1, longest: 2, todayComplete: true });
  assert.equal(first.day, '2026-10-18'); assert.equal(first.timeZone, 'America/Sao_Paulo');
  assert.equal((await read(other)).xp, 0); assert.equal((await read(other)).streak.current, 0);
  now = new Date('2026-10-19T03:01:00Z'); assert.deepEqual((await read(owner)).streak, { current: 1, longest: 2, todayComplete: false });
  now = new Date('2026-10-20T15:00:00Z'); assert.equal((await read(owner)).streak.current, 0);
  assert.equal(await db.studyReward.count({ where: { userId: owner.id } }), 0);
  assert.equal(await db.xpEvent.count({ where: { userId: owner.id } }), 1);
});
