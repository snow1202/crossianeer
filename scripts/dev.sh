#!/bin/bash
# scripts/dev.sh — chạy Crossianeer khi dev (không đụng Claude Bridge :3030 hay extension Claude MOGRT).
#   bash scripts/dev.sh start   khởi động server :3040 (nền), nối CEP helper, nạp panel vào Premiere
#   bash scripts/dev.sh server  chỉ khởi động lại server
#   bash scripts/dev.sh panel   chỉ nạp lại panel
#   bash scripts/dev.sh stop    tắt server, gỡ panel
#   bash scripts/dev.sh log     xem log server
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOME_DIR="$HOME/Library/Application Support/Crossianeer"
PIDF="$HOME_DIR/server.pid"; LOG="$HOME_DIR/server.log"
CEP_LINK="$HOME/Library/Application Support/Adobe/CEP/extensions/com.crossian.crossianeer-mogrt"
mkdir -p "$HOME_DIR"

server_stop() {
  if [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; then kill "$(cat "$PIDF")"; sleep 0.3; fi
  rm -f "$PIDF"
  # pid file có thể lệch: tắt cả tiến trình đang giữ :3040 nếu đó đúng là server Crossianeer (không đụng gì khác)
  local p
  for p in $(lsof -nP -tiTCP:3040 -sTCP:LISTEN 2>/dev/null || true); do
    local cmd cwd; cmd="$(ps -o command= -p "$p")"; cwd="$(lsof -a -p "$p" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
    if [[ "$cmd" == *"$ROOT/server/index.js"* ]] || { [[ "$cmd" == *"server/index.js"* ]] && [ "$cwd" = "$ROOT" ]; }; then kill "$p"; sleep 0.3; fi
  done
}
server_start() {
  server_stop
  nohup node "$ROOT/server/index.js" >> "$LOG" 2>&1 &
  echo $! > "$PIDF"
  sleep 0.8
  kill -0 "$(cat "$PIDF")" 2>/dev/null && curl -sf http://127.0.0.1:3040/health > /dev/null && echo "✓ Server chạy ở :3040 (pid $(cat "$PIDF"))" || { echo "✗ Server không lên — xem: bash scripts/dev.sh log"; exit 1; }
}
cep_link() {
  if [ -L "$CEP_LINK" ] || [ ! -e "$CEP_LINK" ]; then ln -sfn "$ROOT/cep-helper" "$CEP_LINK"; echo "✓ CEP helper: $CEP_LINK (Premiere cần mở lại một lần để thấy)"; fi
}
panel_load() { node "$ROOT/scripts/uxp-load.mjs" load "$ROOT/plugin"; }

case "${1:-start}" in
  start) server_start; cep_link; panel_load || echo "· Panel chưa nạp: mở app Adobe UXP Developer Tools rồi chạy: bash scripts/dev.sh panel" ;;
  server) server_start ;;
  panel) panel_load ;;
  stop) server_stop; node "$ROOT/scripts/uxp-load.mjs" unload || true; echo "✓ Đã tắt" ;;
  log) tail -n 50 -f "$LOG" ;;
  *) echo "Dùng: start | server | panel | stop | log"; exit 1 ;;
esac
