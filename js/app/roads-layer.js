/**
 * Kartenebene „Sperrungen & Baustellen“ (Ebenen-Menü): was die Straßenverwaltungen im Ausschnitt melden (services/roads.js).
 * Ab Zoom 10; geladen wird nach jeder Kartenbewegung nur, was fehlt. Antippen zeigt die Meldung (app/place.js showTrafficItem).
 */
import { map } from './core.js';
import { activeAt, roadsIn } from '../services/roads.js';
import { TRAFFIC_ICON } from './traffic-along.js';
import { toast } from '../ui/dialogs.js';
import { t } from '../core/i18n.js';

const MIN_ZOOM = 10;
let on = false, started = false, ctl = null, items = [], warned = false;
export const roadItem = (i) => items[i] ?? null;
export const ROAD_LAYERS = ['roads-icon', 'roads-line'];

function ensure() {
  if (map.getSource('roads')) return;
  map.addSource('roads', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  // Unter der Route und den Treffern; Geplantes blass
  const before = map.getStyle().layers.find((l) => /^(route|hl-|highlight|traffic|poi-dot)/.test(l.id))?.id;
  const opacity = ['case', ['get', 'now'], 0.9, 0.4];
  map.addLayer({ id: 'roads-area', type: 'fill', source: 'roads', minzoom: MIN_ZOOM, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'now'], 0.35, 0.15] } }, before);
  map.addLayer({
    id: 'roads-line', type: 'line', source: 'roads', minzoom: MIN_ZOOM, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-opacity': opacity, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.5, 16, 7] },
  }, before);
  map.addLayer({
    id: 'roads-icon', type: 'symbol', source: 'roads', minzoom: MIN_ZOOM, filter: ['==', ['geometry-type'], 'Point'],
    layout: {
      'icon-image': ['concat', 'cat-traffic-', ['get', 'kind']], 'icon-anchor': 'bottom', 'symbol-sort-key': ['get', 'order'],
      // Weit draußen dürfen Symbole einander verdrängen, nah sind alle zu sehen
      'icon-allow-overlap': ['step', ['zoom'], false, 14, true], 'icon-size': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 14, 0.85],
    },
    paint: { 'icon-opacity': ['case', ['get', 'now'], 1, 0.6] },
  }, before);
}

function draw() {
  const now = Date.now();
  const features = items.flatMap((x, i) => {
    const properties = { i, kind: x.kind, color: TRAFFIC_ICON[x.kind][1], now: activeAt(x, now), order: x.kind === 'closure' ? 0 : 1 };
    return [
      ...x.paths.map((c) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: c } })),
      ...x.area.map((c) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [c] } })),
      { type: 'Feature', properties, geometry: { type: 'Point', coordinates: x.point } },
    ];
  });
  map.getSource('roads').setData({ type: 'FeatureCollection', features });
}

async function load() {
  if (!on || map.getZoom() < MIN_ZOOM) return;
  ctl?.abort();
  ctl = new AbortController();
  const { signal } = ctl;
  try {
    const list = await roadsIn(map.getBounds().toArray().flat(), { signal });
    if (signal.aborted || !on) return;
    items = list;
    draw();
  } catch (err) {
    if (err.name === 'AbortError' || warned) return;
    warned = true;
    toast(t('roads.failed', { error: err.message }));
  }
}

function set(next) {
  on = next;
  if (!on) {
    ctl?.abort();
    items = [];
    if (map.getSource('roads')) draw();
    return;
  }
  ensure();
  warned = false;
  if (started && map.getZoom() < MIN_ZOOM) toast(t('roads.zoom_in'));
  load();
}

// Beim Start meldet das Menü die gespeicherte Wahl – dann ohne den Hinweis zum Heranzoomen
addEventListener('wmap:roads', (e) => { if (e.detail !== on) set(e.detail); started = true; });
let timer = null;
map.on('moveend', () => { if (!on) return; clearTimeout(timer); timer = setTimeout(load, 300); });
