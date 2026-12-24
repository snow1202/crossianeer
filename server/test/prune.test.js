const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { pruneAudio } = require('../runners');

test('audio tạm quá 14 ngày bị xoá, mọi file khác giữ nguyên', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-prune-'));
  const mk = (f, days) => { const p = path.join(d, f), t = Date.now() / 1000 - days * 86400; fs.writeFileSync(p, 'x'); fs.utimesSync(p, t, t); };
  mk('audio-0123456789abcdef.wav', 15); mk('audio-aaaaaaaaaaaaaaaa.wav', 3); mk('words-0123456789abcdef.json', 90); mk('audio-cua-toi.wav', 90);
  assert.equal(pruneAudio(d), 1);
  assert.deepEqual(fs.readdirSync(d).sort(), ['audio-aaaaaaaaaaaaaaaa.wav', 'audio-cua-toi.wav', 'words-0123456789abcdef.json']);
  fs.rmSync(d, { recursive: true });
});
