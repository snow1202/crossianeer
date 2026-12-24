'use strict';
// Chạy cep-helper/jsx/host.jsx ngoài Premiere với timeline giả: mốc thời gian làm tròn theo khung hình như Premiere.
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
const TICKS = 254016000000, dir = path.join(__dirname, '../../cep-helper/jsx');

function world(timebase) {
  class Time { constructor() { this.t = 0; } set ticks(v) { this.t = Number(v); } get ticks() { return String(this.t); } set seconds(v) { this.t = Math.round(v * TICKS); } get seconds() { return this.t / TICKS; } }
  const at = ticks => { const x = new Time(); x.ticks = ticks; return x; }, tracks = [];
  const mk = () => { const l = []; const o = { l, clips: new Proxy({}, { get: (_, k) => (k === 'numItems' ? l.length : l[k]) }) }; tracks.push(o); return o; };
  mk(); mk(); mk();
  const prop = () => ({ v: '', getValue() { return this.v; }, setValue(v) { this.v = v; return true; } });
  const seq = { name: 'S', timebase: String(timebase), videoTracks: new Proxy({}, { get: (_, k) => (k === 'numTracks' ? tracks.length : tracks[k]) }),
    getPlayerPosition() { return at(this.head || 0); }, end: String(100 * TICKS),
    importMGT(f, ticks, t) {
      const l = tracks[t].l, s = Number(ticks), c = { start: at(s), end: at(s + 6 * TICKS), name: 'x', components: { numItems: 0 }, remove() { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); }, getMGTComponent: () => null };
      l.push(c); l.sort((a, b) => a.start.t - b.start.t); return c;
    } };
  const ctx = vm.createContext({ app: { project: { activeSequence: seq }, enableQE() {} }, Time, File: function (p) { this.exists = true; this.fsName = p; }, $: {} });
  ['cx-core.js', 'host.jsx'].forEach(f => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\s*#include.*$/gm, ''), ctx));
  return { ops: vm.runInContext('CX_OPS', ctx), tracks, seq };
}

for (const [name, tb] of [['23,976', 10594584000], ['24', 10584000000], ['29,97', 8475667200], ['30', 8467200000], ['25', 10160640000]]) {
  test('đặt caption ngay sau caption đã có, bật thay caption cũ: không xoá nhầm clip liền kề (' + name + ' fps)', () => {
    const w = world(tb);
    for (let i = 0; i < 40; i++) { const s = i * 1.37; w.ops.place({ mogrtPath: 'a.mogrt', track: 1, replace: true, clips: [{ start: s, end: s + 1.37, text: 'c' + i }] }); }
    assert.equal(w.tracks[0].l.length, 40);
  });
  test('xoá đúng caption trong khoảng, giữ hai bên (' + name + ' fps)', () => {
    const w = world(tb), clips = Array.from({ length: 10 }, (_, i) => ({ start: i * 1.37, end: (i + 1) * 1.37, text: 'c' + i }));
    clips.forEach(c => w.ops.place({ mogrtPath: 'a.mogrt', track: 1, replace: true, clips: [c] }));
    assert.equal(w.ops.clearSpan({ track: 'V1', from: 3 * 1.37, to: 5 * 1.37 }).removed, 2);
    assert.equal(w.tracks[0].l.length, 8);
  });
}

test('Add to Timeline: đặt tại playhead, trên mọi layer đang có, không đụng clip nào', () => {
  const w = world(8467200000), put = (t, s, e) => w.ops.place({ mogrtPath: 'a.mogrt', track: t, clips: [{ start: s, end: e, text: 'cũ' }] });
  w.seq.head = 10 * TICKS;
  put(1, 0, 60); put(2, 11, 12); put(3, 50, 55);
  const before = JSON.stringify(w.tracks.map(t => t.l.map(c => [c.start.t, c.end.t])));
  const add = () => w.ops.place({ add: true, fileLen: 6, mogrtPath: 'a.mogrt', clips: [{ start: 0, end: 3, text: 'mẫu' }] });
  const r = add();
  assert.deepEqual([r.track, r.start], ['V3', 10]);   // V2 bận ở giây 11, V3 trống ở đoạn này
  const c = w.tracks[2].l.find(x => x.start.seconds === 10);
  assert.equal(c.end.seconds, 13);
  w.tracks[2].l.splice(w.tracks[2].l.indexOf(c), 1);
  assert.equal(JSON.stringify(w.tracks.map(t => t.l.map(x => [x.start.t, x.end.t]))), before);
  // Playhead sát clip trên V3: 6 giây gốc của file sẽ đè clip đó → phải lên track khác (ở đây hết track nên báo lỗi, không đè).
  w.seq.head = 46 * TICKS;
  assert.throws(add, /track video/);
  assert.equal(JSON.stringify(w.tracks.map(t => t.l.map(x => [x.start.t, x.end.t]))), before);
});
