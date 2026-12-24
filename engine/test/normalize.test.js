// engine/test/normalize.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { tokenize, normToken, normSeq, stripMarks } = require('../normalize');

test('tokenize tách theo khoảng trắng, giữ dấu câu', () => {
  assert.deepEqual(tokenize('Wait for it,  this  serum!'), ['Wait', 'for', 'it,', 'this', 'serum!']);
});

test('normToken: thường hoá, bỏ dấu câu hai đầu, bỏ nháy', () => {
  assert.deepEqual(normToken('"Serum!"', 'en'), ['serum']);
  assert.deepEqual(normToken("don't", 'en'), ['dont']);
  assert.deepEqual(normToken('well-known', 'en'), ['well', 'known']);
  assert.deepEqual(normToken('...', 'en'), []);
});

test('normToken: số tiếng Anh thành chữ', () => {
  assert.deepEqual(normToken('7', 'en'), ['seven']);
  assert.deepEqual(normToken('21', 'en'), ['twenty', 'one']);
  assert.deepEqual(normToken('$99', 'en'), ['ninety', 'nine', 'dollars']);
  assert.deepEqual(normToken('50%', 'en'), ['fifty', 'percent']);
  assert.deepEqual(normToken('1,500', 'en'), ['one', 'thousand', 'five', 'hundred']);
  assert.deepEqual(normToken('2025', 'en'), ['twenty', 'twenty', 'five']);
  assert.deepEqual(normToken('2005', 'en'), ['two', 'thousand', 'five']);
  assert.deepEqual(normToken('4.5', 'en'), ['four', 'point', 'five']);
  assert.deepEqual(normToken('10k', 'en'), ['ten', 'thousand']);
});

test('tiếng Việt: bỏ dấu, đ → d, giữ số', () => {
  assert.equal(stripMarks('Làn da rạng rỡ, đẹp'), 'Lan da rang ro, dep');
  assert.deepEqual(normToken('Đẹp!', 'vi'), ['dep']);
  assert.deepEqual(normToken('7', 'vi'), ['7']);
});

test('normSeq giữ chỉ số token gốc', () => {
  assert.deepEqual(normSeq(['only', '$5', 'today'], 'en'), [
    { n: 'only', src: 0 }, { n: 'five', src: 1 }, { n: 'dollars', src: 1 }, { n: 'today', src: 2 },
  ]);
});

test('tiền có xu đọc kiểu nói, % đứng riêng', () => {
  assert.deepEqual(normToken('$21.99!', 'en'), ['twenty', 'one', 'dollars', 'ninety', 'nine']);
  assert.deepEqual(normToken('%', 'en'), ['percent']);
});
