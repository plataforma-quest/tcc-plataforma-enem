const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { importQuestions } = require('../dist/modules/questions/import');
const { localSourceRequest } = require('../dist/modules/questions/local-source');
const { archiveMedia } = require('../dist/modules/questions/media');
const { EnemProvider } = require('../dist/modules/questions/enem-provider');

const content = { title: 'Questão', context: 'Enunciado', introduction: null, files: [],
  alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: letter, file: null })) };

function fixture() {
  const records = new Map(), classifications = new Map(), calls = [];
  const refs = [{ index: 1, language: 'ingles', discipline: 'linguagens' }, { index: 1, language: 'espanhol', discipline: 'linguagens' },
    { index: 2, language: null, discipline: 'matematica' }, { index: 3, language: null, discipline: null }];
  const provider = {
    listExams: async () => [{ year: 2023, languages: ['ingles', 'espanhol'] }], listQuestionRefs: async () => refs,
    getQuestion: async (year, index, language) => {
      calls.push({ index, language });
      if (index === 3) throw new Error('Invalid discipline');
      return { year, index, language: language || 'none', area: language ? 'LINGUAGENS' : 'MATEMATICA', content, correctKey: 'B',
        externalKey: `enem-dev:enem:${year}:${index}:${language || 'none'}`, sourceUrl: 'https://api.enem.dev' };
    },
  };
  const db = { question: { findUnique: async ({ where }) => records.get(where.externalKey),
    updateMany: async ({ where, data }) => { if (records.has(where.externalKey)) Object.assign(records.get(where.externalKey), data); },
    upsert: async ({ where, create, update }) => { const row = records.has(where.externalKey) ? { ...records.get(where.externalKey), ...update } : { ...create, id: where.externalKey }; records.set(where.externalKey, row); return row; } },
    questionClassification: { findUnique: async ({ where }) => classifications.get(where.questionId),
      upsert: async ({ where, create, update }) => { const row = classifications.has(where.questionId) ? { ...classifications.get(where.questionId), ...update } : create; classifications.set(where.questionId, row); return row; } } };
  db.$transaction = async fn => fn(db);
  return { db, provider, records, calls };
}

test('complete import includes both languages, common questions and reports malformed references; resume is idempotent', async () => {
  const { db, provider, records, calls } = fixture();
  const options = { year: 2023, language: 'all', mediaDir: tmpdir(), resume: true, archive: async value => value };
  const first = await importQuestions(db, provider, options);
  assert.equal(first.total, 4); assert.equal(first.imported, 3); assert.equal(first.skipped, 1); assert.equal(records.size, 3);
  assert.ok(records.has('enem-dev:enem:2023:1:ingles')); assert.ok(records.has('enem-dev:enem:2023:1:espanhol'));
  calls.length = 0;
  const second = await importQuestions(db, provider, options);
  assert.equal(second.imported, 0); assert.equal(second.existing, 3); assert.equal(second.skipped, 1);
  assert.deepEqual(calls, [{ index: 3, language: null }]); assert.equal(records.size, 3);
});

test('sample language filters and limits remain supported; outages stop the import with progress saved', async () => {
  const { db, provider, records, calls } = fixture();
  const options = { year: 2023, language: 'ingles', limit: 2, mediaDir: tmpdir(), archive: async value => value };
  const sample = await importQuestions(db, provider, options);
  assert.equal(sample.imported, 2); assert.equal(records.size, 2); assert.ok(calls.every(call => call.language !== 'espanhol'));
  let progress;
  calls.length = 0;
  provider.getQuestion = async () => { calls.push('failed'); throw Object.assign(new Error('Upstream outage'), { status: 503 }); };
  await assert.rejects(importQuestions(db, provider, { ...options, onProgress: report => { progress = report; } }), /Upstream outage/);
  assert.equal(calls.length, 1); assert.equal(progress.skipped, 1);
});

test('resume repairs questions whose archived media disappeared', async () => {
  const { db, provider, records, calls } = fixture();
  const key = 'enem-dev:enem:2023:1:ingles';
  records.set(key, { isAvailable: true, content: { ...content, files: [`/media/${'f'.repeat(64)}.png`] } });
  await importQuestions(db, provider, { year: 2023, language: 'ingles', limit: 1, resume: true, mediaDir: tmpdir(), archive: async value => value });
  assert.equal(calls.length, 1); assert.deepEqual(records.get(key).content.files, []);
});

test('a suspect area in a well-covered block is quarantined for review, including on resume', async () => {
  const { db, provider, records } = fixture();
  const key = 'enem-dev:enem:2023:140:none';
  records.set(key, { isAvailable: true, content });
  provider.listQuestionRefs = async () => Array.from({ length: 45 }, (_, i) => ({ index: 136 + i, language: null, discipline: i === 4 ? 'ciencias-humanas' : 'matematica' }));
  provider.getQuestion = async (year, index) => ({ year, index, language: 'none', externalKey: `enem-dev:enem:${year}:${index}:none`, area: 'MATEMATICA', content, correctKey: 'B', sourceUrl: 'https://api.enem.dev' });
  const report = await importQuestions(db, provider, { year: 2023, language: 'none', mediaDir: tmpdir(), resume: true, archive: async value => value });
  assert.equal(report.imported, 44); assert.equal(report.pendingReview, 1); assert.equal(report.rejected, 0);
  assert.equal(records.get(key).isAvailable, false); assert.equal(report.failures[0].classification, 'review');
});

test('bulk source uses adapter validation, handles mislabeled media and Markdown titles, and rejects external paths', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'enem-source-test-'));
  try {
    await mkdir(path.join(directory, '2023/questions/1-ingles'), { recursive: true });
    await writeFile(path.join(directory, 'exams.json'), JSON.stringify([{ year: 2023, languages: [{ value: 'ingles' }] }]));
    const source = 'https://enem.dev/2023/questions/1-ingles/figure.latex';
    const png = Buffer.from([137,80,78,71,13,10,26,10,1,2,3]);
    await writeFile(path.join(directory, '2023/questions/1-ingles/figure.latex'), png);
    const raw = { title: 'Questão', year: 2023, index: 1, language: 'ingles', discipline: 'linguagens',
      context: `![Figura](${source} "Figura (ENEM)")`, alternativesIntroduction: null, files: [source], correctAlternative: 'B',
      alternatives: content.alternatives.map(option => ({ ...option, isCorrect: option.letter === 'B' })) };
    await writeFile(path.join(directory, '2023/questions/1-ingles/details.json'), JSON.stringify(raw));
    const request = localSourceRequest(directory), provider = new EnemProvider(request, 0);
    assert.equal((await provider.listExams())[0].year, 2023);
    const question = await provider.getQuestion(2023, 1, 'ingles');
    const archived = await archiveMedia(question.content, path.join(directory, 'media'), request);
    assert.match(archived.files[0], /^\/media\/[a-f0-9]{64}\.png$/); assert.equal(archived.context, `![](${archived.files[0]})`);
    const bmp = Buffer.alloc(58); bmp.write('BM'); bmp.writeUInt32LE(58, 2); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14);
    bmp.writeInt32LE(1, 18); bmp.writeInt32LE(1, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28);
    await writeFile(path.join(directory, '2023/questions/1-ingles/bitmap.png'), bmp);
    const bitmap = await archiveMedia({ ...content, files: ['https://enem.dev/2023/questions/1-ingles/bitmap.png'] }, path.join(directory, 'media'), request);
    assert.match(bitmap.files[0], /\.bmp$/);
    await assert.rejects(request('https://attacker.example/2023/questions/file.png'));
    assert.equal((await request('https://enem.dev/2023/questions/missing.png')).status, 404);
    await assert.rejects(provider.getQuestion(2023, 2, null), error => error.code === 'provider_missing_question');
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('transient provider errors retry a bounded number of times', async () => {
  let calls = 0;
  const provider = new EnemProvider(async () => ++calls === 1 ? new Response('', { status: 503 }) : Response.json([{ year: 2023, languages: [] }]), 0, 1);
  assert.equal((await provider.listExams())[0].year, 2023); assert.equal(calls, 2);
});

test('verified provider layout corrects consistent but wrong source area metadata and repairs it on resume', async () => {
  const { db, provider, records } = fixture();
  provider.listQuestionRefs = async () => [{ index: 94, language: null, discipline: 'ciencias-humanas' }];
  provider.getQuestion = async () => ({ year: 2023, index: 94, language: 'none', area: 'HUMANAS', content, correctKey: 'B', externalKey: 'enem-dev:enem:2023:94:none', sourceUrl: 'https://api.enem.dev' });
  const options = { year: 2023, language: 'none', mediaDir: tmpdir(), archive: async value => value, verifiedLayout: true, resume: true };
  assert.equal((await importQuestions(db, provider, options)).imported, 1);
  const record = records.get('enem-dev:enem:2023:94:none'); assert.equal(record.area, 'NATUREZA');
  record.area = 'HUMANAS'; assert.equal((await importQuestions(db, provider, options)).imported, 1);
  assert.equal(records.get('enem-dev:enem:2023:94:none').area, 'NATUREZA');
});
