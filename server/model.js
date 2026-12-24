// server/model.js — tìm model Whisper đã tải trên máy. Trả { id, path }: path là thư mục có sẵn (không hỏi mạng), chưa có thì là tên để tải.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const BIG = 'mlx-community/whisper-large-v3-turbo';

function snapshot(id, hub) {
  const dir = path.join(hub, 'models--' + id.replace(/\//g, '--'), 'snapshots');
  let subs = []; try { subs = fs.readdirSync(dir); } catch (e) { return ''; }
  const ok = subs.map(s => path.join(dir, s)).find(d => fs.existsSync(path.join(d, 'config.json')) && ['weights.safetensors', 'weights.npz'].some(f => fs.existsSync(path.join(d, f))));
  return ok || '';
}

// own: model đi kèm bản cài — có thì luôn dùng, không phụ thuộc thư mục cache chung của máy.
function findModel(id, hub, own) {
  if (own && !path.isAbsolute(id) && ['config.json', 'weights.safetensors'].every(f => fs.existsSync(path.join(own, f)))) return { id, path: own };
  const h = hub || path.join(process.env.HF_HOME || path.join(os.homedir(), '.cache', 'huggingface'), 'hub');
  if (path.isAbsolute(id)) return { id, path: id };
  for (const m of [id, BIG]) { const p = snapshot(m, h); if (p) return { id: m, path: p }; }
  return { id, path: id };
}

module.exports = { findModel };
