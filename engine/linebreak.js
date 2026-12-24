// engine/linebreak.js — ngắt script thành dòng caption.
// AI (Claude) chỉ dùng để CHỌN CHỖ NGẮT: chữ của mỗi dòng luôn dựng lại từ token của script gốc,
// nên AI lỡ sửa chính tả / dấu câu / bỏ *dấu sao* cũng không lọt vào caption. Lệch nhiều → ngắt theo luật.
'use strict';

const FUNC = new Set((
  'a an the and or but nor so yet of to for at in on with by from as into onto than that which who whom whose ' +
  'your my our their his her its this these those is are was were be been am no not if when while because ' +
  'của và là với cho những các một để trong được thì mà nhưng hay hoặc từ khi nếu vì do bởi tại ở như này đó ' +
  'rất đã đang sẽ cũng còn chỉ lại ra vào lên xuống'
).split(' '));

const norm = t => String(t).toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
const bare = t => norm(t.replace(/\*/g, ''));
const endsClause = t => /[,.;:!?…—)\]"”]$/.test(t.replace(/\*+$/, ''));

// Ngắt một dòng (mảng token) thành các dòng ≤ maxChars bằng quy hoạch động:
// phạt dòng quá dài, dòng lệch độ dài, dòng kết thúc bằng từ chức năng, dòng quá ngắn; thưởng ngắt sau dấu câu.
function splitTokens(tokens, maxChars) {
  const n = tokens.length;
  const len = (i, j) => tokens.slice(i, j).join(' ').length;
  if (!n) return [];
  if (len(0, n) <= maxChars) return [tokens.join(' ')];
  const best = new Array(n + 1).fill(Infinity), from = new Array(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = j - 1; i >= 0; i--) {
      const L = len(i, j);
      if (L > maxChars * 1.5 && j - i > 1) break;
      let c = L > maxChars ? 400 + (L - maxChars) * 40 : Math.pow(maxChars - L, 2) / maxChars;
      if (j - i === 1 && n > 1 && L < 8) c += 60;                       // một từ lẻ loi
      if (j < n) {
        const last = tokens[j - 1];
        if (FUNC.has(bare(last))) c += 120;                               // không để "the / và" cuối dòng
        if (endsClause(last)) c -= 25;                                     // ngắt sau dấu câu
      }
      if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; }
    }
  }
  const out = [];
  for (let j = n; j > 0; j = from[j]) out.unshift(tokens.slice(from[j], j).join(' '));
  return out;
}

// Ngắt theo luật: giữ mọi chỗ xuống dòng sẵn có, chỉ chia thêm dòng dài.
function ruleLines(text, opts) {
  const maxChars = (opts && opts.maxChars) || 32;
  return String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    .reduce((acc, line) => acc.concat(splitTokens(line.split(/\s+/), maxChars)), []);
}

function prompt(text, opts) {
  const maxChars = (opts && opts.maxChars) || 32;
  return [
    'You split a voice-over script into SUBTITLE LINES for short-form video captions.',
    'Return ONLY the lines, one per row. No numbering, no bullets, no quotes, no commentary.',
    'RULES:',
    '1. Keep every word, number, symbol and punctuation mark EXACTLY as written, in the same order. Only choose where lines break.',
    '2. Words wrapped in asterisks like *THIS* are highlight marks: keep the asterisks exactly.',
    '3. The script may already contain line breaks: never merge two input lines; only split a line further.',
    '4. Break at natural phrase boundaries: after commas, periods and clauses, before conjunctions (and, but, because, which...).',
    '5. Never end a line with a function word (a, the, and, of, to, for, with, your, my...; Vietnamese: của, và, với, cho, những, các, để...).',
    '6. Keep phrasal verbs, numbers with their units ("69% OFF", "$21.99") and adjective + noun together.',
    `7. Aim for at most about ${maxChars} characters per line; natural phrasing beats strict length. A line can be one to six words.`,
    'SCRIPT:',
    String(text || ''),
  ].join('\n');
}

// Dựng dòng từ script gốc theo chỗ ngắt AI chọn. Trả { ok, lines, mismatches } — ok=false thì nên dùng ruleLines.
function fromAI(text, aiOut, opts) {
  const maxChars = (opts && opts.maxChars) || 32;
  const src = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const O = [];                                   // token gốc: {t, n (đã chuẩn hoá), lineEnd}
  src.forEach(line => { const ts = line.split(/\s+/); ts.forEach((t, k) => O.push({ t, n: norm(t), lineEnd: k === ts.length - 1 })); });
  const A = [];                                   // token AI: {n, brk = cuối dòng AI}
  String(aiOut || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).forEach(line => {
    const ts = line.replace(/^(?:\d+[.)]|[-•])\s+/, '').split(/\s+/).map(norm).filter(Boolean);
    ts.forEach((n, k) => A.push({ n, brk: k === ts.length - 1 }));
  });
  const words = O.filter(o => o.n).length;
  if (!words || !A.length) return { ok: false, lines: ruleLines(text, { maxChars }), mismatches: Infinity };
  const brk = new Array(O.length).fill(false);
  let i = 0, miss = 0;
  const nextWord = k => { while (k < O.length && !O[k].n) k++; return k; };
  for (const a of A) {
    i = nextWord(i);
    if (i >= O.length) { miss++; continue; }
    if (a.n === O[i].n) { if (a.brk) brk[i] = true; i++; continue; }
    // lệch: thử bắt lại trong 3 token gốc kế tiếp (AI bỏ từ), không được thì coi như AI thêm từ
    let k = i, found = -1;
    for (let s = 0; s < 3; s++) { k = nextWord(k + (s ? 1 : 0)); if (k < O.length && O[k].n === a.n) { found = k; break; } }
    miss++;
    if (found >= 0) { if (a.brk) brk[found] = true; i = found + 1; }
  }
  miss += O.slice(nextWord(i)).filter(o => o.n).length;            // AI bỏ sót đuôi
  const ok = miss <= Math.max(2, Math.round(words * 0.05));
  if (!ok) return { ok: false, lines: ruleLines(text, { maxChars }), mismatches: miss };
  // token chỉ có dấu (—, -) ngay sau chỗ ngắt thì đi theo dòng trước
  for (let k = 0; k < O.length; k++) if (brk[k] && O[k + 1] && !O[k + 1].n && !O[k].lineEnd) { brk[k] = false; brk[k + 1] = true; }
  const lines = [];
  let cur = [];
  O.forEach((o, k) => {
    cur.push(o.t);
    if (o.lineEnd || brk[k]) { lines.push(cur.join(' ')); cur = []; }
  });
  if (cur.length) lines.push(cur.join(' '));
  // dòng AI để quá dài thì chia tiếp theo luật
  const out = lines.reduce((acc, l) => acc.concat(l.length > maxChars * 1.6 ? splitTokens(l.split(' '), maxChars) : [l]), []);
  return { ok: true, lines: out, mismatches: miss };
}

module.exports = { ruleLines, splitTokens, prompt, fromAI, norm };
