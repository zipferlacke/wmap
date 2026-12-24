/**
 * Rundtouren ab einem Punkt (Tourenplaner → „Runde vorschlagen“).
 *   roundTrips(start, meters, profile, { turn, signal, onFound })  → bis zu drei Runden { coords, length, ascent, descent, points, dir, twice }
 *
 * Je Vorschlag liegt ein Kreis in eine Richtung (120° auseinander); drei Punkte darauf und der Start geben die Route. Die Länge trifft
 * man so nicht genau: Einmal wird der Kreis nach dem Ergebnis angepasst. Runden, die zu mehr als einem Drittel auf demselben Weg
 * zurückführen, fallen weg. Nacheinander gerechnet, höchstens sechs Anfragen – der Routing-Server ist ein Gemeinschaftsdienst.
 */
import { destination, cumulative, distance, pointAt } from '../core/geo.js';
import { reroute } from './routing.js';

const DETOUR = 1.3;                     // Wege sind so viel länger als der Kreis
const FIT = 0.12;                       // so genau reicht

const loop = (start, dir, r) => {
  const mid = destination(start, dir, r);
  // Auf dem Kreis liegt der Start in Gegenrichtung
  return [start, ...[90, 180, 270].map((a) => destination(mid, (dir + 180 + a) % 360, r)), start];
};

/** Anteil der Strecke, der zweimal gegangen wird (0 … 1) */
export function twice(coords) {
  const cum = cumulative(coords), total = cum.at(-1), n = Math.min(300, Math.max(20, Math.round(total / 40)));
  const pts = Array.from({ length: n }, (_, i) => ({ p: pointAt(coords, cum, (total * i) / n), m: (total * i) / n }));
  const far = (a, b) => { const d = Math.abs(a - b); return Math.min(d, total - d) > 200; };
  const near = Math.max(20, total / n / 1.8);
  return pts.filter((a) => pts.some((b) => far(a.m, b.m) && distance(a.p, b.p) < near)).length / n;
}

export async function roundTrips(start, meters, profile, { turn = 0, signal, onFound = () => {} } = {}) {
  const out = [];
  let error = null;
  for (const dir of [0, 120, 240].map((a) => (a + turn + 360) % 360)) {
    let r = meters / (2 * Math.PI * DETOUR), best = null;
    for (let i = 0; i < 2; i += 1) {
      const points = loop(start, dir, r);
      let route;
      try { route = await reroute(points, profile, { through: [1, 2, 3], signal }); } catch (err) {
        if (err.name === 'AbortError') throw err;
        error = err;
        break;
      }
      const off = Math.abs(route.length / meters - 1);
      if (!best || off < best.off) best = { route, points, off };
      if (off <= FIT) break;
      r *= Math.min(2, Math.max(0.4, meters / route.length));
    }
    if (!best || best.off > 0.6) continue;
    const back = twice(best.route.coords);
    if (back > 0.35) continue;
    const x = { coords: best.route.coords, length: best.route.length, ascent: best.route.ascent, descent: best.route.descent, points: best.points, dir, twice: back };
    out.push(x);
    onFound(x, out);
  }
  if (!out.length && error) throw error;
  return out;
}
