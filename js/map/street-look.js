/**
 * Street View als Modell (in der Art von Streets GL): Boden aus den Kartendaten statt Luftbild – Straßen und Wege in
 * echter Breite (Meter statt Bildpunkte, sonst wird eine Straße aus der Nähe riesig), Gehwege als heller Rand neben
 * der Fahrbahn, Asphalt grau, Radwege rötlich, Rasen, Parks und Wald grün, Plätze gepflastert, Wasser blau.
 * Ändert nur Eigenschaften der vorhandenen Ebenen und merkt sich jeden alten Wert: `modelLook(map)` → `undo()`.
 */

const RAD = Math.PI / 180;

/*
 * Straßen und Wege als eigene Ebenen, je Breite eine. Eine „Breite nach class“ rechnet MapLibre je Kachel für deren
 * Zoomstufe aus, und auf Augenhöhe liegen Kacheln der Stufen 12 bis 25 im Bild. Feste Breiten gelten für alle gleich.
 *   [Arten, Breite (m), Rand bzw. Gehweg zusammen (m), Farbe, Farbe des Rands, Unterarten?]
 */
const ASPHALT = '#6b6e72', CURB = '#c4beb3', EARTH = '#9f957f';
const FOOT = ['pedestrian', 'footway', 'steps', 'corridor', 'platform'];
const ROADS = [
  [['track'], 3, 0.4, '#a89878', EARTH],
  [['path'], 1.8, 0.3, '#c4b28c', EARTH, ['!in', 'cycleway', ...FOOT]],
  [['path'], 2, 0.3, '#cfc6b6', EARTH, ['in', ...FOOT.filter((x) => x !== 'pedestrian')]],
  [['path'], 6, 0.4, '#cfc6b6', EARTH, ['in', 'pedestrian']],
  [['path'], 2.2, 0.3, '#b07468', EARTH, ['in', 'cycleway']],
  [['service'], 4, 1, ASPHALT, CURB],
  [['minor', 'busway'], 6.5, 4.4, ASPHALT, CURB],
  [['tertiary', 'raceway'], 9, 4.4, ASPHALT, CURB],
  [['secondary'], 11, 4.4, ASPHALT, CURB],
  [['primary'], 13, 4.4, ASPHALT, CURB],
  [['trunk'], 16, 0.6, ASPHALT, CURB],
  [['motorway'], 22, 0.6, ASPHALT, CURB],
  // Schotter; die Straßenbahn liegt im Pflaster bzw. Asphalt der Straße
  [['rail', 'transit'], 3.2, 0.6, '#8f877c', '#7d766c', ['!in', 'tram']],
  [['rail', 'transit'], 2.6, 0, '#7a7c80', null, ['in', 'tram']],
];
// Einbahn (`oneway`, nur Fahrstraßen – Fußgängerzonen tragen es auch): meist eine Fahrbahn einer zweibahnigen Straße – nur gut
// die halbe Breite, der Gehweg schmaler. Mit voller Breite deckten die beiden Fahrbahnen den Grünstreifen dazwischen zu
const ONEWAY = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor']);
const PAVED = '#bdb6a8';                // Pflaster rund um die Häuser
const APRON = 10;                       // … so breit (m, halb davon außen)
// Gleise obenauf: Schwellen (nur im Schotter) und zwei Schienen, Spur 1,435 m
const RAILS = ['all', ['in', 'class', 'rail', 'transit'], ['!=', 'brunnel', 'tunnel']];
const GAUGE = 1.435;

// Flächen: Ebene → Farbe
const FILLS = {
  background: '#93a66f', park: '#7aa553', landuse_residential: '#a3ad86', landcover_wood: '#5d8a43',
  landcover_grass: '#7fae55', landuse_pitch: '#6fa04a', landuse_track: '#b5715c', landuse_cemetery: '#86a568',
  landuse_hospital: '#b8b2a3', landuse_school: '#b8b2a3', landcover_sand: '#d9cba0', landcover_ice: '#e8eef2',
  water: '#5c8fb5', aeroway_fill: '#bdb8ad', road_area_pattern: '#cfc6b6',
};

/** Breite in Metern als line-width bzw. line-offset: Bildpunkte je Meter verdoppeln sich mit jeder Zoomstufe */
function meters(lat, w) {
  const k = 512 / (40075016.686 * Math.cos(lat * RAD));
  return ['interpolate', ['exponential', 2], ['zoom'], 12, ['*', w, k * 2 ** 12], 24, ['*', w, k * 2 ** 24]];
}

export function modelLook(map) {
  const undo = [];
  const paint = (id, prop, value) => {
    if (!map.getLayer(id)) return;
    const was = map.getPaintProperty(id, prop);
    undo.push(() => { if (map.getLayer(id)) map.setPaintProperty(id, prop, was); });
    map.setPaintProperty(id, prop, value);
  };
  const show = (id, on) => {
    if (!map.getLayer(id)) return;
    const was = map.getLayoutProperty(id, 'visibility') ?? 'visible';
    undo.push(() => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', was); });
    map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  };
  const lat = map.getCenter().lat;

  for (const l of map.getStyle().layers) {
    if (l.source !== 'openmaptiles') continue;
    if (l.type === 'line' && l['source-layer'] === 'transportation') {
      show(l.id, false);                 // stattdessen die eigenen (ROADS)
    } else if (l.type === 'line' && l['source-layer'] === 'waterway') {
      paint(l.id, 'line-width', meters(lat, /river/.test(l.id) ? 12 : 2.5));
      paint(l.id, 'line-color', FILLS.water);
    }
  }
  for (const [id, color] of Object.entries(FILLS)) {
    if (!map.getLayer(id)) continue;
    if (id === 'background') { paint(id, 'background-color', color); continue; }
    paint(id, 'fill-color', color);
    paint(id, 'fill-opacity', 1);
    if (map.getPaintProperty(id, 'fill-pattern')) paint(id, 'fill-pattern', undefined);
    show(id, true);
  }
  // Eigene Ebenen an die Stelle der Straßen des Stils: Pflaster, alle Ränder, dann alle Fahrbahnen, obenauf Gleise –
  // so laufen Kreuzungen ineinander, ohne dass ein Rand quer über die andere Straße geht
  const all = map.getStyle().layers;
  const last = all.findLastIndex((l) => l.type === 'line' && l['source-layer'] === 'transportation');
  const before = all[last + 1]?.id;
  const add = (layer) => {
    if (map.getLayer(layer.id)) return;
    map.addLayer({ source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 12, ...layer }, before);
    undo.push(() => { if (map.getLayer(layer.id)) map.removeLayer(layer.id); });
  };
  add({ id: 'sv-apron', 'source-layer': 'building', type: 'line', minzoom: 13, layout: { 'line-join': 'round' },
    paint: { 'line-color': PAVED, 'line-width': meters(lat, APRON) } });
  const lanes = ROADS.flatMap(([kinds, width, side, color, edge, sub], i) => {
    const base = ['all', ['in', 'class', ...kinds], ['!=', 'brunnel', 'tunnel'], ...(sub ? [[sub[0], 'subclass', ...sub.slice(1)]] : [])];
    const one = { width, side, color, edge };
    if (!kinds.some((k) => ONEWAY.has(k))) return [{ id: `${i}`, filter: base, ...one }];
    return [{ id: `${i}`, filter: [...base, ['!in', 'oneway', 1, -1]], ...one },
      { id: `${i}o`, filter: [...base, ['in', 'oneway', 1, -1]], ...one, width: width * 0.55, side: side / 2 }];
  });
  const round = { 'line-cap': 'round', 'line-join': 'round' };
  for (const r of lanes) if (r.edge) add({ id: `sv-edge-${r.id}`, type: 'line', filter: r.filter, layout: round, paint: { 'line-color': r.edge, 'line-width': meters(lat, r.width + r.side) } });
  for (const r of lanes) add({ id: `sv-road-${r.id}`, type: 'line', filter: r.filter, layout: round, paint: { 'line-color': r.color, 'line-width': meters(lat, r.width) } });
  // Mittellinie: 3 m Strich, 6 m Lücke
  add({ id: 'sv-center', type: 'line', minzoom: 14, filter: ['all', ['in', 'class', 'primary', 'secondary', 'tertiary'], ['!in', 'oneway', 1, -1], ['!=', 'brunnel', 'tunnel']],
    paint: { 'line-color': '#e6e4de', 'line-width': meters(lat, 0.15), 'line-dasharray': [20, 40] } });
  // Schwellen: kurze Striche quer – Strichlänge in Breiten der Linie (2,6 m): 0,24 m Holz, 0,4 m Lücke
  add({ id: 'sv-sleepers', type: 'line', minzoom: 15, filter: [...RAILS, ['!=', 'subclass', 'tram']],
    paint: { 'line-color': '#6e5c4b', 'line-width': meters(lat, 2.6), 'line-dasharray': [0.09, 0.15] } });
  for (const [id, side] of [['sv-rail-l', -1], ['sv-rail-r', 1]]) {
    add({ id, type: 'line', minzoom: 15, filter: RAILS, layout: { 'line-cap': 'butt' },
      paint: { 'line-color': '#9aa0a8', 'line-width': meters(lat, 0.12), 'line-offset': meters(lat, (side * GAUGE) / 2) } });
  }
  // Schummerung aus – auf Augenhöhe nur dunkle Flecken
  show('hillshade', false);
  // Grün nur echte Parks – die Ebene führt auch Schutzgebiete und Naturparks (der Geopark liegt über ganz Darmstadt)
  if (map.getLayer('park')) {
    const was = map.getFilter('park');
    undo.push(() => { if (map.getLayer('park')) map.setFilter('park', was); });
    map.setFilter('park', ['all', ...(was ? [was] : []), ['==', ['get', 'class'], 'park']]);
  }

  return () => { for (const f of undo.reverse()) f(); };
}
