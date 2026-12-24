// engine/timeline-audio.js — lệnh ffmpeg ghép audio của các clip đúng vị trí trên timeline (16 kHz mono cho Whisper).
'use strict';

const r3 = x => String(+Number(x).toFixed(3));

// atempo chỉ nhận 0.5–100 mỗi bộ lọc → chia nhỏ khi chậm hơn 0.5x.
function atempoChain(speed) {
  const out = [];
  let s = speed;
  while (s < 0.5) { out.push('atempo=0.5'); s /= 0.5; }
  if (Math.abs(s - 1) > 1e-6) out.push('atempo=' + r3(s));
  return out;
}

function ffmpegArgs(clips, outPath) {
  const ok = (clips || []).filter(c => c && c.path && Number(c.end) > Number(c.start));
  if (!ok.length) throw new Error('Không có clip audio nào để ghép — kiểm tra track voice đã chọn');
  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  ok.forEach(c => {
    const speed = Number(c.speed) > 0 ? Number(c.speed) : 1;
    args.push('-ss', r3(Math.max(0, Number(c.in) || 0)), '-t', r3((c.end - c.start) * speed), '-i', c.path);
  });
  let f = '';
  ok.forEach((c, k) => {
    const chain = ['aresample=16000', 'aformat=channel_layouts=mono'].concat(atempoChain(Number(c.speed) > 0 ? Number(c.speed) : 1));
    chain.push('adelay=' + Math.round(c.start * 1000) + ':all=1');
    f += `[${k}:a]${chain.join(',')}[a${k}];`;
  });
  f += ok.map((_, k) => `[a${k}]`).join('') + `amix=inputs=${ok.length}:normalize=0:duration=longest[out]`;
  args.push('-filter_complex', f, '-map', '[out]', '-ar', '16000', '-ac', '1', outPath);
  return args;
}

module.exports = { ffmpegArgs };
