// server/update.js — hỏi GitHub xem có bản Crossianeer mới, và chạy web-install.sh khi người dùng bấm Cập nhật.
// Không có hẹn giờ riêng: panel hỏi /health thì mới xem đã tới lượt kiểm tra chưa, và không ai phải đợi mạng.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const API = 'https://api.github.com/repos/snow1202/crossianeer/releases/latest';   // CX_API, CX_URL: chỉ để thử cập nhật bằng gói giả
const DAY = 24 * 3600e3, RETRY = 3600e3;

const nums = v => String(v).replace(/^v/, '').split('.').map(Number);
function newer(a, b) {
  const x = nums(a), y = nums(b);
  if (x.length !== 3 || !x.every(Number.isInteger)) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// Ghi chú phát hành → tối đa 6 gạch đầu dòng chữ trơn cho hộp thoại trong panel.
function notes(body) {
  return String(body || '').split(/\r?\n/).filter(l => /^\s*[-*] /.test(l)).slice(0, 6)
    .map(l => l.replace(/^\s*[-*] /, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '').trim().slice(0, 240));
}

// installed: server đang chạy từ bản cài (<home>/app). Bản dev thì không kiểm tra, không cập nhật.
function createUpdater({ version, home, script, installed, fetch = globalThis.fetch, run = spawn, now = Date.now, api = process.env.CX_API || API }) {
  let next = 0, found = null, child = null, error = '';
  const log = path.join(home, 'update.log');

  async function check() {
    next = now() + RETRY;   // hỏng mạng: một giờ sau thử lại, không báo lỗi
    try {
      const r = await fetch(api, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) return;
      const j = await r.json(), v = String(j.tag_name || '').replace(/^v/, '');
      found = newer(v, version) ? { version: v, notes: notes(j.body) } : null;
      next = now() + DAY;
    } catch (e) { /* không có mạng */ }
  }

  function state() {
    if (!installed) return null;
    if (!child && now() >= next) check();
    return found && Object.assign({ running: !!child, error }, found);
  }

  function start() {
    if (child) return { started: true };
    if (!installed || !found) { const e = new Error('Chưa có bản mới'); e.code = 409; throw e; }
    // Đưa cả script vào bash -c: bộ cài thay thư mục app trong lúc chạy. detached: bộ cài tắt server này mà vẫn chạy tiếp.
    const code = fs.readFileSync(script, 'utf8'), out = fs.openSync(log, 'w');
    error = '';
    const p = child = run('/bin/bash', ['-c', code], { cwd: home, detached: true, stdio: ['ignore', out, out] });
    fs.closeSync(out);
    const done = why => { if (child !== p) return; child = null; error = why; };
    p.on('error', e => done(e.message));
    p.on('exit', c => done(c === 0 ? '' : reason()));
    p.unref();
    return { started: true };
  }

  function reason() {
    let t = ''; try { t = fs.readFileSync(log, 'utf8'); } catch (e) { /* chưa ghi gì */ }
    const l = t.split(/[\r\n]+/).filter(x => /✗/.test(x)).pop();
    return l ? l.replace(/^.*✗\s*/, '').trim() : 'Bộ cài dừng giữa chừng';
  }

  return { state, start, check, running: () => !!child };
}

module.exports = { createUpdater, newer, notes };
