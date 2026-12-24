// plugin/js/picker.js — bảng chọn một màu theo Color Picker của Premiere: ô vuông màu (sáng dần xuống dưới), thanh sắc màu dọc,
// ô mã HEX, màu mới / màu cũ, ống hút màu, Cancel / OK.
/* global CX, CXUI */
/* exported CXPicker */
var CXPicker = (function () {
  'use strict';
  function toRgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  function toHex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(v).toString(16)).slice(-2); }).join(''); }
  // h 0–360, s và v 0–1
  function hsv(hex) {
    var c = toRgb(hex), r = c[0] / 255, g = c[1] / 255, b = c[2] / 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    var h = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, s: mx ? d / mx : 0, v: mx };
  }
  function hex(q) {
    function f(n) { var k = (n + q.h / 60) % 6; return (q.v - q.v * q.s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; }
    return toHex([f(5), f(3), f(1)]);
  }
  function light(h) { var c = toRgb(h); return c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 > 150; }
  function parse(t) {
    var m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(t).trim()); if (!m) return '';
    var x = m[1].toLowerCase(); return '#' + (x.length === 3 ? x.replace(/./g, '$&$&') : x);
  }
  var DROP = '<svg width="16" height="16" viewBox="0 0 16 16"><path d="M13.9 2.1a1.9 1.9 0 0 0-2.7 0L9.3 4l-.9-.9-1.2 1.2.9.9-5.6 5.6L2 13.2 1.2 14l.8.8.8-.8 2.4-.5 5.6-5.6.9.9 1.2-1.2-.9-.9 1.9-1.9a1.9 1.9 0 0 0 0-2.7zM4.6 12.3l-1.3.3.3-1.3 5.4-5.4 1 1z" fill="#c8c8c8"/></svg>';

  // o: { box, get() → '#rrggbb', live(hex) khi đang kéo, set(hex) khi thả chuột, undo() → hàm trả mọi thứ về như lúc mở, close() đóng bảng }
  function create(o) {
    o.box.innerHTML = '<div class="cp-main"><div class="cp-sv" data-tip="Kéo để chọn độ đậm nhạt."><div class="cp-w"></div><div class="cp-b"></div><div class="cp-dot"></div></div>' +
      '<div class="cp-hue" data-tip="Kéo lên xuống để đổi sắc màu."><div class="cp-bar"></div><div class="cp-tick"><span>▸</span><span class="spacer"></span><span>◂</span></div></div></div>' +
      '<div class="cp-foot"><div class="cp-row"><span class="cp-sharp">#</span><input class="cp-hex" maxlength="7" data-tip="Gõ hoặc dán mã màu, ví dụ FF7A18, rồi bấm Enter.">' +
      '<div class="cp-now" data-tip="Trái: màu đang chọn. Phải: màu lúc mở bảng, bấm để lấy lại."><div class="cp-new"></div><div class="cp-old"></div></div>' +
      '<div role="button" tabindex="0" class="cp-pick" data-tip="Hút màu: bấm rồi chọn một điểm bất kỳ trên màn hình, ví dụ trong Program Monitor. Bấm Esc để thôi.">' + DROP + '</div></div>' +
      '<div class="cp-row"><div role="button" tabindex="0" class="btn cp-cancel" data-tip="Trả lại màu lúc mở bảng rồi đóng.">Cancel</div><div role="button" tabindex="0" class="btn cp-ok" data-tip="Giữ màu này và đóng bảng.">OK</div></div></div>';
    var q = function (c) { return o.box.querySelector(c); }, sv = q('.cp-sv'), hue = q('.cp-hue'), inp = q('.cp-hex'), pick = q('.cp-pick');
    var cur = hsv(o.get()), first = '', back = null, drag = null, wait = false;
    function draw() {
      var h = hex(cur);
      sv.style.backgroundColor = hex({ h: cur.h, s: 1, v: 1 });
      q('.cp-dot').style.left = (cur.s * 100) + '%'; q('.cp-dot').style.top = (cur.v * 100) + '%'; q('.cp-dot').style.borderColor = light(h) ? '#000' : '#fff';
      q('.cp-tick').style.top = (cur.h / 360 * 100) + '%';
      q('.cp-new').style.backgroundColor = h; q('.cp-old').style.backgroundColor = first || h;
      inp.value = h.slice(1).toUpperCase();
    }
    // Màu xám, đen không có sắc màu: giữ vị trí thanh sắc màu đang đứng thay vì nhảy về đỏ.
    function load(h) { var n = hsv(h); if (!n.s || !n.v) n.h = cur.h; if (!n.v) n.s = cur.s; cur = n; }
    function commit() { draw(); o.set(hex(cur)); }
    // Lần gọi đầu sau khi mở: nhớ màu cũ và cách trả lại cho Cancel.
    function sync() {
      if (!back) { first = o.get(); back = o.undo(); }
      if (hex(cur) !== o.get().toLowerCase()) load(o.get());
      draw();
    }
    function reset() { back = null; drag = null; }
    function at(e) {
      var r = drag.getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      if (drag === sv) { cur.s = x; cur.v = y; } else cur.h = Math.min(359.9, y * 360);
      draw(); o.live(hex(cur));
    }
    function end() { if (!drag) return; drag = null; commit(); }
    [sv, hue].forEach(function (el) { el.addEventListener('mousedown', function (e) { if (e.button) return; e.preventDefault(); drag = el; at(e); }); });
    document.addEventListener('mousemove', function (e) { if (!drag) return; if (e.buttons === 0) end(); else at(e); });   // thả chuột ngoài panel: không nhận được mouseup
    document.addEventListener('mouseup', end);
    function typed() { var h = parse(inp.value); if (!h) { CXUI.toast('Mã màu cần đủ 6 ký tự, ví dụ FF7A18', true); draw(); return; } if (h === hex(cur)) { draw(); return; } load(h); commit(); }
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); typed(); } });
    inp.addEventListener('change', typed);
    pick.addEventListener('click', async function () {
      if (wait) return;
      wait = true; pick.classList.add('on');
      try { var r = await CX.pickColor(); if (r.hex && back) { load(r.hex); commit(); } } catch (e) { CXUI.toast(e.message, true); }
      wait = false; pick.classList.remove('on');
    });
    q('.cp-old').addEventListener('click', function () { load(first); commit(); });
    q('.cp-cancel').addEventListener('click', function () { var b = back; reset(); if (b) b(); o.close(); });
    q('.cp-ok').addEventListener('click', function () { if (parse(inp.value) && parse(inp.value) !== hex(cur)) typed(); reset(); o.close(); });
    return { sync: sync, reset: reset };
  }
  return { create: create, hsv: hsv, hex: hex, parse: parse, light: light };
}());
if (typeof module !== 'undefined') module.exports = CXPicker;
