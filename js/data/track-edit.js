/**
 * Aufgezeichnete Wege nachbearbeiten (pages/wege-edit.js): zuschneiden, teilen, verbinden, GPS-Sprünge entfernen.
 *
 *   pointsOf(tk)                    Punkte [lon, lat, ms, puls, frequenz, leistung] – das Format von buildTrack
 *   smooth(pts, profile)            → { pts, removed }: Ausreißer weg (Sprung hin und zurück, unmögliches Tempo)
 *   joinPoints(a, b)                Punkte zweier Wege in zeitlicher Reihenfolge; null, wenn sie sich überschneiden
 *   applyEdit(tk, pts, opts)        → { track, extra }: der geänderte Weg und (geteilt) die weiteren
 *   undoEdit(tk)                    → { track, remove: [id], add: [Weg] } wie vor der ersten Änderung
 *
 * Vor der ersten Änderung kommt der alte Verlauf nach `tk.original` – nur auf diesem Gerät, nicht in der GPX-Datei.
 */
import { distance } from '../core/geo.js';
import { buildTrack, trackCoords, trackEnd, PROFILE_GROUP } from './tracks.js';

const SHAPE = ['start', 'end', 'length', 'moving', 'top', 'shape', 'times', 'hr', 'cad', 'pow', 'bbox', 'marks', 'from', 'to'];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const omit = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
export const MIN_M = 200;               // kürzer ist kein Weg (buildTrack)

export function pointsOf(tk) {
  const c = trackCoords(tk);
  if (!tk.times || tk.times.length !== c.length) return null;
  return c.map(([x, y], i) => [x, y, tk.start + tk.times[i] * 1000, tk.hr?.[i] ?? 0, tk.cad?.[i] ?? 0, tk.pow?.[i] ?? 0]);
}

/* ── GPS-Sprünge ────────────────────────────────────────────────────────── */

const TOP_MPS = { foot: 9, bike: 28, car: 75 };
export function smooth(pts, profile) {
  const max = TOP_MPS[PROFILE_GROUP[profile] ?? 'foot'] ?? 28;
  let out = pts, removed = 0;
  // Mehrere Runden: hinter einem Ausreißer kann der nächste stecken
  for (let round = 0; round < 6; round += 1) {
    const next = out.filter((p, i) => {
      const a = out[i - 1], b = out[i + 1];
      if (!a || !b) return true;
      const da = distance(a, p), db = distance(p, b), dab = distance(a, b);
      const fast = (d, t) => d > 30 && d / Math.max(1, t / 1000) > max;
      const spike = da > 40 && db > 40 && da + db > 4 * dab + 60;                      // hin und fast an dieselbe Stelle zurück
      // Zu schnell hin und weiter – aber ohne den Punkt passt das Tempo. Eine mitgezählte Autofahrt bleibt
      return !(spike || (fast(da, p[2] - a[2]) && fast(db, b[2] - p[2]) && !fast(dab, b[2] - a[2])));
    });
    if (next.length === out.length) break;
    removed += out.length - next.length;
    out = next;
  }
  return { pts: out, removed };
}

export function joinPoints(a, b) {
  const [x, y] = a[0][2] <= b[0][2] ? [a, b] : [b, a];
  return y[0][2] >= x.at(-1)[2] ? [...x, ...y] : null;
}

/* ── Übernehmen ─────────────────────────────────────────────────────────── */

const lengthOf = (pts) => { let m = 0; for (let i = 1; i < pts.length; i += 1) m += distance(pts[i - 1], pts[i]); return m; };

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
 * @param pts            alle Punkte nach Glätten und Verbinden
 * @param o.cuts         [von, bis] ms – nur das dazwischen bleibt
 * @param o.split        an den Griffen teilen statt abschneiden
 * @param o.joined       verbundene Wege (ganz) – sie stecken danach in diesem
 * @param o.nameOf       (Name, Nummer) → Name eines abgeteilten Wegs
 */
export function applyEdit(tk, pts, { cuts, split = false, joined = [], nameOf = (n, i) => `${n} (${i})` }) {
  const [from, to] = cuts;
  const mid = pts.filter((p) => p[2] >= from && p[2] <= to);
  // Beim Teilen gehört der Punkt am Griff zu beiden Stücken
  const parts = split ? [pts.filter((p) => p[2] <= from), mid, pts.filter((p) => p[2] >= to)] : [mid];
  const good = parts.filter((p) => p.length > 1 && lengthOf(p) >= MIN_M);
  if (!good.length) return null;
  const now = Date.now();
  const old = tk.original ?? { ...pick(tk, SHAPE), added: [], joined: [] };
  // Das längste Stück bleibt dieser Weg, die anderen werden neue
  const main = good.reduce((a, b) => (lengthOf(b) > lengthOf(a) ? b : a));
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

/** Stück der Linie zwischen zwei Zeiten, für die Karte */
export const lineBetween = (pts, from, to) => pts.filter((p) => p[2] >= from && p[2] <= to).map(([x, y]) => [x, y]);
