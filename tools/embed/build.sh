#!/bin/sh
# embed.js neu bauen – nach Änderungen an js/map/map.js, satellite.js, aerial.js, aerial-lands.js, mapterhorn.js oder hier.
# esbuild kommt dafür in einen eigenen Ordner außerhalb des Projekts.
set -e
cd "$(dirname "$0")"
BOX="${TMPDIR:-/tmp}/wmap-embed-build"
[ -d "$BOX/node_modules/esbuild" ] || npm install --silent --no-audit --no-fund --prefix "$BOX" esbuild@0.25
cp build.mjs "$BOX/build.mjs"
sed "s#fileURLToPath(import.meta.url)#'$(pwd)/build.mjs'#" build.mjs > "$BOX/build.mjs"
node "$BOX/build.mjs"
ls -l ../../embed.js
