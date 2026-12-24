'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUpdater, newer, notes } = require('../update');

const tick = () => new Promise(r => setTimeout(r, 5));
const until = async f => { for (let i = 0; i < 400 && !f(); i++) await tick(); assert.ok(f(), 'quá lâu'); };
function make(o) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'cxu-')), script = path.join(home, 'w.sh'), t = { now: 1e6, calls: 0 };
  fs.writeFileSync(script, o.sh || 'exit 0');
  const u = createUpdater(Object.assign({ version: '0.6.4', home, script, installed: true, now: () => t.now,
    fetch: async () => { t.calls++; if (o.off) throw new Error('offline'); return { ok: !o.bad, json: async () => ({ tag_name: o.tag || 'v0.6.5', body: '- **Mới**: xem [đây](https://x)\nđuôi' }) }; } }, o.opt));
  return { u, t, home };
}

test('so số bản', () => {
  assert.equal(newer('v0.6.10', '0.6.9'), true); assert.equal(newer('1.0.0', '0.9.9'), true);
  for (const v of ['0.6.4', 'v0.6.3', '0.5.9', '', 'abc', '0.7', '0.7.0-beta']) assert.equal(newer(v, '0.6.4'), false, v);
  assert.deepEqual(notes('- **A** `b` [c](http://d)\nkhông lấy\n* e'), ['A b c', 'e']);
});

test('có bản mới thì báo; mỗi ngày hỏi GitHub một lần; hỏng mạng thì im, một giờ sau thử lại', async () => {
  const a = make({});
  assert.equal(a.u.state(), null); await tick();
  assert.deepEqual(a.u.state(), { running: false, error: '', version: '0.6.5', notes: ['Mới: xem đây'] });
  for (let i = 0; i < 50; i++) a.u.state(); assert.equal(a.t.calls, 1);
  a.t.now += 25 * 3600e3; a.u.state(); await tick(); assert.equal(a.t.calls, 2);
  for (const o of [{ off: 1 }, { bad: 1 }]) {
    const b = make(o); b.u.state(); await tick(); assert.equal(b.u.state(), null); assert.equal(b.t.calls, 1);
    b.t.now += 3601e3; b.u.state(); await tick(); assert.equal(b.t.calls, 2);
  }
  const c = make({ tag: 'v0.6.4' }); c.u.state(); await tick(); assert.equal(c.u.state(), null);
  assert.throws(() => c.u.start(), /Chưa có bản mới/);
  const d = make({ opt: { installed: false } }); d.u.state(); await tick(); assert.equal(d.t.calls, 0);
});

test('chạy bộ cài: đang chạy thì không chạy thêm; lỗi thì trả đúng dòng ✗ và cho bấm lại', async () => {
  const a = make({ sh: 'echo x >> dem; sleep 0.2; printf "##\\r  ✗ Không tải được gói.\\n"; exit 1' });
  await a.u.check(); a.u.start(); a.u.start();
  assert.equal(a.u.running(), true); assert.equal(a.u.state().running, true);
  await until(() => !a.u.running());
  assert.equal(a.u.state().error, 'Không tải được gói.'); assert.equal(fs.readFileSync(path.join(a.home, 'dem'), 'utf8'), 'x\n');
  a.u.start(); assert.equal(a.u.state().error, ''); await until(() => !a.u.running());
});
