// cep-helper/js/server-start.js — tự mở server Crossianeer khi Premiere mở (bản cài bằng bộ cài: <home>/app + <home>/runtime/bin/node).
// Bản dev (không có <home>/app) thì không làm gì: server do scripts/dev.sh quản lý.
(function (root) {
  'use strict';
  var fs = require('fs'), path = require('path'), cp = require('child_process');

  function plan(home, exists) {
    var entry = path.join(home, 'app', 'server', 'index.js');
    if (!exists(entry)) return null;
    var node = path.join(home, 'runtime', 'bin', 'node');
    return exists(node) ? { node: node, entry: entry } : null;
  }

  // Trả true nếu đã mở. Tách hẳn khỏi Premiere (detached) để không chết giữa lúc đang nhận diện giọng nói.
  function start(home) {
    var p = plan(home, fs.existsSync);
    if (!p) return false;
    var log = fs.openSync(path.join(home, 'server.log'), 'a');
    var child = cp.spawn(p.node, [p.entry], { cwd: path.join(home, 'app'), detached: true, stdio: ['ignore', log, log] });
    child.on('error', function () { /* thử lại ở vòng sau */ });
    child.unref();
    fs.closeSync(log);
    return true;
  }

  var api = { plan: plan, start: start };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.CXServer = api;
}(typeof window !== 'undefined' ? window : null));
