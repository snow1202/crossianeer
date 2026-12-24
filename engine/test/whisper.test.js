// engine/test/whisper.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fromMlx } = require('../whisper');
const engine = require('..');

test('fromMlx: bỏ khoảng trắng, bỏ từ rỗng, cộng offset', () => {
  const j = { segments: [{ words: [{ word: ' Wait', start: 0.1, end: 0.3, probability: 0.9 }, { word: ' ', start: 0.3, end: 0.3 }] },
    { words: [{ word: ' it.', start: 0.5, end: 0.7, probability: 0.8 }] }] };
  assert.deepEqual(fromMlx(j, 10), [
    { text: 'Wait', start: 10.1, end: 10.3, p: 0.9 },
    { text: 'it.', start: 10.5, end: 10.7, p: 0.8 },
  ]);
});

test('index export đủ hàm', () => {
  ['align', 'autoAligned', 'segment', 'karaokeClips', 'wordRanges', 'listParams', 'pickLatest',
    'hexToRgba', 'resolvePreset', 'parseGlossary', 'applyGlossary', 'fromMlx'].forEach(k => assert.equal(typeof engine[k], 'function', k));
});

test('fromMlx: mảnh không có dấu cách đầu nối vào từ trước', () => {
  const j = { segments: [{ words: [
    { word: ' Form', start: 9.1, end: 9.38, probability: 0.9 }, { word: '-A', start: 9.38, end: 9.46, probability: 0.5 },
    { word: '-Lift', start: 9.46, end: 9.8, probability: 0.8 }, { word: ' 69', start: 33.1, end: 33.7, probability: 1 },
    { word: '%', start: 33.7, end: 34, probability: 1 } ] }] };
  assert.deepEqual(fromMlx(j), [
    { text: 'Form-A-Lift', start: 9.1, end: 9.8, p: 0.5 },
    { text: '69%', start: 33.1, end: 34, p: 1 },
  ]);
});
