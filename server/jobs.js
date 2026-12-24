// server/jobs.js — hàng đợi việc cho CEP helper: server đẩy việc, helper long-poll lấy và trả kết quả.
'use strict';
const crypto = require('node:crypto');

function createJobs() {
  const queue = [];
  const waiters = [];               // poll đang chờ việc
  const pending = new Map();        // id → {resolve, reject, timer}
  let lastPoll = 0;

  function give() {
    while (queue.length && waiters.length) {
      const w = waiters.shift();
      clearTimeout(w.timer);
      w.resolve(queue.shift());
    }
  }

  // Đẩy việc; Promise trả data của helper hoặc lỗi (helper báo lỗi / quá giờ / helper không chạy).
  function push(op, args, timeoutMs) {
    const id = crypto.randomUUID();
    const job = { id, op, args: args || {} };
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        const i = queue.indexOf(job);
        if (i >= 0) queue.splice(i, 1);
        reject(new Error(alive()
          ? 'Premiere không trả lời sau ' + Math.round((timeoutMs || 120000) / 1000) + ' s — có thể đang mở hộp thoại'
          : 'Chưa thấy "Crossianeer MOGRT" trong Premiere — mở Window → Extensions → Crossianeer MOGRT một lần'));
      }, timeoutMs || 120000);
      pending.set(id, { resolve, reject, timer });
      queue.push(job);
      give();
    });
  }

  function poll(waitMs) {
    lastPoll = Date.now();
    if (queue.length) return Promise.resolve(queue.shift());
    return new Promise(resolve => {
      const w = { resolve, timer: null };
      w.timer = setTimeout(() => {
        const i = waiters.indexOf(w);
        if (i >= 0) waiters.splice(i, 1);
        lastPoll = Date.now();
        resolve(null);
      }, waitMs);
      waiters.push(w);
    });
  }

  function result(msg) {
    const p = pending.get(msg && msg.id);
    if (!p) return false;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.ok) p.resolve(msg.data);
    else p.reject(new Error(msg.error || 'Premiere báo lỗi không rõ'));
    return true;
  }

  function alive() { return waiters.length > 0 || Date.now() - lastPoll < 20000; }

  return { push, poll, result, alive, busy: () => pending.size > 0 };
}

module.exports = { createJobs };
