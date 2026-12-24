// engine/tint.js — tô lại ảnh mẫu theo màu người dùng chọn.
// Mỗi điểm ảnh = nền (khi mọi màu là đen) + a1·màu 1 + a2·màu 2 (+ a3·màu 3 với kiểu có màu phụ) → đổi màu chỉ là phép cộng, không cần quay lại trong Premiere.
'use strict';
const fs = require('node:fs');
const zlib = require('node:zlib');

// File .tint: 1 dòng JSON { cw, ch, …, segs: { tên: { n: số khung, planes: [tên mặt phẳng], at, len } } } rồi tới các đoạn, mỗi đoạn nén brotli riêng.
// Đoạn riêng → chỉ đọc đúng phần cần (ảnh tĩnh vài KB, một hiệu ứng), không phải mở cả file.
// segs: { tên: { n, planes: { tên: Uint8Array(cw*ch*n) } } } ; các khung xếp dọc.
function pack(meta, segs) {
  const blobs = [], idx = {}; let at = 0;
  Object.keys(segs).forEach(k => {
    const names = Object.keys(segs[k].planes), raw = Buffer.concat(names.map(n => Buffer.from(segs[k].planes[n])));
    const b = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_LGWIN]: 22, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
    idx[k] = { n: segs[k].n, planes: names, at, len: b.length }; at += b.length; blobs.push(b);
  });
  return Buffer.concat([Buffer.from(JSON.stringify(Object.assign({}, meta, { segs: idx })) + '\n'), ...blobs]);
}
function readHead(file) {
  const fd = fs.openSync(file, 'r');
  try { const b = Buffer.alloc(8192), n = fs.readSync(fd, b, 0, 8192, 0), nl = b.subarray(0, n).indexOf(10); return Object.assign(JSON.parse(b.subarray(0, nl).toString()), { start: nl + 1 }); } finally { fs.closeSync(fd); }
}
function readSeg(file, meta, name) {
  const s = meta.segs[name]; if (!s) return null;
  const fd = fs.openSync(file, 'r'), b = Buffer.alloc(s.len);
  try { fs.readSync(fd, b, 0, s.len, meta.start + s.at); } finally { fs.closeSync(fd); }
  const size = meta.cw * meta.ch * s.n, p = {}, raw = zlib.brotliDecompressSync(b, { chunkSize: size * s.planes.length + 64 });   // cả đoạn vào một vùng nhớ, khỏi ghép hàng trăm mẩu 16 KB
  s.planes.forEach((k, i) => { p[k] = raw.subarray(i * size, (i + 1) * size); });
  return { n: s.n, p };
}

// Lớp màu của một lượt quay "mã hoá" (màu 1 = đỏ, màu 2 = lục, màu phụ rơi vào kênh lam) so với lượt màu đen.
function layers(black, code) {
  const n = black.length / 3, a = [0, 1, 2].map(() => new Uint8Array(n));
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const d = code[i * 3 + c] - black[i * 3 + c]; a[c][i] = d > 2 ? d : 0; }
  return a;
}
function split(rgb) { const n = rgb.length / 3, o = [0, 1, 2].map(() => new Uint8Array(n)); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[c][i] = rgb[i * 3 + c]; return o; }

// Vùng nhớ dùng lại giữa các lần vẽ (mỗi ảnh lưới ~5 MB): cấp mới từng lần thì server phình vài trăm MB khi rê chuột liên tục.
const pool = {};
function scratch(k, n) { if (!pool[k] || pool[k].length < n) pool[k] = Buffer.allocUnsafeSlow(n); return pool[k].subarray(0, n).fill(0); }

// Ghép các đoạn thành một ảnh lưới. rgb trả về chỉ dùng được tới lần paint kế tiếp.
// parts: [{ n, base: [r,g,b], adds: [[mặt phẳng, màu 0–1], …] }] ; keep: lấy 1 trong mỗi `keep` khung.
function paint(cw, ch, parts, cols, keep) {
  const step = keep || 1, count = parts.reduce((a, p) => a + Math.ceil(p.n / step), 0), rows = Math.ceil(count / cols), w = cw * Math.min(cols, count), out = scratch('rgb', w * ch * rows * 3);
  let f = 0;
  for (const part of parts) {
    // Bảng nhân sẵn cho từng lớp màu: mỗi điểm ảnh chỉ còn phép cộng.
    const L = part.adds.filter(a => a[0] && a[1] && (a[1][0] || a[1][1] || a[1][2])).map(([p, c]) => ({ p, t: c.map(x => { const t = new Float32Array(256); for (let v = 0; v < 256; v++) t[v] = v * x; return t; }) }));
    const [R, G, B] = part.base;
    for (let k = 0; k < part.n; k += step, f++) {
      const ox = (f % cols) * cw, oy = Math.floor(f / cols) * ch;
      for (let y = 0; y < ch; y++) {
        let i = (k * ch + y) * cw, o = ((oy + y) * w + ox) * 3;
        for (let x = 0; x < cw; x++, i++, o += 3) {
          let r = R[i], g = G[i], b = B[i];
          for (let q = 0; q < L.length; q++) { const v = L[q].p[i]; if (v) { const t = L[q].t; r += t[0][v]; g += t[1][v]; b += t[2][v]; } }
          out[o] = r > 255 ? 255 : r < 0 ? 0 : r + 0.5; out[o + 1] = g > 255 ? 255 : g < 0 ? 0 : g + 0.5; out[o + 2] = b > 255 ? 255 : b < 0 ? 0 : b + 0.5;
        }
      }
    }
  }
  return { rgb: out, w, h: ch * rows, frames: count };
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc(b) { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; }
function png(rgb, w, h) {
  const raw = scratch('raw', (w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {   // lọc "Sub": nền phẳng nén rất nhanh
    const o = y * (w * 3 + 1), s = y * w * 3; raw[o] = 1;
    for (let x = 0; x < w * 3; x++) raw[o + 1 + x] = x < 3 ? rgb[s + x] : (rgb[s + x] - rgb[s + x - 3]) & 255;
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 1, chunkSize: 262144 })), chunk('IEND', Buffer.alloc(0))]);
}

module.exports = { pack, readHead, readSeg, layers, split, paint, png };
