/**
 * Berechnete Strecke einer geplanten Tour, gespeichert in der Tour selbst (`tour.route`) – Öffnen fragt den Routenserver
 * nicht, der Planer nur nach Abschnitten, deren Punkte sich ändern.
 *
 * tour.route = { n: Punkte der Linie (tour.shape), p: Profil,
 *                e: Höhen [[km, m]] als Polyline (3 Stellen), y: Wegtypen [[Meter, Belag, Wegtyp]] (services/routing.js waysFrom),
 *                w: gesetzte Punkte (Polyline), s: je Abschnitt [Punkte, Länge m, Zeit s, Höhenwerte, 1 = folgt dem Hintergrund] }
 * Fester Verlauf: ohne w und s.
 *
 *   packRoute({ coords, elevation, ways, profile, points?, parts? }) → tour.route
 *   unpackRoute(tour)         → { coords, elevation, ways } | null (nichts gespeichert oder passt nicht zur Linie)
 *   savedParts(tour)          → Map: partKey → Abschnitt im Format von segment()
 *   partKey(a, b, profile)
 */
import { cumulative, decodePolyline, encodePolyline } from '../core/geo.js';
import { coordsOf } from './store.js';

export const partKey = (a, b, profile) => `${profile}|${[...a.slice(0, 2), ...b.slice(0, 2)].map((v) => v.toFixed(6))}`;

export function packRoute({ coords, elevation, ways, profile, points, parts }) {
  return {
    n: coords.length, p: profile,
    ...(elevation?.length ? { e: encodePolyline(elevation, 3) } : {}),
    ...(ways?.length ? { y: ways.map(([m, s, w]) => [Math.round(m), s, w]) } : {}),
    ...(parts ? { w: encodePolyline(points, 6), s: parts.map((r) => [r.coords.length, Math.round(r.length * 10) / 10, Math.round(r.time), r.elevation.length, ...(r.template ? [1] : [])]) } : {}),
  };
}

export function unpackRoute(tour) {
  const r = tour?.route, coords = r ? coordsOf(tour.shape) : [];
  if (coords.length < 2 || coords.length !== r.n || r.p !== tour.profile) return null;
  return { coords, elevation: r.e ? decodePolyline(r.e, 3) : [], ways: r.y ?? null };
}

export function savedParts(tour) {
  const out = new Map(), all = unpackRoute(tour), r = tour?.route;
  if (!all || !r.s) return out;
  const points = decodePolyline(r.w, 6);
  let c = 0, e = 0, km = 0;
  r.s.forEach(([n, length, time, heights, template], i) => {
    const coords = all.coords.slice(c, c + n);
    c += n - 1;
    const elevation = all.elevation.slice(e, e + heights).map(([x, h]) => [Math.max(0, x - km), h]);
    e += heights;
    km += length / 1000;
    if (coords.length === n && points[i + 1]) {
      out.set(partKey(points[i], points[i + 1], r.p), { coords, cum: cumulative(coords), length, time, elevation, maneuvers: [], ...(template ? { template: true } : {}) });
    }
  });
  return out;
}
