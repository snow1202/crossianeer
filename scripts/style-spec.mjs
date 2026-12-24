// scripts/style-spec.mjs — mỗi Style một file MOGRT: đọc preset, quyết định file đó giữ ô nào, lớp nào → bản mô tả cho script dựng trong AE.
//   node scripts/style-spec.mjs <file ra .jsxinc> [thư mục bộ v9 Karaoke gốc]
// Hiệu ứng của Style nằm ở "anims" trong preset; mỗi hiệu ứng một file, tên file = "file" trong đó.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { controlsOf, gradOf } = req('../engine/controls'), { listParams } = req('../engine/mogrt-def'), { hexToRgba } = req('../engine/preset'), { readEntry } = req('../engine/zip');
const KARA = path.resolve(process.argv[3] || path.join(ROOT, 'tmp/v9-nguon/karaoke')), DIR = path.join(ROOT, 'presets');

const TEXT = { 'ba-lop': 'Slide into spring', 'bang-xien': 'Weekend deal ends tonight', 'chu-sach': 'Simple steps to softer skin', 'giay-xe': 'Notes from my morning routine', 'go-may': 'How to sleep better', 'khoi-ngoc': 'Feel lighter every single day', 'lat-vao': 'Turn heads every time', 'luot-nhoe': 'Fast lane to fresh skin', 'nay-dam': 'You need this now', 'nhan-chay': 'Follow every word you say', 'nhan-trang': 'Your skin will thank you for this', 'nhieu-song': 'Signal found again', 'sale-red-box': 'Everything half price today', 'spa-rose-vi': 'Da mềm mịn sau một lần', 'thanh-den': 'The truth about daily sunscreen', 'truyen-tranh': 'Wait did you see that', 'text-aio-goc': 'Text Animation by Tung', 'tu-noi-bat': 'This changes everything today', 'vom-hong': 'Summer glow sale' };
// Ô thêm từ bản v8: Style không dùng thì bỏ hẳn khỏi file (thay bằng hằng số trong biểu thức).
const EXTRA = ['Highlight All', 'Highlight Trail', 'Upcoming Opacity', 'Char Wobble', 'Tilt', 'Arc Bend', 'Glitch', 'Extrude Color', 'Extrude Depth', 'Extrude Angle', 'Glow Color', 'Glow Intensity', 'Glow Radius', 'Echo 1 Color', 'Echo 2 Color', 'Echo Offset', 'Echo Angle', 'Echo Mirror', 'Echo Settle', 'Box Per Line', 'Box Stroke Color', 'Box Stroke Width', 'Box Gradient', 'Box Color 2', 'Box Skew', 'Box Rough', 'Word Box Color', 'Word Box Opacity', 'Word Box X pad', 'Word Box Y pad', 'Word Box Roundness', 'Sparkles', 'Animate By'];
const AE = { 'Base Color': 'Base Color Control', 'Highlight Color': 'Fill Color Text', 'Highlight Font Size': 'Font Size', 'Highlight Tracking': 'Tracking', 'Highlight Stroke Width': 'Stroke Width Text', 'Highlight Stroke Color': 'Stroke Color Text', 'Highlight All Caps': 'All Caps', 'Highlight Bold': 'Bold Text', 'Highlight Italic': 'Italic Text', 'Animation Speed (%)': 'Animation Speed', 'Drop Shadow Opacity': 'shadow/opacity', 'Drop Shadow Size': 'shadow/blur', 'Drop Shadow Spread': 'shadow/chokeMatte', 'Drop Shadow Color': 'shadow/color' };

export function specs() {
  const files = fs.readdirSync(KARA), out = [];
  const all = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort().map(f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))).filter(p => p.anims);
  for (const p of all) for (const { id: an, file: name } of p.anims) {
    const id = p.id, file = files.find(f => f.includes(' - ' + an + ' '));
    if (!file) continue;   // Style dựng riêng trong AE (hiệu ứng 46 trở đi), không tách từ bộ v9
    const ps = listParams(JSON.parse(readEntry(path.join(KARA, file), 'definition.json'))), D = {};
    ps.forEach(x => { if (x.value != null && x.type !== 'group' && x.type !== 'text') D[x.name] = x.value; });
    const set = {}; Object.keys(p.params || {}).forEach(k => { const x = p.params[k]; set[k] = typeof x === 'string' && /^#/.test(x) ? hexToRgba(x) : x; });
    Object.keys(p.extra || {}).forEach(k => { if (k in D) set[k] = p.extra[k]; });
    const v = Object.assign({}, D, set), show = controlsOf(v).flatMap(g => g.items.map(i => i.key)), grad = gradOf(v);
    const live = EXTRA.filter(k => k in D && (show.includes(k) || (k in set && set[k] !== false && set[k] !== 0 && !(k === 'Upcoming Opacity' && set[k] >= 100)) || (grad.box && /^Box (Gradient|Color 2)$/.test(k))));
    if (an === '38' && !live.includes('Highlight All') && v['Highlight All']) live.push('Highlight All');
    const bake = {}; EXTRA.forEach(k => { if (k in D && !live.includes(k)) bake[k] = v[k]; });
    const cut = [], has = k => Number(v[k]) > 0;
    if (!has('Glitch') && an !== '44') cut.push('GLITCH');
    if (!has('Arc Bend')) cut.push('ARC');
    if (!v.Sparkles) cut.push('SPARKLES');
    if (!grad.hl) cut.push('HL-GRAD');
    if (!has('Echo Offset')) cut.push('ECHO-1', 'ECHO-2');
    if (!has('Glow Intensity')) cut.push('GLOW');
    if (!has('Extrude Depth')) cut.push('EXTRUDE');
    if (!has('Word Box Opacity')) cut.push('WORD-BOX');
    if (!has('Box Opacity')) cut.push('BOX-GRAD', 'Text box', 'BOX-EXTRUDE'); else if (!has('Extrude Depth')) cut.push('BOX-EXTRUDE');
    const anim = []; if (!has('Char Wobble')) anim.push('Wobble'); if (!(v['Upcoming Opacity'] < 100)) anim.push('Upcoming');
    const val = {}; Object.keys(v).forEach(k => { if (!/^(Auto Karaoke|Clip Length|Selection (Start|Range)|Text Align|Animate By|Highlight Font)$/.test(k)) val[AE[k] || k] = typeof v[k] === 'boolean' ? +v[k] : v[k]; });
    const animName = file.replace(/^.* - \d+ (.*)\.mogrt$/, '$1');
    out.push({ id, anim: an, name, animName, text: TEXT[id], font: p.font || '', karaoke: !v['Highlight All'] || an === '38', val, bake, cut, wipeAnim: anim, by: D['Animate By'] || 1 });
  }
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = specs(); fs.writeFileSync(process.argv[2], 'var SPEC = ' + JSON.stringify(s, null, 1).replace(/[\u0080-\uffff]/g, c => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4)) + ';\n');
  s.forEach(x => console.log(x.name.padEnd(36), x.anim, 'bỏ lớp', x.cut.length, '· bỏ ô', Object.keys(x.bake).length, '· font', x.font));
}
