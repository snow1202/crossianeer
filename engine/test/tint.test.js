'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');
const T = require('../tint'), { createTints } = require('../../server/tints'), G = require('../graphics');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-tint-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const Z = [[0, 0, 0], [0, 0, 0]];
const flat = (n, v) => new Uint8Array(n).fill(v);
// PNG → điểm ảnh (chỉ đọc kiểu lọc Sub mà engine ghi).
function read(png) {
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20), at = png.indexOf('IDAT'), raw = zlib.inflateSync(png.subarray(at + 4, at + 4 + png.readUInt32BE(at - 4)));
  const px = (x, y) => { const o = y * (w * 3 + 1) + 1, c = [0, 0, 0]; for (let i = 0; i <= x; i++) for (let k = 0; k < 3; k++) c[k] = (c[k] + raw[o + i * 3 + k]) & 255; return c; };
  return { w, h, px };
}
function button(name, extra) {
  const f = path.join(dir, name), seg = (n, v) => ({ n, planes: Object.assign({ r: flat(8 * n, v), g: flat(8 * n, 10), b: flat(8 * n, 10), a1: flat(8 * n, 100), a2: flat(8 * n, 50), t: flat(8 * n, 0) }, extra ? extra(8 * n) : {}) });
  fs.writeFileSync(f, T.pack({ cw: 4, ch: 2, fps: 30 }, { p: seg(1, 10), i1: seg(3, 20), l1: seg(4, 30), i2: seg(3, 40) })); return f;
}

test('tint: màu 1 và màu 2 cộng đúng lên nền', () => {
  const p = read(createTints().button(button('a.tint'), [[1, 0, 0], [0, 1, 0]], [1, 1, 1], Z, null));
  assert.deepEqual([p.w, p.h], [4, 2]);
  assert.deepEqual(p.px(3, 1), [110, 60, 10]);
});
test('tint: đổi hiệu ứng thì ghép đúng đoạn, xuất hiện trước rồi tới lặp', () => {
  const t = createTints(), f = button('b.tint'), p = read(t.button(f, [[0, 0, 0], [0, 0, 0]], [1, 1, 1], Z, [2, 1]));
  assert.equal(p.w, 24); assert.equal(p.h, 4);          // 7 khung, 6 cột, 2 hàng
  assert.equal(p.px(0, 0)[0], 40); assert.equal(p.px(12, 0)[0], 30); assert.equal(p.px(0, 2)[0], 30);
  assert.deepEqual(t.sheet(f, ['i1', 'l1']), { cw: 4, ch: 2, cols: 6, rows: 2, frames: 7, fps: 30 });
  assert.equal(t.button(f, [[0, 0, 0], [0, 0, 0]], [1, 1, 1], Z, [9, 1]), null);
});
test('tint: màu pha thêm có thể làm tối đi, không tràn số', () => {
  const p = read(createTints().button(button('c.tint', n => ({ a3: flat(n, 200) })), [[1, 0, 0], [0, 0, 0]], [1, 1, 1], [[-1, 0, 1], [0, 0, 0]], null));
  assert.deepEqual(p.px(0, 0), [0, 10, 210]);
});
test('tint: ảnh lưới sau không lẫn hình của ảnh lưới trước (vùng nhớ dùng lại)', () => {
  const t = createTints(), f = button('d.tint'); t.button(f, [[1, 1, 1], [1, 1, 1]], [1, 1, 1], Z, [1, 1]);
  assert.deepEqual(read(t.button(f, [[0, 0, 0], [0, 0, 0]], [1, 1, 1], Z, [1, 1])).px(23, 3), [0, 0, 0]);   // ô trống cuối lưới
});
test('tint: bộ nhớ đệm có trần', () => {
  const t = createTints(300); ['e', 'f', 'g', 'h'].forEach(n => t.button(button(n + '.tint'), [[0, 0, 0], [0, 0, 0]], [1, 1, 1], Z, [1, 1]));
  assert.ok(t.bytes() <= 300, String(t.bytes()));
});
test('tint: mã màu sai → không vẽ', () => { const t = createTints(); assert.equal(t.pair('ff00'), null); assert.equal(t.pair('zz0000-000000'), null); assert.deepEqual(t.pair('ff0000-0000ff'), [[1, 0, 0], [0, 0, 1]]); });
test('hueDelta: xoay sắc, trả phần chênh so với màu gốc', () => {
  assert.deepEqual(G.hueDelta([1, 0, 0], -40).map(x => +x.toFixed(2)), [0, 0, 0.67]);
  assert.deepEqual(G.hueDelta([0, 1, 0], 40).map(x => +x.toFixed(2)), [0, 0, 0.67]);
  assert.deepEqual(G.hueDelta([0.5, 0.5, 0.5], 40), [0, 0, 0]);
});
