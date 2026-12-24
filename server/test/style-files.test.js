'use strict';
// Mỗi Style một file MOGRT cho mỗi hiệu ứng: file phải có thật, mang sẵn đúng giá trị của Style, đủ ô để panel điều khiển, và không thừa file.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { createAssets } = require('../assets');
const { readEntry } = require('../../engine/zip'), { listParams } = require('../../engine/mogrt-def'), { resolvePreset } = require('../../engine/preset');
const { changed, fullValues } = require('../../engine/replace'), { controlsOf } = require('../../engine/controls');
const ROOT = path.join(__dirname, '../..'), A = createAssets(path.join(ROOT, 'assets'));
const presets = fs.readdirSync(path.join(ROOT, 'presets')).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(ROOT, 'presets', f), 'utf8')));
const all = presets.flatMap(p => p.anims.map(a => ({ p, a })));
const defOf = f => JSON.parse(readEntry(f, 'definition.json').toString('utf8'));

test('mỗi Style có đủ file, không thừa file nào trong assets/style', () => {
  const want = all.map(x => x.a.file + '.mogrt').sort();
  assert.equal(new Set(want).size, want.length, 'hai Style không được dùng chung file');
  assert.deepEqual(fs.readdirSync(A.dir('style')).filter(f => f.endsWith('.mogrt')).sort(), want);
});
test('file mang sẵn giá trị và font của Style, đủ ô điều khiển karaoke + hiệu ứng', () => {
  all.forEach(({ p, a }) => {
    const def = defOf(A.style(a.file)), ps = listParams(def), names = ps.map(x => x.name), mine = {};
    ['Base Text', 'Auto Karaoke', 'Clip Length', 'Animation In', 'Animation Out', 'Selection Start', 'Selection Range', 'Base Font Size'].forEach(n => assert.ok(names.includes(n), a.file + ' thiếu ô ' + n));
    if (a.id === '38') assert.ok(names.includes('Pop Selected Word'), a.file);
    Object.keys(p.params).forEach(k => { if (names.includes(k)) mine[k] = p.params[k]; });
    const r = resolvePreset(Object.assign({}, p, { params: mine }), ps);
    assert.deepEqual(r.errors, [], a.file);
    assert.deepEqual(changed(ps, r.values), {}, a.file + ': giá trị trong file khác preset');
    const text = def.clientControls.find(c => c.type === 6 && listParams({ clientControls: [c] })[0].name === 'Base Text');
    if (p.font) assert.equal([].concat(text.fonteditinfo.fontEditValue)[0], p.font, a.file);
  });
});
test('thông số của Style giống nhau ở mọi file hiệu ứng của nó, và ô nào hiện ra cũng có trong file', () => {
  presets.forEach(p => {
    const lists = p.anims.map(a => { const ps = listParams(defOf(A.style(a.file))); return controlsOf(fullValues(ps, {}), ps.map(x => x.name)).flatMap(g => g.items.map(i => i.key)); });
    assert.ok(lists[0].length >= 2, p.name);
    lists.forEach(l => assert.deepEqual(l, lists[0], p.name));
  });
});
test('font nào ghi trong file MOGRT và preset cũng có trong gói cài', () => {
  const have = fs.readdirSync(A.dir('fonts')).map(f => f.replace(/\.(ttf|otf)$/i, '')), bad = new Set();
  presets.forEach(p => { if (p.font && !have.includes(p.font)) bad.add(p.font + ' · ' + p.name); });
  ['style', 'mogrt'].forEach(d => fs.readdirSync(A.dir(d)).filter(f => f.endsWith('.mogrt')).forEach(f => (defOf(path.join(A.dir(d), f)).clientControls || []).forEach(c => {
    [].concat((c.fonteditinfo || {}).fontEditValue || []).forEach(n => { if (n && !have.includes(n)) bad.add(n + ' · ' + f); });
  })));
  assert.deepEqual([...bad], []);
});
