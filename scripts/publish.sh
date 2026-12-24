#!/bin/bash
# scripts/publish.sh — đưa bản hiện tại lên GitHub (snow1202/crossianeer) và tạo bản phát hành kèm hai gói cài.
# Trước đó: commit xong, chạy pack.sh và install-test.sh. Trên GitHub mỗi bản là một commit, không kèm docs/ và lịch sử cục bộ.
set -euo pipefail
cd "$(dirname "$0")/.."; REPO=snow1202/crossianeer; V="$(node -p 'require("./package.json").version')"
[ -z "$(git status --porcelain)" ] || { echo "✗ Còn thay đổi chưa commit"; exit 1; }
[ "$(gh api user --jq .login)" = snow1202 ] || { echo "✗ gh chưa ở tài khoản snow1202 (gh auth switch -u snow1202)"; exit 1; }
Z="dist/Crossianeer-v$V"; [ -s "$Z.zip" ] && [ -s "$Z-cap-nhat.zip" ] || { echo "✗ Chưa đóng gói $V"; exit 1; }
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
export GIT_INDEX_FILE="$T/index"; git read-tree HEAD; git rm -rq --cached docs; TREE="$(git write-tree)"; unset GIT_INDEX_FILE
git fetch -q github main 2>/dev/null || true
P="$(git rev-parse -q --verify refs/remotes/github/main || true)"
export GIT_AUTHOR_NAME=snow1202 GIT_AUTHOR_EMAIL=264992488+snow1202@users.noreply.github.com GIT_COMMITTER_NAME=snow1202 GIT_COMMITTER_EMAIL=264992488+snow1202@users.noreply.github.com
C="$(printf 'Crossianeer %s\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\n' "$V" | git commit-tree "$TREE" ${P:+-p "$P"})"
git push github "$C:refs/heads/main"
ln "$Z.zip" "$T/Crossianeer.zip"; ln "$Z-cap-nhat.zip" "$T/Crossianeer-cap-nhat.zip"
gh release create "v$V" "$T/Crossianeer.zip" "$T/Crossianeer-cap-nhat.zip" -R "$REPO" --target "$C" --title "Crossianeer v$V" --notes-file "${1:?Cần file ghi chú phát hành}"
