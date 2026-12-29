/**
 * Was Mapterhorn schon scharf hat (Luftbilder ab Zoom 14). WMap fragt nach, statt es fest einzubauen: Kommt dort ein Land
 * dazu, nimmt WMap es ohne Update, und der Dienst des Landes (map/aerial.js) bleibt dort ungefragt.
 *
 *   Liste       download_urls.json: Quadrate, in denen es feine Kacheln gibt – einmal am Tag. Außerhalb: keine Anfrage
 *   Abdeckung   Vektorkacheln (Ebene „coverage“, Feld `source`), genau bis auf einige Meter
 *   Quellen     attribution.json: Name, Hersteller, Lizenz, Auflösung – fein ist, was höchstens 1 m je Bildpunkt hat
 *
 *   coverage([West, Süd, Ost, Nord])  → { state: 'none' | 'part' | 'full' | 'unknown', sources: [Kennungen] }
 */
const LIST = 'https://download.mapterhorn.com/imagery/download_urls.json';
const ATTRIBUTION = 'https://download.mapterhorn.com/imagery/attribution.json';
const COVER = 'https://single-archive-tiles.mapterhorn.com/imagery/coverage';
export const FINE_TILES = 'https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp';
const KEY = 'wmap.mapterhorn';
const DAY = 86_400_000, RETRY = 60_000, WAIT = 8000;
/** Falls die Liste beim allerersten Mal nicht kommt: die Schweiz (Stand Dezember 2026) */
const FIRST = [[5.625, 45.089, 11.25, 48.923]];

async function get(url) {
  const c = new AbortController();
  const timer = setTimeout(() => c.abort(), WAIT);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (r.status === 404 || r.status === 204) return null;
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  } finally { clearTimeout(timer); }
}
const json = async (url) => JSON.parse(new TextDecoder().decode(await get(url)));

/** Einmal fragen, bei einem Fehler nach einer Minute wieder */
function once(ask) {
  let p = null;
  return () => {
    p ??= ask().catch((e) => { setTimeout(() => { p = null; }, RETRY); throw e; });
    return p;
  };
}

const stored = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
/** { at, squares: [[W, S, O, N]], sources: { swissimage: { name, by, license, url } } } */
const catalog = once(async () => {
  const old = stored();
  if (old?.squares && Date.now() - old.at < DAY) return old;
  try {
    const [list, credits] = await Promise.all([json(LIST), json(ATTRIBUTION)]);
    const now = {
      at: Date.now(),
      squares: list.items.filter((i) => i.min_zoom >= 13).map((i) => [i.min_lon, i.min_lat, i.max_lon, i.max_lat]),
      sources: Object.fromEntries(credits.filter((c) => c.resolution <= 1).map((c) => [c.source, { name: c.name, by: c.producer, license: c.license, url: c.website }])),
    };
    try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* gesperrt */ }
    return now;
  } catch (e) { if (old?.squares) return old; throw e; }
});

/* ── Vektorkachel lesen (nur Flächen und ihr Feld „source“) ───────────────── */

function* fields(b, i = 0, end = b.length) {
  const varint = () => { let v = 0, s = 1, c; do { c = b[i]; i += 1; v += (c & 127) * s; s *= 128; } while (c > 127); return v; };
  while (i < end) {
    const key = varint(), type = key % 8;
    if (type === 0) yield [key >> 3, varint()];
    else if (type === 2) { const n = varint(); yield [key >> 3, b.subarray(i, i + n)]; i += n; }
    else i += type === 1 ? 8 : 4;
  }
}
function numbers(b) {
  const out = [];
  for (let i = 0; i < b.length;) { let v = 0, s = 1, c; do { c = b[i]; i += 1; v += (c & 127) * s; s *= 128; } while (c > 127); out.push(v); }
  return out;
}
/** → [{ source, rings: [[[x, y], …]] }], x und y von 0 bis 1 in der Kachel */
export function readCoverage(bytes) {
  const out = [], text = new TextDecoder();
  for (const [tag, layer] of fields(bytes)) {
    if (tag !== 3) continue;
    const keys = [], values = [], features = [];
    let extent = 4096;
    for (const [f, v] of fields(layer)) {
      if (f === 2) features.push(v);
      else if (f === 3) keys.push(text.decode(v));
      else if (f === 4) values.push([...fields(v)].map(([k, x]) => (k === 1 ? text.decode(x) : x))[0]);
      else if (f === 5) extent = v;
    }
    for (const feature of features) {
      const f = Object.fromEntries(fields(feature));
      if (f[3] !== 3 || !f[4]) continue;
      const tags = f[2] ? numbers(f[2]) : [];
      const at = tags.findIndex((k, i) => i % 2 === 0 && keys[k] === 'source');
      const rings = [], g = numbers(f[4]);
      let x = 0, y = 0;
      for (let i = 0; i < g.length;) {
        const cmd = g[i] & 7, n = g[i] >> 3;
        i += 1;
        if (cmd === 7) continue;
        for (let k = 0; k < n; k += 1, i += 2) {
          x += (g[i] >> 1) ^ -(g[i] & 1); y += (g[i + 1] >> 1) ^ -(g[i + 1] & 1);
          if (cmd === 1) rings.push([]);
          rings.at(-1).push([x / extent, y / extent]);
        }
      }
      out.push({ source: values[tags[at + 1]] ?? '', rings });
    }
  }
  return out;
}

const cache = new Map();
/** Feine Flächen in einer Kachel (Zoom 12) */
function shapesIn(z, x, y, sources) {
  const key = `${z}/${x}/${y}`;
  if (!cache.has(key)) {
    if (cache.size > 200) cache.delete(cache.keys().next().value);
    cache.set(key, get(`${COVER}/${key}.mvt`).then((b) => (b ? readCoverage(b) : []).filter((f) => sources[f.source]))
      .catch((e) => { setTimeout(() => cache.delete(key), RETRY); throw e; }));
  }
  return cache.get(key);
}
const within = (px, py, rings) => {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i, i += 1) {
    if ((r[i][1] > py) !== (r[j][1] > py) && px < ((r[j][0] - r[i][0]) * (py - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
};

const STEPS = 8, Z = 12, N = 2 ** Z;
export async function coverage([w, s, e, n]) {
  let known;
  const hits = (squares) => squares.some((q) => q[0] < e && q[2] > w && q[1] < n && q[3] > s);
  try { known = await catalog(); } catch { return { state: hits(FIRST) ? 'unknown' : 'none', sources: [] }; }
  if (!hits(known.squares)) return { state: 'none', sources: [] };
  // 8 × 8 Punkte im Ausschnitt: Liegen alle in einer feinen Fläche, reicht Mapterhorn allein
  const X = (lon) => ((lon + 180) / 360) * N, Y = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N;
  const [x0, x1, y0, y1] = [X(w), X(e), Y(n), Y(s)];
  const points = [];
  for (let i = 0; i < STEPS; i += 1) for (let k = 0; k < STEPS; k += 1) points.push([x0 + ((x1 - x0) * (i + 0.02)) / (STEPS - 0.96), y0 + ((y1 - y0) * (k + 0.02)) / (STEPS - 0.96)]);
  try {
    const found = new Set();
    let inside = 0;
    for (const [px, py] of points) {
      const tx = Math.floor(px), ty = Math.floor(py);
      const hit = (await shapesIn(Z, tx, ty, known.sources)).filter((f) => within(px - tx, py - ty, f.rings));
      if (hit.length) inside += 1;
      for (const f of hit) found.add(f.source);
    }
    return { state: !inside ? 'none' : inside === points.length ? 'full' : 'part', sources: [...found] };
  } catch { return { state: 'unknown', sources: [] }; }
}

/** Quellenangaben der feinen Bilder im Ausschnitt: [{ name, by, license, url }] */
export async function fineSources(box) {
  const { sources } = await coverage(box);
  if (!sources.length) return [];
  const known = (await catalog()).sources;
  return sources.map((k) => known[k]);
}
