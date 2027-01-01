// plugin/js/main.js — giao diện panel Crossianeer.
/* global CX, TL, localStorage */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  // Khung của Crossianeer: chính là <body> khi chạy riêng, hoặc một khối nằm trong plugin khác (scripts/embed.mjs).
  // Mọi truy vấn và sự kiện đi qua R, không bao giờ chạm phần còn lại của trang.
  var R = window.CXROOT = $('cx') || document.body;
  // Nhúng: plugin chủ đặt CXActive = false khi đang ở tab khác → nghỉ mọi vòng lặp nền. (Đo kích thước không được: UXP vẫn trả
  // kích thước cũ cho phần tử đã ẩn.)
  function live() { return window.CXActive !== false; }
  var S = {
    mode: 'script', highlight: 'keyword', hlWant: 'keyword', hlFell: false, edit: null, drafts: {}, colors: {}, gradTo: 'hl', gradOpen: false, parOpen: false, breakAt: 'sentence', tl: null, presets: [], presetId: localStorage.getItem('cx.preset') || '',
    chip: 'all', lib: 'style', animId: localStorage.getItem('cx.anim') || '', copied: null, running: false, last: null,
  };

  // ---------- tiện ích ----------
  function toast(msg, err) {
    var t = $('toast'); t.textContent = soft(msg); t.style.width = Math.max(120, $('app').getBoundingClientRect().width - 24) + 'px'; t.className = 'toast' + (err ? ' err' : '');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast hidden'; }, err ? 7000 : 3500);
  }
  function fmt(t) { var m = Math.floor(t / 60), s = (t - m * 60).toFixed(1); return m + ':' + (s < 10 ? '0' : '') + s; }
  // UXP không ngắt từ dài (link, mã…) → chèn điểm ngắt vô hình (U+200B) mỗi 12 ký tự trong chuỗi ≥ 20 ký tự liền.
  function soft(s) { return String(s).replace(/\S{20,}/g, function (w) { return w.replace(/(.{12})/g, '$1\u200b'); }); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // Nút là <div role="button"> (UXP vẽ <button> theo kiểu riêng, bỏ qua CSS) — tắt / bật bằng aria-disabled.
  function dis(el, v) { if (v) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled'); }
  function isDis(el) { return el.getAttribute('aria-disabled') === 'true'; }
  // Nút tắt thì chặn click; Enter / Space trên nút đang focus = click.
  R.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[role="button"]') : null;
    if (b && isDis(b)) { e.stopPropagation(); e.preventDefault(); }
  }, true);
  R.addEventListener('keydown', function (e) {
    var b = e.target;
    if (b && b.getAttribute && b.getAttribute('role') === 'button' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!isDis(b)) b.click(); }
  });
  // UXP không tự chọn option đầu của <select> (selectedIndex = -1, ô trống) → chọn hộ.
  function fixSelects() {
    Array.prototype.forEach.call(R.querySelectorAll('select'), function (sel) {
      if (sel.selectedIndex < 0 && sel.options && sel.options.length) {
        var pick = 0; for (var i = 0; i < sel.options.length; i++) if (sel.options[i].hasAttribute('selected')) pick = i;
        sel.selectedIndex = pick;
      }
    });
  }
  setTimeout(fixSelects, 0);
  function seg(id, key, onChange) {
    Array.prototype.forEach.call($(id).querySelectorAll('[role="button"]'), function (b) {
      b.addEventListener('click', function () {
        if (isDis(b)) return;
        var why = b.getAttribute('data-why'); if (why) { toast(why, true); return; }
        Array.prototype.forEach.call($(id).querySelectorAll('[role="button"]'), function (x) { x.classList.toggle('on', x === b); });
        S[key] = b.getAttribute('data-v');
        if (onChange) onChange();
        summary();
      });
    });
  }
  // Đổi giá trị một nhóm nút từ code (như người dùng vừa bấm).
  function setSeg(id, v) {
    S[id] = v;
    Array.prototype.forEach.call($(id).querySelectorAll('[role="button"]'), function (x) { x.classList.toggle('on', x.getAttribute('data-v') === v); });
  }
  // ---------- gradient đè lên kiểu chữ ----------
  // S.colors[id kiểu] = { hl: {c:[màu 1, màu 2], p: id dải}, box: {...}, over: {ô: giá trị} } — mỗi Style nhớ màu và thông số riêng của nó.
  function colorsOf(id) {
    var x = S.colors[id] || {}, o = {}, g = (S.presets.find(function (p) { return p.id === id; }) || {}).grad || {};
    if (x.hl && g.hl) o.hl = x.hl.c; if (x.box && g.box) o.box = x.box.c; if (x.over) o.over = x.over;
    return o.hl || o.box || o.over ? o : null;
  }
  function valuesOf(p) { return CL.use(p.values, colorsOf(p.id)); }
  function gradCss(c, to) { return 'linear-gradient(' + (to === 'box' ? '90deg' : '180deg') + ',' + c[0] + ',' + c[1] + ')'; }

  // ---------- Highlight đi theo kiểu chữ ----------
  // hlWant = chế độ người dùng tự bấm; hlFell = đang tạm về Không vì kiểu hiện tại không tô được theo chế độ đó.
  var HL_NAME = { none: 'Không', keyword: 'Keyword', karaoke: 'Karaoke' };
  // fresh: vừa đổi kiểu chữ (chọn lại chế độ hợp nhất); không thì chỉ đổi khi chế độ đang chọn hết tác dụng. Trả về true nếu có đổi.
  function syncHighlight(fresh) {
    var p = preset(); if (!p) return false;
    var a = animOf(S.animId), pop = !!(a && a.pop), v = valuesOf(p), fx = HL.fixed(p), m = HL.modes(v, pop, fx), old = S.highlight, l = HL.look(v);
    if (fresh || S.hlFell || !m[old]) setSeg('highlight', HL.choose(Object.assign({}, p, { values: v }), pop, S.hlWant));
    S.hlFell = S.highlight === 'none' && S.hlWant !== 'none';
    var plain = 'Kiểu "' + p.name + '" cho mọi từ trông giống nhau', why = {
      keyword: plain + ' nên keyword không nổi bật lên. ' + (l.read ? 'Kiểu này hợp với Karaoke.' : 'Muốn highlight từng từ thì chọn kiểu chữ khác.'),
      karaoke: plain + ' nên Karaoke không thấy gì. Chọn animation Word Pop để từng từ pop lên theo giọng đọc, hoặc chọn kiểu chữ khác.' };
    if (fx) why.keyword = why.karaoke = 'Kiểu "' + p.name + '" luôn nhấn từ đầu tiên, không chạy highlight theo từ. Muốn highlight từng từ thì chọn kiểu chữ khác.';
    Array.prototype.forEach.call($('highlight').querySelectorAll('[role="button"]'), function (b) {
      var v = b.getAttribute('data-v'), tip = b.getAttribute('data-tip0') || b.getAttribute('data-tip');
      b.setAttribute('data-tip0', tip); b.setAttribute('data-tip', m[v] ? tip : why[v]);
      if (m[v]) b.removeAttribute('data-why'); else b.setAttribute('data-why', why[v]);
      b.classList.toggle('off', !m[v]);   // không dùng aria-disabled: UXP không phát click cho nút đó → bấm vào im lặng, không hiện được lý do
    });
    return S.highlight !== old;
  }
  function preset() { return S.presets.find(function (p) { return p.id === S.presetId; }) || S.presets.find(function (p) { return p.ok; }) || null; }
  function hex(rgba) { return rgba ? 'rgb(' + rgba.slice(0, 3).map(function (x) { return Math.round(x * 255); }).join(',') + ')' : '#fff'; }
  // UXP bỏ qua luật CSS kiểu ".card.style .thumb img" khi lưới vẽ lại lúc tab đang mở → cỡ ảnh đặt thẳng trên thẻ img.
  var TW = 134, TH = 64, THUMB_IMG = 'position:absolute;left:50%;top:4px;width:' + TW + 'px;height:' + TH + 'px;margin-left:-' + TW / 2 + 'px';
  // Đổi ảnh không nháy: ảnh mới tải xong mới thay ảnh cũ (đổi src trực tiếp làm UXP nháy trắng).
  function softImg(el, style, src) {
    var olds = Array.prototype.slice.call(el.querySelectorAll('img'));
    if (el.cxSrc === src && olds.length) return;
    el.cxSrc = src;
    if (!olds.length) { el.innerHTML = '<img style="' + style + '" src="' + src + '">'; return; }
    var im = document.createElement('img'), done = false;
    function finish(ok) {
      if (done) return; done = true;
      if (!ok || el.cxSrc !== src) { if (im.parentNode) im.parentNode.removeChild(im); return; }
      im.style.visibility = 'visible';
      olds.forEach(function (o) { if (o.parentNode) o.parentNode.removeChild(o); });
    }
    im.setAttribute('style', style + ';visibility:hidden');
    im.onload = function () { finish(true); }; im.onerror = function () { finish(false); };
    im.src = src; el.appendChild(im);
  }
  // Ảnh mẫu của kiểu chữ. own: tô theo gradient người dùng chọn (chỉ mục 2 của Tạo caption); không thì màu gốc p.hl.
  // '' nếu kiểu không có dữ liệu tô.
  function tintOf(p) {
    var c = colorsOf(p.id) || {}, ov = c.over || {}, v = c.over && valuesOf(p), has = function (l) { return l.some(function (k) { return k in ov; }); }, h = CXParams.toHex;
    return {
      hl: c.hl || (v && has(['Highlight Color', 'Base Color', 'Gradient Start', 'Gradient End']) ? (v['Enable Gradient'] ? [h(v['Gradient Start']), h(v['Gradient End'])] : [h(v['Highlight Color']), h(v['Highlight Color'])]) : null),
      // Kiểu có Accent Color (không có gradient): lớp 1 của ảnh là box, lớp 2 là accent.
      box: c.box || (v && v['Accent Color'] && has(['Box Color', 'Accent Color']) ? [h(v['Box Color'] || v['Accent Color']), h(v['Accent Color'])] : null) || (v && has(['Box Color', 'Box Color 2']) ? [h(v['Box Color']), h(v['Box Gradient'] ? v['Box Color 2'] : v['Box Color'])] : null) };
  }
  function tintSrc(p, sprite, own) {
    if (!p || !p.tintUrl) return '';
    var c = own ? tintOf(p) : {}, two = function (x) { return x.join('-').replace(/#/g, ''); };
    return CX.BASE + p.tintUrl + '&hl=' + two(c.hl || p.hl) + (c.box || p.box ? '&box=' + two(c.box || p.box) : '') + (sprite ? '&s=1' : '');
  }
  function swatch(p, el, own) {
    var v = (p && p.values) || {};
    el.classList.toggle('has-thumb', !!(p && p.thumbUrl));
    if (p && p.thumbUrl) { softImg(el, THUMB_IMG, tintSrc(p, false, own) || CX.BASE + p.thumbUrl); return; }
    el.cxSrc = '';
    el.innerHTML = '<span style="color:' + hex(v['Base Color']) + '">Aa </span><span style="color:' + hex(v['Highlight Color'] || v['Gradient Start']) + '">Bb</span>';
  }

  // ---------- tooltip ----------
  (function tips() {
    var tip = $('tip'), timer = null, life = null;
    R.addEventListener('mouseover', function (e) {
      var el = e.target.closest ? e.target.closest('[data-tip]') : null;
      clearTimeout(timer);
      if (!el) { tip.className = 'tip hidden'; return; }
      timer = setTimeout(function () {
        tip.textContent = soft(el.getAttribute('data-tip'));
        tip.className = 'tip';
        clearTimeout(life); life = setTimeout(hide, 8000);
        // UXP không có window.innerWidth/innerHeight → lấy khung của #app.
        // Ô nhập (input/select/textarea) của UXP là control native, luôn vẽ ĐÈ lên HTML → tooltip phải né chúng:
        // thử dưới phần tử, rồi trên; vướng cả hai thì hiện ở dải dưới cùng panel (không có ô nhập).
        var r = el.getBoundingClientRect(), box = $('app').getBoundingClientRect();
        var tw = Math.min(240, box.width - 12);
        tip.style.width = tw + 'px';
        var left = Math.max(box.left + 6, Math.min(r.left, box.right - tw - 6));
        tip.style.left = left + 'px'; tip.style.top = '0px';
        var th = tip.getBoundingClientRect().height || 60;
        var natives = [];
        Array.prototype.forEach.call(R.querySelectorAll('input, select, textarea'), function (n) {
          if (n === el || !visible(n)) return;
          var q = n.getBoundingClientRect(); if (q.width > 0 && q.height > 0) natives.push(q);
        });
        function clear(top, l, w) {
          if (top < box.top + 2 || top + th > box.bottom - 2) return false;
          return !natives.some(function (q) { return q.left < l + w && q.right > l && q.top < top + th && q.bottom > top; });
        }
        var below = r.bottom + 6, above = r.top - th - 6, foot = $('app').querySelector('footer').getBoundingClientRect().top;
        var top = clear(below, left, tw) ? below : clear(above, left, tw) ? above : null;
        // Dưới/trên đều vướng ô nhập → thử đặt sang trái rồi phải, ngang hàng phần tử.
        if (top === null) {
          [['l', r.left - box.left - 12], ['r', box.right - r.right - 12]].some(function (sd) {
            if (sd[1] < 130) return false;
            var w = Math.min(240, sd[1]);
            tip.style.width = w + 'px';
            var h = tip.getBoundingClientRect().height || th, t = r.top + r.height / 2 - h / 2;
            var l = sd[0] === 'l' ? r.left - 6 - w : r.right + 6;
            if (!clear(t, l, w)) { var hh = th; th = h; var ok = clear(t, l, w); th = hh; if (!ok) return false; }
            tw = w; left = l; th = h; top = t; return true;
          });
          if (top === null) tip.style.width = tw + 'px';
        }
        if (top === null) { tw = box.width - 12; left = box.left + 6; tip.style.width = tw + 'px'; th = tip.getBoundingClientRect().height || th; top = foot - th - 4; }
        tip.style.left = left + 'px'; tip.style.top = Math.max(box.top + 2, top) + 'px';
      }, 450);
    });
    function hide() { clearTimeout(timer); clearTimeout(life); tip.className = 'tip hidden'; }
    R.addEventListener('mousedown', hide);
    R.addEventListener('mouseleave', hide);
    // Chuột rời panel sang chỗ khác của Premiere: UXP không báo mouseleave → tooltip đứng lì. Ẩn khi panel mất focus,
    // khi chuột ra khỏi tài liệu, và tự tắt sau 8 giây.
    R.addEventListener('mouseout', function (e) { if (!e.relatedTarget) hide(); });
    R.addEventListener('blur', function (e) { if (!e.relatedTarget) hide(); }, true);
  }());

  // ---------- dialog ----------
  // Phần tử có đang hiện không (UXP vẫn trả khung cho phần tử display:none → xét cả chuỗi cha).
  function visible(n) {
    for (var x = n; x && x !== R; x = x.parentElement) {
      if (x.classList && x.classList.contains('hidden')) return false;
      if ((getComputedStyle(x).display || '') === 'none') return false;
    }
    return true;
  }
  function dialog(title, html, onOk, okLabel) {
    R.classList.add('modal');   // ẩn nội dung phía sau: ô nhập native của trang sẽ vẽ xuyên qua hộp thoại
    $('dlg-title').textContent = title;
    $('dlg-body').innerHTML = html;
    $('dlg-ok').textContent = okLabel || 'Lưu';
    $('dlg-ok').classList.toggle('hidden', !onOk);
    $('dlg').classList.remove('hidden');
    $('dlg-ok').onclick = async function () { try { if (onOk && (await onOk()) === false) return; closeDialog(); } catch (e) { toast(e.message, true); } };
    $('dlg-cancel').onclick = closeDialog;
    sizeDialog();
  }
  // UXP không co phần thân flex theo max-height của hộp → nút Lưu/Đóng lòi khỏi khung. Tự tính chiều cao thân.
  function sizeDialog() {
    if ($('dlg').classList.contains('hidden')) return;
    var H = $('dlg').getBoundingClientRect().height || $('app').getBoundingClientRect().height;
    if (!H) return;
    var fixed = $('dlg-title').getBoundingClientRect().height + $('dlg').querySelector('.dlg-actions').getBoundingClientRect().height + 28 + 10 + 12 + 2;
    $('dlg-body').style.maxHeight = Math.max(80, Math.floor(H * 0.92 - fixed)) + 'px';
  }
  function closeDialog() { $('dlg').classList.add('hidden'); R.classList.remove('modal'); }

  // ---------- tab ----------
  Array.prototype.forEach.call(R.querySelectorAll('.tab'), function (t) {
    t.addEventListener('click', function () { showTab(t.getAttribute('data-tab')); });
  });
  function showTab(name, still) {   // still: chỉ hiện tab, không đọc lại timeline (ui-audit)
    if (name !== 'update' && !still) saveAll();   // rời tab Sửa chữ khi con trỏ còn trong ô
    Array.prototype.forEach.call(R.querySelectorAll('.tab'), function (x) { x.classList.toggle('on', x.getAttribute('data-tab') === name); });
    Array.prototype.forEach.call(R.querySelectorAll('.page'), function (x) { x.classList.toggle('on', x.id === 'page-' + name); });
    $('style-bar').classList.toggle('hidden', name !== 'styles'); $('lib-bar').classList.toggle('hidden', name !== 'styles'); $('pages').classList.toggle('under-bar', name === 'styles');
    if (name === 'styles') renderGrid();
    $('edit-bar').classList.toggle('hidden', name !== 'update');
    S.still = !!still; S.seenSeq = '';
    if (name === 'update' && !still) loadEdit();
    var gfx = name === 'banner';
    $('gfx-bar').classList.toggle('hidden', !gfx);
    R.querySelector('.tools').classList.toggle('hidden', gfx);   // công cụ chép style chỉ dành cho caption
    R.querySelector('main').classList.remove('hidden');
    if (gfx && window.CXBanner) window.CXBanner.show(still); else stopPlay();
  }

  // ---------- trạng thái engine ----------
  async function ping() {
    try {
      var h = await CX.health();
      $('dot').className = 'dot ' + (h.busy ? 'busy' : 'ok');
      $('ver').textContent = 'v' + h.version;
      var bits = [h.busy ? 'Đang xử lý…' : 'Sẵn sàng'];
      if (!h.whisper) bits = ['Chưa cài mlx-whisper'];
      if (!h.cep) bits.push('chưa thấy Crossianeer MOGRT');
      if (S.upd === 'run' && h.update && h.update.running) bits = ['Đang cập nhật…'];
      $('engine').textContent = bits.join(' · ');
      showUpdate(h);
      relink();
      return h;
    } catch (e) {
      // Đang cập nhật thì server tắt vài giây rồi tự bật lại: chưa phải lỗi.
      $('dot').className = S.upd === 'run' ? 'dot busy' : 'dot'; $('engine').textContent = S.upd === 'run' ? 'Đang cập nhật…' : 'Chưa kết nối được Crossianeer server';
      S.linked = false;
      return null;
    }
  }

  // ---------- cập nhật ----------
  // S.upd: '' không có gì · 'new' có bản mới · 'run' đang cài · 'done' cài xong, panel đang mở vẫn là bản cũ.
  var MINE = ''; try { MINE = R.hasAttribute('data-lazy') ? '' : require('uxp').versions.plugin; } catch (e) { /* trình duyệt */ }
  function showUpdate(h) {
    var u = h.update, was = S.upd, b = $('do-upd');
    S.updInfo = u;
    S.upd = u && u.running ? 'run' : MINE && h.version !== MINE ? 'done' : u ? 'new' : '';
    if (was === 'run' && u && !u.running && u.error) toast('Chưa cập nhật được: ' + u.error, true);
    if (was === 'run' && S.upd === 'done') toast('Đã cập nhật lên ' + h.version + '. Mở lại Premiere để dùng.');
    var t = { new: u ? 'Cập nhật ' + u.version : '', run: 'Đang cập nhật…', done: 'Mở lại Premiere' }[S.upd] || '';
    if (b.textContent !== t) b.textContent = t;
    b.classList.toggle('hidden', !t); dis(b, S.upd === 'run');
    b.setAttribute('data-tip', S.upd === 'done' ? 'Đã cài bản ' + h.version + '. Lưu project, tắt hẳn Premiere rồi mở lại.' : 'Có bản mới. Bấm để xem có gì mới rồi cập nhật.');
  }
  $('do-upd').addEventListener('click', function () {
    var u = S.updInfo;
    if (S.upd === 'done') {
      dialog('Đã cài bản mới', '<p>Lưu project, tắt hẳn Premiere rồi mở lại để dùng.</p><p>Mở lại rồi mà vẫn thấy nút này thì chạy lại lệnh cài trong Terminal.</p>');
      return;
    }
    if (S.upd !== 'new' || !u) return;
    dialog('Cập nhật ' + u.version, u.notes.map(function (x) { return '<p>• ' + esc(soft(x)) + '</p>'; }).join('') +
      '<p>Mất khoảng một phút. Trong lúc đó chưa tạo hay sửa caption được. Xong thì mở lại Premiere để dùng bản mới.</p>', async function () {
      if (S.running) throw new Error('Đợi việc đang chạy xong rồi bấm lại');
      await CX.update(); await ping();
    }, 'Cập nhật');
  });

  // Panel mở trước khi server kịp chạy, hoặc server vừa khởi động lại → tự lấy lại mã phiên và danh sách kiểu chữ.
  var linking = false;
  async function relink() {
    if (S.linked !== false || linking) return;
    linking = true;
    try { await CX.session(); await loadPresets(); if (S.linked && $('page-styles').classList.contains('on')) renderGrid(); if (window.CXBanner && window.CXBanner.retry) window.CXBanner.retry(); } catch (e) { /* lần ping sau thử tiếp */ } finally { linking = false; }
  }

  // ---------- timeline ----------
  async function loadTimeline() {
    try {
      S.tl = await TL.snapshot();
    } catch (e) { S.tl = null; $('track').innerHTML = '<option>' + esc(e.message) + '</option>'; fixSelects(); summary(); return; }
    var best = S.tl.audio.slice().sort(function (a, b) { return b.score - a.score; })[0];
    // Track voice đã chọn tay thắng phần đoán: lúc chạy timeline được đọc lại, không giữ thì nghe nhầm track.
    var mine = S.tl.audio[Number(localStorage.getItem('cx.voice.' + S.tl.guid) || -1)];
    if (mine && mine.clips.length) best = mine;
    $('track').innerHTML = S.tl.audio.map(function (a) {
      return '<option value="' + a.index + '"' + (best && a.index === best.index ? ' selected' : '') + '>' + a.name + ' · ' + a.clips.length + ' clip' + (a.kind ? ' · ' + a.kind : '') + '</option>';
    }).join('') || '<option>Sequence không có track audio</option>';
    var dest = '<option value="new">Track mới (trống đầu tiên trên V1)</option>';
    for (var i = 2; i <= S.tl.videoTracks; i++) dest += '<option value="V' + i + '">V' + i + '</option>';
    // Mặc định: track người dùng đã chọn, không thì track của lần chạy trước (để "Thay caption cũ" xoá lớp cũ, không nhân đôi).
    var last = null; try { last = JSON.parse(localStorage.getItem('cx.last.' + S.tl.guid) || 'null'); } catch (e) { /* bỏ qua */ }
    var keep = localStorage.getItem('cx.dest.' + S.tl.guid) || (last && last.track) || 'new';
    $('dest').innerHTML = dest; $('dest').value = keep;
    if ($('dest').value !== keep) $('dest').value = 'new';
    fixSelects();
    summary();
  }

  function summary() {
    var tr = S.tl && S.tl.audio[Number($('track').value)];
    $('sum-source').textContent = S.mode === 'srt' ? 'File SRT' + (S.subs ? ' · ' + S.subs.name : '') : (S.mode === 'script' ? 'Script' : 'Transcribe') + (tr ? ' · ' + tr.name : '');
    var p = preset();
    var an = S.animId && animOf(S.animId);
    $('sum-style').textContent = (p ? p.name : 'chưa có kiểu chữ') + ' · ' + { none: 'không highlight', keyword: 'keyword', karaoke: 'karaoke' }[S.highlight] + (an ? ' · ' + an.name : '');
    $('sum-place').textContent = S.tl ? S.tl.name : '';
    $('script-box').classList.toggle('hidden', S.mode !== 'script');
    // File SRT: giờ và chữ lấy từ file → không cần track voice, ngôn ngữ, cách ngắt dòng.
    $('srt-box').classList.toggle('hidden', S.mode !== 'srt');
    ['row-track', 'row-lang', 'row-break'].forEach(function (id) { $(id).classList.toggle('hidden', S.mode === 'srt'); });
    $('row-export').classList.toggle('hidden', S.mode !== 'auto');
    $('srt-info').textContent = S.subs ? S.subs.name + ' · ' + S.subs.n + ' dòng' + (S.subs.marks ? ' · ' + S.subs.marks + ' keyword' : '') : 'Chưa chọn file';
    $('words').classList.toggle('hidden', S.breakAt !== 'rules');
    swatch(p, $('style-mini'), true); renderGradBox(); renderParams(); renderPick();   // ảnh mẫu đổi màu theo gradient ngay khi bấm
    var lines = $('script').value.split(/\n/).filter(function (l) { return l.trim(); }).length;
    var marks = ($('script').value.match(/\*[^*]+\*/g) || []).length;
    var long = $('script').value.split(/\n/).filter(function (l) { return l.trim().length > splitMax() * 1.6; }).length;
    $('script-count').textContent = lines ? lines + ' dòng' + (marks ? ' · ' + marks + ' keyword' : (S.highlight === 'keyword' ? ' · chưa có *keyword* nào — dòng sẽ không highlight' : '')) +
      (long ? ' · ' + long + ' dòng quá dài, bấm AI ngắt câu' : '') : '';
    $('script-count').classList.toggle('warn', !!long);
  }
  // Độ dài dòng mong muốn khi ngắt câu: theo "Max Chars Per Line" của kiểu chữ (caption được xuống 2 dòng trong MOGRT).
  function splitMax() { var p = preset(); return Math.round((((p && p.layout) || {}).maxChars || 24) * 1.3); }

  // ---------- AI ngắt câu ----------
  $('ai-split').addEventListener('click', async function () {
    var b = $('ai-split'), before = $('script').value;
    if (!before.trim()) { toast('Dán script vào ô trước rồi bấm AI ngắt câu', true); $('script').focus(); return; }
    dis(b, true); b.textContent = 'Đang ngắt…';
    try {
      var r = await CX.split({ script: before, maxChars: splitMax(), lang: $('lang').value });
      S.preSplit = before;
      $('script').value = r.lines.join('\n');
      localStorage.setItem('cx.script', $('script').value);
      $('undo-split').classList.remove('hidden');
      summary();
      toast(r.by === 'ai' ? 'Đã ngắt thành ' + r.lines.length + ' dòng — xem lại, sửa tay nếu cần rồi bấm Tạo caption'
        : (r.note || 'Đã ngắt theo quy tắc có sẵn') + ' (' + r.lines.length + ' dòng)', r.by !== 'ai' && !!r.note);
    } catch (e) { toast(e.message, true); } finally { dis(b, false); b.textContent = '✨ AI ngắt câu'; }
  });
  $('undo-split').addEventListener('click', function () {
    if (S.preSplit == null) return;
    $('script').value = S.preSplit; S.preSplit = null;
    localStorage.setItem('cx.script', $('script').value);
    $('undo-split').classList.add('hidden'); summary();
  });
  $('script').addEventListener('keydown', function () { S.preSplit = null; $('undo-split').classList.add('hidden'); });

  seg('mode', 'mode', function () { if (S.mode === 'auto' && S.breakAt === 'sentence') $('break').querySelectorAll('[role="button"]')[1].click(); });
  seg('highlight', 'highlight', function () { S.hlWant = S.highlight; S.hlFell = false; });
  seg('break', 'breakAt');
  ['track', 'lang', 'script', 'words'].forEach(function (id) { $(id).addEventListener('input', summary); $(id).addEventListener('change', summary); });
  $('track').addEventListener('change', function () { if (S.tl) localStorage.setItem('cx.voice.' + S.tl.guid, $('track').value); });
  $('dest').addEventListener('change', function () { if (S.tl) localStorage.setItem('cx.dest.' + S.tl.guid, $('dest').value); });
  $('refresh').addEventListener('click', loadTimeline);
  function gotoStyles() { if (S.lib !== 'anim') S.lib = (preset() || {}).mine ? 'mine' : 'style'; showTab('styles'); }   // mở đúng mục có Style đang dùng
  $('goto-styles').addEventListener('click', gotoStyles);
  $('style-mini').addEventListener('click', gotoStyles);
  $('script').value = localStorage.getItem('cx.script') || '';
  $('script').addEventListener('change', function () { localStorage.setItem('cx.script', $('script').value); });

  // ---------- từ điển riêng ----------
  // Lưu vẫn ở dạng chữ "Từ đúng = biến thể, biến thể" (engine/glossary.js đọc dạng này); giao diện là bảng 2 cột.
  function glossaryRows(txt) {
    return String(txt || '').split(/\r?\n/).map(function (l) { return l.replace(/#.*$/, '').trim(); }).filter(Boolean).map(function (l) {
      var m = l.match(/^(.+?)\s*(?:=|:|→|\t)\s*(.*)$/);
      return m ? { a: m[1].trim(), b: m[2].trim() } : { a: l, b: '' };
    });
  }
  function glRow(r) {
    return '<div class="gl-row"><input class="gl-a" placeholder="FormaLift" value="' + esc(r.a || '') + '">' +
      '<input class="gl-b" placeholder="Form-A-Lift, forma lift" value="' + esc(r.b || '') + '">' +
      '<div role="button" tabindex="0" class="btn icon gl-del" data-tip="Xoá dòng này">✕</div></div>';
  }
  function glWire() {
    Array.prototype.forEach.call($('gl-rows').querySelectorAll('.gl-del'), function (d) {
      d.onclick = function () {
        var row = d.parentElement;
        if ($('gl-rows').children.length > 1) row.parentElement.removeChild(row);
        else Array.prototype.forEach.call(row.querySelectorAll('input'), function (i) { i.value = ''; });
        glCount();
      };
    });
    Array.prototype.forEach.call($('gl-rows').querySelectorAll('input'), function (i) { i.oninput = function () { i.classList.remove('bad'); glCount(); }; });
  }
  function glCount() {
    var n = Array.prototype.filter.call($('gl-rows').querySelectorAll('.gl-a'), function (i) { return i.value.trim(); }).length;
    $('gl-count').textContent = n ? n + ' từ' : '';
  }
  $('open-glossary').addEventListener('click', function () {
    var rows = glossaryRows(localStorage.getItem('cx.glossary'));
    if (!rows.length) rows = [{ a: '', b: '' }];
    dialog('Từ điển riêng',
      '<p>Tên thương hiệu, sản phẩm mà Whisper hay nghe nhầm. Ghi cách viết đúng và những cách nó hay nghe thành — caption tự sửa lại. Khi có dán script thì không cần: chữ lấy theo script.</p>' +
      '<div class="gl-head"><span class="gl-a">Từ đúng</span><span class="gl-b">Whisper hay nghe thành (cách nhau dấu phẩy)</span><span class="gl-x"></span></div>' +
      '<div id="gl-rows" class="gl-rows">' + rows.map(glRow).join('') + '</div>' +
      '<div class="gl-foot"><div role="button" tabindex="0" class="btn ghost small" id="gl-add" data-tip="Thêm một từ vào từ điển.">+ Thêm từ</div><span class="hint" id="gl-count"></span></div>' +
      '<div class="note hidden" id="gl-err"></div>',
      function () {
        var out = [], bad = 0;
        Array.prototype.forEach.call($('gl-rows').querySelectorAll('.gl-row'), function (row) {
          var a = row.querySelector('.gl-a').value.trim(), b = row.querySelector('.gl-b').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
          if (!a && !b.length) return;
          if (!a || !b.length) { bad++; row.querySelector(a ? '.gl-b' : '.gl-a').classList.add('bad'); return; }
          out.push(a + ' = ' + b.join(', '));
        });
        if (bad) { $('gl-err').textContent = bad + ' dòng còn thiếu một cột — điền nốt hoặc bấm ✕ để xoá.'; $('gl-err').classList.remove('hidden'); return false; }
        localStorage.setItem('cx.glossary', out.join('\n'));
        toast(out.length ? 'Đã lưu từ điển riêng (' + out.length + ' từ)' : 'Đã xoá hết từ điển riêng');
      });
    $('gl-add').onclick = function () {
      var tmp = document.createElement('div'); tmp.innerHTML = glRow({}); $('gl-rows').appendChild(tmp.firstChild);
      glWire();
      var ins = $('gl-rows').querySelectorAll('.gl-a'); ins[ins.length - 1].focus();
    };
    glWire(); glCount();
  });

  // ---------- tạo caption ----------
  var STEPS = ['Đọc timeline', 'Nghe và khớp script', 'Đặt lên timeline'];
  var SAVE_STEPS = ['Đọc timeline', 'Nghe giọng nói', 'Lưu file .srt'];
  function progress(i, fail, steps) {
    steps = steps || STEPS;
    $('progress').classList.remove('hidden');
    $('stop').classList.toggle('hidden', i >= steps.length || !!fail);   // xong / lỗi thì không còn gì để dừng
    $('psteps').innerHTML = steps.map(function (s, k) {
      var c = k < i ? 'done' : k === i ? (fail ? 'fail' : 'doing') : '';
      return '<span class="pstep ' + c + '">' + (k < i ? '✓ ' : k === i ? (fail ? '✗ ' : '… ') : '') + s + '</span>';
    }).join('');
  }

  function renderResult(r, note) {
    var el = $('result'); el.classList.remove('hidden');
    var st = r.stats || {};
    var html = '<div class="stats"><span class="stat"><b>' + r.cues.length + '</b> dòng</span>';
    if (S.mode === 'script') html += '<span class="stat">khớp <b>' + st.matchPct + '%</b></span><span class="stat"><b>' + (r.missing || []).length + '</b> câu không có trong audio</span>';
    if (S.mode !== 'srt') html += '<span class="stat"><b>' + (r.extra || []).length + '</b> từ nói thêm</span>';
    else html += '<span class="stat">từ file <b>' + esc(S.subs ? S.subs.name : '') + '</b></span>';
    html += '</div>';
    if (note) html += '<div class="note">' + note + '</div>';
    var rows = r.cues.map(function (c, i) {
      var sel = (r.clips || []).find(function (k) { return k.cue === i && k.selStart > 0; });
      var words = c.text.split(/\s+/), txt = esc(soft(c.text));
      if (sel && S.highlight === 'keyword') txt = words.map(function (w, k) { return k + 1 >= sel.selStart && k + 1 < sel.selStart + sel.selRange ? '<span class="hl">' + esc(soft(w)) + '</span>' : esc(soft(w)); }).join(' ');
      return { t: c.start, html: '<div class="line' + (c.warn === 'extra' ? ' extra' : '') + '" data-t="' + c.start + '"><span class="t">' + fmt(c.start) + '</span><span>' + txt + '</span></div>' };
    });
    (r.missing || []).forEach(function (m) { rows.push({ t: Infinity, html: '<div class="line missing" data-tip="Câu này có trong script nhưng không nghe thấy trong audio — đã bỏ qua."><span class="t">—</span><span>' + esc(soft(m.text)) + '</span></div>' }); });
    if ((r.extra || []).length) rows.push({ t: Infinity, html: '<div class="hint warn">Nói thêm ngoài script (không đặt caption): ' + esc(r.extra.map(function (x) { return x.text; }).join(' ')) + '</div>' });
    el.innerHTML = html + rows.map(function (x) { return x.html; }).join('');
    Array.prototype.forEach.call(el.querySelectorAll('.line[data-t]'), function (l) {
      l.addEventListener('click', function () { CX.apply('seek', { t: Number(l.getAttribute('data-t')) }).catch(function () {}); });
    });
  }

  // Clip có audio trên track voice đang chọn (báo lỗi rõ nếu không dùng được).
  function voiceClips() {
    var tr = S.tl.audio[Number($('track').value)];
    if (!tr || !tr.clips.length) throw new Error('Track voice đang chọn không có clip nào');
    var clips = tr.clips.filter(function (c) { return c.path; });
    if (!clips.length) throw new Error('Clip trên ' + tr.name + ' không có file audio (nested sequence?) — chọn track khác');
    return clips;
  }
  // Cách ngắt dòng đang chọn ở mục 2.
  function layoutNow(p) {
    var own = (p && p.layout) || {}, layout = Object.assign({ fps: S.tl.fps }, own, { breakAt: S.breakAt });
    if (S.breakAt === 'rules') layout.maxWords = Number($('words').value);
    if (S.breakAt === 'sentence') layout.maxChars = Math.max(30, 2 * (own.maxChars || 24));
    if (S.highlight === 'karaoke') layout.maxWords = Math.min(layout.maxWords || 20, 20);
    return layout;
  }
  function busy(v) { S.running = v; dis($('run'), v); dis($('srt-save'), v); }

  // Transcribe → file .srt, không đụng timeline. Hỏi chỗ lưu trước để bấm xong là chờ; chỉ ghi khi đã có phụ đề.
  async function saveSrt() {
    if (S.running) return;
    busy(true); $('result').classList.add('hidden'); $('progress').classList.add('hidden');
    var step = 0, shown = false;
    try {
      await loadTimeline();
      if (!S.tl) throw new Error('Không đọc được sequence đang mở');
      var clips = voiceClips();
      toast('Đang mở hộp chọn nơi lưu… (nếu không thấy, nó có thể nằm sau cửa sổ khác)');
      var f = await require('uxp').storage.localFileSystem.getFileForSaving(S.tl.name.replace(/[\\/:*?"<>|]+/g, '-') + '.srt', { types: ['srt'] });
      $('toast').className = 'toast hidden';
      if (!f) return;
      step = 1; shown = true; progress(step, false, SAVE_STEPS);
      var r = await CX.captions({ clips: clips, script: '', lang: $('lang').value, glossary: localStorage.getItem('cx.glossary') || '',
        layout: layoutNow(preset()), highlight: 'none', cuts: $('snap').checked ? S.tl.cuts : [], srt: true });
      if (!r.srt) throw new Error('Không nghe thấy lời nào trên track voice nên chưa lưu file .srt');
      step = 2; progress(step, false, SAVE_STEPS);
      await f.write(r.srt);
      progress(3, false, SAVE_STEPS);
      renderResult(r, 'Đã lưu ' + esc(f.name) + '. Timeline giữ nguyên.');
      toast('Đã lưu ' + f.name + ' (' + r.cues.length + ' dòng)');
    } catch (e) {
      if (shown) progress(step, true, SAVE_STEPS);
      toast(/not permitted|manifest/i.test(e.message) ? 'Panel chưa có quyền lưu file. Đóng panel rồi mở lại (Window → Extensions → Crossianeer) để nạp quyền mới.' : e.message, true);
    } finally { busy(false); }
  }
  $('srt-save').addEventListener('click', saveSrt);

  async function run(force) {
    if (S.running) return;
    var p = preset();
    if (!p) { toast('Chưa có kiểu chữ dùng được. Đóng rồi mở lại panel; vẫn không có thì chạy lại bộ cài', true); return; }
    if (S.mode === 'srt' && !S.subs) { toast('Bấm "Chọn file .srt / .vtt" ở mục 1', true); return; }
    if (S.mode === 'script' && !$('script').value.trim()) { toast('Dán script vào ô ở mục 1, hoặc chọn "Transcribe"', true); $('script').focus(); return; }
    busy(true); $('result').classList.add('hidden');
    var step = 0;
    try {
      progress(step);
      await loadTimeline();
      if (!S.tl) throw new Error('Không đọc được sequence đang mở');
      var srt = S.mode === 'srt', clips = srt ? [] : voiceClips();
      step = 1; progress(step);
      var layout = layoutNow(p);
      var r = await CX.captions(srt ? { subs: S.subs.text, layout: layout, highlight: S.highlight, cuts: $('snap').checked ? S.tl.cuts : [] } : {
        clips: clips, script: S.mode === 'script' ? $('script').value : '', lang: $('lang').value,
        glossary: localStorage.getItem('cx.glossary') || '', layout: layout, highlight: S.highlight,
        cuts: $('snap').checked ? S.tl.cuts : [],
      });
      if (S.mode === 'script' && r.stats.matchPct < 50 && !force) {
        progress(step, true);
        renderResult(r, 'Script chỉ khớp ' + r.stats.matchPct + '% với giọng nói — kiểm tra đã chọn đúng track voice và đúng script chưa. Chưa đặt gì lên timeline. <span role="button" tabindex="0" class="btn small" id="force">Vẫn đặt</span>');
        $('force').onclick = function () { run(true); };
        return;
      }
      step = 2; progress(step);
      var dest = $('dest').value;
      var placed = await CX.apply('place', { clips: r.clips, track: dest, sequence: S.tl.name, replace: $('replace').checked }, p.id, S.animId, colorsOf(p.id)), stay = await TL.moveBack(placed.moved);
      progress(3);
      var note = placed.failed && placed.failed.length ? placed.failed.length + ' clip lỗi: ' + esc(placed.failed[0].error) : '';
      if (stay) note += (note ? '<br>' : '') + stay + ' clip nằm ở V' + placed.moved[0].from + ' để không đè clip đứng sau.';
      renderResult(r, note);
      S.last = { seq: S.tl.guid, track: placed.track, presetId: p.id, animId: S.animId };
      localStorage.setItem('cx.last.' + S.tl.guid, JSON.stringify(S.last));
      toast('Đã đặt ' + placed.placed + ' clip caption lên ' + placed.track + (S.mode === 'srt' ? ' theo timing trong file ' + S.subs.name : ' (' + (r.ms / 1000).toFixed(1) + ' s transcribe)'));
    } catch (e) {
      progress(step, true);
      toast(e.message, true);
    } finally {
      busy(false);
    }
  }
  $('run').addEventListener('click', function () { run(false); });
  $('srt-open').addEventListener('click', async function () {
    if (isDis($('srt-open'))) return;
    $('srt-open').setAttribute('aria-disabled', 'true');   // hộp chọn file đang mở: không mở chồng cái thứ hai
    // Hộp chọn file là cửa sổ riêng của Premiere và khoá panel tới khi đóng — báo để người dùng biết tìm nó.
    toast('Đang mở hộp chọn file… (nếu không thấy, nó có thể nằm sau cửa sổ khác)');
    try {
      var f = await require('uxp').storage.localFileSystem.getFileForOpening({ types: ['srt', 'vtt', 'txt'] });
      $('toast').className = 'toast hidden';
      if (!f) return;
      var txt = await f.read();
      var n = (txt.match(/-->/g) || []).length;
      if (!n) { toast('File "' + f.name + '" không có timecode nào (cần dạng 00:00:01,000 --> 00:00:02,500)', true); return; }
      S.subs = { name: f.name, text: txt, n: n, marks: (txt.match(/\*[^*\n]+\*/g) || []).length };
      summary();
    } catch (e) {
      toast(/not permitted|manifest/i.test(e.message)
        ? 'Panel chưa có quyền mở file. Đóng panel rồi mở lại (Window → Extensions → Crossianeer) để nạp quyền mới.'
        : 'Không mở được file: ' + e.message, true);
    } finally { $('srt-open').removeAttribute('aria-disabled'); }
  });
  $('stop').addEventListener('click', function () { CX.cancel().catch(function () {}); });

  // ---------- kiểu chữ ----------
  async function loadPresets() {
    // Lỗi mạng thoáng qua: giữ danh sách đang có, ping() sẽ nạp lại khi server trả lời.
    try { S.presets = (await CX.presets()).presets; S.linked = true; } catch (e) { S.presets = S.presets || []; S.linked = false; }
    // Kiểu đang nhớ không còn trong thư viện (đã bỏ / đổi tên) → về Text All-In-One gốc.
    if (S.presets.length && !S.presets.some(function (x) { return x.id === S.presetId; })) {
      var p = S.presets.find(function (x) { return x.id === 'text-aio-goc' && x.ok; }) || preset();
      S.presetId = p ? p.id : ''; localStorage.setItem('cx.preset', S.presetId);
    }
    if (S.presets.length && S.animId && !animOf(S.animId)) S.animId = defAnim(preset());   // hiệu ứng đang nhớ là của Style khác
    syncHighlight(!S.hlReady); S.hlReady = S.presets.length > 0;
    summary();
  }
  // Dòng ngay trên nút Replace: bấm nút là áp đúng những gì ghi ở đây. Tab Kiểu chữ luôn là màu gốc;
  // màu người dùng đổi nằm ở mục 2 của Tạo caption, áp cho clip bằng hai nút trong bảng màu ở đó.
  function renderPick() {
    var p = preset(), a = S.animId && animOf(S.animId);
    $('pick-now').innerHTML = p ? '<span class="pk">' + esc(p.name) + '</span><span class="pk">' + esc(a ? a.name : 'Không animation') + '</span><span class="pk">' + (p.mine ? 'Màu đã lưu' : 'Màu gốc') + '</span>' : '';
  }
  // Bấm một ô: chọn, chỉ đổi viền tại chỗ (không vẽ lại lưới → ảnh đang phát không bị ngắt). Bấm đúp: chọn rồi về Tạo caption.
  var lastTap = { id: '', at: 0 };
  function tap(card, key, pick) {
    var two = lastTap.id === key && Date.now() - lastTap.at < 450;
    lastTap = { id: two ? '' : key, at: Date.now() };
    if (two) { goCreate(); return; }
    if (pick() === false) return;
    Array.prototype.forEach.call($('grid').querySelectorAll('.card'), function (x) { x.classList.toggle('on', x === card); });
  }
  // Chuột thật: UXP phát click rồi dblclick (lần bấm thứ hai KHÔNG có click). Bấm hai lần chậm hơn thì tap() ở trên lo.
  $('grid').addEventListener('dblclick', function (e) {
    var c = e.target.closest ? e.target.closest('.card') : null;
    if (c && c.classList.contains('on')) { lastTap = { id: '', at: 0 }; goCreate(); }   // thẻ lỗi không được chọn → không nhảy
  });
  // Mỗi Style có hiệu ứng riêng: sang Style khác thì hiệu ứng về mặc định của Style đó (đúng như ô mẫu đang chạy).
  function pickStyle(p) {
    if (!p.ok) { toast('Kiểu "' + p.name + '" chưa dùng được: ' + p.errors.join('; '), true); return false; }
    if (p.id === (preset() || {}).id && S.presetId) return;
    S.presetId = p.id; localStorage.setItem('cx.preset', p.id);
    setAnim(defAnim(p));
    syncHighlight(true); summary();
  }
  function renderGrid() {
    stopPlay();
    var anim = S.lib === 'anim', mine = S.lib === 'mine', all = S.presets.filter(function (p) { return !!p.mine === mine; });
    Array.prototype.forEach.call($('lib').querySelectorAll('[role="button"]'), function (x) { x.classList.toggle('on', x.getAttribute('data-v') === S.lib); });
    $('lib-find').classList.toggle('hidden', anim || (mine && !all.length)); $('chips').classList.toggle('hidden', anim || mine);
    renderPick();
    if (anim) return renderAnims();
    var cats = {};
    all.forEach(function (p) { (p.category || []).forEach(function (c) { cats[c] = 1; }); });
    var CAT = { hook: 'Hook', 'talking-head': 'Talking head', karaoke: 'Karaoke', clean: 'Clean', sale: 'Sale', 'real-estate': 'Real Estate', spa: 'Spa VI' };
    $('chips').innerHTML = ['all'].concat(Object.keys(cats)).map(function (c) {
      return '<div role="button" tabindex="0" class="btn chip' + (S.chip === c ? ' on' : '') + '" data-c="' + c + '" data-tip="Lọc kiểu chữ theo nhóm.">' + (c === 'all' ? 'Tất cả' : CAT[c] || c) + '</div>';
    }).join('');
    Array.prototype.forEach.call($('chips').querySelectorAll('.chip'), function (b) { b.onclick = function () { S.chip = b.getAttribute('data-c'); renderGrid(); }; });
    var q = $('search').value.trim().toLowerCase();
    var list = all.filter(function (p) {
      return (mine || S.chip === 'all' || (p.category || []).indexOf(S.chip) >= 0) && (!q || (p.name + ' ' + (p.baseName || '') + ' ' + (p.category || []).join(' ')).toLowerCase().indexOf(q) >= 0);
    });
    $('grid').innerHTML = list.map(function (p) {
      var sg = p.suggest || {}, an = sg.anim && animOf(sg.anim, p);
      var tip = p.name + (p.tip ? ' — ' + p.tip : '') + (sg.highlight === 'karaoke' ? '. Đẹp nhất với highlight Karaoke' : p.ok && !HL.fixed(p) && !HL.modes(p.values, true).keyword ? '. Cả câu một màu, không highlight riêng keyword' : '') + (an ? '. Animation: ' + an.name : '') + (p.font ? '. Font ' + p.font : '');
      return '<div class="card style' + (p.id === (preset() || {}).id ? ' on' : '') + (p.ok ? '' : ' bad') + '" data-id="' + esc(p.id) + '" data-tip="' + esc(p.ok ? tip : 'Chưa dùng được: ' + p.errors.join('; ')) + '"><div class="thumb sthumb"></div><div class="name">' + esc(p.name) + '</div>' + (mine ? '<div class="from"><span class="ft">từ ' + esc(p.baseName) + '</span>' + (p.dots || []).map(function (h) { return '<span class="fd" style="background:' + h + '"></span>'; }).join('') + '</div>' +
        '<div role="button" tabindex="0" class="gx ren" data-tip="Đổi tên."><svg width="10" height="10" viewBox="0 0 10 10"><path d="M0 10L0.6 7.2 7 0.8 9.2 3 2.8 9.4z" fill="#fff"/></svg></div><div role="button" tabindex="0" class="gx del" data-tip="Xoá khỏi Của tôi. Caption đã đặt trên timeline không bị ảnh hưởng.">✕</div>' : '') + '</div>';
    }).join('');
    Array.prototype.forEach.call($('grid').querySelectorAll('.card'), function (c) {
      var p = S.presets.find(function (x) { return x.id === c.getAttribute('data-id'); });
      swatch(p, c.querySelector('.thumb'));
      c.onclick = function () { tap(c, 's:' + p.id, function () { return pickStyle(p); }); };
      if (mine) [['.ren', renameMine], ['.del', removeMine]].forEach(function (b) { c.querySelector(b[0]).addEventListener('click', function (e) { e.stopPropagation(); b[1](p); }); });
      if (p.spriteUrl || p.tintUrl) {
        c.addEventListener('mouseenter', function () { startPlay(c, p); });
        c.addEventListener('mouseleave', stopPlay);
      }
    });
    if (mine) { $('styles-hint').textContent = !all.length ? 'Chưa có Style nào của bạn. Ở mục 2 của tab Tạo caption, chỉnh Thông số hoặc Gradient rồi bấm "Lưu vào Của tôi".' : list.length ? '' : 'Không có Style nào khớp.'; return; }
    $('styles-hint').textContent = S.presets.length ? '' : 'Chưa có kiểu chữ nào. Đóng rồi mở lại panel; vẫn trống thì chạy lại bộ cài.';
  }

  // ---------- Của tôi: Style người dùng tự lưu, chỉ trên máy này ----------
  function askName(title, name, ok, go) {
    dialog(title, '<label>Tên Style</label><input id="my-name" maxlength="40" style="width:100%">', function () { return go($('my-name').value); }, ok);
    $('my-name').value = name;
    $('my-name').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('dlg-ok').click(); } };
  }
  // Luôn thêm bản mới. Lưu xong chuyển sang bản đó, Style vừa chỉnh trở về như cũ (phần chỉnh đã nằm trong bản mới).
  $('save-mine').addEventListener('click', function () {
    var p = preset(), c = p && colorsOf(p.id); if (!c || isDis($('save-mine'))) return;
    askName('Lưu vào Của tôi', p.mine ? p.name : (p.name + ' của tôi').slice(0, 40), 'Lưu', async function (name) {
      var r = await CX.saveStyle({ presetId: p.id, animId: S.animId, colors: c, name: name });
      await loadPresets();
      if (S.presets.some(function (x) { return x.id === r.id; })) {
        delete S.colors[p.id]; localStorage.setItem('cx.colors', JSON.stringify(S.colors));
        S.presetId = r.id; localStorage.setItem('cx.preset', r.id); syncHighlight(); summary();
      }
      toast('Đã lưu "' + r.name + '" vào Của tôi');
    });
  });
  function renameMine(p) {
    askName('Đổi tên', p.name, 'Lưu', async function (name) { await CX.renameStyle(p.id, name); await loadPresets(); renderGrid(); });
  }
  function removeMine(p) {
    dialog('Xoá Style', '<p>Xoá "' + esc(soft(p.name)) + '" khỏi Của tôi? Không lấy lại được. Caption đã đặt trên timeline không bị ảnh hưởng.</p>', async function () {
      await CX.removeStyle(p.id);
      delete S.colors[p.id]; localStorage.setItem('cx.colors', JSON.stringify(S.colors));
      if (S.presetId === p.id && S.presets.some(function (x) { return x.id === p.base && x.ok; })) { S.presetId = p.base; localStorage.setItem('cx.preset', p.base); }   // đang dùng → về Style gốc của nó
      await loadPresets(); renderGrid();
    }, 'Xoá');
  }

  // ---------- hiệu ứng chữ ----------
  function setAnim(id) { S.animId = id; localStorage.setItem('cx.anim', id); syncHighlight(); }
  // Hiệu ứng là của từng Style (mỗi hiệu ứng một file MOGRT riêng của Style đó), không có danh sách chung.
  function animOf(id, p) { p = p || preset(); return (p && (p.anims || []).find(function (a) { return a.id === id; })) || null; }
  function defAnim(p) { var id = ((p && p.suggest) || {}).anim || ''; return animOf(id, p) ? id : ''; }
  function renderAnims() {
    var p = preset(), list = (p && p.anims) || [];
    $('grid').innerHTML = (p ? '<div class="card anim' + (!S.animId ? ' on' : '') + '" data-id="" data-tip="Chữ hiện ra và mất đi ngay, không chuyển động."><div class="thumb athumb"><span class="still">Aa</span></div><div class="name">Không animation</div></div>' : '') + list.map(function (a) {
      var img = a.frames ? '<img src="' + CX.animFrame(a.pic, a.poster) + '">' : '<span class="wait">Không có xem trước</span>';
      return '<div class="card anim' + (a.id === S.animId ? ' on' : '') + '" data-id="' + esc(a.id) + '" data-tip="' + esc(a.name + (a.tip ? ' — ' + a.tip : '')) + '"><div class="thumb athumb">' + img + '</div><div class="name">' + esc(a.name) + '</div></div>';
    }).join('');
    Array.prototype.forEach.call($('grid').querySelectorAll('.card'), function (c) {
      var id = c.getAttribute('data-id'), a = animOf(id);
      c.onclick = function () { tap(c, 'a:' + id, function () { setAnim(id); summary(); }); };
      if (a && a.frames) {
        c.addEventListener('mouseenter', function () { startPlay(c, a); });
        c.addEventListener('mouseleave', stopPlay);
      }
    });
    $('styles-hint').textContent = p ? 'Animation của Style "' + p.name + '". Chọn Style khác thì danh sách này đổi theo.' : '';
  }

  // ---------- Thông số theo Style (mục 2 của Tạo caption) ----------
  var HL_KEYS = ['Highlight Color', 'Gradient Start', 'Gradient End'], BOX_KEYS = ['Box Color', 'Box Color 2'];
  function saveColors(p, x) {
    if (x.over && !Object.keys(x.over).length) delete x.over;
    if (x.hl || x.box || x.over) S.colors[p.id] = x; else delete S.colors[p.id];
    localStorage.setItem('cx.colors', JSON.stringify(S.colors));
    syncHighlight(); summary();
  }
  // Màu đơn và gradient cùng tô một chỗ → cái chọn sau thay cái chọn trước, để thứ thấy trên bảng luôn là thứ sẽ đặt.
  function setParam(key, v) {
    var p = preset(); if (!p) return;
    var x = Object.assign({}, S.colors[p.id]), ov = Object.assign({}, x.over), now = valuesOf(p);
    [['hl', HL_KEYS], ['box', BOX_KEYS]].forEach(function (g) {
      if (!x[g[0]] || g[1].indexOf(key) < 0) return;
      delete x[g[0]];
      if (v !== null) g[1].forEach(function (k) { if (k !== key && hasParam(p, k)) ov[k] = CXParams.toHex(now[k]); });   // đầu kia của gradient giữ nguyên màu đang thấy
    });
    var base = p.values[key];
    if (v === null || (typeof v === 'string' ? v.toLowerCase() === CXParams.toHex(base) : v === base)) delete ov[key]; else ov[key] = v;
    x.over = ov; saveColors(p, x);
  }
  function hasParam(p, key) { return (p.controls || []).some(function (g) { return g.items.some(function (i) { return i.key === key; }); }); }
  var params = CXParams.create({
    seg: $('par-seg'), list: $('par-list'), pick: $('par-cp'), style: preset,
    value: function (k) { var p = preset(); return p ? valuesOf(p)[k] : null; },
    own: function (k) { var x = S.colors[(preset() || {}).id] || {}; return !!((x.over && k in x.over) || (x.hl && HL_KEYS.indexOf(k) >= 0) || (x.box && BOX_KEYS.indexOf(k) >= 0)); },
    set: setParam,
    snap: function () { var p = preset(), old = JSON.stringify(S.colors[p.id] || {}); return function () { saveColors(p, JSON.parse(old)); }; },
  });
  function renderParams() {
    var p = preset(), x = (p && S.colors[p.id]) || {}, n = Object.keys(x.over || {}).length, any = !!(p && (p.controls || []).length);
    $('row-par').classList.toggle('hidden', !any); $('par-box').classList.toggle('hidden', !any || !S.parOpen);
    $('par-open').innerHTML = '<span class="gtx">' + (n ? 'Đã chỉnh ' + n + ' chỗ' : p && p.mine ? 'Như bản đã lưu' : 'Gốc của Style') + '</span><span class="spacer"></span><span>' + (S.parOpen ? '▴' : '▾') + '</span>';
    dis($('par-off'), !n);
    var mod = !!(p && p.ok && colorsOf(p.id)); dis($('save-mine'), !mod);
    $('save-mine').setAttribute('data-tip', mod ? 'Lưu Style kèm thông số, gradient và animation đang chọn thành một bản mới. Chỉ nằm trên máy này.' : 'Chỉnh Thông số hoặc Gradient trước rồi mới lưu được.');
    if (any && S.parOpen) params.render();
  }
  $('par-open').addEventListener('click', function () { S.parOpen = !S.parOpen; renderParams(); });
  $('par-off').addEventListener('click', function () { var p = preset(); if (!p) return; var x = Object.assign({}, S.colors[p.id]); delete x.over; saveColors(p, x); });
  $('par-full').addEventListener('click', function () { replace({ scope: 'selected' }, $('par-full'), 'Đổi clip đang chọn', true); });

  // ---------- Gradient (mục 2 của Tạo caption) ----------
  // Dải nhiều màu: MOGRT chỉ nhận 2 màu → lấy hai đầu dải, rồi chọn lại từng màu ở phần dưới bảng.
  function setGrad(p, val) {
    var x = Object.assign({}, S.colors[p.id]); if (val) x[S.gradTo] = val; else delete x[S.gradTo];
    if (val && x.over) { x.over = Object.assign({}, x.over); (S.gradTo === 'box' ? BOX_KEYS : HL_KEYS).forEach(function (k) { delete x.over[k]; }); }
    saveColors(p, x);
  }
  // Chọn màu xong bảng vẫn mở (còn Áp cho clip / Đảo màu / thử màu khác); chỉ đóng khi bấm lại nút.
  function openGrad(on) {
    S.gradOpen = on; renderGradBox();
    if (on) capGrad.render();
  }
  function bar(c, to) { return '<span class="gdot" style="background:' + gradCss(c, to) + '"></span>'; }
  function setSeg2(key, v) { S[key] = v; Array.prototype.forEach.call($('grad-to').querySelectorAll('[role="button"]'), function (b) { b.classList.toggle('on', b.getAttribute('data-v') === v); }); }
  // Nút + phần đang chọn. Gọi từ summary() nên không vẽ lại danh sách (giữ chỗ đang cuộn).
  function renderGradBox() {
    var p = preset(), g = (p && p.grad) || {};
    // Chỉ Style có từ tô riêng / có box mới có gradient cho phần đó.
    $('row-grad').classList.toggle('hidden', !g.hl && !g.box); $('grad-box').classList.toggle('hidden', !S.gradOpen || (!g.hl && !g.box)); $('grad-to').classList.toggle('hidden', !g.hl || !g.box);
    if ((g.hl || g.box) && !g[S.gradTo]) setSeg2('gradTo', g.hl ? 'hl' : 'box');
    var x = (p && S.colors[p.id]) || {}, cur = x[S.gradTo], all = !!(p && (p.values || {})['Highlight All']);
    var word = all ? 'Text' : 'Highlight';
    dis($('grad-open'), !p);
    $('grad-open').innerHTML = (x.hl ? bar(x.hl.c, 'hl') + '<span class="gtx">' + (all ? 'Text' : 'Highlight') + '</span>' : '') + (x.box ? bar(x.box.c, 'box') + '<span class="gtx">Box text</span>' : '') +
      (x.hl || x.box ? '' : '<span class="gtx">' + (p && p.mine ? 'Như bản đã lưu' : 'Màu gốc của kiểu') + '</span>') + '<span class="spacer"></span><span>' + (S.gradOpen ? '▴' : '▾') + '</span>';
    if ($('grad-box').classList.contains('hidden')) return;
    $('grad-hl').textContent = word;
    capGrad.mark();
    // Hàng nút luôn chiếm chỗ (chưa chọn màu thì mờ) và phần chọn từng màu nằm dưới danh sách: bấm thử màu không làm danh sách nhảy.
    ['grad-paint', 'grad-swap', 'grad-off'].forEach(function (id) { dis($(id), !cur || (id === 'grad-paint' && S.running)); });
  }
  // Bảng chọn gradient, dùng chung cho caption và button.
  // o: { chips, list, ends: id các khung ; get(): {c:[2 màu], p: id dải} | null ; set(val) ; names(): tên hai đầu dải }
  function gradPicker(o) {
    var chip = 'all', each = function (id, q, fn) { Array.prototype.forEach.call($(id).querySelectorAll(q), fn); };
    function mark() {
      var cur = o.get(), pal = cur && PALETTES.find(function (y) { return y.id === cur.p; }), names = o.names();
      each(o.list, '.card', function (c) { c.classList.toggle('on', !!cur && c.getAttribute('data-id') === cur.p); });
      each(o.chips, '.own', function (c) { c.classList.toggle('on', !!cur && cur.p === 'own'); });
      $(o.ends).innerHTML = pal && pal.colors.length > 2 ? names.map(function (n, e) {
        return '<div class="gend"><span class="lb">' + n + '</span>' + pal.colors.map(function (h) { return '<div role="button" tabindex="0" class="sw' + (h === cur.c[e] ? ' on' : '') + '" data-e="' + e + '" data-h="' + h + '" data-tip="' + n + ': ' + h + '" style="background:' + h + '"></div>'; }).join('') + '</div>';
      }).join('') : '';
      each(o.ends, '.sw', function (b) {
        b.addEventListener('click', function () { var n = cur.c.slice(); n[Number(b.getAttribute('data-e'))] = b.getAttribute('data-h'); o.set({ c: n, p: cur.p }); });
      });
    }
    function own() {
      var names = o.names(), cur = o.get(), c = cur ? cur.c : ['#FFFFFF', '#46B8FF'];
      dialog('Mã màu', '<p>Gõ hai mã màu dạng #RRGGBB, ví dụ màu của thương hiệu.</p><label>' + names[0] + '</label><input id="gp-a" style="width:100%"><label>' + names[1] + '</label><input id="gp-b" style="width:100%">', function () {
        var m = ['gp-a', 'gp-b'].map(function (id) { var x = /^#?([0-9a-f]{6})$/i.exec($(id).value.trim()); return x && '#' + x[1].toUpperCase(); });
        if (!m[0] || !m[1]) { toast('Mỗi mã màu cần đủ 6 ký tự, ví dụ #FF7A18', true); return false; }
        o.set({ c: m, p: 'own' });
      }, 'Dùng màu này');
      $('gp-a').value = c[0]; $('gp-b').value = c[1];
    }
    function render() {
      $(o.chips).innerHTML = [['all', 'Tất cả'], ['grad', '2 màu'], ['saas', 'SaaS'], ['trend', 'Trending']].map(function (g) {
        return '<div role="button" tabindex="0" class="btn chip' + (chip === g[0] ? ' on' : '') + '" data-c="' + g[0] + '" data-tip="Lọc gradient theo nhóm trong Flex ULTIMATE.">' + g[1] + '</div>';
      }).join('') + '<div role="button" tabindex="0" class="btn chip own" data-tip="Gõ mã màu riêng cho hai đầu dải."># Mã màu</div>';
      each(o.chips, '.chip', function (b) { b.onclick = function () { if (!b.getAttribute('data-c')) { own(); return; } chip = b.getAttribute('data-c'); render(); $(o.list).scrollTop = 0; }; });
      $(o.list).innerHTML = PALETTES.filter(function (x) { return chip === 'all' || x.group === chip; }).map(function (x) {
        var b = x.colors.length > 2 ? '<div class="gbar">' + x.colors.map(function (h) { return '<div class="cell" style="background:' + h + '"></div>'; }).join('') + '</div>'
          : '<div class="gbar" style="background:' + gradCss(x.colors, 'box') + '"></div>';
        return '<div class="card grad" data-id="' + x.id + '" data-tip="' + esc(x.name + ': ' + x.colors.join(' ') + (x.colors.length > 2 ? '. Lấy màu đầu và màu cuối, chọn lại được từng màu.' : '')) + '">' + b + '<div class="name">' + esc(x.name) + '</div></div>';
      }).join('');
      each(o.list, '.card', function (c) {
        c.onclick = function () { var x = PALETTES.find(function (y) { return y.id === c.getAttribute('data-id'); }); o.set({ c: [x.colors[0], x.colors[x.colors.length - 1]], p: x.id }); };
      });
      mark();
    }
    return { render: render, mark: mark };
  }
  var capGrad = gradPicker({
    chips: 'grad-chips', list: 'grad-list', ends: 'grad-ends',
    names: function () { return S.gradTo === 'box' ? ['Bên trái', 'Bên phải'] : ['Phía trên', 'Phía dưới']; },
    get: function () { var p = preset(); return (p && (S.colors[p.id] || {})[S.gradTo]) || null; },
    set: function (val) {
      var p = preset(); if (!p) return;
      setGrad(p, val);
      if (S.gradTo === 'hl' && S.highlight === 'none' && !(p.values || {})['Highlight All']) toast('Highlight đang là Không nên chưa thấy màu này. Chọn Keyword hoặc Karaoke.', true);
    },
  });
  $('grad-open').addEventListener('click', function () { openGrad(!S.gradOpen); });
  seg('grad-to', 'gradTo');
  $('grad-swap').addEventListener('click', function () { var p = preset(), x = p && (S.colors[p.id] || {})[S.gradTo]; if (x) setGrad(p, { c: [x.c[1], x.c[0]], p: x.p }); });
  $('grad-off').addEventListener('click', function () { var p = preset(); if (p) setGrad(p, null); });
  $('grad-paint').addEventListener('click', function () {
    var p = preset(), x = p && (S.colors[p.id] || {})[S.gradTo]; if (!x) return;
    var c = {}; c[S.gradTo] = x.c;
    applyStyle($('grad-paint'), 'Chỉ đổi màu', function () { return CX.apply('paint', { colors: c }); });
  });

  // Xem trước khi rê chuột: một ảnh sprite (lưới mọi khung) đặt đè lên ảnh tĩnh, chỉ dời vị trí → không đổi src nên không nháy.
  // Khung hình tính theo đồng hồ, vẽ theo nhịp màn hình: máy bận thì bỏ bớt khung chứ không chạy chậm lại.
  // Chỉ tải sprite lúc rê chuột và gỡ ngay khi rời chuột → bộ nhớ không phụ thuộc số ô trong thư viện.
  // a: { sheet, src } (ảnh tô theo màu) · hiệu ứng chữ (sprite phủ cả ô) · kiểu chữ (sprite nằm đúng khung ảnh tĩnh). loops: tự dừng sau bấy nhiêu vòng.
  function startPlay(c, a, loops) {
    stopPlay();
    var th = c && (c.classList.contains('mini') ? c : c.querySelector('.thumb')), style = !!(a.tintUrl || a.spriteUrl), sp = a.sheet || (style ? a.preview : a.sprite), frames = sp && (sp.frames || a.frames), fps = (sp && sp.fps) || 10;
    if (!th || !sp || !frames) return;
    var box = style ? { width: TW, height: TH } : th.getBoundingClientRect(), tw = box.width, thH = box.height;
    if (!tw) return;
    var host = th;
    if (style) { host = document.createElement('div'); host.setAttribute('style', THUMB_IMG + ';overflow:hidden'); th.appendChild(host); }
    var fh = tw * sp.ch / sp.cw, top0 = (thH - fh) / 2;
    var img = document.createElement('img');
    img.className = 'spr';
    img.setAttribute('style', 'position:absolute;max-width:none;object-fit:fill;visibility:hidden');   // đặt thẳng, xem THUMB_IMG
    img.style.width = (sp.cols * tw) + 'px'; img.style.height = (sp.rows * fh) + 'px';
    img.style.left = '0px'; img.style.top = top0 + 'px';
    var me = { c: c, img: style ? host : img }, t0 = 0, last = 0;
    function show() { if (t0) return; t0 = performance.now(); img.style.visibility = 'visible'; }
    img.onload = show;
    img.src = a.src || (a.tintUrl ? tintSrc(a, true, c === $('style-mini')) : style ? CX.BASE + a.spriteUrl : CX.sprite(a.pic));
    host.appendChild(img);
    function tick() {
      if (S.play !== me) return;
      requestAnimationFrame(tick);
      if (!t0) { if (img.complete && img.naturalWidth) show(); return; }
      var f = Math.floor((performance.now() - t0) * fps / 1000), i = f % frames;
      if (loops && f >= frames * loops) { stopPlay(); return; }
      if (i === last) return;
      var k = sp.seq ? sp.seq[i] : i, was = sp.seq ? sp.seq[last] : last;
      last = i; if (k === was) return;
      img.style.left = (-(k % sp.cols) * tw) + 'px';
      img.style.top = (top0 - Math.floor(k / sp.cols) * fh) + 'px';
    }
    S.play = me; c.classList.add('playing'); requestAnimationFrame(tick);
  }
  function stopPlay() {
    if (!S.play) return;
    if (S.play.img.parentNode) S.play.img.parentNode.removeChild(S.play.img);
    S.play.c.classList.remove('playing');
    S.play = null;
  }
  // Ô tick tự vẽ (checkbox native của UXP to, lệch chữ và dính viền ô nhập). Đọc giá trị qua el.checked như input.
  Array.prototype.forEach.call(R.querySelectorAll('.cb[role="checkbox"]'), function (b) {
    var key = 'cx.cb.' + b.id, v = localStorage.getItem(key);
    b.checked = v === null ? b.getAttribute('aria-checked') === 'true' : v === '1';
    b.setAttribute('aria-checked', String(b.checked));
    function tog() { b.checked = !b.checked; b.setAttribute('aria-checked', String(b.checked)); localStorage.setItem(key, b.checked ? '1' : '0'); }
    b.addEventListener('click', tog);
    b.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); tog(); } });
  });
  seg('lib', 'lib', function () { $('search').value = ''; R.querySelector('main').scrollTop = 0; renderGrid(); });
  $('style-mini').addEventListener('mouseenter', function () { var p = preset(); if (p && p.tintUrl) startPlay($('style-mini'), p); });
  $('style-mini').addEventListener('mouseleave', stopPlay);
  $('search').addEventListener('input', renderGrid);
  // Về đúng mục 2 của tab Tạo caption: ở đó thấy màu thật và đổi được màu, highlight, cách ngắt dòng.
  function goCreate() {
    var p = preset();
    if (!p) { toast('Bấm chọn một kiểu chữ trước', true); return; }
    if (!p.ok) { toast('Kiểu "' + p.name + '" chưa dùng được: ' + p.errors.join('; '), true); return; }
    showTab('create');
    // Chờ trang mới có kích thước rồi mới cuộn; lần hai phòng khi lần đầu trang chưa vẽ xong.
    // UXP cho cuộn quá đáy (hở khoảng trống) nên phải tự chặn.
    [60, 200].forEach(function (ms) {
      setTimeout(function () {
        var m = R.querySelector('main'), st = $('style-mini').closest('.step');
        if (!st.getBoundingClientRect().height) return;   // người dùng đã sang tab khác
        var y = m.scrollTop + st.getBoundingClientRect().top - m.getBoundingClientRect().top - 8;
        m.scrollTop = Math.max(0, Math.min(y, m.scrollHeight - m.clientHeight));
      }, ms);
    });
  }
  $('use-style').addEventListener('click', goCreate);
  // Add to Timeline: đang xem Style → chữ đứng yên, đang xem Animation → kèm animation đang chọn. Đặt xong chọn luôn clip đó để sửa tiếp.
  $('add-style').addEventListener('click', async function () {
    var p = preset(), id = S.lib === 'anim' ? S.animId : '', lock = ['add-style', 'replace-sel', 'replace-all', 'run'];
    if (S.running || isDis($('add-style'))) return;
    if (!p) { toast('Bấm chọn một kiểu chữ trước', true); return; }
    if (!p.ok) { toast('Kiểu "' + p.name + '" chưa dùng được: ' + p.errors.join('; '), true); return; }
    S.running = true; lock.forEach(function (k) { dis($(k), true); }); $('add-style').textContent = 'Đang đặt…';
    try {
      var r = await CX.apply('add', {}, p.id, id), a = animOf(id, p), bad = (r.failed || [])[0];
      if (bad) throw new Error(bad.error);
      try { await TL.pick([{ track: Number(r.track.slice(1)) - 1, start: r.start }]); } catch (e1) { /* clip vẫn đã đặt xong */ }
      toast('Đã đặt "' + p.name + '"' + (a ? ' + ' + a.name : ', không animation') + ' ở ' + r.track);
    } catch (e) { toast(e.message, true); } finally {
      S.running = false; lock.forEach(function (k) { dis($(k), false); }); $('add-style').textContent = 'Add to Timeline';
    }
  });

  // ---------- Replace Selection / Replace All ----------
  // Mặc định: track của lần Tạo caption trước, không có thì track video trên cùng.
  function replaceTracks() {
    var n = S.tl ? S.tl.videoTracks : 0, last = (S.last && S.last.track) || $('dest').value, o = '', sel = $('replace-track');
    if (!/^V\d+$/.test(last) || Number(last.slice(1)) > n) last = 'V' + n;
    for (var i = 1; i <= n; i++) o += '<option value="V' + i + '">Track ' + i + ' (V' + i + ')</option>';
    sel.innerHTML = o || '<option value="">Chưa mở sequence</option>';
    if (n) sel.value = last; else fixSelects();
  }
  $('replace-more').addEventListener('click', async function () {
    var open = $('replace-menu').classList.contains('hidden');
    $('replace-menu').classList.toggle('hidden', !open);
    $('replace-more').textContent = open ? '▴' : '▾';
    if (!open) return;
    replaceTracks();
    await loadTimeline(); replaceTracks();
  });
  // colors: null = màu gốc của kiểu (tab Kiểu chữ) ; colorsOf(…) = màu đang thấy ở mục 2 của Tạo caption.
  async function replace(args, btn, label, own) {
    if (S.running || isDis(btn)) return;
    var p = preset(), colors = own && p ? colorsOf(p.id) : null, lock = ['add-style', 'replace-sel', 'replace-all', 'run', 'grad-full', 'grad-paint', 'par-full'];
    if (!p) { toast('Bấm chọn một kiểu chữ trước', true); return; }
    if (!p.ok) { toast('Kiểu "' + p.name + '" chưa dùng được: ' + p.errors.join('; '), true); return; }
    S.running = true; lock.forEach(function (k) { dis($(k), true); }); btn.textContent = 'Đang đổi…';
    try {
      var was = []; if (args.scope === 'selected') { try { was = await TL.picked(); } catch (e1) { /* chỉ để chọn lại sau */ } }
      var r = await CX.apply('replace', args, p.id, S.animId, colors), an = animOf(S.animId), bad = (r.failed || []).length, left = await TL.moveBack(r.moved);
      try { await TL.pick(was); } catch (e2) { /* clip vẫn đã đổi xong */ }
      if (args.scope === 'track' && S.last && S.last.track === args.track) { S.last.presetId = p.id; S.last.animId = S.animId; localStorage.setItem('cx.last.' + S.last.seq, JSON.stringify(S.last)); }
      toast('Đã đổi ' + r.changed + ' caption sang "' + p.name + '"' + (an ? ' + ' + an.name : '') +
        (left ? ' · ' + left + ' clip nằm ở V' + r.moved[0].from + ' để không đè clip đứng sau' : '') +
        (colors ? ' + ' + (colors.over ? 'thông số đã chỉnh' : 'màu đã chọn') : '') +
        (bad ? ' · ' + bad + ' clip lỗi: ' + r.failed[0].error : ''), !!bad);
    } catch (e) { toast(e.message, true); } finally {
      S.running = false; lock.forEach(function (k) { dis($(k), false); }); renderGradBox(); renderParams(); btn.textContent = label;
    }
  }
  $('replace-sel').addEventListener('click', function () { replace({ scope: 'selected' }, $('replace-sel'), 'Replace Selection'); });
  $('grad-full').addEventListener('click', function () { replace({ scope: 'selected' }, $('grad-full'), 'Đổi cả kiểu + màu', true); });
  $('replace-all').addEventListener('click', function () {
    var t = $('replace-track').value;
    if (!/^V\d+$/.test(t)) { toast('Mở sequence rồi chọn track cần đổi', true); return; }
    replace({ scope: 'track', track: t }, $('replace-all'), 'Replace All');
  });

  // ---------- sửa chữ ----------
  // S.edit = { sequence, rows, other } đọc thẳng từ timeline; S.drafts[khoá dòng] = chữ đang sửa dở hoặc chưa lưu được.
  // Bấm Enter hoặc rời ô là ghi đúng dòng đó lên timeline; server trả lại dòng sau khi ghi nên không phải đọc lại cả danh sách.
  function rowKey(r) { return S.edit.sequence + '|' + r.track + '|' + r.start.toFixed(3) + '|' + r.text; }
  function dirty(r) { var d = S.drafts[rowKey(r)]; return d !== undefined && !!d.trim() && d !== r.show; }
  function edits() { return S.edit ? S.edit.rows.filter(dirty) : []; }
  function editCount(msg) {
    var n = edits().length;
    $('edit-state').textContent = S.saving ? 'Đang lưu…' : n ? n + ' dòng chưa lưu' : msg || S.savedMsg || 'Bấm Enter hoặc bấm ra ngoài ô là tự lưu lên timeline';
    $('do-update').classList.toggle('hidden', !n || !!S.saving);
  }
  function rowErr(i, msg) {
    var x = $('edit-list').querySelector('.eerr[data-e="' + i + '"]'); if (!x) return;
    x.textContent = msg ? soft(msg) : ''; x.classList.toggle('hidden', !msg);
  }
  function renderEdit(msg) {
    var e = S.edit, el = $('edit-list'), track = 0;
    if (!e) { $('edit-title').textContent = msg || 'Đang đọc caption trên timeline…'; $('edit-hint').textContent = ''; el.innerHTML = ''; editCount(' '); return; }
    $('edit-title').textContent = soft(e.rows.length + ' caption trên "' + e.sequence + '"');
    $('edit-hint').textContent = e.rows.length ? 'Sửa chữ ngay trong ô, bấm Enter để lưu và xuống dòng kế, Esc để bỏ. Bấm vào timecode để nhảy tới caption đó. Từ nằm giữa hai *dấu sao* là từ được highlight, dấu | là chỗ xuống dòng.'
      : 'Tab này hiện caption do Crossianeer tạo và MOGRT Text All-In-One bạn tự kéo vào.' + (e.other ? ' Sequence này có ' + e.other + ' clip chữ làm bằng mẫu khác, không sửa được ở đây.' : '');
    el.innerHTML = e.rows.map(function (r, i) {
      var head = r.track === track ? '' : '<div class="etrack">Track V' + r.track + '</div>', d = S.drafts[rowKey(r)], v = d === undefined ? r.show : d; track = r.track;
      return head + '<div class="erow"><span class="t" data-t="' + r.start + '" data-tip="Nhảy tới caption này trên timeline.">' + fmt(r.start) + '</span><input data-i="' + i + '"' + (v !== r.show ? ' class="changed"' : '') + (r.text.trim() ? '' : ' placeholder="(caption đang trống)"') + ' value="' + esc(v) + '"></div><div class="eerr hidden" data-e="' + i + '"></div>';
    }).join('');
    var ins = el.querySelectorAll('input');
    Array.prototype.forEach.call(ins, function (inp, i) {
      var r = e.rows[i], save = function () { saveRow(e, i, inp); };
      inp.addEventListener('input', function () { S.drafts[rowKey(r)] = inp.value; inp.classList.toggle('changed', inp.value !== r.show); S.savedMsg = ''; editCount(); });
      inp.addEventListener('change', save); inp.addEventListener('blur', save);
      inp.addEventListener('keydown', function (k) {
        if (k.isComposing) return;   // đang gõ dở dấu tiếng Việt
        if (k.key === 'Enter') { k.preventDefault(); save(); setTimeout(function () { if (ins[i + 1]) ins[i + 1].focus(); else inp.blur(); }, 30); }
        else if (k.key === 'Escape') { delete S.drafts[rowKey(r)]; inp.value = r.show; inp.classList.remove('changed'); rowErr(i, ''); editCount(); }
      });
    });
    Array.prototype.forEach.call(el.querySelectorAll('.t'), function (t) {
      t.addEventListener('click', function () { CX.apply('seek', { t: Number(t.getAttribute('data-t')) }).catch(function (x) { toast(x.message, true); }); });
    });
    editCount(e.rows.length ? '' : ' ');
  }
  // Đọc danh sách và ghi từng dòng đi chung một hàng: không bao giờ hiện lại danh sách đã đọc trước lúc ghi.
  var editQ = Promise.resolve();
  function inEditQ(fn) { editQ = editQ.then(fn, fn); return editQ; }
  function saveRow(e, i, inp) {
    var r = e.rows[i];
    if (S.edit !== e) return editQ;
    if (S.drafts[rowKey(r)] !== undefined && !inp.value.trim() && r.show) {   // xoá trắng ô: không ghi caption rỗng
      delete S.drafts[rowKey(r)]; inp.value = r.show; inp.classList.remove('changed'); editCount(); toast('Ô trống nên giữ chữ cũ. Muốn bỏ caption thì xoá clip trên timeline.', true); return editQ;
    }
    if (!dirty(r)) return editQ;
    return inEditQ(async function () {
      while (S.running) await new Promise(function (ok) { setTimeout(ok, 200); });   // đang tạo caption / Replace: chờ xong
      if (S.edit !== e || !dirty(r)) return;   // danh sách đã đọc lại (nháp vẫn giữ), hoặc lần lưu trước đã ghi rồi
      var key = rowKey(r), text = S.drafts[key];
      S.saving = true; editCount(); rowErr(i, '');
      try {
        var res = await CX.apply('edit', { sequence: e.sequence, edits: [{ row: r, text: text }] });
        if (res.failed) throw new Error(res.errors[0]);
        if (res.notFound || !res.rows) throw new Error('Caption này đã bị dời hoặc sửa trên timeline. Bấm ⟳ để đọc lại danh sách.');
        var later = S.drafts[key]; delete S.drafts[key]; Object.assign(r, res.rows[0]);
        if (later !== text) S.drafts[rowKey(r)] = later;   // vừa lưu vừa gõ tiếp: phần gõ thêm vẫn là nháp
        else if (inp.value === text) inp.value = r.show;
        inp.classList.toggle('changed', inp.value !== r.show); S.savedMsg = 'Đã lưu dòng ' + fmt(r.start) + ' lên timeline';
      } catch (x) { rowErr(i, 'Chưa lưu được: ' + x.message); }
      S.saving = false; editCount();
    });
  }
  function saveAll() { var e = S.edit; if (e) Array.prototype.forEach.call($('edit-list').querySelectorAll('input'), function (inp, i) { if (dirty(e.rows[i])) saveRow(e, i, inp); }); return editQ; }
  async function loadEdit() {
    var my = loadEdit.n = (loadEdit.n || 0) + 1;
    if (!S.edit) renderEdit();
    await inEditQ(async function () {
      if (my !== loadEdit.n) return;
      try { var r = await CX.apply('list', {}); if (my !== loadEdit.n) return; S.edit = r; S.savedMsg = ''; renderEdit(); }
      catch (x) { if (my === loadEdit.n) { S.edit = null; renderEdit(x.message); } }
    });
  }
  $('edit-refresh').addEventListener('click', function () { loadEdit(); });
  // Mở sequence khác khi đang ở tab này → đọc lại (chữ sửa dở của sequence cũ vẫn nằm trong S.drafts).
  setInterval(async function () {
    if (!live() || S.still || S.running || !$('page-update').classList.contains('on')) return;
    var n = await TL.active();
    if (n && !S.running && n !== S.seenSeq) { S.seenSeq = n; if (!S.edit || S.edit.sequence !== n) loadEdit(); }
  }, 1500);
  $('do-update').addEventListener('click', saveAll);

  // ---------- công cụ ----------
  $('copy-style').addEventListener('click', async function () {
    try {
      var r = await CX.apply('readSelected', {});
      if (!r.count) { toast('Chọn một clip caption trên timeline rồi bấm Copy style', true); return; }
      S.copied = r.fields; toast('Đã chép style (' + Object.keys(r.fields).length + ' thông số)');
    } catch (e) { toast(e.message, true); }
  });
  // Áp cho cả sequence có thể mất vài chục giây → khoá các nút ghi timeline, đổi chữ nút để biết đang chạy.
  async function applyStyle(btn, label, job) {
    if (S.running || isDis(btn)) return;
    var lock = ['grad-paint', 'grad-full', 'paste-style', 'sync-all', 'add-style', 'replace-sel', 'replace-all', 'run'], was = lock.map(function (id) { return isDis($(id)); });
    S.running = true; lock.forEach(function (id) { dis($(id), true); }); btn.textContent = 'Đang áp…';
    try {
      var r = await job();
      if (r) toast('Đã áp style cho ' + r.changed + ' caption' + (r.failed ? ' · ' + r.failed + ' clip lỗi: ' + (r.errors || [])[0] : ''), !!r.failed);
    } catch (e) { toast(e.message, true); } finally {
      S.running = false; lock.forEach(function (id, i) { dis($(id), was[i]); }); btn.textContent = label;
    }
  }
  $('paste-style').addEventListener('click', function () {
    if (!S.copied) { toast('Chưa chép style nào — chọn clip mẫu rồi bấm Copy style', true); return; }
    applyStyle($('paste-style'), 'Paste style', function () { return CX.apply('applyStyle', { scope: 'selected', params: S.copied }); });
  });
  $('sync-all').addEventListener('click', function () {
    applyStyle($('sync-all'), 'Paste tất cả', async function () {
      var params = S.copied;
      if (!params) { var r0 = await CX.apply('readSelected', {}); params = r0.count ? r0.fields : null; }
      if (!params) { toast('Chọn một clip caption làm mẫu (hoặc Copy style trước) rồi bấm lại', true); return null; }
      return CX.apply('applyStyle', { scope: 'all', params: params });
    });
  });

  // ---------- cài đặt + hướng dẫn ----------
  $('open-settings').addEventListener('click', async function () {
    var c = {}; try { c = await CX.config(); } catch (e) { toast(e.message, true); return; }
    dialog('Cài đặt', '<p>Kiểu chữ và animation đã nằm sẵn trong Crossianeer, bạn không cần chọn thư mục nào.</p>' +
      '<p>Ô này chỉ dùng khi bạn tự thêm Style riêng làm từ <b>Text All-In-One v&lt;N&gt;.mogrt</b>. Để trống thì tự tìm thư mục chung của team trên Google Drive.</p>' +
      '<input id="cfg-dir" style="width:100%">', async function () {
      await CX.saveConfig({ mogrtDir: $('cfg-dir').value.trim() });
      await loadPresets(); ping(); toast('Đã lưu cài đặt');
    });
    $('cfg-dir').value = c.mogrtDir || '';
  });
  $('open-help').addEventListener('click', function () {
    dialog('Hướng dẫn nhanh', '<p><b>1.</b> Dán script (mỗi dòng một caption, bọc *keyword* để highlight), kiểm tra track voice.</p>' +
      '<p><b>2.</b> Chọn kiểu chữ và animation. Mỗi Style có animation và thông số riêng; mở <b>Thông số</b> để đổi màu, cỡ chữ, viền, box…</p><p><b>3.</b> Bấm <b>Tạo caption</b>. Câu không nghe thấy sẽ bị gạch, lời nói thêm hiện màu vàng; bấm vào dòng để nhảy tới chỗ đó.</p>' +
      '<p>Sửa chữ sau khi tạo: tab <b>Sửa chữ</b>. Đổi kiểu cho caption đã tạo: chọn clip trên timeline → tab <b>Kiểu chữ</b>, chọn <b>Style</b> và <b>Animation</b> → <b>Replace Selection</b>; bấm ▾ để đổi cả track.</p>' +
      '<p>Đổi màu: mục 2 của <b>Tạo caption</b>, mở <b>Thông số</b> hoặc <b>Gradient</b>. Muốn áp cho caption đã có thì chọn clip rồi bấm nút tím trong bảng đó. Ưng ý thì bấm <b>Lưu vào Của tôi</b>: có thêm một Style riêng trong tab Kiểu chữ, chỉ trên máy bạn.</p>' +
      '<p>Banner sale và nút CTA: tab <b>Banner</b>. Kéo file PNG từ Project hoặc Finder vào để thêm banner của bạn.</p>');
  });

  // ---------- panel hẹp ----------
  // Đổi bố cục theo độ rộng thật của panel (class .narrow) thay cho @media: UXP báo kích thước cửa sổ không ổn định.
  function fit() {
    var w = $('app').getBoundingClientRect().width;
    // 460: cột Công cụ chiếm 118px; hẹp hơn mức này thì vùng chính còn chật hơn cả panel nhỏ nhất (320).
    if (w > 0) R.classList.toggle('narrow', w < 460);
    sizeDialog();
    if (window.CXBanner) window.CXBanner.fit();
  }
  window.addEventListener('resize', fit);
  setInterval(function () { if (live()) fit(); }, 700);
  // Ô nhập native của UXP bị cắt HÌNH theo khung cuộn nhưng phần bị cắt VẪN nhận chuột → phần thò ra ngoài khung
  // cướp cú bấm của nút bên cạnh (vd ô sửa chữ cuối danh sách Sửa chữ đè lên "Áp cho tất cả"). Ẩn ô nào thò ra; nếu ô
  // vẫn còn thấy một phần thì vẽ hình thế chỗ bằng HTML (.nat), không thì cả ô biến mất ngay khi vừa cuộn (ô Dán script).
  // Chỉ ba khung cuộn này chứa ô nhập. Không dùng getComputedStyle: trong UXP nó tốn 12 ms mỗi lượt, đủ làm hover giật.
  function clipNatives() {
    [R.querySelector('main'), $('dlg-body'), R.querySelector('.gfx-set')].forEach(function (b) {
      var q = b.getBoundingClientRect(); if (!q.height) return;
      Array.prototype.forEach.call(b.querySelectorAll('input, select, textarea'), function (n) {
        var r = n.getBoundingClientRect(), out = r.height > 0 && (r.top < q.top - 1 || r.bottom > q.bottom + 1), v = out ? 'hidden' : '';
        if (out && r.top < q.bottom && r.bottom > q.top && !n.classList.contains('hidden')) standIn(n, r, b); else if (n.cxNat) { n.cxNat.remove(); n.cxNat = null; }
        if (n.style.visibility !== v) n.style.visibility = v;
      });
    });
  }
  // Hình thế chỗ: cùng khung, cùng chữ với ô thật. Bấm vào thì cuộn ô thật vào hẳn trong khung rồi đặt con trỏ.
  function standIn(n, r, b) {
    var g = n.cxNat, kind = n.tagName.toLowerCase(), op = kind === 'select' && n.options ? n.options[n.selectedIndex] : null;
    var text = kind === 'select' ? (op ? op.textContent : '') : n.value, hint = !text && kind !== 'select', y = kind === 'textarea' ? n.scrollTop || 0 : 0;
    if (hint) text = n.getAttribute('placeholder') || '';
    if (!g) {
      g = n.cxNat = document.createElement('div');
      if (n.getAttribute('data-tip')) g.setAttribute('data-tip', n.getAttribute('data-tip'));
      g.addEventListener('click', function () {
        var c = b.getBoundingClientRect(), t = n.getBoundingClientRect();
        b.scrollTop += t.top < c.top ? t.top - c.top - 8 : t.bottom - c.bottom + 8;
        setTimeout(function () { clipNatives(); if (kind !== 'select') n.focus(); }, 80);
      });
      n.parentElement.classList.add('nat-in'); n.parentElement.appendChild(g);
    }
    var p = n.parentElement.getBoundingClientRect(), key = [r.left - p.left, r.top - p.top, r.width, r.height, y, text].join('|');
    if (g.cxKey === key) return;
    g.cxKey = key;
    g.className = 'nat nat-' + kind + (hint ? ' hint' : '');
    g.setAttribute('style', 'left:' + (r.left - p.left) + 'px;top:' + (r.top - p.top) + 'px;width:' + r.width + 'px;height:' + r.height + 'px');
    // Script dài: chỉ dựng những dòng có thể thấy được trong khung.
    var lines = kind === 'textarea' ? text.split('\n').slice(0, Math.ceil((y + r.height) / 15) + 1) : [text];
    g.innerHTML = '<div class="nat-t"' + (y ? ' style="margin-top:' + -y + 'px"' : '') + '>' + lines.map(function (l) { return '<div>' + (esc(soft(l)) || '&nbsp;') + '</div>'; }).join('') + '</div>' + (kind === 'select' ? '<div class="nat-v"><svg width="12" height="8" viewBox="0 0 12 8"><path d="M1.2 0.4L6 5.2 10.8 0.4 12 1.6 6 7.6 0 1.6z" fill="#c8c8c8"/></svg></div>' : '');
  }
  [R.querySelector('main'), $('dlg-body'), R.querySelector('.gfx-set')].forEach(function (b) { b.addEventListener('scroll', function () { if (live()) clipNatives(); }); });
  setInterval(function () { if (live()) clipNatives(); }, 200);
  // Khung cuộn native của UXP hỏng khi nội dung đang phải cuộn co lại vừa khung (vd Dán script → Tự nghe): cả khung
  // KHÔNG nhận cú bấm nào nữa, bấm lại Dán script / File SRT như không. Hết chỗ cuộn thì tắt hẳn cuộn, cần cuộn thì bật lại.
  function fitScroll() {
    [R.querySelector('main'), R.querySelector('.tools'), $('dlg-body'), $('grad-list'), $('gb-list'), R.querySelector('.gfx-set')].forEach(function (b) {
      if (!b || !b.clientHeight) return;
      var need = b.scrollHeight > b.clientHeight + 1, v = need ? '' : 'hidden';
      if (b.style.overflowY === v) return;
      // Đang tắt cuộn mà code gán scrollTop: UXP chỉ đổi con số, hình không cuộn → toạ độ lệch với cái đang thấy.
      // Bật cuộn lại thì cuộn thật tới đúng chỗ đã gán.
      var y = need ? b.scrollTop : 0;
      b.scrollTop = 0; b.style.overflowY = v;
      if (y) setTimeout(function () { b.scrollTop = Math.min(y, Math.max(0, b.scrollHeight - b.clientHeight)); }, 60);
    });
  }
  setInterval(function () { if (live()) fitScroll(); }, 100);
  fit();

  // Móc cho test giao diện (scripts/ui-audit.mjs): dựng trạng thái mà không cần chạy thật.
  window.CXUI = { S: S, loadTimeline: loadTimeline, showUpdate: showUpdate, dis: dis, isDis: isDis, esc: esc, soft: soft, visible: visible, startPlay: startPlay, stopPlay: stopPlay, loadPresets: loadPresets, renderResult: renderResult, renderGrid: renderGrid, renderEdit: renderEdit, toast: toast, dialog: dialog, closeDialog: closeDialog, showTab: showTab, progress: progress, fit: fit, summary: summary, openGrad: openGrad, softImg: softImg, gradPicker: gradPicker, gradCss: gradCss, tintSrc: tintSrc };

  // ---------- khởi động ----------
  // Chạy riêng: khởi động ngay. Nhúng (data-lazy): đợi tới lần đầu mở tab, không làm plugin chủ mở chậm đi.
  var started = false;
  window.CXStart = async function () {
    if (started) return; started = true;
    summary();
    try { await CX.session(); } catch (e) { /* server chưa chạy: ping sẽ báo */ }
    ping(); setInterval(function () { if (live()) ping(); }, 5000);
    try { S.colors = JSON.parse(localStorage.getItem('cx.colors') || '{}') || {}; } catch (e) { S.colors = {}; }
    await loadPresets();
    await loadTimeline();
  };
  if (!R.hasAttribute('data-lazy')) window.CXStart();
}());
