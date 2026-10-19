const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const path = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { createApp } = require('../dist/app');
const { suggestTopics, classificationHash, suggestCatalog } = require('../dist/modules/questions/classification');
const { subjects, topics } = require('../dist/modules/questions/taxonomy');
const { semanticCandidates, semanticInputs, rankAutomaticTopics, saveAutomaticClassification } = require('../dist/modules/questions/automatic-classification');

const content = context => ({ title: 'Questão de teste', context, introduction: 'Selecione a alternativa.', files: [], alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: `Opção ${letter}`, file: null })) });
test('taxonomy has unique contents across all four areas and classifies examples without answer keys', () => {
  assert.equal(new Set(subjects.map(s => s.id)).size, 14);
  assert.equal(new Set(topics.map(t => t.id)).size, topics.length);
  assert.equal(new Set(subjects.map(s => s.area)).size, 4);
  for (const [area, text, expected] of [
    ['MATEMATICA', 'O desconto é de 20%.', 'matematica.porcentagem'],
    ['MATEMATICA', 'Considere uma função do segundo grau.', 'matematica.funcao-quadratica'],
    ['MATEMATICA', 'Use a regra de três.', 'matematica.regra-de-tres'],
    ['HUMANAS', 'Getúlio Vargas e o Estado Novo.', 'historia.era-vargas'],
    ['NATUREZA', 'A membrana plasmática das células.', 'biologia.citologia'],
    ['NATUREZA', 'Os alelos e o genótipo de Mendel.', 'biologia.genetica'],
    ['NATUREZA', 'A tabela periódica e o número atômico.', 'quimica.tabela-periodica'],
  ]) {
    const q = { area, language: 'none', content: content(text), correctKey: expected };
    assert.ok(suggestTopics(q).topicIds.includes(expected), expected);
    assert.ok(suggestTopics(q).topicIds.every(id => topics.find(t => t.id === id).area === area));
  }
  assert.deepEqual(suggestTopics({ area: 'MATEMATICA', content: content('Texto sem indícios.'), language: 'none' }).topicIds, []);
  assert.deepEqual(suggestTopics({ area: 'LINGUAGENS', content: content('Read the passage.'), language: 'ingles' }).topicIds, ['ingles.leitura']);
});

test('semantic classification confines candidates to area/language, ignores media URLs and keeps ambiguous results explicit', () => {
  const q = { area: 'MATEMATICA', language: 'none', content: content('Calcule um desconto de 20%. ![](/media/figure.png)') };
  const candidates = semanticCandidates(q); assert.ok(candidates.every(t => t.area === q.area));
  const scores = new Map(candidates.map(t => [t.id, t.id === 'matematica.porcentagem' ? .8 : .1]));
  const ranked = rankAutomaticTopics(q, scores); assert.deepEqual(ranked.topicIds, ['matematica.porcentagem']); assert.equal(ranked.needsReview, false);
  assert.ok(!semanticInputs(q).join(' ').includes('/media/'));
  const unclear = rankAutomaticTopics(q, new Map(candidates.map(t => [t.id, .15]))); assert.equal(unclear.needsReview, true);
  assert.throws(() => rankAutomaticTopics(q, new Map()), /inválida/);
  assert.deepEqual(semanticCandidates({ ...q, area: 'LINGUAGENS', language: 'ingles' }).map(t => t.id), ['ingles.leitura']);
  assert.ok(semanticCandidates({ ...q, area: 'LINGUAGENS', language: 'none' }).every(t => !['ingles','espanhol'].includes(t.subjectId)));
});

test('technical terms in the question outweigh incidental context and distractors', () => {
  const q = { area: 'NATUREZA', language: 'none', content: content('Uma sequência de nucleotídeos do RNA apresenta mutações em seus códons.') };
  const scores = new Map(semanticCandidates(q).map(t => [t.id, t.id === 'biologia.biotecnologia' ? .56 : t.id === 'biologia.genetica' ? .55 : .1]));
  assert.equal(rankAutomaticTopics(q, scores).topicIds[0], 'biologia.genetica');
  const m = { area: 'MATEMATICA', language: 'none', content: content('Em um gráfico, a população corresponde a 20%. Um modelo exponencial estima seu crescimento.') };
  const ms = new Map(semanticCandidates(m).map(t => [t.id, t.id === 'matematica.porcentagem' ? .33 : t.id === 'matematica.exponenciais-logaritmos' ? .30 : .1]));
  assert.equal(rankAutomaticTopics(m, ms).topicIds[0], 'matematica.exponenciais-logaritmos');
  const distractor = { area: 'HUMANAS', language: 'none', content: { ...content('Considere a divisão internacional do trabalho.'),
    alternatives: content('').alternatives.map(a => ({ ...a, text: 'toyotismo' })) } };
  const hs = new Map(semanticCandidates(distractor).map(t => [t.id, t.id === 'geografia.geopolitica' ? .8 : .1]));
  const result = rankAutomaticTopics(distractor, hs);
  assert.equal(result.topicIds[0], 'geografia.geopolitica'); assert.ok(!result.ranking.some(r => r.matches.includes('toyotismo')));
});

const url = process.env.TEST_DATABASE_URL;
test('review permissions, approved filters, concurrency, snapshots and content invalidation', { skip: !url, timeout: 90000 }, async t => {
  assert.ok(new URL(url).pathname.endsWith('_test'));
  const db = new PrismaClient({ datasources: { db: { url } } });
  const config = { databaseUrl: url, production: false, origin: 'http://localhost:3333', port: 3333, sessionDays: 7, mediaDir: path.resolve('storage/media') };
  const server = createApp(db, config).listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/v1`, suffix = randomUUID(), userIds = [], questionIds = [], simuladoIds = [];
  async function client(role) {
    const user = await db.user.create({ data: { name: role, email: `${role}-${suffix}@example.com`, passwordHash: 'unused', role } }); userIds.push(user.id);
    const token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex');
    await db.session.create({ data: { userId: user.id, tokenHash: createHash('sha256').update(token).digest('hex'), csrfToken: csrf, expiresAt: new Date(Date.now() + 600000) } });
    return { cookie: `enem_session=${token}`, csrf, id: user.id };
  }
  async function call(c, endpoint, method = 'GET', body, headers = {}) {
    const response = await fetch(base + endpoint, { method, headers: { ...(c ? { Cookie: c.cookie, 'X-CSRF-Token': c.csrf } : {}), ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
  }
  t.after(async () => {
    server.close(); await once(server, 'close');
    await db.simuladoAnswer.deleteMany({ where: { simuladoId: { in: simuladoIds } } });
    await db.simuladoAttempt.deleteMany({ where: { simuladoId: { in: simuladoIds } } });
    await db.simuladoItem.deleteMany({ where: { simuladoId: { in: simuladoIds } } });
    await db.simulado.deleteMany({ where: { id: { in: simuladoIds } } });
    await db.question.deleteMany({ where: { id: { in: questionIds } } });
    await db.user.deleteMany({ where: { id: { in: userIds } } }); await db.$disconnect();
  });
  const admin = await client('ADMIN'), student = await client('STUDENT');
  for (let i = 0; i < 3; i++) {
    const c = content(i === 2 ? 'Uma função quadrática descreve a parábola.' : 'Calcule a porcentagem e a regra de três.');
    const q = await db.question.create({ data: { statement: c.context, options: c.alternatives, content: c, correctKey: 'B', area: 'MATEMATICA', year: 2097,
      provider: 'enem-dev', isAvailable: true, language: 'none', externalKey: `classification:${suffix}:${i}`, externalIndex: i + 1 } });
    questionIds.push(q.id);
    await db.questionClassification.create({ data: { questionId: q.id, status: 'PENDING', topicIds: suggestTopics(q).topicIds, evidence: { reasons: [] }, contentHash: classificationHash(q) } });
  }
  const filter = '/questions?year=2097&area=MATEMATICA&subject=matematica&topics=matematica.porcentagem';
  const review = { status: 'APPROVED', topicIds: ['matematica.porcentagem', 'matematica.regra-de-tres'], revision: 1 };
  const endpoint = '/classification/questions/' + questionIds[0];
  await t.test('only admins review; CSRF and origin are required; public results omit editorial evidence and keys', async () => {
    assert.equal((await call(null, '/questions/taxonomy')).status, 401);
    assert.equal((await call(student, '/classification/questions')).status, 403);
    assert.equal((await call(student, endpoint, 'PUT', review)).status, 403);
    assert.equal((await call(admin, endpoint, 'PUT', review, { 'X-CSRF-Token': '' })).status, 403);
    assert.equal((await call(admin, endpoint, 'PUT', review, { Origin: 'https://attacker.example' })).status, 403);
    const queue = await call(admin, '/classification/questions?status=PENDING&area=MATEMATICA'); assert.equal(queue.status, 200);
    assert.ok(!JSON.stringify(queue.data).includes('correctKey'));
    assert.equal((await call(student, filter)).data.total, 0);
  });
  await t.test('approval enables OR content filtering and consistent availability without excluding unclassified area queries', async () => {
    assert.equal((await call(admin, endpoint, 'PUT', review)).status, 200);
    const found = await call(student, filter); assert.equal(found.data.total, 1); assert.equal(found.data.questions[0].id, questionIds[0]);
    assert.deepEqual(found.data.questions[0].topics, review.topicIds);
    assert.ok(!/correctKey|evidence|reviewedById/.test(JSON.stringify(found.data)));
    assert.equal((await call(student, '/questions/availability?' + filter.split('?')[1])).data.total, 1);
    assert.ok((await call(student, '/questions?year=2097&area=MATEMATICA')).data.total >= 3);
    assert.equal((await call(student, filter + ',matematica.funcao-quadratica')).data.total, 1);
    assert.equal((await call(student, filter.replace('matematica.porcentagem', 'quimica.tabela-periodica'))).status, 400);
    assert.equal((await call(student, filter.replace('matematica.porcentagem', 'unknown'))).status, 400);
    assert.equal((await call(admin, '/classification/questions/' + questionIds[1], 'PUT', { ...review, topicIds: ['biologia.genetica'] })).status, 400);
  });
  await t.test('simulados use the same approved pool and preserve historical snapshots', async () => {
    const input = { year: 2097, areas: ['MATEMATICA'], subject: 'matematica', topics: ['matematica.porcentagem'], questionCount: 1, durationMin: 5 };
    assert.equal((await call(student, '/simulados', 'POST', { ...input, questionCount: 2 })).status, 422);
    const created = await call(student, '/simulados', 'POST', input); assert.equal(created.status, 201); simuladoIds.push(created.data.id);
    assert.deepEqual(created.data.filters.topics, input.topics);
    const item = await db.simuladoItem.findFirstOrThrow({ where: { simuladoId: created.data.id } }); assert.equal(item.questionId, questionIds[0]);
    const changes = await Promise.all([call(admin, endpoint, 'PUT', { ...review, revision: 2, topicIds: ['matematica.funcao-quadratica'] }),
      call(admin, endpoint, 'PUT', { ...review, revision: 2, status: 'REJECTED', topicIds: [] })]);
    assert.deepEqual(changes.map(r => r.status).sort(), [200,409]);
    assert.deepEqual((await db.simuladoItem.findUniqueOrThrow({ where: { id: item.id } })).snapshot, item.snapshot);
  });
  await t.test('reruns preserve review, while changed catalog content returns to pending without touching snapshots', async () => {
    const before = await db.questionClassification.findUniqueOrThrow({ where: { questionId: questionIds[0] } });
    await suggestCatalog(db);
    const same = await db.questionClassification.findUniqueOrThrow({ where: { questionId: questionIds[0] } });
    assert.equal(same.revision, before.revision); assert.equal(same.status, before.status);
    const c = content('A função quadrática tem uma parábola.');
    await db.question.update({ where: { id: questionIds[0] }, data: { content: c } });
    await suggestCatalog(db);
    const changed = await db.questionClassification.findUniqueOrThrow({ where: { questionId: questionIds[0] } });
    assert.equal(changed.status, 'PENDING'); assert.equal(changed.revision, before.revision + 1); assert.equal(changed.reviewedById, null);
    assert.equal((await call(admin, endpoint, 'PUT', { ...review, revision: before.revision })).status, 409);
    assert.equal((await call(student, filter)).data.total, 0);
  });
  await t.test('automatic classifications are usable and identified as automatic; reruns preserve human edits and conflicts', async () => {
    const q = await db.question.findUniqueOrThrow({ where: { id: questionIds[2] }, include: { classification: true } });
    const input = { questionId: q.id, revision: q.classification.revision, contentHash: classificationHash(q),
      topicIds: ['matematica.funcao-quadratica'], needsReview: false, ranking: [{ topicId: 'matematica.funcao-quadratica', similarity: .8, matches: ['funcao quadratica'] }] };
    await assert.rejects(saveAutomaticClassification(db, { ...input, topicIds: ['biologia.genetica'] }), /incompatível/);
    assert.equal(await saveAutomaticClassification(db, { ...input, revision: input.revision + 99 }), 'conflict');
    assert.equal(await saveAutomaticClassification(db, input), 'changed');
    const saved = await db.questionClassification.findUniqueOrThrow({ where: { questionId: q.id } });
    assert.equal(saved.status, 'AUTOMATIC'); assert.equal(saved.reviewedById, null); assert.equal(saved.reviewedAt, null);
    assert.equal(await saveAutomaticClassification(db, input), 'preserved');
    await suggestCatalog(db); // Keyword suggestion job must not withdraw published automatic metadata.
    assert.equal((await db.questionClassification.findUniqueOrThrow({ where: { questionId: q.id } })).revision, saved.revision);
    const f = '/questions?year=2097&area=MATEMATICA&subject=matematica&topics=matematica.funcao-quadratica';
    const found = await call(student, f); assert.equal(found.data.total, 1); assert.equal(found.data.questions[0].classificationMethod, 'automatic');
    assert.ok(!/evidence|reviewedById|correctKey/.test(JSON.stringify(found.data)));
    assert.equal((await call(student, '/questions/availability?' + f.split('?')[1])).data.total, 1);
    const created = await call(student, '/simulados', 'POST', { year: 2097, areas: ['MATEMATICA'], topics: input.topicIds, questionCount: 1, durationMin: 5 });
    assert.equal(created.status, 201); simuladoIds.push(created.data.id);
    const queue = await call(admin, '/classification/questions?status=AUTOMATIC'); assert.equal(queue.status, 200);
    assert.ok(queue.data.questions.some(item => item.id === q.id));
    assert.equal((await call(admin, '/classification/questions/' + q.id, 'PUT', { topicIds: input.topicIds, status: 'APPROVED', revision: saved.revision })).status, 200);
    assert.equal(await saveAutomaticClassification(db, input), 'preserved');
    const reviewed = await db.questionClassification.findUniqueOrThrow({ where: { questionId: q.id } });
    assert.equal(reviewed.status, 'APPROVED'); assert.equal(reviewed.reviewedById, admin.id);
    assert.equal((await call(student, f)).data.questions[0].classificationMethod, 'reviewed');
  });
  await t.test('uncertain automatic labels stay pending and never enter content filters', async () => {
    const q = await db.question.findUniqueOrThrow({ where: { id: questionIds[0] }, include: { classification: true } });
    await db.questionClassification.update({ where: { questionId: q.id }, data: { status: 'PENDING', evidence: {}, revision: { increment: 1 } } });
    const current = await db.question.findUniqueOrThrow({ where: { id: q.id }, include: { classification: true } });
    const input = { questionId: q.id, revision: current.classification.revision, contentHash: classificationHash(current), topicIds: ['matematica.combinatoria'], needsReview: true,
      ranking: [{ topicId: 'matematica.combinatoria', similarity: .32, matches: [] }] };
    assert.equal(await saveAutomaticClassification(db, input), 'changed');
    assert.equal((await db.questionClassification.findUniqueOrThrow({ where: { questionId: q.id } })).status, 'PENDING');
    const f = '/questions?year=2097&area=MATEMATICA&topics=matematica.combinatoria';
    assert.ok(!(await call(student, f)).data.questions.some(item => item.id === q.id));
    assert.equal(await saveAutomaticClassification(db, input), 'preserved');
  });
});
