// scripts/preset-preview.mjs — ảnh thẻ + ảnh chuyển động (phát khi hover) cho kiểu chữ, quay từ caption THẬT trong Premiere.
//   node scripts/preset-preview.mjs them <sequence nháp> <id…>   → thêm / quay lại vài kiểu: đặt, xuất, dựng một lần, không đụng kiểu khác
//   node scripts/preset-preview.mjs ae <thư mục PNG> <id…>      → kiểu không có gradient ("gradient": false): dựng thẳng từ khung hình After Effects, không cần Premiere
//   node scripts/preset-preview.mjs still <id> <khung 0–71>       → đổi khung làm ảnh tĩnh, không phải quay lại
// Cần: project nháp đang mở, sequence nháp 1080×1920 30 hình/giây đang ở trước. Câu mẫu của kiểu mới: thêm vào TEXT.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const T = createRequire(import.meta.url)('../engine/tint.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = path.join(ROOT, 'presets');
const BASE = 'http://localhost:3040', LEN = 2.4, FPS = 10, N = LEN * FPS;   // FPS: đơn vị của POSTER
const CW = 268, CH = 128, BG = '0x5b6168';
const TEXT = {
  'ba-lop': ['Slide into spring', 3], 'bang-xien': ['Weekend deal ends tonight', 1], 'chu-sach': ['Simple steps to softer skin'],
  'giay-xe': ['Notes from my morning routine'], 'go-may': ['How to sleep better', 3],
  'khoi-ngoc': ['Feel lighter every single day'],
  'lat-vao': ['Turn heads every time', 2], 'luot-nhoe': ['Fast lane to fresh skin', 4], 'nay-dam': ['You need this now', 3],
  'nhan-chay': ['Follow every word you say'], 'nhan-trang': ['Your skin will thank you for this'],
  'nhieu-song': ['Signal found again'], 'sale-red-box': ['Everything half price today'], 'spa-rose-vi': ['Da mềm mịn sau một lần'],
  'thanh-den': ['The truth about daily sunscreen', 5], 'truyen-tranh': ['Wait did you see that'],
  'trich-serif': ['I finally feel like myself again'], 'dai-sang': ['Glow all day'], 'hop-mo': ['Three out of four women saw results in two weeks'], 'trich-dan': ['My skin has never felt this soft'],
  'no-tung': ['Big sale'], 'tem-tron': ['50% off'], 'gach-mau': ['New arrivals'], 'khoanh-tay': ['Look closer'], 'con-dau': ['Sold out'], 'bong-chat': ['Wait, this actually works?'],
  'danh-sach': ['Deep hydration\rNo sticky feel\rVisible in 7 days'], 'so-lon': ['4 days to go'],
  'text-aio-goc': ['Text Animation by Tung', 2], 'tu-noi-bat': ['This changes everything today'], 'vom-hong': ['Summer glow sale', 1],
};
// Khung làm ảnh tĩnh khi khung tự chọn không đẹp (đang nhoè, chưa hiện đủ câu).
const POSTER = { 'nhieu-song': 13, 'chu-sach': 22, 'go-may': 10 };
const all = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();
const read = id => JSON.parse(fs.readFileSync(path.join(DIR, id + '.json'), 'utf8'));

// Ảnh khi rê chuột: 30 hình/giây, tô lại được theo gradient (engine/tint.js). Mỗi kiểu quay 4 lượt màu "mã hoá", xếp nối nhau trên V1 của một sequence nháp TRỐNG:
//   tint-place <seq> → xếp cả 80 đoạn ; node scripts/export-seq.mjs <seq> <file.mov> <từ> <tới> → xuất một lần ; tint-build <file.mov> → presets/<id>.tint
//   Đỏ = phần ăn màu 1, lục = phần ăn màu 2.
const BLACK = ['#000000', '#000000'], CODE = ['#ff0000', '#00ff00'], F = 30, SLOT = 3, NF = Math.round(LEN * F);
const PASSES = [{ hl: BLACK }, { hl: CODE }, { hl: BLACK, box: BLACK }, { hl: BLACK, box: CODE }];

async function place(seq, track, ids, colors, when) {
  const token = (await (await fetch(BASE + '/session')).json()).token;
  for (const id of ids) {
    const p = read(id), [text, sel] = TEXT[id] || ['Your caption looks like this'], anim = (p.suggest || {}).anim || '';
    // Kiểu không highlight: 0,8 giây đầu để trơn (ảnh tĩnh lấy ở đây) rồi mới chạy từng từ.
    const plain = (p.highlight || {}).mode === 'none' ? 0.8 : 0;
    const s = when(id), n = text.split(' ').length, w = (LEN - plain) / n;
    const clips = anim ? [{ start: s, end: s + LEN, text, selStart: sel || 1, selRange: 1 }]
      : (plain ? [{ start: s, end: s + plain, text, selStart: 0, selRange: 1 }] : []).concat(Array.from({ length: n }, (_, k) => ({ start: s + plain + k * w, end: s + plain + (k + 1) * w, text, selStart: k + 1, selRange: 1 })));
    const r = await fetch(BASE + '/mogrt/apply', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Crossianeer-Token': token },
      body: JSON.stringify({ op: 'place', presetId: id, animId: anim, colors, args: { clips, track, replace: true, sequence: seq }, timeoutMs: 60000 }) });
    const j = await r.json();
    console.log(id, s, r.status, j.placed != null ? j.placed + '/' + clips.length : j.error, (j.failed || []).length ? JSON.stringify(j.failed) : '');
  }
}

const ff = (args, opt) => execFileSync('ffmpeg', ['-v', 'error', ...args], Object.assign({ maxBuffer: 1 << 28 }, opt));

let LIST = all;   // các kiểu đang quay
const slot = (n, id) => (n * LIST.length + LIST.indexOf(id)) * SLOT;
const clip = (mov, t, vf) => ff(['-ss', String(t), '-i', mov, '-frames:v', String(NF), '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
function cropOf(mov, t) {
  const W = 1080, H = 1920, w = 270, h = 480, a = clip(mov, t, `format=rgba,alphaextract,scale=${w}:${h}`), k = W / w; let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let i = 0; i < a.length; i++) if (a[i] > 40) { const q = i % (w * h), x = q % w, y = (q / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const bw = (x1 - x0 + 1) * k, bh = (y1 - y0 + 1) * k, cw = Math.round(Math.max(bw * 1.08, bh * 1.16 * CW / CH, 420)), ch = Math.round(cw * CH / CW);
  return { cw, ch, cx: Math.round((x0 + x1 + 1) / 2 * k - cw / 2), cy: Math.round((y0 + y1 + 1) / 2 * k - ch / 2) };
}
const KEEP = Number(process.env.KEEP) || 1;   // 30 hình/giây ÷ KEEP
const strip = (mov, t, c) => ff(['-f', 'lavfi', '-i', `color=c=${BG}:s=${c.cw}x${c.ch}:r=${F},format=rgba`, '-ss', String(t), '-i', mov, '-filter_complex',
  `[1]format=rgba[p];[0][p]overlay=${-c.cx}:${-c.cy}:format=rgb:alpha=premultiplied:shortest=1,format=rgb24,setrange=pc,select=not(mod(n\\,${KEEP})),scale=${CW}:${CH}:flags=area`, '-fps_mode', 'passthrough', '-frames:v', String(NF / KEEP), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
function tintBuild(mov, ids, out) {
  for (const id of ids) {
    const t = PASSES.map((_, n) => slot(n, id)), A = cropOf(mov, t[0]), B0 = cropOf(mov, t[2]), same = Math.abs(A.cw - B0.cw) < 6, B = same ? A : B0, n = NF / KEEP;
    const layer = (c, black, code) => { const k = strip(mov, t[black], c); return { k: T.split(k), a: T.layers(k, strip(mov, t[code], c)) }; };
    const h = layer(A, 0, 1), b = layer(B, 2, 3), g = same ? h : layer(B, 0, 1);
    const S = { m: { r: h.k[0], g: h.k[1], b: h.k[2], h1: h.a[0], h2: h.a[1] }, M: { r: b.k[0], g: b.k[1], b: b.k[2], h1: g.a[0], h2: g.a[1], b1: b.a[0], b2: b.a[1] } };
    const poster = Math.min(n - 1, Math.round(posterOf(id) * F / FPS / KEEP)), one = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.slice(poster * CW * CH, (poster + 1) * CW * CH)]));
    const buf = T.pack({ cw: CW, ch: CH, fps: F / KEEP, poster }, { p: { n: 1, planes: one(S.m) }, P: { n: 1, planes: one(S.M) }, m: { n, planes: S.m }, M: { n, planes: S.M } });
    fs.writeFileSync(path.join(out || DIR, id + '.tint'), buf); console.log(id, 'ảnh tĩnh', poster, same ? '' : '· có thêm box', Math.round(buf.length / 1024) + ' KB');
  }
}
// Đổi khung dùng làm ảnh tĩnh mà không phải quay lại: still <id> <khung>
function still(id, poster) {
  const f = path.join(DIR, id + '.tint'), h = T.readHead(f), S = {}, m = T.readSeg(f, h, 'm'), M = T.readSeg(f, h, 'M');
  const one = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.slice(poster * CW * CH, (poster + 1) * CW * CH)]));
  S.p = { n: 1, planes: one(m.p) }; S.P = { n: 1, planes: one(M.p) }; S.m = { n: m.n, planes: m.p }; S.M = { n: M.n, planes: M.p };
  fs.writeFileSync(f, T.pack({ cw: h.cw, ch: h.ch, fps: h.fps, poster }, S)); console.log(id, 'ảnh tĩnh', poster);
}
// Khung làm ảnh tĩnh: kiểu đã có thì giữ khung cũ; kiểu mới lấy khung giữa (không highlight: lúc câu còn trơn).
function posterOf(id) {
  const old = path.join(DIR, id + '.tint'); if (fs.existsSync(old)) { const h = T.readHead(old); return h.poster * FPS / h.fps; }
  return POSTER[id] != null ? POSTER[id] : (read(id).highlight || {}).mode === 'none' ? 4 : Math.round(N * 0.55);
}
// Kiểu mới chưa có ảnh thẻ: lấy ảnh tĩnh vừa dựng, đúng màu gốc của kiểu.
async function thumb(id) {
  if (read(id).thumb) return;
  const it = (await (await fetch(BASE + '/presets')).json()).presets.find(x => x.id === id), png = Buffer.from(await (await fetch(BASE + it.tintUrl + '&hl=' + it.hl.join('-').replace(/#/g, ''))).arrayBuffer());
  ff(['-y', '-i', '-', '-q:v', '3', path.join(DIR, id + '.jpg')], { input: png });
  const p = read(id); p.thumb = id + '.jpg'; fs.writeFileSync(path.join(DIR, id + '.json'), JSON.stringify(p, null, 2) + '\n'); console.log(id, 'đã thêm ảnh thẻ');
}

// Khung hình từ After Effects (saveFrameToPng: đã nhân sẵn alpha) → .tint + ảnh thẻ. Mỗi lượt màu một bộ <id>-<hiệu ứng>_p<lượt>_NN.png:
//   p0 chữ đen · p1 chữ đỏ · p2 chữ, box, accent đều đen · p3 chữ đen, box đỏ, accent lục (kiểu không có box lẫn accent: chỉ p0, p1)
function fromAE(dir, id) {
  const an = read(id).suggest.anim, src = p => path.join(dir, `${id}-${an}_p${p}_%02d.png`), n = fs.readdirSync(dir).filter(f => f.startsWith(`${id}-${an}_p0_`)).length;
  const [W, H] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src(0).replace('%02d', '00')], { encoding: 'utf8' }).trim().split(',').map(Number);
  const raw = (p, vf) => ff(['-framerate', String(F), '-i', src(p), '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']), full = raw(0, 'format=rgba'), poster = Math.round(n * 0.6), k0 = 1080 / W;
  let x0 = W, x1 = -1, y0 = H, y1 = -1;   // khung cắt theo lúc chữ đứng yên: khung phóng to lúc mới vào được phép tràn ra
  for (let y = 0, i = poster * W * H * 4 + 3; y < H; y++) for (let x = 0; x < W; x++, i += 4) if (full[i] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const S = CW / Math.max((x1 - x0 + 1) * 1.08, (y1 - y0 + 1) * 1.16 * CW / CH, 420 / k0), bw = Math.round(W * S), bh = Math.round(H * S), ox = Math.round(CW / 2 - (x0 + x1 + 1) / 2 * S), oy = Math.round(CH / 2 - (y0 + y1 + 1) / 2 * S);
  const back = [2, 4, 6].map(i => parseInt(BG.slice(i, i + 2), 16)), rgb = p => {
    const lay = raw(p, `format=rgba,scale=${bw}:${bh}:flags=area,format=rgba`), px = Buffer.alloc(n * CW * CH * 3);
    for (let k = 0, o = 0; k < n; k++) for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++, o += 3) {
      const u = x - ox, v = y - oy, i = u < 0 || v < 0 || u >= bw || v >= bh ? -1 : (k * bw * bh + v * bw + u) * 4, t = i < 0 ? 0 : lay[i + 3] / 255;
      for (let c = 0; c < 3; c++) px[o + c] = Math.min(255, Math.round((i < 0 ? 0 : lay[i + c]) + back[c] * (1 - t)));
    }
    return px;
  };
  const k0rgb = rgb(0), K = T.split(k0rgb), h = T.layers(k0rgb, rgb(1)), two = fs.existsSync(src(3).replace('%02d', '00'));
  const m = { r: K[0], g: K[1], b: K[2], h1: h[0], h2: h[1] }; let M = Object.assign({}, m, { b1: h[2], b2: h[2] });
  if (two) { const b0 = rgb(2), B = T.split(b0), q = T.layers(b0, rgb(3)); M = { r: B[0], g: B[1], b: B[2], h1: h[0], h2: h[1], b1: q[0], b2: q[1] }; }
  const one = p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.slice(poster * CW * CH, (poster + 1) * CW * CH)]));
  const buf = T.pack({ cw: CW, ch: CH, fps: F, poster }, { p: { n: 1, planes: one(m) }, P: { n: 1, planes: one(M) }, m: { n, planes: m }, M: { n, planes: M } });
  fs.writeFileSync(path.join(DIR, id + '.tint'), buf);
  const p = read(id), q = one(m), col = [1, 3, 5].map(i => parseInt(p.params['Highlight Color'].slice(i, i + 2), 16) / 255), pic = T.paint(CW, CH, [{ n: 1, base: [q.r, q.g, q.b], adds: [[q.h1, col], [q.h2, col]] }], 1);
  ff(['-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${CW}x${CH}`, '-i', '-', '-q:v', '3', path.join(DIR, id + '.jpg')], { input: pic.rgb });
  if (!p.thumb) { p.thumb = id + '.jpg'; fs.writeFileSync(path.join(DIR, id + '.json'), JSON.stringify(p, null, 2) + '\n'); }
  console.log(id, n + ' khung · ảnh tĩnh', poster, Math.round(buf.length / 1024) + ' KB');
}

const [cmd, ...a] = process.argv.slice(2);
const pick = l => (l.length ? l : all).filter(id => all.includes(id));
if (cmd === 'tint-place') for (let n = 0; n < 4; n++) await place(a[0], 1, pick(a.slice(1)), PASSES[n], id => slot(n, id));
else if (cmd === 'them') {   // thêm hoặc quay lại vài kiểu: đặt → xuất → dựng, không đụng các kiểu khác
  LIST = pick(a.slice(1)); if (a.length < 2 || LIST.length !== a.length - 1) throw new Error('Không thấy kiểu: ' + a.slice(1).filter(x => !all.includes(x)).join(', '));
  const from = 2000, mov = path.join(os.tmpdir(), 'cx-mau-' + Date.now() + '.mov');
  try {
    for (let n = 0; n < 4; n++) await place(a[0], 1, LIST, PASSES[n], id => from + slot(n, id));
    execFileSync('node', [path.join(ROOT, 'scripts/export-seq.mjs'), a[0], mov, String(from), String(from + LIST.length * 4 * SLOT)], { stdio: 'inherit' });
    tintBuild(mov, LIST); await new Promise(r => setTimeout(r, 200));   // để Node bỏ kết nối cũ đã bị server đóng trong lúc chờ xuất
    for (const id of LIST) await thumb(id);
  } finally { fs.rmSync(mov, { force: true }); }
}
else if (cmd === 'ae') for (const id of pick(a.slice(1))) fromAE(path.resolve(a[0]), id);
else if (cmd === 'still') still(a[0], Number(a[1]));
else if (cmd === 'tint-build') tintBuild(path.resolve(a[0]), pick(a.slice(1)), process.env.OUT);
else console.log('them | still — xem đầu file');
