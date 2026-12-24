// scripts/uxp-load.mjs — nạp / nạp lại / gỡ panel Crossianeer trong Premiere qua "Adobe UXP Developer Tools",
// và chạy thử biểu thức JS trong panel (để kiểm tra khi dev).
//   node scripts/uxp-load.mjs load <thư mục plugin>
//   node scripts/uxp-load.mjs unload
//   node scripts/uxp-load.mjs eval '<biểu thức, được await>'
// Service của UXP Developer Tools: ws://127.0.0.1:14001/socket/cli — gửi {command:'proxy', clientId, requestId, message}.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const SESSION = path.join(os.homedir(), 'Library', 'Application Support', 'Crossianeer', 'uxp-session');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const die = m => { console.error('✗ ' + m); process.exit(1); };

function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:14001/socket/cli');
    const clients = [], waiting = new Map();
    let rid = 0;
    const fail = () => reject(new Error('Chưa mở app "Adobe UXP Developer Tools"'));
    const t = setTimeout(fail, 5000);
    ws.onerror = () => { clearTimeout(t); fail(); };
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.command === 'didAddRuntimeClient') clients.push(m);
      if (m.command === 'reply' && waiting.has(m.requestId)) { waiting.get(m.requestId)(m); waiting.delete(m.requestId); }
    };
    ws.onopen = async () => {
      clearTimeout(t);
      await sleep(1000);
      const pr = clients.find(c => c.app && c.app.appId === 'premierepro');
      if (!pr) { ws.close(); return reject(new Error('Premiere chưa nối với UXP Developer Tools (bật Developer Mode trong Premiere: Settings → Plugins)')); }
      const send = message => new Promise((res, rej) => {
        const requestId = ++rid;
        waiting.set(requestId, res);
        ws.send(JSON.stringify({ command: 'proxy', clientId: pr.id, requestId, message }));
        setTimeout(() => { if (waiting.delete(requestId)) rej(new Error('UXP Developer Tools không trả lời')); }, 20000).unref();
      });
      resolve({ ws, pr, send });
    };
  });
}

const sid = () => (fs.existsSync(SESSION) ? fs.readFileSync(SESSION, 'utf8').trim() : '');

// "reload" của UXP chỉ nạp lại mã, KHÔNG đọc lại manifest.json (quyền mở file, mạng…) → manifest đổi thì gỡ hẳn rồi nạp.
const MANIFEST_SEEN = SESSION + '.manifest';
async function load(dir) {
  const man = fs.readFileSync(path.join(path.resolve(dir), 'manifest.json'), 'utf8');
  if (sid() && fs.existsSync(MANIFEST_SEEN) && fs.readFileSync(MANIFEST_SEEN, 'utf8') !== man) {
    console.log('… manifest.json đã đổi — gỡ panel rồi nạp lại để nhận quyền mới');
    await unload();
  }
  fs.mkdirSync(path.dirname(SESSION), { recursive: true });
  fs.writeFileSync(MANIFEST_SEEN, man);
  const { ws, pr, send } = await connect();
  if (sid()) {
    const r = await send({ command: 'Plugin', action: 'reload', pluginSessionId: sid() });
    if (!r.error) { console.log('✓ Đã nạp lại panel trong Premiere ' + pr.app.appVersion); ws.close(); return; }
  }
  const r = await send({ command: 'Plugin', action: 'load', params: { provider: { type: 'disk', path: path.resolve(dir) } }, breakOnStart: false });
  ws.close();
  if (r.error || !r.pluginSessionId) die('Nạp lỗi: ' + (r.error || JSON.stringify(r)));
  fs.mkdirSync(path.dirname(SESSION), { recursive: true });
  fs.writeFileSync(SESSION, r.pluginSessionId);
  console.log('✓ Đã nạp panel vào Premiere ' + pr.app.appVersion + ' — Window → Extensions → Crossianeer');
}

async function unload() {
  if (!sid()) return console.log('· Panel chưa nạp');
  const { ws, send } = await connect();
  const r = await send({ command: 'Plugin', action: 'unload', pluginSessionId: sid() });
  ws.close();
  fs.rmSync(SESSION, { force: true });
  console.log(r.error ? '· ' + r.error : '✓ Đã gỡ panel');
}

async function evaluate(expr) {
  if (!sid()) die('Panel chưa nạp');
  const { ws, send } = await connect();
  const d = await send({ command: 'Plugin', action: 'debug', pluginSessionId: sid() });
  if (!d.wsdebugUrl) { ws.close(); die('Không mở được debug: ' + (d.error || JSON.stringify(d))); }
  const cdp = new WebSocket('ws://' + String(d.wsdebugUrl).replace(/^ws=/, ''));
  let id = 0;
  const pend = new Map(), ctx = [];
  cdp.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.executionContextCreated') ctx.push(m.params.context.id);
  };
  const call = (method, params) => new Promise(r => { const i = ++id; pend.set(i, r); cdp.send(JSON.stringify({ id: i, method, params })); });
  await new Promise(r => { cdp.onopen = r; });
  await call('Runtime.enable', {});
  await sleep(500);
  const base = ctx.length ? { contextId: ctx[0] } : {};
  // UXP không hỗ trợ awaitPromise → gán kết quả vào biến toàn cục rồi đọc lại.
  await call('Runtime.evaluate', Object.assign({ expression: `window.__cxOut=undefined;Promise.resolve().then(async()=>(${expr})).then(v=>{window.__cxOut=JSON.stringify(v===undefined?null:v)},e=>{window.__cxOut='ERR '+(e&&e.message||e)});0` }, base));
  let out;
  for (let i = 0; i < 600 && out === undefined; i++) {
    await sleep(300);
    const r = await call('Runtime.evaluate', Object.assign({ expression: 'window.__cxOut', returnByValue: true }, base));
    out = r.result && r.result.result ? r.result.result.value : undefined;
  }
  console.log(out === undefined ? '(hết giờ)' : out);
  cdp.close(); ws.close();
}

const [, , cmd, arg] = process.argv;
try {
  if (cmd === 'load') await load(arg || 'plugin');
  else if (cmd === 'unload') await unload();
  else if (cmd === 'eval') await evaluate(arg);
  else die('Dùng: load <dir> | unload | eval "<biểu thức>"');
} catch (e) { die(e.message); }
