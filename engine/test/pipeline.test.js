'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ffmpegArgs } = require('../timeline-audio');
const { parseMarks, keywordSel } = require('../keywords');
const { snapCues } = require('../snap');
const { buildCaptions } = require('../pipeline');

function W(text, t0 = 0) {
  let t = t0;
  return text.split(' ').map(w => { const o = { text: w, start: +t.toFixed(2), end: +(t + 0.3).toFixed(2), p: 0.9 }; t += 0.35; return o; });
}

test('ffmpegArgs: cắt theo in/out, dời theo giờ timeline, trộn', () => {
  const a = ffmpegArgs([{ path: '/a.mp3', start: 9, end: 13.3, in: 8.7 }, { path: '/b.mp4', start: 0, end: 9, in: 0 }, { path: '/c', start: 5, end: 5 }], '/o.wav');
  const s = a.join(' ');
  assert.ok(s.includes('-ss 8.7 -t 4.3 -i /a.mp3'));
  assert.ok(s.includes('-ss 0 -t 9 -i /b.mp4'));
  assert.ok(!s.includes('/c'));
  assert.ok(s.includes('adelay=9000:all=1'));
  assert.ok(s.includes('amix=inputs=2:normalize=0'));
  assert.equal(a[a.length - 1], '/o.wav');
});

test('ffmpegArgs: speed 2 → đọc gấp đôi nguồn, atempo; không clip → lỗi', () => {
  const s = ffmpegArgs([{ path: '/a', start: 0, end: 2, in: 1, speed: 2 }], '/o.wav').join(' ');
  assert.ok(s.includes('-ss 1 -t 4 -i /a'));
  assert.ok(s.includes('atempo=2'));
  assert.throws(() => ffmpegArgs([], '/o.wav'), /Không có clip audio/);
});

test('parseMarks: *từ khoá* theo câu, bỏ dấu sao', () => {
  const r = parseMarks('and *THIS* is what she noticed\nyour *PERFECT CURVE*');
  assert.equal(r.clean, 'and THIS is what she noticed\nyour PERFECT CURVE');
  assert.deepEqual(r.marks, [{ sentence: 0, from: 1, to: 1 }, { sentence: 1, from: 1, to: 2 }]);
});

test('keywordSel: vị trí từ khoá trong cue (1-based)', () => {
  const cue = { words: [{ sentence: 1, idx: 0 }, { sentence: 1, idx: 1 }, { sentence: 1, idx: 2 }] };
  assert.deepEqual(keywordSel(cue, [{ sentence: 1, from: 1, to: 2 }]), { selStart: 2, selRange: 2 });
  assert.deepEqual(keywordSel(cue, []), { selStart: 0, selRange: 1 });
});

test('snapCues: hít mép vào điểm cắt gần trong 0.35s, cue kề vẫn liền', () => {
  const cues = [{ start: 7.33, end: 9.13 }, { start: 9.13, end: 10.47 }, { start: 31.67, end: 34.8 }];
  const out = snapCues(cues, [9, 10.43, 32.2, 34.2], 0.35, 30);
  assert.equal(out[0].end, 9); assert.equal(out[1].start, 9);
  assert.equal(out[1].end, 10.43);
  assert.equal(out[2].start, 31.67);   // 32.2 xa hơn 0.35
  assert.equal(out[2].end, 34.8);      // 34.2 lệch 0.6
});

test('buildCaptions: script có *từ khoá*, ngắt theo dòng, highlight keyword', () => {
  const words = W('and this is what she noticed').concat(W('your perfect curve', 3));
  const r = buildCaptions({ words, script: 'and *THIS* is what she noticed\nyour *PERFECT CURVE*', highlight: 'keyword', layout: { breakAt: 'sentence', maxChars: 40 } });
  assert.equal(r.stats.matchPct, 100);
  assert.deepEqual(r.clips.map(c => [c.text, c.selStart, c.selRange]), [['and THIS is what she noticed', 2, 1], ['your PERFECT CURVE', 2, 2]]);
});

test('buildCaptions: karaoke mỗi dòng một clip, kèm mốc từng từ cho file không có bản karaoke', () => {
  const r = buildCaptions({ words: W('buy it now'), highlight: 'karaoke', layout: { maxWords: 3 } });
  assert.deepEqual(r.clips.map(c => [c.text, c.auto, c.selStart]), [['buy it now', true, 1]]);
  assert.deepEqual(r.clips[0].parts.map(c => c.selStart), [1, 2, 3]);
  assert.equal(r.cues.length, 1);
});
