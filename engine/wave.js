// engine/wave.js — đọc waveform để biết tiếng nói thật sự dứt lúc nào.
// Transcribe hay báo hết từ sớm hơn âm thanh (tới 0,5 giây trước chỗ ngừng) → cắt clip theo nó sẽ mất chữ khi người đọc chưa dứt tiếng.
'use strict';

// WAV PCM 16 bit → { db: độ to từng 10 ms, step }. Không đọc được → null.
function levels(buf) {
  if (!buf || buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  let p = 12, sr = 16000, ch = 1, bits = 16, at = 0, len = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4), n = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') { ch = buf.readUInt16LE(p + 10); sr = buf.readUInt32LE(p + 12); bits = buf.readUInt16LE(p + 22); }
    if (id === 'data') { at = p + 8; len = Math.min(n, buf.length - at); break; }
    p += 8 + n + (n & 1);
  }
  if (!len || bits !== 16) return null;
  const hop = Math.round(sr / 100) * ch, n = Math.floor(len / 2 / hop), db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let q = 0;
    for (let k = 0; k < hop; k++) { const v = buf.readInt16LE(at + (i * hop + k) * 2); q += v * v; }
    db[i] = 10 * Math.log10(q / hop + 1);
  }
  return { db, step: 0.01 };
}

// Thêm `sound` = giờ tiếng thật sự dứt, cho các từ đứng trước một khoảng ngừng. Không đổi start / end (chia dòng vẫn như cũ).
// Nền có nhạc nên không lúc nào im → không thêm gì, dùng giờ của Transcribe.
function markSoundEnds(words, lv, opts) {
  const o = Object.assign({ gap: 0.3, reach: 0.8, hold: 0.12 }, opts || {});
  if (!lv || !lv.db.length) return words;
  const s = Float32Array.from(lv.db).sort(), floor = s[Math.floor(s.length * 0.05)], top = s[Math.floor(s.length * 0.9)];
  if (top - floor < 12) return words;
  const th = Math.max(floor + 6, top - 30), hold = Math.round(o.hold / lv.step);
  return words.map((w, i) => {
    const nx = words[i + 1], lim = Math.min(nx ? nx.start : Infinity, w.end + o.reach, lv.db.length * lv.step);
    if (nx && nx.start - w.end < o.gap) return w;
    let quiet = 0;
    for (let k = Math.floor(w.end / lv.step); k < lim / lv.step; k++) {
      quiet = lv.db[k] > th ? 0 : quiet + 1;
      if (quiet >= hold) return Object.assign({}, w, { sound: Math.max(w.end, +((k - hold + 1) * lv.step).toFixed(2)) });
    }
    return nx && lim >= nx.start - 1e-6 ? Object.assign({}, w, { sound: nx.start }) : w;
  });
}

module.exports = { levels, markSoundEnds };
