#!/bin/bash
# scripts/pack.sh — đóng gói bộ cài. Chỉ lấy file cần chạy, không lấy tmp/test/venv.
#   dist/Crossianeer-v<bản>.zip           gói đầy đủ, kèm runtime/ (Node, Python, ffmpeg, model): máy nào cũng cài được, không cần mạng
#   dist/Crossianeer-v<bản>-cap-nhat.zip  gói nhẹ cho máy đã cài gói đầy đủ cùng bộ chạy
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
V="$(node -p 'require("./package.json").version')"
[ "$V" = "$(node -p 'require("./plugin/manifest.json").version')" ] || { echo "✗ package.json và plugin/manifest.json khác số bản"; exit 1; }
[ -s runtime/VERSION ] || { echo "✗ Chưa có runtime/ — chạy: bash scripts/build-runtime.sh"; exit 1; }
python3 scripts/clean-mogrt.py --check || { echo "✗ Dọn trước: python3 scripts/clean-mogrt.py"; exit 1; }
OUT="$ROOT/dist/Crossianeer-v$V"; rm -rf "$OUT" "$OUT.zip" "$OUT-cap-nhat.zip"; mkdir -p "$OUT/app"
echo "$(cat runtime/VERSION) $(cat runtime/MIN_MACOS)" > "$OUT/app/runtime.txt"
for d in server engine presets py assets cep-helper; do rsync -a --exclude test --exclude __pycache__ --exclude .DS_Store "$d" "$OUT/app/"; done
cp package.json web-install.sh "$OUT/app/"   # web-install.sh: nút Cập nhật trong panel chạy nó
mkdir -p "$OUT/app/plugin/js" && cp plugin/js/colors.js "$OUT/app/plugin/js/"   # server dùng chung với panel
(cd plugin && zip -qrX "$OUT/Crossianeer.ccx" . -x '*.DS_Store')
cp -R licenses "$OUT/"; cp installer/install.command "$OUT/"; sed "s/@MINOS@/$(cut -d. -f1 runtime/MIN_MACOS)/" installer/HUONG-DAN.txt > "$OUT/HUONG-DAN.txt"
# Không để lọt đường dẫn hay email của máy đóng gói.
if grep -rIlE "/Users/[a-z]|@crossian\.com|GoogleDrive-[a-z0-9]" "$OUT/app" plugin || grep -rlE "$HOME|@crossian\.com" runtime; then echo "✗ Các file trên còn đường dẫn riêng của máy này"; exit 1; fi
# Chạy thử server từ chính gói vừa tạo, với HOME trống: thiếu file nào là lộ ngay ở đây.
T="$(mktemp -d)"; P=3947
HOME="$T" CROSSIANEER_HOME="$T/cx" CROSSIANEER_PORT=$P runtime/bin/node "$OUT/app/server/index.js" >"$T/log" 2>&1 & SP=$!
trap 'kill $SP 2>/dev/null || true; rm -rf "$T"' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do curl -fs "http://127.0.0.1:$P/health" >/dev/null 2>&1 && break; sleep 0.5; done
node scripts/pack-check.mjs "http://127.0.0.1:$P" "$T" || { echo "✗ Gói chạy lỗi:"; tail -20 "$T/log"; exit 1; }
(cd "$ROOT/dist" && ditto -c -k --keepParent "Crossianeer-v$V" "Crossianeer-v$V-cap-nhat.zip")
cp -cR runtime "$OUT/runtime"      # bản sao APFS, không tốn thêm chỗ
(cd "$ROOT/dist" && ditto -c -k --keepParent "Crossianeer-v$V" "Crossianeer-v$V.zip")
for z in "$OUT.zip" "$OUT-cap-nhat.zip"; do echo "✓ dist/$(basename "$z") ($(du -h "$z" | cut -f1))"; done
