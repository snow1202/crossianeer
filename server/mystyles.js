// server/mystyles.js — Style cá nhân (mục "Của tôi"): chỉ nằm trong thư mục dữ liệu của máy này, không đưa lên Drive.
// Mỗi bản = Style gốc + những ô khác gốc. Bộ cài chỉ thay app/ và runtime/ nên cập nhật không làm mất.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { controlsOf } = require('../engine/controls');

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 40);
const hex = c => '#' + c.slice(0, 3).map(x => ('0' + Math.round(x * 255).toString(16)).slice(-2)).join('');

function createMyStyles(home) {
  const file = path.join(home, 'my-styles.json');

  function read() {
    let t; try { t = fs.readFileSync(file, 'utf8'); } catch (e) { return []; }
    try { const a = JSON.parse(t); if (Array.isArray(a)) return a.filter(x => x && x.id && x.base && x.values); } catch (e) { /* hỏng */ }
    try { fs.renameSync(file, file + '.hong-' + Date.now()); } catch (e) { /* giữ nguyên */ }   // không ghi đè lên file hỏng, còn cứu được
    return [];
  }
  function write(list) { fs.writeFileSync(file + '.tmp', JSON.stringify(list, null, 1)); fs.renameSync(file + '.tmp', file); }
  function free(name, list) { for (let n = 1; ; n++) { const x = n === 1 ? name : name + ' ' + n; if (!list.some(s => s.name.toLowerCase() === x.toLowerCase())) return x; } }

  // base: Style gốc đã nạp ; values: giá trị đầy đủ đang thấy trên panel. Luôn thêm bản mới, không đè bản nào.
  function save(base, values, anim, name) {
    const list = read(), diff = {};
    Object.keys(values).forEach(k => { if (!same(values[k], base.values[k])) diff[k] = values[k]; });
    if (!Object.keys(diff).length) fail(422, 'Chưa chỉnh gì so với Style "' + base.name + '"');
    const twin = list.find(s => s.base === base.id && s.anim === anim && Object.keys(s.values).length === Object.keys(diff).length && Object.keys(diff).every(k => same(diff[k], s.values[k])));
    if (twin) fail(409, 'Đã có bản giống hệt trong Của tôi: "' + twin.name + '"');
    const s = { id: 'my-' + crypto.randomBytes(5).toString('hex'), name: free(cleanName(name) || base.name + ' của tôi', list), base: base.id, baseName: base.name, anim, values: diff };
    write([s].concat(list));
    return { id: s.id, name: s.name };
  }
  function rename(id, name) {
    const list = read(), s = list.find(x => x.id === id), n = cleanName(name);
    if (!s) fail(404, 'Style này không còn trong Của tôi'); if (!n) fail(422, 'Tên không được để trống');
    s.name = free(n, list.filter(x => x !== s)); write(list); return { id, name: s.name };
  }
  function remove(id) {
    const list = read(), s = list.find(x => x.id === id); if (!s) fail(404, 'Style này không còn trong Của tôi');
    write(list.filter(x => x !== s)); return { removed: s.name };
  }

  // Ghép vào danh sách Style. colorsOf(values, base) → hai màu của từ được tô, cho ảnh trên thẻ.
  function expand(presets, colorsOf) {
    return read().map(s => {
      const b = presets.find(p => p.id === s.base), me = { id: s.id, name: s.name, mine: true, base: s.base, baseName: (b && b.name) || s.baseName };
      if (!b || !b.ok) return Object.assign(me, { ok: false, errors: ['Style gốc "' + me.baseName + '" không còn dùng được'], anims: [], controls: [] });
      const v = Object.assign({}, b.values), mine = Object.keys(s.values).filter(k => k in b.values && typeof b.values[k] === typeof s.values[k]);
      mine.forEach(k => { v[k] = s.values[k]; });
      // Ô nào hiện trong Thông số thì theo Style gốc (viền chỉnh về 0 vẫn chỉnh lại được), riêng gradient theo bản đã lưu.
      const shape = Object.assign({}, b.values); ['Enable Gradient', 'Gradient Start', 'Gradient End', 'Box Gradient', 'Box Color 2'].forEach(k => { if (k in v) shape[k] = v[k]; });
      const label = new Map((b.controls || []).map(g => [g.id, g.label]));
      const controls = controlsOf(shape, Object.keys(b.values)).map(g => Object.assign({}, g, { label: label.get(g.id) || g.label,
        items: g.items.map(i => Object.assign({}, i, { value: v[i.key] }, i.type === 'number' ? { min: Math.min(i.min, v[i.key]), max: Math.max(i.max, v[i.key]) } : {})) }));
      const box = v['Accent Color'] ? [v['Box Color'] || v['Accent Color'], v['Accent Color']] : v['Box Color'] ? [v['Box Color'], v['Box Gradient'] && v['Box Color 2'] ? v['Box Color 2'] : v['Box Color']] : null;
      const touched = ['Box Color', 'Box Color 2', 'Accent Color'].some(k => mine.includes(k));
      return Object.assign({}, b, me, { order: undefined, tip: '', values: v, controls, hl: colorsOf(v, b), box: touched && box ? box.map(hex) : null,
        suggest: Object.assign({}, b.suggest, { anim: s.anim }, s.anim === (b.suggest || {}).anim ? {} : { animOut: undefined }),
        dots: Array.from(new Set(mine.filter(k => Array.isArray(v[k])).map(k => hex(v[k])))).slice(0, 4) });
    });
  }
  return { save, rename, remove, expand };
}

module.exports = { createMyStyles };
