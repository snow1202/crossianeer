'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createApp } = require('../app');
const { createJobs } = require('../jobs');
const { readEntry } = require('../../engine/zip');

const ASSETS = path.join(__dirname, '../../assets'), T = { 'X-Crossianeer-Token': 'tok' };
async function start(home) {
  home = home || fs.mkdtempSync(path.join(os.tmpdir(), 'cxm-'));
  const cfg = { token: 'tok', home, teamDir: '', mogrtDir: '', mogrtFamily: 'Text All-In-One', assetsDir: ASSETS, presetDirs: [path.join(__dirname, '../../presets')], model: 'm' };
  const defs = new Map(), jobs = createJobs();
  const runners = { mogrtDefinition: async f => { if (!defs.has(f)) defs.set(f, JSON.parse(readEntry(f, 'definition.json'))); return defs.get(f); }, cancel: () => 0, whisperReady: () => true, busy: () => false, claudeReady: () => true };
  const srv = http.createServer(createApp({ cfg, runners, jobs, saveConfig: () => {} }));
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const req = async (method, p, body, headers) => { const r = await fetch('http://127.0.0.1:' + srv.address().port + p, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, headers === undefined ? T : headers), body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json() }; };
  const list = async () => (await req('GET', '/presets')).json.presets;
  const send = async body => { const w = req('POST', '/mogrt/apply', body), j = await jobs.poll(500); if (!j) return { status: (await w).status, json: (await w).json }; jobs.result({ id: j.id, ok: true, data: {} }); await w; return j.args; };
  return { srv, req, list, send, home, file: path.join(home, 'my-styles.json') };
}
const CLIPS = [{ start: 0, end: 2, text: 'Get it now', selStart: 3, selRange: 1 }];
const RED = { over: { 'Base Color': '#ff0000' } };

test('Của tôi: lưu luôn thành bản mới, Style gốc giữ nguyên 31 kiểu; mở lại server vẫn còn', async () => {
  const s = await start(), before = await s.list(), n = before.length;
  assert.equal(n, 31); assert.ok(!before.some(p => p.mine));
  assert.equal((await s.req('POST', '/styles/save', { presetId: 'text-aio-goc', colors: RED, name: 'x' }, {})).status, 401);
  const a = await s.req('POST', '/styles/save', { presetId: 'text-aio-goc', animId: '', colors: RED, name: '  Sale   đỏ ' });
  assert.equal(a.status, 200, JSON.stringify(a.json)); assert.equal(a.json.name, 'Sale đỏ');
  const b = await s.req('POST', '/styles/save', { presetId: 'text-aio-goc', animId: '', colors: { over: { 'Base Color': '#00ff00' } }, name: 'sale đỏ' });
  assert.equal(b.json.name, 'sale đỏ 2'); assert.notEqual(a.json.id, b.json.id);   // cùng tên: vẫn là hai bản
  const c = await s.req('POST', '/styles/save', { presetId: 'text-aio-goc', animId: '', colors: RED, name: 'khác tên' });
  assert.equal(c.status, 409); assert.match(c.json.error, /"Sale đỏ"/);
  assert.equal((await s.req('POST', '/styles/save', { presetId: 'text-aio-goc', animId: '', colors: null, name: 'x' })).status, 422);
  s.srv.close();
  const s2 = await start(s.home), all = await s2.list();
  assert.deepEqual(all.slice(0, n).map(p => [p.id, p.values]), before.map(p => [p.id, p.values]));
  assert.deepEqual(all.slice(n).map(p => [p.name, p.mine, p.baseName, p.ok]), [['sale đỏ 2', true, before[0].name, true], ['Sale đỏ', true, before[0].name, true]]);
  assert.ok(all[n + 1].dots.includes('#ff0000'));
  s2.srv.close();
});

test('Của tôi: mọi Style, mọi ô chỉnh được + gradient → clip đặt ra y hệt bản đang chỉnh, chỉnh tiếp được đủ các ô', async () => {
  const s = await start(), styles = await s.list();
  for (const p of styles) {
    const over = {}; p.controls.forEach(g => g.items.forEach(i => { over[i.key] = i.type === 'color' ? '#12ab34' : i.type === 'check' ? !i.value : i.value > i.min ? i.min : i.max; }));
    const tries = [{ over }]; if (p.grad.hl) tries.push({ hl: ['#112233', '#445566'] }); if (p.grad.box) tries.push({ box: ['#112233', '#445566'] });
    for (const colors of tries) {
      const animId = ((p.anims || [])[p.anims.length - 1] || {}).id || '', r = await s.req('POST', '/styles/save', { presetId: p.id, animId, colors, name: 't' });
      assert.equal(r.status, 200, p.id + JSON.stringify(r.json));
      const m = (await s.list()).find(x => x.id === r.json.id); assert.ok(m.ok, p.id); assert.equal(m.suggest.anim, animId);
      const body = { op: 'place', animId, args: { clips: CLIPS, track: 'new' } };
      assert.deepEqual(await s.send(Object.assign({ presetId: m.id }, body)), await s.send(Object.assign({ presetId: p.id, colors }, body)), p.id);
      if (colors.over) assert.deepEqual(m.controls.map(g => g.items.map(i => i.key)), p.controls.map(g => g.items.map(i => i.key)), p.id);
      m.controls.forEach(g => g.items.forEach(i => assert.deepEqual(i.value, m.values[i.key], p.id + i.key)));
    }
  }
  s.srv.close();
});

test('Của tôi: chỉnh tiếp trên bản đã lưu ra thêm một bản, vẫn ghi đúng Style gốc; đổi tên, xoá', async () => {
  const s = await start(), a = (await s.req('POST', '/styles/save', { presetId: 'text-aio-goc', animId: '', colors: RED, name: 'A' })).json;
  const b = (await s.req('POST', '/styles/save', { presetId: a.id, animId: '', colors: { over: { 'Base Font Size': 77 } }, name: 'B' })).json;
  let l = (await s.list()).filter(p => p.mine), B = l.find(p => p.id === b.id);
  assert.equal(l.length, 2); assert.equal(B.base, 'text-aio-goc'); assert.equal(B.values['Base Font Size'], 77); assert.deepEqual(B.values['Base Color'], [1, 0, 0, 1]);
  assert.equal((await s.req('POST', '/styles/rename', { id: b.id, name: 'a' })).json.name, 'a 2');
  assert.equal((await s.req('POST', '/styles/rename', { id: b.id, name: '  ' })).status, 422);
  assert.equal((await s.req('POST', '/styles/rename', { id: 'my-x', name: 'a' })).status, 404);
  assert.equal((await s.req('POST', '/styles/remove', { id: 'text-aio-goc' })).status, 404);   // Style gốc không xoá được
  await s.req('POST', '/styles/remove', { id: a.id });
  l = await s.list(); assert.equal(l.length, 32); assert.deepEqual(l.filter(p => p.mine).map(p => p.name), ['a 2']);
  s.srv.close();
});

test('Của tôi: Style gốc bị bỏ thì báo rõ, file hỏng thì cất riêng chứ không ghi đè', async () => {
  const s = await start(); fs.writeFileSync(s.file, JSON.stringify([{ id: 'my-1', name: 'Cũ', base: 'da-bo', baseName: 'Đã bỏ', anim: '', values: { a: 1 } }]));
  const m = (await s.list()).find(p => p.mine); assert.equal(m.ok, false); assert.match(m.errors[0], /"Đã bỏ"/);
  assert.equal((await s.send({ op: 'place', presetId: 'my-1', args: { clips: CLIPS } })).status, 422);
  fs.writeFileSync(s.file, '[{"id":'); assert.equal((await s.list()).length, 31);
  assert.equal((await s.req('POST', '/styles/save', { presetId: 'text-aio-goc', animId: '', colors: RED, name: 'A' })).status, 200);
  assert.equal(fs.readdirSync(s.home).filter(f => f.startsWith('my-styles.json.hong-')).length, 1); assert.equal((await s.list()).length, 32);
  s.srv.close();
});
