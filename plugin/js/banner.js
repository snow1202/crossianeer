// plugin/js/banner.js — tab Banner: thư viện banner / button, thêm banner của người dùng, đặt và sửa trên timeline.
/* global CX, CXUI, CXPicker, TL, localStorage */
(function () {
  'use strict';
  var U = CXUI, S = U.S, esc = U.esc, toast = U.toast, dis = U.dis;
  var R = window.CXROOT;
  var $ = function (id) { return document.getElementById(id); };
  var COLORS = ['#e8252a', '#ff7a18', '#ffc400', '#2ea02c', '#1e6fe0', '#7c4dff', '#ff4fa3', '#111111', '#ffffff'];
  var INTRO = ['Không', 'Pop Elastic', 'Slide Up Bounce', 'Drop & Squash', 'Stretch Reveal', '3D Flip', 'Stamp + Shake', 'Wipe Reveal', 'Zoom Burst'];
  var IDLE = ['Không', 'Breathing', 'Arrow Nudge', 'Sparkles'];
  var SEG = {
    banner: { pos: [['top', 'Trên'], ['bottom', 'Dưới']], span: [['all', 'Cả video', 'Từ đầu tới hết hình trên V1.'], ['playhead', 'Từ playhead', 'Từ chỗ playhead tới hết hình trên V1.']] },
    button: { pos: [['center', 'Giữa'], ['bottom', 'Dưới']], span: [['playhead', 'Từ playhead', 'Từ chỗ playhead tới hết video. Kéo playhead tới đầu Endcard rồi bấm Đặt button.'], ['last', 'Clip cuối', 'Phủ đúng clip cuối cùng trên V1, thường là Endcard.']] },
  };
  // G.set: thiết lập nhớ riêng cho banner và button. G.id: mẫu đang chọn, dạng "banner:christmas-dark" / "mine:u123…".
  var G = { kind: 'banner', chip: 'all', data: null, id: { banner: 'banner:christmas-dark', button: 'button:shine-sweep' },
    set: { banner: { percent: '80', message: 'BUY MORE SAVE MORE', pos: 'top', span: 'all' },
      button: { text: 'SHOP NOW', color: '#e8252a', color2: '#ff7a18', intro: '2', idle: '2', cursor: 'hand', pos: 'bottom', span: 'playhead' } } };
  // Bản lưu trước 0.5.1 còn 4 mẫu button và hiệu ứng Pulse Ring đã bỏ → chuyển sang mẫu gần nhất, số thứ tự hiệu ứng lặp dồn lên.
  function upgrade() {
    var near = { solid: 'shine-sweep', 'rounded-rect': 'shine-sweep', 'neon-outline': 'shine-sweep', '3d-green': '3d-glossy' }, b = String(G.id.button).replace('button:', '');
    if (near[b]) G.id.button = 'button:' + near[b];
    G.set.button.idle = { 3: '2', 4: '3', 5: '4' }[G.set.button.idle] || G.set.button.idle;
  }
  try {
    var old = JSON.parse(localStorage.getItem('cx.gfx') || 'null');
    if (old) { G.kind = old.kind || G.kind; Object.assign(G.id, old.id); Object.assign(G.set.banner, old.set.banner); Object.assign(G.set.button, old.set.button); if (!old.v) upgrade(); }
  } catch (e) { /* bản lưu hỏng: dùng mặc định */ }
  if (!G.set.button.grad) G.set.button.grad = { c: ['#E8252A', '#FF7A18'], p: '' };
  function save() { localStorage.setItem('cx.gfx', JSON.stringify({ v: 2, kind: G.kind, id: G.id, set: G.set })); }

  // Màu đang chọn của một mẫu button: gradient (2 màu) và màu đơn nhớ riêng.
  function pair(x) { var s = G.set.button; return !x.colors ? ['#000000', '#000000'] : x.colors > 1 ? s.grad.c : [s.color, s.color]; }
  function still(x) { return x.tint ? CX.graphicTint(x, pair(x)) : CX.graphicImage(x.img); }
  function moving(x) { return x.tint ? { sheet: x.sheet, src: CX.graphicTint(x, pair(x), G.set.button.intro + '-' + G.set.button.idle) } : { sprite: x.sprite, frames: x.frames, src: CX.graphicImage(x.img, true) }; }
  function box(c) { return Array.prototype.find.call($('gfx-grid').querySelectorAll('.card'), function (y) { return y.getAttribute('data-k') === c.key; }); }
  // Đổi màu → tô lại ảnh các ô tại chỗ. Đổi hiệu ứng → ô đang chọn tự chạy thử hai vòng.
  function repaint() {
    U.stopPlay();
    all().forEach(function (x) { var c = x.tint && box(x), im = c && c.querySelector('.thumb img'); if (im) U.softImg(c.querySelector('.thumb'), im.getAttribute('style'), still(x)); });
    pv();
  }
  function pv() {
    var it = cur(), el = $('gfx-pv').querySelector('.thumb');
    if (!it || $('gfx-pv').classList.contains('hidden')) return;
    U.softImg(el, 'width:212px;height:48px;object-fit:contain', still(it));
  }
  function demo() { var it = cur(), c = it && ($('gfx-pv').classList.contains('hidden') ? box(it) : $('gfx-pv')); if (c && (it.sheet || it.sprite)) U.startPlay(c, moving(it), 2); }

  // ---------- thư viện ----------
  function all() {
    if (!G.data) return [];
    if (G.kind === 'button') return G.data.button.map(function (x) { return Object.assign({ key: 'button:' + x.id, src: 'button', img: 'button-' + x.id }, x); });
    return G.data.mine.map(function (x) { return Object.assign({}, x, { key: 'mine:' + x.id, src: 'mine', img: x.id, cat: 'mine', thumb: true }); })
      .concat(G.data.banner.map(function (x) { return Object.assign({ key: 'banner:' + x.id, src: 'banner', img: 'banner-' + x.id }, x); }));
  }
  function cur() { var l = all(); return l.find(function (x) { return x.key === G.id[G.kind]; }) || l.find(function (x) { return x.src !== 'mine'; }) || null; }

  function render() {
    U.stopPlay();
    var list = all(), it = cur(), btn = G.kind === 'button';
    Array.prototype.forEach.call($('gfx-kind').querySelectorAll('[role="button"]'), function (x) { x.classList.toggle('on', x.getAttribute('data-v') === G.kind); });
    $('gfx-drop').classList.toggle('hidden', btn);
    var chips = btn ? [] : [['all', 'Tất cả']].concat(((G.data || {}).cats || []).map(function (c) { return [c.id, c.label]; }), [['mine', 'Của team']]);
    $('gfx-chips').classList.toggle('hidden', btn);
    $('gfx-chips').innerHTML = chips.map(function (c) {
      var n = list.filter(function (x) { return c[0] === 'all' || x.cat === c[0]; }).length;
      return '<div role="button" tabindex="0" class="btn chip' + (G.chip === c[0] ? ' on' : '') + '" data-c="' + c[0] + '" data-tip="' + (c[0] === 'mine' ? 'Banner do bạn và team thêm vào.' : 'Lọc theo nhóm.') + '">' + c[1] + ' <span class="n">' + n + '</span></div>';
    }).join('');
    Array.prototype.forEach.call($('gfx-chips').querySelectorAll('.chip'), function (b) { b.onclick = function () { G.chip = b.getAttribute('data-c'); render(); }; });
    var show = btn || G.chip === 'all' ? list : list.filter(function (x) { return x.cat === G.chip; });
    $('gfx-grid').innerHTML = show.map(function (x) {
      return '<div class="card gfx' + (it && x.key === it.key ? ' on' : '') + '" data-k="' + esc(x.key) + '" data-tip="' + esc(x.name) + (x.src !== 'mine' ? '' : x.shared ? '. Trong thư viện chung của team' : '. Chỉ có trên máy này') + '"><div class="thumb gthumb">' + (x.thumb || x.tint ? '<img src="' + still(x) + '">' : '') + '</div><div class="name">' + esc(x.name) + '</div>' + (x.src === 'mine' ? '<div role="button" tabindex="0" class="gx" data-tip="Xoá banner này khỏi thư viện">✕</div>' : '') + '</div>';
    }).join('');
    Array.prototype.forEach.call($('gfx-grid').querySelectorAll('.card'), function (c) {
      var x = show.find(function (y) { return y.key === c.getAttribute('data-k'); });
      c.onclick = function () {
        G.id[G.kind] = x.key; save();
        // Đổi viền tại chỗ, không vẽ lại lưới: ảnh đang phát không bị ngắt.
        Array.prototype.forEach.call($('gfx-grid').querySelectorAll('.card'), function (y) { y.classList.toggle('on', y === c); });
        settings();
      };
      var gx = c.querySelector('.gx');
      if (gx) gx.addEventListener('click', function (e) { e.stopPropagation(); askDelete(x); });
      if (x.sprite || x.sheet) {
        c.addEventListener('mouseenter', function () { U.startPlay(c, moving(x)); });
        c.addEventListener('mouseleave', U.stopPlay);
      }
    });
    $('gfx-hint').textContent = !G.data ? (G.err || 'Đang đọc thư viện…') : G.data.errors.length ? G.data.errors[0] : !show.length ? 'Chưa có banner nào. Kéo file PNG vào khung phía trên để thêm.' : '';
    G.w = 0; fit(); settings();
  }
  // Bề rộng thẻ tính bằng JS: flex của UXP kéo giãn thẻ lẻ ở hàng cuối. Ảnh giữ đúng tỉ lệ 300 × 68 của ảnh dựng sẵn.
  // Panel thấp: thiết lập thu thành một dòng để nhường chỗ cho thư viện; mở ra thì tạm che thư viện.
  function fit() {
    if (!$('page-banner').classList.contains('on')) return;
    var short = R.querySelector('.center').getBoundingClientRect().height < 560, open = !short || !!G.open;
    $('gfx-more').classList.toggle('hidden', !short);
    R.querySelector('.gfx-set').classList.toggle('hidden', !open);
    R.querySelector('main').classList.toggle('hidden', short && open);
    // Thư viện bị che → hiện ảnh mẫu đang chọn ngay trên phần thiết lập để thấy màu và hiệu ứng vừa đổi.
    var H = R.querySelector('.center').getBoundingClientRect().height, wide = short && open && H > 300 && G.kind === 'button', was = $('gfx-pv').classList.contains('hidden');
    $('gfx-pv').classList.toggle('hidden', !wide); if (wide && was) pv();
    // Phần thiết lập tự cuộn khi thiếu chỗ: hai nút ở đáy luôn thấy, panel cao thì chừa ít nhất 200 px cho thư viện.
    var set = R.querySelector('.gfx-set'); set.style.maxHeight = Math.max(90, Math.floor(H - (short ? (wide ? 172 : 114) : 270))) + 'px';
    var w = Math.floor($('gfx-grid').getBoundingClientRect().width); if (!w || w === G.w) return;
    G.w = w;
    var cols = Math.max(2, Math.floor(w / 180)), cw = Math.floor((w - 8 * (cols - 1)) / cols) - 1, iw = cw - 4, ih = Math.round(iw * 68 / 300);
    Array.prototype.forEach.call($('gfx-grid').querySelectorAll('.card'), function (c, i) {
      c.style.width = cw + 'px'; c.style.marginRight = (i + 1) % cols ? '8px' : '0px';
      c.querySelector('.thumb').style.height = ih + 'px';
      var im = c.querySelector('img'); if (im) im.setAttribute('style', 'width:' + iw + 'px;height:' + ih + 'px;object-fit:contain');
    });
  }

  // ---------- thiết lập ----------
  function brief() {
    var it = cur(), s = G.set[G.kind], mine = it && it.src === 'mine', name = function (k) { var o = SEG[G.kind][k].find(function (x) { return x[0] === s[k]; }); return o ? o[1] : ''; };
    var bits = [G.kind === 'button' ? s.text : mine ? '' : s.percent + '% OFF', name('pos'), name('span')].filter(Boolean);
    $('gfx-more').innerHTML = '<span class="gm">' + (G.open ? 'Thiết lập' : esc(bits.join(' · '))) + '</span><span>' + (G.open ? '▾ Xong' : 'Sửa ▴') + '</span>';
  }
  $('gfx-more').addEventListener('click', function () { G.open = !G.open; brief(); fit(); });
  function row(id, on) { $('gr-' + id).classList.toggle('hidden', !on); }
  function segs(id, key) {
    var v = G.set[G.kind][key];
    $(id).innerHTML = SEG[G.kind][key].map(function (o) { return '<div role="button" tabindex="0" class="btn' + (o[0] === v ? ' on' : '') + '" data-v="' + o[0] + '"' + (o[2] ? ' data-tip="' + o[2] + '"' : '') + '>' + o[1] + '</div>'; }).join('');
    pickSeg(id, key);
  }
  function pickSeg(id, key) {
    var bs = $(id).querySelectorAll('[role="button"]');
    Array.prototype.forEach.call(bs, function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === G.set[G.kind][key]);
      b.onclick = function () { G.set[G.kind][key] = b.getAttribute('data-v'); save(); Array.prototype.forEach.call(bs, function (x) { x.classList.toggle('on', x === b); }); brief(); };
    });
  }
  // Màu đơn: 9 màu có sẵn + ô màu riêng (s.own, nhớ lại được sau khi thử màu có sẵn). Bấm ô màu riêng thì mở bảng chọn.
  function swatches() {
    var s = G.set.button, own = COLORS.indexOf(s.color) < 0; if (own) s.own = s.color;
    $('g-color').innerHTML = COLORS.map(function (h) { return '<div role="button" tabindex="0" class="sw' + (h === s.color ? ' on' : '') + '" data-h="' + h + '" data-tip="' + h + '" style="background:' + h + '"></div>'; }).join('') +
      '<div role="button" tabindex="0" class="sw own' + (own ? ' on' : '') + '" data-tip="Chọn màu bất kỳ, hoặc hút màu trong video."' + (s.own ? ' style="background:' + s.own + ';color:' + (CXPicker.light(s.own) ? '#111' : '#fff') + '"' : '') + '>' + (G.colorOpen ? '▴' : '▾') + '</div>';
    Array.prototype.forEach.call($('g-color').querySelectorAll('.sw'), function (b) {
      b.onclick = function () {
        var h = b.getAttribute('data-h');
        if (h) { setColor(h); return; }
        G.colorOpen = !G.colorOpen;
        if (G.colorOpen) { picker.sync(); if (s.own && s.own !== s.color) setColor(s.own); }
        settings(); fit();
        if (G.colorOpen) { var set = R.querySelector('.gfx-set'); set.scrollTop += $('gr-color').getBoundingClientRect().top - set.getBoundingClientRect().top - 6; }   // panel thấp: đưa bảng màu vào tầm nhìn
      };
    });
  }
  function setColor(h) { G.set.button.color = h; save(); swatches(); if (G.colorOpen) picker.sync(); repaint(); }
  // Đang kéo: chỉ tô lại nút đang chọn, tối đa 10 lần mỗi giây. Thả chuột mới tô cả thư viện.
  var liveAt = 0, liveT = null;
  function live(h) {
    G.set.button.color = h;
    var own = $('g-color').querySelector('.own'); if (own) { own.style.background = h; own.style.color = CXPicker.light(h) ? '#111' : '#fff'; }
    if (liveT) return;
    liveT = setTimeout(function () {
      liveT = null; liveAt = Date.now(); U.stopPlay();
      var it = cur(), c = it && it.tint && box(it), im = c && c.querySelector('.thumb img');
      if (im) U.softImg(c.querySelector('.thumb'), im.getAttribute('style'), still(it));
      pv();
    }, Math.max(0, 100 - (Date.now() - liveAt)));
  }
  var picker = CXPicker.create({ box: $('gc-box'), get: function () { return G.set.button.color; }, live: live, set: setColor,
    undo: function () { var s = G.set.button, c = s.color, own = s.own; return function () { s.own = own; setColor(c); }; },
    close: function () { G.colorOpen = false; settings(); fit(); } });
  // Gradient của button: cùng bảng màu với caption.
  function setGrad(v) { G.set.button.grad = v; save(); grad.mark(); gradBtn(); repaint(); }
  function gradBtn() {
    var g = G.set.button.grad;
    $('gb-open').innerHTML = '<span class="gdot" style="background:' + U.gradCss(g.c, 'box') + '"></span><span class="gtx">' + (g.p ? 'Đã chọn' : 'Màu gốc') + '</span><span class="spacer"></span><span>' + (G.gradOpen ? '▴' : '▾') + '</span>';
  }
  var grad = U.gradPicker({ chips: 'gb-chips', list: 'gb-list', ends: 'gb-ends', names: function () { return ['Bên trái', 'Bên phải']; }, get: function () { return G.set.button.grad; }, set: setGrad });
  $('gb-open').addEventListener('click', function () { G.gradOpen = !G.gradOpen; settings(); fit(); });
  $('gb-swap').addEventListener('click', function () { var g = G.set.button.grad; setGrad({ c: [g.c[1], g.c[0]], p: g.p }); });
  $('gb-off').addEventListener('click', function () { setGrad({ c: ['#E8252A', '#FF7A18'], p: '' }); });
  function settings() {
    var it = cur(), btn = G.kind === 'button', mine = !!it && it.src === 'mine', s = G.set[G.kind], n = it && it.colors !== undefined ? it.colors : 1;
    row('percent', !btn && !mine); row('message', !btn && !mine); row('text', btn); row('fx', btn); row('cursor', btn);
    row('color', btn && n === 1); row('grad', btn && n > 1); row('pos', !(mine && it.kind === 'mogrt'));
    var co = btn && n === 1 && !!G.colorOpen;
    $('gc-box').classList.toggle('hidden', !co); if (co) picker.sync(); else picker.reset();
    var go = btn && n > 1 && !!G.gradOpen;
    if (go && $('gb-box').classList.contains('hidden')) grad.render();
    $('gb-box').classList.toggle('hidden', !go);
    if (btn && n > 1) gradBtn();
    pv();
    if (btn) { $('g-text').value = s.text; swatches(); $('g-intro').value = s.intro; $('g-idle').value = s.idle; pickSeg('g-cursor', 'cursor'); }
    else { $('g-percent').value = s.percent; $('g-message').value = s.message; }
    segs('g-pos', 'pos'); segs('g-span', 'span');
    brief();
    if (!S.running) $('gfx-put').textContent = btn ? 'Đặt button' : 'Đặt banner';
    dis($('gfx-put'), S.running || !it); dis($('gfx-edit'), S.running || !it);
  }
  function fill(id, list) { $(id).innerHTML = list.map(function (x, i) { return '<option value="' + (i + 1) + '">' + esc(x) + '</option>'; }).join(''); }
  fill('g-intro', INTRO); fill('g-idle', IDLE);
  [['g-percent', 'banner', 'percent'], ['g-message', 'banner', 'message'], ['g-text', 'button', 'text']].forEach(function (f) {
    $(f[0]).addEventListener('input', function () { G.set[f[1]][f[2]] = $(f[0]).value; save(); });
  });
  ['intro', 'idle'].forEach(function (k) { $('g-' + k).addEventListener('change', function () { G.set.button[k] = String($('g-' + k).value); save(); demo(); }); });
  Array.prototype.forEach.call($('gfx-kind').querySelectorAll('[role="button"]'), function (b) {
    b.addEventListener('click', function () { if (G.kind === b.getAttribute('data-v')) return; G.kind = b.getAttribute('data-v'); save(); R.querySelector('main').scrollTop = 0; render(); });
  });

  async function load() {
    try { G.data = await CX.graphics(); G.err = ''; } catch (e) { G.data = null; G.err = e.message; window.CXUI.S.linked = false; }
    if ($('page-banner').classList.contains('on')) render();
  }

  // ---------- đặt / sửa trên timeline ----------
  async function put(edit) {
    var it = cur(), btn = G.kind === 'button', what = btn ? 'button' : 'banner', b = edit ? $('gfx-edit') : $('gfx-put');
    if (!it || S.running || U.isDis(b)) return;
    S.running = true; dis($('gfx-put'), true); dis($('gfx-edit'), true); b.textContent = edit ? 'Đang đổi…' : 'Đang đặt…';
    try {
      var r = await CX.putGraphic({ kind: it.src, id: it.id, options: btn ? Object.assign({}, G.set.button, { color: pair(it)[0], color2: pair(it)[1] }) : G.set.banner, span: G.set[G.kind].span, edit: !!edit });
      var bad = (r.errors || []).length;
      if (edit) toast(bad ? 'Đổi chưa trọn vẹn: ' + r.errors[0] : 'Đã đổi ' + r.changed + ' clip sang "' + it.name + '"', !!bad);
      else toast(bad ? 'Đã đặt lên ' + r.track + ' nhưng có lỗi: ' + r.errors[0] : 'Đã đặt ' + what + ' lên ' + r.track + (r.replaced ? ', thay ' + what + ' cũ ở cùng chỗ' : '') + (btn && r.clips > 1 ? '. Đoạn này dài hơn 10 giây nên nối ' + r.clips + ' clip' : ''), !!bad);
    } catch (e) { toast(e.message, true); }
    S.running = false; $('gfx-edit').textContent = 'Áp cho clip đang chọn'; settings();
  }
  $('gfx-put').addEventListener('click', function () { put(false); });
  $('gfx-edit').addEventListener('click', function () { put(true); });

  // ---------- thêm banner của người dùng ----------
  async function add(paths) {
    if (!paths.length) return;
    toast('Đang thêm ' + paths.length + ' file…');
    try {
      var r = await CX.addBanner(paths), ok = r.added, last = ok[ok.length - 1];
      G.data = G.data || await CX.graphics(); G.data.mine = r.mine;
      if (last) { var m = r.mine.find(function (x) { return x.name === last.name; }); if (m) G.id.banner = 'mine:' + m.id; if (G.chip !== 'all') G.chip = 'mine'; save(); }
      render();
      toast((ok.length ? 'Đã thêm ' + ok.length + ' banner' + (last.shared ? ' vào thư viện chung của team' : ' (chỉ trên máy này, chưa thấy Google Drive của team)') : '') +
        (r.failed.length ? (ok.length ? '. ' : '') + 'Không thêm được "' + r.failed[0].name + '": ' + r.failed[0].error : ''), !!r.failed.length);
    } catch (e) { toast(e.message, true); }
  }
  async function fromProject() {
    try {
      var r = await TL.projectFiles();
      if (!r.paths.length) { toast(r.count ? 'Mục đang chọn trong Project không phải file ảnh. MOGRT đã nằm trong project thì kéo file .mogrt gốc từ Finder.' : 'Chọn file banner trong Project panel trước, rồi bấm lại hoặc kéo vào đây', true); return; }
      await add(r.paths);
    } catch (e) { toast('Không đọc được Project panel: ' + e.message, true); }
  }
  $('gfx-from-project').addEventListener('click', fromProject);
  $('gfx-from-disk').addEventListener('click', async function () {
    if (U.isDis($('gfx-from-disk'))) return;
    dis($('gfx-from-disk'), true); toast('Đang mở hộp chọn file… (nếu không thấy, nó có thể nằm sau cửa sổ khác)');
    try {
      var fs = await require('uxp').storage.localFileSystem.getFileForOpening({ types: ['png', 'jpg', 'jpeg', 'mogrt'], allowMultiple: true });
      $('toast').className = 'toast hidden';
      fs = fs ? (Array.isArray(fs) ? fs : [fs]) : [];
      await add(fs.map(function (f) { return f.nativePath; }).filter(Boolean));
    } catch (e) { toast('Không mở được file: ' + e.message, true); } finally { dis($('gfx-from-disk'), false); }
  });
  // Thả file: từ Finder thì có danh sách file; từ Project panel thì Premiere không cho biết thả cái gì, nhưng mục đang kéo chính là mục đang chọn.
  function pathsOf(e) {
    var out = [], dt = e.dataTransfer;
    try { Array.prototype.forEach.call((dt && dt.files) || [], function (f) { var p = f.nativePath || f.path; if (p) out.push(p); }); } catch (x) { /* không có danh sách file */ }
    if (!out.length) { try { String(dt.getData('text/uri-list') || '').split(/\r?\n/).forEach(function (u) { if (/^file:\/\//.test(u)) out.push(decodeURIComponent(u.replace(/^file:\/\/[^/]*/, ''))); }); } catch (x) { /* không có */ } }
    return out;
  }
  function on() { return $('page-banner').classList.contains('on') && G.kind === 'banner'; }
  function over(e) { if (!on()) return; e.preventDefault(); $('gfx-drop').classList.add('over'); }
  R.addEventListener('dragenter', over);
  R.addEventListener('dragover', over);
  R.addEventListener('dragleave', function (e) { if (!e.relatedTarget) $('gfx-drop').classList.remove('over'); });
  R.addEventListener('drop', function (e) {
    if (!on()) return;
    e.preventDefault(); $('gfx-drop').classList.remove('over');
    var p = pathsOf(e); G.lastDrop = { files: p.length, types: (e.dataTransfer && e.dataTransfer.types) || null };
    if (p.length) add(p); else fromProject();
  });
  function askDelete(it) {
    if (!it || it.src !== 'mine') return;
    U.dialog('Xoá banner', '<p>Xoá "' + esc(U.soft(it.name)) + '" khỏi thư viện' + (it.shared ? ' chung? Cả team sẽ không còn thấy file này.' : '?') + ' Banner đã đặt trên timeline không bị ảnh hưởng.</p>', async function () {
      await CX.removeBanner(it.id); if (G.id.banner === it.key) G.id.banner = 'banner:christmas-dark'; save(); await load(); toast('Đã xoá "' + it.name + '"');
    }, 'Xoá');
  }

  window.CXBanner = { G: G, show: function (still) { render(); if (!still || !G.data) load(); }, retry: function () { if (!G.data && $('page-banner').classList.contains('on')) load(); }, fit: fit, render: render, add: add, fromProject: fromProject };
}());
