// engine/karaoke.js — karaoke. Mỗi dòng là MỘT clip dùng chính file của Style (assets/style): highlight tự chạy qua từng từ,
// chia đều theo độ dài clip, nên kéo dài / cắt ngắn / sửa chữ bằng tay trong Premiere vẫn đúng.
// File không có ô Auto Karaoke (người dùng tự thêm) thì dùng cách cũ (parts): mỗi từ một clip, clip i highlight từ i (Selection Start = i, 1-based).
// Đếm từ giống wordRanges() trong MOGRT.
'use strict';

function wordRanges(str) {
  const res = [];
  const re = /[^ \t\r\n\u00a0]+/g;
  let m;
  while ((m = re.exec(String(str || '')))) res.push([m.index, m[0].length]);
  return res;
}

function karaokeClips(cue, opts) {
  const o = Object.assign({ maxIndex: 20, fps: 30 }, opts || {});
  const n = cue.words.length;
  const whole = [{ start: cue.start, end: cue.end, selStart: 0, selRange: 1 }];
  if (!n || n > o.maxIndex || wordRanges(cue.text).length !== n) return whole;
  const fr = t => Math.round(t * o.fps) / o.fps;
  const eps = 1e-9;
  const cuts = cue.words.map((w, i) => (i === 0 ? cue.start : Math.min(Math.max(fr(w.start), cue.start), cue.end)));
  cuts.push(cue.end);
  const clips = [];
  for (let i = 0; i < n; i++) {
    const s = clips.length ? clips[clips.length - 1].end : cue.start;
    const e = Math.max(s, cuts[i + 1]);
    if (e - s < 1 / o.fps - eps) continue;
    clips.push({ start: s, end: e, selStart: i + 1, selRange: 1 });
  }
  if (!clips.length) return whole;
  clips[clips.length - 1].end = cue.end;
  return clips;
}

// Một dòng → một clip. Hết câu là hết clip: khoảng lặng sau từ cuối dài hơn `quiet` giây thì cắt ngay sau từ đó,
// ngắn hơn thì giữ liền với dòng sau để chữ không nháy.
function karaokeLine(cue, opts) {
  const o = Object.assign({ maxIndex: 20, fps: 30, quiet: 0.3, pad: 0.08, minDur: 0.4, limit: Infinity }, opts || {});
  const n = cue.words.length, last = cue.words[n - 1];
  if (!n || n > o.maxIndex || wordRanges(cue.text).length !== n) return karaokeClips(cue, o);
  // o.sound: giờ hết từ theo Transcribe → giờ tiếng thật sự dứt theo waveform (wave.js).
  const said = last ? Math.max(last.end, (o.sound && o.sound.get(last.end)) || 0) : 0;
  const stop = Math.min(o.limit, Math.max(Math.ceil((said + o.pad) * o.fps - 1e-6) / o.fps, cue.start + o.minDur));
  let end = cue.end;
  // Còn lặng lâu → cắt sớm. Tiếng còn mà clip đã hết → kéo thêm (trừ khi điểm cuối đã được canh vào chỗ chuyển cảnh).
  if (said > cue.start && (end - said > o.quiet ? stop < end : !cue.snapped && said > last.end && stop > end)) end = stop;
  return [{ start: cue.start, end, selStart: 1, selRange: 1, auto: true, parts: karaokeClips(Object.assign({}, cue, { end }), o) }];
}

// Chỗ không có file karaoke: trả lại từng clip con như cũ.
function expandAuto(clips) {
  return (clips || []).flatMap(c => {
    if (!c.auto) return [c];
    const o = Object.assign({}, c); delete o.auto; delete o.parts;
    let parts = c.parts;
    if (!parts || !parts.length) {
      const n = Math.min(20, wordRanges(c.text).length) || 1, d = (c.end - c.start) / n;
      parts = Array.from({ length: n }, (_, i) => ({ start: c.start + d * i, end: i === n - 1 ? c.end : c.start + d * (i + 1), selStart: i + 1, selRange: 1 }));
    }
    return parts.map(p => Object.assign({}, o, p));
  });
}

module.exports = { wordRanges, karaokeClips, karaokeLine, expandAuto };
