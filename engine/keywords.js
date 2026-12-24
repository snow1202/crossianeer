// engine/keywords.js — từ khoá highlight cả dòng ("pop từ khoá"): trong script đánh dấu *từ khoá*.
'use strict';
const { splitSentences } = require('./align');
const { tokenize } = require('./normalize');

// Script có dấu * → {clean, marks:[{sentence, from, to}]} (chỉ số từ trong câu, 0-based, theo câu của splitSentences).
function parseMarks(script) {
  const clean = String(script || '').replace(/\*/g, '');
  const marks = [];
  splitSentences(script).forEach((sent, si) => {
    let open = -1;
    tokenize(sent).forEach((tok, i) => {
      const starts = /^[^\w*]*\*/.test(tok), ends = /\*[^\w*]*$/.test(tok) && (!starts || (tok.match(/\*/g) || []).length >= 2);
      if (starts && open < 0) open = i;
      if (ends && open >= 0) { marks.push({ sentence: si, from: open, to: i }); open = -1; }
    });
  });
  return { clean, marks };
}

// Highlight cho 1 cue: từ khoá đầu tiên nằm trong cue → {selStart (1-based), selRange}; không có → tắt.
function keywordSel(cue, marks) {
  for (const m of marks || []) {
    const pos = [];
    cue.words.forEach((w, i) => { if (w.sentence === m.sentence && w.idx >= m.from && w.idx <= m.to) pos.push(i); });
    if (pos.length) return { selStart: pos[0] + 1, selRange: pos[pos.length - 1] - pos[0] + 1 };
  }
  return { selStart: 0, selRange: 1 };
}

module.exports = { parseMarks, keywordSel };
