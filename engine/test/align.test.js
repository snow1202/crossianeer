// engine/test/align.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { align, splitSentences, autoAligned } = require('../align');

// Sinh từ Whisper giả: mỗi từ 0.3 s, cách nhau 0.05 s, bắt đầu từ t0.
function W(text, t0 = 0, p = 0.9) {
  let t = t0;
  return text.split(' ').map(w => { const o = { text: w, start: +t.toFixed(2), end: +(t + 0.3).toFixed(2), p }; t += 0.35; return o; });
}
const texts = r => r.aligned.map(w => w.text).join(' ');

test('splitSentences: theo dấu kết câu và xuống dòng, không cắt số thập phân', () => {
  assert.deepEqual(splitSentences('Only $4.99 today. Buy now!\nLimited stock'), ['Only $4.99 today.', 'Buy now!', 'Limited stock']);
});

test('đọc đúng script: giữ chữ script, lấy timing Whisper', () => {
  const words = W('wait for it this serum changed everything');
  const r = align(words, 'Wait for it… this serum changed EVERYTHING.');
  assert.equal(texts(r), 'Wait for it… this serum changed EVERYTHING.');
  assert.equal(r.aligned[4].start, words[4].start);
  assert.ok(r.aligned.every(w => w.status === 'ok'));
  assert.equal(r.stats.matchPct, 100);
  assert.equal(r.missing.length, 0);
});

test('số trong script khớp chữ Whisper', () => {
  const words = W('in just seven days');
  const r = align(words, 'In just 7 days.');
  assert.equal(texts(r), 'In just 7 days.');
  assert.equal(r.aligned[2].start, words[2].start);
  assert.equal(r.aligned[2].end, words[2].end);
});

test('câu bị cắt khỏi video → missing', () => {
  const words = W('wait for it this serum changed everything').concat(W('buy it today', 5));
  const r = align(words, 'Wait for it. Dermatologist approved formula. This serum changed everything. Buy it today.');
  assert.deepEqual(r.missing.map(m => m.text), ['Dermatologist approved formula.']);
  assert.equal(texts(r), 'Wait for it. This serum changed everything. Buy it today.');
});

test('đảo đoạn: caption theo thứ tự lời nói', () => {
  const words = W('buy it today').concat(W('this serum changed everything', 2));
  const r = align(words, 'This serum changed everything. Buy it today.');
  assert.equal(texts(r), 'Buy it today. This serum changed everything.');
  assert.equal(r.missing.length, 0);
});

test('nói thêm ngoài script → extra (bỏ filler, bỏ p thấp)', () => {
  const words = W('wait for it').concat(W('um honestly', 1.2), [{ text: 'mumble', start: 2.0, end: 2.2, p: 0.2 }], W('this serum changed everything', 2.5));
  const r = align(words, 'Wait for it. This serum changed everything.');
  const extras = r.aligned.filter(w => w.status === 'extra').map(w => w.text);
  assert.deepEqual(extras, ['honestly']);
  assert.equal(r.stats.extraWords, 1);
});

test('Whisper nghe sai 1 từ → từ script vẫn có timing (khớp gần đúng hoặc nội suy)', () => {
  const words = W('the serum is dermatologyst approved');
  const r = align(words, 'The serum is dermatologist approved.');
  const w = r.aligned.find(x => x.text === 'dermatologist');
  assert.ok(w && w.start >= words[2].end && w.end <= words[4].start + 1e-9);
});

test('từ script không có trong audio giữa câu → interp nằm giữa hai từ kế bên', () => {
  const words = W('this serum changed everything');
  const r = align(words, 'This new serum changed everything.');
  const w = r.aligned.find(x => x.text === 'new');
  assert.equal(w.status, 'interp');
  assert.ok(w.start >= words[0].end - 1e-9 && w.end <= words[1].start + 1e-9);
  for (let i = 1; i < r.aligned.length; i++) assert.ok(r.aligned[i].start >= r.aligned[i - 1].start);
});

test('tiếng Việt: so khớp bỏ dấu, chữ ra giữ dấu', () => {
  const words = W('lan da rang ro chi sau bay ngay');
  const r = align(words, 'Làn da rạng rỡ chỉ sau 7 ngày.', { lang: 'vi' });
  assert.equal(texts(r).startsWith('Làn da rạng rỡ chỉ sau'), true);
  assert.equal(r.aligned[0].start, words[0].start);
});

test('script khác hẳn audio → matchPct thấp', () => {
  const r = align(W('hello everyone welcome back'), 'Completely unrelated sentence here.');
  assert.ok(r.stats.matchPct < 50);
});

test('autoAligned: chữ Whisper, tăng câu sau dấu chấm', () => {
  const a = autoAligned(W('hi there. buy now'));
  assert.deepEqual(a.map(w => w.sentence), [0, 0, 1, 1]);
  assert.ok(a.every(w => w.status === 'ok'));
});

test('từ ở đầu câu Whisper nghe khác chữ (FormaLift / Form-A-Lift, You’ll / You will) → lấy giờ từ lời nói ngay trước', () => {
  const words = W('what she noticed.', 7.6).concat(
    [{ text: 'Form-A-Lift', start: 9.1, end: 9.8, p: 0.6 }].concat(W('lifts the look', 9.9),
    [{ text: 'You', start: 13.2, end: 13.4, p: 0.9 }, { text: 'will', start: 13.5, end: 13.7, p: 0.9 }], W('enjoy an instant lift', 13.8)));
  const r = align(words, 'What she noticed.\nFormaLift lifts the look\nYou’ll enjoy an instant lift');
  const f = r.aligned.find(x => x.text === 'FormaLift');
  assert.equal(f.status, 'ok');
  assert.equal(f.start, 9.1);
  const y = r.aligned.find(x => x.text === 'You’ll');
  assert.equal(y.start, 13.2);
  assert.equal(y.status, 'ok');
  assert.deepEqual(r.aligned.filter(x => x.status === 'extra'), []);
});
