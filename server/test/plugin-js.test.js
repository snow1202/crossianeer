// Panel UXP không có một số API của trình duyệt — dùng vào là cả main.js chết, panel kẹt ở "Đang kết nối…".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', '..', 'plugin', 'js');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js'));

test('plugin: không dùng API mà UXP không có', () => {
  const banned = ['MutationObserver', 'IntersectionObserver', 'ResizeObserver', 'requestIdleCallback', 'window.innerWidth', 'window.innerHeight', 'innerText'];
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\/.*$/gm, '');
    for (const b of banned) assert.ok(!src.includes(b), f + ' dùng ' + b);
  }
});

test('plugin: các file JS parse được', () => {
  for (const f of files) assert.doesNotThrow(() => new Function(fs.readFileSync(path.join(dir, f), 'utf8')), f);
});
