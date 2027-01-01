// scripts/embed.mjs — nhúng panel Crossianeer vào plugin UXP khác, thay nội dung một tab của nó.
//   node scripts/embed.mjs <thư mục plugin chủ>
// Plugin chủ cần đúng hai dòng mốc trong index.html (chạy lại bao nhiêu lần cũng được, chỉ phần giữa mốc bị thay):
//   <!-- CROSSIANEER --> … <!-- /CROSSIANEER -->          chỗ đặt giao diện
//   <!-- CROSSIANEER JS --> … <!-- /CROSSIANEER JS -->    chỗ đặt <script>, sau script của plugin chủ
// Giao diện nằm trong <div id="cx" data-lazy>: CSS bị khoanh trong #cx, tooltip dùng data-cxtip (plugin chủ có thể
// cũng dùng data-tip → hai tooltip chồng nhau), và chỉ khởi động khi plugin chủ gọi window.CXStart().
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin');

/** Khoanh mọi selector vào #cx. :root / body / #cx chính là khối; .narrow và .modal nằm trên khối. */
export function scopeCss(css) {
  const one = (s) => {
    if (s === ':root' || s === 'body') return '#cx';
    if (/^\.(narrow|modal)(?=\s)/.test(s)) return '#cx' + s;
    return '#cx ' + s;
  };
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/@(media|keyframes|supports)/.test(clean)) throw new Error('styles.css có khối @… — scopeCss chưa xử lý được');
  return clean.replace(/([^{}]+)\{([^{}]*)\}/g, (_, sel, body) =>
    sel.trim().split(',').map((x) => one(x.trim())).join(', ') + ' {' + body + '}\n').replace(/\n\s*\n+/g, '\n');
}

export const retip = (s) => s.replace(/data-tip/g, 'data-cxtip');

/** Tách index.html của Crossianeer: phần giao diện và danh sách script. */
export function splitHtml(html) {
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/)[1];
  const scripts = [...body.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  return { ui: body.replace(/<script src="[^"]+"><\/script>\s*/g, '').trim(), scripts };
}

const between = (s, name, inner) => {
  const a = `<!-- ${name} -->`, b = `<!-- /${name} -->`, i = s.indexOf(a), j = s.indexOf(b);
  if (i < 0 || j < i) throw new Error('index.html của plugin chủ thiếu mốc ' + a + ' … ' + b);
  return s.slice(0, i + a.length) + '\n' + inner + '\n' + s.slice(j);
};

/** Thêm cổng server vào quyền mạng, giữ nguyên cách trình bày của manifest. */
export function allowServer(json) {
  const has = JSON.parse(json).requiredPermissions.network.domains;
  const add = ['http://localhost:3040', 'http://127.0.0.1:3040'].filter((u) => !has.includes(u));
  return add.length ? json.replace(/("domains":\s*\[)(\s*)/, (_, a, gap) => a + gap + add.map((u) => `"${u}",` + (gap || ' ')).join('')) : json;
}

export function embed(host) {
  const out = path.join(host, 'crossianeer');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'js'), { recursive: true });
  const { ui, scripts } = splitHtml(fs.readFileSync(path.join(SRC, 'index.html'), 'utf8'));
  fs.writeFileSync(path.join(out, 'styles.css'), '/* Sinh bởi crossianeer/scripts/embed.mjs — đừng sửa tay. */\n'
    + scopeCss(fs.readFileSync(path.join(SRC, 'styles.css'), 'utf8'))
    + '#cx { display: flex; flex-direction: column; flex: 1; min-height: 0; }\n#cx #app { height: auto; flex: 1; min-height: 0; }\n');
  for (const s of scripts) fs.writeFileSync(path.join(out, s), retip(fs.readFileSync(path.join(SRC, s), 'utf8')));
  const file = path.join(host, 'index.html');
  let h = fs.readFileSync(file, 'utf8');
  const { version } = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));
  h = between(h, 'CROSSIANEER', `<div id="cx" data-lazy data-version="${version}">\n` + retip(ui) + '\n</div>');
  h = between(h, 'CROSSIANEER JS', scripts.map((s) => `<script src="crossianeer/${s}"></script>`).join('\n'));
  if (!h.includes('crossianeer/styles.css')) h = h.replace('</head>', '  <link rel="stylesheet" href="crossianeer/styles.css" />\n</head>');
  fs.writeFileSync(file, h);
  const mf = path.join(host, 'manifest.json');
  fs.writeFileSync(mf, allowServer(fs.readFileSync(mf, 'utf8')));
  return scripts.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const host = process.argv[2];
  if (!host || !fs.existsSync(path.join(host, 'manifest.json'))) { console.error('Dùng: node scripts/embed.mjs <thư mục plugin chủ>'); process.exit(1); }
  console.log('✓ Nhúng Crossianeer (' + embed(path.resolve(host)) + ' file JS) vào ' + path.resolve(host));
}
