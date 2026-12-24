'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { groupCaptions, parseText, planEdit } = require('../captions');
const c = (track, start, end, text, selStart, selRange) => ({ track, start, end, text, selStart, selRange: selRange || 1 });

test('gom clip con karaoke thành một dòng; hai câu khác nhau hoặc khác track vẫn tách', () => {
  const rows = groupCaptions([c(3, 1, 1.5, 'Glow in days', 1), c(3, 1.5, 2, 'Glow in days', 2), c(3, 2, 3, 'Glow in days', 3), c(3, 3, 4, 'Try it', 0), c(2, 0, 1, 'Glow in days', 1)]);
  assert.deepEqual(rows.map(r => [r.track, r.start, r.end, r.show, r.karaoke, r.clips.length]),
    [[2, 0, 1, '*Glow* in days', false, 1], [3, 1, 3, 'Glow in days', true, 3], [3, 3, 4, 'Try it', false, 1]]);
});

test('hai caption giống chữ, không highlight, nằm liền nhau là hai dòng riêng', () => {
  assert.equal(groupCaptions([c(2, 0, 1, 'Go go', 0), c(2, 1, 2, 'Go go', 0)]).length, 2);
});

test('từ khoá hiện trong *dấu sao*, gõ lại thì highlight đi theo từ đó', () => {
  const [r] = groupCaptions([c(2, 0, 1, 'One pull and THIS is it', 4)]);
  assert.equal(r.show, 'One pull and *THIS* is it');
  assert.deepEqual(planEdit(r, 'Just one pull and *THIS bra* is it').map(x => [x.text, x.selStart, x.selRange, x.old]), [['Just one pull and THIS bra is it', 5, 2, 'One pull and THIS is it']]);
  assert.deepEqual(planEdit(r, 'One pull is it').map(x => x.selStart), [0]);
});

test('không gõ dấu sao vào caption không highlight thì vẫn không highlight', () => {
  const [r] = groupCaptions([c(2, 0, 1, 'Simple and clean', 0)]);
  assert.deepEqual(planEdit(r, 'Simple, clean').map(x => [x.text, x.selStart]), [['Simple, clean', 0]]);
});

test('karaoke: cùng số từ giữ nhịp cũ; khác số từ thì chia đều, không sót từ nào', () => {
  const [r] = groupCaptions([c(3, 1, 1.5, 'a b c', 1), c(3, 1.5, 2, 'a b c', 2), c(3, 2, 3, 'a b c', 3)]);
  assert.deepEqual(planEdit(r, 'x y z').map(x => [x.selStart, x.selRange]), [[1, 1], [2, 1], [3, 1]]);
  assert.deepEqual(planEdit(r, 'x y z t u').map(x => [x.selStart, x.selRange]), [[1, 1], [2, 2], [4, 2]]);
  const short = planEdit(r, 'x y');
  assert.ok(short.every(x => x.selStart >= 1 && x.selStart <= 2));
  assert.equal(groupCaptions(short.map((x, i) => c(3, [1, 1.5, 2][i], [1.5, 2, 3][i], x.text, x.selStart, x.selRange))).length, 1, 'đọc lại vẫn là một dòng');
});

test('xuống dòng tay hiện " | " và ghi lại đúng chỗ xuống dòng', () => {
  const [r] = groupCaptions([c(2, 0, 1, 'Line one\rLine two', 0)]);
  assert.equal(r.show, 'Line one | Line two');
  assert.equal(parseText('Line one | Line 2').text, 'Line one\rLine 2');
  assert.deepEqual(planEdit(r, '   '), []);
});

test('karaoke một clip: sửa số từ thoải mái, ghi lại độ dài clip; gõ *dấu sao* thì thành keyword', () => {
  const [r, q] = groupCaptions([Object.assign(c(3, 1, 3, 'a b c', 1), { auto: true }), Object.assign(c(3, 3, 4, 'a b c', 1), { auto: true })]);
  assert.deepEqual([r.show, r.karaoke, r.clips.length, q.start], ['a b c', true, 1, 3]);
  const [e] = planEdit(r, 'x y z t u');
  assert.deepEqual([e.text, e.selStart, e.selRange, e.fields], ['x y z t u', 1, 1, { 'Auto Karaoke': true, 'Clip Length': 2 }]);
  const [k] = planEdit(r, 'a *b* c');
  assert.deepEqual([k.selStart, k.fields['Auto Karaoke']], [2, false]);
});

test('editedRow: dòng trả về sau khi ghi giống hệt đọc lại timeline', () => {
  const { editedRow } = require('../captions');
  const A = (x) => Object.assign(x, { auto: true });
  const cases = [
    [[c(2, 0, 1, 'one two three', 2, 1)], ['one two four', 'one *two four*', '*new*', 'a | b c']],
    [[c(2, 0, 1, 'Simple and clean', 0)], ['Simple, clean', 'so *clean*']],
    [[A(c(3, 1, 3, 'a b c', 1))], ['x y', 'a *b* c']],
    [[c(3, 1, 1.5, 'a b c', 1), c(3, 1.5, 2, 'a b c', 2), c(3, 2, 3, 'a b c', 3)], ['x y z', 'x y z t u']],
  ];
  for (const [clips, texts] of cases) for (const t of texts) {
    const [row] = groupCaptions(clips), items = planEdit(row, t);
    const reread = groupCaptions(clips.map((k, i) => Object.assign({}, k, { text: items[i].text, selStart: items[i].selStart, selRange: items[i].selRange }, k.auto ? { auto: items[i].fields['Auto Karaoke'] } : {})));
    assert.equal(reread.length, 1, t); assert.deepEqual(editedRow(row, items), reread[0], t);
  }
});
