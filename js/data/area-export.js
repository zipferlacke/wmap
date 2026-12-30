/**
 * Ausschnitt der Karte als ZIP (Ebenen-Menü → „Ausschnitt herunterladen“, ui/area-export.js):
 *
 *   bild.jpg|webp|png   flach, genordet, genau der Rahmen – gezeichnet von einer zweiten Karte im Verborgenen
 *   bild.jgw|wld|pgw, bild.prj, bild.….aux.xml   Lage des Bildes für QGIS und andere (EPSG:3857)
 *   hoehen.tif          Höhe in Metern je Punkt (GeoTIFF, Float32, EPSG:3857, −9999: keine Angabe)
 *   lage.json           vier Ecken und Mitte in Grad (WGS 84), UTM und MGRS
 *   LIZENZ.md           Quellen, Lizenzen, fertige Quellenangabe – auf Wunsch auch klein unten im Bild
 *
 * Dieselbe Karte zeichnet die Vorschau (previewMap/dress): Was dort zu sehen ist, steht auch im Bild.
 *
 * Satellit: wie „Am schärfsten“ auf der Karte – amtliche Luftbilder, darunter Mapterhorn. Alles davon darf man auch
 * gewerblich nutzen. Die Jahresbilder von EOX (CC BY-NC-SA) kommen nicht in den Download.
 */
import { AUTH, firstRoadLayer } from '../map/map.js';
import { showLayer } from '../map/layers.js';
import { showRails } from '../map/rail-lines.js';
import { touches } from '../map/aerial.js';
import { coverage, fineSources } from '../map/mapterhorn.js';
import { TERRAIN_TILES } from '../core/config.js';
import { toUtm, fmtMgrs } from '../core/coords.js';
import { lookupRegion } from '../core/region.js';
import { LICENSE_URL, licenseOf, ownerPart, ruleOf } from '../core/licenses.js';
import { makeZip } from './zip.js';
import { t } from '../core/i18n.js';

const HALF = 20037508.342789244;            // halber Erdumfang in EPSG:3857
const R = 6378137;
const mx = (lon) => (lon * HALF) / 180;
const my = (lat) => R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const unm = (x, y) => [(x * 180) / HALF, (Math.atan(Math.sinh(y / R)) * 180) / Math.PI];
/** Längen in EPSG:3857 sind um 1/cos(Breite) zu groß */
const stretch = (b) => 1 / Math.cos((unm(0, (b[1] + b[3]) / 2)[1] * Math.PI) / 180);

/** Punkt in Grad ↔ in EPSG:3857 */
export const toMerc = ([lon, lat]) => [mx(lon), my(lat)];
export const fromMerc = ([x, y]) => unm(x, y);
/** Breite und Höhe am Boden in Metern */
export const groundSize = (b) => { const k = stretch(b); return [(b[2] - b[0]) / k, (b[3] - b[1]) / k]; };

/* ── Genauigkeit ──────────────────────────────────────────────────────────── */

const MAX_ONCE = 4096;                      // mehr zeichnet nicht jede Grafikkarte auf einmal
const PIECE = 2048;                         // größere Bilder entstehen aus Stücken
const MAX_SIDE = 8192;
const MAX_ZOOM = 19;                        // 0,19 m je Bildpunkt in Mitteleuropa, feiner sind die Luftbilder nicht
/** So viele Bildpunkte fasst eine Zeichenfläche: iPhone und iPad 16,7 Millionen, andere Handys knapp gerechnet */
const maxPixels = () => (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform)) ? 16.7e6 : matchMedia('(pointer: coarse)').matches ? 36e6 : 67e6);
const MAX_HEIGHTS = 3000;
const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
/** Meter in EPSG:3857 je Bildpunkt, wenn das Bild aus Kacheln (256 Punkte) dieser Zoomstufe besteht */
const zoomRes = (z) => (2 * HALF) / 256 / 2 ** z;
/** Meter am Boden je Bildpunkt */
export const zoomStep = (b, z) => zoomRes(z) / stretch(b);
/** Bild in dieser Zoomstufe: Bildpunkte und wie viele Kacheln darin stecken */
export function imageSize(b, z) {
  const g = grid(b, zoomStep(b, z)), span = (2 * HALF) / 2 ** z;
  const n = (lo, hi) => Math.floor(hi / span) - Math.floor(lo / span) + 1;
  return { w: g.w, h: g.h, tiles: n(g.b[0], g.b[2]) * n(g.b[1], g.b[3]) };
}
/** Zoomstufen fürs Bild { min, max, start }. Schrift bräche an den Rändern der Stücke – mit ihr bleibt es bei einem */
export function zooms(b, { text }) {
  const w = b[2] - b[0], h = b[3] - b[1], side = text ? MAX_ONCE : MAX_SIDE, area = maxPixels();
  const fits = (z) => Math.max(w, h) / zoomRes(z) <= side && (w * h) / zoomRes(z) ** 2 <= area;
  let max = MAX_ZOOM;
  while (max > 0 && !fits(max)) max -= 1;
  let start = max;
  while (start > 0 && Math.max(w, h) / zoomRes(start) > 2500) start -= 1;
  return { min: Math.max(0, max - 5), max, start };
}
/** Höhen: drei Stufen (Meter je Punkt), grob nach fein – die feinste, die noch geht, zuletzt */
export function steps(b) {
  const long = Math.max(...groundSize(b));
  const from = STEPS.findIndex((m) => long / m <= MAX_HEIGHTS);
  return from < 0 ? [] : STEPS.slice(from, from + 3).reverse();
}
/** Raster: ganze Bildpunkte, die Mitte bleibt */
function grid(b, m) {
  const res = m * stretch(b);
  const w = Math.max(1, Math.round((b[2] - b[0]) / res)), h = Math.max(1, Math.round((b[3] - b[1]) / res));
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  return { w, h, res, m, b: [cx - (w * res) / 2, cy - (h * res) / 2, cx + (w * res) / 2, cy + (h * res) / 2] };
}
const PER_PIXEL = { jpg: { sat: 0.45, map: 0.22 }, webp: { sat: 0.3, map: 0.12 }, png: { sat: 2.2, map: 0.5 } };
/** Ungefähre Größe in Byte */
export function estimate(b, { image, format = 'jpg', base, heights }) {
  let sum = 0;
  if (image) { const g = grid(b, image); sum += g.w * g.h * PER_PIXEL[format][base === 'sat' ? 'sat' : 'map']; }
  if (heights) { const g = grid(b, heights); sum += g.w * g.h * 2.6; }
  return sum;
}

/* ── Bild ─────────────────────────────────────────────────────────────────── */

/** Stil der Hauptkarte ohne alles, was die App selbst darauf legt (Route, Treffer, Standort) und ohne 3D */
function flatStyle(map, { base, names, relief, sat, trails, ext }) {
  const s = map.getStyle();
  const road = firstRoadLayer(map);
  const isBase = (l) => l.type === 'background' || ['vector', 'raster'].includes(s.sources[l.source]?.type) && !/^(sat-|wmt-|own-|ext-)/.test(l.source);
  let layers = [];
  if (base === 'map' || (base === 'sat' && names)) {
    layers = s.layers.filter((l) => isBase(l) && !['fill-extrusion', 'custom'].includes(l.type) && l.layout?.visibility !== 'none' && !/^(route|hl-|highlight|reach|traffic|nav-|poi-dot|rails-)/.test(l.id));
    layers = layers.map((l) => (l.id === 'building' ? { ...l, maxzoom: 24 } : l));
  }
  const sources = Object.fromEntries(Object.entries(s.sources).filter(([id]) => layers.some((l) => l.source === id)));
  let at = layers.findIndex((l) => l.id === road);
  if (at < 0) at = layers.length;
  const under = [];
  if (base === 'sat') {
    if (names) layers = layers.filter((l, i) => { const keep = i >= at || l.type === 'symbol'; return keep && l.id !== 'building'; });
    at = 0;
    for (const x of sat) {
      sources[x.id] = { type: 'raster', tiles: [x.tiles], tileSize: x.tileSize, minzoom: x.minzoom ?? 0, maxzoom: x.maxzoom ?? 20, ...(x.bounds ? { bounds: x.bounds } : {}) };
      under.push({ id: x.id, type: 'raster', source: x.id, ...(x.minzoom ? { minzoom: x.minzoom } : {}), paint: { 'raster-fade-duration': 0 } });
    }
  }
  if (relief) {
    sources.terrain = s.sources.terrain;
    const hill = s.layers.find((l) => l.id === 'hillshade');
    if (hill) under.push({ ...hill, layout: { ...hill.layout, visibility: 'visible' } });
  }
  layers.splice(at, 0, ...under);
  for (const x of trails) {
    sources[x.id] = { type: 'raster', tileSize: 256, maxzoom: 17, tiles: [x.tiles] };
    layers.push({ id: x.id, type: 'raster', source: x.id, paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 } });
  }
  for (const x of ext.flatMap((e) => e.layers)) {
    sources[x.id] = x.source;
    for (const l of x.layers) layers.push({ ...l, layout: { ...l.layout, visibility: 'visible' } });
  }
  return { version: 8, glyphs: s.glyphs, ...(s.sprite ? { sprite: s.sprite } : {}), sources, layers };
}

/** Zweite Karte: flach, genordet, nur mit dem, was ins Bild soll. `main` ist die Karte der App */
export function previewMap(main, want, options) {
  const m = new maplibregl.Map({
    style: flatStyle(main, want), maxZoom: 24, attributionControl: false, fadeDuration: 0, renderWorldCopies: false,
    transformRequest: (url) => { for (const [prefix, auth] of AUTH) if (url.startsWith(prefix)) return { url, headers: { Authorization: auth } }; return undefined; },
    ...options,
  });
  // Symbole, die WMap zur Laufzeit nachliefert
  m.setMissingStyleImageResolver((id) => {
    const img = main.getImage(id);
    if (img && !m.hasImage(id)) m.addImage(id, img.data, { pixelRatio: img.pixelRatio, sdf: img.sdf });
  });
  return m;
}
/** Bahnstrecken und eigene Ebenen: Sie legen ihre Quellen selbst an, der Stil muss dafür geladen sein */
function extras(main, m, { rails, own }) {
  if (rails) {
    const tiles = main.getStyle().sources.openmaptiles;
    if (tiles && !m.getSource('openmaptiles')) m.addSource('openmaptiles', tiles);
    showRails(m, true, m.getStyle().layers.find((l) => l.type === 'symbol')?.id);
  }
  for (const l of own) showLayer(m, { ...l, visible: true });
}
/** Vorschau auf eine neue Auswahl umstellen */
export function dress(main, m, want) {
  const set = () => { m.setStyle(flatStyle(main, want)); extras(main, m, want); };
  if (m.wmapReady) { set(); return; }
  m.wmapNext = set;                    // erst laden lassen, dann nur die letzte Auswahl
  if (m.wmapWaits) return;
  m.wmapWaits = true;
  m.once('load', () => { m.wmapReady = true; m.wmapNext(); });
}

const LOAD_MS = 120000;
async function drawImage(map, g, want, { signal, onPiece, credit }) {
  const once = Math.max(g.w, g.h) <= MAX_ONCE;
  const pw = once ? g.w : Math.min(g.w, PIECE), ph = once ? g.h : Math.min(g.h, PIECE);
  const box = Object.assign(document.createElement('div'), { ariaHidden: 'true' });
  box.style.cssText = `position:fixed;left:-20000px;top:0;width:${pw}px;height:${ph}px;pointer-events:none`;
  document.body.append(box);
  let m = null;
  try {
    const centre = (px, py) => unm(g.b[0] + (px + pw / 2) * g.res, g.b[3] - (py + ph / 2) * g.res);
    m = previewMap(map, want, {
      container: box, center: centre(0, 0), zoom: Math.log2((2 * HALF) / 512 / g.res), minZoom: -2, interactive: false, pixelRatio: 1,
      maxCanvasSize: [MAX_ONCE, MAX_ONCE], canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
    });
    const failed = new Set();
    m.on('error', (e) => { if (e.sourceId) failed.add(e.sourceId); });
    /** Warten, bis alles gezeichnet ist */
    const quiet = (start) => new Promise((resolve, reject) => {
      const late = setTimeout(() => reject(new Error(t('area_export.error.timeout'))), LOAD_MS);
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      start(() => { m.once('idle', () => { clearTimeout(late); resolve(); }); m.triggerRepaint(); });
    });
    const out = Object.assign(document.createElement('canvas'), { width: g.w, height: g.h });
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error(t('area_export.error.too_big'));
    if (want.format !== 'png') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, g.w, g.h); }
    const spots = [];
    for (let y = 0; y < g.h; y += ph) for (let x = 0; x < g.w; x += pw) spots.push([x, y]);
    for (const [i, [x, y]] of spots.entries()) {
      onPiece?.(i + 1, spots.length);
      await quiet((go) => {
        if (i) { m.jumpTo({ center: centre(x, y) }); go(); } else m.once('load', () => { extras(map, m, want); go(); });
      });
      signal?.throwIfAborted();
      const src = m.getCanvas();
      if (src.width !== pw || src.height !== ph) throw new Error(t('area_export.error.too_big'));
      ctx.drawImage(src, x, y);
    }
    if (credit) stamp(ctx, g, credit);
    const blob = await new Promise((r) => { out.toBlob(r, MIME[want.format], 0.9); });
    if (!blob || blob.type !== MIME[want.format]) throw new Error(t('area_export.error.too_big'));
    return { bytes: new Uint8Array(await blob.arrayBuffer()), failed: [...failed] };
  } finally { m?.remove(); box.remove(); }
}
/** Quellenangabe klein auf hellem Streifen unten im Bild */
function stamp(ctx, g, text) {
  const size = Math.round(Math.min(28, Math.max(9, g.w / 75))), pad = Math.round(size * 0.4);
  ctx.font = `${size}px system-ui, sans-serif`;
  const lines = [''];
  for (const word of text.split(' ')) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (lines.at(-1) && ctx.measureText(next).width > g.w - 2 * pad) lines.push(word); else lines[lines.length - 1] = next;
  }
  const h = Math.round(lines.length * size * 1.3 + pad);
  ctx.fillStyle = 'rgb(255 255 255 / .78)';
  ctx.fillRect(0, g.h - h, g.w, h);
  ctx.fillStyle = '#1c1f24';
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, pad, g.h - h + pad * 0.7 + i * size * 1.3));
}
const MIME = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' };
const WORLD = { jpg: 'jgw', webp: 'wld', png: 'pgw' };
/** Kann der Browser WebP schreiben? (Safari nicht) */
export const canWebp = () => { try { return document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'); } catch { return false; } };

const WKT = 'PROJCS["WGS 84 / Pseudo-Mercator",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]],PROJECTION["Mercator_1SP"],PARAMETER["central_meridian",0],PARAMETER["scale_factor",1],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1],EXTENSION["PROJ4","+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs"],AUTHORITY["EPSG","3857"]]';
const worldFile = (g) => [g.res, 0, 0, -g.res, g.b[0] + g.res / 2, g.b[3] - g.res / 2].map((v) => v.toFixed(10)).join('\n') + '\n';
const auxFile = (g) => `<PAMDataset>\n  <SRS>${WKT.replaceAll('"', '&quot;')}</SRS>\n  <GeoTransform>${[g.b[0], g.res, 0, g.b[3], 0, -g.res].join(', ')}</GeoTransform>\n</PAMDataset>\n`;

/* ── Höhen ────────────────────────────────────────────────────────────────── */

const NONE = -9999;
const TILE = 512;
const DEM_MAX = 16;

async function demTile(z, x, y, signal) {
  const r = await fetch(TERRAIN_TILES.replace('{z}', z).replace('{x}', x).replace('{y}', y), { signal });
  if (r.status === 404 || r.status === 204) return null;
  if (!r.ok) throw new Error(t('area_export.error.heights'));
  const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = Object.assign(document.createElement('canvas'), { width: TILE, height: TILE });
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, TILE, TILE);
  bmp.close();
  const d = ctx.getImageData(0, 0, TILE, TILE).data;
  const out = new Float32Array(TILE * TILE);
  for (let i = 0, k = 0; i < out.length; i += 1, k += 4) out[i] = d[k + 3] ? d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768 : NONE;
  return out;
}

async function heightGrid(g, onProgress, signal) {
  const z0 = Math.min(DEM_MAX, Math.max(0, Math.ceil(Math.log2((2 * HALF) / TILE / g.res) - 0.01)));
  const tiles = new Map();
  /** Kachel; wo es so fein nichts gibt, die nächstgröbere */
  const get = (z, x, y) => {
    const key = `${z}/${x}/${y}`;
    if (!tiles.has(key)) tiles.set(key, demTile(z, x, y, signal).then((d) => (d ? { d, z, x, y } : z > 0 ? get(z - 1, x >> 1, y >> 1) : null)));
    return tiles.get(key);
  };
  const n = 2 ** z0, span = (2 * HALF) / n;
  const range = (a, b) => [Math.max(0, Math.floor(a)), Math.min(n - 1, Math.floor(b))];
  const [x0, x1] = range((g.b[0] + HALF) / span - 0.01, (g.b[2] + HALF) / span + 0.01);
  const [y0, y1] = range((HALF - g.b[3]) / span - 0.01, (HALF - g.b[1]) / span + 0.01);
  const jobs = [];
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) jobs.push([x, y]);
  const done = new Map();
  let k = 0, ready = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (k < jobs.length) {
      const [x, y] = jobs[k]; k += 1;
      done.set(y * n + x, await get(z0, x, y));
      ready += 1;
      onProgress?.(ready / jobs.length);
    }
  }));
  /** Höhe am Bildpunkt (px, py) der Welt bei Zoom z0 */
  const at = (px, py) => {
    const x = Math.floor(px / TILE), y = Math.floor(py / TILE);
    const tile = done.get(y * n + x);
    if (!tile) return NONE;
    const f = 2 ** (z0 - tile.z);
    return tile.d[Math.min(TILE - 1, Math.floor(py / f - tile.y * TILE)) * TILE + Math.min(TILE - 1, Math.floor(px / f - tile.x * TILE))];
  };
  const scale = (n * TILE) / (2 * HALF);
  const out = new Float32Array(g.w * g.h);
  for (let r = 0; r < g.h; r += 1) {
    const py = (HALF - (g.b[3] - (r + 0.5) * g.res)) * scale - 0.5;
    const fy = py - Math.floor(py);
    for (let c = 0; c < g.w; c += 1) {
      const px = (g.b[0] + (c + 0.5) * g.res + HALF) * scale - 0.5;
      const fx = px - Math.floor(px), ix = Math.floor(px), iy = Math.floor(py);
      const v = [at(ix, iy), at(ix + 1, iy), at(ix, iy + 1), at(ix + 1, iy + 1)];
      out[r * g.w + c] = v.includes(NONE) ? v.find((q) => q !== NONE) ?? NONE
        : (v[0] * (1 - fx) + v[1] * fx) * (1 - fy) + (v[2] * (1 - fx) + v[3] * fx) * fy;
    }
  }
  return out;
}

/** GeoTIFF: eine Ebene Float32, EPSG:3857, unkomprimiert (die ZIP packt) */
export function geoTiff(data, g) {
  const ascii = (s) => [...new TextEncoder().encode(`${s}\0`)];
  const [SHORT, LONG, DOUBLE, ASCII] = [3, 4, 12, 2];
  const size = { [SHORT]: 2, [LONG]: 4, [DOUBLE]: 8, [ASCII]: 1 };
  const tags = [
    [256, LONG, [g.w]], [257, LONG, [g.h]], [258, SHORT, [32]], [259, SHORT, [1]], [262, SHORT, [1]], [273, LONG, [0]], [277, SHORT, [1]],
    [278, LONG, [g.h]], [279, LONG, [data.byteLength]], [339, SHORT, [3]],
    [33550, DOUBLE, [g.res, g.res, 0]], [33922, DOUBLE, [0, 0, 0, g.b[0], g.b[3], 0]],
    [34735, SHORT, [1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 3857]], [42113, ASCII, ascii(NONE)],
  ];
  let extra = 8 + 2 + tags.length * 12 + 4;
  const place = tags.map(([, type, v]) => { const n = v.length * size[type]; if (n <= 4) return 0; const p = extra; extra += n + (n % 2); return p; });
  const start = Math.ceil(extra / 8) * 8;
  tags.find((x) => x[0] === 273)[2] = [start];
  const buf = new ArrayBuffer(start + data.byteLength), v = new DataView(buf);
  v.setUint16(0, 0x4949, true); v.setUint16(2, 42, true); v.setUint32(4, 8, true); v.setUint16(8, tags.length, true);
  const put = (p, type, x) => { if (type === SHORT) v.setUint16(p, x, true); else if (type === LONG) v.setUint32(p, x, true); else if (type === DOUBLE) v.setFloat64(p, x, true); else v.setUint8(p, x); };
  tags.forEach(([tag, type, vals], i) => {
    const p = 10 + i * 12;
    v.setUint16(p, tag, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, vals.length, true);
    const to = place[i] || p + 8;
    if (place[i]) v.setUint32(p + 8, to, true);
    vals.forEach((x, k) => put(to + k * size[type], type, x));
  });
  new Float32Array(buf, start).set(data);
  return new Uint8Array(buf);
}

/* ── Lage ─────────────────────────────────────────────────────────────────── */

function where(x, y) {
  const p = unm(x, y);
  const inGrid = p[1] >= -80 && p[1] <= 84;
  const u = inGrid ? toUtm(p) : null;
  const south = p[1] < 0;
  return {
    wgs84: { lat: +p[1].toFixed(7), lon: +p[0].toFixed(7) },
    utm: u && { zone: u.zone, hemisphere: south ? 'S' : 'N', easting: +u.easting.toFixed(2), northing: +u.northing.toFixed(2), epsg: (south ? 32700 : 32600) + u.zone },
    mgrs: inGrid ? fmtMgrs(p).replaceAll(' ', '') : null,
  };
}
export const corners = (b) => ({ top_left: where(b[0], b[3]), top_right: where(b[2], b[3]), bottom_left: where(b[0], b[1]), bottom_right: where(b[2], b[1]) });

/* ── Quellen und Lizenzen ─────────────────────────────────────────────────── */

/** Höhendaten je Land, wie Mapterhorn sie nennt (mapterhorn.com/attribution, Dezember 2026) */
const DGM = {
  'Baden-Württemberg': ['© LGL-BW', 'dl-de/by-2-0'], Bayern: ['© Bayerische Vermessungsverwaltung', 'CC BY 4.0'], Berlin: ['© Geoportal Berlin', 'dl-de/zero-2-0'],
  Brandenburg: ['© GeoBasis-DE/LGB', 'dl-de/by-2-0'], Bremen: ['© Landesamt GeoInformation Bremen', 'CC BY 4.0'], Hamburg: ['© LGV Hamburg', 'dl-de/by-2-0'],
  Hessen: ['© HVBG', 'dl-de/zero-2-0'], 'Mecklenburg-Vorpommern': ['© GeoBasis-DE/M-V', 'CC BY 4.0'], Niedersachsen: ['© LGLN', 'CC BY 4.0'],
  'Nordrhein-Westfalen': ['© Geobasis NRW', 'dl-de/zero-2-0'], 'Rheinland-Pfalz': ['© GeoBasis-DE/LVermGeoRP', 'dl-de/by-2-0'], Saarland: ['© GeoBasis DE/LVGL-SL', 'dl-de/by-2-0'],
  Sachsen: ['© GeoSN', 'dl-de/by-2-0'], 'Sachsen-Anhalt': ['© LVermGeo Sachsen-Anhalt', 'dl-de/by-2-0'], 'Schleswig-Holstein': ['© GeoBasis-DE/LVermGeo SH', 'CC BY 4.0'], Thüringen: ['© GDI-Th', 'dl-de/by-2-0'],
};
/** Liefert der Dienst eines Landes hier ein Bild? Kleine Probe – im Zweifel gilt: ja (lieber ein Land zu viel genannt) */
async function covers(x, b, signal) {
  const [w, s, e, n] = x.bounds;
  if (mx(e) < b[0] || mx(w) > b[2] || my(n) < b[1] || my(s) > b[3]) return false;
  try {
    const r = await fetch((x.probe ?? x.tiles).replace('{bbox-epsg-3857}', b.join(',')).replace(/WIDTH=\d+/, 'WIDTH=256').replace(/HEIGHT=\d+/, 'HEIGHT=256'), { signal });
    if (!r.ok) return true;
    const bmp = await createImageBitmap(await r.blob());
    const ctx = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }).getContext('2d');
    ctx.drawImage(bmp, 0, 0, 256, 256);
    const d = ctx.getImageData(0, 0, 256, 256).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return true;
    return false;
  } catch (err) { if (signal?.aborted) throw err; return true; }
}

/**
 * Was im Ausschnitt steckt: [{ what, by, license, rule, url, of }] – `of`: wozu es gehört (base, names, relief, heights,
 * Schlüssel der Ebene), `rule`: free (nichts nötig), name (Quelle nennen),
 * share (dazu gleiche Lizenz beim Weitergeben), resale (nicht verkaufen), ask (keine förmliche Lizenz), nc (nicht gewerblich), nd (nicht verändern),
 * unknown (Lizenz prüfen: private Ebene oder nicht erkannt)
 */
export async function sourcesOf(b, { base, names, relief, sat, trails, own, rails, ext, image, heights }, signal) {
  const out = [];
  const add = (of, what, by, license, url, rule) => {
    const known = out.find((s) => s.what === what && s.by === by);
    if (known) known.of.add(of); else out.push({ of: new Set([of]), what, by, license, rule: rule ?? ruleOf(license), url: url ?? LICENSE_URL[license] ?? '' });
  };
  const osm = (of) => add(of, t('area_export.source.map'), '© OpenStreetMap, © OpenMapTiles, OpenFreeMap', 'ODbL');
  const at = [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]].map(([u, v]) => unm(b[0] + (b[2] - b[0]) * u, b[1] + (b[3] - b[1]) * v));
  const regions = (await Promise.all(at.map((p) => lookupRegion(p).catch(() => null)))).filter(Boolean);
  const states = new Set(regions.filter((r) => r.country === 'de').map((r) => r.state));
  const lands = new Set(regions.map((r) => r.country));
  if (image) {
    if (base === 'sat') {
      // Was Mapterhorn scharf hat, nennt seine Quellen selbst. Deckt es alles ab, kommt kein Dienst eines Landes dazu
      const at4326 = [...unm(b[0], b[1]), ...unm(b[2], b[3])];
      const fine = await fineSources(at4326).catch(() => []);
      for (const s of fine) add('base', s.name, `${s.by} (Mapterhorn)`, s.license, s.url);
      if (!fine.length && lands.has('ch')) add('base', t('area_export.source.swiss'), '© swisstopo (Mapterhorn)', 'Open Government Data', 'https://www.swisstopo.admin.ch');
      const alone = (await coverage(at4326)).state === 'full';
      const official = alone ? [] : sat.filter((x) => (x.probe ?? x.tiles).includes('{bbox-epsg-3857}'));
      const hit = await Promise.all(official.map((x) => covers(x, b, signal)));
      official.forEach((x, i) => {
        if (!hit[i]) return;
        // „Luftbild Niedersachsen: © LGLN (CC BY 4.0)“
        const [, what, by, license] = x.attribution.match(/^(.*?)\s?:\s(.*) \(([^()]*)\)$/) ?? [null, x.attribution, '', ''];
        add('base', what, by, license);
      });
      for (const x of alone ? [] : sat) if (x.land && x.by && touches(x.land, at4326)) add('base', x.attribution.split(': ')[0], x.by, x.license, undefined, x.rule);
      add('base', t('area_export.source.satellite'), t('area_export.source.copernicus'), 'Copernicus', 'https://mapterhorn.com/attribution');
      if (names) osm('names');
    } else if (base === 'map') osm('base');
    for (const x of trails) add(x.key, x.label, '© waymarkedtrails.org, OpenStreetMap', 'CC BY-SA', 'https://waymarkedtrails.org');
    if (rails) add('rails', t('layers_menu.rails.title'), '© OpenStreetMap', 'ODbL');
    const free = (of, what, text) => { const plain = String(text ?? '').replace(/<[^>]+>/g, ''), license = licenseOf(plain); add(of, what, ownerPart(plain), license); };
    for (const l of own) {
      free(`own:${l.id}`, l.name, l.raster?.attribution || l.attribution || l.source?.attribution);
      if (l.overlay?.attribution) free(`own:${l.id}`, l.name, l.overlay.attribution);
    }
    for (const x of ext) for (const c of x.credits) free(`ext:${x.id}`, x.name, c);
  }
  for (const of of [image && relief && 'relief', heights && 'heights'].filter(Boolean)) {
    const known = [...states].filter((s) => DGM[s]);
    for (const s of known) add(of, t('area_export.source.heights_in', { land: s }), `${DGM[s][0]} (Mapterhorn)`, DGM[s][1]);
    if (!known.length || lands.size > 1 || known.length < states.size) add(of, t('area_export.source.heights'), 'Mapterhorn', t('area_export.source.open'), 'https://mapterhorn.com/attribution');
  }
  return out;
}

/** Fertige Quellenangabe in einer Zeile */
export const creditLine = (sources) => [...new Set(sources.filter((s) => s.by || s.license).map((s) => `${s.what}: ${[s.by, s.license && `(${s.license})`].filter(Boolean).join(' ')}`))].join('; ');

/** Kurz, für den Streifen im Bild */
const stampLine = (sources) => [...new Set(sources.filter((s) => s.by).map((s) => (s.license ? `${s.by} (${s.license})` : s.by)))].join(' · ');

function licenseText(sources, note) {
  return `# ${t('area_export.license.title')}\n\n${t('area_export.license.intro')}\n\n${sources.map((s) => `## ${s.what}\n\n- ${t('area_export.license.by')}: ${s.by || t('area_export.license.unknown')}\n- ${t('area_export.license.license')}: ${s.license || t('area_export.license.unknown')}${s.url ? ` – <${s.url}>` : ''}\n- ${t(`area_export.rule.${s.rule}`)}\n`).join('\n')}\n## ${t('area_export.license.credit')}\n\n> ${creditLine(sources)}\n${note ? `\n${note}\n` : ''}`;
}

/* ── Alles zusammen ───────────────────────────────────────────────────────── */

/**
 * `want`: { image: m|0, heights: m|0, format, base: 'map'|'sat'|'none', names, relief, sat: [Quellen], trails: [{ key, id, tiles,
 * label }], own: [Ebenen], rails, ext: [extLayers()], stamp, labels: [Namen fürs JSON] } → { blob, missing: [Quellen mit Fehlern] }
 */
export async function exportArea(map, b, want, { onProgress = () => {}, signal } = {}) {
  const files = [];
  const info = { format: 'wmap-lage', version: 1, created: new Date().toISOString() };
  const main = grid(b, want.image || want.heights);
  // Bild und Höhen decken denselben Ausschnitt ab, auf ganze Bildpunkte gerundet
  info.corners = corners(main.b);
  info.center = where((main.b[0] + main.b[2]) / 2, (main.b[1] + main.b[3]) / 2);
  const [gw, gh] = groundSize(main.b);
  info.size_m = { width: +gw.toFixed(1), height: +gh.toFixed(1) };
  const meta = (file, g) => ({ file, width_px: g.w, height_px: g.h, ground_m_per_px: g.m, epsg: 3857, bounds: g.b.map((v) => +v.toFixed(3)) });
  let missing = [];
  const sources = sourcesOf(main.b, want, signal);
  sources.catch(() => {});
  if (want.image) {
    onProgress('image');
    const credit = want.stamp ? stampLine((await sources).filter((s) => !(s.of.size === 1 && s.of.has('heights')))) : '';
    const r = await drawImage(map, main, want, { signal, credit, onPiece: (i, n) => { if (n > 1) onProgress('image', i / n, `${i}/${n}`); } });
    missing = r.failed;
    const name = `bild.${want.format}`;
    files.push({ path: name, data: r.bytes }, { path: `bild.${WORLD[want.format]}`, data: worldFile(main) }, { path: 'bild.prj', data: WKT }, { path: `${name}.aux.xml`, data: auxFile(main) });
    info.image = { ...meta(name, main), layers: want.labels };
  }
  if (want.heights) {
    onProgress('heights', 0);
    const g = grid(main.b, want.heights);
    const data = await heightGrid(g, (p) => onProgress('heights', p), signal);
    files.push({ path: 'hoehen.tif', data: geoTiff(data, g) });
    info.elevation = { ...meta('hoehen.tif', g), unit: 'm', nodata: NONE, source: 'Mapterhorn' };
  }
  onProgress('zip');
  files.push({ path: 'lage.json', data: `${JSON.stringify(info, null, 2)}\n` }, { path: 'LIZENZ.md', data: licenseText(await sources) });
  signal?.throwIfAborted();
  return { blob: await makeZip(files), missing };
}
