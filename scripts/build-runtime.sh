#!/bin/bash
# scripts/build-runtime.sh — gom bộ chạy kèm sẵn vào runtime/ (git bỏ qua): node, ffmpeg, Python + mlx-whisper, model Whisper.
# Chạy trên máy dev khi đổi phiên bản một trong các thứ đó; pack.sh chép nguyên runtime/ vào gói cài đầy đủ.
# Không tải gì từ mạng: lấy đồ có sẵn trên máy dev. Đổi nguồn bằng biến CX_NODE, CX_FFMPEG, CX_MODEL, CX_SITE.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; cd "$ROOT"
NODE="${CX_NODE:-/usr/local/bin/node}"
FF="${CX_FFMPEG:-$(ls "$HOME"/Library/Python/*/lib/python/site-packages/imageio_ffmpeg/binaries/ffmpeg-macos-aarch64-* 2>/dev/null | tail -1)}"
PY="$(readlink -f .venv/bin/python)"; PYROOT="$(dirname "$(dirname "$PY")")"
SITE="${CX_SITE:-$ROOT/.venv/lib/python3.12/site-packages}"
MODEL="${CX_MODEL:-$(node -p 'require("./server/model").findModel("mlx-community/whisper-large-v3-turbo").path')}"
O="$ROOT/runtime.new"; rm -rf "$O"; mkdir -p "$O/bin"
# node: chỉ giữ phần chip Apple, chỉ được phụ thuộc thư viện của macOS.
if lipo -archs "$NODE" | grep -q ' '; then lipo -thin arm64 "$NODE" -output "$O/bin/node"; else cp -L "$NODE" "$O/bin/node"; fi
cp -L "$FF" "$O/bin/ffmpeg"; chmod 755 "$O/bin/"*
# Python độc lập (bản python-build-standalone của uv), bỏ phần không dùng lúc chạy.
ditto "$PYROOT" "$O/python"
( cd "$O/python"; rm -rf include share lib/pkgconfig lib/python3.12/{test,idlelib,tkinter,turtledemo,ensurepip,lib2to3} lib/{tcl,tk,itcl,thread}* lib/libtcl* lib/libtk* lib/libpython3*.dylib lib/python3.12/lib-dynload/_tkinter* )
rm -f "$O/python/lib/python3.12/EXTERNALLY-MANAGED"
# Chỉ chép đúng các gói trong requirements.txt (theo danh sách file của từng gói).
"$PY" -I - "$ROOT/py/requirements.txt" "$SITE" "$O/python/lib/python3.12/site-packages" <<'P'
import csv, pathlib, re, shutil, sys
req, site, out = map(pathlib.Path, sys.argv[1:])
norm = lambda s: re.sub(r'[-_.]+', '-', s).lower()
info = {}
for d in site.glob('*.dist-info'):
    n, v = d.name[:-10].rsplit('-', 1); info[(norm(n), v)] = d
shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
for l in filter(None, map(str.strip, req.read_text().splitlines())):
    n, v = l.split('=='); d = info.get((norm(n), v))
    if not d: sys.exit(f'Thiếu gói {l} trong {site}')
    for row in csv.reader(open(d / 'RECORD')):
        p = row[0]
        if p.startswith('..') or p.endswith('.pyc') or re.search(r'(^|/)(tests?|include|cmake)/', p): continue
        t = out / p; t.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(site / p, t)
P
echo "· Tạo model 4-bit…"; .venv/bin/python -I py/quantize.py "$MODEL" "$O/model"
sed -i "" "s|$PYROOT|/install|g; s|$HOME|/install|g" "$O"/python/lib/python3.12/_sysconfigdata*.py
# Biên dịch sẵn, rồi kiểm: không file nào phụ thuộc thư viện ngoài macOS, ghi lại macOS thấp nhất chạy được.
find "$O/python" -name __pycache__ -type d -prune -exec rm -rf {} +
"$O/python/bin/python3.12" -I -B -m compileall -q -f -s "$O/" --invalidation-mode unchecked-hash "$O/python/lib/python3.12" >/dev/null || true
BAD=""; MIN=11.0
while IFS= read -r f; do
  file -b "$f" | grep -q Mach-O || continue
  otool -L "$f" | awk '/^\t/{print $1}' | grep -vE '^(/usr/lib/|/System/|@rpath/|@loader_path/|@executable_path/|/install/)' && BAD="$BAD $f"
  v="$(otool -l "$f" | awk '/minos/{print $2;exit}')"; MIN="$(printf '%s\n%s\n' "$MIN" "${v:-0}" | sort -V | tail -1)"
  codesign -v "$f" 2>/dev/null || codesign -f -s - "$f" 2>/dev/null
done < <(find "$O" -type f \( -perm -u+x -o -name '*.so' -o -name '*.dylib' \))
[ -z "$BAD" ] || { echo "✗ Phụ thuộc thư viện riêng của máy này:$BAD"; exit 1; }
echo "$MIN" > "$O/MIN_MACOS"
(cd "$O"; find . -type f ! -name VERSION -print0 | sort -z | xargs -0 shasum | shasum | cut -c1-12) > "$O/VERSION"
rm -rf "$ROOT/runtime"; mv "$O" "$ROOT/runtime"
echo "✓ runtime/ $(cat runtime/VERSION) · cần macOS $(cat runtime/MIN_MACOS) trở lên"; du -sh runtime/*
