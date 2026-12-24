// Bảng chọn màu: mã HEX đổi đi đổi về không lệch, gõ mã kiểu nào cũng hiểu.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../../plugin/js/picker.js');

test('mã HEX đi qua bảng màu rồi về vẫn đúng màu cũ', () => {
  for (const h of ['#ff000f', '#000000', '#ffffff', '#808080', '#0aff24', '#123456', '#fedcba', '#7c4dff', '#010203']) assert.equal(P.hex(P.hsv(h)), h);
});
test('ô HEX nhận có hoặc không có dấu #, 3 hoặc 6 ký tự', () => {
  assert.equal(P.parse(' FF000F '), '#ff000f'); assert.equal(P.parse('#f0a'), '#ff00aa'); assert.equal(P.parse('ff00'), ''); assert.equal(P.parse('zzzzzz'), '');
});
