'use strict';
const test = require('node:test');
const assert = require('node:assert');
const S = require('../srt');

const SRT = '\uFEFF1\r\n00:00:01,000 --> 00:00:02,500\r\nMy friend <i>stopped</i> me\r\n\r\n2\r\n00:00:02,500 --> 00:00:04,000\r\nand *THIS* is\r\nwhat she noticed\r\n\r\n3\r\n00:00:05,000 --> 00:00:04,000\r\nbad\r\n';
const VTT = 'WEBVTT\n\nNOTE x\n\n00:01.000 --> 00:02.000 align:center\n{\\an8}Hello there\n\n01:00:00.500 --> 01:00:01.250\nLate line\n';

test('đọc srt / vtt: giờ, ghép nhiều dòng, bỏ thẻ, bỏ cue lỗi', () => {
  assert.deepEqual(S.parseSubs(SRT), [{ start: 1, end: 2.5, text: 'My friend stopped me' }, { start: 2.5, end: 4, text: 'and *THIS* is what she noticed' }]);
  assert.deepEqual(S.parseSubs(VTT), [{ start: 1, end: 2, text: 'Hello there' }, { start: 3600.5, end: 3601.25, text: 'Late line' }]);
});

test('từ khoá bọc * → selStart/range, chữ sạch', () => {
  assert.deepEqual(S.markSel('and *THIS* is it'), { text: 'and THIS is it', selStart: 2, selRange: 1 });
  assert.deepEqual(S.markSel('get *69% OFF*, now'), { text: 'get 69% OFF, now', selStart: 2, selRange: 2 });
  assert.deepEqual(S.markSel('plain line'), { text: 'plain line', selStart: 0, selRange: 1 });
});

test('karaoke từ .srt: mỗi dòng một clip đúng giờ của file; mốc từng từ theo độ dài từ', () => {
  const r = S.subsCaptions([{ start: 0, end: 2, text: 'a bbb cc' }], { highlight: 'karaoke', fps: 30 });
  assert.deepEqual(r.clips.map(c => [c.start, c.end, c.auto]), [[0, 2, true]]);
  const k = r.clips[0].parts;
  assert.deepEqual(k.map(c => c.selStart), [1, 2, 3]);
  assert.equal(k[0].start, 0); assert.equal(k[2].end, 2);
  assert.ok(k[1].end - k[1].start > k[0].end - k[0].start);
});

test('xuất .srt: đúng dạng giờ, bỏ dòng trống, không chồng giờ, đọc lại ra y như cũ', () => {
  assert.equal(S.toSrt([{ start: 1, end: 2.5, text: 'Kem dưỡng ẩm' }, { start: 3661.0004, end: 3662.9996, text: 'Late  line' }]),
    '1\n00:00:01,000 --> 00:00:02,500\nKem dưỡng ẩm\n\n2\n01:01:01,000 --> 01:01:03,000\nLate line\n');
  const cues = [{ start: 0, end: 1.2, text: 'a b' }, { start: 1.1, end: 2, text: 'c' }, { start: 2, end: 2, text: 'rỗng giờ' }, { start: 3, end: 4, text: ' ' }];
  assert.deepEqual(S.parseSubs(S.toSrt(cues)), [{ start: 0, end: 1.1, text: 'a b' }, { start: 1.1, end: 2, text: 'c' }]);
  assert.equal(S.toSrt([]), '');
});
