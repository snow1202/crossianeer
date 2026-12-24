// server/library.js — thư viện banner người dùng thêm (PNG, JPG, MOGRT).
// Luôn có bản trong thư mục dữ liệu của máy; máy nào có Google Drive của team thì chép thêm vào hai thư mục chung (luôn giống nhau) để cả team thấy.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { imageSize } = require('../engine/graphics');
const { readEntry } = require('../engine/zip');

const OK = /\.(png|jpe?g|mogrt)$/i;
const TEAM = ['CPM. Content Storage', '10. Creative Team', 'Video Editor Team', '3. Team 3', 'Tung Nguyen', 'Text Sub Mogrt', 'Text All-In-One'];
const MAIN = path.join('..', '..', 'MOGRT', 'Tung Text Presets', 'Text AIO');   // chỗ chính, nằm sâu bên trong; TEAM là bản để ngoài cùng cho team dễ tìm
const OLD_TEAM = /\/Shared drives\/CPM\. Content Storage\/.*\/MOGRT\/Tung Text Presets\/Text AIO(\/|$)/;   // đường dẫn lưu từ trước 0.4.2

// Thư mục chung "Text All-In-One" trên Drive của team, tài khoản nào cũng được. Không có Drive → ''.
function teamRoot(base) {
  base = base || path.join(os.homedir(), 'Library', 'CloudStorage');
  let ds = []; try { ds = fs.readdirSync(base).filter(d => /^GoogleDrive-/.test(d)); } catch (e) { return ''; }
  for (const d of ds) { const p = path.join(base, d, 'Shared drives', ...TEAM); try { if (fs.statSync(p).isDirectory()) return p; } catch (e) { /* tài khoản khác */ } }
  return '';
}

// Đường dẫn đang lưu trong config: chỗ cũ, hoặc chính thư mục chung của máy này → '' (tự tìm).
function cleanDir(dir, team) {
  const d = String(dir || '').trim().replace(/\/+$/, '');
  return OLD_TEAM.test(d) || (team && d === team) ? '' : d;
}

function createLibrary(cfg, run) {
  const local = path.join(cfg.home, 'banners');
  const root = () => (cfg.teamDir !== undefined ? cfg.teamDir : teamRoot());
  const team = () => { const r = root(); return r ? path.join(r, 'Banners') : ''; };
  const teams = () => { const r = root(), m = r && path.join(r, MAIN); return r ? [team()].concat(fs.existsSync(m) ? [path.join(m, 'Banners')] : []) : []; };

  function list() {
    const seen = new Map();
    teams().map(d => [d, true]).concat([[local, false]]).forEach(([dir, shared]) => {
      let fsn = []; try { fsn = dir ? fs.readdirSync(dir) : []; } catch (e) { fsn = []; }
      fsn.filter(f => OK.test(f) && !f.startsWith('.')).forEach(f => {
        let st; try { st = fs.statSync(path.join(dir, f)); } catch (e) { return; }
        const id = 'u' + crypto.createHash('sha1').update(f.normalize('NFC') + '|' + st.size).digest('hex').slice(0, 12);
        if (seen.has(id)) { seen.get(id).paths.push(path.join(dir, f)); return; }
        seen.set(id, { id, name: f, kind: /\.mogrt$/i.test(f) ? 'mogrt' : 'image', shared, time: st.mtimeMs, paths: [path.join(dir, f)] });
      });
    });
    return Array.from(seen.values()).sort((a, b) => b.time - a.time);
  }
  const get = id => list().find(x => x.id === id) || null;

  // Chép vào dir; trùng tên mà khác nội dung thì thêm -2, -3… Trả tên đã dùng.
  function put(src, dir, name) {
    fs.mkdirSync(dir, { recursive: true });
    const ext = path.extname(name), base = path.basename(name, ext), size = fs.statSync(src).size;
    for (let n = 1; ; n++) {
      const f = n === 1 ? name : base + '-' + n + ext, to = path.join(dir, f);
      if (!fs.existsSync(to)) { fs.copyFileSync(src, to); return f; }
      if (fs.statSync(to).size === size && fs.readFileSync(to).equals(fs.readFileSync(src))) return f;
    }
  }

  function add(paths) {
    const added = [], failed = [];
    (paths || []).forEach(p => {
      const name = path.basename(String(p));
      try {
        if (!OK.test(name)) throw new Error(/\.webp$/i.test(name) ? 'file WebP, xuất lại thành PNG' : 'chỉ nhận PNG, JPG hoặc MOGRT');
        if (!fs.existsSync(p)) throw new Error('không thấy file trên máy (clip offline?)');
        if (/\.mogrt$/i.test(name)) { if (!readEntry(p, 'definition.json')) throw new Error('file MOGRT hỏng'); }
        else if (!imageSize(fs.readFileSync(p))) throw new Error('file ảnh hỏng, hoặc là loại khác được đổi đuôi');
        const f = put(p, local, name);
        let shared = false;
        teams().forEach(t => { try { put(path.join(local, f), t, f); shared = true; } catch (e) { /* Drive chỉ đọc hoặc mất mạng: vẫn có bản trên máy */ } });
        added.push({ name: f, shared });
      } catch (e) { failed.push({ name, error: e.message }); }
    });
    return { added, failed };
  }

  function remove(id) {
    const x = get(id); if (!x) throw new Error('Banner này không còn trong thư viện');
    const left = [];
    x.paths.forEach(p => { try { fs.unlinkSync(p); } catch (e) { left.push(p); } });
    if (left.length) throw new Error('Không xoá được "' + x.name + '" (thư mục chung chỉ cho xem)');
    return { removed: x.name };
  }

  // Ảnh nhỏ cho panel (sips có sẵn trong macOS).
  async function thumb(id) {
    const x = get(id); if (!x) return null;
    const dir = path.join(cfg.cacheDir, 'banners'), out = path.join(dir, id + '.png');
    if (fs.existsSync(out)) return out;
    fs.mkdirSync(dir, { recursive: true });
    if (x.kind === 'mogrt') { const b = readEntry(x.paths[0], 'thumb.png'); if (!b) return null; fs.writeFileSync(out, b); return out; }
    await run('/usr/bin/sips', ['-s', 'format', 'png', '-Z', '480', x.paths[0], '--out', out], 'Thu nhỏ ảnh', false);
    return out;
  }

  // Bản dùng trong project nằm cạnh file .prproj: xoá khỏi thư viện hay chuyển máy thì project vẫn còn hình.
  // Ảnh được co sẵn đúng bề ngang khung hình: "Default Media Scaling" của Premiere mỗi máy đặt một kiểu, ảnh vừa khung thì kiểu nào cũng ra như nhau.
  async function forProject(item, project, width) {
    let src = item.paths[0], name = item.name;
    const size = item.kind === 'image' && width ? imageSize(fs.readFileSync(src)) : null;
    if (size && size.w !== width) {
      const ext = size.type === 'png' ? '.png' : '.jpg', dir = path.join(cfg.cacheDir, 'banners'), out = path.join(dir, item.id + '-' + width + ext);
      if (!fs.existsSync(out)) { fs.mkdirSync(dir, { recursive: true }); await run('/usr/bin/sips', ['--resampleWidth', String(width), src, '--out', out], 'Co ảnh', false); }
      src = out; name = path.basename(item.name, path.extname(item.name)) + ' ' + width + 'w' + ext;
    }
    if (project) { try { const d = path.join(path.dirname(project), 'Crossianeer Banners'); return path.join(d, put(src, d, name)); } catch (e) { /* thư mục project chỉ đọc */ } }
    const d = path.join(cfg.home, 'used'); return path.join(d, put(src, d, name));
  }

  return { list, get, add, remove, thumb, forProject, team, root };
}

module.exports = { createLibrary, teamRoot, cleanDir };
