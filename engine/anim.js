// engine/anim.js — hiệu ứng chữ: ô vào / ra của từng clip. Mỗi Style một file .mogrt cho mỗi hiệu ứng của nó.
'use strict';

// Hai clip là clip con của cùng một dòng karaoke: cùng chữ, nối liền nhau, từ highlight tăng dần.
// (Không dựa riêng vào selStart: chế độ từ khoá cũng có selStart > 1 ở clip đứng liền nhau.)
// Hở tối đa 1 khung hình vẫn là liền nhau (caption đọc lại từ timeline có thể lệch 1 khung).
function sameLine(a, b) {
  return !!a && !!b && String(a.text) === String(b.text) && Math.abs(b.start - a.end) < 0.05 && (Number(b.selStart) || 0) > (Number(a.selStart) || 0);
}

// Karaoke cắt một dòng thành nhiều clip con (selStart 1, 2, 3…): chỉ clip đầu chạy animation vào,
// chỉ clip cuối chạy animation ra — để chữ không "nhảy lại" ở mỗi từ.
// opts.none = true: người dùng chọn Không hiệu ứng. opts.out = false: kiểu này không có lúc ra (như bản gốc). opts.time = { in, out, region } giây ở tốc độ 100%; region = tổng
// vùng giữ nhịp của file: clip ngắn hơn region thì Premiere tự nén cả đoạn. Chuyển động chiếm quá 70% clip thì tăng tốc thêm.
// File karaoke (có ô Auto Karaoke): cả dòng là một clip, file tự tính nhịp vào / ra và cú bật từ theo Clip Length.
const POP = 'Pop Selected Word', POP_LEN = 'Pop Length', SPEED = 'Animation Speed (%)', AUTO = 'Auto Karaoke', LEN = 'Clip Length';
function autoFields(clips, names, o) {
  const has = n => names.indexOf(n) >= 0;
  return clips.map(c => {
    const f = { [AUTO]: !!c.auto, [LEN]: Math.max(0.05, Math.round((c.end - c.start) * 1000) / 1000) };
    if (has('Animation In')) f['Animation In'] = !o.none;
    if (has('Animation Out')) f['Animation Out'] = !o.none && o.out !== false;
    if (has(POP)) f[POP] = !!c.auto && !o.none;
    const r = Object.assign({}, c, { fields: Object.assign({}, c.fields || {}, f) }); delete r.parts;
    return r;
  });
}
function animFields(clips, names, opts) {
  const o = opts || {}, time = o.time || null;
  const has = n => (names || []).indexOf(n) >= 0;
  if (has(AUTO)) return autoFields(clips, names, o);
  if (!has('Animation In') && !has('Animation Out')) return clips;
  return clips.map((c, i) => {
    const contIn = i > 0 && sameLine(clips[i - 1], c);
    const contOut = i + 1 < clips.length && sameLine(c, clips[i + 1]);
    const f = {};
    if (has('Animation In')) f['Animation In'] = !contIn;
    if (has('Animation Out')) f['Animation Out'] = !contOut && o.out !== false;
    const kara = contIn || contOut;
    const dur = Math.max(0.04, c.end - c.start);
    if (has(POP)) f[POP] = kara;   // karaoke: từ bật lên đúng lúc được đọc
    if (kara && has(POP_LEN)) {    // cú bật dài 0,42 giây thật, từ ngắn thì 65% thời gian đọc từ đó (đổi ra khung của file)
      const squeeze = time ? Math.max(1, time.region / dur) : 1;
      f[POP_LEN] = Math.max(4, Math.round(24 * squeeze * Math.min(0.42, 0.65 * dur)));
    } else if (time && has(SPEED)) {
      const need = (contIn ? 0 : time.in) + (f['Animation Out'] ? time.out || 0 : 0);
      const pct = Math.ceil(need / (0.7 * Math.max(dur, time.region)) * 100);
      if (pct > 100) f[SPEED] = Math.min(300, pct);
    }
    return Object.assign({}, c, { fields: Object.assign({}, c.fields || {}, f) });
  });
}

// "Mờ từ chưa đọc" và "Tô dồn" chỉ đúng khi highlight chạy theo từng từ (karaoke). Caption đánh dấu một từ khoá mà để
// nguyên thì các từ sau từ khoá bị mờ → trả hai ô đó về bình thường ở những clip không phải karaoke.
function modeFields(clips, values) {
  const v = values || {}, off = {};
  if (typeof v['Upcoming Opacity'] === 'number' && v['Upcoming Opacity'] < 100) off['Upcoming Opacity'] = 100;
  if (v['Highlight Trail']) off['Highlight Trail'] = false;
  if (!Object.keys(off).length) return clips;
  return clips.map((c, i) => {
    const karaoke = c.auto || sameLine(clips[i - 1], c) || sameLine(c, clips[i + 1]) || (String(c.text).match(/\S+/g) || []).length < 2;
    return karaoke ? c : Object.assign({}, c, { fields: Object.assign({}, c.fields || {}, off) });
  });
}

// Chép style từ clip này sang clip khác: bỏ các ô tính riêng cho TỪNG clip (hiệu ứng vào/ra, tốc độ, cú bật từ, chế độ karaoke).
// Chép cả các ô đó thì clip con karaoke chạy lại hiệu ứng ở mỗi từ, caption ngắn sai nhịp, caption từ khoá bị mờ chữ.
const PER_CLIP = ['Animation In', 'Animation Out', SPEED, POP, POP_LEN, AUTO, LEN, 'Upcoming Opacity', 'Highlight Trail'];
function styleOnly(params) {
  const out = {};
  Object.keys(params || {}).forEach(k => { if (PER_CLIP.indexOf(k) < 0) out[k] = params[k]; });
  return out;
}

module.exports = { styleOnly, sameLine, modeFields, animFields };
