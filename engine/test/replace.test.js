'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { planReplace, fullValues, selection } = require('../replace');

test('replace: cùng file thì sửa tại chỗ, khác file thì thay clip; chỉ lấy clip được chọn', () => {
  const clips = [
    { track: 2, start: 1, end: 2, text: 'b', selStart: 0, file: 'Text AIO v6 - 26 Bouncy Drop', textField: 'Base Text', sel: true },
    { track: 2, start: 0, end: 1, text: 'a', selStart: 1, file: 'Text All-In-One v7', textField: 'Base Text', sel: true },
    { track: 2, start: 2, end: 3, text: 'c', selStart: 1, file: 'Text All-In-One v7', textField: 'Base Text', sel: false },
  ];
  const r = planReplace(clips, { names: ['/x/Text All-In-One v7.mogrt'], paramNames: ['Base Text'] });
  assert.deepEqual(r.map(x => [x.text, x.inPlace]), [['a', true], ['b', false]]);
});

test('replace: karaoke chọn một từ giữa dòng → không chạy lại animation vào / ra', () => {
  const mk = (s, k, sel) => ({ track: 1, start: s, end: s + 1, text: 'x y z', selStart: k, selRange: 1, file: 'cũ', textField: 'Base Text', sel });
  const r = planReplace([mk(0, 1), mk(1, 2, true), mk(2, 3)], { names: ['mới'], paramNames: ['Animation In', 'Animation Out'] });
  assert.deepEqual(r.map(x => x.fields), [{ 'Animation In': false, 'Animation Out': false }]);
});

test('replace: track khác nhau không tính là cùng dòng karaoke', () => {
  const mk = (t, s, k) => ({ track: t, start: s, end: s + 1, text: 'x y', selStart: k, file: 'cũ', sel: true });
  const r = planReplace([mk(1, 0, 1), mk(2, 1, 2)], { names: [], paramNames: ['Animation In', 'Animation Out'] });
  assert.deepEqual(r.map(x => x.fields['Animation In']), [true, true]);
});

test('replace: highlight % của Captioneer → số thứ tự từ', () => {
  assert.deepEqual(selection({ text: 'this serum changed everything', hlStart: 75, hlEnd: 100 }), { selStart: 4, selRange: 1 });
  assert.deepEqual(selection({ text: 'a b c', hlStart: 33.333, hlEnd: 100 }), { selStart: 2, selRange: 2 });
  assert.deepEqual(selection({ text: 'a b c', hlStart: 0, hlEnd: 0 }), { selStart: 0, selRange: 1 });
});

test('replace: ô kiểu mới không nhắc tới về mặc định, giữ ô riêng từng clip', () => {
  const v = fullValues([{ name: 'Box Opacity', type: 'number', value: 0 }, { name: 'Selection Start', type: 'number', value: 0 }, { name: 'Animation In', type: 'checkbox', value: true }, { name: 'Base Text', type: 'text', value: 'x' }], { 'Base Font Size': 60 });
  assert.deepEqual(v, { 'Box Opacity': 0, 'Base Font Size': 60 });
  assert.deepEqual(fullValues([{ name: 'Animate By', type: 'dropdown', value: 1 }], {}), { 'Animate By': 0 });
});

test('replace: karaoke kiểu cũ (mỗi từ một clip) gộp thành một clip cả dòng; keyword để riêng', () => {
  const { splitKaraoke } = require('../replace');
  const mk = (s, k, text, sel) => ({ track: 5, start: s, end: s + 1, text, selStart: k, selRange: 1, file: 'Text AIO v8 - 38 Word Pop', textField: 'Base Text', sel });
  const r = splitKaraoke([mk(0, 1, 'x y z'), mk(1, 2, 'x y z', true), mk(2, 3, 'x y z'), mk(3, 2, 'a THIS b', true), Object.assign(mk(4, 1, 'm n', true), { auto: true })]);
  assert.deepEqual(r.rest.map(x => x.text), ['a THIS b']);
  assert.deepEqual(r.karaoke.map(x => [x.text, x.start, x.end, x.sel, x.drop]), [['x y z', 0, 3, true, [1, 2]], ['m n', 4, 5, true, undefined]]);
  const p = planReplace(r.karaoke, { names: ['/x/Text AIO v9 Karaoke - 38 Word Pop.mogrt'], paramNames: ['Auto Karaoke', 'Clip Length'] });
  assert.deepEqual(p.map(x => [x.start, x.drop, x.inPlace, x.fields['Clip Length']]), [[0, [1, 2], false, 3], [4, undefined, false, 1]]);
});
