// server/assets.js — file đi kèm plugin (thư mục assets/): MOGRT, hiệu ứng, ảnh xem trước, font. Máy nào cũng có, không cần Drive.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pickLatest } = require('../engine/mogrt-def');

const ls = d => { try { return d ? fs.readdirSync(d) : []; } catch (e) { return []; } };
const base = f => f.toLowerCase().replace(/\.(ttf|otf|ttc)$/, '');   // cùng tên khác đuôi = cùng một font
const ver = f => +((String(f).match(/ v(\d+)\b/) || [])[1] || 0);

function createAssets(root) {
  const dir = n => (root ? path.join(root, n) : '');
  let animIndex = null;

  // Bản số lớn nhất giữa file đi kèm và thư mục người dùng chọn thêm; bằng nhau thì dùng bản đi kèm.
  function mogrt(family, extraDir) {
    const a = pickLatest(ls(dir('mogrt')), family), b = pickLatest(ls(extraDir), family);
    if (b && (!a || ver(b) > ver(a))) return path.join(extraDir, b);
    return a ? path.join(dir('mogrt'), a) : null;
  }
  // Banner / Button: thứ tự mẫu trong catalog gắn với đúng file này, không tự nhảy sang bản khác.
  function exact(name) { const f = root && path.join(dir('mogrt'), name + '.mogrt'); return f && fs.existsSync(f) ? f : null; }
  // File của một Style (mỗi hiệu ứng một file) → đường dẫn, hoặc null nếu gói cài thiếu.
  function style(name) { const f = root && path.join(dir('style'), path.basename(name) + '.mogrt'); return f && fs.existsSync(f) ? f : null; }
  // Ảnh xem trước dựng sẵn của hiệu ứng, id = <id Style>-<id hiệu ứng> → {frames, poster, sprite, posterFile, spriteFile} hoặc null.
  function animPreview(id) {
    if (!root) return null;
    if (!animIndex) { try { animIndex = JSON.parse(fs.readFileSync(path.join(dir('anim-preview'), 'index.json'), 'utf8')); } catch (e) { animIndex = {}; } }
    const m = animIndex[id];
    return m ? Object.assign({}, m, { posterFile: path.join(dir('anim-preview'), m.id + '.jpg'), spriteFile: path.join(dir('anim-preview'), m.id + '.sprite.jpg') }) : null;
  }

  // Cài font còn thiếu vào ~/Library/Fonts (không ghi đè font đang có). Trả tên các file vừa cài.
  function installFonts(home) {
    const to = path.join(home || os.homedir(), 'Library', 'Fonts'), have = new Set();
    [to, '/Library/Fonts', '/Library/Fonts/fonts'].forEach(d => ls(d).forEach(f => have.add(base(f))));
    const done = [];
    ls(dir('fonts')).filter(f => /\.(ttf|otf)$/i.test(f) && !have.has(base(f))).forEach(f => {
      try { fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(path.join(dir('fonts'), f), path.join(to, f)); done.push(f); } catch (e) { /* báo ở /health */ }
    });
    return done;
  }

  return { dir, mogrt, exact, style, animPreview, installFonts };
}

module.exports = { createAssets };
