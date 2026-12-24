// engine/snap.js — hít mép caption vào điểm cắt video gần nhất (team hay căn chữ theo cut).
'use strict';

function snapCues(cues, cuts, maxShift, fps) {
  const F = fps || 30, ms = maxShift == null ? 0.35 : maxShift, eps = 1e-6;
  const near = t => {
    let best = null;
    (cuts || []).forEach(c => { if (Math.abs(c - t) <= ms + eps && (best == null || Math.abs(c - t) < Math.abs(best - t))) best = c; });
    return best == null ? t : best;
  };
  const out = [];
  cues.forEach((c, i) => {
    const prevOrig = cues[i - 1];
    // Cue liền với cue trước (gốc) thì giữ liền: bắt đầu đúng chỗ cue trước kết thúc (đã hít).
    const s = prevOrig && Math.abs(prevOrig.end - c.start) < eps ? out[i - 1].end : near(c.start);
    let e = near(c.end);
    if (e - s < 1 / F) e = Math.max(c.end, s + 1 / F);
    out.push(Object.assign({}, c, { start: s, end: e }));
  });
  return out;
}

module.exports = { snapCues };
