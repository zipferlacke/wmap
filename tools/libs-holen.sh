#!/bin/sh
# Fremde Bibliotheken nach libs/ holen – feste Versionen, damit Web, App und
# Offline-Cache dasselbe laden. Neue Version: Nummer hier ändern, Skript
# laufen lassen, danach tools/maplibre-anpassen.py (eigene Änderungen an
# MapLibre), testen, committen.
#   MapLibre GL JS  Karte                       libs/maplibre-gl/
#   Apache ECharts  Höhenprofil (elevation.js)  libs/echarts/
#   earcut          Dächer der Satelliten-Häuser (sat-buildings.js)  libs/earcut/
set -e
cd "$(dirname "$0")/.."
MAPLIBRE=5.24.0
ECHARTS=5.6.0
EARCUT=3.0.1

mkdir -p libs/maplibre-gl libs/echarts libs/earcut
for f in maplibre-gl.js maplibre-gl.css LICENSE.txt; do
  curl -fsSL "https://unpkg.com/maplibre-gl@$MAPLIBRE/$( [ "$f" = LICENSE.txt ] && echo "$f" || echo "dist/$f" )" -o "libs/maplibre-gl/$f"
done
curl -fsSL "https://unpkg.com/echarts@$ECHARTS/dist/echarts.esm.min.js" -o libs/echarts/echarts.esm.min.js
curl -fsSL "https://unpkg.com/echarts@$ECHARTS/LICENSE" -o libs/echarts/LICENSE
curl -fsSL "https://unpkg.com/earcut@$EARCUT/src/earcut.js" -o libs/earcut/earcut.js
curl -fsSL "https://unpkg.com/earcut@$EARCUT/LICENSE" -o libs/earcut/LICENSE
# PDF.js (Speisekarten): als .js, weil nicht jeder Server .mjs als JavaScript ausliefert
PDFJS=6.5.438
mkdir -p libs/pdfjs
curl -fsSL "https://unpkg.com/pdfjs-dist@$PDFJS/legacy/build/pdf.min.mjs" | sed '/sourceMappingURL/d' > libs/pdfjs/pdf.js
curl -fsSL "https://unpkg.com/pdfjs-dist@$PDFJS/legacy/build/pdf.worker.min.mjs" | sed '/sourceMappingURL/d' > libs/pdfjs/pdf.worker.js
curl -fsSL "https://unpkg.com/pdfjs-dist@$PDFJS/LICENSE" -o libs/pdfjs/LICENSE
echo "maplibre-gl $MAPLIBRE" > libs/VERSIONEN.txt
echo "echarts $ECHARTS" >> libs/VERSIONEN.txt
echo "earcut $EARCUT" >> libs/VERSIONEN.txt
echo "pdfjs-dist $PDFJS" >> libs/VERSIONEN.txt
du -sh libs/maplibre-gl libs/echarts libs/earcut
