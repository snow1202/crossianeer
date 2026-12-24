// server/app.js — route HTTP của Crossianeer. createApp(deps) → (req, res) handler; deps tiêm vào để test.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { buildCaptions } = require('../engine/pipeline');
const { listParams } = require('../engine/mogrt-def');
const { resolvePreset } = require('../engine/preset');
const linebreak = require('../engine/linebreak');
const anim = require('../engine/anim');
const { expandAuto } = require('../engine/karaoke');
const { groupCaptions, planEdit, editedRow } = require('../engine/captions');
const CL = require('../plugin/js/colors');
const { createTints } = require('./tints');
const { splitKaraoke, planReplace, fullValues, changed } = require('../engine/replace');
const { controlsOf, cleanOver, gradOf } = require('../engine/controls');
const srt = require('../engine/srt');
const { snapCues } = require('../engine/snap');
const G = require('../engine/graphics');
const { createAssets } = require('./assets');
const { createLibrary, cleanDir } = require('./library');
const { createUpdater } = require('./update');
const { createMyStyles } = require('./mystyles');
const GFX_CATALOG = path.join(__dirname, '..', 'presets', 'graphics', 'catalog.json');
const ANIM_CATALOG = path.join(__dirname, '..', 'presets', 'anim', 'catalog.json');

const VERSION = require('../package.json').version;
const ADD_SEC = 3;   // độ dài clip của nút Add to Timeline
const CEP_OPS = new Set(['status', 'place', 'clearSpan', 'readSelected', 'applyStyle', 'update', 'seek', 'replace', 'list', 'edit', 'paint', 'add']);

function createApp({ cfg, runners, jobs, saveConfig, updater }) {
  const assets = createAssets(cfg.assetsDir || '');
  const library = createLibrary(cfg, runners.run);
  const root = path.join(__dirname, '..'), real = p => { try { return fs.realpathSync(p); } catch (e) { return ''; } };
  const up = updater || createUpdater({ version: VERSION, home: cfg.home || '', script: path.join(root, 'web-install.sh'), installed: real(root) === real(path.join(cfg.home || '/', 'app')) });
  // Thư mục MOGRT: đường dẫn người dùng tự chọn trong ⚙, không có thì thư mục chung của team trên Drive.
  const mogrtDir = () => cleanDir(cfg.mogrtDir) || library.root();
  const mine = createMyStyles(cfg.home || '');
  const wordsCache = new Map();     // wordsKey → words (để /recompute không phải nghe lại)

  function send(res, code, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on('data', d => { size += d.length; if (size > 20e6) { reject(new Error('Dữ liệu gửi lên quá lớn')); req.destroy(); } else chunks.push(d); });
      req.on('end', () => {
        if (!chunks.length) return resolve({});
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(new Error('JSON không hợp lệ')); }
      });
      req.on('error', reject);
    });
  }

  // Preset + MOGRT thật trong thư mục → giá trị đã kiểm, kèm đường dẫn .mogrt.
  async function loadPresets() {
    const out = [];
    const params = new Map();
    const extra = mogrtDir();
    for (const dir of cfg.presetDirs || []) {
      let files = [];
      try { files = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch (e) { continue; }
      for (const f of files) {
        let p;
        try { p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { out.push({ id: f, name: f, ok: false, errors: ['File preset hỏng: ' + e.message] }); continue; }
        const item = Object.assign({}, p, { dir, ok: false, errors: [], anims: [] });
        // Mỗi Style một file .mogrt cho mỗi hiệu ứng của nó ("anims" trong preset); preset tự làm thì chỉ ghi họ file ("mogrt").
        if (p.anims) {
          item.anims = p.anims.map(a => Object.assign({ id: a.id, name: a.id, tip: '' }, animInfo(a.id, p.id + '-' + a.id), { path: assets.style(a.file) }));
          p.anims.forEach(a => { if (!assets.style(a.file)) item.errors.push('Gói cài thiếu file "' + a.file + '.mogrt", cài lại Crossianeer'); });
          item.mogrtPath = (item.anims.find(a => a.id === (p.suggest || {}).anim) || item.anims[0] || {}).path || null;
        } else {
          item.mogrtPath = assets.mogrt(p.mogrt || cfg.mogrtFamily, extra);
          if (!item.mogrtPath) item.errors.push(extra ? 'Không thấy "' + (p.mogrt || cfg.mogrtFamily) + ' v<N>.mogrt" trong thư mục MOGRT' : 'Chưa chọn thư mục MOGRT (⚙ Cài đặt)');
        }
        if (!item.mogrtPath || item.errors.length) { out.push(item); continue; }
        try {
          const ps = params.get(item.mogrtPath) || listParams(await runners.mogrtDefinition(item.mogrtPath)); params.set(item.mogrtPath, ps);
          const names = ps.map(x => x.name), mine = {};
          // Ô mà file của Style không có là ô đã làm cố định sẵn trong file → không ghi nữa.
          Object.keys(p.params || {}).forEach(k => { if (!p.anims || names.includes(k)) mine[k] = p.params[k]; });
          const r = resolvePreset(Object.assign({}, p, { params: mine }), ps);
          Object.assign(item, { ok: r.ok, errors: r.errors, values: fullValues(ps, r.values) });
          item.controls = controlsOf(item.values, names).map(g => (p.labels && p.labels[g.id] ? Object.assign({}, g, { label: p.labels[g.id] }) : g));   // "labels": tên nhóm riêng của Style
          item.grad = p.gradient === false ? { hl: false, box: false } : gradOf(item.values);   // "gradient": false = file không có lớp gradient
        } catch (e) { item.errors.push('Không đọc được MOGRT: ' + e.message); }
        // v = ngày sửa: quay lại ảnh thì panel không dùng ảnh cũ trong bộ nhớ đệm.
        const pic = n => {
          let st; try { st = n && fs.statSync(path.join(dir, path.basename(n))); } catch (e) { return ''; }
          return st ? '/presets/thumb?dir=' + encodeURIComponent(dir) + '&f=' + encodeURIComponent(path.basename(n)) + '&v=' + Math.round(st.mtimeMs) : '';
        };
        item.thumbUrl = pic(p.thumb) || undefined;
        item.spriteUrl = pic((p.preview || {}).file) || undefined;
        item.tintUrl = pic(f.replace(/\.json$/, '.tint')).replace('/presets/thumb?', '/presets/tint?') || undefined;
        item.hl = ownColors(item.values, params.get(item.mogrtPath));
        if (item.tintUrl) item.sheet = tints.sheet(path.join(dir, f.replace(/\.json$/, '.tint')), ['m']);
        out.push(item);
      }
    }
    // "order" nhỏ đứng trước (Text All-In-One gốc luôn ở đầu), còn lại giữ thứ tự tên file.
    const ord = p => (typeof p.order === 'number' ? p.order : 100);
    out.sort((a, b) => ord(a) - ord(b));
    return out.concat(mine.expand(out, (v, b) => ownColors(v, params.get(b.mogrtPath))));
  }

  // ---------- hiệu ứng chữ ----------
  // Tên, mô tả (presets/anim/catalog.json) + ảnh xem trước dựng từ chính file của Style (pic = <id Style>-<id hiệu ứng>).
  let animCat = null;
  function animInfo(id, pic) {
    if (!animCat) { try { animCat = JSON.parse(fs.readFileSync(ANIM_CATALOG, 'utf8')); } catch (e) { animCat = {}; } }
    const pv = assets.animPreview(pic) || {};
    return Object.assign({}, animCat[id], { pic, frames: pv.frames || 0, poster: pv.poster || 0, sprite: pv.sprite || null });
  }
  // Kiểu chữ ghi "animOut": false = bản gốc không có lúc ra; chỉ tính khi dùng đúng hiệu ứng gợi ý của kiểu đó.
  function animOpts(p, a) {
    const s = p.suggest || {};
    return a ? { out: a.out !== false && !(s.anim === a.id && s.animOut === false) } : { none: true };
  }
  // Style + hiệu ứng đang chọn → file .mogrt cần dùng. Hiệu ứng phải là của chính Style đó.
  function pickFile(p, animId) {
    const a = animId ? (p.anims || []).find(x => x.id === animId) : null;
    if (animId && !a) { const e = new Error('Kiểu "' + p.name + '" không có animation này, mở tab Kiểu chữ chọn lại'); e.code = 404; throw e; }
    return { a, file: a ? a.path : p.mogrtPath };
  }

  // Replace Selection / Replace All: đổi caption đang có sang kiểu + hiệu ứng đang chọn, giữ chữ, giờ, highlight, vị trí.
  async function replaceCaptions(b, args) {
    const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };
    if (args.scope === 'track' && !/^V\d+$/.test(String(args.track))) fail(400, 'Chọn track cần đổi');
    const p = withColors((await loadPresets()).find(x => x.id === b.presetId), b.colors);
    if (!p) fail(404, 'Chọn một kiểu chữ trước');
    if (!p.ok) fail(422, 'Preset "' + p.name + '" chưa dùng được: ' + p.errors.join('; '));
    const { a, file } = pickFile(p, b.animId);
    const found = await jobs.push('captions', { scope: args.scope === 'track' ? 'track' : 'selected', track: args.track }, 120000);
    // Karaoke: mỗi dòng một clip, nên các clip con kiểu cũ được gộp lại. File không tự chạy karaoke thì giữ từng clip.
    const names = listParams(await runners.mogrtDefinition(file)).map(x => x.name);
    const part = names.includes('Auto Karaoke') ? splitKaraoke(found.clips) : { karaoke: [], rest: found.clips }, out = [];
    for (const clips of [part.rest, part.karaoke]) {
      if (!clips.some(c => c.sel)) continue;
      try { out.push(await replaceWith(p, a, file, clips, found.sequence, b)); }
      catch (e) { if (!out.length) throw e; out.push({ failed: [{ error: e.message }] }); }   // phần trước đã đổi xong: vẫn trả kết quả để panel dời clip về đúng track
    }
    const sum = k => out.reduce((n, r) => n + (Number(r && r[k]) || 0), 0), list = k => out.flatMap(r => (r && r[k]) || []);
    return Object.assign({}, out[0], { changed: sum('changed'), inPlace: sum('inPlace'), swapped: sum('swapped'), moved: list('moved'), failed: list('failed'), ms: sum('ms') });
  }

  async function replaceWith(p, a, file, clips, sequence, b) {
    const def = await runners.mogrtDefinition(file);
    const params = listParams(def), names = params.map(x => x.name);
    const text = (def.clientControls || []).find(c => c.type === 6 && listParams({ clientControls: [c] })[0].name === p.textField);
    return jobs.push('replace', {
      mogrtPath: file, params: cepValues(fileValues(params, p.values)), textField: p.textField,
      startParam: (p.highlight || {}).startParam || 'Selection Start', rangeParam: (p.highlight || {}).rangeParam || 'Selection Range',
      font: p.font || (text && text.fonteditinfo && text.fonteditinfo.fontEditValue) || null,
      pos: (p.layout || {}).position || null, sequence,
      items: planReplace(clips, { names: [file], paramNames: names, values: p.values, anim: animOpts(p, a) }),
    }, b.timeoutMs || 600000);
  }

  // Add to Timeline: một clip chữ mẫu của Style tại playhead, trên track trống (helper chọn, không đè clip nào).
  // Không có animId = chữ đứng yên: tắt vào / ra và cả karaoke (từ hiện dần cũng là chuyển động).
  async function addStyle(b, args) {
    const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };
    const p = (await loadPresets()).find(x => x.id === b.presetId);
    if (!p) fail(404, 'Không có preset ' + b.presetId);
    if (!p.ok) fail(422, 'Preset "' + p.name + '" chưa dùng được: ' + p.errors.join('; '));
    const { a, file } = pickFile(p, b.animId), def = await runners.mogrtDefinition(file), ps = listParams(def), names = ps.map(x => x.name);
    const val = (n, d) => { const x = ps.find(y => y.name === n); return x && x.value != null ? x.value : d; };
    const box = (def.clientControls || []).find(c => c.type === 6 && listParams({ clientControls: [c] })[0].name === p.textField);
    const sample = (((box || {}).value || {}).strDB || [{}])[0].str || p.name;
    const d = ((def.sourceInfoLocalized || {}).en_US || {}).duration;   // độ dài gốc của file: Premiere ghi đè đúng ngần này lúc chèn
    const clip = { start: 0, end: ADD_SEC, text: sample, auto: !!a && !!val('Auto Karaoke', false),
      selStart: val((p.highlight || {}).startParam || 'Selection Start', 1), selRange: val((p.highlight || {}).rangeParam || 'Selection Range', 1) };
    return jobs.push('place', { add: true, fileLen: d && d.value && d.scale ? d.value / d.scale : 0, sequence: args.sequence, mogrtPath: file,
      params: cepValues(changed(ps, p.values)), textField: p.textField,
      startParam: (p.highlight || {}).startParam || 'Selection Start', rangeParam: (p.highlight || {}).rangeParam || 'Selection Range',
      pos: (p.layout || {}).position || null, font: p.font || null,
      clips: anim.animFields(anim.modeFields([clip], p.values), names, animOpts(p, a)) }, b.timeoutMs || 120000);
  }

  // Màu và thông số người dùng chỉnh cho Style này đè lên giá trị gốc; chỉ nhận thứ Style đó có.
  function withColors(p, colors) {
    if (!p || !p.values || !colors) return p;
    const g = p.grad || {}, c = { over: cleanOver(colors.over, p.controls) };
    if (g.hl) c.hl = colors.hl; if (g.box) c.box = colors.box;
    return Object.assign({}, p, { values: CL.use(p.values, c) });
  }
  // Lưu thứ đang chỉnh ở mục 2 thành một Style mới trong Của tôi. Đang chỉnh trên một bản của mình thì vẫn tính theo Style gốc.
  async function saveStyle(b) {
    const all = await loadPresets(), from = all.find(x => x.id === b.presetId), p = withColors(from, b.colors);
    if (!p || !p.ok) { const e = new Error('Chọn một kiểu chữ trước'); e.code = 422; throw e; }
    return mine.save(from.mine ? all.find(x => x.id === from.base) : from, p.values, (p.anims || []).some(a => a.id === b.animId) ? b.animId : '', b.name);
  }
  // Giá trị đầy đủ cho một file: mặc định của file, đè bằng giá trị của Style ở những ô file có.
  function fileValues(params, values) {
    const has = new Set(params.map(x => x.name)), mine = {};
    Object.keys(values || {}).forEach(k => { if (has.has(k)) mine[k] = values[k]; });
    return fullValues(params, mine);
  }

  // Giá trị preset → dạng CEP ghi: màu [a, r, g, b] 0–255.
  function cepValues(values) {
    const o = {};
    Object.keys(values || {}).forEach(k => {
      const v = values[k];
      o[k] = Array.isArray(v) && v.length === 4 && v.every(x => typeof x === 'number' && x <= 1)
        ? [Math.round(v[3] * 255), Math.round(v[0] * 255), Math.round(v[1] * 255), Math.round(v[2] * 255)]
        : v;
    });
    return o;
  }

  // ---------- banner + button ----------
  function graphics() { try { return JSON.parse(fs.readFileSync(GFX_CATALOG, 'utf8')); } catch (e) { return { cats: [], banner: { items: [] }, button: { items: [] } }; } }
  function gfxPreview() { try { return JSON.parse(fs.readFileSync(path.join(assets.dir('graphics-preview'), 'index.json'), 'utf8')); } catch (e) { return {}; } }

  // Hai màu gốc của từ được tô (gradient của kiểu, không có thì một màu) — panel dùng khi chưa chọn gradient riêng.
  function ownColors(values, list) {
    const v = n => { const x = (values || {})[n]; if (x !== undefined) return x; const q = (list || []).find(y => y.name === n); return q && q.value; };
    const hex = c => { const a = Array.isArray(c) ? c : c && c.r !== undefined ? [c.r, c.g, c.b] : [1, 1, 1]; return '#' + a.slice(0, 3).map(x => ('0' + Math.round(x * 255).toString(16)).slice(-2)).join(''); };
    return v('Enable Gradient') && v('Gradient Start') && v('Gradient End') ? [hex(v('Gradient Start')), hex(v('Gradient End'))] : [hex(v('Highlight Color')), hex(v('Highlight Color'))];
  }
  // Mẫu có dữ liệu tô: ảnh trong panel vẽ theo màu + hiệu ứng đang chọn, không dùng ảnh dựng sẵn.
  function tintOf(id) {
    const f = path.join(assets.dir('graphics-preview'), id + '.tint'), v = tints.stamp(f);
    return v ? { tint: v, sheet: tints.sheet(f, ['i1', 'l1']) } : {};
  }
  function listGraphics() {
    const cat = graphics(), pv = cfg.assetsDir ? gfxPreview() : {};
    const out = { cats: cat.cats, team: !!library.team(), errors: [] };
    ['banner', 'button'].forEach(k => {
      if (!assets.exact(cat[k].mogrt)) out.errors.push('Thiếu file "' + cat[k].mogrt + '.mogrt", cài lại Crossianeer');
      out[k] = cat[k].items.map(i => {
        const m = pv[k + '-' + i.id];
        return Object.assign({}, i, m ? { thumb: true, frames: m.frames || 0, sprite: m.sprite || null } : {}, tintOf(k + '-' + i.id));
      });
    });
    out.mine = library.list().map(x => ({ id: x.id, name: x.name, kind: x.kind, shared: x.shared }));
    return out;
  }

  async function putGraphic(b) {
    const fail = (code, msg) => { const e = new Error(msg); e.code = code; throw e; };
    const cat = graphics(), o = b.options || {};
    const mine = b.kind === 'mine' ? library.get(b.id) : null;
    const item = mine || ((cat[b.kind] || {}).items || []).find(i => i.id === b.id);
    if (!item) fail(404, b.kind === 'mine' ? 'Banner này không còn trong thư viện' : 'Chọn một mẫu trước');
    const st = await jobs.push('status', {}, 30000);
    if (!st.sequence || !st.frame) fail(422, 'Chưa mở sequence nào');
    let job;
    if (mine) {
      const src = await library.forProject(mine, st.project, st.frame[0]);
      if (mine.kind === 'image') {
        const size = G.imageSize(fs.readFileSync(src));
        if (!size) fail(422, 'Không đọc được ảnh "' + mine.name + '"');
        job = Object.assign(G.imageJob(mine, o, st.frame, [size.w, size.h]), { path: src });
      } else {
        const def = await runners.mogrtDefinition(src);
        job = { kind: 'mogrt', name: mine.name.replace(/\.mogrt$/i, ''), side: '', fields: {}, path: src, stretch: Number(def.responsiveDesignVersion) > 0 };
      }
    } else {
      const file = assets.exact(cat[b.kind].mogrt);
      if (!file) fail(422, 'Thiếu file "' + cat[b.kind].mogrt + '.mogrt", cài lại Crossianeer');
      job = Object.assign((b.kind === 'banner' ? G.bannerJob : G.buttonJob)(item, o, st.frame), { path: file, stretch: b.kind === 'banner' });
    }
    job.fields = cepValues(job.fields);
    job.sequence = b.sequence || st.sequence;
    job.span = ['all', 'playhead', 'last'].includes(b.span) ? b.span : 'all';
    if (Array.isArray(b.range) && b.range.every(Number.isFinite)) job.range = b.range;
    return jobs.push(b.edit ? 'graphicEdit' : 'graphic', job, 300000);
  }

  const routes = {
    'GET /graphics': async () => listGraphics(),
    'POST /graphics/add': async b => Object.assign(library.add(b.paths), { mine: listGraphics().mine }),
    'POST /graphics/remove': async b => { try { return library.remove(b.id); } catch (e) { e.code = 422; throw e; } },
    'POST /graphics/put': async b => putGraphic(b),
    'POST /color/pick': async () => ({ hex: await runners.pickColor() }),

    'GET /health': async () => ({ ok: true, version: VERSION, cep: jobs.alive(), whisper: runners.whisperReady(), ai: !!(runners.claudeReady && runners.claudeReady()), busy: runners.busy(), update: up.state(), mogrtDir: mogrtDir() || (assets.mogrt(cfg.mogrtFamily) ? assets.dir('mogrt') : null) }),
    'POST /update': async () => {
      if (runners.busy() || (jobs.busy && jobs.busy())) { const e = new Error('Crossianeer đang làm dở một việc, đợi xong rồi bấm lại'); e.code = 409; throw e; }
      return up.start();
    },
    'GET /session': async () => ({ token: cfg.token }),
    'GET /config': async () => ({ mogrtDir: mogrtDir(), teamDir: library.root(), mogrtFamily: cfg.mogrtFamily, presetDirs: cfg.presetDirs, model: cfg.model }),
    'POST /config': async b => { saveConfig(cfg, b.mogrtDir === undefined ? b : Object.assign({}, b, { mogrtDir: cleanDir(b.mogrtDir, library.root()) })); return { ok: true }; },
    'POST /cancel': async () => ({ stopped: runners.cancel() }),

    'POST /captions': async b => {
      const t0 = Date.now();
      // File phụ đề có sẵn: giữ giờ + chữ của file, không nghe lại.
      if (b.subs) {
        const subs = srt.parseSubs(b.subs);
        if (!subs.length) { const e = new Error('File phụ đề không có dòng nào đọc được — cần file .srt hoặc .vtt có timecode dạng 00:00:01,000 --> 00:00:02,500'); e.code = 422; throw e; }
        const fps = (b.layout || {}).fps || 30;
        if (b.cuts && b.cuts.length) {
          const sn = snapCues(subs, b.cuts, 0.35, fps);
          subs.forEach((c, i) => { c.start = sn[i].start; c.end = sn[i].end; });
        }
        return Object.assign(srt.subsCaptions(subs, { highlight: b.highlight, fps }), { ms: Date.now() - t0 });
      }
      const audio = await runners.buildAudio(b.clips);
      const tr = await runners.transcribe(audio.wav, audio.key, { lang: b.lang, prompt: b.prompt });
      wordsCache.set(tr.wordsKey, tr.words);
      const r = buildCaptions(Object.assign({}, b, { words: tr.words, lang: b.lang === 'auto' ? (tr.language || 'en') : b.lang }));
      return Object.assign(r, { wordsKey: tr.wordsKey, language: tr.language, ms: Date.now() - t0 }, b.srt ? { srt: srt.toSrt(r.cues) } : {});
    },
    'POST /recompute': async b => {
      const words = wordsCache.get(b.wordsKey);
      if (!words) { const e = new Error('Transcript cũ không còn trong bộ nhớ — bấm Tạo caption lại'); e.code = 410; throw e; }
      return Object.assign(buildCaptions(Object.assign({}, b, { words })), { wordsKey: b.wordsKey });
    },

    // Ngắt script thành dòng caption. ai=true: Claude chọn chỗ ngắt (chữ vẫn lấy từ script gốc); lỗi / lệch → theo luật.
    'POST /split': async b => {
      const script = String(b.script || '');
      const maxChars = Math.max(12, Math.min(80, Number(b.maxChars) || 32));
      if (!script.trim()) { const e = new Error('Chưa có script để ngắt'); e.code = 400; throw e; }
      if (b.ai === false) return { lines: linebreak.ruleLines(script, { maxChars }), by: 'rules' };
      if (!runners.claudeReady()) return { lines: linebreak.ruleLines(script, { maxChars }), by: 'rules', note: 'Máy này chưa có Claude CLI — đã ngắt theo quy tắc có sẵn' };
      const t0 = Date.now();
      try {
        const out = await runners.askClaude(linebreak.prompt(script, { maxChars }), 120000);
        const r = linebreak.fromAI(script, out, { maxChars });
        if (!r.ok) return { lines: r.lines, by: 'rules', note: 'AI đổi chữ của script quá nhiều — đã ngắt theo quy tắc có sẵn', ms: Date.now() - t0 };
        return { lines: r.lines, by: 'ai', ms: Date.now() - t0 };
      } catch (e) {
        return { lines: linebreak.ruleLines(script, { maxChars }), by: 'rules', note: e.message + ' — đã ngắt theo quy tắc có sẵn', ms: Date.now() - t0 };
      }
    },

    'POST /styles/save': async b => saveStyle(b),
    'POST /styles/rename': async b => mine.rename(b.id, b.name),
    'POST /styles/remove': async b => mine.remove(b.id),
    'GET /presets': async () => ({ presets: await loadPresets() }),
    'POST /mogrt/apply': async b => {
      if (!CEP_OPS.has(b.op)) { const e = new Error('Lệnh không hỗ trợ: ' + b.op); e.code = 400; throw e; }
      const args = Object.assign({}, b.args || {});
      if (b.op === 'replace') return replaceCaptions(b, args);
      if (b.op === 'add') return addStyle(b, args);
      // Tab Sửa chữ: đọc caption trên timeline thành từng dòng; ghi lại những dòng đã sửa.
      if (b.op === 'list') { const r = await jobs.push('captions', { scope: 'all' }, 120000); return { sequence: r.sequence, rows: groupCaptions(r.clips), other: r.other || 0 }; }
      if (b.op === 'edit') {
        const plans = (args.edits || []).map(e => ({ row: e.row, items: planEdit(e.row, e.text) })).filter(p => p.items.length), items = plans.flatMap(p => p.items);
        if (!items.length) { const e = new Error('Chưa có dòng nào để ghi'); e.code = 400; throw e; }
        const r = await jobs.push('update', { sequence: args.sequence, items }, b.timeoutMs || 600000);
        return r.failed || r.notFound ? r : Object.assign({}, r, { rows: plans.map(p => editedRow(p.row, p.items)) });   // rows: các dòng sau khi ghi
      }
      // Chỉ tô gradient cho clip đang chọn, mọi thứ khác của clip giữ nguyên.
      if (b.op === 'paint') {
        const f = CL.fields(args.colors);
        if (!Object.keys(f).length) { const e = new Error('Chưa chọn gradient nào'); e.code = 400; throw e; }
        return jobs.push('applyStyle', { scope: 'selected', params: cepValues(f), boxOn: !!f['Box Gradient'] }, b.timeoutMs || 600000);
      }
      if (b.op === 'applyStyle') args.params = anim.styleOnly(args.params);
      // Sửa chữ chỉ cần tên ô chữ (helper có sẵn mặc định): caption tạo bằng kiểu đã bỏ khỏi thư viện vẫn sửa được.
      const p = b.presetId ? withColors((await loadPresets()).find(x => x.id === b.presetId), b.colors) : null;
      if (b.presetId && (p || b.op !== 'update')) {
        if (!p) { const e = new Error('Không có preset ' + b.presetId); e.code = 404; throw e; }
        if (!p.ok) { const e = new Error('Preset "' + p.name + '" chưa dùng được: ' + p.errors.join('; ')); e.code = 422; throw e; }
        Object.assign(args, { mogrtPath: p.mogrtPath, params: cepValues(p.values), textField: p.textField,
          startParam: (p.highlight || {}).startParam || 'Selection Start', rangeParam: (p.highlight || {}).rangeParam || 'Selection Range',
          pos: (p.layout || {}).position || null, font: p.font || null });
        // Đặt caption: file .mogrt của Style (đúng hiệu ứng đang chọn). File đã mang sẵn giá trị của Style → chỉ ghi ô người dùng chỉnh khác đi.
        if (b.op === 'place') {
          const { a, file } = pickFile(p, b.animId), ps = listParams(await runners.mogrtDefinition(file)), names = ps.map(x => x.name);
          let clips = args.clips || [];
          if (!names.includes('Auto Karaoke')) clips = expandAuto(clips);   // file không tự chạy karaoke → mỗi từ một clip
          args.mogrtPath = file; args.params = cepValues(changed(ps, p.values));
          args.clips = anim.animFields(anim.modeFields(clips, p.values), names, animOpts(p, a));
        }
      }
      return jobs.push(b.op, args, b.timeoutMs || 600000);
    },
    'GET /cep/poll': async () => ({ job: await jobs.poll(15000) }),
    'POST /cep/result': async b => ({ ok: jobs.result(b) }),
  };
  const tints = createTints();
  const NEED_TOKEN = new Set(['POST /mogrt/apply', 'GET /cep/poll', 'POST /cep/result', 'POST /config', 'POST /graphics/add', 'POST /graphics/remove', 'POST /graphics/put', 'POST /color/pick', 'POST /update', 'POST /styles/save', 'POST /styles/rename', 'POST /styles/remove']);
  // Bộ cài sẽ tắt server này ở bước cuối → đang cập nhật thì không nhận việc mới, tránh đứt giữa chừng trên timeline.
  const HOLD = new Set(['POST /captions', 'POST /recompute', 'POST /split', 'POST /mogrt/apply', 'POST /graphics/add', 'POST /graphics/remove', 'POST /graphics/put', 'POST /color/pick', 'POST /styles/save', 'POST /styles/rename', 'POST /styles/remove']);

  return async function handler(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    const key = req.method + ' ' + url.pathname;
    // Trang web luôn gửi Origin http(s); panel UXP và Node của CEP thì không → chặn mọi trang web.
    const origin = String(req.headers.origin || '');
    if (/^https?:/i.test(origin)) return send(res, 403, { error: 'Không nhận request từ trang web' });
    if (key === 'GET /anims/frame' || key === 'GET /anims/sprite') {
      const pv = assets.animPreview(url.searchParams.get('id'));
      if (!pv) return send(res, 404, { error: 'Chưa có ảnh' });
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'max-age=86400' });
      return fs.createReadStream(key.endsWith('/sprite') ? pv.spriteFile : pv.posterFile).pipe(res);
    }
    if (key === 'GET /graphics/image') {
      // id có sẵn: "banner-…" / "button-…" (kèm ?sprite=1) ; id của thư viện: "u…"
      const id = String(url.searchParams.get('id') || ''), sprite = url.searchParams.get('sprite') === '1';
      let file = null;
      try {
        if (/^u[0-9a-f]{12}$/.test(id)) file = await library.thumb(id);
        else if (/^(banner|button)-[a-z0-9-]+$/.test(id) && cfg.assetsDir) file = path.join(assets.dir('graphics-preview'), id + (sprite ? '.sprite.jpg' : '.jpg'));
      } catch (e) { file = null; }
      if (!file || !fs.existsSync(file)) return send(res, 404, { error: 'Chưa có ảnh' });
      res.writeHead(200, { 'Content-Type': /png$/i.test(file) ? 'image/png' : 'image/jpeg', 'Cache-Control': 'max-age=86400' });
      return fs.createReadStream(file).pipe(res);
    }
    // Ảnh mẫu tô theo màu đang chọn trong panel (engine/tint.js). s=1: cả lưới khung hình cho lúc rê chuột.
    if (key === 'GET /presets/tint' || key === 'GET /graphics/tint') {
      const q = k => url.searchParams.get(k), sprite = q('s') === '1';
      let img = null;
      try {
        if (key === 'GET /presets/tint') {
          const f = path.basename(q('f') || '');
          if ((cfg.presetDirs || []).includes(q('dir')) && /\.tint$/.test(f)) img = tints.text(path.join(q('dir'), f), tints.pair(q('hl')), tints.pair(q('box')), sprite);
        } else if (/^button-[a-z0-9-]+$/.test(q('id') || '')) {
          const it = graphics().button.items.find(x => 'button-' + x.id === q('id')), c = tints.pair(q('c')), fx = /^([1-9])-([1-4])$/.exec(q('fx') || '');
          if (it && c) img = tints.button(path.join(assets.dir('graphics-preview'), q('id') + '.tint'), c, G.buttonText(it, { color: '#' + q('c').split('-')[0], color2: '#' + q('c').split('-')[1] }), [G.hueDelta(c[0], -40), G.hueDelta(c[1], 40)], fx && fx.slice(1));
        }
      } catch (e) { img = null; }
      if (!img) return send(res, 404, { error: 'Không có ảnh' });
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400' });
      return res.end(img);
    }
    if (key === 'GET /presets/thumb') {
      const dir = url.searchParams.get('dir'), f = path.basename(url.searchParams.get('f') || '');
      if (!(cfg.presetDirs || []).includes(dir) || !/\.(png|jpe?g|gif|webp)$/i.test(f)) return send(res, 404, { error: 'Không có ảnh' });
      const file = path.join(dir, f);
      if (!fs.existsSync(file)) return send(res, 404, { error: 'Không có ảnh' });
      res.writeHead(200, { 'Content-Type': /png$/i.test(f) ? 'image/png' : /gif$/i.test(f) ? 'image/gif' : /webp$/i.test(f) ? 'image/webp' : 'image/jpeg' });
      return fs.createReadStream(file).pipe(res);
    }
    const fn = routes[key];
    if (!fn) return send(res, 404, { error: 'Không có route ' + key });
    if (NEED_TOKEN.has(key) && req.headers['x-crossianeer-token'] !== cfg.token) return send(res, 401, { error: 'Sai token' });
    if (HOLD.has(key) && up.running()) return send(res, 409, { error: 'Đang cập nhật Crossianeer, đợi xong rồi làm tiếp' });
    try {
      const body = req.method === 'POST' ? await readBody(req) : {};
      send(res, 200, await fn(body, url));
    } catch (e) {
      send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message });
    }
  };
}

module.exports = { createApp };
