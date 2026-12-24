#!/bin/bash
# scripts/install-test.sh [zip] — cài thử gói như một máy trắng: HOME trống, không mạng, cấm đọc Homebrew, /usr/local và mọi thứ
# trong thư mục người dùng thật. Không đụng Premiere, bản cài hay server đang chạy trên máy này.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ZIP="${1:-$ROOT/dist/Crossianeer-v$(node -p "require('$ROOT/package.json').version").zip}"
T="$(cd "$(mktemp -d)" && pwd -P)"; P=3951; mkdir -p "$T/may" "$T/tai ve"
cat > "$T/sb" <<S
(version 1)(allow default)
(deny network-outbound (remote ip "*:*"))(allow network-outbound (remote ip "localhost:*"))
(deny file-read* (subpath "/opt/homebrew")(subpath "/usr/local")(subpath "$HOME"))
S
HR="$T/may/Library/Application Support/Crossianeer"
trap 'for p in $(lsof -nP -tiTCP:$P -sTCP:LISTEN 2>/dev/null); do kill $p; done; rm -rf "$T"' EXIT
ditto -x -k "$ZIP" "$T/tai ve"; D="$(ls -d "$T/tai ve"/*/ | head -1)"
xattr -r -w com.apple.quarantine "0083;00000000;Chrome;" "$D"   # như file tải bằng trình duyệt
may() { (cd "$T"; env -i HOME="$T/may" TMPDIR="$T" USER=may LANG=en_US.UTF-8 CX_UPIA=/usr/bin/true CX_NO_OPEN=1 CROSSIANEER_PORT=$P sandbox-exec -f "$T/sb" "$@"); }
may /usr/bin/curl -s -m 4 https://example.com >/dev/null && { echo "✗ mạng chưa bị chặn"; exit 1; } || echo "· đã chặn mạng"
may /bin/ls /opt/homebrew >/dev/null 2>&1 && { echo "✗ vẫn đọc được Homebrew"; exit 1; } || echo "· đã giấu Homebrew và thư mục người dùng"
time may /bin/bash "${D}install.command"
node "$ROOT/scripts/pack-check.mjs" "http://127.0.0.1:$P" "$T/may"
N="$(xattr -r "$T/may/Library" | grep -c com.apple.quarantine || true)"; [ "$N" = 0 ] || { echo "✗ còn $N file bị gắn cờ tải từ mạng"; exit 1; }
# Premiere mở → extension tự bật server, chỉ bằng Node đi kèm.
for p in $(lsof -nP -tiTCP:$P -sTCP:LISTEN); do kill "$p"; done; sleep 1
may "$HR/runtime/bin/node" -e 'if(!require(process.argv[1]).start(process.argv[2]))process.exit(1)' "$T/may/Library/Application Support/Adobe/CEP/extensions/com.crossian.crossianeer-mogrt/js/server-start.js" "$HR"
for i in 1 2 3 4 5 6 7 8; do curl -fs -m 2 "http://127.0.0.1:$P/health" >/dev/null && break; sleep 1; done
curl -fs -m 2 "http://127.0.0.1:$P/health" >/dev/null && echo "✓ extension tự bật được server" || { echo "✗ extension không bật được server"; exit 1; }
# Tạo caption thật từ giọng nói bằng đúng server vừa cài.
if [ -f "$ROOT/tmp/fl-vo.wav" ]; then cp "$ROOT/tmp/fl-vo.wav" "$T/giong.wav"
  curl -s -m 60 -H "X-Crossianeer-Token: $(cat "$HR/token")" -H 'Content-Type: application/json' -d "{\"clips\":[{\"path\":\"$T/giong.wav\",\"start\":0,\"end\":12,\"in\":0}],\"script\":\"\",\"lang\":\"en\",\"highlight\":\"none\",\"layout\":{\"fps\":30,\"breakAt\":\"rules\",\"maxWords\":5},\"srt\":true}" "http://127.0.0.1:$P/captions" | node -e 'const r=JSON.parse(require("fs").readFileSync(0));if(!r.srt)throw new Error(JSON.stringify(r));console.log("✓ transcribe:",r.cues.length,"dòng —",r.cues.slice(0,3).map(c=>c.text).join(" / "))'
fi
# Style người dùng tự lưu (Của tôi) phải còn nguyên sau khi cập nhật.
curl -fs -m 5 -H "X-Crossianeer-Token: $(cat "$HR/token")" -H 'Content-Type: application/json' -d '{"presetId":"text-aio-goc","animId":"","colors":{"over":{"Base Color":"#ff0000"}},"name":"Thử"}' "http://127.0.0.1:$P/styles/save" >/dev/null || { echo "✗ không lưu được Style"; exit 1; }
echo "— cài đè lần hai (cập nhật)"; may /bin/bash "${D}install.command" | grep -E "✓|✗|!"
for i in 1 2 3 4 5 6 7 8; do curl -fs -m 2 "http://127.0.0.1:$P/health" >/dev/null && break; sleep 1; done
curl -fs -m 20 "http://127.0.0.1:$P/presets" | node -e 'const p=JSON.parse(require("fs").readFileSync(0)).presets,m=p.filter(x=>x.mine);if(m.length!==1||m[0].name!=="Thử"||!m[0].ok)throw new Error("mất Style đã lưu");console.log("✓ Style tự lưu còn nguyên sau khi cập nhật,",p.length-m.length,"Style gốc")'
echo "✓ Cài thử xong"
