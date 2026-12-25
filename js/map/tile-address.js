/**
 * Adresse aus der Kachel der Karte – die liegt schon im Speicher des Browsers, also in Millisekunden statt nach einer
 * Anfrage an den Suchdienst. Gelesen wird die Kachel mit Zoom 14 selbst (map/tile-pois.js decodeLayer): Näher heran
 * schneidet MapLibre sie nach und behält nur die gerade gezeichneten Ebenen, Hausnummern also erst ab Zoom 17.
 * Die Kacheln (OpenMapTiles) haben Hausnummern als Punkte („housenumber“, ohne Straße) und Straßen mit Namen als
 * Linien („transportation_name“): Zur nächsten Hausnummer gehört die nächste Straße. An einer Ecke kann das die
 * falsche sein, darum `sure`: false, wenn eine zweite Straße fast so nah liegt. Der Suchdienst berichtigt danach.
 */
import { decodeLayer, tileRange } from './tile-pois.js';

const HOUSE_M = 40;
const STREET_M = 80;
/** Zweite Straße höchstens so viel weiter weg (Faktor, dazu Meter) – dann ist offen, welche gilt */
const CLOSE = 1.4, CLOSE_M = 5;
const NO_ADDRESS = new Set(['path', 'track', 'rail', 'transit', 'ferry', 'motorway', 'aerialway']);

/** Abstand in Metern um den Punkt, flach gerechnet */
const flat = ([lon, lat]) => {
  const k = 111320, kx = k * Math.cos(lat * Math.PI / 180);
  return ([x, y]) => [(x - lon) * kx, (y - lat) * k];
};

function toLine(xy, coords) {
  let best = Infinity;
  for (let i = 1, a = xy(coords[0]); i < coords.length; i += 1) {
    const b = xy(coords[i]);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const s = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a[0] + s * dx, a[1] + s * dy));
    a = b;
  }
  return best;
}

const cache = new Map();           // URL → Promise<{ houses, streets }>

function load(url, x, y) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then(async (res) => {
      const buf = res.ok ? await res.arrayBuffer() : new ArrayBuffer(0);
      return { houses: decodeLayer(buf, x, y, 'housenumber'), streets: decodeLayer(buf, x, y, 'transportation_name', { lines: true }) };
    }).catch((err) => { cache.delete(url); throw err; }));
    if (cache.size > 12) cache.delete(cache.keys().next().value);
  }
  return cache.get(url);
}

/** → { street, housenumber, sure } oder null (keine Hausnummer in der Nähe, keine Karte) */
export async function tileAddress(map, point) {
  const template = map.getSource('openmaptiles')?.tiles?.[0];
  if (!template) return null;
  const dy = STREET_M / 111320, dx = dy / Math.cos(point[1] * Math.PI / 180);
  const tiles = await Promise.all(tileRange([point[0] - dx, point[1] - dy, point[0] + dx, point[1] + dy])
    .map(([z, x, y]) => load(template.replace('{z}', z).replace('{x}', x).replace('{y}', y), x, y)));
  const xy = flat(point);
  let house = null, near = HOUSE_M;
  for (const h of tiles.flatMap((x) => x.houses)) {
    const d = Math.hypot(...xy(h.point));
    if (h.props.housenumber && d <= near) { near = d; house = h; }
  }
  if (!house) return null;
  const from = flat(house.point);
  const streets = new Map();
  for (const { props, lines } of tiles.flatMap((x) => x.streets)) {
    if (!props.name || NO_ADDRESS.has(props.class)) continue;
    for (const l of lines) streets.set(props.name, Math.min(streets.get(props.name) ?? Infinity, toLine(from, l)));
  }
  const [first, second] = [...streets].filter(([, d]) => d <= STREET_M).sort((a, b) => a[1] - b[1]);
  if (!first) return null;
  // Mehrere Nummern an einem Haus stehen in OSM als „12;14“
  const housenumber = String(house.props.housenumber).replace(/;\s*/g, ', ');
  return { street: first[0], housenumber, sure: !second || second[1] > first[1] * CLOSE + CLOSE_M };
}
