#!/bin/bash
# Cài Crossianeer cho Premiere Pro (Mac chip Apple). Chạy lại = cập nhật.
# Mọi thứ đã nằm trong bộ cài: không tải mạng, không cần mật khẩu, không dùng chương trình nào có sẵn trên máy ngoài macOS và Premiere.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
SRC="$(cd "$(dirname "$0")" && pwd)"
H="$HOME/Library/Application Support/Crossianeer"; R="$H/runtime"
CEP="$HOME/Library/Application Support/Adobe/CEP/extensions/com.crossian.crossianeer-mogrt"
UPIA="${CX_UPIA:-/Library/Application Support/Adobe/Adobe Desktop Common/RemoteComponents/UPI/UnifiedPluginInstallerAgent/UnifiedPluginInstallerAgent.app/Contents/MacOS/UnifiedPluginInstallerAgent}"
PORT="${CROSSIANEER_PORT:-3040}"

step() { echo; echo "▸ $*"; }
ok()   { echo "  ✓ $*"; }
warn() { echo "  ! $*"; WARN="${WARN:-}
  ! $*"; }
die()  { echo; echo "  ✗ $*"; echo "  Chưa cài xong. Sửa lỗi trên rồi chạy lại file này."; echo; exit 1; }
# Chép file của bộ cài và bỏ cờ "tải từ mạng" trên bản chép (ditto --noqtn không bỏ được cờ có sẵn): còn cờ thì macOS chặn không cho chạy.
chep() { ditto "$1" "$2" && { xattr -dr com.apple.quarantine "$2" 2>/dev/null || true; }; }
loi()  { local m; m="$(tail -1 "$TMP/loi" 2>/dev/null || true)"; echo "${m:-macOS đã chặn hoặc file bị hỏng}"; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

step "Kiểm tra máy"
[ "$(uname -s)" = Darwin ] || die "Crossianeer chỉ chạy trên macOS."
[ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] || die "Máy này không phải chip Apple (M1 trở lên). Phần nhận diện giọng nói cần chip Apple."
for f in app/server/index.js app/runtime.txt app/assets/mogrt app/assets/style app/assets/anim-preview/index.json app/assets/graphics-preview/index.json app/assets/fonts app/cep-helper/CSXS/manifest.xml Crossianeer.ccx; do
  [ -e "$SRC/$f" ] || die "Bộ cài thiếu $f. Hãy giải nén lại toàn bộ file zip rồi chạy file cài trong đó."
done
read -r NEED MINOS < "$SRC/app/runtime.txt"
OS="$(sw_vers -productVersion)"
[ "$(printf '%s\n%s\n' "$MINOS" "$OS" | sort -V | head -1)" = "$MINOS" ] || die "Máy đang dùng macOS $OS, Crossianeer cần macOS $MINOS trở lên. Cập nhật macOS trong System Settings → General → Software Update."
HAVE="$(cat "$R/VERSION" 2>/dev/null || true)"
if [ "$HAVE" != "$NEED" ] && [ "$(cat "$SRC/runtime/VERSION" 2>/dev/null || true)" != "$NEED" ]; then
  die "Đây là gói cập nhật, máy này cần gói đầy đủ (file zip không có chữ cap-nhat)."
fi
FREE=$(df -g "$HOME" | awk 'NR==2{print $4}')
[ "$FREE" -ge 3 ] || die "Ổ đĩa còn ${FREE} GB. Cần trống ít nhất 3 GB."
ok "macOS $OS, còn trống ${FREE} GB"

step "Chép Crossianeer"
mkdir -p "$H"
rm -rf "$H/app.new"; chep "$SRC/app" "$H/app.new"
rm -rf "$H/app.old"; [ ! -d "$H/app" ] || mv "$H/app" "$H/app.old"
mv "$H/app.new" "$H/app"; rm -rf "$H/app.old"
ok "xong"

step "Bộ nhận diện giọng nói"
if [ "$HAVE" = "$NEED" ] && "$R/bin/node" -v >/dev/null 2>&1; then ok "đã có, giữ nguyên"
else
  [ -d "$SRC/runtime" ] || die "Bộ chạy trên máy bị hỏng. Hãy cài bằng gói đầy đủ."
  rm -rf "$R.new"; chep "$SRC/runtime" "$R.new"; rm -rf "$R"; mv "$R.new" "$R"
  ok "đã chép"
fi
# Đồ của bộ cài đời trước (tải từ mạng), không còn dùng.
[ ! -f "$H/venv/pyvenv.cfg" ] || rm -rf "$H/venv"
rm -f "$H/bin/node" "$H/bin/ffmpeg" "$H/bin/uv"; rmdir "$H/bin" 2>/dev/null || true
# Nghe thử thật một giây: chip, model, ffmpeg đều phải chạy được trên chính máy này.
"$R/bin/ffmpeg" -v error -f lavfi -i "sine=frequency=300:duration=1" -ar 16000 "$TMP/thu.wav" 2>"$TMP/loi" || die "ffmpeg không chạy được: $(loi)"
PATH="$R/bin:$PATH" "$R/python/bin/python3.12" -I "$H/app/py/transcribe.py" "$TMP/thu.wav" --out "$TMP/thu.json" --model "$R/model" --language en 2>"$TMP/loi" && [ -s "$TMP/thu.json" ] || die "Nhận diện giọng nói không chạy được: $(loi)"
ok "đã nghe thử trên máy này"

step "Phần ghi chữ vào MOGRT (extension Crossianeer MOGRT)"
if [ -L "$CEP" ]; then ok "đang trỏ tới bản dev, giữ nguyên"
else
  mkdir -p "$(dirname "$CEP")"; rm -rf "$CEP"; chep "$H/app/cep-helper" "$CEP"
  # Extension nội bộ không có chữ ký Adobe → Premiere chỉ nạp khi bật chế độ này (cho mọi extension CEP của tài khoản này).
  for v in 9 10 11 12 13; do defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1; done
  ok "đã cài, và bật PlayerDebugMode của Adobe (cho phép extension nội bộ chưa ký)"
fi

step "Panel Crossianeer trong Premiere"
# Gỡ hết bản cũ trước: Premiere đang mở mà cài hai lần liền thì Adobe giữ cả hai bản, menu hiện hai Crossianeer.
if [ -x "$UPIA" ]; then for i in 1 2 3 4 5 6 7 8; do
  "$UPIA" --list all >"$TMP/ds" 2>/dev/null || true
  grep -qE '^ *(Enabled|Disabled) +Crossianeer ' "$TMP/ds" || break
  "$UPIA" --remove Crossianeer >/dev/null 2>&1 || break
done; fi
if [ -x "$UPIA" ] && OUT="$("$UPIA" --install "$SRC/Crossianeer.ccx" 2>&1)"; then ok "đã cài"
else
  [ -z "${OUT:-}" ] || echo "$OUT" | tail -3 | sed 's/^/    /'
  [ -n "${CX_NO_OPEN:-}" ] || open "$SRC/Crossianeer.ccx" || true
  warn "Chưa tự cài được panel. Mở Creative Cloud, đăng nhập, rồi bấm đúp Crossianeer.ccx và chọn Install."
fi

step "Chạy thử"
# Tắt server cũ sau khi đã thay xong file: Premiere đang mở thì extension tự bật lại server trong vài giây, tắt sớm là nó bật lại bản cũ.
# Chỉ tắt đúng server của bản cài này.
for p in $(lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | sort -u || true); do
  case "$(ps -o command= -p "$p")" in *"$H/app/server/index.js"*) kill "$p" || true; sleep 1 ;; esac
done
if curl -fs -m 3 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then :
elif lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then die "Cổng $PORT đang bị một chương trình khác dùng: $(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN | awk 'NR==2{print $1}'). Thoát chương trình đó rồi chạy lại."
else (cd "$H/app"; nohup "$R/bin/node" "$H/app/server/index.js" >>"$H/server.log" 2>&1 </dev/null &); fi
for i in 1 2 3 4 5 6 7 8 9 10; do curl -fs -m 2 "http://127.0.0.1:$PORT/health" >"$TMP/health" 2>/dev/null && break; sleep 1; done
grep -q '"whisper":true' "$TMP/health" 2>/dev/null || die "Server không trả lời. Xem log: $H/server.log"
VER="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$H/app/package.json" | head -1)"
grep -q "\"version\":\"$VER\"" "$TMP/health" || die "Cổng $PORT đang chạy một bản Crossianeer khác. Thoát Premiere, khởi động lại máy rồi chạy lại file này."
ok "server $VER chạy ở cổng $PORT"

echo; echo "Xong. Thoát Premiere rồi mở lại, vào Window → UXP Plugins → Crossianeer.${WARN:-}"
echo "Nút AI ngắt câu dùng Claude Code nếu máy có; không có thì tự ngắt theo dấu câu."; echo
