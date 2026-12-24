// engine/pipeline.js — lời Whisper (+ script) → cue + danh sách clip MOGRT cần đặt.
'use strict';
const { align, autoAligned } = require('./align');
const { segment } = require('./segment');
const { karaokeLine } = require('./karaoke');
const { parseMarks, keywordSel } = require('./keywords');
const { snapCues } = require('./snap');
const { parseGlossary, applyGlossary } = require('./glossary');

// opts: { words, script?, lang='en', glossary? (txt), layout?, highlight: 'karaoke'|'keyword'|'none', cuts?, snap=0.35 }
function buildCaptions(opts) {
  const o = opts || {};
  const lang = o.lang || 'en';
  const layout = Object.assign({}, o.layout || {});
  let words = o.words || [];
  if (o.glossary) words = applyGlossary(words, parseGlossary(o.glossary).rules, lang);

  let aligned, missing = [], stats, marks = [];
  if (o.script && String(o.script).trim()) {
    const pm = parseMarks(o.script);
    marks = pm.marks;
    const r = align(words, pm.clean, { lang });
    aligned = r.aligned; missing = r.missing; stats = r.stats;
  } else {
    aligned = autoAligned(words);
    stats = { scriptWords: 0, matched: aligned.length, matchPct: 100, missingSentences: 0, extraWords: 0 };
  }

  let cues = segment(aligned, layout);
  if (o.cuts && o.cuts.length && o.snap !== 0) {
    const snapped = snapCues(cues, o.cuts, o.snap == null ? 0.35 : o.snap, layout.fps || 30);
    cues = cues.map((c, i) => Object.assign(c, { snapped: snapped[i].end !== c.end, start: snapped[i].start, end: snapped[i].end }));
  }

  const clips = [], sound = new Map((o.words || []).filter(w => w.sound).map(w => [w.end, w.sound]));
  cues.forEach((cue, ci) => {
    if (o.highlight === 'karaoke') {
      karaokeLine(cue, { fps: layout.fps || 30, sound, limit: cues[ci + 1] ? cues[ci + 1].start : Infinity }).forEach(k => clips.push(Object.assign({ text: cue.text, cue: ci }, k)));
    } else {
      const sel = o.highlight === 'keyword' ? keywordSel(cue, marks) : { selStart: 0, selRange: 1 };
      clips.push(Object.assign({ start: cue.start, end: cue.end, text: cue.text, cue: ci }, sel));
    }
  });
  const extra = aligned.filter(w => w.status === 'extra').map(w => ({ text: w.text, start: w.start, end: w.end }));
  return { cues: cues.map(c => ({ start: c.start, end: c.end, text: c.text, warn: c.warn })), clips, stats, missing, extra };
}

module.exports = { buildCaptions };
