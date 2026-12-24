// server/runners.js — chạy ffmpeg / mlx-whisper / unzip. Có cache theo nội dung, huỷ được việc đang chạy.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { ffmpegArgs } = require('../engine/timeline-audio');
const { fromMlx } = require('../engine/whisper');
const { levels, markSoundEnds } = require('../engine/wave');
const { findModel } = require('./model');

// Bản audio ghép tạm (2 MB mỗi phút video) dựng lại được bất cứ lúc nào: quá 14 ngày thì xoá, không để đầy ổ đĩa.
function pruneAudio(dir, now) {
  let n = 0;
  fs.readdirSync(dir).filter(f => /^audio-[0-9a-f]{16}\.wav(\.part\.wav)?$/.test(f)).forEach(f => {
    const p = path.join(dir, f);
    try { if ((now || Date.now()) - fs.statSync(p).mtimeMs > 14 * 864e5) { fs.unlinkSync(p); n++; } } catch (e) { /* đang dùng */ }
  });
  return n;
}

function createRunners(cfg) {
  const running = new Set();
  fs.mkdirSync(cfg.cacheDir, { recursive: true });
  pruneAudio(cfg.cacheDir);

  // track=false: việc nền (dựng ảnh xem trước) — không tính là "đang bận", nút Dừng không huỷ.
  function run(bin, args, label, track, env) {
    return new Promise((resolve, reject) => {
      let child;
      try { child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], env: env || process.env }); } catch (e) { reject(e); return; }
      if (track !== false) running.add(child);
      const out = [], err = [];
      child.stdout.on('data', d => out.push(d));
      child.stderr.on('data', d => { err.push(d); if (err.length > 200) err.shift(); });
      child.on('error', e => { running.delete(child); reject(new Error(label + ': không chạy được ' + bin + ' (' + e.message + ')')); });
      child.on('close', (code, sig) => {
        running.delete(child);
        if (sig) return reject(new Error('Đã dừng'));
        if (code !== 0) return reject(new Error(label + ' lỗi: ' + Buffer.concat(err).toString().trim().split('\n').slice(-3).join(' | ')));
        resolve(Buffer.concat(out));
      });
    });
  }

  function stamp(p) {
    try { const s = fs.statSync(p); return s.size + ':' + s.mtimeMs; } catch (e) { return 'missing'; }
  }

  // clips → {wav, key}. Key đổi khi clip hoặc file nguồn đổi.
  async function buildAudio(clips) {
    const missing = (clips || []).filter(c => c.path && !fs.existsSync(c.path)).map(c => path.basename(c.path));
    if (missing.length) throw new Error('Không đọc được file audio: ' + missing.join(', ') + ' (file offline hoặc Drive chưa tải về)');
    const key = crypto.createHash('sha1').update(JSON.stringify((clips || []).map(c => [c.path, stamp(c.path), c.start, c.end, c.in, c.speed || 1]))).digest('hex').slice(0, 16);
    const wav = path.join(cfg.cacheDir, 'audio-' + key + '.wav');
    if (!fs.existsSync(wav)) {
      const tmp = wav + '.part.wav';
      await run(cfg.ffmpegBin, ffmpegArgs(clips, tmp), 'Ghép audio');
      fs.renameSync(tmp, wav);
    }
    return { wav, key };
  }

  // → Word[] (giây theo timeline). Cache theo audio + ngôn ngữ + model + prompt.
  async function transcribe(wav, key, opts) {
    const o = opts || {}, model = findModel(cfg.model, null, cfg.ownModel);
    const ck = crypto.createHash('sha1').update([key, o.lang || 'auto', model.id, o.prompt || ''].join('|')).digest('hex').slice(0, 16);
    const json = path.join(cfg.cacheDir, 'words-' + ck + '.json');
    if (!fs.existsSync(json)) {
      if (!fs.existsSync(cfg.pythonBin)) throw new Error('Thiếu bộ nhận diện giọng nói — cài lại Crossianeer bằng gói đầy đủ');
      const args = ['-I', cfg.transcribeScript, wav, '--out', json + '.part', '--model', model.path];
      if (o.lang && o.lang !== 'auto') args.push('--language', o.lang);
      if (o.prompt) args.push('--prompt', o.prompt);
      // mlx-whisper tự gọi "ffmpeg" theo PATH; Premiere mở server với PATH rất ngắn nên thêm đúng thư mục ffmpeg đang dùng.
      const env = Object.assign({}, process.env, { PATH: (path.isAbsolute(cfg.ffmpegBin) ? path.dirname(cfg.ffmpegBin) + ':' : '') + (process.env.PATH || '/usr/bin:/bin') });
      await run(cfg.pythonBin, args, 'Nhận diện giọng nói', true, env);
      fs.renameSync(json + '.part', json);
    }
    const data = JSON.parse(fs.readFileSync(json, 'utf8'));
    let words = fromMlx(data);
    try { words = markSoundEnds(words, levels(fs.readFileSync(wav))); } catch (e) { /* không đọc được waveform → dùng giờ của Transcribe */ }
    return { words, language: data.language, wordsKey: ck };
  }

  const defCache = new Map();
  async function mogrtDefinition(file) {
    const k = file + '|' + stamp(file);
    if (!defCache.has(k)) {
      let buf;
      try { buf = require('../engine/zip').readEntry(file, 'definition.json'); } catch (e) { buf = null; }
      if (!buf) buf = await run('/usr/bin/unzip', ['-p', file, 'definition.json'], 'Đọc MOGRT');
      defCache.set(k, JSON.parse(buf.toString('utf8')));
    }
    return defCache.get(k);
  }

  function cancel() {
    let n = 0;
    running.forEach(c => { try { c.kill('SIGTERM'); n++; } catch (e) { /* đã thoát */ } });
    return n;
  }

  // Hút màu trên màn hình. Mở lần mới thì tắt lần trước; '' = người dùng bấm Esc hoặc để quá 60 giây.
  let sampler = null;
  function pickColor() {
    if (sampler) sampler.kill('SIGTERM');
    return new Promise((resolve, reject) => {
      const c = sampler = spawn('/usr/bin/osascript', ['-l', 'JavaScript', cfg.pickScript || path.join(__dirname, 'pick-color.jxa.js')], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '', err = '';
      c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { err += d; });
      c.on('error', e => reject(new Error('Không mở được Color Picker: ' + e.message)));
      c.on('close', (code, sig) => {
        if (sampler === c) sampler = null;
        const m = /#[0-9a-f]{6}/.exec(out);
        if (m) resolve(m[0]); else if (code && !sig) reject(new Error('Color Picker lỗi: ' + err.trim().slice(-160))); else resolve('');
      });
    });
  }

  function whisperReady() { return fs.existsSync(cfg.pythonBin); }
  function claudeReady() { return cfg.claudeBin !== 'claude' && fs.existsSync(cfg.claudeBin); }

  // Hỏi Claude qua CLI (claude --print). Bỏ biến môi trường của phiên Claude Code đang chạy (nếu server được mở từ đó).
  function askClaude(prompt, timeoutMs) {
    return new Promise((resolve, reject) => {
      const env = Object.assign({}, process.env);
      Object.keys(env).forEach(k => { if (/^CLAUDECODE|^CLAUDE_CODE_/.test(k)) delete env[k]; });
      env.PATH = path.dirname(cfg.claudeBin) + ':/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:' + (env.PATH || '');
      let child;
      try { child = spawn(cfg.claudeBin, ['--print', '--model', cfg.aiModel, prompt], { stdio: ['ignore', 'pipe', 'pipe'], env }); } catch (e) { reject(e); return; }
      running.add(child);
      const out = [], err = [];
      const timer = setTimeout(() => { try { child.kill('SIGTERM'); } catch (e) { /* đã thoát */ } }, timeoutMs || 120000);
      child.stdout.on('data', d => out.push(d));
      child.stderr.on('data', d => err.push(d));
      child.on('error', e => { clearTimeout(timer); running.delete(child); reject(new Error('Không chạy được Claude CLI (' + e.message + ')')); });
      child.on('close', (code, sig) => {
        clearTimeout(timer); running.delete(child);
        if (sig) return reject(new Error('Claude không trả lời kịp'));
        const txt = Buffer.concat(out).toString('utf8').trim();
        if (code !== 0 || !txt) return reject(new Error('Claude CLI lỗi: ' + (Buffer.concat(err).toString().trim() || txt || 'mã ' + code).split('\n').slice(-2).join(' | ')));
        resolve(txt);
      });
    });
  }

  return { run, buildAudio, transcribe, mogrtDefinition, cancel, pickColor, whisperReady, claudeReady, askClaude, busy: () => running.size > 0 };
}

module.exports = { createRunners, pruneAudio };
