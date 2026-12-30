/**
 * Eigene Ebenen: GeoJSON aus einer Datei, von einem Link oder aus einem
 * Plugin – z. B. geologische Messpunkte, eigene Messwerte, Wanderkarten.
 * Privat auf diesem Gerät (IndexedDB), nichts geht an einen Server.
 *
 * Ebene: { id, name, color, data (FeatureCollection), colorBy (Eigenschaft
 *          mit Zahlen → Farbverlauf), onMain (auch auf der Hauptkarte),
 *          source: { kind: 'file'|'url'|'plugin'|'preset', url, operator, updated, pluginId, presetId },
 *          count, bbox, created }
 *
 * Eigene Karten (data/own-map.js): `styled` – Farbe und Symbol je Objekt aus den Eigenschaften, `overlay` Kartenbilder darunter
 *
 * Rasterkacheln (Plugins wie geologische Karten): statt data ein
 *          raster: { tiles: 'https://…/{z}/{x}/{y}.png' oder WMS mit {bbox-epsg-3857},
 *                    attribution, auth: 'Basic …' (private Quelle, nur auf diesem Gerät),
 *                    minzoom, maxzoom: wo der Anbieter Bilder liefert – darüber
 *                    wird die letzte Stufe vergrößert, darunter nichts geladen }
 */
import { store } from '../data/db.js';
import { AUTH } from './map.js';
import { esc } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const db = store('layers');

export const layers = {
  async all() { return (await db.all()).sort((a, b) => b.created - a.created); },
  get: (id) => db.get(id),
  put: (l) => db.put(l),
  remove: (id) => db.remove(id),
};

const PALETTE = ['#e8590c', '#1a73e8', '#2f9e44', '#ae3ec9', '#f59f00', '#0c8599', '#e64980', '#5c940d'];
/* Farbverlauf für Messwerte: niedrig blau → hoch rot (gut lesbar, auch farbschwach) */
export const RAMP = ['#313695', '#4575b4', '#74add1', '#abd9e9', '#fee090', '#fdae61', '#f46d43', '#d73027'];

/* ── GeoJSON lesen ────────────────────────────────────────────────────────── */

/** Text oder fertiges Objekt → FeatureCollection (auch einzelnes Feature oder Geometrie). */
function readGeoJson(from) {
  let o = from;
  if (typeof from === 'string') try { o = JSON.parse(from); } catch { throw new Error(t('layers.geojson.invalid')); }
  if (o?.type === 'FeatureCollection') o = { type: 'FeatureCollection', features: o.features ?? [] };
  else if (o?.type === 'Feature') o = { type: 'FeatureCollection', features: [o] };
  else if (o?.type && o.coordinates) o = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: o }] };
  else throw new Error(t('layers.geojson.not_geojson'));
  o.features = o.features.filter((f) => f?.geometry?.coordinates);
  if (!o.features.length) throw new Error(t('layers.geojson.empty'));
  // Lage prüfen: GeoJSON ist lon, lat in Grad (WGS84)
  const [w, s, e, n] = bboxOf(o);
  if (!Number.isFinite(w + s + e + n) || w < -180 || e > 180 || s < -90 || n > 90) throw new Error(t('layers.geojson.not_degrees'));
  return o;
}

export function bboxOf(fc) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0];
      if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1];
    } else c.forEach(walk);
  };
  for (const f of fc.features) walk(f.geometry.coordinates);
  return [w, s, e, n];
}

/** Eigenschaften mit Zahlen – die kann man als Farbverlauf zeigen. → [{ key, min, max }] */
export function numericProps(fc) {
  const seen = new Map();
  for (const f of fc.features) {
    for (const [k, v] of Object.entries(f.properties ?? {})) {
      const x = typeof v === 'number' ? v : typeof v === 'string' && /^-?\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(',', '.')) : NaN;
      const r = seen.get(k) ?? { key: k, min: Infinity, max: -Infinity, n: 0, bad: 0 };
      if (Number.isFinite(x)) { r.min = Math.min(r.min, x); r.max = Math.max(r.max, x); r.n += 1; } else if (v !== null && v !== '') r.bad += 1;
      seen.set(k, r);
    }
  }
  return [...seen.values()].filter((r) => r.n > 0 && r.bad <= r.n * 0.1 && r.max > r.min);
}

/** Neue Ebene aus GeoJSON, als Text oder Objekt. */
export function newLayer(from, { name, source, index = 0 }) {
  const data = readGeoJson(from);
  // Zahlen als Text („12,5“) für die Karte in echte Zahlen wandeln
  const nums = numericProps(data);
  for (const f of data.features) {
    for (const { key } of nums) {
      const v = f.properties?.[key];
      if (typeof v === 'string') f.properties[key] = Number(v.replace(',', '.'));
    }
  }
  return {
    id: `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    name, source, data, created: Date.now(),
    color: PALETTE[index % PALETTE.length],
    colorBy: null, onMain: false, visible: true,
    count: data.features.length, bbox: bboxOf(data).map((v) => +v.toFixed(6)),
  };
}

/* ── Auf die Karte ────────────────────────────────────────────────────────── */

const ids = (id) => ({ src: `own-${id}`, under: `own-${id}-under`, fill: `own-${id}-fill`, line: `own-${id}-line`, point: `own-${id}-point`, raster: `own-${id}-raster` });

/** Rasterkacheln als Ebene (z. B. geologische Karte eines Anbieters) */
export function rasterLayer({ name, tiles, attribution = '', source, auth = null, minzoom = null, maxzoom = null }) {
  return {
    id: `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`,
    name, source, created: Date.now(),
    raster: { tiles, attribution, ...(auth ? { auth } : {}), ...(minzoom != null ? { minzoom } : {}), ...(maxzoom != null ? { maxzoom } : {}) },
    color: '#495057', colorBy: null, onMain: false, visible: true, count: 0, bbox: null, opacity: 0.7,
  };
}

/** Farbe der Objekte: fest oder nach Messwert. → [Ausdruck, Legende] */
export function colorExpr(layer) {
  if (layer.raster) return [layer.color, null];
  const own = layer.styled ? ['coalesce', ['get', 'color'], layer.color] : layer.color;
  const prop = layer.colorBy && numericProps(layer.data).find((p) => p.key === layer.colorBy);
  if (!prop) return [own, null];
  const stops = RAMP.flatMap((c, i) => [prop.min + ((prop.max - prop.min) * i) / (RAMP.length - 1), c]);
  return [['case', ['has', prop.key], ['interpolate', ['linear'], ['to-number', ['get', prop.key]], ...stops], '#9aa0a6'], prop];
}

export function showLayer(map, layer, { before } = {}) {
  const { src, under, fill, line, point, raster } = ids(layer.id);
  hideLayer(map, layer.id);
  if (!layer.visible) return;
  if (layer.raster) {
    if (layer.raster.auth) AUTH.set(prefixOf(layer.raster.tiles), layer.raster.auth);
    // WMS: größere Bilder, weniger Anfragen
    const wms = layer.raster.tiles.includes('{bbox-epsg-3857}');
    const { minzoom, maxzoom } = layer.raster;
    map.addSource(src, {
      type: 'raster', tiles: [layer.raster.tiles], tileSize: wms ? 512 : 256, attribution: layer.raster.attribution || undefined,
      ...(maxzoom != null ? { maxzoom } : {}),
    });
    map.addLayer({
      id: raster, type: 'raster', source: src, paint: { 'raster-opacity': layer.opacity ?? 0.7 },
      ...(minzoom != null ? { minzoom } : {}),
    }, before);
    return;
  }
  if (layer.overlay) {
    const { tiles, attribution } = layer.overlay;
    map.addSource(under, { type: 'raster', tiles: [tiles.replace('{-y}', '{y}')], scheme: tiles.includes('{-y}') ? 'tms' : 'xyz', tileSize: tiles.includes('{bbox-epsg-3857}') ? 512 : 256, attribution: attribution ? esc(attribution) : undefined });
    map.addLayer({ id: under, type: 'raster', source: under, paint: { 'raster-opacity': 0.7 * (layer.opacity ?? 1) } }, before);
  }
  const [color, byValue] = colorExpr(layer);
  const o = layer.opacity ?? 1;
  map.addSource(src, { type: 'geojson', data: layer.data, promoteId: undefined, ...(layer.attribution ? { attribution: esc(layer.attribution) } : {}) });
  const geom = (types) => ['in', ['geometry-type'], ['literal', types]];
  map.addLayer({ id: fill, type: 'fill', source: src, filter: geom(['Polygon', 'MultiPolygon']),
    paint: { 'fill-color': color, 'fill-opacity': 0.35 * o } }, before);
  map.addLayer({ id: line, type: 'line', source: src, filter: geom(['LineString', 'MultiLineString', 'Polygon', 'MultiPolygon']),
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': color, 'line-opacity': o, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.5, 16, 4] } }, before);
  if (layer.styled && !byValue) {
    map.addLayer({ id: point, type: 'symbol', source: src, filter: geom(['Point']),
      layout: {
        'icon-image': ['concat', 'own:', ['get', 'icon'], ':', ['get', 'color']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.55, 15, 0.9],
        'text-field': ['step', ['zoom'], '', 14, ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.1], 'text-optional': true, 'text-max-width': 9,
      },
      paint: { 'icon-opacity': o, 'text-opacity': o, 'text-color': '#1c1f24', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } }, before);
    return;
  }
  map.addLayer({ id: point, type: 'circle', source: src, filter: geom(['Point', 'MultiPoint']),
    paint: {
      'circle-color': color,
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 3.5, 14, 7, 18, 10],
      'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5,
      'circle-opacity': o, 'circle-stroke-opacity': o,
    } }, before);
}

/** Adress-Anfang einer Kachel-Vorlage – bis zum ersten Platzhalter oder Parameter */
const prefixOf = (tiles) => tiles.split(/[{?]/)[0];

/** Benutzer + Passwort → Wert für „Authorization“ */
export const basicAuth = (user, pass) => `Basic ${btoa(unescape(encodeURIComponent(`${user}:${pass}`)))}`;

export function hideLayer(map, id) {
  const { src, under, fill, line, point, raster } = ids(id);
  for (const l of [under, fill, line, point, raster]) if (map.getLayer(l)) map.removeLayer(l);
  for (const s of [src, under]) if (map.getSource(s)) map.removeSource(s);
}

/** Alle Kartenebenen einer eigenen Ebene – für Klicks. */
export const mapLayerIds = (id) => { const x = ids(id); return [x.point, x.line, x.fill]; };

/** Eigenschaften eines Objekts als Tabelle. */
export function propertyTable(props = {}) {
  const rows = Object.entries(props).filter(([, v]) => v !== null && v !== '' && typeof v !== 'object');
  if (!rows.length) return `<p class="muted">${t('layers.object.no_properties')}</p>`;
  return `<table class="prop-table">${rows.map(([k, v]) => {
    const val = typeof v === 'number' ? v.toLocaleString(locale, { maximumFractionDigits: 4 }) : String(v);
    const link = /^https?:\/\//.test(val) ? `<a href="${esc(val)}" target="_blank" rel="noopener">${esc(val)}</a>` : esc(val);
    return `<tr><th>${esc(k)}</th><td>${link}</td></tr>`;
  }).join('')}</table>`;
}

/** Text mit anklickbaren Adressen (auch ohne https davor: „kita-linde.de/preise“) */
export const linked = (text) => esc(text).replace(/(^|[\s(])((?:https?:\/\/|www\.)[^\s<]+|[a-z0-9][a-z0-9.-]*\.(?:de|com|org|net|eu|at|ch|info|dk|no|se|pl|fr|app|io)(?:\/[^\s<]*)?)(?=$|[\s)])/gi, (all, before, u) => {
  const end = u.match(/[.,;:!?]+$/)?.[0] ?? '', url = u.slice(0, u.length - end.length);
  return `${before}<a href="${/^https?:/i.test(url) ? url : `https://${url}`}" target="_blank" rel="noopener nofollow">${url}</a>${end}`;
});

/** Angetipptes Objekt einer eigenen Karte: Text, Knopf mit dem Link, weitere Werte (Name steht im Titel) */
export function styledInfo({ text, url, url_text: label, name, icon, color, ...rest }) {
  return `${text ? `<p class="own-text">${linked(text)}</p>` : ''}
    ${/^https?:\/\//.test(url ?? '') ? `<a class="button primary own-link" href="${esc(url)}" target="_blank" rel="noopener nofollow"><span class="msr">open_in_new</span> ${esc(label || new URL(url).hostname.replace(/^www\./, ''))}</a>` : ''}
    ${Object.keys(rest).length ? propertyTable(rest) : ''}`;
}
