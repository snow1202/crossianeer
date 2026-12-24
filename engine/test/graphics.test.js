'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const G = require('../graphics');
const zip = require('../zip');
const { uiStr } = require('../mogrt-def');
const ROOT = path.join(__dirname, '..', '..');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'presets/graphics/catalog.json'), 'utf8'));
const V = [1080, 1920];

for (const kind of ['banner', 'button']) {
  test(kind + ': catalog khớp ô chọn trong file .mogrt đi kèm, tên ô có thật', () => {
    const def = JSON.parse(zip.readEntry(path.join(ROOT, 'assets/mogrt', CAT[kind].mogrt + '.mogrt'), 'definition.json'));
    const c = def.clientControls.find(x => uiStr(x.uiName) === CAT[kind].menu);
    const menu = c.menucontent.map(uiStr);
    assert.strictEqual(CAT[kind].items.length, menu.length);
    CAT[kind].items.forEach(i => assert.strictEqual(menu[i.index - 1], i.menu));
    const names = def.clientControls.map(x => uiStr(x.uiName));
    const job = kind === 'banner' ? G.bannerJob(CAT.banner.items[0], {}, V) : G.buttonJob(CAT.button.items[1], { color: '#ff0000', color2: '#00ff00', intro: 2, idle: 2, cursor: 'hand' }, V);
    Object.keys(job.fields).forEach(n => assert.ok(names.includes(n), n));
  });
}

test('nền sáng → chữ đen, nền tối → chữ trắng', () => {
  CAT.banner.items.forEach(i => {
    const c = G.bannerJob(i, {}, V).fields['Text Color'][0];
    assert.ok(i.tone === 'light' ? c < 0.2 : c === 1, i.name);
    if (/Light$/.test(i.name)) assert.strictEqual(i.tone, 'light');
    if (/Dark$/.test(i.name)) assert.strictEqual(i.tone, 'dark');
  });
});

test('banner: số giảm giá bỏ dấu %, khung theo sequence', () => {
  const i = CAT.banner.items[0];
  assert.strictEqual(G.bannerJob(i, { percent: '80%' }, V).fields['Discount Number'], '80');
  assert.strictEqual(G.bannerJob(i, { percent: 60, pos: 'bottom' }, [1080, 1350]).fields['Frame (sequence ratio)'], 1);
  assert.strictEqual(G.bannerJob(i, { pos: 'bottom' }, V).fields['Banner Position'], 0);
  assert.deepStrictEqual(G.bannerLayout([2160, 3840]), { frame: 0, scale: 200, pos: [0.5, 0.5] });
  const wide = G.bannerLayout([1920, 1080], false);   // mép trên comp trùng mép trên khung
  assert.ok(Math.abs(wide.pos[1] * 1080 - 960 * 1920 / 1080) < 0.001);
  assert.ok(Math.abs(G.bannerLayout([1920, 1080], true).pos[1] + wide.pos[1] - 1) < 1e-9);
});

test('button: chỉ kiểu gradient nhận màu thứ hai', () => {
  const by = n => CAT.button.items.find(x => x.name === n), o = { color: '#ff0000', color2: '#0000ff' };
  assert.deepStrictEqual(G.buttonJob(by('Gradient'), o, V).fields['Gradient Color 2'], [0, 0, 1, 1]);
  assert.strictEqual(G.buttonJob(by('Shine Sweep'), o, V).fields['Gradient Color 2'], undefined);
  assert.strictEqual(G.buttonJob(by('Shine Sweep'), { cursor: 'none' }, V).fields['Show Cursor'], false);
});

test('button: màu sáng → chữ đen, màu đậm → chữ trắng; kiểu màu cố định không nhận màu', () => {
  const by = n => CAT.button.items.find(x => x.name === n), txt = (n, c, d) => G.buttonJob(by(n), { color: c, color2: d }, V).fields['Text Color'][0];
  ['#e8252a', '#ff7a18', '#2ea02c', '#1e6fe0', '#7c4dff', '#ff4fa3', '#111111'].forEach(c => assert.strictEqual(txt('Shine Sweep', c), 1, c));
  ['#ffc400', '#ffffff'].forEach(c => assert.ok(txt('Shine Sweep', c) < 0.2, c));
  assert.ok(txt('Gradient', '#ffc400', '#ffffff') < 0.2);
  assert.strictEqual(txt('Pill + Arrow', '#ffc400'), 1);
  ['Gold Metallic', 'Glass'].forEach(n => assert.strictEqual(G.buttonJob(by(n), { color: '#ff0000' }, V).fields['Button Color'], undefined));
});

test('ảnh sát mép trên / dưới, đọc cỡ PNG', () => {
  const j = G.imageJob({ name: 'x' }, { pos: 'top' }, V, [1950, 800]);
  assert.ok(Math.abs(j.pos[1] - 800 * (1080 / 1950) / 2 / 1920) < 1e-9);
  assert.ok(Math.abs(G.imageJob({ name: 'x' }, { pos: 'bottom' }, V, [1950, 800]).pos[1] + j.pos[1] - 1) < 1e-9);
  const b = Buffer.alloc(30); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(1950, 16); b.writeUInt32BE(800, 20);
  assert.deepStrictEqual(G.imageSize(b), { type: 'png', w: 1950, h: 800 });
  assert.strictEqual(G.imageSize(Buffer.from('RIFFxxxxWEBPVP8 aaaaaaaaaaaaaaaaaaaa')), null);
});

test('button: menu trong catalog và trong panel khớp file MOGRT, file mang thông số đánh dấu bản mới', () => {
  const root = path.join(__dirname, '../..'), def = JSON.parse(require('../zip').readEntry(path.join(root, 'assets/mogrt', CAT.button.mogrt + '.mogrt'), 'definition.json').toString('utf8'));
  const ctl = n => def.clientControls.find(c => c.uiName.strDB[0].str === n), menu = n => ctl(n).menucontent.map(m => m.strDB[0].str);
  assert.deepStrictEqual(CAT.button.items.map(x => x.menu), menu('Button Style'));
  CAT.button.items.forEach((x, i) => assert.strictEqual(x.index, i + 1));
  const js = fs.readFileSync(path.join(root, 'plugin/js/banner.js'), 'utf8'), list = n => JSON.parse(new RegExp('var ' + n + ' = (\\[.*?\\]);').exec(js)[1].replace(/'/g, '"')).slice(1);
  assert.deepStrictEqual(list('IDLE'), menu('Idle Effect').slice(1)); assert.deepStrictEqual(list('INTRO'), menu('Intro Animation').slice(1));
  assert.ok(ctl(G.buttonJob(CAT.button.items[0], {}, V).mark), 'host dựa vào thông số này để nhận ra button bản cũ');
});

test('banner: mọi thông số plugin ghi đều có trong file MOGRT, file không còn thông số của bản cũ', () => {
  const def = JSON.parse(require('../zip').readEntry(path.join(__dirname, '../../assets/mogrt', CAT.banner.mogrt + '.mogrt'), 'definition.json').toString('utf8'));
  const names = def.clientControls.map(c => c.uiName.strDB[0].str), j = G.bannerJob(CAT.banner.items[0], {}, V);
  for (const k of Object.keys(j.fields)) assert.ok(names.includes(k), k);
  assert.ok(j.old && !names.includes(j.old), 'host dựa vào thông số này để nhận ra banner bản cũ');
  const menu = def.clientControls.find(c => c.uiName.strDB[0].str === 'Background').menucontent.map(m => m.strDB[0].str);
  for (const x of CAT.banner.items) assert.strictEqual(menu[x.index - 1], x.menu);
});
