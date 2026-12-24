const test = require('node:test');
const assert = require('node:assert');
const P = require('../../plugin/js/picker.js');

test('picker: hex → hsv → hex không lệch màu', () => {
  for (const h of ['#0aff24', '#e8252a', '#ffffff', '#000000', '#7f7f7f', '#1e6fe0', '#ff4fa3', '#010203', '#fefdfc']) assert.equal(P.hex(P.hsv(h)), h);
  for (let i = 0; i < 4000; i++) { const h = '#' + ((i * 4193 + 77) % 0x1000000).toString(16).padStart(6, '0'); assert.equal(P.hex(P.hsv(h)), h); }
});
test('picker: đọc mã màu gõ tay', () => {
  assert.equal(P.parse('0AFF24'), '#0aff24'); assert.equal(P.parse(' #fa0 '), '#ffaa00'); assert.equal(P.parse('#12'), ''); assert.equal(P.parse('xanh'), '');
});
