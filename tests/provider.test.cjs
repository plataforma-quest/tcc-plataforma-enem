const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, rm, readFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { EnemProvider } = require('../dist/modules/questions/enem-provider');
const { archiveMedia } = require('../dist/modules/questions/media');
const { passwordSchema } = require('../dist/lib/validation');

const raw = () => ({ title: 'Questão de teste', year: 2023, index: 1, discipline: 'linguagens', language: 'ingles',
  context: 'Leia o texto.', alternativesIntroduction: 'Qual é a resposta?', files: [], correctAlternative: 'B',
  alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: `Alternativa ${letter}`, file: null, isCorrect: letter === 'B' })) });

test('adapter removes both answer-key representations and distinguishes language variants', async () => {
  const calls = [];
  const provider = new EnemProvider(async url => { calls.push(url); return Response.json(raw()); }, 0);
  const question = await provider.getQuestion(2023, 1, 'ingles');
  assert.equal(question.externalKey, 'enem-dev:enem:2023:1:ingles');
  assert.equal(question.area, 'LINGUAGENS');
  assert.equal(question.correctKey, 'B');
  assert.equal(JSON.stringify(question.content).includes('isCorrect'), false);
  assert.equal(JSON.stringify(question.content).includes('correctAlternative'), false);
  assert.ok(calls[0].endsWith('?language=ingles'));
});
test('index catalog deduplicates by index AND language', async () => {
  const refs = [{ index: 1, language: 'ingles', discipline: 'linguagens' }, { index: 1, language: 'ingles', discipline: 'linguagens' }, { index: 1, language: 'espanhol', discipline: 'linguagens' }];
  const result = await new EnemProvider(async () => Response.json({ questions: refs }), 0).listQuestionRefs(2023);
  assert.equal(result.length, 2);
});
test('reject missing images, inconsistent answer keys, duplicates and mismatched identities', async t => {
  for (const [label, mutate] of [
    ['missing media', q => { q.context = '![](https://enem.dev/broken-image.svg)'; }],
    ['two correct options', q => { q.alternatives[0].isCorrect = true; }],
    ['duplicate letters', q => { q.alternatives[0].letter = 'B'; }],
    ['different index', q => { q.index = 2; }],
    ['different language', q => { q.language = 'espanhol'; }],
    ['no statement', q => { q.context = null; q.alternativesIntroduction = null; }],
  ]) await t.test(label, async () => {
    const q = raw(); mutate(q);
    await assert.rejects(new EnemProvider(async () => Response.json(q), 0).getQuestion(2023, 1, 'ingles'));
  });
});
test('provider errors and network timeouts become controlled unavailability errors', async () => {
  for (const request of [async () => new Response('', { status: 429 }), async () => { throw new Error('timeout'); }]) {
    await assert.rejects(new EnemProvider(request, 0).listExams(), e => e.status === 503 && e.code === 'provider_unavailable');
  }
});
test('bcrypt input validation counts UTF-8 bytes rather than silently truncating Unicode', () => {
  assert.equal(passwordSchema.safeParse('a'.repeat(72)).success, true);
  assert.equal(passwordSchema.safeParse('a'.repeat(73)).success, false);
  assert.equal(passwordSchema.safeParse('🔐'.repeat(19)).success, false);
});
test('archive rewrites images in statements and alternatives and preserves content-addressed bytes', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'enem-media-test-'));
  const url = 'https://enem.dev/2023/questions/1/test.png';
  const png = Buffer.from([137,80,78,71,13,10,26,10,1,2,3]);
  const q = raw();
  const content = { title: q.title, context: `Texto ![](${url})`, introduction: q.alternativesIntroduction, files: [url],
    alternatives: q.alternatives.map(a => ({ letter: a.letter, text: a.text, file: a.letter === 'B' ? url : null })) };
  let calls = 0;
  try {
    const saved = await archiveMedia(content, directory, async () => { calls++; return new Response(png, { headers: { 'Content-Type': 'image/png' } }); });
    assert.equal(calls, 1);
    assert.match(saved.files[0], /^\/media\/[a-f0-9]{64}\.png$/);
    assert.ok(saved.context.includes(saved.files[0]));
    assert.equal(saved.alternatives[1].file, saved.files[0]);
    assert.deepEqual(await readFile(path.join(directory, saved.files[0].split('/').pop())), png);
    assert.ok(content.context.includes('https://')); // no mutation of source data
  } finally { await rm(directory, { recursive: true, force: true }); }
});
test('archive rejects SSRF hosts, redirects, SVG, oversized data and disguised HTML', async () => {
  const q = raw(); const directory = await mkdtemp(path.join(tmpdir(), 'enem-media-test-'));
  const content = { title: q.title, context: 'Texto', introduction: null, files: ['https://127.0.0.1/2023/questions/1/test.png'], alternatives: q.alternatives.map(({ letter, text, file }) => ({ letter, text, file })) };
  try {
    await assert.rejects(archiveMedia(content, directory, async () => { assert.fail('must not call private host'); }));
    content.files = ['https://enem.dev/2023/questions/1/test.png'];
    for (const response of [new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }),
      new Response('<html>bad</html>', { headers: { 'Content-Type': 'image/png' } }),
      new Response(Buffer.alloc(5 * 1024 * 1024 + 1), { headers: { 'Content-Type': 'image/png' } }),
      new Response('', { status: 302 })]) await assert.rejects(archiveMedia(content, directory, async () => response));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
