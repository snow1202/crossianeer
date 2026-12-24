// engine/test/segment.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { segment } = require('../segment');

function A(text, t0 = 0, sentence = 0, status = 'ok') {
  let t = t0;
  return text.split(' ').map(w => { const o = { text: w, start: +t.toFixed(3), end: +(t + 0.3).toFixed(3), status, sentence }; t += 0.32; return o; });
}

test('tối đa maxWords từ mỗi dòng, ngắt ở dấu kết câu', () => {
  const c = segment(A('wait for it. this serum changed everything', 0), { maxWords: 3, maxChars: 40 });
  assert.deepEqual(c.map(x => x.text), ['wait for it.', 'this serum changed', 'everything']);
});

test('maxChars giới hạn độ dài', () => {
  const c = segment(A('dermatologist approved formula', 0), { maxWords: 5, maxChars: 20 });
  assert.deepEqual(c.map(x => x.text), ['dermatologist', 'approved formula']);
});

test('khoảng ngừng >= pauseSplit thì ngắt', () => {
  const w = A('so good', 0).concat(A('right now', 2));
  assert.deepEqual(segment(w, { maxWords: 5, maxChars: 40 }).map(x => x.text), ['so good', 'right now']);
});

test('timing: nối liền khi khoảng lặng <= maxGap, trống khi dài hơn, dòng cuối +tailPad, làm tròn frame', () => {
  const w = A('one two', 0).concat(A('three four', 1.0), A('five six', 5));
  const c = segment(w, { maxWords: 2, maxChars: 40, fps: 30 });
  assert.equal(c[0].end, c[1].start);
  assert.ok(c[1].end < c[2].start - 1);
  assert.equal(c[2].end, Math.round((5 + 0.32 + 0.3 + 0.3) * 30) / 30);
  c.forEach(x => assert.ok(Math.abs(x.start * 30 - Math.round(x.start * 30)) < 1e-6));
});

test('dòng tối thiểu minDur', () => {
  const c = segment([{ text: 'Hi.', start: 0, end: 0.1, status: 'ok', sentence: 0 }], { fps: 30 });
  assert.ok(c[0].end - c[0].start >= 0.4 - 1e-9);
});

test('từ ngắn mồ côi cuối câu nhập vào dòng trước', () => {
  const c = segment(A('this changed my life. wow', 0), { maxWords: 4, maxChars: 30 });
  assert.equal(c[0].text, 'this changed my life.');
  const c2 = segment(A('i love it so. yes', 0, 0), { maxWords: 3, maxChars: 30 });
  assert.deepEqual(c2.map(x => x.text), ['i love it so.', 'yes']);
});

test('bỏ extra mặc định, includeExtra thì giữ và gắn warn', () => {
  const w = A('buy now', 0).concat(A('honestly', 0.7, -1, 'extra'));
  assert.deepEqual(segment(w, { maxWords: 3 }).map(x => x.text), ['buy now']);
  const c = segment(w, { maxWords: 3, includeExtra: true });
  assert.equal(c.length, 1);
  assert.equal(c[0].warn, 'extra');
});

test('case upper', () => {
  assert.equal(segment(A('wait for it'), { case: 'upper' })[0].text, 'WAIT FOR IT');
});

test('breakAt sentence: mỗi câu/dòng script là một caption, chỉ chia khi dài quá maxChars', () => {
  const w = A('my friend stopped me at book club', 0, 0).concat(A('did you lose weight?', 3, 1), A('one two three four five six seven eight nine ten', 5, 2));
  const c = segment(w, { breakAt: 'sentence', maxChars: 40 });
  assert.deepEqual(c.map(x => x.text), ['my friend stopped me at book club', 'did you lose weight?', 'one two three four five', 'six seven eight nine ten']);
});
