import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scopeCss, retip, splitHtml, allowServer } from '../../scripts/embed.mjs';

const P = new URL('../../plugin/', import.meta.url);

test('scopeCss: mọi luật đều nằm trong #cx', () => {
  const css = scopeCss(fs.readFileSync(new URL('styles.css', P), 'utf8'));
  for (const m of css.matchAll(/([^{}]+)\{/g)) for (const s of m[1].split(',')) assert.match(s.trim(), /^#cx/, s);
  assert.match(css, /#cx\.narrow \.body \{/);
  assert.match(css, /#cx\.modal #app \{/);
});

test('scopeCss giữ nguyên thân luật, nhiều selector', () => {
  assert.equal(scopeCss('body { margin: 0; }\n.a:hover, .b > .c { top: 1px; }').trim(), '#cx { margin: 0; }\n#cx .a:hover, #cx .b > .c { top: 1px; }');
});

test('splitHtml: tách đủ script, giao diện không còn thẻ script', () => {
  const r = splitHtml(fs.readFileSync(new URL('index.html', P), 'utf8'));
  assert.ok(r.scripts.includes('js/main.js') && r.scripts.includes('js/banner.js'));
  assert.ok(!r.ui.includes('<script') && r.ui.includes('id="app"') && r.ui.includes('id="dlg"'));
});

test('retip đổi hết tên thuộc tính tooltip', () => { assert.equal(retip('<b data-tip="x">[data-tip]'), '<b data-cxtip="x">[data-cxtip]'); });

test('panel không chạm trang ngoài khung: chỉ picker nghe chuột ở document', () => {
  for (const f of ['main.js', 'banner.js']) {
    const bad = fs.readFileSync(new URL('js/' + f, P), 'utf8').split('\n')
      .filter((l) => /document\.(body|querySelector|addEventListener)/.test(l) && !l.includes('CXROOT'));
    assert.deepEqual(bad, [], f);
  }
});

test('allowServer: thêm cổng 3040 vào manifest, giữ nguyên phần còn lại, chạy lại không thêm nữa', () => {
  const src = '{\n  "requiredPermissions": {\n    "network": {\n      "domains": [\n        "http://localhost:3030"\n      ]\n    }\n  }\n}\n';
  const out = allowServer(src);
  assert.deepEqual(JSON.parse(out).requiredPermissions.network.domains, ['http://localhost:3040', 'http://127.0.0.1:3040', 'http://localhost:3030']);
  assert.equal(out.replace(/ *"http:\/\/[^"]+:3040",\n/g, ''), src);
  assert.equal(allowServer(out), out);
});
