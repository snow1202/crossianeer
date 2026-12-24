'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createAssets } = require('../assets'), start = require('../../cep-helper/js/server-start'), { createRunners } = require('../runners');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cx-port-'));

test('installFonts: máy mới được cài font còn thiếu, không ghi đè font đang có', t => {
  const a = tmp(), home = tmp(), F = path.join(home, 'Library/Fonts'); t.after(() => [a, home].forEach(d => fs.rmSync(d, { recursive: true, force: true })));
  fs.mkdirSync(path.join(a, 'fonts')); fs.writeFileSync(path.join(a, 'fonts/CxThu-Bold.ttf'), 'moi'); fs.writeFileSync(path.join(a, 'fonts/CxThu-Black.ttf'), 'moi');
  fs.mkdirSync(F, { recursive: true }); fs.writeFileSync(path.join(F, 'CxThu-Bold.otf'), 'cu');
  const as = createAssets(a);
  assert.deepEqual(as.installFonts(home), ['CxThu-Black.ttf']);
  assert.deepEqual(fs.readdirSync(F).sort(), ['CxThu-Black.ttf', 'CxThu-Bold.otf']);
  assert.deepEqual(as.installFonts(home), []);
});
test('server-start: chỉ tự mở với bản cài, chỉ dùng node đi kèm', () => {
  const has = l => f => l.includes(f), e = '/h/app/server/index.js';
  assert.equal(start.plan('/h', has([])), null);                       // bản dev
  assert.equal(start.plan('/h', has([e])), null);                      // không có node nào
  assert.deepEqual(start.plan('/h', has([e, '/h/runtime/bin/node', '/opt/homebrew/bin/node'])), { node: '/h/runtime/bin/node', entry: e });
  assert.equal(start.plan('/h', has([e, '/opt/homebrew/bin/node'])), null);
});
test('ảnh hover hiệu ứng chữ: đủ nhịp, thứ tự khung hợp lệ, nằm trong giới hạn bộ nhớ', () => {
  const idx = JSON.parse(fs.readFileSync(path.join(__dirname, '../../assets/anim-preview/index.json'), 'utf8'));
  for (const [f, m] of Object.entries(idx)) {
    const s = m.sprite; assert.ok(s.fps >= 15 && s.seq.length === s.frames, f);
    assert.ok(Math.max(...s.seq) < s.cols * s.rows && s.seq[0] === 0, f);
    assert.ok(s.cols * s.cw * s.rows * s.ch * 4 < 16 * 1048576, f + ' quá nặng');
  }
});
