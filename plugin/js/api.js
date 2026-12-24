// plugin/js/api.js — gọi server Crossianeer (127.0.0.1:3040).
/* exported CX */
var CX = (function () {
  'use strict';
  var BASE = 'http://localhost:3040'; // UXP không khớp quyền mạng theo IP, phải dùng localhost
  var token = '';

  async function req(method, p, body) {
    var headers = { 'Content-Type': 'application/json' };
    if (token) headers['X-Crossianeer-Token'] = token;
    var r;
    try {
      r = await fetch(BASE + p, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      throw new Error('Không kết nối được Crossianeer server. Mở lại Premiere hoặc chạy lại installer.');
    }
    var j = {};
    try { j = await r.json(); } catch (e) { /* không phải JSON */ }
    if (!r.ok) throw new Error(j.error || ('Lỗi ' + r.status));
    return j;
  }

  return {
    BASE: BASE,
    health: function () { return req('GET', '/health'); },
    session: async function () { token = (await req('GET', '/session')).token; },
    captions: function (b) { return req('POST', '/captions', b); },
    recompute: function (b) { return req('POST', '/recompute', b); },
    update: function () { return req('POST', '/update'); },
    cancel: function () { return req('POST', '/cancel'); },
    saveStyle: function (b) { return req('POST', '/styles/save', b); },
    renameStyle: function (id, name) { return req('POST', '/styles/rename', { id: id, name: name }); },
    removeStyle: function (id) { return req('POST', '/styles/remove', { id: id }); },
    presets: function () { return req('GET', '/presets'); },
    config: function () { return req('GET', '/config'); },
    saveConfig: function (b) { return req('POST', '/config', b); },
    graphics: function () { return req('GET', '/graphics'); },
    addBanner: function (paths) { return req('POST', '/graphics/add', { paths: paths }); },
    removeBanner: function (id) { return req('POST', '/graphics/remove', { id: id }); },
    putGraphic: function (b) { return req('POST', '/graphics/put', b); },
    pickColor: function () { return req('POST', '/color/pick'); },
    graphicImage: function (id, sprite) { return BASE + '/graphics/image?id=' + encodeURIComponent(id) + (sprite ? '&sprite=1' : ''); },
    split: function (b) { return req('POST', '/split', b); },
    apply: function (op, args, presetId, animId, colors) { return req('POST', '/mogrt/apply', { op: op, args: args, presetId: presetId, animId: animId || '', colors: colors || null }); },
    // Ảnh button tô theo màu đang chọn; fx "xuất hiện-lặp" → cả đoạn chuyển động, không có → ảnh tĩnh.
    graphicTint: function (x, c, fx) { return BASE + '/graphics/tint?id=' + encodeURIComponent(x.img) + '&v=' + x.tint + '&c=' + c.join('-').replace(/#/g, '') + (fx ? '&fx=' + fx : ''); },
    sprite: function (id) { return BASE + '/anims/sprite?id=' + encodeURIComponent(id); },
    animFrame: function (id, i) { return BASE + '/anims/frame?id=' + encodeURIComponent(id) + '&i=' + i; }
  };
}());
