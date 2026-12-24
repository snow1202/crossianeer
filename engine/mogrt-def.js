// engine/mogrt-def.js — đọc tham số Essential Graphics từ definition.json của file .mogrt.
'use strict';

const TYPES = { 1: 'checkbox', 2: 'number', 3: 'angle', 4: 'color', 6: 'text', 10: 'group', 13: 'dropdown' };

function uiStr(u) {
  if (u && Array.isArray(u.strDB)) return ((u.strDB.find(x => x.localeString === 'en_US') || u.strDB[0]) || {}).str || '';
  return typeof u === 'string' ? u : '';
}

function listParams(def) {
  return ((def && def.clientControls) || []).map(c => ({
    name: uiStr(c.uiName),
    type: TYPES[c.type] || ('type' + c.type),
    value: c.type === 6 ? uiStr(c.value) : c.value,
    min: c.min,
    max: c.max,
  }));
}

function pickLatest(files, family) {
  const esc = String(family).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + esc + ' v(\\d+)\\.mogrt$', 'i');
  let best = null, bv = -1;
  (files || []).forEach(f => {
    const m = String(f).match(re);
    if (m && +m[1] > bv) { bv = +m[1]; best = f; }
  });
  return best;
}

module.exports = { listParams, pickLatest, uiStr };
