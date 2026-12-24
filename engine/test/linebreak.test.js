'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ruleLines, fromAI, prompt } = require('../linebreak');

const PARA = "My friend stopped me at book club. Did you lose weight? Something's different. Nope, same me. New bra. One pull… and *THIS* is what she noticed. FormaLift lifts the look of sagging breasts with just one gentle pull! Get it now at *69% OFF*, just $21.99!";
const words = s => s.split(/\s+/).filter(Boolean);

test('ruleLines: giữ nguyên từng token, đúng thứ tự', () => {
  const lines = ruleLines(PARA, { maxChars: 28 });
  assert.deepEqual(words(lines.join(' ')), words(PARA));
  assert.ok(lines.length >= 8);
});

test('ruleLines: không dòng nào quá dài nhiều, không kết thúc bằng từ chức năng', () => {
  const lines = ruleLines(PARA, { maxChars: 28 });
  for (const l of lines.slice(0, -1)) {
    assert.ok(l.length <= 28 * 1.5, l);
    assert.ok(!/\b(the|and|of|at|with|a|to)$/i.test(l), 'kết thúc bằng từ chức năng: ' + l);
  }
});

test('ruleLines: ưu tiên ngắt sau dấu câu', () => {
  const lines = ruleLines(PARA, { maxChars: 28 });
  assert.ok(lines.includes('Did you lose weight?'), lines.join(' | '));
});

test('ruleLines: giữ chỗ xuống dòng sẵn có, dòng ngắn không đụng', () => {
  assert.deepEqual(ruleLines('New bra\nOne pull…', { maxChars: 28 }), ['New bra', 'One pull…']);
});

test('ruleLines: tiếng Việt không để "của / và" cuối dòng', () => {
  const vi = 'Liệu trình trẻ hoá da bằng công nghệ HIFU giúp nâng cơ và xoá nhăn của làn da chỉ sau một lần điều trị';
  const lines = ruleLines(vi, { maxChars: 26 });
  assert.deepEqual(words(lines.join(' ')), words(vi));
  for (const l of lines.slice(0, -1)) assert.ok(!/(của|và|với|cho)$/.test(l), l);
});

test('fromAI: dựng lại từ chữ gốc dù AI sửa chính tả, dấu câu, bỏ dấu sao', () => {
  const ai = 'My friend stopped me at book club\nDid you lose weight\nSomethings different\nNope same me\nNew bra\nOne pull...\nand THIS is what she noticed\nFormaLift lifts the look\nof sagging breasts\nwith just one gentle pull\nGet it now at 69% OFF\njust $21.99';
  const r = fromAI(PARA, ai, { maxChars: 28 });
  assert.equal(r.ok, true);
  assert.deepEqual(words(r.lines.join(' ')), words(PARA));             // chữ gốc, kể cả *THIS* và dấu câu
  assert.ok(r.lines.includes('and *THIS* is what she noticed.'), r.lines.join(' | '));
  assert.ok(r.lines.includes('Did you lose weight?'));
  assert.ok(r.lines.includes('just $21.99!'));
});

test('fromAI: AI đánh số dòng thì bỏ số, không ăn số của script', () => {
  const t = '70% off hot sale today only for you\n5-star premium comfort';
  const ai = '1. 70% off hot sale\n2. today only for you\n3. 5-star premium comfort';
  const r = fromAI(t, ai, { maxChars: 20 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, ['70% off hot sale', 'today only for you', '5-star premium comfort']);
});

test('fromAI: AI viết lại câu → không dùng, quay về ngắt theo luật', () => {
  const r = fromAI(PARA, 'Totally different text here\nthat the model invented', { maxChars: 28 });
  assert.equal(r.ok, false);
  assert.deepEqual(words(r.lines.join(' ')), words(PARA));
});

test('fromAI: không gộp hai dòng gốc dù AI gộp', () => {
  const r = fromAI('New bra\nOne pull', 'New bra One pull', { maxChars: 28 });
  assert.deepEqual(r.lines, ['New bra', 'One pull']);
});

test('prompt: có script và giới hạn ký tự', () => {
  const p = prompt('abc def', { maxChars: 30 });
  assert.match(p, /abc def/); assert.match(p, /30 characters/);
});
