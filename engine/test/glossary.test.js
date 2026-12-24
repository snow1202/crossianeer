// engine/test/glossary.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGlossary, applyGlossary } = require('../glossary');

test('parseGlossary: = : → tab, # chú thích, dòng hỏng bị bỏ', () => {
  const g = parseGlossary('# brand\nAirPods = air pods, airport\nCrossian: cross ian\nBad line\nGlowup → glow up\nLumi\tloomy');
  assert.deepEqual(g.rules, [
    { correct: 'AirPods', variants: ['air pods', 'airport'] },
    { correct: 'Crossian', variants: ['cross ian'] },
    { correct: 'Glowup', variants: ['glow up'] },
    { correct: 'Lumi', variants: ['loomy'] },
  ]);
  assert.equal(g.ignored, 1);
});

test('applyGlossary gộp nhiều từ, giữ dấu câu cuối và timing', () => {
  const words = [
    { text: 'my', start: 0, end: 0.2, p: 0.9 },
    { text: 'air', start: 0.3, end: 0.5, p: 0.9 },
    { text: 'pods,', start: 0.5, end: 0.8, p: 0.8 },
    { text: 'airpods', start: 1, end: 1.4, p: 0.9 },
  ];
  const out = applyGlossary(words, [{ correct: 'AirPods', variants: ['air pods'] }]);
  assert.deepEqual(out.map(w => w.text), ['my', 'AirPods,', 'AirPods']);
  assert.equal(out[1].start, 0.3);
  assert.equal(out[1].end, 0.8);
  assert.equal(words[1].text, 'air');
});
