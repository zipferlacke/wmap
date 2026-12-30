/**
 * Tempolimit bei freier Fahrt – aus OpenStreetMap (`maxspeed`), für die ganze Gegend auf einmal statt für jeden Punkt einzeln:
 * Felder von 0,05° (gut 5 × 3,5 km) über Overpass, zuerst aus dem Zwischenspeicher des WMap-Servers (`share`). Gefragt
 * wird das Feld, in dem man ist, und das, in dem man in einer Minute sein wird. Mit Route kommen die Limits von Valhalla,
 * einmal für die ganze Strecke (nav/extras.js).
 */
import { destination } from '../core/geo.js';

const STEP = 0.05;
const GRID = 0.002;              // Grad je Kästchen im Feld, zum schnellen Finden
const NEAR_M = 25;
const MAX_FIELDS = 12;
const PAUSE_MS = 60000;          // nach einem Fehler
const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street';

const RURAL = { DE: 100, AT: 100, CH: 80 };
/** Wert von `maxspeed` → km/h oder null (keins, unbekannt) */
export function kmhOf(value) {
  const v = String(value ?? '').trim();
  const m = v.match(/^(\d+(?:\.\d+)?)\s*(mph|km\/h|kmh)?$/i);
  if (m) return Math.round(Number(m[1]) * (/mph/i.test(m[2] ?? '') ? 1.609344 : 1)) || null;
  if (v === 'walk') return 7;
  const [, land, kind] = v.match(/^([A-Z]{2}):(.+)$/) ?? [];
  if (!land) return null;
  const zone = kind.match(/^zone:?(\d+)$/);
  if (zone) return Number(zone[1]);
  if (kind === 'urban') return land === 'GB' || land === 'US' ? null : 50;
  return kind === 'rural' ? RURAL[land] ?? null : null;
}

const rad = Math.PI / 180;
const turn = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

/** Antwort von Overpass → Abschnitte je Kästchen */
export function indexRoads(elements) {
  const cells = new Map();
  for (const e of elements) {
    const tags = e.tags ?? {};
    const pts = (e.geometry ?? []).filter(Boolean);
    const road = {
      name: tags.name ?? tags.ref ?? '',
      forward: kmhOf(tags['maxspeed:forward'] ?? tags.maxspeed),
      backward: kmhOf(tags['maxspeed:backward'] ?? tags.maxspeed),
      oneway: ['yes', '1', 'true'].includes(tags.oneway) || tags.junction === 'roundabout' || (tags.highway === 'motorway' && tags.oneway !== 'no') ? 1 : tags.oneway === '-1' ? -1 : 0,
    };
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1], b = pts[i];
      const seg = { road, a: [a.lon, a.lat], b: [b.lon, b.lat] };
      const [x0, x1] = [a.lon, b.lon].sort((p, q) => p - q).map((v) => Math.floor(v / GRID));
      const [y0, y1] = [a.lat, b.lat].sort((p, q) => p - q).map((v) => Math.floor(v / GRID));
      for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) {
        const k = `${x},${y}`;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(seg);
      }
    }
  }
  return cells;
}

/** Die passende Straße am Punkt: nah, in Fahrtrichtung, am besten gleicher Name → km/h oder null */
export function limitAt(cells, [lon, lat], heading = null, street = '') {
  const kx = Math.cos(lat * rad) * 111320, ky = 111320;
  const cx = Math.floor(lon / GRID), cy = Math.floor(lat / GRID);
  let best = null;
  const seen = new Set();
  for (let x = cx - 1; x <= cx + 1; x += 1) for (let y = cy - 1; y <= cy + 1; y += 1) {
    for (const s of cells.get(`${x},${y}`) ?? []) {
      if (seen.has(s)) continue;
      seen.add(s);
      const ax = (s.a[0] - lon) * kx, ay = (s.a[1] - lat) * ky, vx = (s.b[0] - s.a[0]) * kx, vy = (s.b[1] - s.a[1]) * ky;
      const len2 = vx * vx + vy * vy;
      if (!len2) continue;
      const f = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / len2));
      const d = Math.hypot(ax + f * vx, ay + f * vy);
      if (d > NEAR_M) continue;
      const dir = Math.atan2(vx, vy) / rad;
      const along = heading === null || turn(dir, heading) <= 90;
      const { road } = s;
      // Querstraße oder Gegenfahrbahn
      if (heading !== null) {
        const off = Math.min(turn(dir, heading), turn(dir + 180, heading));
        if (off > 45 || (road.oneway && (road.oneway > 0) !== along)) continue;
      }
      const score = d + (street && road.name && road.name !== street ? 12 : 0);
      if (!best || score < best.score) best = { score, kmh: along ? road.forward : road.backward };
    }
  }
  return best?.kmh ?? null;
}

const cellOf = ([lon, lat]) => [Math.floor(lon / STEP + 1e-9), Math.floor(lat / STEP + 1e-9)];
const queryFor = ([x, y]) => {
  const f = (n) => (n * STEP).toFixed(2);
  return `[out:json][timeout:20];way[highway~"^(${ROADS})(_link)?$"](${f(y)},${f(x)},${f(y + 1)},${f(x + 1)});out tags geom qt;`;
};

/** `ask(abfrage)` → Elemente. → limit(punkt, { heading, street, mps }): km/h oder null, sofort; lädt nebenher nach */
export function speedLimits(ask, { now = Date.now } = {}) {
  const fields = new Map();
  let busy = false, pauseUntil = 0;
  async function load(cell) {
    busy = true;
    try {
      fields.set(cell.join(), indexRoads(await ask(queryFor(cell))));
      while (fields.size > MAX_FIELDS) fields.delete(fields.keys().next().value);
    } catch { pauseUntil = now() + PAUSE_MS; }
    busy = false;
  }
  return (point, { heading = null, street = '', mps = 0 } = {}) => {
    const here = cellOf(point);
    // Im Stand nichts Neues holen
    if (mps >= 2 && !busy && now() >= pauseUntil) {
      const ahead = heading === null ? here : cellOf(destination(point, heading, Math.max(800, mps * 60)));
      const next = [here, ahead].find((c) => !fields.has(c.join()));
      if (next) load(next);
    }
    const field = fields.get(here.join());
    if (!field) return null;
    fields.delete(here.join());
    fields.set(here.join(), field);
    return limitAt(field, point, heading, street);
  };
}
