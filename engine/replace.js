// engine/replace.js — Replace Selection / Replace All: caption đang có trên timeline → kế hoạch đổi sang kiểu mới.
// Cùng file MOGRT thì chỉ ghi lại ô (nhanh, giữ nguyên clip); khác file (đổi hiệu ứng, clip mẫu khác) thì thay clip.
'use strict';
const { animFields, modeFields, sameLine } = require('./anim');

const base = s => String(s || '').split('/').pop().replace(/\.mogrt$/i, '').trim().toLowerCase();
const KEEP = /^(selection (start|range)|animation (in|out)|auto karaoke|clip length)$/i;   // ô riêng từng clip, không đưa về mặc định

// Mẫu Captioneer highlight theo % độ dài chữ → từ thứ mấy, mấy từ (caption làm bằng Captioneer cũng Replace được).
function selection(c) {
  if (c.selStart != null) return { selStart: Number(c.selStart) || 0, selRange: Math.max(1, Number(c.selRange) || 1) };
  const n = (String(c.text).match(/\S+/g) || []).length;
  const s = Number(c.hlStart) || 0, e = Number(c.hlEnd) || 0;
  if (!n || e <= s) return { selStart: 0, selRange: 1 };
  const a = Math.min(n, Math.round(s / 100 * n) + 1);
  return { selStart: a, selRange: Math.max(1, Math.min(n - a + 1, Math.round((e - s) / 100 * n))) };
}

// Giá trị mặc định của file MOGRT + giá trị kiểu chữ: không để sót hộp / viền / bóng của kiểu cũ.
function fullValues(params, values) {
  const out = {};
  (params || []).forEach(p => {
    if (KEEP.test(p.name) || p.value == null) return;
    if (p.type === 'dropdown' && typeof p.value === 'number') out[p.name] = p.value - 1;   // MOGRT đếm từ 1, Premiere từ 0
    if (p.type === 'number' || p.type === 'angle' || p.type === 'checkbox' || (p.type === 'color' && Array.isArray(p.value))) out[p.name] = p.value;
  });
  return Object.assign(out, values);
}

// Đặt caption mới: file của Style đã mang sẵn giá trị của Style → chỉ ghi ô nào khác mặc định của file (người dùng chỉnh), đặt nhanh hơn.
function changed(params, values) {
  const by = new Map((params || []).map(p => [p.name, p.type === 'dropdown' ? p.value - 1 : p.value])), out = {};   // MOGRT đếm từ 1, Premiere từ 0
  const near = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 0.003) : typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-4 : a === b);
  Object.keys(values || {}).forEach(k => { if (by.has(k) && !near(by.get(k), values[k])) out[k] = values[k]; });
  return out;
}

// Tách caption thành phần karaoke (đổi sang file karaoke, mỗi dòng một clip) và phần còn lại.
// Dòng karaoke kiểu cũ (mỗi từ một clip) được gộp: clip đầu kéo dài hết dòng, `drop` = giờ bắt đầu của các clip con còn lại.
// Chọn một clip con cũng tính là chọn cả dòng.
function splitKaraoke(clips) {
  const all = (clips || []).map(c => Object.assign({}, c, selection(c))).sort((a, b) => (a.track - b.track) || (a.start - b.start));
  const karaoke = [], rest = [];
  for (let i = 0; i < all.length; i++) {
    const c = all[i], line = [c];
    if (c.auto) { karaoke.push(c); continue; }
    while (i + 1 < all.length && all[i + 1].track === c.track && !all[i + 1].auto && sameLine(line[line.length - 1], all[i + 1])) line.push(all[++i]);
    if (line.length === 1 || c.selStart > 2) { rest.push(...line); continue; }
    karaoke.push(Object.assign({}, c, { end: line[line.length - 1].end, sel: line.some(x => x.sel), auto: true, selStart: 1, selRange: 1, drop: line.slice(1).map(x => x.start) }));
  }
  return { karaoke, rest };
}

// clips: mọi caption trên các track liên quan (sel = clip cần đổi). names: tên có thể có của file đích.
function planReplace(clips, { names, paramNames, values, anim }) {
  const want = new Set((names || []).filter(Boolean).map(base));
  const all = (clips || []).map(c => Object.assign({}, c, selection(c)))
    .sort((a, b) => (a.track - b.track) || (a.start - b.start));
  const byTrack = new Map();
  all.forEach(c => { if (!byTrack.has(c.track)) byTrack.set(c.track, []); byTrack.get(c.track).push(c); });
  const items = [];
  byTrack.forEach(list => modeFields(animFields(list, paramNames, anim), values).forEach(c => {
    if (!c.sel) return;
    items.push(Object.assign({ track: c.track, start: c.start, text: c.text, selStart: c.selStart, selRange: c.selRange, fields: c.fields || {},
      inPlace: !c.drop && want.has(base(c.file)), keepPos: c.textField !== 'Text' }, c.drop ? { drop: c.drop } : {}));
  }));
  return items;
}

module.exports = { splitKaraoke, planReplace, fullValues, changed, selection };
