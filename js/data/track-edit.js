/**
 * Aufgezeichnete Wege nachbearbeiten (pages/wege-edit.js): zuschneiden, Stücke herausschneiden, teilen, anhängen, Ausreißer entfernen.
 *
 *   pointsOf(tk)                    Punkte [lon, lat, ms, puls, frequenz, leistung, lücke] – das Format von buildTrack
 *   findOutliers(pts, profile)      → [{ from, to, off, dt, sure }]: mögliche GPS-Ausreißer – entfernt wird hier nichts
 *   partsOf(pts, plan)              → [Punkte, …], was von den Punkten bleibt; `sum(parts)` rechnet Strecke und Zeiten
 *   joinPoints(a, b)                Punkte zweier Wege in zeitlicher Reihenfolge; null, wenn sie sich überschneiden
 *   applyEdit(tk, pts, opts)        → { track, extra }: der geänderte Weg und (geteilt) die weiteren
 *   undoEdit(tk)                    → { track, remove: [id], add: [Weg] } wie vor der ersten Änderung
 *
 * Vor der ersten Änderung kommt der alte Verlauf nach `tk.original` – nur auf diesem Gerät, nicht in der GPX-Datei.
 */
import { distance } from '../core/geo.js';
import { isMoving } from './track-stats.js';
import { buildTrack, trackCoords, trackEnd, PROFILE_GROUP } from './tracks.js';

const SHAPE = ['start', 'end', 'length', 'moving', 'top', 'shape', 'times', 'hr', 'cad', 'pow', 'gaps', 'bbox', 'marks', 'from', 'to'];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const omit = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
export const MIN_M = 200;               // kürzer ist kein Weg (buildTrack)

export function pointsOf(tk) {
  const c = trackCoords(tk);
  if (!tk.times || tk.times.length !== c.length) return null;
  const gaps = new Set(tk.gaps);
  return c.map(([x, y], i) => [x, y, tk.start + tk.times[i] * 1000, tk.hr?.[i] ?? 0, tk.cad?.[i] ?? 0, tk.pow?.[i] ?? 0, ...(gaps.has(i) ? [1] : [])]);
}

/* ── Ausreißer ──────────────────────────────────────────────────────────── */

const TOP_MPS = { foot: 9, bike: 28, car: 75 };
const MAX_RUN = 5;                      // so viele Punkte am Stück gelten höchstens als ein Ausreißer

/** Abstand (m) eines Punkts von der Verbindung a–b */
function offLine(p, a, b) {
  const kx = Math.cos((a[1] * Math.PI) / 180);
  const [bx, by, px, py] = [(b[0] - a[0]) * kx, b[1] - a[1], (p[0] - a[0]) * kx, p[1] - a[1]];
  const l2 = bx * bx + by * by;
  const f = l2 ? Math.max(0, Math.min(1, (px * bx + py * by) / l2)) : 0;
  return distance(p, [a[0] + (f * bx) / kx, a[1] + f * by]);
}

/**
 * Mögliche Ausreißer: Punkte neben der Strecke, von denen es wieder zurückgeht.
 *   sure    hin und zurück schneller, als es in dieser Art geht – ohne die Punkte passt das Tempo wieder
 *   sonst   ein einzelner Punkt, auffällig schnell hin und zurück, aber möglich (ein kurzer Abstecher?)
 * `from`/`to`: Nummern des ersten und letzten Punkts, `off`: wie weit daneben (m), `dt`: Dauer hin und zurück (s).
 * Eine mitgezählte Autofahrt ist keiner: Da geht es nicht zurück.
 */
export function findOutliers(pts, profile) {
  const max = TOP_MPS[PROFILE_GROUP[profile] ?? 'foot'] ?? 28;
  const speed = (a, b) => distance(a, b) / Math.max(1, (b[2] - a[2]) / 1000);
  const usual = [];
  for (let i = 1; i < pts.length; i += 1) { const v = speed(pts[i - 1], pts[i]); if (v > 0.5) usual.push(v); }
  usual.sort((x, y) => x - y);
  const typical = usual[Math.floor(usual.length * 0.75)] ?? 1;
  const out = [];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const a = pts[i - 1], da = distance(a, pts[i]);
    if (da <= 30 || pts[i][6]) continue;
    let hit = null;
    const fastIn = speed(a, pts[i]) > max;
    for (let n = 1; n <= MAX_RUN && i + n < pts.length && !hit; n += 1) {
      const last = pts[i + n - 1], b = pts[i + n];
      if (last[6] || b[6]) break;
      const db = distance(last, b), dab = distance(a, b);
      if (db <= 30) continue;
      const back = da + db > 2 * dab + 40;
      if (fastIn && speed(last, b) > max && speed(a, b) <= max && back) hit = { n, sure: true };
      else if (n === 1 && da > 40 && db > 40 && da + db > 4 * dab + 60 && Math.min(speed(a, pts[i]), speed(last, b)) > typical * 2) hit = { n, sure: false };
    }
    if (!hit) continue;
    const b = pts[i + hit.n], run = pts.slice(i, i + hit.n);
    out.push({ from: i, to: i + hit.n - 1, off: Math.max(...run.map((p) => offLine(p, a, b))), dt: (b[2] - a[2]) / 1000, sure: hit.sure });
    i += hit.n;
  }
  return out;
}

export function joinPoints(a, b) {
  const [x, y] = a[0][2] <= b[0][2] ? [a, b] : [b, a];
  return y[0][2] >= x.at(-1)[2] ? [...x, ...y] : null;
}

/* ── Übernehmen ─────────────────────────────────────────────────────────── */

const lengthOf = (pts) => { let m = 0; for (let i = 1; i < pts.length; i += 1) if (!pts[i][6]) m += distance(pts[i - 1], pts[i]); return m; };

/**
 * Was bleibt. Alles sind Nummern in `pts`:
 * @param plan.from, plan.to   erster und letzter Punkt, der bleibt
 * @param plan.holes           [[von, bis], …] – dazwischen fällt weg, die Punkte `von` und `bis` bleiben
 * @param plan.removed         Set einzelner Punkte, die wegfallen
 * @param plan.split           an den herausgeschnittenen Stücken teilen – sonst bleibt es ein Weg mit Lücken
 */
export function partsOf(pts, { from = 0, to = pts.length - 1, holes = [], removed = new Set(), split = false }) {
  const parts = [[]];
  const sorted = holes.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let gap = 0;                                    // 1: Lücke davor, 2: davor wurde herausgeschnitten
  for (let i = from; i <= to; i += 1) {
    const hole = sorted.find(([a, b]) => i > a && i < b);
    // Ein Stück, das an der Schnittstelle beginnt: hier geht es nach der Lücke weiter
    if (i > from && sorted.some(([a, b]) => i === b && a < i)) gap = 2;
    else if (pts[i][6]) gap ||= 1;
    if (hole || removed.has(i)) continue;
    const plain = pts[i].slice(0, 6), cur = parts.at(-1);
    if (!cur.length) cur.push(plain);
    else if (!gap) cur.push(plain);
    else if (split && gap === 2) parts.push([plain]);
    else cur.push([...plain, 1]);
    gap = 0;
  }
  return parts.filter((p) => p.length > 1);
}

/** Strecke (m), Dauer und Zeit in Bewegung (s), ohne Lücken */
export function sum(parts) {
  const r = { length: 0, time: 0, moving: 0, points: 0 };
  for (const p of parts) {
    r.points += p.length;
    for (let i = 1; i < p.length; i += 1) {
      if (p[i][6]) continue;
      const d = distance(p[i - 1], p[i]), dt = (p[i][2] - p[i - 1][2]) / 1000;
      r.length += d;
      r.time += dt;
      if (isMoving(d, dt)) r.moving += dt;
    }
  }
  return r;
}

/** Weg `tk` mit den Punkten `pts` (Name, Art, Farbe … bleiben) */
function reshape(tk, pts) {
  const b = buildTrack(pts, { kind: tk.kind, profile: tk.profile, name: tk.name, keepAll: true });
  if (!b) return null;
  // Runden der Uhr: Sekunden ab Start
  const marks = (tk.marks ?? []).map((s) => tk.start + s * 1000).filter((ms) => ms > b.start && ms < b.end).map((ms) => Math.round((ms - b.start) / 1000));
  return {
    ...omit(tk, SHAPE), ...pick(b, SHAPE), ...(marks.length ? { marks } : {}),
    from: b.start === tk.start ? tk.from ?? '' : '', to: b.end === trackEnd(tk) ? tk.to ?? '' : '',
  };
}

/**
 * @param pts            alle Punkte, nach dem Anhängen
 * @param o.plan         was bleibt (partsOf)
 * @param o.keepRest     Abgeschnittenes und Herausgeschnittenes als eigene Wege behalten statt wegwerfen
 * @param o.joined       angehängte Wege (ganz) – sie stecken danach in diesem
 * @param o.nameOf       (Name, Nummer) → Name eines abgeteilten Wegs
 */
export function applyEdit(tk, pts, { plan = {}, keepRest = false, joined = [], nameOf = (n, i) => `${n} (${i})` }) {
  const { from = 0, to = pts.length - 1, holes = [], removed } = plan;
  const mine = partsOf(pts, plan);
  // Der Punkt an der Schnittstelle gehört zu beiden Stücken
  const rest = !keepRest ? [] : [[0, from], ...holes.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]), [to, pts.length - 1]]
    .filter(([a, b]) => b > a).flatMap(([a, b]) => partsOf(pts, { from: a, to: b, removed }));
  const good = [...mine, ...rest].filter((p) => p.length > 1 && lengthOf(p) >= MIN_M);
  if (!good.length) return null;
  const now = Date.now();
  const old = tk.original ?? { ...pick(tk, SHAPE), added: [], joined: [] };
  // Das längste Stück, das bleiben soll, ist dieser Weg – die anderen werden neue
  const kept = good.filter((p) => mine.includes(p));
  if (!kept.length) return null;
  const main = kept.reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a));
  const extra = good.filter((p) => p !== main).map((p, i) => {
    const x = reshape(tk, p);
    // Eigene Kennung, und ohne die aus Health Connect – sonst gälte er als dasselbe Training
    const id = `w${x.start.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const { health: _h, ...source } = tk.source ?? {};
    return { ...omit(x, ['original', 'source']), id, name: nameOf(tk.name ?? '', i + 2), ...(tk.source ? { source } : {}), updated: now };
  });
  const track = reshape(tk, main);
  track.original = { ...old, added: [...(old.added ?? []), ...extra.map((x) => x.id)], joined: [...(old.joined ?? []), ...joined.map((x) => omit(x, ['original']))] };
  track.updated = now;
  return { track, extra };
}

export function undoEdit(tk) {
  if (!tk.original) return null;
  const { added = [], joined = [], ...shape } = tk.original;
  return { track: { ...omit(tk, [...SHAPE, 'original']), ...shape, updated: Date.now() }, remove: added, add: joined.map((x) => ({ ...x, updated: Date.now() })) };
}
