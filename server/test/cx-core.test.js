'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const cx = require('../../cep-helper/jsx/cx-core');

const RAW = '{"capPropFontEdit":true,"textEditValue":"Text Animation by Tung","fontEditValue":"Montserrat-Black","fontSizeEditValue":50}';

test('ghi chữ chỉ thay textEditValue, đọc lại đúng (cả tiếng Việt và ngoặc kép)', () => {
  const out = cx.cxWriteText(RAW, 'Làn da "rạng rỡ"\nsau 7 ngày');
  assert.ok(out.includes('"fontEditValue":"Montserrat-Black"'));
  assert.ok(out.includes('\\u00e0'));
  assert.equal(cx.cxReadText(out), 'Làn da "rạng rỡ"\nsau 7 ngày');
  assert.equal(JSON.parse(out).textEditValue, 'Làn da "rạng rỡ"\nsau 7 ngày');
  assert.equal(cx.cxWriteText('{"a":1}', 'x'), null);
});

test('ticks, tìm ô, tên clip, stringify', () => {
  assert.equal(cx.cxTicks(1.5), '381024000000');
  assert.equal(cx.cxFindParam(['Base Text', 'Selection Start'], ' selection start '), 1);
  assert.equal(cx.cxIsOurs(cx.cxClipName('Wait for it')), true);
  assert.equal(cx.cxIsOurs('Text All-In-One v7'), false);
  const o = { a: [1, 'x"y', true, null], b: { c: 'đẹp' } };
  assert.deepEqual(JSON.parse(cx.cxStringify(o)), o);
});

test('đổi font chỉ thay fontEditValue; ô không cho đổi font → null', () => {
  const o = JSON.parse(cx.cxWriteFont(RAW, 'Heebo-Bold'));
  assert.equal(o.fontEditValue, 'Heebo-Bold');
  assert.equal(o.textEditValue, 'Text Animation by Tung');
  assert.equal(cx.cxWriteFont('{"textEditValue":"x"}', 'Heebo-Bold'), null);
});

test('cxWriteFont: dạng danh sách của Premiere, giữ chữ và số đoạn', () => {
  const raw = '{"capPropFontEdit":true,"fontEditValue":["Montserrat-Black","Arial"],"textEditValue":"a \\"b\\""}';
  const o = JSON.parse(cx.cxWriteFont(raw, 'Heebo-Bold'));
  assert.deepEqual(o.fontEditValue, ['Heebo-Bold', 'Heebo-Bold']);
  assert.equal(o.textEditValue, 'a "b"');
  assert.equal(cx.cxWriteFont(raw.replace('true', 'false'), 'Heebo-Bold'), null);
});

test('mép clip hít đúng khung hình của sequence 23,976', () => {
  const tb = '10594584000';
  const t = Number(cx.cxFrameTicks(102, tb));
  assert.equal(t % Number(tb), 0);
  assert.ok(Math.abs(t / cx.CX_TICKS - 102) <= Number(tb) / cx.CX_TICKS / 2 + 1e-9);
  assert.equal(cx.cxFrameTicks(1.5, 0), cx.cxTicks(1.5));
});
