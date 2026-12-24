#!/bin/bash
# Cài hoặc cập nhật Crossianeer bằng một lệnh Terminal:
#   curl -fsSL https://raw.githubusercontent.com/snow1202/crossianeer/main/web-install.sh | bash
# Tải bản mới nhất từ GitHub Releases rồi chạy install.command trong đó. Không cần mật khẩu.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
main() {   # gói trong hàm: mạng đứt giữa chừng thì bash không chạy nửa script
  local url="${CX_URL:-https://github.com/snow1202/crossianeer/releases/latest/download}"
  local dir="$HOME/Library/Caches/Crossianeer-cai-dat" have="$HOME/Library/Application Support/Crossianeer/runtime/VERSION"
  [ "$(uname -s)" = Darwin ] && [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] || { echo "✗ Crossianeer cần Mac chip Apple (M1 trở lên)."; exit 1; }
  [ "$(df -g "$HOME" | awk 'NR==2{print $4}')" -ge 4 ] || { echo "✗ Ổ đĩa cần trống ít nhất 4 GB."; exit 1; }
  lay() {   # $1 = tên gói → tải, giải nén, trả thư mục vào $SRC
    rm -rf "$dir"; mkdir -p "$dir"
    curl -fL --retry 3 --connect-timeout 20 --speed-limit 1000 --speed-time 60 --progress-bar -o "$dir/goi.zip" "$url/$1" || { echo "✗ Không tải được $1. Kiểm tra mạng rồi chạy lại."; exit 1; }
    ditto -x -k "$dir/goi.zip" "$dir"; rm -f "$dir/goi.zip"; SRC="$(ls -d "$dir"/Crossianeer-v*/ | head -1)"
  }
  local SRC need
  if [ -f "$have" ]; then
    echo "▸ Tải bản cập nhật (khoảng 30 MB)"; lay Crossianeer-cap-nhat.zip
    read -r need _ < "${SRC}app/runtime.txt"
    if [ "$(cat "$have")" != "$need" ]; then echo "▸ Bộ chạy đã đổi, tải gói đầy đủ (khoảng 550 MB)"; lay Crossianeer.zip; fi
  else echo "▸ Tải Crossianeer (khoảng 550 MB, chỉ lần đầu)"; lay Crossianeer.zip; fi
  /bin/bash "${SRC}install.command" </dev/null
  rm -rf "${SRC}runtime" "${SRC}app"   # giữ lại Crossianeer.ccx phòng khi phải cài panel bằng tay
}
main
