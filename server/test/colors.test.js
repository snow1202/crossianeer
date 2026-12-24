'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const CL = require('../../plugin/js/colors');
const HL = require('../../plugin/js/highlight');
const PALETTES = require('../../plugin/js/palettes');

test('bảng màu: id không trùng, mỗi dải ít nhất 2 màu đúng dạng #RRGGBB', () => {
  assert.equal(new Set(PALETTES.map(p => p.id)).size, PALETTES.length);
  PALETTES.forEach(p => { assert.ok(p.name && p.colors.length >= 2, p.id); p.colors.forEach(c => assert.match(c, /^#[0-9A-F]{6}$/)); });
  assert.deepEqual(['grad', 'saas', 'trend'].map(g => PALETTES.filter(p => p.group === g).length), [66, 19, 39]);
});

test('gradient chữ chỉ đụng ô gradient, không sửa giá trị gốc của kiểu', () => {
  const v = { 'Base Color': [1, 1, 1, 1], 'Box Opacity': 0 }, r = CL.apply(v, { hl: ['#FF0000', '#0000FF'] });
  assert.deepEqual(r, { 'Base Color': [1, 1, 1, 1], 'Box Opacity': 0, 'Enable Gradient': true, 'Gradient Start': [1, 0, 0, 1], 'Gradient End': [0, 0, 1, 1] });
  assert.deepEqual(Object.keys(v), ['Base Color', 'Box Opacity']);
});

test('gradient hộp: kiểu chưa có hộp thì bật hộp, có rồi thì giữ độ đậm', () => {
  assert.equal(CL.apply({}, { box: ['#FF0000', '#0000FF'] })['Box Opacity'], 100);
  assert.equal(CL.apply({ 'Box Opacity': 60 }, { box: ['#FF0000', '#0000FF'] })['Box Opacity'], 60);
});

test('màu hỏng hoặc không chọn gì thì giữ nguyên kiểu', () => {
  [null, {}, { hl: ['đỏ', '#0000FF'] }, { hl: ['#FF0000'] }].forEach(c => assert.deepEqual(CL.apply({ a: 1 }, c), { a: 1 }));
});

test('tô gradient cho từ thì kiểu một màu cũng dùng được Từ khoá', () => {
  const v = { 'Base Color': [1, 1, 1, 1], 'Highlight Color': [1, 1, 1, 1] };
  assert.equal(HL.modes(v, false).keyword, false);
  assert.equal(HL.modes(CL.apply(v, { hl: ['#FF0000', '#0000FF'] }), false).keyword, true);
});
