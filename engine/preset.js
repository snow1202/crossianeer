// engine/preset.js — preset JSON → giá trị tham số MOGRT, kiểm với danh sách tham số thật của file .mogrt.
'use strict';

function hexToRgba(hex) {
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(hex || ''));
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255, m[2] ? parseInt(m[2], 16) / 255 : 1];
}

function resolvePreset(preset, params) {
  const byName = new Map(params.map(p => [p.name, p]));
  const errors = [];
  const values = {};
  const need = [preset.textField];
  if (preset.highlight && preset.highlight.mode && preset.highlight.mode !== 'none') {
    need.push(preset.highlight.startParam, preset.highlight.rangeParam);
  }
  need.forEach(n => { if (!byName.has(n)) errors.push(`MOGRT không có tham số "${n}"`); });
  Object.keys(preset.params || {}).forEach(name => {
    const p = byName.get(name);
    const v = preset.params[name];
    if (!p) { errors.push(`MOGRT không có tham số "${name}"`); return; }
    if (p.type === 'color') {
      const c = typeof v === 'string' ? hexToRgba(v) : v;
      if (!Array.isArray(c)) errors.push(`Màu không hợp lệ ở "${name}": ${v}`);
      else values[name] = c;
    } else if (p.type === 'number') {
      if (typeof v !== 'number') errors.push(`"${name}" phải là số`);
      else if ((p.min != null && v < p.min) || (p.max != null && v > p.max)) errors.push(`"${name}" phải trong khoảng ${p.min}–${p.max}`);
      else values[name] = v;
    } else if (p.type === 'checkbox') {
      if (typeof v !== 'boolean') errors.push(`"${name}" phải là true/false`);
      else values[name] = v;
    } else {
      values[name] = v;
    }
  });
  return { ok: !errors.length, errors, values };
}

module.exports = { hexToRgba, resolvePreset };
