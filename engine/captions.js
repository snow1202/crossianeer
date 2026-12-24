// engine/captions.js — tab Sửa chữ: caption đang có trên timeline ↔ danh sách dòng để sửa.
'use strict';
const { selection } = require('./replace');

const wordsOf = s => String(s || '').match(/\S+/g) || [];
const count = s => wordsOf(s).length;

// Karaoke cắt một dòng thành nhiều clip liền nhau cùng chữ → một dòng sửa một lần.
// (>= chứ không >: dòng đã sửa ngắn đi có thể có hai clip cùng tô một từ.)
function follows(a, b) {
  return a.track === b.track && a.text === b.text && Math.abs(b.start - a.end) < 0.05 && a.selStart > 0 && b.selStart >= a.selStart;
}

// clips từ op 'captions' → [{track, start, end, text, show, karaoke, clips:[{start, selStart, selRange}]}]
function groupCaptions(clips) {
  const all = (clips || []).map(c => Object.assign({}, c, selection(c))).sort((a, b) => (a.track - b.track) || (a.start - b.start));
  const rows = [];
  let last = null;
  all.forEach(c => {
    const k = Object.assign({ start: c.start, selStart: c.selStart, selRange: c.selRange }, c.auto ? { auto: true } : {});
    if (last && !c.auto && !last.auto && follows(last, c)) { const r = rows[rows.length - 1]; r.clips.push(k); r.end = c.end; }
    else rows.push({ track: c.track, start: c.start, end: c.end, text: c.text, clips: [k] });
    last = c;
  });
  rows.forEach(r => { r.karaoke = r.clips.length > 1 || !!r.clips[0].auto; r.show = showText(r); });
  return rows;
}

// Chữ hiện trong danh sách: từ khoá bọc *dấu sao* như trong script; chỗ xuống dòng tay hiện " | ".
function showText(row) {
  const k = row.clips[0], n = count(row.text);
  let i = 0;
  const from = k.selStart, to = k.selStart + k.selRange - 1;
  const mark = row.clips.length === 1 && !k.auto && n > 1 && from > 0 && from <= n && !(from === 1 && to >= n);
  return String(row.text).replace(/\S+/g, w => { i++; return mark ? (i === from ? '*' : '') + w + (i === Math.min(to, n) ? '*' : '') : w; })
    .replace(/[ \t]*(\r\n|\r|\n|\u0003)[ \t]*/g, ' | ').trim();
}

// Chữ người dùng gõ → { text, sel } ; sel = null nếu không có dấu sao.
function parseText(typed) {
  const lines = String(typed || '').split(/\s*\|\s*/).map(s => s.trim()).filter(Boolean);
  let i = 0, from = 0, to = 0;
  const text = lines.map(l => wordsOf(l).map(w => {
    const bare = w.replace(/\*/g, '');
    if (!bare) return '';
    i++;
    if (!to && w[0] === '*' && !from) from = i;
    if (from && !to && /\*[^\w*]*$/.test(w) && (from < i || (w.match(/\*/g) || []).length > 1)) to = i;
    return bare;
  }).filter(Boolean).join(' ')).filter(Boolean).join('\r');
  return { text, sel: from ? { selStart: from, selRange: Math.max(1, (to || from) - from + 1) } : null };
}

// Một dòng đã sửa → việc cần ghi cho từng clip. old = chữ cũ, để không ghi nhầm nếu timeline đã đổi.
function planEdit(row, typed) {
  const { text, sel } = parseText(typed), n = count(text), k = row.clips.length;
  if (!n) return [];
  // Karaoke một clip: từ sáng tự chạy theo chữ mới, chỉ ghi lại độ dài clip (có thể đã kéo tay). Gõ *dấu sao* thì chuyển sang Keyword.
  if (row.clips[0].auto) {
    return [{ track: row.track, start: row.start, old: row.text, text, selStart: sel ? sel.selStart : 1, selRange: sel ? sel.selRange : 1,
      fields: { 'Auto Karaoke': !sel, 'Clip Length': Math.max(0.05, Math.round((row.end - row.start) * 1000) / 1000) } }];
  }
  const same = n === count(row.text);
  return row.clips.map((c, i) => {
    let s = { selStart: c.selStart, selRange: c.selRange };
    if (k === 1) s = sel || (showText(row).includes('*') ? { selStart: 0, selRange: 1 } : { selStart: n > 1 || c.selStart < 2 ? c.selStart : 1, selRange: Math.min(c.selRange, n) });
    else if (!same) {   // số từ đổi: chia đều các từ mới cho số clip đang có
      const a = Math.floor(i * n / k) + 1;
      s = { selStart: a, selRange: Math.max(1, Math.floor((i + 1) * n / k) + 1 - a) };
    }
    return { track: row.track, start: c.start, old: row.text, text, selStart: s.selStart, selRange: s.selRange };
  });
}

// Dòng sau khi đã ghi xong các việc của planEdit: panel cập nhật đúng dòng này, khỏi đọc lại cả sequence.
function editedRow(row, items) {
  const clips = row.clips.map((c, i) => {
    const x = items[i], k = Object.assign({}, c, { selStart: x.selStart, selRange: x.selRange });
    if (x.fields && !x.fields['Auto Karaoke']) delete k.auto;
    return k;
  });
  const r = Object.assign({}, row, { text: items[0].text, clips });
  r.karaoke = clips.length > 1 || !!clips[0].auto; r.show = showText(r);
  return r;
}

module.exports = { groupCaptions, showText, parseText, planEdit, editedRow };
