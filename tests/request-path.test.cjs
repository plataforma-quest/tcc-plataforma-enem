const { test } = require('node:test');
const assert = require('node:assert/strict');
const { rateLimit } = require('../dist/middlewares/rate-limit');
const { authMiddleware } = require('../dist/modules/auth');
const { readRanking } = require('../dist/modules/ranking-query');

test('fixed windows expire separately and email limits span addresses', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const limit = rateLimit(1, 1000, true);
  const headers = {};
  function hit(ip, email) {
    let status;
    limit({ ip, body: { email } }, { setHeader: (k, v) => { headers[k] = v; } },
      err => { status = err?.status ?? 200; });
    return status;
  }
  assert.equal(hit('one', ' A@example.org '), 200);
  now = 500;
  assert.equal(hit('two', 'a@example.org'), 429);
  assert.equal(headers['Retry-After'], 1);
  now = 1000;
  assert.equal(hit('two', 'b@example.org'), 429);
  assert.equal(hit('one', 'a@example.org'), 200);
  now = 1500;
  assert.equal(hit('two', 'b@example.org'), 200);
});

test('session lookup requests only public account fields and session metadata', async () => {
  let lookup;
  const db = { session: { findUnique: async args => { lookup = args; return null; } } };
  const token = 'a'.repeat(64);
  await new Promise((resolve, reject) => authMiddleware(db)(
    { headers: { cookie: 'enem_session=' + token } }, { locals: {} }, err => err ? reject(err) : resolve()));
  assert.notEqual(lookup.where.tokenHash, token);
  assert.deepEqual(Object.keys(lookup.select).sort(), ['csrfToken', 'expiresAt', 'id', 'user']);
  assert.deepEqual(Object.keys(lookup.select.user.select).sort(), ['createdAt', 'email', 'id', 'name', 'role']);
});

test('one ranking query keeps the current student separate from the requested page', async () => {
  const input = { period: 'all', page: 2, pageSize: 1, userId: 'me' };
  const me = { id: 'me', position: 1, total: 3 };
  const other = { id: 'other', position: 2, total: 3 };
  let calls = 0;
  const db = { $queryRaw: async () => { calls++; return [me, other]; } };
  assert.deepEqual(await readRanking(db, input), { rows: [other], own: me, total: 3 });
  assert.equal(calls, 1);
  const empty = { $queryRaw: async () => [], user: { count: async () => 3 } };
  assert.deepEqual(await readRanking(empty, { ...input, page: 4, userId: null }),
    { rows: [], own: undefined, total: 3 });
});
