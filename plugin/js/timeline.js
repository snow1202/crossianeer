// plugin/js/timeline.js — đọc sequence đang mở bằng UXP (chỉ đọc): track audio, clip, điểm cắt V1, fps.
/* exported TL */
var TL = (function () {
  'use strict';
  var ppro = require('premierepro');
  var sec = function (t) { return t && t.seconds !== undefined ? t.seconds : Number(t) || 0; };
  async function call(o, fn, dflt) { try { return o && typeof o[fn] === 'function' ? await o[fn]() : dflt; } catch (e) { return dflt; } }

  async function sequence() {
    var p = await ppro.Project.getActiveProject();
    if (!p) throw new Error('Chưa mở project nào');
    var s = await p.getActiveSequence();
    if (!s) throw new Error('Chưa mở sequence nào — mở sequence cần làm caption rồi bấm lại');
    return s;
  }

  async function fps(seq) {
    try { var fr = await (await seq.getSettings()).getVideoFrameRate(); return Number(fr.value) || 30; } catch (e) { return 30; }
  }

  async function clipsOf(track) {
    var items = [];
    try { items = Array.prototype.slice.call(await track.getTrackItems(1, false) || []); } catch (e) { items = []; }
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (await call(it, 'isDisabled', false)) continue;
      var c = { start: sec(await call(it, 'getStartTime', 0)), end: sec(await call(it, 'getEndTime', 0)),
        in: sec(await call(it, 'getInPoint', 0)), speed: Number(await call(it, 'getSpeed', 1)) || 1, path: '' };
      try {
        var pi = await it.getProjectItem();
        var cpi = ppro.ClipProjectItem && ppro.ClipProjectItem.cast ? ppro.ClipProjectItem.cast(pi) : pi;
        if (!(await call(cpi, 'isSequence', false))) c.path = String(await cpi.getMediaFilePath() || '');
      } catch (e) { /* clip không có file (nested sequence, graphic) */ }
      c.name = c.path ? c.path.split('/').pop() : '(không có file)';
      out.push(c);
    }
    return out;
  }

  // Track audio + điểm đoán là voice: clip dài vừa (1,5 s → 80% sequence). Nhạc nền chạy hết sequence, SFX ngắn → điểm thấp.
  async function audioTracks(seq) {
    var dur = sec(await call(seq, 'getEndTime', 0)) || 1;
    var n = Number(await call(seq, 'getAudioTrackCount', 0)) || 0, out = [];
    for (var i = 0; i < n; i++) {
      var tr = await seq.getAudioTrack(i), clips = await clipsOf(tr);
      var voiceSec = 0, longest = 0;
      clips.forEach(function (c) { var d = c.end - c.start; longest = Math.max(longest, d); if (d >= 1.5 && d <= 0.8 * dur) voiceSec += d; });
      var kind = !clips.length ? 'trống' : longest > 0.8 * dur && clips.length <= 2 ? 'có vẻ là nhạc' : voiceSec === 0 ? 'có vẻ là SFX' : '';
      out.push({ index: i, name: 'A' + (i + 1), clips: clips, score: voiceSec, kind: kind });
    }
    return out;
  }

  async function videoInfo(seq) {
    var n = Number(await call(seq, 'getVideoTrackCount', 0)) || 0, cuts = [];
    if (n) {
      (await clipsOf(await seq.getVideoTrack(0))).forEach(function (c) { cuts.push(+c.start.toFixed(3), +c.end.toFixed(3)); });
    }
    cuts = cuts.filter(function (x, i, a) { return a.indexOf(x) === i; }).sort(function (a, b) { return a - b; });
    return { videoTracks: n, cuts: cuts };
  }

  async function snapshot() {
    var seq = await sequence();
    var a = await audioTracks(seq), v = await videoInfo(seq);
    return { name: seq.name, guid: String(seq.guid), fps: await fps(seq), audio: a, videoTracks: v.videoTracks, cuts: v.cuts };
  }

  // Replace đặt tạm vài clip lên track trống phía trên → nhân bản xuống đúng track cũ (clip đã cắt đúng độ dài nên không đè
  // clip sau) rồi xoá bản tạm. list: [{from, to, start}] (track đếm từ 1). Trả số clip KHÔNG dời được.
  async function moveBack(list) {
    if (!list || !list.length) return 0;
    var p = await ppro.Project.getActiveProject(), seq = await p.getActiveSequence(), ed = ppro.SequenceEditor.getEditor(seq), left = 0;
    async function at(track, start) {
      var items = Array.prototype.slice.call(await (await seq.getVideoTrack(track - 1)).getTrackItems(1, false) || []);
      for (var i = 0; i < items.length; i++) if (Math.abs(sec(await items[i].getStartTime()) - start) < 0.01) return items[i];
      return null;
    }
    async function tx(make) { var ok = false; p.lockedAccess(function () { ok = p.executeTransaction(function (ca) { ca.addAction(make()); }, 'Crossianeer Replace'); }); return ok; }
    for (var k = 0; k < list.length; k++) {
      var m = list[k];
      try {
        var it = await at(m.from, m.start);
        if (!it || await at(m.to, m.start)) { left++; continue; }
        await tx(function () { return ed.createCloneTrackItemAction(it, ppro.TickTime.TIME_ZERO, m.to - m.from, 0, true, false); });
        if (!(await at(m.to, m.start))) { left++; continue; }   // chưa chắc có bản mới thì không xoá bản tạm
        var sel = await seq.getSelection(), old = await sel.getTrackItems();
        old.forEach(function (x) { sel.removeItem(x); });
        sel.addItem(it, false);
        await tx(function () { return ed.createRemoveItemsAction(sel, false, ppro.Constants.MediaType.VIDEO, false); });
      } catch (e) { left++; }
    }
    return left;
  }

  // Đổi kiểu có khi phải thay clip mới → clip mất chọn. Ghi lại chỗ đang chọn trước khi đổi, chọn lại sau khi đổi
  // để thử tiếp kiểu / màu khác mà không phải chọn lại từ đầu.
  async function picked() {
    var seq = await sequence(), items = Array.prototype.slice.call(await (await seq.getSelection()).getTrackItems() || []), out = [];
    for (var i = 0; i < items.length; i++) {
      if (ppro.VideoClipTrackItem && !(items[i] instanceof ppro.VideoClipTrackItem)) continue;
      out.push({ track: await items[i].getTrackIndex(), start: sec(await items[i].getStartTime()) });
    }
    return out;
  }
  async function pick(list) {
    if (!list || !list.length) return 0;
    var seq = await sequence(), sel = await seq.getSelection(), want = {}, n = 0;
    Array.prototype.slice.call(await sel.getTrackItems() || []).forEach(function (x) { sel.removeItem(x); });
    list.forEach(function (x) { (want[x.track] = want[x.track] || {})[Math.round(x.start * 100)] = 1; });
    for (var t in want) {
      var items = Array.prototype.slice.call(await (await seq.getVideoTrack(Number(t))).getTrackItems(1, false) || []);
      for (var i = 0; i < items.length; i++) if (want[t][Math.round(sec(await items[i].getStartTime()) * 100)]) { sel.addItem(items[i], true); n++; }
    }
    await seq.setSelection(sel);
    return n;
  }

  async function active() { try { return String((await sequence()).name); } catch (e) { return ''; } }

  // File ảnh / MOGRT của các mục đang chọn trong Project panel. count: số mục đang chọn (kể cả loại không dùng được).
  async function projectFiles() {
    var p = await ppro.Project.getActiveProject(); if (!p) throw new Error('chưa mở project nào');
    var sel = await ppro.ProjectUtils.getSelection(p), items = Array.prototype.slice.call(await sel.getItems() || []), out = [];
    for (var i = 0; i < items.length; i++) {
      try { var f = String(await ppro.ClipProjectItem.cast(items[i]).getMediaFilePath() || ''); if (/\.(png|jpe?g|webp|mogrt)$/i.test(f)) out.push(f); } catch (e) { /* bin, sequence, graphic */ }
    }
    return { count: items.length, paths: out };
  }

  return { active: active, projectFiles: projectFiles, snapshot: snapshot, moveBack: moveBack, picked: picked, pick: pick };
}());
