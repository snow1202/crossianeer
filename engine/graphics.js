// engine/graphics.js — tab Banner: mẫu + lựa chọn trong panel → giá trị các ô của MOGRT Banner / Button, vị trí, tỉ lệ.
'use strict';
const { hexToRgba } = require('./preset');

const DARK_TEXT = [0.07, 0.07, 0.07, 1], LIGHT_TEXT = [1, 1, 1, 1];
const COMP = { banner: [1080, 1920], button: [1920, 1080] };   // khung gốc trong After Effects

// Nền sáng → chữ đen, nền tối → chữ trắng.
function bannerText(tone) {
  return { 'Text Color': tone === 'light' ? DARK_TEXT : LIGHT_TEXT };
}

// Đặt banner sát mép trên / dưới của mọi khung hình. File có sẵn 3 khung (9:16, 4:5, 1:1); khung khác thì phóng theo
// bề ngang rồi dời cả clip để mép banner trùng mép khung.
function bannerLayout(frame, bottom) {
  const w = frame[0], h = frame[1], s = w / COMP.banner[0], r = h / w;
  const idx = [16 / 9, 5 / 4, 1].findIndex(x => Math.abs(x - r) < 0.01);
  if (idx >= 0) return { frame: idx, scale: s * 100, pos: [0.5, 0.5] };
  const y = s * COMP.banner[1] / 2 / h;
  return { frame: 0, scale: s * 100, pos: [0.5, bottom ? 1 - y : y] };
}

// Ô chọn: Premiere đếm từ 0, catalog và file .mogrt đếm từ 1.
function bannerJob(item, o, frame) {
  const bottom = o.pos === 'bottom', L = bannerLayout(frame, bottom);
  const pct = String(o.percent === undefined || o.percent === null ? '' : o.percent).replace(/%/g, '').trim();
  return {
    // old: thông số chỉ có ở file trước Banner v6 — clip có nó thì phải thay bằng file mới, không thì shadow cũ còn nguyên.
    old: 'Text Shadow',
    kind: 'banner', name: item.name, scale: L.scale, pos: L.pos, side: bottom ? 'bottom' : 'top',
    fields: Object.assign({
      Background: item.index - 1, 'Discount Number': pct || '70', Message: String(o.message || '').trim() || 'BUY MORE SAVE MORE',
      'Banner Position': bottom ? 0 : 1, 'Frame (sequence ratio)': L.frame,
    }, bannerText(item.tone)),
  };
}

// Độ sáng cảm nhận 0–1; từ 0.5 trở lên chữ trắng khó đọc → chữ đen.
function light(c) { const f = x => Math.pow(x, 2.2); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); }

function buttonJob(item, o, frame) {
  const text = String(o.text || '').trim() || 'SHOP NOW', f = { 'Button Text': text, 'Button Style': item.index - 1 };
  const c1 = hexToRgba(o.color), c2 = hexToRgba(o.color2);
  if (c1 && item.colors) f['Button Color'] = c1;
  if (c2 && item.colors > 1) f['Gradient Color 2'] = c2;
  const used = [c1, item.colors > 1 && c2].filter(Boolean);
  // o.textColor: ép màu chữ, chỉ dùng khi quay ảnh mẫu.
  f['Text Color'] = hexToRgba(o.textColor) || (item.fill && used.length && used.reduce((a, c) => a + light(c), 0) / used.length >= 0.5 ? DARK_TEXT : LIGHT_TEXT);
  if (o.intro) f['Intro Animation'] = Number(o.intro) - 1;
  if (o.idle) f['Idle Effect'] = Number(o.idle) - 1;
  f['Show Cursor'] = o.cursor !== 'none';
  if (o.cursor && o.cursor !== 'none') f['Cursor Type'] = o.cursor === 'arrow' ? 1 : 0;
  const s = Math.min(frame[0], frame[1]) / 1080;
  return {
    // mark: thông số chỉ có từ Button v4 — clip thiếu nó là file cũ, menu đánh số khác.
    mark: 'Dark Text on Gold',
    kind: 'button', name: text, scale: s * 100, pos: [0.5, o.pos === 'center' ? 0.5 : 0.8], side: '', fields: f,
    // Clip nối tiếp (đoạn dài hơn file): không chạy lại lúc xuất hiện, không bấm chuột lần nữa.
    nextFields: { 'Intro Animation': 0, 'Show Cursor': false },
  };
}

// Ảnh đã co sẵn đúng bề ngang khung (library.forProject) → tính tâm để ảnh sát mép.
function imageJob(item, o, frame, size) {
  const k = Math.min(frame[0] / size[0], frame[1] / size[1]), half = size[1] * k / 2 / frame[1], bottom = o.pos === 'bottom';
  return { kind: 'image', name: item.name, scale: 100, pos: [0.5, bottom ? 1 - half : half], side: bottom ? 'bottom' : 'top', fields: {} };
}

// Kích thước ảnh PNG / JPEG đọc từ vài byte đầu; không phải ảnh dùng được → null.
function imageSize(b) {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { type: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let p = 2;
    while (p + 9 < b.length) {
      if (b[p] !== 0xff) { p++; continue; }
      const m = b[p + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'jpg', w: b.readUInt16BE(p + 7), h: b.readUInt16BE(p + 5) };
      if (m === 0xff || (m >= 0xd0 && m <= 0xd9)) { p += m === 0xff ? 1 : 2; continue; }
      p += 2 + b.readUInt16BE(p + 2);
    }
  }
  return null;
}

// Màu chữ đen hay trắng cho một mẫu button với màu đang chọn (ảnh mẫu trong panel dùng chung quy tắc này).
function buttonText(item, o) { return buttonJob(item, o, [1080, 1920]).fields['Text Color']; }

// Gradient Flow tự pha thêm: màu 1 xoay sắc −40°, màu 2 xoay +40°. Trả về phần CHÊNH so với màu gốc (ảnh mẫu đã cộng sẵn màu gốc ở chỗ đó).
function hueDelta(c, deg) {
  const max = Math.max(...c), min = Math.min(...c), d = max - min; if (!d) return [0, 0, 0];
  const h = max === c[0] ? (c[1] - c[2]) / d + 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4, l = (max + min) / 2, k = (h + deg / 60 + 12) % 6;
  const f = n => { const t = (n + k * 2) % 12; return l - d / 2 * Math.max(-1, Math.min(t - 3, 9 - t, 1)); };
  return [f(0), f(8), f(4)].map((x, i) => x - c[i]);
}

module.exports = { hueDelta, buttonText, bannerJob, buttonJob, imageJob, imageSize, bannerLayout };
