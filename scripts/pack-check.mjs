// scripts/pack-check.mjs <url server> <HOME giả> — hỏi server của gói vừa đóng: mọi kiểu chữ, hiệu ứng, banner, button, ảnh và font có đủ không.
import fs from 'node:fs';
import path from 'node:path';
const [base, home] = process.argv.slice(2), bad = [];
const j = async p => (await fetch(base + p)).json();
const img = async (p, name) => { const r = await fetch(base + p), b = await r.arrayBuffer(); if (r.status !== 200 || b.byteLength < 500) bad.push('ảnh ' + name); };
const presets = (await j('/presets')).presets, anims = [...new Map(presets.flatMap(p => p.anims.map(a => [a.pic, a]))).values()], g = await j('/graphics');
for (const p of presets) { if (!p.ok) bad.push('kiểu chữ ' + p.name + ': ' + (p.errors || []).join('; ')); await img(p.thumbUrl, p.name); if (!p.tintUrl) { bad.push('kiểu chữ ' + p.name + ' thiếu dữ liệu tô màu'); continue; } for (const q of ['', '&s=1', '&box=ff512f-dd2476', '&box=ff512f-dd2476&s=1']) await img(p.tintUrl + '&hl=00c6ff-ffe600' + q, p.name + ' (tô màu' + q + ')'); }
for (const p of presets) if (!p.anims.length || !p.controls || !p.controls.length) bad.push('kiểu chữ ' + p.name + ' thiếu hiệu ứng hoặc thông số');
for (const a of anims) { if (!a.frames) bad.push('hiệu ứng ' + a.name + ' không có ảnh hover'); else { await img('/anims/frame?id=' + a.pic + '&i=1', a.name); await img('/anims/sprite?id=' + a.pic, a.name + ' (hover)'); } }
for (const k of ['banner', 'button']) for (const x of g[k]) { if (k === 'banner') { if (!x.thumb) bad.push('banner ' + x.name + ' thiếu ảnh'); else await img('/graphics/image?id=banner-' + x.id, x.name); continue; }
  if (!x.tint) { bad.push('button ' + x.name + ' thiếu ảnh'); continue; }
  const u = '/graphics/tint?id=button-' + x.id + '&c=00c6ff-ffe600'; await img(u, x.name);
  for (let i = 1; i <= 9; i++) await img(u + '&fx=' + i + '-' + (1 + i % 4), x.name + ' (hiệu ứng ' + i + ')'); }
if ((g.errors || []).length) bad.push(...g.errors);
const fonts = fs.existsSync(path.join(home, 'Library/Fonts')) ? fs.readdirSync(path.join(home, 'Library/Fonts')).length : 0;
const n = { kieuChu: presets.length, hieuUng: anims.length, banner: g.banner.length, button: g.button.length };
if (n.kieuChu < 31 || n.hieuUng < 36 || n.banner < 18 || n.button < 7) bad.push('thiếu mẫu ' + JSON.stringify(n));
console.log('  gói có:', JSON.stringify(n), '· font đã cài thêm:', fonts);
if (bad.length) { console.log(bad.map(x => '  ✗ ' + x).join('\n')); process.exit(1); }
process.exit(0);
