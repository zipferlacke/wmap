/**
 * In welchem Land und Bundesland liegt ein Punkt? → { country: 'de', state: 'Hessen' } – für Feiertage und Ortszeit
 * (core/holidays.js) und für Dienste, die es nur in manchen Ländern gibt.
 *
 *   regionOf(point)       sofort: was in der Nähe schon nachgeschlagen wurde, sonst Deutschland nach dem groben Umriss
 *                         oder null
 *   lookupRegion(point)   fragt einmal je Gegend den Suchdienst (Photon) und merkt sich die Antwort auf dem Gerät
 *   localNow(point)       Datum und Uhrzeit am Ort, als Date mit Ortszeit in den üblichen Feldern (getHours …)
 */
import { distance } from './geo.js';
import { zoneOf } from './holidays.js';

const KEY = 'wmap.regions';
const SURE_M = 4000, NEAR_M = 25000;
const MAX = 80;

let list = null;
const all = () => (list ??= (() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { return []; } })());

/* Deutschland grob, etwa 5–10 km genau – entscheidet nur, welcher Dienst zuerst gefragt wird */
const DE = [[8.3, 55.06], [9.4, 54.83], [10.0, 54.8], [11.2, 54.6], [12.5, 54.75], [13.6, 54.75], [14.3, 53.95], [14.45, 53.2], [14.13, 52.85], [14.65, 52.5], [14.75, 51.9], [15.04, 51.25], [14.85, 50.86],
  [14.3, 51.05], [13.5, 50.72], [12.5, 50.38], [12.15, 50.3], [12.55, 49.9], [12.45, 49.68], [13.05, 49.25], [13.84, 48.77], [13.45, 48.55], [12.85, 48.15], [13.02, 47.6], [12.7, 47.65], [12.2, 47.6], [11.1, 47.39], [10.45, 47.55],
  [10.2, 47.27], [9.95, 47.53], [9.5, 47.6], [8.85, 47.68], [8.45, 47.6], [7.6, 47.57], [7.55, 48.1], [7.8, 48.55], [8.22, 48.97], [7.4, 49.17], [6.72, 49.17], [6.36, 49.46], [6.52, 49.81], [6.12, 50.05], [6.4, 50.33], [6.0, 50.75],
  [6.08, 51.2], [6.2, 51.5], [5.95, 51.82], [6.75, 51.9], [7.05, 52.25], [7.05, 52.63], [7.2, 53.0], [7.2, 53.3], [6.6, 53.6], [8.3, 53.95], [8.6, 54.3], [8.2, 54.8]];
export function inGermany([x, y]) {
  let inside = false;
  for (let i = 0, j = DE.length - 1; i < DE.length; j = i, i += 1) {
    const [xi, yi] = DE[i], [xj, yj] = DE[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function nearest(point, max) {
  let best = null, near = max;
  for (const r of all()) {
    const d = distance(point, r.p);
    if (d <= near) { near = d; best = r; }
  }
  return best;
}

export function regionOf(point) {
  if (!point) return null;
  const r = nearest(point, NEAR_M);
  if (r) return { country: r.c, state: r.s };
  return inGermany(point) ? { country: 'de', state: '' } : null;
}

const asked = new Map();
export async function lookupRegion(point) {
  if (!point) return null;
  const known = nearest(point, SURE_M);
  if (known) return { country: known.c, state: known.s };
  const key = point.map((v) => v.toFixed(2)).join();
  if (!asked.has(key)) {
    asked.set(key, import('../services/geocode.js').then(({ reverse }) => reverse(point, { lang: 'default' })).then((f) => {
      const p = f?.properties;
      if (!p?.countrycode) return null;
      const r = { p: point.map((v) => Number(v.toFixed(4))), c: p.countrycode.toLowerCase(), s: p.state ?? '' };
      list = [r, ...all()].slice(0, MAX);
      try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* gesperrt */ }
      return { country: r.c, state: r.s };
    }).catch(() => { asked.delete(key); return null; }));
  }
  return (await asked.get(key)) ?? regionOf(point);
}

export function localNow(point, now = new Date()) {
  const zone = zoneOf(regionOf(point));
  if (!zone) return now;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' })
      .formatToParts(now).map((x) => [x.type, Number(x.value)]));
    return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  } catch { return now; }
}
