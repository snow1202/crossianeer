// Không mở kính hút màu thật (nó giữ con trỏ chuột): thay script bằng bản giả, chỉ kiểm đường đi từ osascript về server.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const R = require('../runners');
const make = R.createRunners || R;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-pick-'));
const use = (name, body) => { const f = path.join(dir, name + '.js'); fs.writeFileSync(f, body); return f; };

test('Color Picker: có màu, bấm Esc, script lỗi, bấm lại khi đang chờ', async () => {
  const cfg = { cacheDir: dir }, r = make(cfg);
  cfg.pickScript = use('mau', 'function run(){return "#0aff24"}'); assert.equal(await r.pickColor(), '#0aff24');
  cfg.pickScript = use('esc', 'function run(){return ""}'); assert.equal(await r.pickColor(), '');
  cfg.pickScript = use('loi', 'function run(){throw new Error("hong")}'); await assert.rejects(r.pickColor(), /Color Picker lỗi/);
  cfg.pickScript = use('cho', 'function run(){delay(20);return "#ffffff"}'); const a = r.pickColor();
  cfg.pickScript = use('mau', 'function run(){return "#0aff24"}'); assert.equal(await r.pickColor(), '#0aff24'); assert.equal(await a, '');
});
test('Color Picker: script thật có trong bộ cài và đúng cú pháp', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'pick-color.jxa.js'), 'utf8');
  assert.doesNotThrow(() => new Function('ObjC', '$', src));
});
