/**
 * Eigene Karten: Punkte, Linien und Flächen mit Name, Text, Symbol und Farbe – ein Standplan, Messpunkte, ein
 * Vereinsfest. Gespeichert als eigene Ebene (map/layers.js, `styled: true`, dazu `note`), die Objekte sind GeoJSON;
 * name, text, url, url_text (Aufschrift des Knopfs), icon und color stehen in den Eigenschaften, alles andere (Messwerte …) bleibt daneben erhalten.
 * `overlay` ({ tiles, attribution }): Kartenbilder darunter, Kacheln oder WMS. `colorBy`: nach Messwert einfärben.
 *
 * Teilen:
 *   packMap / unpackMap    alles im Link: karte.html#k=…
 *   fetchMap(url)          Datei bei GitHub, in einer Cloud oder auf einer Webseite: karte.html?von=… – `source.live`:
 *                          WMap holt sie beim Öffnen neu (refreshLive)
 *   fetchShared(teil)      über den WMap-Server (data/map-share.js): karte.html#z=… und #m=…
 *   toGeoJson / toKml      Datei
 * Lesen: GeoJSON, KML/KMZ (Google My Maps, Google Earth), CSV mit Spalten für Breite und Länge.
 *
 * Was von außen kommt, geht durch styled(): Farben nur #rrggbb, Symbole nur a–z, Text gekürzt. Angezeigt wird es
 * überall mit esc().
 */
import { layers, newLayer, bboxOf } from '../map/layers.js';
import { getFile } from '../services/fetch.js';
import { openShare, isGone } from './map-share.js';
import { toGeoJson, shareable } from './map-file.js';
import { packJson, unpackJson } from './store.js';
import { encodePolyline, decodePolyline } from '../core/geo.js';
import { t } from '../core/i18n.js';

export const MAP_COLORS = ['#e8590c', '#e03131', '#c2255c', '#7048e8', '#1a73e8', '#0c8599', '#2f9e44', '#f08c00', '#6d4c41', '#495057'];
export const MAP_ICONS = ['location_on', 'storefront', 'checkroom', 'toys', 'menu_book', 'chair', 'restaurant', 'local_cafe', 'local_bar', 'wc', 'local_parking', 'info',
  'flag', 'star', 'home', 'groups', 'music_note', 'child_care', 'medical_services', 'science', 'water_drop', 'landscape', 'forest', 'photo_camera', 'warning', 'bolt'];
const MAX_ITEMS = 5000, MAX_BYTES = 12e6;
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, max);
const hex = (v) => { const s = String(v ?? '').trim().toLowerCase(); return /^#[0-9a-f]{6}$/.test(s) ? s : /^#[0-9a-f]{3}$/.test(s) ? `#${[...s.slice(1)].map((c) => c + c).join('')}` : ''; };
const icon = (v) => (/^[a-z][a-z0-9_]{1,39}$/.test(v ?? '') ? v : '');

const NAMES = ['name', 'Name', 'title', 'Title', 'bezeichnung', 'Bezeichnung'];
const TEXTS = ['text', 'description', 'Description', 'desc', 'beschreibung', 'Beschreibung', 'cmt'];
const LINKS = ['url', 'link', 'website', 'URL', 'Link'];
const web = (v) => (/^https?:\/\/[^\s"'<>]{3,1000}$/i.test(String(v ?? '').trim()) ? String(v).trim() : '');
const LOOKS = ['icon', 'color', 'marker-symbol', 'marker-color', 'marker-size', 'stroke', 'fill', 'stroke-width', 'stroke-opacity', 'fill-opacity'];
const first = (p, keys) => keys.find((k) => p[k] !== undefined && p[k] !== null && p[k] !== '' && typeof p[k] !== 'object');

/** Eigenschaften in die gemeinsame Form bringen; auch simplestyle (GitHub, geojson.io: marker-color, title …) */
function styled(f) {
  const p = f.properties ?? {}, n = first(p, NAMES), d = first(p, TEXTS), u = LINKS.find((k) => web(p[k]));
  const rest = Object.fromEntries(Object.entries(p).filter(([k, v]) => k !== n && k !== d && k !== u && k !== 'url_text' && !LOOKS.includes(k) && v !== null && v !== '' && typeof v !== 'object').slice(0, 60)
    .map(([k, v]) => [k.slice(0, 60), typeof v === 'string' ? text(v, 1000) : v]));
  return { type: 'Feature', geometry: f.geometry, properties: { ...rest, name: text(n && p[n], 120), text: text(d && p[d], 2000), url: u ? web(p[u]) : '', ...(u && p.url_text ? { url_text: text(p.url_text, 40) } : {}),
    icon: icon(p.icon) || icon(p['marker-symbol']) || 'location_on', color: hex(p.color) || hex(p['marker-color']) || hex(p.stroke) || hex(p.fill) || MAP_COLORS[0] } };
}
/** Was außer Name, Text und Aussehen noch dabei ist */
export const extraProps = (p) => Object.fromEntries(Object.entries(p).filter(([k]) => !['name', 'text', 'url', 'url_text', 'icon', 'color'].includes(k)));

/** Kartenbilder darunter: https-Kacheln {z}/{x}/{y} oder WMS mit {bbox-epsg-3857} → { tiles, attribution } oder null */
export function cleanOverlay(o) {
  const tiles = String(o?.tiles ?? '').trim();
  if (!/^https:\/\/[^\s"'<>]{8,1500}$/.test(tiles) || !(/\{z\}/.test(tiles) && /\{x\}/.test(tiles) && /\{-?y\}/.test(tiles)) && !tiles.includes('{bbox-epsg-3857}')) return null;
  return { tiles, attribution: text(o.attribution, 200).replace(/[<>]/g, '') };
}

/** FeatureCollection → Ebene */
export function mapLayer(fc, { name, note = '', source = { kind: 'own' }, overlay = null, colorBy = null }) {
  const simple = [];
  for (const f of fc.features ?? []) {
    const g = f?.geometry;
    // Sammelgeometrien aufteilen: Jeder Punkt ist einzeln antippbar
    const parts = g?.type === 'GeometryCollection' ? g.geometries : g?.type?.startsWith('Multi') ? g.coordinates.map((c) => ({ type: g.type.slice(5), coordinates: c })) : [g];
    for (const geometry of parts) if (['Point', 'LineString', 'Polygon'].includes(geometry?.type) && simple.length < MAX_ITEMS) simple.push(styled({ geometry, properties: f.properties }));
  }
  const under = cleanOverlay(overlay), title = text(name, 120) || t('own_map.default_name');
  const l = !simple.length && under ? { ...emptyMap(title), source } : newLayer(JSON.stringify({ type: 'FeatureCollection', features: simple }), { name: title, source });
  return { ...l, styled: true, note: text(note, 500), ...(under ? { overlay: under } : {}), ...(typeof colorBy === 'string' ? { colorBy: colorBy.slice(0, 60) } : {}) };
}
export const emptyMap = (name, note = '') => ({ id: `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name, note: text(note, 500), source: { kind: 'own' }, created: Date.now(),
  data: { type: 'FeatureCollection', features: [] }, color: MAP_COLORS[0], colorBy: null, onMain: true, visible: true, count: 0, bbox: null, styled: true });
export function touchMap(l) {
  l.count = l.data.features.length;
  l.bbox = l.count ? bboxOf(l.data).map((v) => +v.toFixed(6)) : null;
  return l;
}

/* ── Im Link ──────────────────────────────────────────────────────────────── */

const KIND = ['Point', 'LineString', 'Polygon'];
const line = (g) => (g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates : g.coordinates[0]);
export function packMap(l) {
  return packJson({ n: l.name, t: l.note || undefined, r: l.overlay ? [l.overlay.tiles, l.overlay.attribution] : undefined, b: l.colorBy || undefined, i: l.data.features.map(({ geometry: g, properties: p }) => {
    const c = MAP_COLORS.indexOf(p.color), s = MAP_ICONS.indexOf(p.icon), more = { ...extraProps(p), ...(p.url_text ? { url_text: p.url_text } : {}) };
    const row = [KIND.indexOf(g.type), encodePolyline(line(g), 5), p.name, p.text, s < 0 ? p.icon : s, c < 0 ? p.color : c, p.url, more];
    if (!Object.keys(more).length) { row.pop(); if (!p.url) row.pop(); }
    return row;
  }) });
}
/** Woran WMap denselben Link wiedererkennt */
function shortHash(code) { let h = 0x811c9dc5, g = 5381; for (let i = 0; i < code.length; i += 1) { h = Math.imul(h ^ code.charCodeAt(i), 0x01000193); g = Math.imul(g, 33) ^ code.charCodeAt(i); } return `${(h >>> 0).toString(36)}${(g >>> 0).toString(36)}`; }
export async function unpackMap(code) {
  const o = await unpackJson(code);
  const features = (Array.isArray(o?.i) ? o.i : []).slice(0, MAX_ITEMS).map(([k, pts, name, txt, s, c, url, more]) => {
    const at = decodePolyline(String(pts), 5);
    return { geometry: { type: KIND[k], coordinates: k === 0 ? at[0] : k === 1 ? at : [at] }, properties: { ...(more && typeof more === 'object' ? more : {}), name, text: txt, url, icon: MAP_ICONS[s] ?? s, color: MAP_COLORS[c] ?? c } };
  });
  return mapLayer({ features }, { name: o.n, note: o.t, source: { kind: 'link', code: shortHash(code) }, overlay: { tiles: o.r?.[0], attribution: o.r?.[1] }, colorBy: o.b });
}

/* ── Dateien lesen ────────────────────────────────────────────────────────── */

function parseKml(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error(t('own_map.error.unreadable'));
  const kids = (el, tag) => [...el.getElementsByTagNameNS('*', tag)];
  const val = (el, tag) => [...el.children].find((x) => x.localName === tag)?.textContent.trim() ?? '';
  const plain = (s) => new DOMParser().parseFromString(s.replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent.trim();
  // KML-Farben: aabbggrr
  const color = (s) => (/^[0-9a-f]{8}$/i.test(s) ? `#${s.slice(6, 8)}${s.slice(4, 6)}${s.slice(2, 4)}` : '');
  const styles = new Map();
  for (const s of kids(doc, 'Style')) if (s.id) styles.set(`#${s.id}`, ['IconStyle', 'LineStyle', 'PolyStyle'].map((k) => color(kids(s, k)[0] ? val(kids(s, k)[0], 'color') : '')).find((c) => c && c !== '#ffffff') ?? '');
  for (const m of kids(doc, 'StyleMap')) if (m.id) styles.set(`#${m.id}`, styles.get(val(kids(m, 'Pair')[0] ?? m, 'styleUrl')) ?? '');
  const coords = (el) => (kids(el, 'coordinates')[0]?.textContent ?? '').trim().split(/\s+/).map((c) => c.split(',').slice(0, 2).map(Number)).filter((c) => c.length === 2 && c.every(Number.isFinite));
  const features = [];
  for (const p of kids(doc, 'Placemark')) {
    const data = Object.fromEntries([...kids(p, 'Data').map((d) => [d.getAttribute('name') ?? '', val(d, 'value')]), ...kids(p, 'SimpleData').map((d) => [d.getAttribute('name') ?? '', d.textContent.trim()])].filter(([k, v]) => k && v));
    const url = val(p, 'styleUrl');
    // Google My Maps: #icon-1899-0288D1 – die Farbe steht im Namen des Stils
    const properties = { ...data, name: val(p, 'name'), text: plain(val(p, 'description')), color: styles.get(url) || (url.match(/-([0-9A-F]{6})\b/)?.[1] ? `#${url.match(/-([0-9A-F]{6})\b/)[1]}` : '') };
    for (const g of kids(p, 'Point')) { const c = coords(g); if (c.length) features.push({ geometry: { type: 'Point', coordinates: c[0] }, properties }); }
    for (const g of kids(p, 'LineString')) { const c = coords(g); if (c.length > 1) features.push({ geometry: { type: 'LineString', coordinates: c }, properties }); }
    for (const g of kids(p, 'Polygon')) { const c = coords(kids(g, 'outerBoundaryIs')[0] ?? g); if (c.length > 3) features.push({ geometry: { type: 'Polygon', coordinates: [c] }, properties }); }
  }
  const root = kids(doc, 'Document')[0] ?? doc.documentElement;
  return { fc: { features }, name: val(root, 'name'), note: plain(val(root, 'description')) };
}

/** KMZ ist ein ZIP: die erste .kml darin */
async function kmlFromZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error(t('own_map.error.unreadable'));
  let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0 && at + 46 <= bytes.length; i -= 1) {
    const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), n = v.getUint16(at + 28, true), head = v.getUint32(at + 42, true);
    if (/\.kml$/i.test(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + n)))) {
      const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true);
      const data = bytes.subarray(from, from + size);
      return new TextDecoder().decode(how === 0 ? data : await inflate(data));
    }
    at += 46 + n + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw new Error(t('own_map.error.unreadable'));
}
/** Entpacken mit Obergrenze: Eine kleine Datei kann sonst riesig werden */
async function inflate(data) {
  const r = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts = [];
  for (let n = 0; ;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > MAX_BYTES * 4) { r.cancel(); throw new Error(t('own_map.error.too_big')); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

function parseCsv(raw) {
  const s = raw.replace(/^\ufeff/, ''), head = s.slice(0, s.search(/\r?\n/) >>> 0);
  const sep = [';', '\t', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quoted) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i += 1; } else if (c === '"') quoted = false; else cell += c; } else if (c === '"') quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; } else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); } else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  const cols = rows.shift().map((x) => x.trim());
  const find = (re) => cols.findIndex((x) => re.test(x));
  const lat = find(/^(lat|latitude|breite|breitengrad|geo_?lat|y)$/i), lon = find(/^(lon|lng|long|longitude|l(ä|ae)nge|l(ä|ae)ngengrad|geo_?lon|x)$/i);
  if (lat < 0 || lon < 0) throw new Error(t('own_map.error.csv'));
  const num = (v) => (/^\s*-?\d+([.,]\d+)?\s*$/.test(v ?? '') ? Number(v.replace(',', '.')) : NaN);
  return { fc: { features: rows.filter((r) => Number.isFinite(num(r[lat])) && Number.isFinite(num(r[lon]))).map((r) => ({
    geometry: { type: 'Point', coordinates: [num(r[lon]), num(r[lat])] },
    properties: Object.fromEntries(cols.map((c, i) => [c, r[i]?.trim()]).filter(([c, v], i) => c && v && i !== lat && i !== lon)),
  })) } };
}

/** Bytes einer Datei → Ebene */
export async function readMap(bytes, { file = '', source } = {}) {
  if (bytes.length > MAX_BYTES) throw new Error(t('own_map.error.too_big'));
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const s = zip ? await kmlFromZip(bytes) : new TextDecoder().decode(bytes);
  const start = s.replace(/^\ufeff/, '').trimStart();
  let got;
  if (/^</.test(start)) got = parseKml(s);
  else if (/^[{[]/.test(start)) {
    let o;
    try { o = JSON.parse(start); } catch { throw new Error(t('own_map.error.unreadable')); }
    got = { fc: o.type === 'FeatureCollection' ? o : { features: o.type === 'Feature' ? [o] : [{ geometry: o, properties: {} }] }, name: o.name, note: o.description, overlay: o.overlay, colorBy: o.colorBy };
  } else got = parseCsv(s);
  const fallback = decodeURIComponent(file.split(/[?#]/)[0].split('/').pop() || '').replace(/\.(geo)?json$|\.km[lz]$|\.csv$/i, '');
  return mapLayer(got.fc, { name: got.name || fallback, note: got.note, source, overlay: got.overlay, colorBy: got.colorBy });
}

/* ── Von einer Adresse ────────────────────────────────────────────────────── */

export async function fetchMap(url, { signal } = {}) {
  const got = await getFile(url, { signal });
  return readMap(got.bytes, { file: got.url, source: { kind: 'url', url: got.url, live: true, checked: Date.now() } });
}
/** `s`: { kind, id, key } aus dem Link */
export async function fetchShared(s, { signal, check } = {}) {
  const source = { kind: 'share', share: { kind: s.kind, id: s.id, key: s.key }, live: true, checked: Date.now() };
  const got = await openShare(s, { signal, check });
  if (got.bytes) return readMap(got.bytes, { source: { ...source, ...(got.expires ? { expires: got.expires } : {}) } });
  const l = await unpackMap(got.code);
  return { ...l, source: { ...source, expires: got.expires } };
}
const again = (l, opts) => (l.source.kind === 'share' ? fetchShared(l.source.share, opts) : fetchMap(l.source.url, opts));

/** Geteilte Karte, die schon hier liegt: dieselbe Quelle */
export async function sameSource(source) {
  const id = (s) => (s?.kind === 'share' ? s.share.id : s?.kind === 'url' ? s.url : s?.kind === 'link' ? s.code : null), want = id(source);
  return want ? (await layers.all().catch(() => [])).find((l) => l.styled && id(l.source) === want) ?? null : null;
}
/** Von anderen (Link, Adresse), nicht selbst angelegt */
export const isShared = (l) => !!l.styled && ['link', 'url', 'share'].includes(l.source?.kind);
/** Neue Fassung in die Ebene übernehmen, was der Nutzer eingestellt hat, bleibt */
export function renewed(cur, now) {
  const same = JSON.stringify(cur.data) === JSON.stringify(now.data) && cur.note === now.note && JSON.stringify(cur.overlay) === JSON.stringify(now.overlay);
  const { gone, ...source } = cur.source;
  return [{ ...cur, data: now.data, count: now.count, bbox: now.bbox, note: now.note, overlay: now.overlay, source: { ...source, ...(now.source.expires ? { expires: now.source.expires } : {}), checked: Date.now(), ...(same ? {} : { changed: Date.now() }) } }, !same];
}

const LIVE_MS = 10 * 60000;
/** Geteilte Karten auf der Hauptkarte neu holen → true, wenn sich etwas geändert hat. Ohne Netz oder abgelaufen bleibt die alte */
export async function refreshLive() {
  let changed = false;
  const due = (await layers.all().catch(() => [])).filter((l) => l.source?.live && l.onMain && l.visible && !l.source.gone && Date.now() - (l.source.checked ?? 0) > LIVE_MS);
  await Promise.all(due.map(async (l) => {
    let now = null, gone = false;
    try { now = await again(l, { signal: AbortSignal.timeout(20000) }); } catch (err) { gone = isGone(err); }
    // Inzwischen gelöscht oder umgeschaltet? Vom jetzigen Stand ausgehen
    const cur = await layers.get(l.id);
    if (!cur || (!now && !gone)) return;
    if (gone) { await layers.put({ ...cur, source: { ...cur.source, gone: Date.now() } }); return; }
    const [next, news] = renewed(cur, now);
    changed ||= news;
    await layers.put(next);
  }));
  return changed;
}

export { toGeoJson, shareable };

/* ── Als Datei ────────────────────────────────────────────────────────────── */

const x = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function toKml(l) {
  const bgr = (c) => `ff${c.slice(5, 7)}${c.slice(3, 5)}${c.slice(1, 3)}`, at = (cs) => cs.map((c) => `${c[0]},${c[1]}`).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(l.name)}</name>${l.note ? `<description>${x(l.note)}</description>` : ''}
${[...new Set(l.data.features.map((f) => f.properties.color))].map((c) => `<Style id="c${c.slice(1)}"><IconStyle><color>${bgr(c)}</color></IconStyle><LineStyle><color>${bgr(c)}</color><width>4</width></LineStyle><PolyStyle><color>55${bgr(c).slice(2)}</color></PolyStyle></Style>`).join('\n')}
${l.data.features.map(({ geometry: g, properties: p }) => `<Placemark><name>${x(p.name)}</name>${p.text ? `<description>${x(p.text)}</description>` : ''}<styleUrl>#c${p.color.slice(1)}</styleUrl>${`<ExtendedData>${Object.entries({ ...(p.url ? { url: p.url } : {}), ...(p.url_text ? { url_text: p.url_text } : {}), icon: p.icon, ...extraProps(p) }).map(([k, v]) => `<Data name="${x(k)}"><value>${x(v)}</value></Data>`).join('')}</ExtendedData>`}${g.type === 'Point' ? `<Point><coordinates>${at([g.coordinates])}</coordinates></Point>`
    : g.type === 'LineString' ? `<LineString><coordinates>${at(g.coordinates)}</coordinates></LineString>` : `<Polygon><outerBoundaryIs><LinearRing><coordinates>${at(g.coordinates[0])}</coordinates></LinearRing></outerBoundaryIs></Polygon>`}</Placemark>`).join('\n')}
</Document></kml>
`;
}
