'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { controlsOf, cleanOver, gradOf } = require('../controls'), CL = require('../../plugin/js/colors');
const W = [1, 1, 1, 1], R = [1, 0, 0, 1];
const plain = { 'Base Color': W, 'Highlight Color': W, 'Base Font Size': 60, 'Highlight Font Size': 60, 'Base Stroke Width': 0, 'Base Stroke Color': W, 'Highlight Stroke Width': 0, 'Highlight Stroke Color': W, 'Box Opacity': 0, 'Box Color': R };
const ids = v => controlsOf(v).map(g => g.id);

test('Style không có tính năng nào thì không hiện nhóm đó', () => {
  assert.deepEqual(ids(plain), ['text']);
  assert.deepEqual(controlsOf(plain)[0].items.map(i => i.key), ['Base Color', 'Base Font Size']);
  assert.deepEqual(gradOf(plain), { hl: false, box: false });
});
test('có từ highlight, có box, có glow thì hiện đúng các nhóm đó', () => {
  const v = Object.assign({}, plain, { 'Highlight Color': R, 'Box Opacity': 100, 'Glow Intensity': 40, 'Glow Color': R, 'Glow Radius': 20 });
  assert.deepEqual(ids(v), ['text', 'hl', 'box', 'glow']);
  assert.deepEqual(gradOf(v), { hl: true, box: true });
});
test('chỉ nhận ô Style có, đúng loại, trong khoảng', () => {
  const g = controlsOf(plain);
  assert.deepEqual(cleanOver({ 'Base Color': '#0000ff', 'Base Font Size': 9999, 'Box Color': '#00ff00', la: 1 }, g), { 'Base Color': [0, 0, 1, 1], 'Base Font Size': 200 });
  assert.deepEqual(cleanOver({ 'Base Color': 'đỏ', 'Base Font Size': '80' }, g), {});
});
test('chỉnh chữ thường thì từ highlight đang giống nó đi theo; đang khác thì giữ riêng', () => {
  let v = CL.over(plain, { 'Base Font Size': 90 }); assert.equal(v['Highlight Font Size'], 90);
  v = CL.over(Object.assign({}, plain, { 'Highlight Color': R }), { 'Base Color': '#0000ff' });
  assert.deepEqual([v['Base Color'], v['Highlight Color']], [[0, 0, 1, 1], R]);
  assert.equal(plain['Base Font Size'], 60);
});
test('Style có hình nền riêng: Box Color không kèm Box Opacity vẫn hiện nhóm Box, có Accent, không cho gradient', () => {
  const v = Object.assign({}, plain, { 'Accent Color': R, 'Accent Size': 8 }); delete v['Box Opacity'];
  assert.deepEqual(ids(v), ['text', 'box', 'accent']);
  assert.deepEqual(gradOf(v), { hl: false, box: false });
  assert.deepEqual(cleanOver({ 'Accent Color': '#00ff00', 'Accent Size': 9999, 'Box Color': '#0000ff' }, controlsOf(v)), { 'Accent Color': [0, 1, 0, 1], 'Accent Size': 60, 'Box Color': [0, 0, 1, 1] });
});
