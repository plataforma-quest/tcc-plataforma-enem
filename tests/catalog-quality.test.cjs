const { test } = require('node:test');
const assert = require('node:assert/strict');
const { blueBookletArea } = require('../dist/modules/questions/catalog-quality');
const { semanticCandidates, rankAutomaticTopics } = require('../dist/modules/questions/automatic-classification');
const { normalizeText } = require('../public/question-content');

test('blue booklet layout distinguishes 2009, pre-2017, modern exams and unsupported sources', () => {
  assert.equal(blueBookletArea(2009, 1), 'NATUREZA'); assert.equal(blueBookletArea(2009, 46), 'HUMANAS');
  assert.equal(blueBookletArea(2010, 103), 'LINGUAGENS'); assert.equal(blueBookletArea(2015, 46), 'NATUREZA');
  assert.equal(blueBookletArea(2018, 136), 'MATEMATICA'); assert.equal(blueBookletArea(2023, 94), 'NATUREZA');
  assert.equal(blueBookletArea(2023, 130), 'NATUREZA'); assert.equal(blueBookletArea(2023, 136), 'MATEMATICA');
  assert.equal(blueBookletArea(2099, 1), null); assert.equal(blueBookletArea(2023, 181), null);
});
test('mathematical clipboard duplicates normalize only when the two exponents agree', () => {
  assert.equal(normalizeText('10^{-8}10\u200b−8\u200b\u200b'), '10^{-8}');
  assert.equal(normalizeText('mol^{-1 }\u200b−1\u200b'), 'mol^{-1}');
  assert.equal(normalizeText('1,1x10\u200b−2\u200b'), '1,1x10^{-2}');
  assert.equal(normalizeText('10^{-8}10\u200b−7\u200b'), '10^{-8}10^{-7}');
  assert.equal(normalizeText('R$ 10,00; pH < 7; H+; 10^{2} + 4'), 'R$ 10,00; pH < 7; H+; 10^{2} + 4');
});
test('real catalogue regressions prioritize logarithms and averages over unrelated combinatorics', () => {
  const make = context => ({ area: 'MATEMATICA', language: 'none', content: { title: 'Questão', context, introduction: 'Determine o valor.', files: [], alternatives: ['A','B','C','D','E'].map(letter => ({ letter, text: letter, file: null })) } });
  for (const [text, expected] of [['Sabe-se que pH = – log10x, em que x é a concentração.', 'matematica.exponenciais-logaritmos'], ['O tipo que apresentasse a maior média por franquia seria incluído no cardápio.', 'matematica.estatistica']]) {
    const q = make(text), scores = new Map(semanticCandidates(q).map(t => [t.id, t.id === 'matematica.combinatoria' ? .39 : t.id === expected ? .27 : .1]));
    assert.equal(rankAutomaticTopics(q, scores).topicIds[0], expected);
  }
  const q = make('Observe a figura e responda.');
  assert.equal(rankAutomaticTopics(q, new Map(semanticCandidates(q).map(t => [t.id, .4]))).needsReview, true);
});
