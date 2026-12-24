'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { modes, choose, fixed } = require('../../plugin/js/highlight');

const dir = path.join(__dirname, '../../presets');
const all = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).map(p => Object.assign(p, { values: p.params }));
const by = id => all.find(p => p.id === id);

test('kiểu tô mọi từ như nhau: Từ khoá và Karaoke không có tác dụng, trừ khi hiệu ứng làm từng từ bật lên', () => {
  const none = all.filter(p => !modes(p.values, false).karaoke).map(p => p.id).sort();
  assert.deepEqual(none, ['ba-lop', 'bang-xien', 'bong-chat', 'con-dau', 'dai-sang', 'danh-sach', 'gach-mau', 'hop-mo', 'khoanh-tay', 'luot-nhoe', 'no-tung', 'trich-dan', 'trich-serif', 'truyen-tranh', 'vom-hong']);
  assert.deepEqual(modes(by('truyen-tranh').values, true), { none: true, keyword: false, karaoke: true });
});

test('kiểu hiện chữ theo giọng đọc: chỉ Karaoke có tác dụng', () => {
  assert.deepEqual(all.filter(p => modes(p.values, false).karaoke && !modes(p.values, false).keyword).map(p => p.id).sort(), ['chu-sach', 'khoi-ngoc', 'nhan-trang']);
});

test('Text All-In-One gốc và nhãn chạy theo từ dùng được cả ba chế độ', () => {
  ['text-aio-goc', 'nhan-chay', 'tu-noi-bat'].forEach(id => assert.deepEqual(modes(by(id).values, false), { none: true, keyword: true, karaoke: true }, id));
});

test('đổi kiểu: tự chọn chế độ hợp, quay lại kiểu thường thì trả về lựa chọn của người dùng', () => {
  assert.equal(choose(by('chu-sach'), false, 'keyword'), 'karaoke');
  assert.equal(choose(by('ba-lop'), false, 'karaoke'), 'none');
  assert.equal(choose(by('text-aio-goc'), false, 'keyword'), 'keyword');
  assert.equal(choose(by('text-aio-goc'), false, 'karaoke'), 'karaoke');
  assert.equal(choose(by('truyen-tranh'), true, 'karaoke'), 'karaoke');
});

test('kiểu luôn nhấn từ đầu tiên: khoá Từ khoá và Karaoke dù màu, cỡ của từ đầu khác phần còn lại', () => {
  assert.deepEqual(all.filter(fixed).map(p => p.id).sort(), ['so-lon', 'tem-tron']);
  ['so-lon', 'tem-tron'].forEach(id => {
    assert.ok(modes(by(id).values, false).karaoke, id + ': nếu không có mode "none" thì panel sẽ mở nhầm Karaoke');
    assert.deepEqual(modes(by(id).values, true, true), { none: true, keyword: false, karaoke: false });
    assert.equal(choose(by(id), true, 'karaoke'), 'none');
  });
});
