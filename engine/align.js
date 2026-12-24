// engine/align.js — căn script vào lời Whisper. Mỗi câu script tìm độc lập (fitting alignment) nên đảo đoạn vẫn khớp;
// câu điểm thấp → missing; từ Whisper ngoài mọi câu → extra. Chữ ra là chữ script, timing lấy từ Whisper.
'use strict';
const { tokenize, normSeq } = require('./normalize');

const MATCH = 2, FUZZY = 1, MISMATCH = -1, GAP = -1;
const FILLERS = new Set(['um', 'uh', 'uhm', 'erm', 'hmm', 'mm', 'ah', 'eh']);
const END_RE = /[.!?…]["')\]]*$/;

function lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

function sim(a, b) {
  if (a === b) return MATCH;
  const L = Math.max(a.length, b.length);
  if (L >= 4 && lev(a, b) / L <= 0.25) return FUZZY;
  return MISMATCH;
}

function splitSentences(script) {
  const out = [];
  String(script || '').split(/\r?\n/).forEach(line => {
    line.split(/(?<=[.!?…]["')\]]*)\s+/).forEach(p => {
      const t = p.trim();
      if (t) out.push(t);
    });
  });
  return out;
}

// Khớp TRỌN câu s vào một đoạn liền của W (đầu/cuối đoạn trong W tự do).
// masked[j] = true → vị trí j đã thuộc câu khác, không cho khớp.
function fit(s, W, masked) {
  const m = s.length, n = W.length, w1 = n + 1;
  const H = new Float64Array((m + 1) * w1);
  const T = new Uint8Array((m + 1) * w1);   // 1 chéo, 2 lên (từ script không khớp), 3 trái (bỏ từ Whisper)
  const sc = (i, j) => (masked && masked[j] ? MISMATCH * 2 : sim(s[i].n, W[j].n));
  for (let i = 1; i <= m; i++) { H[i * w1] = i * GAP; T[i * w1] = 2; }
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      let best = H[(i - 1) * w1 + j - 1] + sc(i - 1, j - 1), t = 1;
      const up = H[(i - 1) * w1 + j] + GAP;
      if (up > best) { best = up; t = 2; }
      const left = H[i * w1 + j - 1] + GAP;
      if (left > best) { best = left; t = 3; }
      H[i * w1 + j] = best;
      T[i * w1 + j] = t;
    }
  }
  let bj = 0, bs = -Infinity;
  for (let j = 0; j <= n; j++) if (H[m * w1 + j] > bs) { bs = H[m * w1 + j]; bj = j; }
  const pairs = [];
  let i = m, j = bj;
  while (i > 0) {
    const t = j === 0 ? 2 : T[i * w1 + j];
    if (t === 1) {
      if (sc(i - 1, j - 1) > 0) pairs.push([i - 1, j - 1]);
      i--; j--;
    } else if (t === 2) i--;
    else j--;
  }
  pairs.reverse();
  return { score: m ? Math.max(0, bs) / (MATCH * m) : 0, pairs };
}

// Từ chưa có timing (start = null) → chia khoảng giữa hai từ kế bên theo số ký tự.
function interpolate(items) {
  const n = items.length;
  for (let a = 0; a < n; a++) {
    if (items[a].start != null) continue;
    let b = a;
    while (b < n && items[b].start == null) b++;
    const run = items.slice(a, b);
    const chars = run.map(x => Math.max(1, x.text.length));
    const total = chars.reduce((p, c) => p + c, 0);
    const est = total * 0.06;
    let from = a > 0 ? items[a - 1].end : null;
    let to = b < n ? items[b].start : null;
    if (from == null) from = Math.max(0, to - est);
    if (to == null) to = from + est;
    if (to < from) to = from;
    let t = from;
    run.forEach((x, k) => { x.start = t; t += (to - from) * chars[k] / total; x.end = t; });
    a = b - 1;
  }
}

// Ô chữ chưa khớp ở ĐẦU / CUỐI câu (Whisper viết khác: "Form-A-Lift" ↔ "FormaLift", "You will" ↔ "You’ll")
// → lấy giờ từ các từ Whisper liền kề chưa thuộc câu nào (tối đa 3 từ / ô chữ, cách nhau < 1 s).
function absorbEdges(items, words, lo, hi, usedW, lang) {
  const isFree = k => k >= 0 && k < words.length && !usedW.has(k)
    && normSeq([words[k].text], lang).some(t => !FILLERS.has(t.n));
  const letters = s => String(s).replace(/[^\p{L}\p{N}]/gu, '').length;
  const budget = run => 2 * run.reduce((a, x) => a + letters(x.text), 0) + 2;
  const take = (run, ks) => {
    if (!run.length || !ks.length) return;
    const t0 = words[ks[0]].start, t1 = words[ks[ks.length - 1]].end;
    const chars = run.map(x => Math.max(1, x.text.length)), total = chars.reduce((a, b) => a + b, 0);
    let t = t0;
    run.forEach((x, i) => { x.start = t; t += (t1 - t0) * chars[i] / total; x.end = t; x.status = 'ok'; });
    ks.forEach(k => usedW.add(k));
  };
  let a = 0;
  while (a < items.length && items[a].status === 'interp') a++;
  if (a > 0 && a < items.length) {
    const ks = [], max = budget(items.slice(0, a));
    let used = 0;
    for (let k = lo - 1; isFree(k) && ks.length < 3 * a; k--) {
      const next = ks.length ? words[ks[0]] : items[a];
      if (next.start - words[k].end > 1.0 || END_RE.test(words[k].text)) break;
      used += letters(words[k].text);
      if (used > max) break;
      ks.unshift(k);
    }
    take(items.slice(0, a), ks);
  }
  let b = items.length;
  while (b > 0 && items[b - 1].status === 'interp') b--;
  if (b < items.length && b > 0) {
    const run = items.slice(b), ks = [], max = budget(run);
    let used = 0;
    for (let k = hi + 1; isFree(k) && ks.length < 3 * run.length; k++) {
      const prev = ks.length ? words[ks[ks.length - 1]] : items[b - 1];
      if (words[k].start - prev.end > 1.0) break;
      used += letters(words[k].text);
      if (used > max) break;
      ks.push(k);
      if (END_RE.test(words[k].text)) break;
    }
    take(run, ks);
  }
}

function align(words, script, opts) {
  const o = opts || {};
  const lang = o.lang || 'en';
  const minScore = o.minScore == null ? 0.5 : o.minScore;
  const minExtraP = o.minExtraP == null ? 0.5 : o.minExtraP;

  const W = [];
  words.forEach((w, wi) => normSeq([w.text], lang).forEach(t => W.push({ n: t.n, w: wi })));

  const sentences = splitSentences(script).map((text, si) => {
    const raw = tokenize(text);
    return { si, text, raw, s: normSeq(raw, lang) };
  });

  // Câu điểm cao giữ vùng audio trước; câu sau đụng vùng đã chiếm thì tìm lại ở vùng trống.
  const masked = new Array(W.length).fill(false);
  const results = new Array(sentences.length).fill(null);
  const first = sentences.map(S => ({ S, r: fit(S.s, W, null) })).sort((a, b) => b.r.score - a.r.score);
  for (const { S, r: r0 } of first) {
    let r = r0;
    if (r.pairs.some(([, j]) => masked[j])) r = fit(S.s, W, masked);
    if (r.score < minScore || !r.pairs.length) continue;
    const lo = r.pairs[0][1], hi = r.pairs[r.pairs.length - 1][1];
    for (let j = lo; j <= hi; j++) masked[j] = true;
    results[S.si] = r;
  }

  const aligned = [], missing = [];
  const usedW = new Set();
  results.forEach(r => {
    if (!r) return;
    for (let k = W[r.pairs[0][1]].w; k <= W[r.pairs[r.pairs.length - 1][1]].w; k++) usedW.add(k);
  });
  let totalTok = 0, matchedTok = 0;
  sentences.forEach(S => {
    totalTok += S.raw.length;
    const r = results[S.si];
    if (!r) { missing.push({ sentence: S.si, text: S.text }); return; }
    const lo = W[r.pairs[0][1]].w, hi = W[r.pairs[r.pairs.length - 1][1]].w;
    const span = S.raw.map(() => null);
    r.pairs.forEach(([i, j]) => {
      const src = S.s[i].src, wi = W[j].w, sp = span[src];
      span[src] = sp ? [Math.min(sp[0], wi), Math.max(sp[1], wi)] : [wi, wi];
    });
    const items = S.raw.map((text, k) => (span[k]
      ? { text, start: words[span[k][0]].start, end: words[span[k][1]].end, status: 'ok', sentence: S.si, idx: k }
      : { text, start: null, end: null, status: 'interp', sentence: S.si, idx: k }));
    absorbEdges(items, words, lo, hi, usedW, lang);
    matchedTok += items.filter(x => x.status === 'ok').length;
    interpolate(items);
    for (let k = 1; k < items.length; k++) {
      if (items[k].start < items[k - 1].start) items[k].start = items[k - 1].start;
      if (items[k].end < items[k].start) items[k].end = items[k].start;
    }
    aligned.push(...items);
  });

  let extraWords = 0;
  words.forEach((w, wi) => {
    if (usedW.has(wi)) return;
    const n = normSeq([w.text], lang).map(t => t.n);
    if (!n.length || n.every(x => FILLERS.has(x))) return;
    if (w.p != null && w.p < minExtraP) return;
    aligned.push({ text: String(w.text).trim(), start: w.start, end: w.end, status: 'extra', sentence: -1, idx: -1 });
    extraWords++;
  });

  aligned.sort((a, b) => a.start - b.start);
  return {
    aligned,
    missing,
    stats: {
      scriptWords: totalTok,
      matched: matchedTok,
      matchPct: totalTok ? Math.round(matchedTok / totalTok * 100) : 0,
      missingSentences: missing.length,
      extraWords,
    },
  };
}

function autoAligned(words) {
  let si = 0, idx = 0;
  return words.filter(w => String(w.text).trim()).map(w => {
    const text = String(w.text).trim();
    const o = { text, start: w.start, end: w.end, status: 'ok', sentence: si, idx: idx++ };
    if (END_RE.test(text)) { si++; idx = 0; }
    return o;
  });
}

module.exports = { align, autoAligned, splitSentences, fit, sim };
