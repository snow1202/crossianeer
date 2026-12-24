// engine/glossary.js — từ điển riêng: "Từ đúng = biến thể nghe sai, ..." áp lên chữ Whisper.
'use strict';
const { tokenize, normSeq } = require('./normalize');

function parseGlossary(txt) {
  const rules = [];
  let ignored = 0;
  String(txt || '').split(/\r?\n/).forEach(line => {
    const s = line.replace(/#.*$/, '').trim();
    if (!s) return;
    const m = s.match(/^(.+?)\s*(?:=|:|→|\t)\s*(.+)$/);
    if (!m) { ignored++; return; }
    const variants = m[2].split(',').map(v => v.trim()).filter(Boolean);
    if (!m[1].trim() || !variants.length) { ignored++; return; }
    rules.push({ correct: m[1].trim(), variants });
  });
  return { rules, ignored };
}

function applyGlossary(words, rules, lang) {
  const L = lang || 'en';
  const key = s => normSeq(tokenize(s), L).map(x => x.n).join(' ');
  const vs = [];
  (rules || []).forEach(r => r.variants.concat([r.correct]).forEach(v => {
    const k = key(v);
    if (k) vs.push({ k, len: k.split(' ').length, correct: r.correct });
  }));
  vs.sort((a, b) => b.len - a.len);
  const nw = words.map(w => key(w.text));
  const out = [];
  for (let i = 0; i < words.length;) {
    let hit = null;
    for (const v of vs) {
      if (i + v.len > words.length) continue;
      if (nw.slice(i, i + v.len).join(' ') === v.k) { hit = v; break; }
    }
    if (!hit) { out.push(Object.assign({}, words[i])); i++; continue; }
    const last = words[i + hit.len - 1];
    const tail = (String(last.text).match(/[^\p{L}\p{N}]+$/u) || [''])[0];
    out.push(Object.assign({}, words[i], { text: hit.correct + tail, end: last.end }));
    i += hit.len;
  }
  return out;
}

module.exports = { parseGlossary, applyGlossary };
