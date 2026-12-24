// engine/zip.js — đọc một file trong .zip / .mogrt bằng Node (không cần /usr/bin/unzip).
// Đọc theo central directory nên chịu được file ghi kiểu "data descriptor" (cỡ = 0 ở local header),
// loại mà unzip của macOS báo "invalid compressed data" (vd. MOGRT của Captioneer).
'use strict';
const fs = require('node:fs');
const zlib = require('node:zlib');

function readEntry(file, name) {
  const buf = fs.readFileSync(file);
  // End of central directory: chữ ký 0x06054b50, nằm trong 64 KB cuối.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Không phải file zip/mogrt hợp lệ');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Mục lục zip hỏng');
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const nm = buf.slice(p + 46, p + 46 + nlen).toString(flags & 0x800 ? 'utf8' : 'latin1');
    if (nm === name) {
      if (flags & 1) throw new Error('File trong zip bị mã hoá: ' + name);
      const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28);
      const data = buf.slice(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error('Kiểu nén chưa hỗ trợ (' + method + '): ' + name);
    }
    p += 46 + nlen + xlen + clen;
  }
  return null;
}

module.exports = { readEntry };
