'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { createApp } = require('../app');
const { createJobs } = require('../jobs');
const { readEntry } = require('../../engine/zip');

const FIX = n => path.join(__dirname, '../../engine/test/fixtures/aio-' + n + '-definition.json');

function W(text, t0 = 0) {
  let t = t0;
  return text.split(' ').map(w => { const o = { text: w, start: +t.toFixed(2), end: +(t + 0.3).toFixed(2), p: 0.9 }; t += 0.35; return o; });
}

const ASSETS = path.join(__dirname, '../../assets');
async function start(extra, updater) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-'));
  const cfg = { token: 'tok', home: root, teamDir: '', mogrtDir: '', mogrtFamily: 'Text All-In-One', assetsDir: ASSETS, presetDirs: [path.join(__dirname, '../../presets')], model: 'm' };
  const calls = [];
  const runners = {
    buildAudio: async clips => { calls.push(['audio', clips.length]); return { wav: '/x.wav', key: 'k1' }; },
    transcribe: async () => { calls.push(['tr']); return { words: W('wait for it this serum changed everything'), language: 'en', wordsKey: 'w1' }; },
    mogrtDefinition: async f => JSON.parse(f.startsWith(ASSETS) ? readEntry(f, 'definition.json') : fs.readFileSync(FIX('v8'), 'utf8')),
    cancel: () => 0, whisperReady: () => true, busy: () => false,
    claudeReady: () => true, askClaude: async p => { calls.push(['ai', p.length]); return 'Wait for it\nThis serum\nchanged everything'; },
  };
  Object.assign(runners, extra || {});
  const jobs = createJobs();
  const srv = http.createServer(createApp({ cfg, runners, jobs, updater, saveConfig: (c, p) => Object.assign(c, p) }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const req = async (method, p, body, headers) => {
    const r = await fetch(base + p, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  };
  return { srv, req, calls, jobs, root, cfg };
}

test('health + chặn request có Origin web', async () => {
  const s = await start();
  const h = await s.req('GET', '/health');
  assert.equal(h.status, 200);
  assert.equal(h.json.whisper, true);
  const bad = await s.req('GET', '/session', null, { Origin: 'https://evil.example' });
  assert.equal(bad.status, 403);
  assert.equal((await s.req('GET', '/session')).json.token, 'tok');
  s.srv.close();
});

test('captions srt:true: trả kèm văn bản .srt khớp các dòng caption; không xin thì không có', async () => {
  const s = await start(), body = { clips: [{ path: '/a', start: 0, end: 3, in: 0 }], script: '', highlight: 'none', layout: { breakAt: 'sentence', maxChars: 40 } };
  const x = (await s.req('POST', '/captions', Object.assign({ srt: true }, body))).json;
  assert.ok(x.cues.length); assert.deepEqual(require('../../engine/srt').parseSubs(x.srt).map(c => c.text), x.cues.map(c => c.text));
  assert.equal((await s.req('POST', '/captions', body)).json.srt, undefined);
  s.srv.close();
});

test('captions: script → cue, recompute đổi layout không nghe lại', async () => {
  const s = await start();
  const r = await s.req('POST', '/captions', { clips: [{ path: '/a', start: 0, end: 3, in: 0 }], script: 'Wait for it. This serum changed *everything*.', highlight: 'keyword', layout: { breakAt: 'sentence', maxChars: 40 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.cues.map(c => c.text), ['Wait for it.', 'This serum changed everything.']);
  assert.deepEqual(r.json.clips.map(c => c.selStart), [0, 4]);
  const r2 = await s.req('POST', '/recompute', { wordsKey: r.json.wordsKey, script: 'Wait for it. This serum changed everything.', layout: { maxWords: 2 } });
  assert.equal(r2.json.cues.length, 4);
  assert.equal(s.calls.filter(c => c[0] === 'tr').length, 1);
  assert.equal((await s.req('POST', '/recompute', { wordsKey: 'nope' })).status, 410);
  s.srv.close();
});

test('preset tự làm (không có "anims"): dùng bản MOGRT mới nhất trong thư mục MOGRT, báo ô sai', async () => {
  const s = await start(), d = path.join(s.root, 'rieng'), m = path.join(s.root, 'MOGRT');
  [d, m].forEach(x => fs.mkdirSync(x)); ['v8', 'v5'].forEach(v => fs.writeFileSync(path.join(m, 'Text All-In-One ' + v + '.mogrt'), 'x'));
  const own = { id: 'rieng', name: 'Riêng', textField: 'Base Text', params: { 'Highlight Color': '#FFD43B' } };
  fs.writeFileSync(path.join(d, 'a.json'), JSON.stringify(own)); fs.writeFileSync(path.join(d, 'b.json'), JSON.stringify(Object.assign({}, own, { id: 'sai', params: { 'Không Có': 1 } })));
  s.cfg.mogrtDir = m; s.cfg.presetDirs = [d];
  const ps = (await s.req('GET', '/presets')).json.presets, p = ps.find(x => x.id === 'rieng');
  assert.equal(p.ok, true, p.errors.join(';')); assert.deepEqual(p.anims, []);
  assert.equal(path.basename(p.mogrtPath), 'Text All-In-One v8.mogrt');
  assert.match(ps.find(x => x.id === 'sai').errors.join(), /Không Có/);
  s.srv.close();
});

test('mogrt/apply cần token, đi qua hàng đợi CEP, màu đổi sang argb 0–255', async () => {
  const s = await start();
  assert.equal((await s.req('POST', '/mogrt/apply', { op: 'place' })).status, 401);
  const T = { 'X-Crossianeer-Token': 'tok' };
  const pending = s.req('POST', '/mogrt/apply', { op: 'place', presetId: 'tu-noi-bat', args: { clips: [] }, colors: { over: { 'Highlight Color': '#ff8800' } } }, T);
  const poll = await s.req('GET', '/cep/poll', null, T);
  assert.equal(poll.json.job.op, 'place');
  assert.deepEqual(poll.json.job.args.params, { 'Highlight Color': [255, 255, 136, 0] });
  assert.equal(path.basename(poll.json.job.args.mogrtPath), 'Yellow Pop.mogrt');
  await s.req('POST', '/cep/result', { id: poll.json.job.id, ok: true, data: { placed: 3 } }, T);
  assert.deepEqual((await pending).json, { placed: 3 });
  assert.equal((await s.req('POST', '/mogrt/apply', { op: 'rm -rf' }, T)).status, 400);
  s.srv.close();
});

test('jobs: quá giờ khi helper không chạy → lỗi tiếng Việt', async () => {
  const jobs = createJobs();
  await assert.rejects(jobs.push('status', {}, 30), /Crossianeer MOGRT/);
});

test('split: AI chọn chỗ ngắt, chữ lấy từ script gốc', async () => {
  const s = await start();
  const r = await s.req('POST', '/split', { script: 'Wait for it. This serum changed *everything*.', maxChars: 20 });
  assert.equal(r.status, 200);
  assert.equal(r.json.by, 'ai');
  assert.deepEqual(r.json.lines, ['Wait for it.', 'This serum', 'changed *everything*.']);
  s.srv.close();
});

test('split: Claude lỗi / không có CLI → ngắt theo luật, kèm lý do', async () => {
  let s = await start({ askClaude: async () => { throw new Error('Claude CLI lỗi: chưa đăng nhập'); } });
  let r = await s.req('POST', '/split', { script: 'Wait for it. This serum changed everything.', maxChars: 20 });
  assert.equal(r.json.by, 'rules');
  assert.match(r.json.note, /chưa đăng nhập/);
  assert.deepEqual(r.json.lines.join(' ').split(' '), 'Wait for it. This serum changed everything.'.split(' '));
  s.srv.close();
  s = await start({ claudeReady: () => false });
  r = await s.req('POST', '/split', { script: 'abc def', maxChars: 20 });
  assert.equal(r.json.by, 'rules'); assert.match(r.json.note, /chưa có Claude CLI/);
  assert.equal(s.calls.filter(c => c[0] === 'ai').length, 0);
  s.srv.close();
});

test('split: script rỗng → 400', async () => {
  const s = await start();
  assert.equal((await s.req('POST', '/split', { script: '  ' })).status, 400);
  s.srv.close();
});

// Gửi lệnh rồi trả lời thay CEP helper; trả về nội dung lệnh helper nhận được.
const T = { 'X-Crossianeer-Token': 'tok' };
async function place(s, body, clips) {
  const p = s.req('POST', '/mogrt/apply', Object.assign({ op: 'place', args: { clips, track: 'new' } }, body), T);
  const job = await Promise.race([s.jobs.poll(1000), p.then(() => null)]);
  if (!job) return { status: (await p).status, error: (await p).json.error };
  s.jobs.result({ id: job.id, ok: true, data: { placed: clips.length, failed: [] } });
  return Object.assign({ status: (await p).status, file: path.basename(job.args.mogrtPath, '.mogrt') }, job.args);
}
const ONE = [{ start: 0, end: 2, text: 'a b c', selStart: 2, selRange: 1 }];
const KARA = [{ start: 0, end: 2, text: 'a b', selStart: 1, selRange: 1, auto: true, parts: [{ start: 0, end: 0.5, selStart: 1, selRange: 1 }, { start: 0.5, end: 2, selStart: 2, selRange: 1 }] }];

test('presets: mỗi Style kèm hiệu ứng riêng, thông số riêng', async () => {
  const s = await start(), by = {};
  (await s.req('GET', '/presets')).json.presets.forEach(p => { by[p.id] = p; });
  assert.deepEqual(by['ba-lop'].anims.map(a => a.name), ['Echo Slide']);
  assert.equal(by['text-aio-goc'].anims.length, 6);
  const g = id => by[id].controls.map(x => x.id);
  assert.ok(g('ba-lop').includes('echo') && !g('ba-lop').includes('box'));
  assert.ok(g('nhan-trang').includes('box') && !g('nhan-trang').includes('echo'));
  assert.deepEqual([by['nhan-trang'].grad.box, by['ba-lop'].grad.box], [true, false]);
  s.srv.close();
});

test('place: dùng file của chính Style; giá trị đã nằm sẵn trong file nên không ghi lại', async () => {
  const s = await start();
  let a = await place(s, { presetId: 'ba-lop', animId: '41' }, ONE);
  assert.deepEqual([a.file, a.params, a.font], ['Triple Layer', {}, 'Montserrat-Black']);
  assert.deepEqual([a.clips[0].fields['Animation In'], a.clips[0].fields['Animation Out']], [true, true]);
  a = await place(s, { presetId: 'ba-lop', animId: '' }, ONE);
  assert.equal(a.file, 'Triple Layer');
  assert.deepEqual([a.clips[0].fields['Animation In'], a.clips[0].fields['Animation Out']], [false, false]);
  a = await place(s, { presetId: 'text-aio-goc', animId: '40' }, ONE);
  assert.equal(a.file, 'Text All-In-One - Line Zoom');
  a = await place(s, { presetId: 'ba-lop', animId: '40' }, ONE);
  assert.equal(a.status, 404); assert.match(a.error, /không có animation này/);
  s.srv.close();
});

test('place: thông số người dùng chỉnh được ghi vào clip; ô không phải của Style thì bỏ', async () => {
  const s = await start();
  const a = await place(s, { presetId: 'nhan-trang', animId: '42', colors: { over: { 'Box Color': '#ff0000', 'Echo Offset': 20 }, hl: ['#00ff00', '#0000ff'] } }, ONE);
  assert.deepEqual(a.params['Box Color'], [255, 255, 0, 0]);
  assert.ok(!('Echo Offset' in a.params));
  const b = await place(s, { presetId: 'ba-lop', animId: '41', colors: { box: ['#00ff00', '#0000ff'] } }, ONE);
  assert.deepEqual(b.params, {}, 'Style không có box thì gradient box không có tác dụng');
  s.srv.close();
});

test('place: karaoke mỗi dòng một clip cho mọi Style; keyword không bị mờ từ chưa đọc', async () => {
  const s = await start();
  for (const [id, an] of [['tu-noi-bat', '38'], ['chu-sach', ''], ['go-may', '43']]) {
    const a = await place(s, { presetId: id, animId: an }, KARA);
    assert.deepEqual(a.clips.map(c => [c.start, c.end, c.fields['Auto Karaoke'], c.fields['Clip Length'], c.fields['Upcoming Opacity']]), [[0, 2, true, 2, undefined]], id);
  }
  assert.equal((await place(s, { presetId: 'chu-sach', animId: '' }, ONE)).clips[0].fields['Upcoming Opacity'], 100);
  s.srv.close();
});

test('replace: caption đang dùng đúng file thì sửa tại chỗ, file khác thì thay clip, karaoke cũ gộp thành một clip', async () => {
  const s = await start();
  const mk = (st, k, text, file) => ({ track: 2, start: st, end: st + 1, text, selStart: k, selRange: 1, file, textField: 'Base Text', sel: true });
  const p = s.req('POST', '/mogrt/apply', { op: 'replace', args: { scope: 'track', track: 'V2' }, presetId: 'nhan-trang', animId: '42' }, T);
  let job = await s.jobs.poll(1000);
  assert.deepEqual([job.op, job.args], ['captions', { scope: 'track', track: 'V2' }]);
  s.jobs.result({ id: job.id, ok: true, data: { sequence: 'S', clips: [mk(0, 1, 'x y', 'Text All-In-One v8'), mk(1, 2, 'x y', 'Text All-In-One v8'), mk(2, 2, 'one TWO three', 'White Label'), mk(3, 0, 'four', 'Text AIO v8 - 42 Box Rise')] } });
  const seen = [];
  for (let i = 0; i < 2; i++) {
    job = await s.jobs.poll(1000);
    seen.push([path.basename(job.args.mogrtPath), job.args.items.map(x => [x.text, x.drop, x.inPlace])]);
    assert.ok('Box Color' in job.args.params && !('Clip Length' in job.args.params) && !('Selection Start' in job.args.params));
    s.jobs.result({ id: job.id, ok: true, data: { changed: 1, swapped: i, moved: [], failed: [] } });
  }
  assert.deepEqual(seen, [['White Label.mogrt', [['one TWO three', undefined, true], ['four', undefined, false]]], ['White Label.mogrt', [['x y', [1], false]]]]);
  const r = await p;
  assert.deepEqual([r.status, r.json.changed, r.json.swapped], [200, 2, 1]);
  assert.equal((await s.req('POST', '/mogrt/apply', { op: 'replace', args: { scope: 'track' }, presetId: 'tu-noi-bat' }, T)).status, 400);
  s.srv.close();
});

test('mọi Style kèm theo đều dùng được, có ảnh thẻ và hiệu ứng gợi ý hợp lệ', async () => {
  const s = await start();
  const ps = (await s.req('GET', '/presets')).json.presets;
  assert.ok(ps.length >= 20);
  ps.forEach(p => {
    assert.ok(p.ok, p.id + ': ' + p.errors.join('; '));
    assert.ok(p.thumbUrl, p.id + ' thiếu ảnh');
    assert.ok(p.tintUrl && p.sheet && p.sheet.fps === 30, p.id + ' thiếu ảnh chuyển động tô được màu (node scripts/preset-preview.mjs)');
    assert.ok(p.sheet.frames <= p.sheet.cols * p.sheet.rows, p.id);
    assert.ok(p.sheet.cols * p.sheet.cw * p.sheet.rows * p.sheet.ch * 4 < 16 * 1048576, p.id + ': ảnh hover quá nặng');
    if (p.suggest && p.suggest.anim) assert.match(p.suggest.anim, /^\d\d$/);
  });
  s.srv.close();
});

test('cập nhật chữ cho caption tạo bằng kiểu đã bỏ khỏi thư viện vẫn chạy; đặt mới bằng kiểu đó thì báo lỗi', async () => {
  const s = await start();
  assert.equal((await s.req('POST', '/mogrt/apply', { op: 'place', args: { clips: [] }, presetId: 'kieu-da-bo' }, T)).status, 404);
  const p = s.req('POST', '/mogrt/apply', { op: 'update', args: { track: 'V2', items: [{ start: 1, text: 'chữ mới' }] }, presetId: 'kieu-da-bo' }, T);
  const r = await Promise.race([p, new Promise(ok => setTimeout(() => ok(null), 300))]);
  assert.equal(r, null, 'phải vào hàng đợi, không báo lỗi ngay');
  const poll = await s.req('GET', '/cep/poll', null, T);
  assert.equal(poll.json.job.op, 'update');
  await s.req('POST', '/cep/result', { id: poll.json.job.id, ok: true, data: { changed: 1, notFound: 0 } }, T);
  assert.equal((await p).json.changed, 1);
  s.srv.close();
});

test('sửa một dòng: chỉ ghi clip đó, trả lại dòng mới; ghi lỗi thì không trả dòng nào', async () => {
  const s = await start(), row = { track: 3, start: 1, end: 2, text: 'one two', show: 'one two', karaoke: false, clips: [{ start: 1, selStart: 0, selRange: 1 }] };
  for (const [data, rows] of [[{ changed: 1, notFound: 0, failed: 0 }, ['one *three*']], [{ changed: 0, notFound: 1, failed: 0 }, undefined]]) {
    const p = s.req('POST', '/mogrt/apply', { op: 'edit', args: { sequence: 'A', edits: [{ row, text: 'one *three*' }] } }, T);
    const job = (await s.req('GET', '/cep/poll', null, T)).json.job;
    assert.deepEqual([job.op, job.args.items.map(x => [x.track, x.start, x.old, x.text])], ['update', [[3, 1, 'one two', 'one three']]]);
    await s.req('POST', '/cep/result', { id: job.id, ok: true, data }, T);
    const r = (await p).json; assert.deepEqual(r.rows && r.rows.map(x => x.show), rows);
  }
  s.srv.close();
});

// ---------- tab Banner + file đi kèm ----------
function png(w, h) { const b = Buffer.alloc(40); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }
async function startGfx(cep) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cxg-')), home = path.join(root, 'home'), team = path.join(root, 'team');
  [home, team, path.join(root, 'prj'), path.join(root, 'src')].forEach(d => fs.mkdirSync(d));
  const cfg = { token: 'tok', home, teamDir: team, cacheDir: path.join(home, 'cache'), assetsDir: path.join(__dirname, '../../assets'), mogrtDir: '', mogrtFamily: 'Text All-In-One', presetDirs: [path.join(__dirname, '../../presets')], model: 'm' };
  const runners = { mogrtDefinition: async f => JSON.parse(require('../../engine/zip').readEntry(f, 'definition.json')), run: async (bin, a) => { if (a[0] === '--resampleWidth') fs.writeFileSync(a[4], png(+a[1], 443)); }, whisperReady: () => true, busy: () => false };
  const jobs = createJobs(), sent = [];
  jobs.push = async (op, a) => { sent.push([op, a]); return op === 'status' ? Object.assign({ sequence: 'S1', frame: [1080, 1920], project: path.join(root, 'prj', 'a.prproj') }, cep) : { track: 'V2', errors: [] }; };
  const srv = http.createServer(createApp({ cfg, runners, jobs, saveConfig: () => {} }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const req = async (m, p, b, tok = 'tok') => { const r = await fetch('http://127.0.0.1:' + srv.address().port + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Crossianeer-Token': tok }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, json: await r.json() }; };
  return { srv, req, sent, root, home, team, cfg };
}

test('thư mục chung của team: tự tìm theo mọi tài khoản Drive, bỏ đường dẫn cũ', async () => {
  const { teamRoot, cleanDir } = require('../library'), base = fs.mkdtempSync(path.join(os.tmpdir(), 'cxd-'));
  assert.equal(teamRoot(base), '');
  const video = d => path.join(base, d, 'Shared drives/CPM. Content Storage/10. Creative Team/Video Editor Team/3. Team 3/Tung Nguyen');
  const want = path.join(video('GoogleDrive-b@x.com'), 'Text Sub Mogrt/Text All-In-One'), old = path.join(video('GoogleDrive-b@x.com'), 'MOGRT/Tung Text Presets/Text AIO/MOGRT');
  [path.join(base, 'GoogleDrive-a@x.com'), want, old].forEach(d => fs.mkdirSync(d, { recursive: true }));
  assert.equal(teamRoot(base), want);
  assert.equal(cleanDir(old, want), ''); assert.equal(cleanDir(want + '/', want), ''); assert.equal(cleanDir(' /khac/MOGRT ', want), '/khac/MOGRT');

  const s = await startGfx(); s.cfg.mogrtDir = old;
  assert.equal((await s.req('GET', '/config')).json.mogrtDir, s.team);
  s.srv.close();
});

test('banner thêm vào thư viện nằm ở cả hai thư mục chung, xoá là xoá cả hai', () => {
  const { createLibrary } = require('../library'), base = fs.mkdtempSync(path.join(os.tmpdir(), 'cxe-'));
  const out = path.join(base, 'Text Sub Mogrt/Text All-In-One'), main = path.join(base, 'MOGRT/Tung Text Presets/Text AIO'), png = path.join(base, 'sale.png');
  [out, main].forEach(d => fs.mkdirSync(d, { recursive: true }));
  fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  const L = createLibrary({ home: path.join(base, 'home'), cacheDir: path.join(base, 'c'), teamDir: out }), files = [out, main].map(d => path.join(d, 'Banners/sale.png'));
  assert.deepEqual(L.add([png]).added, [{ name: 'sale.png', shared: true }]);
  files.forEach(f => assert.ok(fs.existsSync(f), f));
  assert.equal(L.list().length, 1); assert.equal(L.list()[0].shared, true);
  L.remove(L.list()[0].id); files.forEach(f => assert.ok(!fs.existsSync(f), f)); assert.equal(L.list().length, 0);
});

test('không có thư mục MOGRT nào trên máy: file đi kèm vẫn đủ cho kiểu chữ, hiệu ứng, banner', async () => {
  const s = await startGfx();
  const ps = (await s.req('GET', '/presets')).json.presets;
  assert.ok(ps.length > 5); ps.forEach(p => assert.ok(p.ok, p.name + ': ' + p.errors));
  ps.forEach(p => p.anims.forEach(a => assert.ok(a.name !== a.id && a.frames && a.sprite, p.name + ' · ' + a.name + ' thiếu ảnh xem trước')));
  const g = (await s.req('GET', '/graphics')).json;
  assert.deepEqual([g.banner.length, g.button.length, g.errors.length], [18, 7, 0]);
  g.banner.forEach(i => assert.ok(i.thumb, i.name + ' thiếu ảnh thẻ'));
  g.button.forEach(i => assert.ok(i.tint && i.sheet.frames === 90 && i.sheet.fps === 30, i.name + ' thiếu ảnh chuyển động'));
  s.srv.close();
});

test('ảnh mẫu tô theo màu: kiểu chữ và button trả PNG, tham số sai thì 404', async () => {
  const s = await startGfx(), get = async p => { const r = await fetch('http://127.0.0.1:' + s.srv.address().port + p), b = Buffer.from(await r.arrayBuffer()); return { st: r.status, png: b.length > 33 && b.readUInt32BE(0) === 0x89504e47, w: b.length > 24 ? b.readUInt32BE(16) : 0, b }; };
  const p = (await s.req('GET', '/presets')).json.presets.find(x => x.id === 'luot-nhoe'), hl = p.tintUrl + '&hl=';
  const a = await get(hl + 'ff0000-ff0000'), b = await get(hl + '0000ff-0000ff');
  assert.ok(a.png && b.png && !a.b.equals(b.b), 'đổi màu phải ra ảnh khác');
  assert.equal((await get(hl + 'ff0000-ff0000&s=1')).w, p.sheet.cols * p.sheet.cw);
  assert.ok((await get(hl + 'ff0000-ff0000&box=00ff00-0000ff')).png);
  assert.equal((await get(hl + 'do')).st, 404);
  assert.equal((await get('/presets/tint?dir=/etc&f=passwd.tint&hl=ff0000-ff0000')).st, 404);
  const g = '/graphics/tint?id=button-gradient&c=00c6ff-0072ff', q = await get(g + '&fx=4-3'), z = await get(g + '&fx=2-3');
  assert.ok(q.png && z.png && !q.b.equals(z.b), 'đổi hiệu ứng phải ra chuyển động khác');
  assert.equal((await get('/graphics/tint?id=button-khong-co&c=00c6ff-0072ff')).st, 404);
  assert.equal((await get('/graphics/tint?id=button-..%2Fx&c=00c6ff-0072ff')).st, 404);
  s.srv.close();
});

test('banner: màu chữ theo nền, đặt và sửa đi đúng lệnh; cần token', async () => {
  const s = await startGfx();
  assert.equal((await s.req('POST', '/graphics/put', { kind: 'banner', id: 'christmas-light' }, 'sai')).status, 401);
  assert.equal((await s.req('POST', '/graphics/put', { kind: 'banner', id: 'christmas-light', span: 'all', options: { percent: '60' } })).status, 200);
  await s.req('POST', '/graphics/put', { kind: 'button', id: 'gradient', edit: true, options: { text: 'BUY', color: '#ff0000', color2: '#0000ff' } });
  const [a, b] = s.sent.filter(x => x[0] !== 'status');
  assert.equal(a[0], 'graphic'); assert.deepEqual(a[1].fields['Text Color'], [255, 18, 18, 18]); assert.equal(a[1].stretch, true); assert.ok(fs.existsSync(a[1].path));
  assert.equal(b[0], 'graphicEdit'); assert.deepEqual(b[1].fields['Gradient Color 2'], [255, 0, 0, 255]); assert.equal(b[1].stretch, false);
  assert.equal((await s.req('POST', '/graphics/put', { kind: 'banner', id: 'khong-co' })).status, 404);
  s.srv.close();
});

test('banner PNG: thêm vào thư viện, chép lên thư mục team, đặt từ bản cạnh project, xoá', async () => {
  const s = await startGfx(), f = path.join(s.root, 'src', 'Sale 50.png'), bad = path.join(s.root, 'src', 'a.webp');
  fs.writeFileSync(f, png(1950, 800)); fs.writeFileSync(bad, 'x');
  const r = (await s.req('POST', '/graphics/add', { paths: [f, bad, path.join(s.root, 'mat.png')] })).json;
  assert.deepEqual([r.added.length, r.failed.length, r.mine.length], [1, 2, 1]);
  assert.equal(r.added[0].shared, true); assert.ok(fs.existsSync(path.join(s.team, 'Banners', 'Sale 50.png')));
  assert.equal((await s.req('POST', '/graphics/add', { paths: [f] })).json.mine.length, 1, 'thêm lại không nhân đôi');
  fs.writeFileSync(f, png(800, 800));   // trùng tên, khác ảnh
  const r2 = (await s.req('POST', '/graphics/add', { paths: [f] })).json;
  assert.ok(r2.mine.some(x => x.name === 'Sale 50-2.png'));
  const id = r.mine[0].id;
  assert.equal((await s.req('POST', '/graphics/put', { kind: 'mine', id, options: { pos: 'bottom' } })).status, 200);
  const put = s.sent.pop()[1];
  assert.equal(put.path, path.join(s.root, 'prj', 'Crossianeer Banners', 'Sale 50 1080w.png')); assert.ok(fs.existsSync(put.path)); assert.equal(put.side, 'bottom');
  assert.equal((await s.req('POST', '/graphics/remove', { id })).status, 200);
  assert.ok(!(await s.req('GET', '/graphics')).json.mine.some(x => x.id === id)); assert.ok(fs.existsSync(put.path), 'bản trong project vẫn còn');
  s.srv.close();
});

test('add: từ Style thì chữ đứng yên, từ Animation thì kèm animation; dùng chữ mẫu và màu gốc của file', async () => {
  const s = await start();
  const add = (presetId, animId) => place(s, { op: 'add', presetId, animId, args: {} }, []);
  for (const p of (await s.req('GET', '/presets')).json.presets) {
    const still = (await add(p.id, '')), f = still.clips[0].fields;
    assert.equal(still.status, 200, p.id); assert.equal(still.add, true); assert.ok(still.fileLen > 0, p.id);
    assert.ok(still.clips[0].text.length > 2, p.id); assert.deepEqual(still.params, {}, p.id);
    ['Auto Karaoke', 'Animation In', 'Animation Out', 'Pop Selected Word'].forEach(k => { if (k in f) assert.equal(f[k], false, p.id + ' ' + k); });
    assert.equal(f['Animation In'], false, p.id);
    if ('Upcoming Opacity' in p.values && p.values['Upcoming Opacity'] < 100) assert.equal(f['Upcoming Opacity'], 100, p.id);
    for (const a of p.anims) { const r = await add(p.id, a.id); assert.equal(r.clips[0].fields['Animation In'], true, p.id); assert.equal(r.clips[0].fields['Clip Length'], 3); }
  }
  assert.equal((await add('khong-co', '')).status, 404);
  s.srv.close();
});

test('cập nhật: cần token, không chạy khi đang bận, đang cập nhật thì không nhận việc mới', async () => {
  const T = { 'X-Crossianeer-Token': 'tok' }, up = { on: false, state: () => ({ version: '9.9.9', notes: [], running: up.on, error: '' }), running: () => up.on, start: () => { up.on = true; return { started: true }; } };
  const s = await start(null, up);
  assert.equal((await s.req('GET', '/health')).json.update.version, '9.9.9');
  assert.equal((await s.req('POST', '/update')).status, 401);
  const w = s.jobs.push('list', {}, 5000), busy = await s.req('POST', '/update', null, T); assert.equal(busy.status, 409); assert.equal(up.on, false);
  const j = await s.jobs.poll(10); s.jobs.result({ id: j.id, ok: true, data: 1 }); await w;
  assert.equal((await s.req('POST', '/update', null, T)).json.started, true);
  for (const p of ['/captions', '/mogrt/apply', '/graphics/put']) { const r = await s.req('POST', p, {}, T); assert.equal(r.status, 409, p); assert.match(r.json.error, /Đang cập nhật/); }
  assert.equal((await s.req('GET', '/presets')).status, 200);
  s.srv.close();
  const b = await start({ busy: () => true }, up); up.on = false; assert.equal((await b.req('POST', '/update', null, T)).status, 409); b.srv.close();
});
