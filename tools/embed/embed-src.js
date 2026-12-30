/**
 * WMap-Karte für fremde Webseiten → ../../embed.js (gebaut mit tools/embed/build.sh).
 *
 *   <script src="https://app.wuefl.de/wmap/embed.js"></script>
 *   const map = new maplibregl.Map({ container: 'map', center: [9.93, 51.53], zoom: 13 });     // ohne style
 *   const wmap = WMap.add(map, { satellite: false, buildings: true, relief: true, trails: false,
 *                                buttons: ['satellite', 'buildings', 'relief'], dark: 'auto' });
 *   map.on('load', () => map.addSource(…));                                                    // eigene Ebenen
 *   wmap.relief = false;  wmap.buildings = !wmap.buildings;                                    // jederzeit umschalten
 *
 * Aussehen, Satellit und Luftbilder kommen aus denselben Dateien wie in WMap (js/map/); was die App drumherum braucht,
 * ersetzt stubs.js. Die Bilder und Kacheln lädt der Browser direkt bei den Anbietern, nichts geht über WMap.
 */
import { fixStyle, germanLabels, calmLabels, colorBuildings, addHouseNumbers, rememberColors, paintTheme, firstRoadLayer, BASE_POI_LAYERS, DEM_SOURCE, HILLSHADE, RELIEF } from '../../js/map/map.js';
import { SAT, showSatellite } from '../../js/map/satellite.js';
import { aerialProtocol } from '../../js/map/aerial.js';
import { STYLE_URL } from '../../js/core/config.js';
import { theme, t } from './stubs.js';

const TRAILS = { type: 'raster', tileSize: 256, maxzoom: 17, tiles: ['https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png'], attribution: '<a href="https://waymarkedtrails.org" target="_blank" rel="noopener">Waymarked Trails</a> (CC BY-SA)' };
const HEIGHTS = '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">Mapterhorn</a> · <a href="https://app.wuefl.de/wmap/" target="_blank" rel="noopener">WMap</a>';
const KEYS = ['satellite', 'buildings', 'relief', 'trails'];
const ICONS = {
  satellite: '<path d="M4 20c0-5 3-8 8-8M4 16c0-2 1-4 4-4M13 7l4 4M9 11l4 4 2-2-4-4zM15 5l4 4 2-2-4-4z"/>',
  buildings: '<path d="M4 20V9h7v11M11 20V4h9v16M2 20h20M7 12v0M7 16v0M14 8h3M14 12h3M14 16h3"/>',
  relief: '<path d="M2 19l7-11 5 8 2-3 6 6z"/>',
  trails: '<path d="M6 20c0-4 6-4 6-8s6-4 6-8M4 20h4M16 4h4"/>',
};

function add(map, options = {}) {
  const lib = options.maplibregl ?? globalThis.maplibregl;
  if (lib?.addProtocol) { globalThis.maplibregl ??= lib; aerialProtocol(); }
  const on = { satellite: !!options.satellite, buildings: options.buildings !== false, relief: options.relief !== false, trails: !!options.trails };
  const pictures = lib?.addProtocol ? SAT : SAT.filter((s) => /^https:/.test(s.tiles));
  const system = matchMedia('(prefers-color-scheme: dark)');
  const wantDark = () => (options.dark === true || options.dark === false ? options.dark : getComputedStyle(map.getContainer()).colorScheme === 'dark' || (!/^(light|only light)$/.test(getComputedStyle(map.getContainer()).colorScheme) && system.matches && options.dark === 'auto'));
  let ready = false;

  const show = (id, yes) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', yes ? 'visible' : 'none'); };
  const apply = {
    satellite: () => showSatellite(map, on.satellite, pictures),
    buildings: () => { for (const id of ['building-3d', 'building-roof']) show(id, on.buildings); if (map.getLayer('building')) map.setLayerZoomRange('building', 13, on.buildings ? 14 : 24); },
    relief() {
      if (on.relief && !map.getSource('wmap-terrain')) {
        map.addSource('wmap-terrain', { ...DEM_SOURCE, attribution: HEIGHTS });
        map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'wmap-terrain', paint: { 'hillshade-exaggeration': RELIEF, ...HILLSHADE[theme.dark ? 'dark' : 'light'] } }, firstRoadLayer(map));
      }
      show('hillshade', on.relief);
    },
    trails() {
      if (on.trails && !map.getSource('wmap-trails')) { map.addSource('wmap-trails', TRAILS); map.addLayer({ id: 'wmap-trails', type: 'raster', source: 'wmap-trails', paint: { 'raster-opacity': 0.85 } }, map.getStyle().layers.find((l) => l.type === 'symbol')?.id); }
      show('wmap-trails', on.trails);
    },
  };

  map.setStyle(STYLE_URL, { transformStyle: (prev, next) => {
    // Orte behalten die Symbole des Grundstils: Die Symbolschrift von WMap gibt es auf der fremden Seite nicht
    const icons = new Map(next.layers.filter((l) => BASE_POI_LAYERS.includes(l.id)).map((l) => [l.id, l.layout?.['icon-image']]));
    const style = fixStyle(next);
    for (const l of style.layers) if (icons.get(l.id)) l.layout['icon-image'] = icons.get(l.id);
    return style;
  } });
  map.once('style.load', () => {
    theme.dark = wantDark();
    if (options.globe) map.setProjection({ type: 'globe' });
    germanLabels(map);
    calmLabels(map);
    colorBuildings(map);
    addHouseNumbers(map);
    rememberColors(map);
    paintTheme(map);
    ready = true;
    for (const k of KEYS) apply[k]();
  });
  system.addEventListener('change', () => { if (ready && options.dark === 'auto') wmap.dark = wantDark(); });

  const wmap = { map };
  const buttons = new Map();
  for (const k of KEYS) Object.defineProperty(wmap, k, { enumerable: true, get: () => on[k], set(v) {
    on[k] = !!v;
    buttons.get(k)?.setAttribute('aria-pressed', String(on[k]));
    if (ready) apply[k]();
  } });
  Object.defineProperty(wmap, 'dark', { get: () => !!theme.dark, set(v) { theme.dark = !!v; if (ready) paintTheme(map); } });

  const wanted = (options.buttons === true ? KEYS : options.buttons ?? []).filter((k) => KEYS.includes(k));
  if (wanted.length) {
    const box = document.createElement('div');
    box.className = 'maplibregl-ctrl maplibregl-ctrl-group wmap-buttons';
    for (const k of wanted) {
      const b = Object.assign(document.createElement('button'), { type: 'button', title: t(k), innerHTML: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>` });
      b.setAttribute('aria-label', t(k));
      b.setAttribute('aria-pressed', String(on[k]));
      b.style.cssText = 'display:grid;place-items:center;color:#333';
      const paint = () => { b.style.color = b.getAttribute('aria-pressed') === 'true' ? '#1a73e8' : '#555'; };
      new MutationObserver(paint).observe(b, { attributes: true, attributeFilter: ['aria-pressed'] });
      paint();
      b.addEventListener('click', () => { wmap[k] = !on[k]; });
      box.append(b);
      buttons.set(k, b);
    }
    map.addControl({ onAdd: () => box, onRemove: () => box.remove() }, options.position ?? 'top-right');
  }
  return wmap;
}

globalThis.WMap = { add };
