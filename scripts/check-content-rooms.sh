#!/bin/sh
# scripts/no-room-in-runtime skips .md files, but this site's pages are written in content/*.md.
# So check copies of them as .txt (content/README.md is a note for editors, not a page).
set -e
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
find content -name '*.md' ! -name README.md | while read -r f; do
  # a leading # is a heading here, but a comment to the checker
  sed 's/^[[:space:]]*#*//' "$f" > "$dir/$(echo "$f" | tr / _).txt"
done
[ "$(ls "$dir" | wc -l)" -gt 5 ] || { echo "check-content-rooms: no content files found"; exit 1; }
python3 scripts/no-room-in-runtime --root "$dir"
