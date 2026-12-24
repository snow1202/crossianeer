#!/usr/bin/env node
// server/index.js — khởi động server Crossianeer ở 127.0.0.1:<port> (mặc định 3040).
'use strict';
const http = require('node:http');
const config = require('./config');
const { createApp } = require('./app');
const { createRunners } = require('./runners');
const { createJobs } = require('./jobs');

const cfg = config.load();
const fonts = require('./assets').createAssets(cfg.assetsDir).installFonts();
if (fonts.length) console.log('Đã cài font: ' + fonts.join(', '));
const port = Number(process.env.CROSSIANEER_PORT) || cfg.port;
const handler = createApp({ cfg, runners: createRunners(cfg), jobs: createJobs(), saveConfig: config.save });
const server = http.createServer(handler);
server.requestTimeout = 0;            // /captions có thể chạy vài phút
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? 'Cổng ' + port + ' đang bận — Crossianeer đã chạy rồi?' : e.message);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => console.log('Crossianeer server: http://127.0.0.1:' + port + '  (dữ liệu: ' + cfg.home + ')'));
// Panel UXP gọi "localhost" (quyền mạng của UXP không nhận địa chỉ IP); có máy phân giải localhost thành ::1,
// nên nghe thêm loopback IPv6 — chỉ loopback, máy không có IPv6 thì bỏ qua.
const server6 = http.createServer(handler);
server6.requestTimeout = 0;
server6.on('error', () => {});
server6.listen(port, '::1');
