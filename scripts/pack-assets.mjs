// scripts/pack-assets.mjs — gom file đi kèm plugin để máy nào cũng chạy được, không cần Google Drive.
//   node scripts/pack-assets.mjs style <thư mục .mogrt>  → assets/style: file của từng Style, đúng tên ghi ở "anims" trong presets/*.json; file thừa bị gỡ
//   Ảnh hover của hiệu ứng (assets/anim-preview): scripts/anim-preview.mjs
//   node scripts/pack-assets.mjs fonts                   → assets/fonts: font mà kiểu chữ, hiệu ứng, banner, button dùng (chép từ máy này; chỉ font mã nguồn mở)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), A = path.join(ROOT, 'assets');
const { readEntry } = require('../engine/zip');
const FAMILIES = /^(Montserrat|Heebo|Inter|DMSerifDisplay|DMSerifText)$/;   // đều theo giấy phép OFL (được phép kèm trong phần mềm)
const ls = (d, re) => fs.readdirSync(d).filter(f => re.test(f));

function style(src) {
  const to = path.join(A, 'style'), want = new Set(ls(path.join(ROOT, 'presets'), /\.json$/).flatMap(f => (JSON.parse(fs.readFileSync(path.join(ROOT, 'presets', f), 'utf8')).anims || []).map(a => a.file + '.mogrt')));
  fs.mkdirSync(to, { recursive: true });
  const miss = [...want].filter(f => !fs.existsSync(path.join(src, f)));
  if (miss.length) { console.error('Thiếu trong ' + src + ':\n  ' + miss.join('\n  ')); process.exit(1); }
  for (const f of want) fs.copyFileSync(path.join(src, f), path.join(to, f));
  ls(to, /\.mogrt$/).filter(f => !want.has(f)).forEach(f => { fs.rmSync(path.join(to, f)); console.log('gỡ', f); });
  console.log(want.size, 'file Style');
}
function fontsUsed() {
  const used = new Map(), add = (n, w) => { if (n) used.set(n, (used.get(n) || new Set()).add(w)); };
  ls(path.join(ROOT, 'presets'), /\.json$/).forEach(f => add(JSON.parse(fs.readFileSync(path.join(ROOT, 'presets', f), 'utf8')).font, 'kiểu ' + f));
  ['mogrt', 'style'].forEach(d => ls(path.join(A, d), /\.mogrt$/).forEach(f => {
    const s = readEntry(path.join(A, d, f), 'definition.json').toString('utf8');
    for (const m of s.matchAll(/"fontEditValue"\s*:\s*"([^"]+)"/g)) add(m[1], f);
    for (const m of s.matchAll(/"fontEditValue"\s*:\s*\[([^\]]*)\]/g)) for (const q of m[1].matchAll(/"([^"]+)"/g)) add(q[1], f);
  }));
  return used;
}
function fonts() {
  const dirs = [path.join(os.homedir(), 'Library/Fonts'), '/Library/Fonts', '/Library/Fonts/fonts'], to = path.join(A, 'fonts'); fs.mkdirSync(to, { recursive: true });
  for (const [n, where] of fontsUsed()) {
    const fam = n.split('-')[0]; let hit = '';
    for (const d of dirs) for (const e of ['.ttf', '.otf']) if (!hit && fs.existsSync(path.join(d, n + e))) hit = path.join(d, n + e);
    const ok = FAMILIES.test(fam) && hit; if (ok) fs.copyFileSync(hit, path.join(to, path.basename(hit)));
    console.log(ok ? '✓' : '✗ KHÔNG KÈM', n, '·', where.size, 'chỗ dùng', ok ? '' : [...where][0]);
  }
}
const [cmd, a] = process.argv.slice(2);
if (cmd === 'style' && a) style(path.resolve(a)); else if (cmd === 'fonts') fonts(); else console.log('Dùng: style <thư mục> | fonts');
