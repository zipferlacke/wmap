/**
 * Sperrungen und Baustellen auf der Karte, immer da: was die Straßenverwaltungen im Ausschnitt melden (services/roads.js).
 * Ab Zoom 12; geladen wird nach jeder Kartenbewegung nur, was fehlt. Antippen zeigt die Meldung (app/place.js showTrafficItem).
 */
import { map } from './core.js';
import { activeAt, roadsIn } from '../services/roads.js';
import { TRAFFIC_ICON } from './traffic-along.js';
import { underRoute } from '../map/map.js';
import { slowNet } from '../map/slow-net.js';

const MIN_ZOOM = 12;
let last = 0, items = [];
export const roadItem = (i) => items[i] ?? null;
export const ROAD_LAYERS = ['roads-icon', 'roads-line'];

function ensure() {
  if (map.getSource('roads')) return;
  map.addSource('roads', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  // Unter der Route und der Beschriftung; Geplantes blass
  const before = underRoute(map);
  const opacity = ['case', ['get', 'now'], 0.9, 0.4];
  map.addLayer({ id: 'roads-area', type: 'fill', source: 'roads', minzoom: MIN_ZOOM, filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'now'], 0.35, 0.15] } }, before);
  map.addLayer({
    id: 'roads-line', type: 'line', source: 'roads', minzoom: MIN_ZOOM, filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-opacity': opacity, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 7] },
  }, before);
  map.addLayer({
    id: 'roads-icon', type: 'symbol', source: 'roads', minzoom: MIN_ZOOM, filter: ['==', ['geometry-type'], 'Point'],
    layout: {
      'icon-image': ['concat', 'cat-traffic-', ['get', 'kind']], 'icon-anchor': 'bottom', 'symbol-sort-key': ['get', 'order'],
      // Weit draußen dürfen Symbole einander verdrängen, nah sind alle zu sehen
      'icon-allow-overlap': ['step', ['zoom'], false, 14, true], 'icon-size': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 14, 0.85],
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
  if (map.getZoom() < MIN_ZOOM || slowNet()) return;
  const turn = (last += 1);
  try {
    const list = await roadsIn(map.getBounds().toArray().flat());
    // Inzwischen weitergeschoben, oder derselbe Kasten wie zuvor und schon gezeichnet
    if (turn !== last || list === items || (!list.length && !items.length)) return;
    items = list;
    ensure();
    draw();
  } catch { /* offline oder Server weg: die Karte bleibt ohne */ }
}

// Eingebettet (einbinden.html) bleibt die Karte ohne Meldungen; bei schlechtem Netz kommen sie, sobald es wieder gut ist
if (!document.documentElement.classList.contains('embed')) {
  let timer = null;
  const soon = () => { clearTimeout(timer); timer = setTimeout(load, 300); };
  map.on('moveend', soon);
  addEventListener('wmap:net', soon);
  if (map.loaded()) soon(); else map.once('load', soon);
}
