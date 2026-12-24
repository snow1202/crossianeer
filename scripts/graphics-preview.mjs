// scripts/graphics-preview.mjs — ảnh thẻ của tab Banner, quay từ banner / button THẬT trong Premiere. Chỉ dùng trong project nháp.
//   node scripts/graphics-preview.mjs shoot <sequence nháp 1080×1920> <thư mục PNG> [banner|button] [id…]
//   node scripts/graphics-preview.mjs build <thư mục PNG>   → assets/graphics-preview/<loại>-<id>.jpg, .sprite.jpg, index.json
// Trong lúc quay, mọi track khác bị tắt mắt để nền trong suốt; quay xong bật lại.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'assets/graphics-preview');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'presets/graphics/catalog.json'), 'utf8'));
const FPS = 10, N = 30, CW = 300, CH = 68, COLS = 6, BG = '0x5b6168';   // 300 × 68: tỉ lệ thẻ trong plugin/js/banner.js
const ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const panel = js => JSON.parse(execFileSync('node', [path.join(ROOT, 'scripts/uxp-load.mjs'), 'eval', js], { encoding: 'utf8', timeout: 90000 }).trim().split('\n').pop());

// Button: mỗi mẫu quay 9 kiểu xuất hiện (1 giây) + 4 kiểu lặp (2 giây, từ giây thứ 1) × các lượt màu "mã hoá" (engine/tint.js), nối nhau trên V1 của sequence nháp TRỐNG:
//   tint-place <seq> → in độ dài ; node scripts/export-seq.mjs <seq> <file.mov> <từ> <tới> ; tint-build <file.mov> → button-<id>.tint
//   Đỏ = màu 1, lục = màu 2, lam = màu chữ. EXTRA: kiểu tự pha thêm hai màu (màu 1 xoay sắc −40°, màu 2 xoay +40°) → thêm lượt tách chữ và lượt tách màu pha.
const F = 30, INTROS = 9, IDLES = 4, TIN = 1, TID = 2, GAP = 0.2, T0B = 400;
const K0 = '#000000', PASSES = [{ color: K0, color2: K0, textColor: K0 }, { color: '#ff0000', color2: '#00ff00', textColor: '#0000ff' }, { color: K0, color2: K0, textColor: '#0000ff' }, { color: '#ff0000', color2: K0, textColor: K0 }];
const EXTRA = ['gradient-flow'];
let LIST = CAT.button.items, FROM = T0B;   // các mẫu đang quay và giây bắt đầu
function segments() {
  const out = []; let t = FROM;
  for (const it of LIST) for (const p of !it.colors ? [0] : EXTRA.includes(it.id) ? [0, 1, 2, 3] : [0, 1]) {
    for (let i = 1; i <= INTROS; i++) { out.push({ it, p, intro: i, t, len: TIN }); t += TIN + GAP; }
    for (let i = 1; i <= IDLES; i++) { out.push({ it, p, idle: i, t: t + TIN, start: t, len: TID }); t += TIN + TID + GAP; }
  }
  return { list: out, end: t };
}
const fixed = it => (it.colors ? {} : { textColor: undefined });

async function shoot(seq, dir, kind, ids) {
  fs.mkdirSync(dir, { recursive: true });
  const token = fs.readFileSync(path.join(os.homedir(), 'Library/Application Support/Crossianeer/token'), 'utf8').trim();
  const put = async b => { const r = await fetch('http://localhost:3040/graphics/put', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Crossianeer-Token': token, Connection: 'close' }, body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok || j.errors.length) throw new Error(j.error || j.errors[0]); return j; };
  const only = t => panel(`(async()=>{const P=require('premierepro'),s=await (await P.Project.getActiveProject()).getActiveSequence();const n=await s.getVideoTrackCount();for(let i=0;i<n;i++)await (await s.getVideoTrack(i)).setMute(${t}>=0&&i!==${t});return JSON.stringify(n)})()`);
  const grab = (t, name, ts) => panel(`(async()=>{const P=require('premierepro'),s=await (await P.Project.getActiveProject()).getActiveSequence();if(s.name!==${JSON.stringify(seq)})return JSON.stringify('SAI SEQUENCE '+s.name);const m=await s.getVideoTrackCount();for(let i=0;i<m;i++)await (await s.getVideoTrack(i)).setMute(i!==${t});let n=0;const T=${JSON.stringify(ts)};for(let i=0;i<T.length;i++)if(await P.Exporter.exportSequenceFrame(s,P.TickTime.createWithSeconds(T[i]),${JSON.stringify(name)}+'.'+String(i).padStart(2,'0')+'.png',${JSON.stringify(dir)},540,960))n++;return JSON.stringify(n)})()`);
  try {
    for (const k of kind ? [kind] : ['banner', 'button']) for (const it of CAT[k].items.filter(x => !ids.length || ids.includes(x.id))) {
      const o = k === 'banner' ? { percent: '80', message: 'BUY MORE SAVE MORE', pos: 'top' } : { text: 'SHOP NOW', color: '#e8252a', color2: '#ff7a18', intro: 2, idle: 1, cursor: 'none', pos: 'center' };
      const t0 = Date.now(), r = await put({ kind: k, id: it.id, span: 'all', sequence: seq, options: o });
      const n = grab(+r.track.slice(1) - 1, k + '-' + it.id, k === 'banner' ? [1.5] : Array.from({ length: N }, (_, i) => +((i + 0.5) / FPS).toFixed(3)));
      console.log(k, it.id, r.track, n, Date.now() - t0 + 'ms');
    }
  } finally { only(-1); }
}

function build(dir) {
  fs.mkdirSync(OUT, { recursive: true });
  const index = {}, files = fs.readdirSync(dir), base = `color=c=${BG}:s=540x960,format=rgba`;
  for (const k of ['banner', 'button']) for (const it of CAT[k].items) {
    const id = k + '-' + it.id, fr = files.filter(f => f.startsWith(id + '.') && f.endsWith('.png')).sort().map(f => path.join(dir, f));
    if (!fr.length) { console.log('THIẾU', id); continue; }
    if (k === 'banner') {   // dải 540 × 72 ở mép trên, đặt giữa thẻ
      ff(['-i', fr[0], '-vf', `crop=540:72:0:0,scale=600:-1:flags=lanczos,pad=600:136:0:(oh-ih)/2:color=${BG}`, '-frames:v', '1', '-q:v', '3', path.join(OUT, id + '.jpg')]);
      index[id] = {}; continue;
    }
    const crop = 'crop=460:104:40:428', over = '[0][1]overlay=format=rgb:shortest=1,';
    const inp = ['-f', 'lavfi', '-i', base, '-framerate', String(FPS), '-i', path.join(dir, id + '.%02d.png')];
    ff([...inp, '-filter_complex', `${over}${crop},scale=${CW}:${CH}:flags=area,tile=${COLS}x${Math.ceil(fr.length / COLS)}`, '-frames:v', '1', '-q:v', '3', path.join(OUT, id + '.sprite.jpg')]);
    ff(['-f', 'lavfi', '-i', base, '-i', fr[Math.min(15, fr.length - 1)], '-filter_complex', `${over}${crop},scale=600:136:flags=lanczos`, '-frames:v', '1', '-q:v', '3', path.join(OUT, id + '.jpg')]);
    index[id] = { frames: fr.length, sprite: { cols: COLS, rows: Math.ceil(fr.length / COLS), cw: CW, ch: CH } };
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 1));
  console.log(Object.keys(index).length, 'ảnh thẻ');
}

async function tintPlace(seq, from) {
  const token = fs.readFileSync(path.join(os.homedir(), 'Library/Application Support/Crossianeer/token'), 'utf8').trim(), S = segments(), t0 = Date.now(); let n = 0;
  for (const s of S.list) {
    if (s.t < (from || 0)) continue;
    const a = s.start === undefined ? s.t : s.start, options = Object.assign({ text: 'SHOP NOW', cursor: 'none', pos: 'center', intro: s.intro || 1, idle: s.idle || 1 }, PASSES[s.p], fixed(s.it));
    const r = await fetch('http://localhost:3040/graphics/put', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Crossianeer-Token': token, Connection: 'close' },
      body: JSON.stringify({ kind: 'button', id: s.it.id, sequence: seq, range: [a, s.t + s.len], options }) }), j = await r.json();
    if (!r.ok || j.errors.length || j.track !== 'V1') throw new Error(s.it.id + ' ' + a + ': ' + (j.error || j.errors[0] || j.track));
    if (++n % 28 === 0) console.log(n + '/' + S.list.length, Math.round((Date.now() - t0) / 1000) + 's', 'tới giây', a.toFixed(1));
  }
  console.log('XONG', FROM, S.end.toFixed(1));
}
const KEEP = Number(process.env.KEEP) || 1;   // 30 hình/giây ÷ KEEP
function tintBuild(mov, only) {
  const T = createRequire(import.meta.url)('../engine/tint.js'), S = segments();
  const seg = s => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${BG}:s=920x208:r=${F},format=rgba`, '-ss', String(+(s.t - FROM).toFixed(3)), '-i', mov, '-filter_complex',
    `[1]format=rgba[p];[0][p]overlay=-80:-856:format=rgb:alpha=premultiplied:shortest=1,format=rgb24,setrange=pc,select=not(mod(n\\,${KEEP})),scale=${CW}:${CH}:flags=area`, '-fps_mode', 'passthrough', '-frames:v', String(s.len * F / KEEP), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 29 });
  for (const it of CAT.button.items) {
    const L = S.list.filter(s => s.it === it), out = {}; if (!L.length || (only.length && !only.includes(it.id))) continue;
    for (const s of L.filter(x => x.p === 0)) {
      const of = p => seg(L.find(x => x.p === p && x.intro === s.intro && x.idle === s.idle)), k = of(0), c = T.split(k), pl = { r: c[0], g: c[1], b: c[2] }, n = s.len * F / KEEP;
      if (k.length !== n * CW * CH * 3) throw new Error(it.id + ': thiếu khung hình');
      if (it.colors) { const a = T.layers(k, of(1)); pl.a1 = a[0]; if (it.colors > 1) pl.a2 = a[1]; if (EXTRA.includes(it.id)) { const x = T.layers(k, of(2))[2], q = T.layers(k, of(3))[2], full = v => Math.min(255, Math.max(0, Math.round(v * 1.5)));   // đỏ xoay −40° có 2/3 lam
        pl.a3 = q.map(full); pl.a4 = a[2].map((v, i) => full(v - x[i] - q[i])); pl.t = x; } else pl.t = a[2]; }
      out[s.intro ? 'i' + s.intro : 'l' + s.idle] = { n, planes: pl };
      if (s.idle === 1) out.p = { n: 1, planes: Object.fromEntries(Object.entries(pl).map(([q, v]) => [q, v.slice(0, CW * CH)])) };
    }
    const buf = T.pack({ cw: CW, ch: CH, fps: F / KEEP }, out);
    fs.writeFileSync(path.join(process.env.OUT || OUT, 'button-' + it.id + '.tint'), buf); console.log(it.id, Math.round(buf.length / 1024) + ' KB');
  }
}

const [cmd, a, b, c, ...ids] = process.argv.slice(2);
if (cmd === 'shoot') await shoot(a, path.resolve(b), c || '', ids);
else if (cmd === 'build') build(path.resolve(a));
else if (cmd === 'tint-place') await tintPlace(a, Number(b));
else if (cmd === 'them') {   // quay lại vài mẫu: đặt → xuất → dựng, không đụng mẫu khác
  LIST = CAT.button.items.filter(x => [b, c, ...ids].includes(x.id)); FROM = 2200; const mov = path.join(os.tmpdir(), 'cx-mau-' + Date.now() + '.mov');
  try {
    await tintPlace(a);
    execFileSync('node', [path.join(ROOT, 'scripts/export-seq.mjs'), a, mov, String(FROM), String(segments().end)], { stdio: 'inherit' });
    tintBuild(mov, []);
  } finally { fs.rmSync(mov, { force: true }); }
}
else if (cmd === 'tint-build') tintBuild(path.resolve(a), [b, c, ...ids].filter(Boolean));
else console.log('Dùng: shoot <sequence> <thư mục> [banner|button] [id…] | build <thư mục>');
