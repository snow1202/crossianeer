'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { levels, markSoundEnds } = require('../wave');
const { buildCaptions } = require('../pipeline');

// loud: các đoạn [từ, tới] giây có tiếng.
function wav(sec, loud, noise = 2) {
  const n = sec * 16000, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / 16000, on = loud.some(([a, z]) => t >= a && t < z); b.writeInt16LE(Math.round((on ? 8000 : noise) * Math.sin(i * 0.3)), 44 + i * 2); }
  return b;
}
const words = [{ text: 'Relief', start: 0.2, end: 0.6 }, { text: 'today.', start: 0.6, end: 1.0 }, { text: 'Try', start: 2.5, end: 2.8 }];

test('tiếng dứt sau mốc Transcribe → lấy theo waveform; từ không đứng trước khoảng ngừng thì thôi', () => {
  const r = markSoundEnds(words, levels(wav(4, [[0.2, 1.4], [2.5, 3]])));
  assert.equal(r[0].sound, undefined);
  assert.ok(Math.abs(r[1].sound - 1.4) <= 0.02, 'sound = ' + r[1].sound);
  assert.deepEqual(r.map(w => w.end), words.map(w => w.end));
});

test('nền nhạc không lúc nào im hoặc file hỏng → giữ giờ của Transcribe', () => {
  assert.equal(markSoundEnds(words, levels(wav(4, [[0, 4]]))), words);
  assert.equal(markSoundEnds(words, levels(Buffer.from('hỏng'))), words);
});

test('karaoke: clip kết thúc ngay sau khi tiếng dứt', () => {
  const ws = markSoundEnds(words, levels(wav(4, [[0.2, 1.4], [2.5, 3]])));
  const r = buildCaptions({ words: ws, highlight: 'karaoke', layout: { maxWords: 4, fps: 30 } });
  assert.ok(r.clips[0].end >= 1.45 && r.clips[0].end <= 1.56, 'end = ' + r.clips[0].end);
});
