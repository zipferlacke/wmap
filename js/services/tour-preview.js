/**
 * Was man vor einem bekannten Weg wissen will (Entdecken → Weg, pages/entdecken.js), ohne den Planer zu öffnen:
 *   effort(coords, kind)            → { heights, ascent, descent, time (s) }
 *   unpavedShare(coords, profile)   → 0 … 1 oder null (zu lang bzw. nichts bekannt)
 *   access(map, coords, round)      → { parking: { name, dist } | null, stop: { name, dist, lines: [Text] } | null }
 *   walked(all, coords, kind)       → { times, last (ms), share }: wie oft ganz gegangen, und wie viel davon man kennt
 */
import { cumulative, distance, bbox, bboxAround, nearestOnLine, pointAt, simplifyTo } from '../core/geo.js';
import { heightsAlong, hikingTime, wayInfo, UNPAVED } from './routing.js';
import { poisAlong, poisInBounds } from '../map/tile-pois.js';
import { isStopPoi } from '../map/tile-stops.js';
import { departures } from './timetable/index.js';
import { trackCoords, PROFILE_GROUP } from '../data/tracks.js';

const PACE = { hike: null, bike: 4.5, mtb: 3.6 };                 // m/s, wie im Tourenplaner
const LONG_M = 80000;                                             // darüber keine Beläge (Grenze des Servers)

export async function effort(coords, kind, { signal } = {}) {
  const meters = cumulative(coords).at(-1);
  let h = null;
  try { h = await heightsAlong(coords, { signal }); } catch (err) { if (err.name === 'AbortError') throw err; }
  const up = h?.ascent ?? 0, down = h?.descent ?? 0;
  return { heights: h, ascent: h ? up : null, descent: h ? down : null, time: PACE[kind] ? meters / PACE[kind] : hikingTime(meters, up, down) };
}

export async function unpavedShare(coords, profile, { signal } = {}) {
  if (cumulative(coords).at(-1) > LONG_M) return null;
  const { surfaces } = await wayInfo(coords, profile, { signal });
  const total = surfaces.reduce((a, [, m]) => a + m, 0);
  return total ? surfaces.filter(([name]) => UNPAVED.has(name)).reduce((a, [, m]) => a + m, 0) / total : null;
}

/** Parkplatz und Haltestelle: bei einem Rundweg irgendwo am Weg, sonst am Start */
export async function access(map, coords, round, { signal } = {}) {
  const NEAR = 600;
  const cum = cumulative(coords), start = coords[0];
  const along = round && cum.at(-1) < 30000;
  const pois = along ? await poisAlong(map, simplifyTo(coords, 300), NEAR, { signal }) : await poisInBounds(map, bboxAround(start, NEAR), { signal });
  const dist = (p) => (along ? nearestOnLine(coords, cum, p).offset : distance(start, p));
  const best = (test) => pois.filter((f) => test(f.props)).map((f) => ({ name: f.props['name:de'] ?? f.props.name ?? '', point: f.point, dist: dist(f.point) }))
    .filter((x) => x.dist <= NEAR).sort((a, b) => a.dist - b.dist)[0] ?? null;
  const parking = best((p) => p.subclass === 'parking'), stop = best(isStopPoi);
  if (stop) {
    stop.lines = [];
    try {
      const { list } = await departures(stop.point, { name: stop.name, limit: 30, signal });
      stop.lines = [...new Set(list.map((d) => d.line).filter(Boolean))].slice(0, 3);
    } catch (err) { if (err.name === 'AbortError') throw err; }
  }
  return { parking, stop };
}

const SAMPLES = 80, ON_M = 50;
export function walked(all, coords, kind) {
  const group = kind === 'hike' ? 'foot' : 'bike';
  const cum = cumulative(coords), total = cum.at(-1);
  const pts = Array.from({ length: SAMPLES }, (_, i) => pointAt(coords, cum, (total * (i + 0.5)) / SAMPLES));
  const box = bbox(coords), known = new Uint8Array(SAMPLES);
  let times = 0, last = null;
  for (const tk of all) {
    const b = tk.bbox;
    if ((PROFILE_GROUP[tk.profile] ?? 'foot') !== group || !b || b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]) continue;
    const c = trackCoords(tk);
    if (c.length < 2) continue;
    // Karteikarten (nur im Ordner) haben einen groben Verlauf – etwas mehr Spielraum
    const cc = cumulative(c), near = tk.stub ? 2 * ON_M : ON_M;
    let hit = 0;
    pts.forEach((p, i) => { if (nearestOnLine(c, cc, p).offset <= near) { hit += 1; known[i] = 1; } });
    if (hit >= SAMPLES * 0.85) { times += 1; last = Math.max(last ?? 0, tk.start); }
  }
  return { times, last, share: known.reduce((a, b) => a + b, 0) / SAMPLES };
}
