const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { once } = require('node:events');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../dist/app');

test('rankings use ledger XP, explicit consent, local weeks, stable positions and private settings', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const url = process.env.TEST_DATABASE_URL; assert.ok(new URL(url).pathname.endsWith('_test'));
  const db = new PrismaClient({ datasources: { db: { url } } }), ids = [];
  let now = new Date('2026-10-26T02:59:00Z'); // Still Sunday in Brasília.
  const config = { databaseUrl: url, production: false, origin: 'http://localhost:3333', port: 3333, sessionDays: 7, mediaDir: 'storage/media' };
  const server = createApp(db, config, { now: () => now }).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  t.after(async () => { server.close(); await once(server, 'close'); await db.user.deleteMany({ where: { id: { in: ids } } }); await db.$disconnect(); });
  async function account(name, role = 'STUDENT') {
    const user = await db.user.create({ data: { name, role, email: randomUUID() + '@example.com', passwordHash: 'unused', xp: 999999 } }); ids.push(user.id);
    const token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex');
    await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), csrfToken: csrf, expiresAt: new Date(Date.now() + 600000) } });
    return { id: user.id, name, cookie: 'enem_session=' + token, csrf };
  }
  async function call(user, route, method = 'GET', body, csrf = true) {
    const r = await fetch(base + route, { method, headers: { ...(user ? { Cookie: user.cookie } : {}), ...(body ? { 'Content-Type': 'application/json', ...(csrf && user ? { 'X-CSRF-Token': user.csrf } : {}) } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: r.status, data: await r.json() };
  }
  async function credit(user, amount, day, earnedAt = day + 'T15:00:00Z') {
    await db.xpEvent.create({ data: { userId: user.id, sourceKey: randomUUID(), kind: 'LEGACY', amount, ruleVersion: 1, day, earnedAt: new Date(earnedAt) } });
  }
  const a = await account('Ranking A ' + randomUUID()), b = await account('<img src=x onerror=alert(1)> ' + randomUUID()), zero = await account('Sem XP ' + randomUUID()), hidden = await account('Privado ' + randomUUID()), admin = await account('Admin', 'ADMIN');
  assert.equal((await call(null, '/users/me/ranking')).status, 401);
  assert.equal((await call(null, '/users/me/ranking', 'PUT', { participating: true })).status, 401);
  assert.equal((await call(a, '/users/me/ranking', 'PUT', { participating: true }, false)).status, 403);
  assert.equal((await call(a, '/users/me/ranking', 'PUT', { participating: true, xp: 999 })).status, 400);
  assert.equal((await call(admin, '/users/me/ranking', 'PUT', { participating: true })).status, 403);
  assert.equal((await call(a, '/users/me/ranking')).data.participating, false);
  assert.equal(await db.socialProfile.count({ where: { userId: a.id } }), 0, 'Reading settings has no side effects');
  await credit(a, 300, '2026-10-18'); await credit(a, 3, '2026-10-25');
  await credit(b, 6, '2026-10-25'); await credit(hidden, 10000, '2026-10-25');
  for (const user of [a,b,zero]) assert.equal((await call(user, '/users/me/ranking', 'PUT', { participating: true })).status, 200);
  // Administrator and private/friends-only records cannot enter even with ledger credits.
  await db.socialProfile.create({ data: { userId: admin.id, handle: 'admin_' + randomUUID().replace(/-/g, ''), visibility: 'PUBLIC', shareXp: true } });
  await credit(admin, 20000, '2026-10-25');
  await db.socialProfile.create({ data: { userId: hidden.id, handle: 'hidden_' + randomUUID().replace(/-/g, ''), visibility: 'FRIENDS', shareXp: true } });
  const all = (await call(a, '/ranking?pageSize=50')).data;
  assert.equal(all.ranking.find(r => r.name === a.name).xp, 303);
  assert.equal(all.me.patent.title, 'Estudioso'); assert.equal(all.me.isMe, true);
  assert.ok(!JSON.stringify(all).includes('@example.com')); assert.ok(all.ranking.every(r => !r.id && !r.userId && !r.email));
  assert.ok(!all.ranking.some(r => r.name.startsWith('Privado ') || r.name === 'Admin'));
  assert.equal(all.ranking.find(r => r.name === zero.name).xp, 0);
  let week = (await call(a, '/ranking?period=week&pageSize=50')).data;
  assert.equal(week.weekStart, '2026-10-19'); assert.equal(week.weekEnd, '2026-10-25');
  assert.equal(week.me.xp, 3); assert.equal(week.me.patent.title, 'Estudioso', 'Weekly score does not change lifetime level');
  assert.ok(week.ranking.find(r => r.name === b.name).position < week.me.position);
  const page = (await call(a, '/ranking?pageSize=1&page=' + all.me.position)).data;
  assert.equal(page.ranking[0].name, all.me.name); assert.equal(page.total, all.total);
  const outside = (await call(a, '/ranking?page=10000')).data; assert.equal(outside.ranking.length, 0); assert.equal(outside.me.position, all.me.position);
  const publicList = (await call(null, '/ranking')).data; assert.equal(publicList.me, null); assert.ok(publicList.ranking.every(r => !r.isMe));
  assert.equal((await call(a, '/ranking?period=month')).status, 400);
  assert.equal((await call(a, '/ranking?pageSize=51')).status, 400);
  await db.socialProfile.update({ where: { userId: a.id }, data: { shareTime: true } });
  // A new local week starts at 03:00 UTC, not UTC midnight.
  now = new Date('2026-10-26T03:01:00Z');
  await credit(b, 1, '2026-10-26', '2026-10-26T03:00:00Z');
  await credit(a, 5, '2026-10-27'); // Future entries do not enter this week's current score.
  await credit(zero, 9, '2026-10-26', '2026-10-26T18:00:00Z'); // Nor later today.
  week = (await call(a, '/ranking?period=week&pageSize=50')).data;
  assert.equal(week.weekStart, '2026-10-26'); assert.equal(week.me.xp, 0);
  const bRow = week.ranking.find(r => r.name === b.name); assert.equal(bRow.xp, 1);
  const counts = await db.xpEvent.count({ where: { userId: a.id } });
  const left = await call(a, '/users/me/ranking', 'PUT', { participating: false }); assert.equal(left.data.participating, false);
  assert.equal((await call(a, '/ranking')).data.me, null);
  assert.equal(await db.xpEvent.count({ where: { userId: a.id } }), counts, 'Leaving preserves XP');
  const profileAfterLeaving = await db.socialProfile.findUniqueOrThrow({ where: { userId: a.id } });
  assert.equal(profileAfterLeaving.shareTime, true, 'Ranking consent leaves other sharing settings unchanged');
  assert.equal(profileAfterLeaving.shareXp, false);
  assert.equal((await call(a, '/users/me/ranking', 'PUT', { participating: true })).status, 200);
  assert.equal(await db.socialProfile.count({ where: { userId: a.id } }), 1, 'Repeated consent does not duplicate profiles');
  // Equal XP uses account creation then ID, unchanged by period or page size.
  const tied = (await call(a, '/ranking?period=week&pageSize=50')).data;
  const aRow = tied.ranking.find(r => r.name === a.name), zeroRow = tied.ranking.find(r => r.name === zero.name);
  assert.ok(aRow.position < zeroRow.position);
});
