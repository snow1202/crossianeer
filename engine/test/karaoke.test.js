// engine/test/karaoke.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { wordRanges, karaokeClips } = require('../karaoke');

const cue = (words, start, end) => ({ start, end, text: words.map(w => w.text).join(' '), words });

test('wordRanges đếm cụm không phải khoảng trắng', () => {
  assert.deepEqual(wordRanges('WAIT  FOR\nIT'), [[0, 4], [6, 3], [10, 2]]);
});

test('mỗi từ một clip, nối liền, highlight đúng từ', () => {
  const c = cue([{ text: 'wait', start: 0, end: 0.3 }, { text: 'for', start: 0.4, end: 0.6 }, { text: 'it', start: 0.8, end: 1 }], 0, 1.2);
  const k = karaokeClips(c, { fps: 10 });
  assert.deepEqual(k, [
    { start: 0, end: 0.4, selStart: 1, selRange: 1 },
    { start: 0.4, end: 0.8, selStart: 2, selRange: 1 },
    { start: 0.8, end: 1.2, selStart: 3, selRange: 1 },
  ]);
});

test('từ ngắn hơn 1 frame bị bỏ, clip vẫn phủ kín dòng', () => {
  const c = cue([{ text: 'a', start: 0, end: 0.5 }, { text: 'b', start: 0.5, end: 0.51 }, { text: 'c', start: 0.51, end: 1 }], 0, 1);
  const k = karaokeClips(c, { fps: 10 });
  assert.equal(k[0].start, 0);
  assert.equal(k[k.length - 1].end, 1);
  for (let i = 1; i < k.length; i++) assert.equal(k[i].start, k[i - 1].end);
  assert.ok(k.every(x => x.end - x.start >= 0.1 - 1e-9));
});

test('quá 20 từ hoặc số từ lệch chữ → 1 clip không highlight', () => {
  const many = Array.from({ length: 21 }, (_, i) => ({ text: 'w' + i, start: i * 0.1, end: i * 0.1 + 0.05 }));
  assert.deepEqual(karaokeClips(cue(many, 0, 2.2)), [{ start: 0, end: 2.2, selStart: 0, selRange: 1 }]);
  const bad = { start: 0, end: 1, text: 'a b c', words: [{ text: 'a b', start: 0, end: 0.5 }, { text: 'c', start: 0.5, end: 1 }] };
  assert.equal(karaokeClips(bad).length, 1);
});

const { karaokeLine, expandAuto } = require('../karaoke');
const three = end => cue([{ text: 'wait', start: 0, end: 0.3 }, { text: 'for', start: 0.4, end: 0.6 }, { text: 'it', start: 0.8, end: 1 }], 0, end);

test('karaokeLine: một dòng một clip; hết câu là cắt, khoảng hở ngắn thì giữ liền dòng sau', () => {
  const near = karaokeLine(three(1.2), { fps: 10 });
  assert.equal(near.length, 1);
  assert.deepEqual([near[0].start, near[0].end, near[0].auto, near[0].selStart], [0, 1.2, true, 1]);
  const far = karaokeLine(three(1.9), { fps: 10 });
  assert.ok(Math.abs(far[0].end - 1.1) < 1e-9, 'cắt ngay sau từ cuối: ' + far[0].end);
  assert.equal(far[0].parts[far[0].parts.length - 1].end, far[0].end);
});

test('karaokeLine: câu quá ngắn vẫn đủ 0,4 giây; quá 20 từ thì không highlight', () => {
  const k = karaokeLine(cue([{ text: 'go', start: 0, end: 0.1 }], 0, 1), { fps: 10 });
  assert.equal(k[0].end, 0.4);
  const many = Array.from({ length: 21 }, (_, i) => ({ text: 'w' + i, start: i * 0.1, end: i * 0.1 + 0.05 }));
  assert.deepEqual(karaokeLine(cue(many, 0, 2.2)), [{ start: 0, end: 2.2, selStart: 0, selRange: 1 }]);
});

test('expandAuto: có mốc từng từ thì dùng, không có thì chia đều; clip thường giữ nguyên', () => {
  const [c] = karaokeLine(three(1.2), { fps: 10 });
  const r = expandAuto([Object.assign({ text: 'wait for it' }, c), { start: 5, end: 6, text: 'x', selStart: 0 }]);
  assert.deepEqual(r.map(x => [x.start, x.end, x.selStart, x.auto]), [[0, 0.4, 1, undefined], [0.4, 0.8, 2, undefined], [0.8, 1.2, 3, undefined], [5, 6, 0, undefined]]);
  assert.deepEqual(expandAuto([{ start: 0, end: 1, text: 'a b', auto: true }]).map(x => [x.start, x.end, x.selStart]), [[0, 0.5, 1], [0.5, 1, 2]]);
});
