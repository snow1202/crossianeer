// engine/segment.js — AlignedWord[] → dòng caption (Cue) theo luật của preset.
//   breakAt 'rules' (mặc định): ngắt theo maxWords / maxChars / dấu câu / khoảng ngừng.
//   breakAt 'sentence': mỗi câu (dòng script) là một caption; dài quá maxChars thì chia theo luật ngắt dòng (linebreak.js).
'use strict';
const { splitTokens } = require('./linebreak');

const END = /[.!?…]["')\]]*$/;
const SOFT = /[,;:–—]["')\]]*$/;

function segment(aligned, layout) {
  const L = Object.assign({
    maxWords: 3, maxChars: 18, minDur: 0.4, pauseSplit: 0.25, maxGap: 1.0, tailPad: 0.3,
    fps: 30, case: 'as-is', includeExtra: false, breakAt: 'rules',
  }, layout || {});
  const ws = aligned.filter(w => L.includeExtra || w.status !== 'extra');
  const charsOf = arr => arr.reduce((p, w) => p + w.text.length, 0) + Math.max(0, arr.length - 1);

  const lines = [];
  let cur = [];
  if (L.breakAt === 'sentence') {
    ws.forEach(w => {
      if (cur.length && w.sentence !== cur[cur.length - 1].sentence) { lines.push(cur); cur = []; }
      cur.push(w);
    });
    if (cur.length) lines.push(cur);
    const out = [];
    // Dòng dài hơn maxChars: chia bằng bộ ngắt theo luật (sau dấu câu, không để từ chức năng cuối dòng, cân độ dài).
    const split = ln => {
      if (ln.length < 2 || charsOf(ln) <= L.maxChars) { out.push(ln); return; }
      let k = 0;
      splitTokens(ln.map(w => w.text), L.maxChars).forEach(part => {
        const n = part.split(' ').length;
        out.push(ln.slice(k, k + n)); k += n;
      });
    };
    lines.forEach(split);
    return toCues(out, L);
  }
  ws.forEach(w => {
    if (cur.length) {
      const prev = cur[cur.length - 1];
      const brk = cur.length >= L.maxWords
        || charsOf(cur) + 1 + w.text.length > L.maxChars
        || END.test(prev.text)
        || (SOFT.test(prev.text) && cur.length >= Math.ceil(L.maxWords / 2))
        || (w.start - prev.end >= L.pauseSplit)
        || (w.sentence !== prev.sentence && w.sentence !== -1 && prev.sentence !== -1);
      if (brk) { lines.push(cur); cur = []; }
    }
    cur.push(w);
  });
  if (cur.length) lines.push(cur);

  // Từ ngắn (≤ 3 chữ cái) đứng một mình ở cuối câu → nhập vào dòng trước cùng câu.
  for (let k = lines.length - 1; k > 0; k--) {
    const ln = lines[k], pv = lines[k - 1], last = pv[pv.length - 1];
    if (ln.length === 1
      && ln[0].text.replace(/[^\p{L}\p{N}]/gu, '').length <= 3
      && END.test(ln[0].text)
      && !END.test(last.text)
      && last.sentence === ln[0].sentence
      && ln[0].start - last.end < L.pauseSplit
      && charsOf(pv.concat(ln)) <= L.maxChars + 4) {
      pv.push(ln[0]);
      lines.splice(k, 1);
    }
  }

  return toCues(lines, L);
}

function toCues(lines, L) {
  const fr = t => Math.round(t * L.fps) / L.fps;
  const cues = lines.map(ln => ({ start: ln[0].start, end: ln[ln.length - 1].end, words: ln }));
  cues.forEach((c, k) => {
    const next = cues[k + 1];
    if (next && next.start - c.end <= L.maxGap) c.end = next.start;
    else c.end = next ? Math.min(c.end + L.tailPad, next.start) : c.end + L.tailPad;
    if (c.end - c.start < L.minDur) c.end = next ? Math.min(c.start + L.minDur, next.start) : c.start + L.minDur;
  });

  return cues.map(c => {
    let text = c.words.map(w => w.text).join(' ');
    if (L.case === 'upper') text = text.toUpperCase();
    const warn = c.words.some(w => w.status === 'extra') ? 'extra'
      : (c.words.some(w => w.status === 'interp') ? 'interp' : null);
    const start = fr(c.start);
    let end = fr(c.end);
    if (end <= start) end = start + 1 / L.fps;
    return { start, end, text, words: c.words, warn };
  });
}

module.exports = { segment };
