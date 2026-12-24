// engine/controls.js — thông số chỉnh được của từng Style. Style không dùng Glow thì không có ô Glow, ở cả panel lẫn file MOGRT.
// Dùng chung cho server (gửi cho panel), scripts/style-spec.mjs (dựng MOGRT) và test → một chỗ quyết định duy nhất.
'use strict';

// Nhóm → các ô. when: đọc giá trị của Style, đúng thì Style có tính năng đó. key = tên ô trong MOGRT.
const on = k => v => v[k] === true, gt = k => v => Number(v[k]) > 0, not0 = k => v => !!v[k] && Number(v[k]) !== 0;
// File có hình nền riêng (dải màu, bong bóng, tem…) chỉ có ô Box Color, không có Box Opacity.
const box = v => (v['Box Opacity'] === undefined ? !!v['Box Color'] : Number(v['Box Opacity']) > 0), all = on('Highlight All');
const wordOf = v => !all(v) && ['Color', 'Font Size', 'Stroke Width', 'Stroke Color'].some(k => JSON.stringify(v['Base ' + k]) !== JSON.stringify(v['Highlight ' + k])) || (!all(v) && on('Enable Gradient')(v));
const unread = v => typeof v['Upcoming Opacity'] === 'number' && v['Upcoming Opacity'] < 100;
const GROUPS = [
  { id: 'text', label: 'Text', items: [
    ['Base Color', 'Màu', v => !(all(v) && v['Enable Gradient'])], ['Gradient Start', 'Màu trên', v => all(v) && v['Enable Gradient']], ['Gradient End', 'Màu dưới', v => all(v) && v['Enable Gradient']],
    ['Base Font Size', 'Cỡ chữ', () => true, 20, 200], ['Base Stroke Color', 'Màu viền', gt('Base Stroke Width')], ['Base Stroke Width', 'Độ dày viền', gt('Base Stroke Width'), 0, 20],
  ] },
  { id: 'hl', label: 'Highlight', when: v => wordOf(v) || unread(v), items: [
    ['Highlight Color', 'Màu', v => wordOf(v) && !v['Enable Gradient']], ['Gradient Start', 'Màu trên', on('Enable Gradient')], ['Gradient End', 'Màu dưới', on('Enable Gradient')],
    ['Highlight Font Size', 'Cỡ chữ', v => v['Highlight Font Size'] !== v['Base Font Size'], 20, 240],
    ['Highlight Stroke Color', 'Màu viền', v => wordOf(v) && gt('Highlight Stroke Width')(v)],
    ['Upcoming Opacity', 'Độ rõ từ chưa đọc', v => unread(v), 0, 100],
  ] },
  { id: 'box', label: 'Box text', when: box, items: [
    ['Box Color', 'Màu', () => true], ['Box Color 2', 'Màu bên phải', on('Box Gradient')], ['Box Opacity', 'Độ đậm', () => true, 0, 100], ['X pad', 'Lề ngang', () => true, 0, 200], ['Y pad', 'Lề dọc', () => true, 0, 200],
    ['Roundness', 'Bo góc', v => !gt('Box Rough')(v) && !not0('Box Skew')(v), 0, 100], ['Box Stroke Color', 'Màu viền', gt('Box Stroke Width')], ['Box Stroke Width', 'Độ dày viền', gt('Box Stroke Width'), 0, 30],
    ['Box Skew', 'Độ nghiêng', not0('Box Skew'), -30, 30], ['Box Rough', 'Độ xé mép', gt('Box Rough'), 0, 100],
  ] },
  { id: 'accent', label: 'Accent', when: v => !!v['Accent Color'], items: [['Accent Color', 'Màu', () => true], ['Accent Size', 'Độ dày', () => true, 2, 60]] },
  { id: 'wordbox', label: 'Word Box', when: gt('Word Box Opacity'), items: [
    ['Word Box Color', 'Màu', () => true], ['Word Box Opacity', 'Độ đậm', () => true, 0, 100], ['Word Box X pad', 'Lề ngang', () => true, 0, 100], ['Word Box Y pad', 'Lề dọc', () => true, 0, 100], ['Word Box Roundness', 'Bo góc', () => true, 0, 100],
  ] },
  { id: 'extrude', label: 'Extrude', when: gt('Extrude Depth'), items: [['Extrude Color', 'Màu', () => true], ['Extrude Depth', 'Độ dày khối', () => true, 0, 60], ['Extrude Angle', 'Hướng', () => true, 0, 360]] },
  { id: 'glow', label: 'Glow', when: gt('Glow Intensity'), items: [['Glow Color', 'Màu', () => true], ['Glow Intensity', 'Độ mạnh', () => true, 0, 100], ['Glow Radius', 'Độ toả', () => true, 0, 100]] },
  { id: 'echo', label: 'Echo', when: gt('Echo Offset'), items: [['Echo 1 Color', 'Màu lớp 1', () => true], ['Echo 2 Color', 'Màu lớp 2', () => true], ['Echo Offset', 'Độ lệch', () => true, 0, 60], ['Echo Angle', 'Hướng', v => !v['Echo Mirror'], 0, 360]] },
  { id: 'shadow', label: 'Shadow', when: v => gt('Drop Shadow Opacity')(v) && !box(v), items: [['Drop Shadow Color', 'Màu', () => true], ['Drop Shadow Opacity', 'Độ đậm', () => true, 0, 100], ['Drop Shadow Size', 'Độ nhoè', () => true, 0, 100]] },
  { id: 'form', label: 'Dáng chữ', when: v => ['Tilt', 'Arc Bend', 'Glitch', 'Char Wobble', 'Sparkles'].some(k => v[k]), items: [
    ['Tilt', 'Độ nghiêng', not0('Tilt'), -30, 30], ['Arc Bend', 'Độ cong', gt('Arc Bend'), 0, 60], ['Glitch', 'Độ nhiễu', gt('Glitch'), 0, 100], ['Char Wobble', 'Độ lệch chữ', gt('Char Wobble'), 0, 30], ['Sparkles', 'Sparkles', on('Sparkles')]] },
];

// values: giá trị đầy đủ của Style (mặc định của file + preset). names: ô file MOGRT có (bỏ trống = không lọc).
function controlsOf(values, names) {
  const v = values || {}, has = n => !names || names.indexOf(n) >= 0;
  return GROUPS.filter(g => !g.when || g.when(v)).map(g => ({ id: g.id, label: g.label, items: g.items.filter(i => i[2](v) && has(i[0]) && v[i[0]] !== undefined).map(i => {
    const x = v[i[0]], type = Array.isArray(x) ? 'color' : typeof x === 'boolean' ? 'check' : 'number';
    return Object.assign({ key: i[0], label: i[1], type, value: x }, type === 'number' ? { min: Math.min(i[3], x), max: Math.max(i[4], x) } : {});
  }) })).filter(g => g.items.length);
}

// Ô người dùng chỉnh → chỉ nhận ô Style đang có, đúng loại, trong khoảng cho phép.
function cleanOver(over, groups) {
  const out = {}, by = new Map((groups || []).flatMap(g => g.items.map(i => [i.key, i])));
  Object.keys(over || {}).forEach(k => {
    const i = by.get(k), x = over[k]; if (!i) return;
    if (i.type === 'color') { const m = /^#([0-9a-f]{6})$/i.exec(String(x)); if (m) { const n = parseInt(m[1], 16); out[k] = [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1]; } }
    else if (i.type === 'check') { if (typeof x === 'boolean') out[k] = x; }
    else if (typeof x === 'number' && isFinite(x)) out[k] = Math.min(i.max, Math.max(i.min, x));
  });
  return out;
}

// Hai màu có chạy được gradient không: Highlight cần Style có từ tô riêng (hoặc cả câu là gradient), Box cần Style có box.
function gradOf(values) { const v = values || {}; return { hl: wordOf(v) || !!(all(v) && v['Enable Gradient']), box: box(v) && v['Box Opacity'] !== undefined }; }

module.exports = { gradOf, controlsOf, cleanOver, GROUPS };
