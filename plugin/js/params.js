// plugin/js/params.js — bảng Thông số ở mục 2 của Tạo caption: chỉ hiện đúng những gì Style đang chọn có (server gửi kèm trong "controls").
/* global CXPicker */
/* exported CXParams */
var CXParams = (function () {
  'use strict';
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function toHex(c) { return typeof c === 'string' ? c : '#' + (c || [1, 1, 1]).slice(0, 3).map(function (x) { return ('0' + Math.round(x * 255).toString(16)).slice(-2); }).join(''); }
  function round(v) { return Math.round(v * 10) / 10; }
  // Gõ số: nhận "12,5", ngoài khoảng thì kéo về biên; không phải số → null.
  function num(text, min, max) { var t = String(text).trim().replace(',', '.'), n = Number(t); return !t || !isFinite(n) ? null : Math.min(max, Math.max(min, round(n))); }

  // o: { seg, list, pick: 3 khung ; style() → { id, controls } | null ; value(key) → giá trị đang dùng ; own(key) → đã chỉnh chưa ;
  //      set(key, giá trị hoặc null = về gốc) ; live(key, giá trị) khi đang kéo ; snap() → hàm trả mọi thông số về như lúc gọi }
  function create(o) {
    var shown = '', group = '', open = '', cp = null, drag = null;
    function groups() { var s = o.style(); return (s && s.controls) || []; }
    function item(key) { var r = null; groups().forEach(function (g) { g.items.forEach(function (i) { if (i.key === key) r = i; }); }); return r; }
    function rows() { return Array.prototype.slice.call(o.list.querySelectorAll('.prow')); }
    function closePick() { open = ''; if (cp) cp.reset(); o.pick.classList.add('hidden'); }
    function paint(row, i, v) {
      var q = function (c) { return row.querySelector(c); };
      row.classList.toggle('mine', o.own(i.key));
      if (i.type === 'color') { q('.sw').style.background = toHex(v); q('.pv').textContent = toHex(v).toUpperCase(); q('.sw').classList.toggle('on', open === i.key); }
      else if (i.type === 'check') { q('.ptog').textContent = v ? 'Bật' : 'Tắt'; q('.ptog').classList.toggle('on', !!v); }
      else { q('.pfill').style.width = (i.max > i.min ? Math.max(0, Math.min(1, (v - i.min) / (i.max - i.min))) * 100 : 0) + '%'; if (document.activeElement !== q('input')) q('input').value = String(round(v)); }
    }
    // Style hoặc nhóm khác → dựng lại hàng; còn lại chỉ cập nhật giá trị tại chỗ.
    function render() {
      var gs = groups(), s = o.style(), g = gs.find(function (x) { return x.id === group; }) || gs[0];
      if (!g) { o.seg.innerHTML = ''; o.list.innerHTML = ''; shown = ''; closePick(); return; }
      group = g.id;
      var key = s.id + '|' + group;
      if (key !== shown) {
        shown = key; closePick();
        o.seg.innerHTML = gs.map(function (x) { return '<div role="button" tabindex="0" class="btn' + (x.id === group ? ' on' : '') + '" data-g="' + x.id + '">' + esc(x.label) + '</div>'; }).join('');
        o.seg.classList.toggle('hidden', gs.length < 2);
        o.list.innerHTML = g.items.map(function (i) {
          var c = i.type === 'color' ? '<div role="button" tabindex="0" class="sw" data-tip="Bấm để chọn màu khác."></div><span class="pv"></span><span class="spacer"></span>'
            : i.type === 'check' ? '<div role="button" tabindex="0" class="btn ptog"></div><span class="spacer"></span>'
              : '<div class="pbar" data-tip="Kéo để đổi, từ ' + round(i.min) + ' đến ' + round(i.max) + '."><div class="ptrack"></div><div class="pfill"></div></div><input class="num-in" maxlength="6" data-tip="Gõ số rồi bấm Enter.">';
          return '<div class="prow" data-k="' + esc(i.key) + '"><span class="plb">' + esc(i.label) + '</span>' + c + '<div role="button" tabindex="0" class="btn pback" data-tip="Trả ô này về giá trị gốc của Style.">↺</div></div>';
        }).join('');
        rows().forEach(wire);
      }
      rows().forEach(function (r) { var i = item(r.getAttribute('data-k')); if (i) paint(r, i, o.value(i.key)); });
      if (cp && open) cp.sync();
    }
    function wire(row) {
      var k = row.getAttribute('data-k'), i = item(k), q = function (c) { return row.querySelector(c); };
      q('.pback').addEventListener('click', function () { o.set(k, null); });
      if (i.type === 'color') q('.sw').addEventListener('click', function () {
        if (open === k) { closePick(); render(); return; }
        if (cp) cp.reset();
        open = k; o.pick.classList.remove('hidden');
        if (!cp) cp = CXPicker.create({ box: o.pick, get: function () { return open ? toHex(o.value(open)) : '#ffffff'; }, live: function (h) { live(open, h); }, set: function (h) { if (open) o.set(open, h); }, undo: o.snap, close: function () { closePick(); render(); } });
        render();
      });
      else if (i.type === 'check') q('.ptog').addEventListener('click', function () { o.set(k, !o.value(k)); });
      else {
        var inp = q('input');
        q('.pbar').addEventListener('mousedown', function (e) { if (e.button) return; e.preventDefault(); drag = { k: k, i: i, bar: q('.pbar'), v: null }; at(e); });
        var typed = function () { var v = num(inp.value, i.min, i.max); if (v === null || v === round(o.value(k))) { inp.value = String(round(o.value(k))); return; } inp.value = String(v); o.set(k, v); };
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); typed(); } });
        inp.addEventListener('change', typed);
      }
    }
    // Đang kéo: chỉ vẽ lại đúng hàng đó, thả chuột mới lưu.
    function live(k, v) { rows().forEach(function (r) { if (r.getAttribute('data-k') === k) paint(r, item(k), v); }); }
    function at(e) {
      var r = drag.bar.getBoundingClientRect(), x = r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
      drag.v = Math.round(drag.i.min + x * (drag.i.max - drag.i.min)); live(drag.k, drag.v);
    }
    function end() { if (!drag) return; var d = drag; drag = null; if (d.v !== null) o.set(d.k, d.v); }
    document.addEventListener('mousemove', function (e) { if (!drag) return; if (e.buttons === 0) end(); else at(e); });   // thả chuột ngoài panel: không nhận được mouseup
    document.addEventListener('mouseup', end);
    o.seg.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('[data-g]') : null; if (b) { group = b.getAttribute('data-g'); render(); } });
    return { render: render };
  }
  return { create: create, num: num, toHex: toHex };
}());
if (typeof module !== 'undefined') module.exports = CXParams;
