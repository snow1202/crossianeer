// engine/srt.js — xuất caption ra .srt (toSrt) và nhập phụ đề có sẵn (.srt / .vtt): giữ nguyên giờ và chữ trong file, không cần nghe lại.
// Từ khoá: bọc *dấu sao* trong file như ở script. Karaoke: file không có giờ từng từ → chia thời lượng dòng theo độ dài từ.
'use strict';
const { wordRanges, karaokeLine } = require('./karaoke');

function secs(s) {
  const m = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/.exec(s);
  if (!m) return null;
  return (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number((m[4] + '00').slice(0, 3)) / 1000;
}

// Văn bản .srt/.vtt → [{start, end, text}] theo giờ tăng dần. Bỏ thẻ <i>, {\an8}, dòng NOTE/STYLE của VTT.
function parseSubs(txt) {
  const out = [];
  String(txt || '').replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n\s*\n/).forEach(block => {
    const lines = block.split('\n');
    const at = lines.findIndex(l => l.includes('-->'));
    if (at < 0) return;
    const [a, b] = lines[at].split('-->');
    const start = secs(a), end = secs(b);
    if (start == null || end == null || end <= start) return;
    const text = lines.slice(at + 1).join(' ').replace(/<[^>]*>/g, '').replace(/\{\\[^}]*\}/g, '').replace(/\s+/g, ' ').trim();
    if (text) out.push({ start, end, text });
  });
  return out.sort((x, y) => x.start - y.start);
}

// Dòng có *từ khoá* → {text sạch, selStart (1-based), selRange}; không có → selStart 0.
function markSel(raw) {
  const toks = wordRanges(raw).map(([i, n]) => raw.substr(i, n));
  let from = -1, to = -1;
  toks.forEach((t, i) => {
    if (from < 0 && /^[^\w*]*\*/.test(t)) from = i;
    if (from >= 0 && to < 0 && /\*[^\w*]*$/.test(t) && (i > from || (t.match(/\*/g) || []).length >= 2)) to = i;
  });
  const text = raw.replace(/\*/g, '').replace(/\s+/g, ' ').trim();
  return from >= 0 && to >= 0 ? { text, selStart: from + 1, selRange: to - from + 1 } : { text, selStart: 0, selRange: 1 };
}

// opts: { highlight: 'none'|'keyword'|'karaoke', fps }
function subsCaptions(subs, opts) {
  const o = Object.assign({ highlight: 'keyword', fps: 30 }, opts || {});
  const cues = [], clips = [];
  subs.forEach((s, ci) => {
    const m = markSel(s.text);
    cues.push({ start: s.start, end: s.end, text: m.text });
    if (o.highlight === 'karaoke') {
      const ws = wordRanges(m.text).map(([i, n]) => m.text.substr(i, n));
      const tot = ws.reduce((a, w) => a + w.length + 1, 0) || 1;
      let t = s.start;
      const words = ws.map(w => { const r = { start: t }; t += (s.end - s.start) * (w.length + 1) / tot; return r; });
      karaokeLine({ start: s.start, end: s.end, text: m.text, words }, { fps: o.fps }).forEach(k => clips.push(Object.assign({ text: m.text, cue: ci }, k)));
    } else {
      const sel = o.highlight === 'keyword' ? { selStart: m.selStart, selRange: m.selRange } : { selStart: 0, selRange: 1 };
      clips.push(Object.assign({ start: s.start, end: s.end, text: m.text, cue: ci }, sel));
    }
  });
  return { cues, clips, stats: { scriptWords: 0, matched: 0, matchPct: 100, missingSentences: 0, extraWords: 0 }, missing: [], extra: [] };
}

// Các dòng caption → văn bản .srt. Giờ tính từ đầu sequence; dòng sau bắt đầu sớm hơn thì dòng trước kết thúc ngay đó (nhiều nơi không nhận dòng chồng giờ).
function toSrt(cues) {
  const two = n => String(n).padStart(2, '0');
  const tc = ms => two(Math.floor(ms / 3600000)) + ':' + two(Math.floor(ms / 60000) % 60) + ':' + two(Math.floor(ms / 1000) % 60) + ',' + String(ms % 1000).padStart(3, '0');
  const ms = v => Math.max(0, Math.round(v * 1000));
  const l = (cues || []).map(c => ({ a: ms(c.start), b: ms(c.end), t: String(c.text || '').replace(/\s+/g, ' ').trim() })).filter(c => c.t && c.b > c.a).sort((x, y) => x.a - y.a);
  l.forEach((c, i) => { const n = l[i + 1]; if (n && n.a < c.b && n.a > c.a) c.b = n.a; });
  return l.map((c, i) => (i + 1) + '\n' + tc(c.a) + ' --> ' + tc(c.b) + '\n' + c.t + '\n').join('\n');
}

module.exports = { toSrt, parseSubs, markSel, subsCaptions };
