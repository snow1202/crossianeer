/*
 * cep-helper/jsx/host.jsx — ExtendScript của "Crossianeer MOGRT": đặt / sửa caption Text All-In-One.
 * Hợp đồng: cxCall(op, argsJson) → chuỗi JSON {"ok":true,"data":...} | {"ok":false,"error":"..."} (không ném lỗi ra ngoài).
 * ES3 ONLY. Tên toàn cục tiền tố cx / CX_.
 */
#include "cx-core.js"

var CX_VERSION = '0.1.0';

function cxFail(msg) { throw new Error(msg); }
function cxSeq() {
  if (!app.project) { cxFail('Chưa mở project'); }
  var s = app.project.activeSequence;
  if (!s) { cxFail('Chưa mở sequence nào'); }
  return s;
}
function cxFrameTime(sec, seq) { var t = new Time(); t.ticks = cxFrameTicks(sec, seq.timebase); return t; }
function cxTime(sec) { var t = new Time(); t.seconds = Number(sec); return t; }
function cxClips(track) { var out = [], i; for (i = 0; i < track.clips.numItems; i++) { out.push(track.clips[i]); } return out; }
function cxBusy(track, from, to) {
  var c = cxClips(track), i;
  for (i = 0; i < c.length; i++) { if (c[i].start.seconds < to - 0.001 && c[i].end.seconds > from + 0.001) { return true; } }
  return false;
}
function cxProps(comp) { var names = [], props = [], i; for (i = 0; i < comp.properties.numItems; i++) { props.push(comp.properties[i]); names.push(String(comp.properties[i].displayName)); } return { names: names, props: props }; }
function cxMotion(item) {
  var i, c;
  for (i = 0; i < item.components.numItems; i++) { c = item.components[i]; if (/ADBE Motion$/.test(String(c.matchName))) { return c; } }
  return null;
}

// Ghi các ô của component MOGRT. fields: { "Base Text": "chữ", "Selection Start": 2, "Base Color": [255,255,255,255], ... }
// lenient: bỏ qua ô clip không có (đổi kiểu cho clip làm từ file hiệu ứng khác nhau).
function cxSetFields(mgt, fields, lenient) {
  var P = cxProps(mgt), errs = [], key, idx, p, want, raw, nw;
  for (key in fields) {
    if (!fields.hasOwnProperty(key)) { continue; }
    want = fields[key];
    idx = cxFindParam(P.names, key);
    if (idx < 0) { if (!lenient) { errs.push('không có thông số "' + key + '"'); } continue; }
    p = P.props[idx];
    try {
      if (typeof want === 'string') {
        raw = p.getValue();
        nw = cxWriteText(raw, want);
        if (nw === null) { errs.push('"' + key + '" không phải ô chữ'); continue; }
        p.setValue(nw, true);
        if (cxReadText(p.getValue()) !== want) { errs.push('"' + key + '" ghi chữ không giữ'); }
      } else if (want && typeof want === 'object' && want.font !== undefined) {   // { font: 'Heebo-Bold', text? }: đổi font (kèm chữ)
        raw = p.getValue();
        if (want.text !== undefined) {
          raw = cxWriteText(raw, want.text);
          if (raw === null) { errs.push('"' + key + '" không phải ô chữ'); continue; }
        }
        nw = cxWriteFont(raw, want.font);
        if (nw === null) { if (!lenient) { errs.push('"' + key + '" không cho đổi font'); } nw = raw; }
        p.setValue(nw, true);
        if (want.text !== undefined && cxReadText(p.getValue()) !== want.text) { errs.push('"' + key + '" ghi chữ không giữ'); }
      } else if (want instanceof Array && want.length === 4) {
        p.setColorValue(Number(want[0]), Number(want[1]), Number(want[2]), Number(want[3]), true);
      } else {
        p.setValue(want, true);
      }
    } catch (e) { errs.push('"' + key + '": ' + (e.message || e)); }
  }
  return errs;
}

// Giờ bắt đầu của clip gần nhất đứng sau mốc sec trên track; không có → Infinity.
function cxNext(track, sec) { var c = cxClips(track), i, n = Infinity; for (i = 0; i < c.length; i++) { if (c[i].start.seconds > sec - 0.001) { n = Math.min(n, c[i].start.seconds); } } return n; }
// Thời lượng gốc của file MOGRT: chèn thử lên track trống phía sau rồi gỡ ngay.
function cxMogrtLen(seq, f, from, to) {
  var pt = cxPickTrack(seq, 'new', from, to + 3600), probe = null, d;
  try { probe = seq.importMGT(f.fsName, cxTicks(to + 1), pt, 0); } catch (e) { probe = null; }
  if (!probe) { cxFail('Premiere không chèn được MOGRT'); }
  d = probe.end.seconds - probe.start.seconds;
  probe.remove(false, false);
  return d;
}

// Track video trống trong [from, to] phía trên V1; không có thì thêm track mới (QE).
function cxPickTrack(seq, track, from, to, low) {   // low: chỉ xét từ track này trở lên
  var n = seq.videoTracks.numTracks, t, qs;
  if (track && track !== 'new') {
    t = parseInt(String(track).replace(/^V/i, ''), 10) - 1;
    if (!(t >= 0 && t < n)) { cxFail('Không có track ' + track); }
    return t;
  }
  for (t = Math.max(1, low || 1); t < n; t++) { if (!cxBusy(seq.videoTracks[t], from, to)) { return t; } }
  try { app.enableQE(); qs = qe.project.getActiveSequence(); qs.addTracks(1, n, 0); } catch (e) { /* thử đọc lại */ }
  if (seq.videoTracks.numTracks > n) { return n; }
  cxFail('Không còn track video trống phía trên V1 — thêm một track video rồi bấm lại');
}

function cxMotionVal(item) { var m = cxMotion(item); try { return m ? m.properties[0].getValue() : null; } catch (e) { return null; } }

// Caption = clip MOGRT có ô chữ. Trả null nếu không phải.
function cxCaption(item) {
  var mgt = item.getMGTComponent ? item.getMGTComponent() : null, P, i, t = -1, out, map;
  if (!mgt) { return null; }
  P = cxProps(mgt);
  t = cxFindParam(P.names, 'Base Text'); if (t < 0) { t = cxFindParam(P.names, 'Text'); }
  if (t < 0 || !cxIsText(P.props[t].getValue())) { return null; }
  out = { text: cxReadText(P.props[t].getValue()), textField: P.names[t], file: '' };
  try { out.file = String(item.projectItem.name); } catch (e) { /* không biết file → coi như khác file */ }
  t = cxFindParam(P.names, 'Auto Karaoke'); if (t >= 0) { try { out.auto = !!P.props[t].getValue(); } catch (e3) { /* bỏ */ } }
  map = { selStart: 'Selection Start', selRange: 'Selection Range', hlStart: 'Highlight Start', hlEnd: 'Highlight End' };
  for (i in map) { if (map.hasOwnProperty(i)) { t = cxFindParam(P.names, map[i]); if (t >= 0) { try { out[i] = Number(P.props[t].getValue()); } catch (e2) { /* bỏ */ } } } }
  return out;
}

// ---------- banner / button (tab Banner) ----------
// Tên clip có tiền tố riêng, KHÔNG dùng "CX · ": các lệnh caption (Áp cho tất cả, Thay caption cũ…) không được đụng tới.
var CX_GFX = { banner: 'CX Banner \u00b7 ', button: 'CX Button \u00b7 ', image: 'CX Banner PNG \u00b7 ', mogrt: 'CX Banner MOGRT \u00b7 ' };
function cxGfxOurs(item) { var n = String(item.name), k; for (k in CX_GFX) { if (CX_GFX.hasOwnProperty(k) && n.indexOf(CX_GFX[k]) === 0) { return k; } } return null; }
// Clip đặt bằng file bản cũ → phải thay clip chứ không ghi thẳng: thiếu a.mark (button cũ, menu đánh số khác) hoặc còn a.old (banner cũ, còn shadow).
function cxOldGraphic(clip, a) {
  var names = cxProps(clip.getMGTComponent()).names;
  return !!((a.mark && cxFindParam(names, a.mark) < 0) || (a.old && cxFindParam(names, a.old) >= 0));
}
function cxGfxKind(item) {
  var mgt, P;
  mgt = item.getMGTComponent ? item.getMGTComponent() : null;
  if (mgt) {   // nhận cả MOGRT Banner / Button người dùng tự kéo vào
    P = cxProps(mgt);
    if (cxFindParam(P.names, 'Discount Number') >= 0 && cxFindParam(P.names, 'Message') >= 0) { return 'banner'; }
    if (cxFindParam(P.names, 'Button Text') >= 0) { return 'button'; }
  }
  return cxGfxOurs(item);
}
// Banner nằm ở nửa trên hay nửa dưới khung hình ('' = không phân biệt).
function cxGfxSide(item, kind) {
  var P, i, v;
  if (kind === 'banner') { P = cxProps(item.getMGTComponent()); i = cxFindParam(P.names, 'Banner Position'); return i >= 0 && Number(P.props[i].getValue()) === 0 ? 'bottom' : 'top'; }
  if (kind === 'image') { v = cxMotionVal(item); return v && v[1] > 0.5 ? 'bottom' : 'top'; }
  return '';
}
// Đặt lại thì thay banner / button cũ do Crossianeer đặt ở cùng chỗ, không chồng hai lớp. Phần trước mốc from giữ lại.
function cxClearGraphic(seq, a, from, to) {
  var t, i, list, k, n = 0;
  for (t = 0; t < seq.videoTracks.numTracks; t++) {
    list = cxClips(seq.videoTracks[t]);
    for (i = list.length - 1; i >= 0; i--) {
      k = cxGfxOurs(list[i]);
      if (!k || (k === 'button') !== (a.kind === 'button') || list[i].start.seconds > to - 0.02 || list[i].end.seconds < from + 0.02) { continue; }
      if (cxGfxSide(list[i], k) !== String(a.side || '')) { continue; }
      if (list[i].start.seconds < from - 0.02) { list[i].end = cxFrameTime(from, seq); } else { list[i].remove(false, false); }
      n++;
    }
  }
  return n;
}
function cxPlaceAt(item, pos, scale) {
  var m = cxMotion(item);
  if (!m) { return; }
  if (pos) { m.properties[0].setValue([Number(pos[0]), Number(pos[1])], true); }
  if (scale) { m.properties[1].setValue(Number(scale), true); }
}
// File ảnh → project item (dùng lại nếu project đã có đúng file đó).
function cxFindMedia(bin, path) {
  var i, c, r;
  for (i = 0; i < bin.children.numItems; i++) {
    c = bin.children[i];
    if (c.type === ProjectItemType.BIN) { r = cxFindMedia(c, path); if (r) { return r; } }
    else { try { if (String(c.getMediaPath()) === path) { return c; } } catch (e) { /* sequence, title… */ } }
  }
  return null;
}
function cxImage(path) {
  var root = app.project.rootItem, it = cxFindMedia(root, path), bin = null, i;
  if (it) { return it; }
  for (i = 0; i < root.children.numItems; i++) { if (root.children[i].type === ProjectItemType.BIN && String(root.children[i].name) === 'Crossianeer Banners') { bin = root.children[i]; } }
  if (!bin) { bin = root.createBin('Crossianeer Banners'); }
  app.project.importFiles([path], true, bin, false);
  it = cxFindMedia(root, path);
  if (!it) { cxFail('Premiere không nhập được ảnh ' + path.split('/').pop()); }
  return it;
}
// Đặt một banner / button / ảnh phủ [from, to] (giây). MOGRT ngắn hơn khoảng cần phủ thì đặt nối nhiều clip liền nhau.
function cxPutGraphic(seq, a, from, to, want) {
  var f = new File(String(a.path || '')), t, i, item, errs = [], at, D = 0, clips = 0, low = 1, track, name = CX_GFX[a.kind] + a.name, end;
  if (!f.exists) { cxFail('Không thấy file ' + String(a.path).split('/').pop()); }
  if (a.kind === 'image') { D = 0; } else { D = cxMogrtLen(seq, f, from, to); }
  // importMGT ghi đè theo độ dài gốc của file → track phải trống tới hết đoạn đó.
  end = Math.max(to, D ? from + Math.ceil((to - from) / D) * D : to);
  // Button nằm trên mọi lớp đang có, không thì banner ở mép dưới che mất.
  if (a.kind === 'button') { for (i = 1; i < seq.videoTracks.numTracks; i++) { if (cxBusy(seq.videoTracks[i], from, end)) { low = i + 1; } } }
  t = want !== undefined && want >= 0 && !cxBusy(seq.videoTracks[want], from, end) ? want : cxPickTrack(seq, 'new', from, end, low);
  track = seq.videoTracks[t]; at = from;
  while (at < to - 0.02 && clips < 200) {
    item = null;
    if (a.kind === 'image') {
      track.overwriteClip(cxImage(f.fsName), cxFrameTime(at, seq));
      for (i = 0; i < track.clips.numItems; i++) { if (Math.abs(track.clips[i].start.seconds - at) < 0.05) { item = track.clips[i]; } }
    } else { try { item = seq.importMGT(f.fsName, cxFrameTicks(at, seq.timebase), t, 0); } catch (e1) { item = null; } }
    if (!item) { cxFail('Premiere không chèn được ' + a.name); }
    // stretch: file có vùng giữ nhịp, kéo dài bao nhiêu cũng còn hình. Không có thì hết độ dài gốc là mất hình → nối clip mới.
    try { item.end = cxFrameTime(D && !a.stretch ? Math.min(to, at + D) : to, seq); } catch (e2) { /* đọc lại bên dưới */ }
    try { item.name = name; } catch (e3) { /* tên chỉ để tìm lại */ }
    if (a.kind !== 'image') {
      errs = errs.concat(cxSetFields(item.getMGTComponent(), a.fields || {}));
      if (clips && a.nextFields) { errs = errs.concat(cxSetFields(item.getMGTComponent(), a.nextFields, true)); }
    }
    try { cxPlaceAt(item, a.pos, a.scale); } catch (e5) { errs.push('vị trí: ' + e5.message); }
    clips++;
    if (item.end.seconds <= at + 0.02) { break; }
    at = item.end.seconds;
  }
  return { track: 'V' + (t + 1), clips: clips, from: from, to: at, len: D, errors: errs };
}

// Add to Timeline: một clip tại playhead, trên mọi layer đang có ở đoạn đó. importMGT ghi đè theo độ dài gốc của file
// (fileLen, server đọc sẵn từ file) nên track phải trống hết đoạn dài hơn trong hai đoạn; không còn track trống thì thêm track.
function cxAddAt(seq, f, a, c) {
  var from = cxFrameTime(seq.getPlayerPosition().seconds, seq).seconds, len = c.end - c.start, D = Number(a.fileLen) || cxMogrtLen(seq, f, from, from + len);
  var to = from + Math.max(len, D, 10), low = 1, i, t, r;   // dư ra 10 giây cho chắc: file dài hơn khai báo cũng không chạm clip đứng sau
  for (i = 1; i < seq.videoTracks.numTracks; i++) { if (cxBusy(seq.videoTracks[i], from, to)) { low = i + 1; } }
  t = cxPickTrack(seq, 'new', from, to, low);
  a.add = false; a.track = 'V' + (t + 1); a.replace = false; a.onlyHere = true;
  c.start = from; c.end = cxFrameTime(from + len, seq).seconds;
  r = CX_OPS.place(a); r.start = from;
  return r;
}

var CX_OPS = {
  status: function () {
    var s = app.project ? app.project.activeSequence : null;
    return { version: CX_VERSION, app: String(app.version), project: app.project ? String(app.project.path) : null,
      sequence: s ? String(s.name) : null, videoTracks: s ? s.videoTracks.numTracks : 0,
      frame: s ? [Number(s.frameSizeHorizontal), Number(s.frameSizeVertical)] : null };
  },

  // { mogrtPath, track:'new'|'V3', clips:[{start,end,text,selStart,selRange}], params:{}, textField, startParam, rangeParam, pos:[x,y], sequence }
  place: function (a) {
    var seq = cxSeq(), t0 = new Date().getTime();
    if (a.sequence && String(seq.name) !== a.sequence) { cxFail('Sequence đang mở là "' + seq.name + '", không phải "' + a.sequence + '" — mở lại đúng sequence rồi bấm lại'); }
    var f = new File(String(a.mogrtPath || ''));
    if (!f.exists) { cxFail('Không thấy file MOGRT: ' + a.mogrtPath); }
    var clips = a.clips || [];
    if (!clips.length) { cxFail('Không có dòng caption nào để đặt'); }
    if (a.add) { return cxAddAt(seq, f, a, clips[0]); }
    // Đưa mốc về đúng khung hình như Premiere: ở 23,976 fps lệch tới 21 ms, clip liền kề bị coi là chồng lên và bị xoá nhầm.
    var from = cxFrameTime(clips[0].start, seq).seconds, to = cxFrameTime(clips[clips.length - 1].end, seq).seconds;
    var t = cxPickTrack(seq, a.track, from, to);
    if (a.track && a.track !== 'new' && a.replace) { CX_OPS.clearSpan({ track: 'V' + (t + 1), from: from, to: to }); }
    if (a.track && a.track !== 'new' && cxBusy(seq.videoTracks[t], from, to)) { cxFail('Track V' + (t + 1) + ' đã có clip trong khoảng này — chọn "Track mới" hoặc bật "Thay caption cũ"'); }
    var placed = 0, failed = [], moved = [], i, c, item, mgt, fields, k, errs, mo, tr, spill = -1, D = 0, next = cxNext(seq.videoTracks[t], to);
    // importMGT ghi đè theo thời lượng gốc của MOGRT (6 giây): còn clip đứng sau thì đo thời lượng đó, đừng đè mất đầu clip kia.
    if (next < to + 60 && !a.onlyHere) {   // onlyHere: cxAddAt đã chọn track trống đủ dài
      D = cxMogrtLen(seq, f, from, to);
      if (clips[clips.length - 1].start + D > next + 0.001) {
        if (!a.track || a.track === 'new') { t = cxPickTrack(seq, 'new', from, to + D); }
        else { spill = cxPickTrack(seq, 'new', from, to + D); }   // đặt tạm lên track trống, panel dời về (TL.moveBack)
      }
    }
    for (i = 0; i < clips.length; i++) {
      c = clips[i];
      item = null;
      tr = spill >= 0 && c.start + D > next + 0.001 ? spill : t;
      try { item = seq.importMGT(f.fsName, cxFrameTicks(c.start, seq.timebase), tr, 0); } catch (e1) { item = null; }
      if (!item) { failed.push({ i: i, error: 'Premiere không chèn được MOGRT' }); continue; }
      try { item.end = cxFrameTime(c.end, seq); } catch (e2) { /* đọc lại bên dưới */ }
      try { item.name = cxClipName(c.text); } catch (e3) { /* tên chỉ để tìm lại */ }
      fields = {};
      for (k in (a.params || {})) { if (a.params.hasOwnProperty(k)) { fields[k] = a.params[k]; } }
      fields[a.textField || 'Base Text'] = a.font ? { font: a.font, text: String(c.text) } : String(c.text);
      fields[a.startParam || 'Selection Start'] = Number(c.selStart) || 0;
      fields[a.rangeParam || 'Selection Range'] = Math.max(1, Number(c.selRange) || 1);
      for (k in (c.fields || {})) { if (c.fields.hasOwnProperty(k)) { fields[k] = c.fields[k]; } }
      mgt = item.getMGTComponent ? item.getMGTComponent() : null;
      errs = mgt ? cxSetFields(mgt, fields) : ['clip không có component MOGRT'];
      if (a.pos) { try { mo = cxMotion(item); if (mo) { mo.properties[0].setValue([Number(a.pos[0]), Number(a.pos[1])], true); } } catch (e4) { errs.push('vị trí: ' + e4.message); } }
      if (Math.abs(item.end.seconds - c.end) > 0.05) { errs.push('điểm cuối clip ' + item.end.seconds.toFixed(2) + 's, cần ' + c.end); }
      if (tr !== t) { moved.push({ from: tr + 1, to: t + 1, start: item.start.seconds }); }
      if (errs.length) { failed.push({ i: i, error: errs.join('; ') }); } else { placed++; }
    }
    return { track: 'V' + (t + 1), placed: placed, failed: failed, moved: moved, file: String(a.mogrtPath).split('/').pop(), ms: new Date().getTime() - t0 };
  },

  // Xoá clip Crossianeer (tên "CX · ...") trên track trong khoảng. { track:'V3', from, to }
  clearSpan: function (a) {
    var seq = cxSeq(), t = parseInt(String(a.track).replace(/^V/i, ''), 10) - 1, list, i, n = 0;
    if (!(t >= 0 && t < seq.videoTracks.numTracks)) { cxFail('Không có track ' + a.track); }
    list = cxClips(seq.videoTracks[t]);
    var from = cxFrameTime(a.from, seq).seconds, to = cxFrameTime(a.to, seq).seconds;
    for (i = list.length - 1; i >= 0; i--) {
      if (cxIsOurs(list[i].name) && list[i].start.seconds < to - 0.001 && list[i].end.seconds > from + 0.001) { list[i].remove(false, false); n++; }
    }
    return { removed: n };
  },

  // Clip MOGRT đang chọn → ô của clip đầu tiên (để Copy style) + số clip chọn.
  readSelected: function () {
    var seq = cxSeq(), sel = seq.getSelection(), i, mgt, P, j, v, out = { count: 0, fields: null };
    for (i = 0; i < sel.length; i++) {
      mgt = sel[i].getMGTComponent ? sel[i].getMGTComponent() : null;
      if (!mgt) { continue; }
      out.count++;
      if (out.fields) { continue; }
      P = cxProps(mgt); out.fields = {};
      for (j = 0; j < P.props.length; j++) {
        try {
          v = P.props[j].getValue();
          if (cxIsText(v)) { continue; }
          if (typeof v === 'number' && Math.abs(v) >= 4294967296) { v = P.props[j].getColorValue(); v = [v[0], v[1], v[2], v[3]]; }
          if (typeof v === 'number' || typeof v === 'boolean' || v instanceof Array) { out.fields[P.names[j]] = v; }
        } catch (e) { /* bỏ ô không đọc được */ }
      }
    }
    return out;
  },

  // Áp ô (style) lên clip đang chọn, hoặc mọi clip Crossianeer nếu scope='all'. Bỏ ô Selection và ô chữ.
  applyStyle: function (a) {
    var seq = cxSeq(), targets = [], t, i, list, sel, fields = {}, k, n = 0, errs = [];
    for (k in (a.params || {})) { if (a.params.hasOwnProperty(k) && !/selection/i.test(k) && typeof a.params[k] !== 'string') { fields[k] = a.params[k]; } }
    if (a.scope === 'all') {
      for (t = 0; t < seq.videoTracks.numTracks; t++) { list = cxClips(seq.videoTracks[t]); for (i = 0; i < list.length; i++) { if (cxIsOurs(list[i].name)) { targets.push(list[i]); } } }
    } else {
      sel = seq.getSelection();
      for (i = 0; i < sel.length; i++) { if (sel[i].getMGTComponent && sel[i].getMGTComponent()) { targets.push(sel[i]); } }
    }
    if (!targets.length) { cxFail(a.scope === 'all' ? 'Không thấy caption Crossianeer nào trên timeline' : 'Chưa chọn clip caption nào trên timeline'); }
    for (i = 0; i < targets.length; i++) {
      // boxOn: tô hộp nền cho clip chưa bật hộp → bật; clip đã có hộp giữ độ đậm cũ.
      if (a.boxOn) { list = cxProps(targets[i].getMGTComponent()); t = cxFindParam(list.names, 'Box Opacity'); delete fields['Box Opacity']; if (t >= 0 && !(Number(list.props[t].getValue()) > 0)) { fields['Box Opacity'] = 100; } }
      var e = cxSetFields(targets[i].getMGTComponent(), fields, true);
      if (e.length) { errs.push(e.join('; ')); } else { n++; }
    }
    return { changed: n, failed: errs.length, errors: errs.slice(0, 5) };
  },

  // Caption để Replace. { scope:'selected' } hoặc { scope:'track', track:'V3' } → mọi caption trên các track liên quan,
  // sel = clip cần đổi. Cả track thì chỉ lấy caption Crossianeer (không đụng lower third, MOGRT khác).
  captions: function (a) {
    var seq = cxSeq(), t, i, list, c, sel, out = [], tmp, any, n = 0, only = -1, other = 0;
    // { scope:'all' } → mọi caption trên sequence để sửa chữ: do Crossianeer đặt, hoặc Text All-In-One người dùng tự kéo vào.
    if (a.scope === 'all') {
      for (t = 0; t < seq.videoTracks.numTracks; t++) {
        list = cxClips(seq.videoTracks[t]);
        for (i = 0; i < list.length; i++) {
          try { c = cxCaption(list[i]); } catch (e0) { c = null; }
          if (!c) { continue; }
          if (c.textField !== 'Base Text' && !cxIsOurs(list[i].name)) { other++; continue; }
          c.track = t + 1; c.start = list[i].start.seconds; c.end = list[i].end.seconds; out.push(c);
        }
      }
      return { sequence: String(seq.name), clips: out, other: other };
    }
    if (a.scope === 'track') {
      only = parseInt(String(a.track).replace(/^V/i, ''), 10) - 1;
      if (!(only >= 0 && only < seq.videoTracks.numTracks)) { cxFail('Không có track ' + a.track); }
    }
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
      if (only >= 0 && t !== only) { continue; }
      list = cxClips(seq.videoTracks[t]); tmp = []; any = false;
      if (only < 0) { for (i = 0; i < list.length; i++) { if (list[i].isSelected()) { any = true; } } if (!any) { continue; } }
      for (i = 0; i < list.length; i++) {
        sel = only >= 0 ? cxIsOurs(list[i].name) : list[i].isSelected();
        if (!sel && !cxIsOurs(list[i].name)) { continue; }
        c = cxCaption(list[i]); if (!c) { continue; }
        c.track = t + 1; c.start = list[i].start.seconds; c.end = list[i].end.seconds; c.sel = !!sel;
        if (sel) { n++; }
        out.push(c);
      }
    }
    if (!n) { cxFail(only >= 0 ? 'Track ' + a.track + ' không có caption Crossianeer nào' : 'Chưa chọn clip caption nào trên timeline'); }
    return { sequence: String(seq.name), clips: out };
  },

  // Đổi kiểu caption. { mogrtPath, params, textField, startParam, rangeParam, font, pos, sequence, items:[{track,start,text,selStart,selRange,fields,inPlace,keepPos,drop}] }
  // drop = giờ bắt đầu các clip con karaoke kiểu cũ của cùng dòng: gỡ đi, clip mới dài hết dòng.
  // importMGT ghi đè theo thời lượng gốc của MOGRT, nên đo thời lượng đó trước; clip không đủ chỗ vì còn clip KHÁC phía sau
  // thì đặt tạm lên track trống phía trên, không đè clip của người dùng; panel dời về track cũ (TL.moveBack, chỉ UXP làm được).
  replace: function (a) {
    var seq = cxSeq(), t0 = new Date().getTime(), i, j, k, it, list, jobs = [], swaps = [], changed = 0, swapped = 0, moved = [], failed = [], errs, fields, f, probe, D = 0, pt, next, spill = -1, lo, hi, item, mo, tr;
    if (a.sequence && String(seq.name) !== a.sequence) { cxFail('Sequence vừa đổi — bấm Replace lại'); }
    function own(x) { var o = {}, q; for (q in (a.params || {})) { if (a.params.hasOwnProperty(q)) { o[q] = a.params[q]; } } for (q in (x.fields || {})) { if (x.fields.hasOwnProperty(q)) { o[q] = x.fields[q]; } } return o; }
    function restyle(clip, x, fresh) {
      var fs = own(x), mgt = clip.getMGTComponent(), e;
      if (fresh) { fs[a.startParam || 'Selection Start'] = Number(x.selStart) || 0; fs[a.rangeParam || 'Selection Range'] = Math.max(1, Number(x.selRange) || 1); fs[a.textField || 'Base Text'] = String(x.text); }
      e = cxSetFields(mgt, fs, true);
      if (a.font) { fs = {}; fs[a.textField || 'Base Text'] = { font: a.font }; e = e.concat(cxSetFields(mgt, fs, true)); }
      return e;
    }
    for (i = 0; i < a.items.length; i++) {
      it = a.items[i]; list = cxClips(seq.videoTracks[it.track - 1]); f = null;
      for (j = 0; j < list.length; j++) { if (Math.abs(list[j].start.seconds - it.start) < 0.005) { f = list[j]; } }
      if (!f) { failed.push({ i: i, error: 'không thấy clip "' + it.text + '"' }); continue; }
      if (it.inPlace) { errs = restyle(f, it, false); if (errs.length) { failed.push({ i: i, error: errs.join('; ') }); } else { changed++; } }
      else {
        item = { x: it, clip: f, st: String(f.start.ticks), en: String(f.end.ticks), s: f.start.seconds, e: f.end.seconds, pos: it.keepPos ? cxMotionVal(f) : null, i: i, more: [] };
        for (k = 0; k < (it.drop || []).length; k++) {
          for (j = 0; j < list.length; j++) { if (Math.abs(list[j].start.seconds - it.drop[k]) < 0.005) { item.more.push(list[j]); if (list[j].end.seconds > item.e) { item.e = list[j].end.seconds; item.en = String(list[j].end.ticks); } } }
        }
        jobs.push(item);
      }
    }
    if (jobs.length) {
      f = new File(String(a.mogrtPath || ''));
      if (!f.exists) { cxFail('Không thấy file MOGRT: ' + a.mogrtPath); }
      lo = jobs[0].s; hi = jobs[0].e;
      for (i = 1; i < jobs.length; i++) { lo = Math.min(lo, jobs[i].s); hi = Math.max(hi, jobs[i].e); }
      // Chèn thử lên track trống: biết file dùng được và dài bao nhiêu TRƯỚC khi xoá caption cũ.
      pt = cxPickTrack(seq, 'new', lo, hi + 3600);
      probe = null; try { probe = seq.importMGT(f.fsName, cxTicks(hi + 1), pt, 0); } catch (e0) { probe = null; }
      if (!probe) { cxFail('Premiere không chèn được MOGRT — caption cũ vẫn giữ nguyên'); }
      D = probe.end.seconds - probe.start.seconds;
      probe.remove(false, false);
      for (i = 0; i < jobs.length; i++) {
        next = Infinity; list = cxClips(seq.videoTracks[jobs[i].x.track - 1]);
        for (j = 0; j < list.length; j++) {
          k = false; for (var m = 0; m < jobs.length; m++) { if (jobs[m].x.track === jobs[i].x.track && list[j].start.seconds > jobs[m].s - 0.005 && list[j].start.seconds < jobs[m].e - 0.005) { k = true; } }
          if (!k && list[j].start.seconds > jobs[i].s) { next = Math.min(next, list[j].start.seconds); }
        }
        jobs[i].spill = jobs[i].s + D > next + 0.001;
      }
      for (i = 0; i < jobs.length; i++) { for (j = 0; j < jobs[i].more.length; j++) { jobs[i].more[j].remove(false, false); } jobs[i].clip.remove(false, false); }
      for (i = 0; i < jobs.length; i++) {
        it = jobs[i]; tr = it.x.track - 1;
        if (it.spill) { if (spill < 0) { spill = pt; } tr = spill; }
        item = null; try { item = seq.importMGT(f.fsName, it.st, tr, 0); } catch (e1) { item = null; }
        if (!item) { failed.push({ i: it.i, error: 'không chèn được "' + it.x.text + '" (Cmd+Z để lấy lại caption cũ)' }); continue; }
        try { mo = new Time(); mo.ticks = it.en; item.end = mo; } catch (e2) { /* báo bên dưới */ }
        try { item.name = cxClipName(it.x.text); } catch (e3) { /* tên chỉ để tìm lại */ }
        errs = item.getMGTComponent && item.getMGTComponent() ? restyle(item, it.x, true) : ['clip không có component MOGRT'];
        fields = it.pos || a.pos;
        if (fields) { try { mo = cxMotion(item); if (mo) { mo.properties[0].setValue([Number(fields[0]), Number(fields[1])], true); } } catch (e4) { errs.push('vị trí: ' + e4.message); } }
        if (Math.abs(item.end.seconds - it.e) > 0.05) { errs.push('điểm cuối clip bị lệch'); }
        if (errs.length) { failed.push({ i: it.i, error: errs.join('; ') }); } else { swapped++; if (it.spill) { moved.push({ from: tr + 1, to: it.x.track, start: item.start.seconds }); } }
      }
    }
    return { changed: changed + swapped, inPlace: changed, swapped: swapped, moved: moved, failed: failed, ms: new Date().getTime() - t0 };
  },

  // Sửa chữ: { track:'V3', items:[{start, text, selStart?, selRange?}] } — tìm clip Crossianeer theo giờ bắt đầu.
  update: function (a) {
    // Từ tab Sửa chữ: mỗi item có track riêng và old = chữ lúc đọc danh sách (khác thì timeline đã đổi → không ghi).
    var seq = cxSeq(), t = parseInt(String(a.track).replace(/^V/i, ''), 10) - 1, list, i, j, it, n = 0, miss = [], f, cap, field, lists = {}, errs = [], e;
    if (a.sequence && String(seq.name) !== a.sequence) { cxFail('Sequence đang mở là "' + seq.name + '", danh sách này của "' + a.sequence + '" — bấm ⟳ để đọc lại'); }
    if (!a.items || !a.items.length || !a.items[0].track) { if (!(t >= 0 && t < seq.videoTracks.numTracks)) { cxFail('Không có track ' + a.track); } }
    for (i = 0; i < (a.items || []).length; i++) {
      it = a.items[i]; j = it.track ? it.track - 1 : t;
      if (!(j >= 0 && j < seq.videoTracks.numTracks)) { miss.push(it.start); continue; }
      list = lists[j] || (lists[j] = cxClips(seq.videoTracks[j]));
      var found = false;
      for (j = 0; j < list.length; j++) {
        if ((it.track || cxIsOurs(list[j].name)) && (Math.abs(list[j].start.seconds - it.start) < 0.005 || Math.abs(list[j].start.seconds - cxFrameTime(it.start, seq).seconds) < 0.005)) {
          field = a.textField || 'Base Text';
          if (it.old !== undefined) { cap = cxCaption(list[j]); if (!cap || cap.text !== String(it.old)) { continue; } field = cap.textField; }
          f = {}; f[field] = String(it.text);
          for (var fk in (it.fields || {})) { if (it.fields.hasOwnProperty(fk)) { f[fk] = it.fields[fk]; } }
          if (it.selStart !== undefined) { f[a.startParam || 'Selection Start'] = Number(it.selStart); f[a.rangeParam || 'Selection Range'] = Math.max(1, Number(it.selRange) || 1); }
          found = true;
          e = cxSetFields(list[j].getMGTComponent(), f, it.old !== undefined);
          if (e.length) { errs.push(e.join('; ')); } else { n++; if (cxIsOurs(list[j].name)) { try { list[j].name = cxClipName(it.text); } catch (e1) {} } }
        }
      }
      if (!found) { miss.push(it.start); }
    }
    return { changed: n, notFound: miss.length, failed: errs.length, errors: errs.slice(0, 3) };
  },

  // Đặt banner / button. { kind:'banner'|'button'|'image', path, name, fields, pos, scale, stretch, nextFields, side,
  //   span:'all'|'playhead'|'last' (last = clip cuối cùng trên V1, thường là Endcard), sequence }
  graphic: function (a) {
    var seq = cxSeq(), t0 = new Date().getTime(), from = 0, to = 0, t, list, i, r;
    if (a.sequence && String(seq.name) !== a.sequence) { cxFail('Sequence vừa đổi, bấm lại lần nữa'); }
    // Hết video = điểm cuối của hình trên V1 (không tính nhạc dài thừa, không tính caption hay banner của Crossianeer nằm trên V1);
    // V1 trống thì lấy cuối sequence.
    list = cxClips(seq.videoTracks[0]);
    for (i = 0; i < list.length; i++) { if (!cxIsOurs(list[i].name) && !cxGfxOurs(list[i]) && list[i].end.seconds > to) { to = list[i].end.seconds; if (a.span === 'last') { from = list[i].start.seconds; } } }
    if (!to) { to = Number(seq.end) / CX_TICKS; }
    if (a.span === 'playhead') { from = seq.getPlayerPosition().seconds; }
    if (a.range) { from = Number(a.range[0]); to = Number(a.range[1]); }   // chỗ đặt cho sẵn trên V1: dùng khi quay ảnh mẫu
    if (!(to > 0)) { cxFail('Sequence đang trống, thêm video vào trước đã'); }
    if (!new File(String(a.path || '')).exists) { cxFail('Không thấy file ' + String(a.path).split('/').pop()); }   // kiểm trước khi gỡ clip cũ
    if (from > to - 0.05) { cxFail('Playhead đang ở cuối video. Kéo playhead tới chỗ cần hiện rồi bấm lại'); }
    i = cxClearGraphic(seq, a, from, to);
    r = cxPutGraphic(seq, a, from, to, a.range ? 0 : undefined);
    r.replaced = i;
    r.ms = new Date().getTime() - t0;
    return r;
  },

  // Clip banner / button đang chọn → đổi theo thiết lập trong panel. Cùng loại thì ghi thẳng; khác loại thì thay clip, giữ chỗ cũ.
  graphicEdit: function (a) {
    var seq = cxSeq(), t, i, list, hits = [], k, n = 0, errs = [], x, r, from, to;
    if (a.sequence && String(seq.name) !== a.sequence) { cxFail('Sequence vừa đổi, bấm lại lần nữa'); }
    for (t = 0; t < seq.videoTracks.numTracks; t++) {
      list = cxClips(seq.videoTracks[t]);
      for (i = 0; i < list.length; i++) { if (list[i].isSelected()) { k = cxGfxKind(list[i]); if (k && (k === 'button') === (a.kind === 'button')) { hits.push({ c: list[i], t: t, k: k }); } } }
    }
    if (!hits.length) { cxFail(a.kind === 'button' ? 'Chưa chọn clip button nào trên timeline' : 'Chưa chọn clip banner nào trên timeline'); }
    for (i = 0; i < hits.length; i++) {
      x = hits[i];
      if (x.k === a.kind && a.kind !== 'image' && a.kind !== 'mogrt' && !cxOldGraphic(x.c, a)) {
        r = cxSetFields(x.c.getMGTComponent(), a.fields || {});
        try { cxPlaceAt(x.c, a.pos, a.scale); x.c.name = CX_GFX[a.kind] + a.name; } catch (e) { r.push(e.message); }
        if (r.length) { errs = errs.concat(r); } else { n++; }
      } else {
        from = x.c.start.seconds; to = x.c.end.seconds; x.c.remove(false, false);
        r = cxPutGraphic(seq, a, from, to, x.t);
        if (r.errors.length) { errs = errs.concat(r.errors); } else { n++; }
      }
    }
    return { changed: n, failed: hits.length - n, errors: errs.slice(0, 3) };
  },

  seek: function (a) { cxSeq().setPlayerPosition(cxTicks(a.t)); return { t: a.t }; }
};

function cxCall(op, argsJson) {
  var args, data;
  try { args = argsJson ? eval('(' + argsJson + ')') : {}; } catch (e0) { return cxStringify({ ok: false, error: 'host: không đọc được tham số' }); }
  if (!CX_OPS.hasOwnProperty(op)) { return cxStringify({ ok: false, error: 'host: không có lệnh ' + op }); }
  try { data = CX_OPS[op](args); } catch (e) { return cxStringify({ ok: false, error: String(e && e.message ? e.message : e) }); }
  return cxStringify({ ok: true, data: data });
}
