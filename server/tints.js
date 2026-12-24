// server/tints.js — đọc đúng đoạn cần trong file .tint, tô theo màu → PNG. Giữ vài đoạn gần nhất trong bộ nhớ, có trần dung lượng.
'use strict';
const fs = require('node:fs');
const T = require('../engine/tint');

const COLS = 6;

function createTints(maxBytes) {
  const heads = new Map(), segs = new Map(), max = maxBytes || 24 * 1048576;
  let used = 0;
  const stamp = f => { try { return Math.round(fs.statSync(f).mtimeMs); } catch (e) { return 0; } };
  function head(file) {
    const s = stamp(file); if (!s) return null;
    let h = heads.get(file);
    if (!h || h.stamp !== s) { h = Object.assign(T.readHead(file), { stamp: s }); heads.set(file, h); }
    return h;
  }
  function seg(file, h, name) {
    const k = file + '|' + h.stamp + '|' + name;
    let x = segs.get(k);
    if (x) segs.delete(k); else { x = T.readSeg(file, h, name); if (!x) return null; x.size = Object.values(x.p).reduce((a, p) => a + p.length, 0); used += x.size; }
    segs.set(k, x);
    while (used > max && segs.size > 1) { const old = segs.keys().next().value; used -= segs.get(old).size; segs.delete(old); }
    return x;
  }
  // "ff0000-ffaa00" → [[r,g,b],[r,g,b]] 0–1
  function pair(s) {
    const m = /^([0-9a-f]{6})-([0-9a-f]{6})$/i.exec(s || '');
    return m ? [m[1], m[2]].map(h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)) : null;
  }
  function out(file, names, adds) {
    const h = head(file); if (!h) return null;
    const list = names.map(n => seg(file, h, n)); if (list.some(x => !x)) return null;
    const o = T.paint(h.cw, h.ch, list.map(x => ({ n: x.n, base: [x.p.r, x.p.g, x.p.b], adds: adds(x.p) })), COLS);
    return T.png(o.rgb, o.w, o.h);
  }
  // Panel cần biết lưới khung hình để phát.
  function sheet(file, names) {
    const h = head(file); if (!h) return null;
    const frames = names.reduce((a, n) => a + (h.segs[n] ? h.segs[n].n : 0), 0);
    return { cw: h.cw, ch: h.ch, cols: COLS, rows: Math.ceil(frames / COLS), frames, fps: h.fps };
  }
  // Chữ: hl = 2 màu của từ được tô (luôn có), box = 2 màu box (có thì dùng bộ ảnh đã bật box).
  function text(file, hl, box, sprite) {
    if (!hl) return null;
    return out(file, [box ? (sprite ? 'M' : 'P') : (sprite ? 'm' : 'p')], p => [[p.h1, hl[0]], [p.h2, hl[1]]].concat(box ? [[p.b1, box[0]], [p.b2, box[1]]] : []));
  }
  // Button: c = 2 màu nền, txt = màu chữ, extra = phần chênh của hai màu pha thêm. fx = [kiểu xuất hiện, kiểu lặp] → cả đoạn chuyển động; không có → ảnh tĩnh.
  function button(file, c, txt, extra, fx) {
    return out(file, fx ? ['i' + fx[0], 'l' + fx[1]] : ['p'], p => [[p.a1, c[0]], [p.a2, c[1]], [p.t, txt], [p.a3, extra[0]], [p.a4, extra[1]]]);
  }
  return { stamp, pair, text, button, sheet, bytes: () => used };
}

module.exports = { createTints };
