// engine/normalize.js — chữ → token so khớp. Giữ chỉ số về token gốc để chữ xuất ra luôn là chữ gốc.
'use strict';

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function under1000(n) {
  const out = [];
  if (n >= 100) {
    out.push(ONES[Math.floor(n / 100)], 'hundred');
    n %= 100;
    if (!n) return out;
  }
  if (n < 20) out.push(ONES[n]);
  else {
    out.push(TENS[Math.floor(n / 10)]);
    if (n % 10) out.push(ONES[n % 10]);
  }
  return out;
}

function numberWords(n) {
  if (n === 0) return ['zero'];
  const out = [];
  for (const [v, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
    if (n >= v) { out.push(...under1000(Math.floor(n / v)), w); n %= v; }
  }
  if (n) out.push(...under1000(n));
  return out;
}

// Năm đọc kiểu "twenty twenty five"; 2000–2009 đọc "two thousand five".
function yearWords(y) {
  if (y >= 2000 && y <= 2009) return numberWords(y);
  const out = under1000(Math.floor(y / 100));
  const lo = y % 100;
  if (lo === 0) out.push('hundred');
  else if (lo < 10) out.push('oh', ONES[lo]);
  else out.push(...under1000(lo));
  return out;
}

function stripMarks(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}

function normToken(raw, lang) {
  let s = stripMarks(raw).toLowerCase().replace(/[’‘`]/g, "'");
  if (/^[^a-z0-9%]*%[^a-z0-9]*$/.test(s)) return ['percent'];
  s = s.replace(/^[^a-z0-9$]+/, '').replace(/[^a-z0-9%]+$/, '');
  if (!s) return [];
  if (lang !== 'vi') {
    const m = s.match(/^(\$)?(\d[\d,]*)(?:\.(\d+))?(%|k)?$/);
    if (m) {
      const n = parseInt(m[2].replace(/,/g, ''), 10);
      const isYear = !m[1] && !m[3] && !m[4] && m[2].length === 4 && n >= 1100 && n <= 2099;
      let words = isYear ? yearWords(n) : numberWords(n);
      if (m[1] && m[3]) {
        // "$21.99" đọc là "twenty one dollars ninety nine"
        const cents = parseInt((m[3] + '0').slice(0, 2), 10);
        return words.concat('dollars', cents ? numberWords(cents) : []);
      }
      if (m[3]) words = words.concat('point', m[3].split('').map(d => ONES[+d]));
      if (m[4] === 'k') words.push('thousand');
      if (m[4] === '%') words.push('percent');
      if (m[1]) words.push('dollars');
      return words;
    }
  }
  return s.replace(/'/g, '').split(/[^a-z0-9%$]+/).filter(Boolean);
}

function tokenize(text) {
  return String(text || '').match(/\S+/g) || [];
}

function normSeq(rawTokens, lang) {
  const out = [];
  rawTokens.forEach((raw, i) => normToken(raw, lang).forEach(n => out.push({ n, src: i })));
  return out;
}

module.exports = { tokenize, normToken, normSeq, stripMarks, numberWords };
