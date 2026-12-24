// scripts/anim-preview.mjs — ảnh thẻ + ảnh chuyển động của Hiệu ứng, dựng từ khung PNG có kênh trong suốt xuất thẳng từ comp trong AE.
//   node scripts/anim-preview.mjs <thư mục PNG> [id…]     PNG tên <id Style>-<id hiệu ứng>_00.png … , 30 hình/giây
// PNG của AE (saveFrameToPng) đã nhân sẵn alpha → ghép kiểu premultiplied, nhân lần nữa là mép mờ bị tối.
// Không lấy thumb.mp4 trong .mogrt: video đó không có kênh trong suốt (viền răng cưa) và khung cắt cũ làm mất chữ khi từ phóng to.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/anim-preview');
const BG = '0x5b6168', CW = 300, CH = 113, COLS = 8, FPS = 30, STILL = 0.87, STILLS = { '01': 0.71 };   // CW × CH: tỉ lệ ô .athumb
const ff = (a, o) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], Object.assign({ maxBuffer: 1 << 29 }, o));
const [dir, ...only] = process.argv.slice(2);
if (!dir) { console.log('Dùng: <thư mục PNG> [id…]'); process.exit(1); }
const ids = [...new Set(fs.readdirSync(dir).filter(f => /_\d\d\.png$/.test(f)).map(f => f.slice(0, -7)))].filter(i => !only.length || only.includes(i)).sort();
const idx = path.join(OUT, 'index.json'), index = fs.existsSync(idx) ? JSON.parse(fs.readFileSync(idx, 'utf8')) : {};
for (const id of ids) {
  const src = path.join(dir, id + '_%02d.png'), b = fs.readFileSync(path.join(dir, id + '_00.png')), W = b.readUInt32BE(16), H = b.readUInt32BE(20);
  const al = ff(['-i', src, '-vf', 'format=rgba,alphaextract', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']), size = W * H, n = al.length / size, box = [];
  for (let k = 0; k < n; k++) {
    let x0 = W, x1 = -1, y0 = H, y1 = -1, sum = 0;
    for (let i = k * size, y = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (al[i] > 24) { sum += al[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    box.push({ k, x0, x1, y0, y1, sum });
  }
  // Khung cắt phủ mọi thời điểm đọc chữ; vài khung phóng rất to lúc vừa vào (Line Zoom) thì không tính, kẻo chữ bé tí.
  const seen = box.filter(o => o.x1 >= 0), w = o => o.x1 - o.x0, ref = seen.map(w).sort((p, q) => p - q)[Math.floor(seen.length * 0.8)], use = seen.filter(o => w(o) <= ref * 1.12);
  let x0 = Math.min(...use.map(o => o.x0)), x1 = Math.max(...use.map(o => o.x1)) + 1, y0 = Math.min(...use.map(o => o.y0)), y1 = Math.max(...use.map(o => o.y1)) + 1;
  const pad = 0.035 * (x1 - x0); let cw = x1 - x0 + 2 * pad, ch = y1 - y0 + 2 * pad;
  if (cw / ch < CW / CH) cw = ch * CW / CH; else ch = cw * CH / CW;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, S = CW / cw;   // khung cắt được phép ra ngoài mép comp
  // Ghép tay: PNG đã nhân sẵn alpha → màu + nền × (1 − alpha). (overlay premultiplied của ffmpeg làm tối cả vùng trong suốt.)
  const bw = Math.round(W * S), bh = Math.round(H * S), ox = Math.round(CW / 2 - cx * S), oy = Math.round(CH / 2 - cy * S), back = [1, 3, 5].map(i => parseInt(BG.slice(i + 1, i + 3), 16));
  const lay = ff(['-framerate', '30', '-i', src, '-vf', `format=rgba,scale=${bw}:${bh}:flags=lanczos,format=rgba`, '-f', 'rawvideo', '-']), px = Buffer.alloc(n * CW * CH * 3);
  for (let k = 0, o = 0; k < n; k++) for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++, o += 3) {
    const u = x - ox, v = y - oy, i = u < 0 || v < 0 || u >= bw || v >= bh ? -1 : (k * bw * bh + v * bw + u) * 4, a = i < 0 ? 0 : lay[i + 3] / 255;
    for (let c = 0; c < 3; c++) px[o + c] = Math.min(255, Math.round((i < 0 ? 0 : lay[i + c]) + back[c] * (1 - a)));
  }
  const fs1 = CW * CH * 3, keep = [0], seq = [];
  for (let k = 0; k < n; k++) { const a = k * fs1, c = keep[keep.length - 1] * fs1; let d = 0; for (let i = 0; i < fs1 && d <= 12; i++) if (Math.abs(px[a + i] - px[c + i]) > 14) d++; if (d > 12) keep.push(k); seq.push(keep.length - 1); }
  // Ảnh tĩnh: gần cuối câu, mọi từ đã hiện mà chưa chạy hiệu ứng ra.
  const poster = Math.min(n - 1, Math.round(n * (STILLS[id.slice(-2)] || STILL))), rows = Math.ceil(keep.length / COLS), raw = ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', CW + 'x' + CH, '-r', '30', '-i', '-'];
  ff([...raw, '-vf', `tile=${COLS}x${rows}`, '-frames:v', '1', '-q:v', '3', path.join(OUT, id + '.sprite.jpg')], { input: Buffer.concat(keep.map(k => px.subarray(k * fs1, (k + 1) * fs1))) });
  ff([...raw, '-frames:v', '1', '-q:v', '2', path.join(OUT, id + '.jpg')], { input: px.subarray(poster * fs1, (poster + 1) * fs1) });
  index[id] = { id, frames: n, poster, sprite: { cols: COLS, rows, cw: CW, ch: CH, fps: FPS, frames: seq.length, seq } };
  console.log(id, 'cắt', Math.round(cw) + '×' + Math.round(ch), 'tĩnh', poster, 'khung riêng', keep.length, use.length < seen.length ? 'bỏ ' + (seen.length - use.length) + ' khung phóng to' : '');
}
fs.writeFileSync(idx, JSON.stringify(index, null, 1));
