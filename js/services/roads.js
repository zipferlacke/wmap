/**
 * Straßensperrungen und Baustellen abseits der Autobahn, aus offenen Daten der Straßenverwaltungen. Gesammelt werden sie auf
 * dem WMap-Server (bEnd/roads.php, dort stehen die Quellen); Autobahnen: services/traffic.js.
 *
 *   roadsIn([w, s, e, n])     → Einträge im Ausschnitt (für die Karte, app/roads-layer.js), 5 Minuten gemerkt
 *   roadsAlong(route)         → Einträge auf der Route, in Fahrtrichtung, wie trafficAlong; `blocked`: die Straße ist gesperrt,
 *                               wenn man dort ankommt, `avoid`: Punkt und Größe der Sperrfläche zum Umfahren
 *   whenText(item)            → „bis 23.10.2026“, „ab 27.12., 20:00 …“
 *
 * Holt der Server eine Quelle zum ersten Mal, fehlt sie in der Antwort (`pending`) – dann einmal nachfragen.
 */
import { distance, nearestOnLine, simplifyTo, clockFormat } from '../core/geo.js';
import { PUBLIC_URL } from '../core/config.js';
import { locale, t } from '../core/i18n.js';
import { used } from './usage.js';

const web = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost';
const URL_ = web ? new URL('bEnd/roads.php', location.href.replace(/[^/]*$/, '')).href : `${PUBLIC_URL}bEnd/roads.php`;
const WAIT_MS = 6000;

async function ask(query, init, signal) {
  for (let again = true; ; again = false) {
    used('roads');
    const res = await fetch(`${URL_}${query}`, { ...init, signal });
    if (!res.ok) throw new Error(t('services.traffic.error.status', { status: res.status }));
    const d = await res.json();
    if (!Array.isArray(d.items)) throw new Error(t('services.traffic.error.status', { status: '?' }));
    if (!d.pending?.length || !again) return d.items.map((x) => item(x, d.sources ?? {}));
    await new Promise((ok, no) => {
      const id = setTimeout(ok, WAIT_MS);
      signal?.addEventListener('abort', () => { clearTimeout(id); no(new DOMException('Abgebrochen', 'AbortError')); }, { once: true });
    });
  }
}

/** Eintrag des Servers → wie die Meldungen der Autobahn (app/traffic-along.js, app/place.js showTrafficItem) */
function item(x, sources) {
  const [name, url] = sources[x.src] ?? [];
  return {
    id: x.id, kind: x.kind, title: x.title ?? '', road: x.road ?? '', subtitle: '', lines: String(x.text ?? '').split('\n').filter(Boolean),
    from: x.from ? x.from * 1000 : null, to: x.to ? x.to * 1000 : null, periods: (x.periods ?? []).map((p) => p.map((s) => s * 1000)),
    paths: x.lines ?? [], area: x.area ?? [], point: x.point, oneway: !!x.oneway, soft: !!x.soft, source: name ? { name, url } : null,
  };
}

/** Gilt der Eintrag zu dieser Zeit? */
export function activeAt(x, at = Date.now()) {
  if ((x.from && at < x.from) || (x.to && at > x.to)) return false;
  return !x.periods.length || x.periods.some(([a, b]) => at >= a && at <= b);
}

export function whenText(x, now = Date.now()) {
  const year = new Date(now).getFullYear();
  const fmt = (ms, clock) => new Date(ms).toLocaleString(locale, { day: '2-digit', month: '2-digit', ...(new Date(ms).getFullYear() !== year ? { year: 'numeric' } : {}), ...(clock ? clockFormat() : {}) });
  const next = x.periods.find(([, b]) => b > now);
  if (next) return next[0] > now ? t('roads.when.span', { from: fmt(next[0], true), to: fmt(next[1], true) }) : t('roads.when.until', { to: fmt(next[1], true) });
  if (x.from && x.from > now) return x.to ? t('roads.when.span', { from: fmt(x.from), to: fmt(x.to) }) : t('roads.when.from', { from: fmt(x.from) });
  return x.to ? t('roads.when.until', { to: fmt(x.to) }) : '';
}

/* ── Ausschnitt ─────────────────────────────────────────────────────────── */

const boxes = new Map();
export async function roadsIn([w, s, e, n]) {
  // Auf ein grobes Raster, damit kleine Kartenbewegungen nichts Neues laden
  const g = Math.max(e - w, n - s) > 0.5 ? 0.25 : 0.1;
  const box = [Math.floor(w / g) * g, Math.floor(s / g) * g, Math.ceil(e / g) * g, Math.ceil(n / g) * g].map((v) => Number(v.toFixed(2)));
  const key = box.join(',');
  const had = boxes.get(key);
  if (had && Date.now() - had.at < 300000) return had.items;
  // Gemerkt wird schon die Anfrage: Wer währenddessen noch einmal fragt, bekommt dieselbe Antwort
  const items = ask(`?bbox=${key}`, {});
  boxes.set(key, { at: Date.now(), items });
  if (boxes.size > 20) boxes.delete(boxes.keys().next().value);
  items.catch(() => boxes.delete(key));
  return items;
}

/* ── Route ──────────────────────────────────────────────────────────────── */

const ON_M = 14;                 // so nah liegt eine Linie auf der Route (Versatz zwischen amtlichen Daten und OSM)
const MIN_M = 40;

/** Punkte alle ~15 m entlang der Linie, höchstens 60 */
function samples(line) {
  let total = 0;
  for (let i = 1; i < line.length; i += 1) total += distance(line[i - 1], line[i]);
  const step = Math.max(15, total / 60), out = [line[0]];
  let left = step;
  for (let i = 1; i < line.length; i += 1) {
    const d = distance(line[i - 1], line[i]);
    let at = left;
    for (; at < d; at += step) out.push([line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * at) / d, line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * at) / d]);
    left = at - d;
  }
  return { pts: [...out, line.at(-1)], total };
}

function inside([x, y], ring) {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) is = !is;
  }
  return is;
}

/**
 * Liegt der Eintrag auf der Route? Eine Linie zählt, wenn ein spürbares Stück der Route auf ihr verläuft (≥ 40 m oder der
 * größte Teil einer kurzen Linie) – wer eine gesperrte Straße nur kreuzt, ist nicht betroffen – und bei `oneway` nur in
 * ihrer Richtung. Flächen: die Route führt hindurch. Einzelne Punkte sind Hinweise, nie Sperrungen der Route.
 * → { along, at: [lon, lat], sure } | null
 */
export function onRoute(x, route) {
  let best = null;
  for (const line of x.paths) {
    const { pts, total } = samples(line);
    const near = pts.map((p) => ({ p, q: nearestOnLine(route.coords, route.cum, p) })).filter((h) => h.q.offset <= ON_M);
    if (near.length < 2) continue;
    const first = near[0].q.along, last = near.at(-1).q.along;
    const shared = Math.abs(last - first);
    if (shared < Math.min(MIN_M, total * 0.6)) continue;
    if (x.oneway && last < first) continue;
    if (!best || Math.min(first, last) < best.along) best = { along: Math.min(first, last), at: near[Math.floor(near.length / 2)].p, sure: true };
  }
  if (best) return best;
  for (const ring of x.area) {
    let len = 0, along = null, at = null;
    for (let i = 1; i < route.coords.length; i += 1) {
      const a = route.coords[i - 1], b = route.coords[i];
      const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!inside(m, ring)) continue;
      len += route.cum[i] - route.cum[i - 1];
      if (along === null) { along = route.cum[i - 1]; at = m; }
    }
    if (len >= 15) return { along, at, sure: true };
  }
  if (x.paths.length || x.area.length) return null;
  const q = nearestOnLine(route.coords, route.cum, x.point);
  return q.offset <= 20 ? { along: q.along, at: x.point, sure: false } : null;
}

export async function roadsAlong(route, { signal, start = Date.now() } = {}) {
  // Vereinfacht auf höchstens 1500 Punkte; der Server nimmt 300 m um jedes Stück
  let line = simplifyTo(route.coords, 1500);
  line = line.map((p) => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))]);
  const items = await ask('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line }) }, signal);
  const out = [];
  for (const x of items) {
    const hit = onRoute(x, route);
    if (!hit) continue;
    const eta = start + (route.time ?? 0) * 1000 * (hit.along / (route.length || 1));
    const now = activeAt(x, eta);
    // Was erst nach der Durchfahrt gilt, interessiert auf dieser Fahrt nicht
    if (!now && !(x.periods.length && activeAt({ ...x, periods: [] }, eta))) continue;
    const blocked = x.kind === 'closure' && now && hit.sure && !x.soft;
    out.push({ ...x, along: hit.along, blocked, line: x.paths[0] ?? null, avoid: blocked ? Object.assign([...hit.at], { m: 18 }) : null });
  }
  return out.sort((a, b) => a.along - b.along);
}
