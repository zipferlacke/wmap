/**
 * Auswertung eines Wegs für Diagramme und Runden (pages/wege.js).
 *
 *   metrics(t)            Messreihen über die Strecke: Tempo (aus GPS), Puls,
 *                         Frequenz, Leistung – je [[km, wert], …], nur was es gibt;
 *                         dazu `slow`/`quick`: kleinstes und größtes Tempo in Bewegung
 *   laps(t, size, ele?)   Runden: je Strecke, je Zeit ('t300') oder die der Uhr ('watch')
 *                         – mit Zeit in Bewegung und mit Pausen, dazu die schnellste und
 *                         die langsamste volle Runde
 *   lapLine(t, lap)       Verlauf einer Runde für die Karte
 *   lineOf(t)             Punkte, Strecke und Zeit je Punkt, ohne die Lücken
 *   timeAt(line, m)       Zeit ab Start an einer Stelle
 *
 * Lücken (t.gaps – aus der Mitte herausgeschnitten, data/track-edit.js) zählen nirgends mit: weder ihre Strecke noch
 * ihre Zeit. In Bewegung heißt überall dasselbe wie beim Aufzeichnen (data/tracks.js buildTrack): schneller als
 * 0,5 m/s und keine zwei Minuten ohne Punkt.
 */
import { distance, pointAt } from '../core/geo.js';
import { trackCoords } from './tracks.js';

/** Tempo glätten: über ±15 s – einzelne GPS-Sprünge sind kein Tempo */
const WINDOW = 15;

/** In Bewegung? – `d` Meter in `dt` Sekunden */
export const isMoving = (d, dt) => dt > 0 && dt < 120 && d / dt > 0.5;

/**
 * Je Punkt: Strecke `cum` (m), Zeit `times` (s ab Start), Zeit in Bewegung `mov` (s) – alle ohne Lücken; `geo` ist die
 * Strecke mit Lücken (so misst die Karte ihre Linie). null ohne Zeiten.
 */
export function lineOf(t) {
  const coords = trackCoords(t);
  const n = coords.length;
  if (!t.times || t.times.length !== n || n < 2) return null;
  const cum = new Float64Array(n), geo = new Float64Array(n), mov = new Float64Array(n), times = new Float64Array(n);
  const gaps = new Set(t.gaps);
  for (let i = 1; i < n; i += 1) {
    const d = distance(coords[i - 1], coords[i]), dt = t.times[i] - t.times[i - 1], gap = gaps.has(i);
    geo[i] = geo[i - 1] + d;
    cum[i] = cum[i - 1] + (gap ? 0 : d);
    times[i] = times[i - 1] + (gap ? 0 : dt);
    mov[i] = mov[i - 1] + (!gap && isMoving(d, dt) ? dt : 0);
  }
  return { coords, cum, geo, mov, times };
}
const base = lineOf;

/** Tempo in km/h je Punkt, geglättet */
function speeds({ cum, times }) {
  const n = times.length;
  return Array.from(times, (ts, i) => {
    let j = i, k = i;
    while (j > 0 && ts - times[j - 1] <= WINDOW) j -= 1;
    while (k < n - 1 && times[k + 1] - ts <= WINDOW) k += 1;
    if (k === j) { j = Math.max(0, i - 1); k = Math.min(n - 1, i + 1); }
    const dt = times[k] - times[j];
    return dt > 0 ? ((cum[k] - cum[j]) / dt) * 3.6 : null;
  });
}

const series = (cum, values) => (values?.some((v) => v > 0)
  // cum ist ein Float64Array – dessen map kann keine Paare aufnehmen
  ? Array.from(cum, (m, i) => [m / 1000, values[i] > 0 ? values[i] : null]).filter(([, v]) => v !== null) : null);

/** { speed, hr, cad, pow } – je [[km, wert], …] oder null */
export function metrics(t) {
  const b = base(t);
  if (!b) return {};
  const v = speeds(b);
  // Kleinstes und größtes Tempo: nur, wo ringsum gefahren bzw. gelaufen wurde – neben einer Pause ist es keins
  const go = v.filter((x, i) => {
    if (x === null || x >= 250) return false;
    let j = i, k = i;
    while (j > 0 && b.times[i] - b.times[j] < WINDOW) j -= 1;
    while (k < v.length - 1 && b.times[k] - b.times[i] < WINDOW) k += 1;
    return b.times[k] > b.times[j] && b.mov[k] - b.mov[j] > (b.times[k] - b.times[j]) * 0.99;
  });
  return {
    ...(go.length ? { slow: Math.min(...go), quick: Math.max(...go) } : {}),
    speed: series(b.cum, v.map((x) => (x !== null && x < 250 ? Math.round(x * 10) / 10 : null))),
    hr: series(b.cum, t.hr),
    cad: series(b.cum, t.cad),
    pow: series(b.cum, t.pow),
  };
}

/** Wert einer Reihe `y` dort, wo `x` den Wert `v` hat (beide steigen) – linear zwischen den Punkten */
function lookup(x, y, v) {
  const n = x.length;
  if (v <= x[0]) return y[0];
  if (v >= x[n - 1]) return y[n - 1];
  let lo = 0, hi = n - 1;                        // x[lo] < v <= x[hi]
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (x[mid] < v) lo = mid; else hi = mid; }
  const f = x[hi] > x[lo] ? (v - x[lo]) / (x[hi] - x[lo]) : 0;
  return y[lo] + f * (y[hi] - y[lo]);
}
/** Zeit (s ab Start, mit Pausen) an der Stelle `m` */
export const timeAt = (line, m) => lookup(line.cum, line.times, m);

/** An- und Abstieg zwischen zwei Stellen aus dem Höhenprofil [[km, m], …] (`scale`: dessen Meter je Meter Strecke) */
function climbBetween(ele, from, to, scale) {
  let up = 0, down = 0, last = null;
  for (const [km, h] of ele) {
    const m = km * 1000 / scale;
    if (m < from || m > to) continue;
    if (last !== null) { if (h > last) up += h - last; else down += last - h; }
    last = h;
  }
  return { up: Math.round(up), down: Math.round(down) };
}

const mean = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y) / a.length) : null);

/**
 * Runden. Die letzte ist meist kürzer – sie zählt für schnellste/langsamste nur, wenn sie mindestens halb so lang ist.
 * @param size  Meter, 't' + Sekunden (nach Zeit, mit Pausen gerechnet) oder 'watch': die Runden der Uhr (t.marks –
 *              Sekunden ab Start, an denen eine Runde endete)
 * @param ele   Höhenprofil { elevation: [[km, m]], length (m) } oder null
 * → { list: [{ n, from, to (m), dist, time (in Bewegung), total (mit Pausen), sum, sumTotal (bis zum Ende der Runde),
 *      speed, speedTotal (m/s), hr, hrMax, cad, up, down }], fastest, slowest, pauses }
 */
export function laps(t, size, ele = null) {
  const b = base(t);
  if (!b) return null;
  const total = b.cum.at(-1), end = b.times.at(-1);
  const watch = size === 'watch', every = /^t\d+$/.test(size) ? Number(size.slice(1)) : 0;
  if (watch ? !t.marks?.length : every ? end < every * 0.5 : total < size * 0.5) return null;
  const scale = ele?.length ? ele.length / total : 1;
  // Grenzen in Sekunden und Metern: gleichmäßig – oder dort, wo die Uhr die Runde beendet hat
  const edges = [{ s: 0, m: 0 }];
  const at = (s) => ({ s, m: lookup(b.times, b.cum, s) });
  if (watch) {
    for (const sec of t.marks) {
      const e = at(lookup(t.times, b.times, sec));   // Lücken herausgerechnet
      if (e.m > edges.at(-1).m + 1 && e.m < total - 1) edges.push(e);
    }
  } else if (every) for (let s = every; s < end - 1; s += every) edges.push(at(s));
  else for (let m = size; m < total - 1; m += size) edges.push({ s: timeAt(b, m), m });
  edges.push({ s: end, m: total });
  const moved = (s) => lookup(b.times, b.mov, s);
  const list = [];
  for (let n = 1; n < edges.length; n += 1) {
    const { m: from, s: s0 } = edges[n - 1], { m: to, s: s1 } = edges[n];
    const time = moved(s1) - moved(s0), dist = to - from;
    const inside = (a) => (a ?? []).filter((v, i) => v > 0 && b.times[i] >= s0 && b.times[i] <= s1);
    const hr = inside(t.hr);
    list.push({
      n, from, to, dist, time, total: s1 - s0, sum: moved(s1), sumTotal: s1,
      speed: time > 0 ? dist / time : null, speedTotal: s1 > s0 ? dist / (s1 - s0) : null,
      hr: mean(hr), hrMax: hr.length ? Math.max(...hr) : null, cad: mean(inside(t.cad)),
      ...(ele?.elevation?.length ? climbBetween(ele.elevation, from, to, scale) : { up: null, down: null }),
    });
  }
  const full = list.filter((l) => (watch || (every ? l.total >= every * 0.5 : l.dist >= size * 0.5)) && l.speed);
  const by = (cmp) => (full.length > 1 ? full.reduce((a, x) => (cmp(x.speed, a.speed) ? x : a)).n : null);
  return { list, fastest: by((x, a) => x > a), slowest: by((x, a) => x < a), pauses: list.some((l) => l.total - l.time > PAUSE_MIN) };
}
/** Ab so vielen Sekunden gilt der Unterschied als Pause – darunter ist es Rundung */
export const PAUSE_MIN = 3;

/** Koordinaten einer Runde – für die Hervorhebung auf der Karte */
export function lapLine(t, lap) {
  const b = base(t);
  if (!b) return [];
  const inner = b.coords.filter((_, i) => b.cum[i] > lap.from && b.cum[i] < lap.to);
  return [pointAt(b.coords, b.cum, lap.from), ...inner, pointAt(b.coords, b.cum, lap.to)];
}
