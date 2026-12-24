'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const A = require('../anim');
const catalog = require(path.join(__dirname, '../../presets/anim/catalog.json'));

test('catalog: đủ 17 hiệu ứng, mỗi hiệu ứng có tên và mô tả; Style chỉ dùng hiệu ứng có trong đó', () => {
  assert.equal(Object.keys(catalog).length, 17);
  Object.entries(catalog).forEach(([id, a]) => assert.ok(/^\d\d$/.test(id) && a.name && a.tip, id));
  const fs = require('node:fs'), dir = path.join(__dirname, '../../presets');
  fs.readdirSync(dir).filter(f => /\.json$/.test(f)).forEach(f => {
    const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), ids = (p.anims || []).map(a => a.id), def = (p.suggest || {}).anim;
    assert.ok(ids.length && ids.every(i => catalog[i]), f);
    assert.ok(!def || ids.includes(def), f + ': hiệu ứng mặc định phải là của chính Style');
  });
});

test('karaoke: chỉ clip đầu chạy vào, chỉ clip cuối chạy ra; dòng thường giữ cả hai', () => {
  const clips = [
    { start: 0, end: 1, text: 'x y', selStart: 0 },
    { start: 1, end: 1.4, text: 'a b c', selStart: 1 }, { start: 1.4, end: 1.8, text: 'a b c', selStart: 2 }, { start: 1.8, end: 2.5, text: 'a b c', selStart: 3 },
    { start: 2.5, end: 3, text: 'd e', selStart: 1 },
    // từ khoá: dòng liền nhau, từ khoá ở vị trí 2 → vẫn là dòng mới, chạy đủ vào/ra
    { start: 3, end: 4, text: 'and THIS is it', selStart: 2 },
  ];
  const r = A.animFields(clips, ['Animation In', 'Animation Out', 'Base Text']);
  assert.deepEqual(r.map(c => [c.fields['Animation In'], c.fields['Animation Out']]), [[true, true], [true, false], [false, false], [false, true], [true, true], [true, true]]);
  assert.equal(A.animFields(clips, ['Base Text']), clips);
});

test('file tự chạy karaoke: Không hiệu ứng thì tắt cả vào, ra và cú pop từng từ', () => {
  const names = ['Auto Karaoke', 'Clip Length', 'Animation In', 'Animation Out', 'Pop Selected Word'], c = [{ start: 1, end: 3, text: 'a b', auto: true, parts: [] }];
  assert.deepEqual(A.animFields(c, names, { none: true })[0].fields, { 'Auto Karaoke': true, 'Clip Length': 2, 'Animation In': false, 'Animation Out': false, 'Pop Selected Word': false });
  assert.deepEqual(A.animFields(c, names, { out: false })[0].fields, { 'Auto Karaoke': true, 'Clip Length': 2, 'Animation In': true, 'Animation Out': false, 'Pop Selected Word': true });
});

test('modeFields: chỉ karaoke mới giữ mờ từ chưa đọc và tô dồn', () => {
  const v = { 'Upcoming Opacity': 30, 'Highlight Trail': true };
  const kw = A.modeFields([{ start: 0, end: 1, text: 'a b c', selStart: 2 }], v);
  assert.deepEqual(kw[0].fields, { 'Upcoming Opacity': 100, 'Highlight Trail': false });
  const kara = [{ start: 0, end: 1, text: 'a b', selStart: 1 }, { start: 1, end: 2, text: 'a b', selStart: 2 }];
  assert.deepEqual(A.modeFields(kara, v), kara);
  assert.deepEqual(A.modeFields([{ start: 0, end: 1, text: 'a', selStart: 1 }], v)[0].fields, undefined);
  assert.deepEqual(A.modeFields([{ start: 0, end: 1, text: 'a b c', selStart: 2 }], { 'Upcoming Opacity': 100 })[0].fields, undefined);
});

test('karaoke hở 1 khung hình vẫn được nhận là một dòng', () => {
  const { sameLine } = require('../anim');
  assert.equal(sameLine({ text: 'a b', end: 101.977, selStart: 1 }, { text: 'a b', start: 102.0186, selStart: 2 }), true);
  assert.equal(sameLine({ text: 'a b', end: 101.9, selStart: 1 }, { text: 'a b', start: 102.0186, selStart: 2 }), false);
});

test('animFields: caption ngắn thì tăng tốc vừa đủ, kiểu không có lúc ra thì giữ tắt', () => {
  const N = ['Animation In', 'Animation Out', 'Animation Speed (%)', 'Pop Selected Word'];
  const r = A.animFields([{ start: 0, end: 3, text: 'a b', selStart: 1 }, { start: 5, end: 6.5, text: 'c d', selStart: 1 }, { start: 8, end: 8.2, text: 'e f', selStart: 1 }], N, { time: { in: 1.2, out: 1, region: 1.3 }, out: false });
  assert.deepEqual(r.map(c => c.fields['Animation Speed (%)']), [undefined, 115, 132]);
  assert.ok(r.every(c => c.fields['Animation Out'] === false && c.fields['Pop Selected Word'] === false));
});

test('animFields: karaoke bật từng từ đúng lúc đọc, từ ngắn vẫn kịp bật', () => {
  const N = ['Animation In', 'Animation Out', 'Animation Speed (%)', 'Pop Selected Word', 'Pop Length'];
  const r = A.animFields([{ start: 0, end: 0.3, text: 'a b', selStart: 1 }, { start: 0.3, end: 2.3, text: 'a b', selStart: 2 }], N, { time: { in: 0.9, out: 0.42, region: 1.32 } });
  assert.deepEqual(r.map(c => [c.fields['Pop Selected Word'], c.fields['Pop Length'], c.fields['Animation Speed (%)']]), [[true, 21, undefined], [true, 10, undefined]]);
});

test('thư viện kiểu: Text All-In-One gốc đứng đầu, hiệu ứng gợi ý có trong catalog', () => {
  const dir = path.join(__dirname, '../../presets'), all = require('node:fs').readdirSync(dir).filter(f => f.endsWith('.json')).map(f => require(path.join(dir, f)));
  assert.deepEqual(all.filter(p => typeof p.order === 'number').map(p => p.id), ['text-aio-goc']);
  all.forEach(p => { if ((p.suggest || {}).anim) assert.match(p.suggest.anim, /^\d\d$/, p.id); });
});

test('styleOnly: chép style không mang theo ô tính riêng cho từng clip', () => {
  const { styleOnly } = require('../anim');
  assert.deepEqual(styleOnly({ 'Base Font Size': 92, 'Animation In': true, 'Animation Out': false, 'Animation Speed (%)': 180, 'Pop Selected Word': true, 'Pop Length': 9, 'Upcoming Opacity': 40, 'Highlight Trail': true, 'Glow Intensity': 66 }),
    { 'Base Font Size': 92, 'Glow Intensity': 66 });
  assert.deepEqual(styleOnly(null), {});
});

test('file karaoke: ghi Clip Length và bật Auto Karaoke; dòng không highlight thì tắt; giữ mờ từ chưa đọc', () => {
  const N = ['Animation In', 'Animation Out', 'Animation Speed (%)', 'Pop Selected Word', 'Pop Length', 'Auto Karaoke', 'Clip Length'];
  const r = A.animFields([{ start: 1, end: 2.5, text: 'a b', selStart: 1, auto: true, parts: [] }, { start: 3, end: 4, text: 'c', selStart: 0 }], N, { time: { in: 0.9, out: 0.42, region: 1.32 }, out: false });
  assert.deepEqual(r[0].fields, { 'Auto Karaoke': true, 'Clip Length': 1.5, 'Animation In': true, 'Animation Out': false, 'Pop Selected Word': true });
  assert.equal(r[1].fields['Auto Karaoke'], false);
  assert.equal(r[0].parts, undefined);
  assert.equal(A.modeFields([{ start: 0, end: 1, text: 'a b c', selStart: 1, auto: true }], { 'Upcoming Opacity': 30 })[0].fields, undefined);
  assert.deepEqual(A.styleOnly({ 'Auto Karaoke': true, 'Clip Length': 2, 'Base Font Size': 60 }), { 'Base Font Size': 60 });
});
