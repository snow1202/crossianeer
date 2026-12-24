// cep-helper/js/main.js — vòng nhận việc: server Crossianeer ←GET /cep/poll · POST /cep/result→ ExtendScript (jsx/host.jsx).
// Node bật trong CEP: gọi server bằng http của Node (không gửi Origin) + token đọc từ file của server.
/* global window, document */
(function () {
  'use strict';
  var http = require('http');
  var fs = require('fs');
  var os = require('os');
  var path = require('path');

  var PORT = 3040;
  var HOME = path.join(os.homedir(), 'Library', 'Application Support', 'Crossianeer');
  var TOKEN_FILE = path.join(HOME, 'token');
  var cep = window.__adobe_cep__;
  var stamp = '';

  function $(id) { return document.getElementById(id); }
  function show(id, text, cls) { $(id).textContent = text; $(id).className = 'row ' + (cls || 'dim'); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function token() { try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (e) { return ''; } }

  function call(method, p, body, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var data = body ? Buffer.from(JSON.stringify(body)) : null;
      var req = http.request({ host: '127.0.0.1', port: PORT, path: p, method: method, timeout: timeoutMs,
        headers: { 'Content-Type': 'application/json', 'X-Crossianeer-Token': token(), 'Content-Length': data ? data.length : 0 } }, function (res) {
        var chunks = [];
        res.on('data', function (d) { chunks.push(d); });
        res.on('end', function () {
          var txt = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode + ' ' + txt)); return; }
          try { resolve(JSON.parse(txt)); } catch (e) { reject(e); }
        });
      });
      req.on('timeout', function () { req.destroy(new Error('timeout')); });
      req.on('error', reject);
      if (data) req.write(data);
      req.end();
    });
  }

  function evalScript(script) {
    return new Promise(function (resolve) { cep.evalScript(script, resolve); });
  }

  // Nạp lại host.jsx khi file trong jsx/ đổi (dev).
  function ensureHost() {
    var root = decodeURIComponent(String(cep.getSystemPath('extension')).replace(/^file:\/\//, ''));
    var dir = path.join(root, 'jsx'), s = '';
    try { s = fs.readdirSync(dir).map(function (f) { return f + fs.statSync(path.join(dir, f)).mtimeMs; }).join('|'); } catch (e) { /* bỏ qua */ }
    if (s === stamp) return Promise.resolve();
    stamp = s;
    return evalScript('$.evalFile("' + path.join(dir, 'host.jsx').replace(/\\/g, '/').replace(/"/g, '\\"') + '")');
  }

  // Chuỗi JS chứa JSON, ký tự ngoài ASCII → \uXXXX (evalScript đi qua tầng C++, tránh lỗi mã hoá).
  function lit(obj) {
    return JSON.stringify(JSON.stringify(obj)).replace(/[\u007f-\uffff]/g, function (c) { return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4); });
  }

  // Không chạy ExtendScript trong 15 s đầu sau khi Premiere mở: extension CEP chạm engine lúc Premiere đang
  // khởi động từng làm Premiere crash (bài học của extension Claude MOGRT).
  var STARTUP_GRACE_MS = 15000, bornAt = Date.now();
  function run(job) {
    var wait = STARTUP_GRACE_MS - (Date.now() - bornAt);
    return (wait > 0 ? sleep(wait) : Promise.resolve())
      .then(ensureHost)
      .then(function () { return evalScript('cxCall(' + JSON.stringify(job.op) + ', ' + lit(job.args) + ')'); })
      .then(function (out) {
        var r;
        try { r = JSON.parse(out); } catch (e) { r = { ok: false, error: 'ExtendScript lỗi: ' + out }; }
        return r;
      });
  }

  var fails = 0, lastStart = 0;
  // Server không trả lời 2 lần liền → mở server; mỗi 20 s thử tối đa một lần.
  function wakeServer() {
    if (++fails < 2 || Date.now() - lastStart < 20000) return;
    lastStart = Date.now();
    try { if (window.CXServer.start(HOME)) show('server', '… Đang mở server Crossianeer'); } catch (e) { show('server', 'Không mở được server: ' + e.message, 'bad'); }
  }

  async function loop() {
    for (;;) {
      var res;
      try {
        res = await call('GET', '/cep/poll', null, 25000);
        fails = 0;
        show('server', '● Đang nghe server :' + PORT, 'ok');
      } catch (e) {
        show('server', '○ Chưa thấy server Crossianeer (:' + PORT + ')', 'bad');
        if (/ECONNREFUSED/.test(String(e && (e.code || e.message)))) wakeServer();
        await sleep(3000);
        continue;
      }
      if (!res || !res.job) continue;
      var job = res.job, t0 = Date.now(), r;
      show('last', '… ' + job.op);
      try { r = await run(job); } catch (e) { r = { ok: false, error: String(e && e.message || e) }; }
      show('last', (r.ok ? '✓ ' : '✗ ') + job.op + ' (' + (Date.now() - t0) + ' ms)' + (r.ok ? '' : ': ' + r.error), r.ok ? 'ok' : 'bad');
      try { await call('POST', '/cep/result', { id: job.id, ok: r.ok, data: r.data, error: r.error }, 10000); } catch (e) { /* server tắt */ }
    }
  }

  loop();
}());
