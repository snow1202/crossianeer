// engine/whisper.js — JSON của py/transcribe.py → Word[] (giây, cộng offset timeline).
'use strict';

function fromMlx(json, offset) {
  const off = offset || 0;
  const out = [];
  ((json && json.segments) || []).forEach(s => (s.words || []).forEach(w => {
    const raw = String(w.word || '');
    const text = raw.trim();
    if (!text) return;
    const p = w.probability == null ? null : Number(w.probability);
    // Mảnh không có dấu cách đầu ("-Lift", ".99.", "%") là phần sau của từ trước.
    if (out.length && !/^\s/.test(raw)) {
      const prev = out[out.length - 1];
      prev.text += text;
      prev.end = +(Number(w.end) + off).toFixed(3);
      if (p != null) prev.p = prev.p == null ? p : Math.min(prev.p, p);
      return;
    }
    out.push({
      text,
      start: +(Number(w.start) + off).toFixed(3),
      end: +(Number(w.end) + off).toFixed(3),
      p,
    });
  }));
  return out;
}

module.exports = { fromMlx };
