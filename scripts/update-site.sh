#!/usr/bin/env bash
# Refresh the web app bundled in the iOS app (RubikTutor/Site) from the web repo.
#
#   scripts/update-site.sh                     # clone rubik-tutor.github.io (main)
#   scripts/update-site.sh ../rubik            # or build from a local checkout
#
# The site is built by the web repo's own Python package (pure standard library, so
# plain python3 is enough) and copied in. RubikTutor/Site/SOURCE.txt records the
# commit it came from, so every app build says exactly which web version it carries.
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
dest="$here/RubikTutor/Site"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [[ $# -ge 1 ]]; then
  src="$(cd "$1" && pwd)"
else
  git clone --quiet --depth 1 https://github.com/rubik-tutor/rubik-tutor.github.io.git "$work/web"
  src="$work/web"
fi

PYTHONPATH="$src/src" python3 -m rubik build-site "$work/site" >/dev/null
rm -f "$work/site/.nojekyll"          # a GitHub Pages marker, not part of the app

rm -rf "$dest"
mkdir -p "$dest"
cp -R "$work/site/." "$dest/"
{
  echo "repo:   https://github.com/rubik-tutor/rubik-tutor.github.io"
  echo "commit: $(git -C "$src" rev-parse HEAD)"
  echo "date:   $(git -C "$src" log -1 --format=%cI)"
} > "$dest/SOURCE.txt"

echo "RubikTutor/Site <- $(git -C "$src" rev-parse --short HEAD) ($(find "$dest" -type f | wc -l | tr -d ' ') files)"
