// colors.js — gradient người dùng chọn đè lên màu của kiểu chữ. Dùng chung cho panel, server và test.
// colors: { hl: ['#RRGGBB', '#RRGGBB'], box: [...], over: { tên ô: giá trị } } ; hl = từ được tô (trên → dưới), box = hộp nền (trái → phải),
// over = thông số người dùng chỉnh cho Style (màu dạng '#RRGGBB' hoặc [r, g, b, a]).
(function (root) {
  'use strict';
  function rgba(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return null;
    var v = parseInt(m[1], 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255, 1];
  }
  function pair(p) { var a = p && rgba(p[0]), b = p && rgba(p[1]); return a && b ? [a, b] : null; }
  // Các ô MOGRT cần ghi. Hộp: chưa kể Box Opacity (kiểu / clip chưa có hộp thì phải bật, có rồi thì giữ độ đậm cũ).
  function fields(colors) {
    var c = colors || {}, h = pair(c.hl), b = pair(c.box), out = {};
    if (h) { out['Enable Gradient'] = true; out['Gradient Start'] = h[0]; out['Gradient End'] = h[1]; }
    if (b) { out['Box Gradient'] = true; out['Box Color'] = b[0]; out['Box Color 2'] = b[1]; }
    return out;
  }
  function apply(values, colors) {
    var out = {}, f = fields(colors), k;
    for (k in values || {}) out[k] = values[k];
    for (k in f) out[k] = f[k];
    if (f['Box Gradient'] && !(out['Box Opacity'] > 0)) out['Box Opacity'] = 100;
    return out;
  }
  // Đè thông số người dùng chỉnh. Chữ thường và từ highlight đang giống nhau ở ô nào thì chỉnh một bên, bên kia đi theo:
  // không thì đổi màu chữ xong từ đang đọc vẫn giữ màu cũ.
  function over(values, mine) {
    var v = values || {}, out = {}, k, h, x;
    for (k in v) out[k] = v[k];
    for (k in mine || {}) {
      x = typeof mine[k] === 'string' ? rgba(mine[k]) : mine[k]; if (x === null || x === undefined) continue;
      out[k] = x; h = k.replace(/^Base /, 'Highlight ');
      if (h !== k && !(h in mine) && v[h] !== undefined && JSON.stringify(v[k]) === JSON.stringify(v[h])) out[h] = x;
    }
    return out;
  }
  function use(values, colors) { return apply(over(values, (colors || {}).over), colors); }
  var api = { fields: fields, apply: apply, over: over, use: use };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CL = api;
}(typeof window !== 'undefined' ? window : this));
