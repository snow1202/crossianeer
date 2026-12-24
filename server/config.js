// server/config.js — thư mục dữ liệu, config.json, token.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');

function home() {
  return process.env.CROSSIANEER_HOME || path.join(os.homedir(), 'Library', 'Application Support', 'Crossianeer');
}

const DEFAULTS = {
  port: 3040,
  mogrtDir: '',                      // thư mục chứa "Text All-In-One v<N>.mogrt" (đặt trong panel → ⚙)
  mogrtFamily: 'Text All-In-One',
  presetDirs: [path.join(ROOT, 'presets')],
  model: 'mlx-community/whisper-large-v3-turbo-q4',   // bản 4-bit 464 MB; máy đã có bản 1,6 GB thì dùng luôn bản đó (server/model.js)
  python: '',                        // trống → bộ chạy kèm bản cài <home>/runtime, rồi <repo>/.venv (bản dev)
  ffmpeg: '',                        // trống → <home>/runtime, rồi tìm trong máy (bản dev)
};

function load() {
  const dir = home();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'config.json');
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { /* chưa có */ }
  const cfg = Object.assign({}, DEFAULTS, saved);
  const tokFile = path.join(dir, 'token');
  let token = '';
  try { token = fs.readFileSync(tokFile, 'utf8').trim(); } catch (e) { /* chưa có */ }
  if (!token) {
    token = crypto.randomBytes(24).toString('hex');
    fs.writeFileSync(tokFile, token, { mode: 0o600 });
  }
  const pick = (...c) => c.find(p => p && fs.existsSync(p)) || c[c.length - 1];
  return Object.assign(cfg, {
    home: dir,
    file,
    token,
    cacheDir: path.join(dir, 'cache'),
    assetsDir: path.join(ROOT, 'assets'),
    pythonBin: cfg.python || pick(path.join(dir, 'runtime', 'python', 'bin', 'python3.12'), path.join(ROOT, '.venv', 'bin', 'python')),
    ffmpegBin: cfg.ffmpeg || pick(path.join(dir, 'runtime', 'bin', 'ffmpeg'), '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', 'ffmpeg'),
    ownModel: path.join(dir, 'runtime', 'model'),
    transcribeScript: path.join(ROOT, 'py', 'transcribe.py'),
    // Claude CLI cho "AI ngắt câu" (cùng cách Claude AI gọi Claude): không cần API key, dùng đăng nhập Claude Code của máy.
    claudeBin: cfg.claude || pick(path.join(os.homedir(), '.local', 'bin', 'claude'), path.join(os.homedir(), '.claude', 'local', 'claude'),
      '/opt/homebrew/bin/claude', '/usr/local/bin/claude', 'claude'),
    aiModel: cfg.aiModel || 'sonnet',
  });
}

// Chỉ lưu các khoá người dùng đổi được.
function save(cfg, patch) {
  const keep = ['mogrtDir', 'mogrtFamily', 'presetDirs', 'model'];
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(cfg.file, 'utf8')); } catch (e) { /* mới */ }
  keep.forEach(k => { if (patch[k] !== undefined) { saved[k] = patch[k]; cfg[k] = patch[k]; } });
  fs.writeFileSync(cfg.file, JSON.stringify(saved, null, 2));
  return cfg;
}

module.exports = { load, save, home, ROOT };
