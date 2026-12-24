#!/bin/bash
# scripts/smoke-transcribe.sh — sinh giọng đọc bằng `say`, chạy mlx-whisper, căn với script (đã cắt 1 câu, thêm 1 câu).
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p tmp
SPOKEN="Wait for it. This serum changed everything in just 7 days. Honestly, I love it. Buy it today."
SCRIPT="Wait for it. This serum changed everything in just 7 days. Dermatologist approved formula. Buy it today."
say -v Samantha -o tmp/smoke.aiff "$SPOKEN"
ffmpeg -loglevel error -y -i tmp/smoke.aiff -ar 16000 -ac 1 tmp/smoke.wav
.venv/bin/python -I py/transcribe.py tmp/smoke.wav --out tmp/smoke.json --language en
node -e '
const e = require("./engine");
const w = e.fromMlx(require("./tmp/smoke.json"));
const r = e.align(w, process.argv[1]);
console.log(JSON.stringify(r.stats));
console.log("missing:", r.missing.map(m => m.text));
console.log("extra:", r.aligned.filter(x => x.status === "extra").map(x => x.text).join(" "));
const cues = e.segment(r.aligned, { maxWords: 3, maxChars: 18 });
cues.forEach(c => console.log(c.start.toFixed(2), c.end.toFixed(2), c.text, c.warn || "", JSON.stringify(e.karaokeClips(c).map(k => k.selStart))));
' "$SCRIPT"
