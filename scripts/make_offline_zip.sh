#!/bin/sh
# Builds VRP-Learn-offline.zip: the site (docs/) plus start files and a README for running it from a local server.
# Usage: scripts/make_offline_zip.sh [output.zip]   (default: dist/VRP-Learn-offline.zip)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
out=${1:-$here/dist/VRP-Learn-offline.zip}
case $out in /*) ;; *) out=$(pwd)/$out ;; esac
ver=$(sed -n "s/.*VERSION: '\([^']*\)'.*/\1/p" "$here/docs/assets/vrp.js" | head -n 1)
node "$here/scripts/build_sw.mjs" --check
tmp=$(mktemp -d); dir="$tmp/VRP-Learn-$ver"
mkdir -p "$dir" "$(dirname "$out")"
cp -R "$here/docs/." "$dir/"
cp "$here/scripts/offline/start-windows.bat" "$here/scripts/offline/serve.ps1" "$here/scripts/offline/start-mac.command" "$here/scripts/offline/start-linux.sh" "$dir/"
sed "s/@VERSION@/$ver/" "$here/scripts/offline/README.txt" > "$dir/README.txt"
cp "$here/LICENSE" "$dir/LICENSE.txt"
chmod +x "$dir/start-mac.command" "$dir/start-linux.sh"
rm -f "$out"; (cd "$tmp" && zip -qr -X "$out" "VRP-Learn-$ver")
rm -rf "$tmp"
echo "$out ($(du -h "$out" | cut -f1), version $ver)"
