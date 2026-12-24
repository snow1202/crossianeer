// engine/test/mogrt-preset.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { listParams, pickLatest } = require('../mogrt-def');
const { hexToRgba, resolvePreset } = require('../preset');

const def = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/aio-v7-definition.json'), 'utf8'));
const preset = JSON.parse(fs.readFileSync(path.join(__dirname, '../../presets/tu-noi-bat.json'), 'utf8'));

test('listParams đọc tên, kiểu, giới hạn', () => {
  const p = listParams(def);
  const by = Object.fromEntries(p.map(x => [x.name, x]));
  assert.equal(by['Base Text'].type, 'text');
  assert.equal(by['Selection Start'].type, 'number');
  assert.equal(by['Selection Start'].max, 20);
  assert.equal(by['Highlight Color'].type, 'color');
  assert.equal(by['Base All Caps'].type, 'checkbox');
});

test('pickLatest lấy bản số lớn nhất', () => {
  const files = ['Text All-In-One v5.mogrt', 'Button v3.mogrt', 'Text All-In-One v12.mogrt', 'Text All-In-One v7.mogrt'];
  assert.equal(pickLatest(files, 'Text All-In-One'), 'Text All-In-One v12.mogrt');
  assert.equal(pickLatest(files, 'Banner'), null);
});

test('hexToRgba', () => {
  assert.deepEqual(hexToRgba('#FF0000'), [1, 0, 0, 1]);
  assert.deepEqual(hexToRgba('#00000080'), [0, 0, 0, 128 / 255]);
  assert.equal(hexToRgba('red'), null);
});

test('resolvePreset hợp lệ với v7', () => {
  const r = resolvePreset(preset, listParams(def));
  assert.equal(r.ok, true, r.errors.join('; '));
  assert.deepEqual(r.values['Highlight Color'], hexToRgba('#FFD43B'));
  assert.equal(r.values['Base All Caps'], true);
});

test('resolvePreset báo tham số thiếu và giá trị sai', () => {
  const bad = Object.assign({}, preset, { textField: 'Text', params: { 'Base Font Size': 9999, 'Nope': 1, 'Base Color': 'xx' } });
  const r = resolvePreset(bad, listParams(def));
  assert.equal(r.ok, false);
  assert.ok(r.errors.some(e => e.includes('"Text"')));
  assert.ok(r.errors.some(e => e.includes('"Nope"')));
  assert.ok(r.errors.some(e => e.includes('Base Font Size')));
  assert.ok(r.errors.some(e => e.includes('Base Color')));
});
