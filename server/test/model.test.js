const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { findModel } = require('../model');
const Q = 'mlx-community/whisper-large-v3-turbo-q4', BIG = 'mlx-community/whisper-large-v3-turbo';
const put = (hub, id, files) => { const d = path.join(hub, 'models--' + id.replace('/', '--'), 'snapshots', 'abc'); fs.mkdirSync(d, { recursive: true }); files.forEach(f => fs.writeFileSync(path.join(d, f), 'x')); return d; };

test('model: ưu tiên bản nhẹ, có sẵn bản lớn thì dùng bản lớn, tải dở thì bỏ qua', () => {
  const hub = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-hub-'));
  assert.deepEqual(findModel(Q, hub), { id: Q, path: Q });
  const big = put(hub, BIG, ['config.json', 'weights.safetensors']);
  put(hub, Q, ['config.json']);
  assert.deepEqual(findModel(Q, hub), { id: BIG, path: big });
  const q = put(hub, Q, ['weights.npz']);
  assert.deepEqual(findModel(Q, hub), { id: Q, path: q });
  assert.equal(findModel('/x/y', hub).path, '/x/y');
  const own = path.join(hub, 'own'); assert.equal(findModel(Q, hub, own).path, q);
  fs.mkdirSync(own); ['config.json', 'weights.safetensors'].forEach(f => fs.writeFileSync(path.join(own, f), 'x'));
  assert.deepEqual(findModel(Q, hub, own), { id: Q, path: own });
});
