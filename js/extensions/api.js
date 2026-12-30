/**
 * Was Erweiterungen dürfen: Jede Bitte aus dem Kasten (js/extensions/box.js) kommt hier an. Nichts wird geglaubt –
 * Namen, Zahlen und Ebenen werden geprüft, Text wird nie als HTML gezeigt, und Touren gibt es nur mit Zustimmung.
 *
 *   const host = createHost({ ext, map, page: 'map' | 'tours', addMenu, openTour });
 *   const box = await openBox({ …, onCall: host.call }); host.use(box); … host.close();
 *
 * Kein Umweg ins Internet: Eine Erweiterung mit Touren bekommt weder fremde Kacheln noch Bilder, ihre Links sind
 * kein Link, und die Karte bewegt sie nicht (sonst läse eine zweite Erweiterung mit Internet den Ausschnitt mit).
 * Auf der Seite „Meine Touren“ bekommt eine Erweiterung mit Internet keine Karte: Der Ausschnitt verriete die Tour.
 */
import { added, removed } from './on-map.js';
import { store } from '../data/db.js';
import { tracks, trackCoords, trackGeometry, elapsed } from '../data/tracks.js';
import { sportOf, shownOnMap, withShown } from '../data/track-look.js';
import { tours, coordsOf } from '../data/store.js';
import { ask, toast } from '../ui/dialogs.js';
import { geo } from '../core/native.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { extensions } from '../map/extensions.js';
import { rightsOf, symbol } from './rights.js';

const kv = store('kv');
const DATA = (id) => `extdata:${id}`;
const MAX_DATA = 10e6, MAX_LAYERS = 100;
/** Was sich eine Erweiterung gemerkt hat, wegwerfen */
export const forget = (id) => kv.remove(DATA(id)).catch(() => {});

const str = (v, max) => String(v ?? '').slice(0, max);
const fail = (key, vars) => { throw new Error(t(`extensions.error.${key}`, vars)); };

/* ── Ebenen ───────────────────────────────────────────────────────────────── */

const TYPES = { fill: 1, line: 1, circle: 1, symbol: 1, heatmap: 1, 'fill-extrusion': 1 };
const isId = (v) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
const zoom = (v) => (Number.isFinite(v) ? Math.min(24, Math.max(0, v)) : undefined);
/** Nur einfache Werte und Ausdrücke; nichts, wofür die Karte etwas nachladen müsste (Bilder, Schriften) */
const paintOf = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? JSON.parse(JSON.stringify(o)) : {}).filter(([k]) => /^[a-z-]{1,60}$/.test(k) && !/pattern|image|font|sprite/.test(k)));

/** Beschreibung einer Ebene → { source, layers } für MapLibre */
function layerSpec(id, o, hosts) {
  if (o.tiles) {
    const tiles = [o.tiles].flat().slice(0, 4).map(String);
    if (!tiles.every((u) => { try { const x = new URL(u); return x.protocol === 'https:' && hosts.includes(x.hostname) && !x.port; } catch { return false; } })) fail('tiles');
    return {
      source: { type: 'raster', tiles, tileSize: [256, 512].includes(o.tileSize) ? o.tileSize : 256, attribution: esc(str(o.attribution, 200)), minzoom: zoom(o.minzoom) ?? 0, maxzoom: zoom(o.maxzoom) ?? 19 },
      layers: [{ id, type: 'raster', source: id, paint: { 'raster-opacity': Math.min(1, Math.max(0, Number(o.opacity ?? 0.8))) } }],
    };
  }
  const data = o.geojson;
  if (!data || typeof data !== 'object' || !/^(Feature|FeatureCollection)$/.test(data.type)) fail('geojson');
  const source = { type: 'geojson', data: JSON.parse(JSON.stringify(data)), attribution: esc(str(o.attribution, 200)) };
  const range = { ...(zoom(o.minzoom) !== undefined ? { minzoom: zoom(o.minzoom) } : {}), ...(zoom(o.maxzoom) !== undefined ? { maxzoom: zoom(o.maxzoom) } : {}) };
  if (o.type !== undefined) {
    if (!Object.hasOwn(TYPES, String(o.type))) fail('type', { type: str(o.type, 20) });
    const layout = paintOf(o.layout);
    if (o.type === 'symbol') layout['text-font'] = ['Noto Sans Bold'];
    return { source, layers: [{ id, type: o.type, source: id, ...range, layout, paint: paintOf(o.paint), ...(Array.isArray(o.filter) ? { filter: JSON.parse(JSON.stringify(o.filter)) } : {}) }] };
  }
  // Ohne Art: Flächen, Linien und Punkte in einer Farbe
  const color = /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#1a73e8';
  const only = (g) => ['match', ['geometry-type'], [g, `Multi${g}`], true, false];
  return {
    source,
    layers: [
      { id: `${id}-fill`, type: 'fill', source: id, ...range, filter: only('Polygon'), paint: { 'fill-color': color, 'fill-opacity': 0.3 } },
      { id: `${id}-line`, type: 'line', source: id, ...range, filter: ['!', only('Point')], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': color, 'line-width': 3 } },
      { id: `${id}-dot`, type: 'circle', source: id, ...range, filter: only('Point'), paint: { 'circle-color': color, 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } },
    ],
  };
}
const appLayer = (map) => map.getStyle().layers.find((l) => /^(route|hl-|highlight|reach|traffic|poi-dot|wege|weg-)/.test(l.id))?.id;

/** Ebenen, deren Erweiterung Klicks bekommt: ID auf der Karte → Funktion */
const clickers = new Map();
/** Klick auf die Karte: Hat er eine Erweiterung getroffen? (js/app/map-clicks.js) */
export function extensionClick(map, e) {
  const ids = [...clickers.keys()].filter((id) => map.getLayer(id));
  const f = ids.length ? map.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: ids })[0] : null;
  if (!f) return false;
  clickers.get(f.layer.id)({ point: e.lngLat.toArray(), properties: { ...f.properties } });
  return true;
}

/* ── Touren ───────────────────────────────────────────────────────────────── */

const recorded = (x) => ({ id: x.id, name: x.name ?? '', start: x.start, end: x.end, length: Math.round(x.length ?? 0), duration: Math.round(elapsed(x) || 0), moving: Math.round(x.moving ?? 0),
  sport: sportOf(x), tags: [...(x.tags ?? [])], hidden: !shownOnMap(x) });
const plan = (x) => ({ id: x.id, name: x.name ?? '', description: x.description ?? '', updated: x.updated ?? null, length: Math.round(x.stats?.length ?? 0),
  duration: Math.round(x.stats?.time ?? 0), ascent: Math.round(x.stats?.ascent ?? 0), descent: Math.round(x.stats?.descent ?? 0), profile: x.profile ?? null });

/* ── Alles zusammen ───────────────────────────────────────────────────────── */

export function createHost({ ext, map = null, page = 'map', addMenu = null, openTour = null }) {
  const rights = rightsOf(ext);
  const own = new Map();             // Ebenen dieser Erweiterung: ID → { source, layers, clicks }
  const mapId = (id) => `ext-${ext.id}-${id}`;
  let box = null, asking = false, watching = false, toasts = 0;

  const needMap = () => { if (!map || (page === 'tours' && rights.internet.length)) fail('no_map'); };
  const needTours = () => { if (!rights.tours) fail('no_tours'); };
  const find = async (id) => {
    needTours();
    const a = (await tracks.all()).find((x) => x.id === id);
    if (a) return { a };
    const b = tours.get(String(id));
    return b ? { b } : fail('no_tour');
  };
  /** Rückfragen von WMap: immer nur eine, mit dem Namen der Erweiterung */
  const question = async (opts) => {
    if (asking) fail('busy');
    asking = true;
    try { return await ask({ ...opts, buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: opts.yes, primary: true }] }) === 'yes'; } finally { asking = false; }
  };
  const view = () => { const b = map.getBounds(); return { center: map.getCenter().toArray(), zoom: map.getZoom(), bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] }; };
  const moved = () => box?.event('move', view());
  const draw = (id) => {
    const x = own.get(id);
    if (map.getSource(mapId(id))) return;
    map.addSource(mapId(id), x.source);
    for (const l of x.layers) {
      map.addLayer(l, appLayer(map));
      if (!map.getLayer(l.id)) { undraw(id); own.delete(id); fail('layer'); }
      if (x.clicks) clickers.set(l.id, (d) => box?.event(`click-${id}`, d));
    }
    added(ext, map, mapId(id), x);
  };
  const undraw = (id) => {
    removed(ext, mapId(id));
    for (const l of own.get(id)?.layers ?? []) { clickers.delete(l.id); if (map.getLayer(l.id)) map.removeLayer(l.id); }
    if (map.getSource(mapId(id))) map.removeSource(mapId(id));
  };
  // Anderer Kartenstil: Ebenen wieder drauf
  const again = () => { for (const id of own.keys()) { try { draw(id); } catch { /* bleibt weg */ } } };
  map?.on('style.load', again);

  const calls = {
    toast(msg) { if (++toasts <= 20) toast(`${ext.name}: ${str(msg, 200)}`); },
    async showInfo(o) {
      if (asking) fail('busy');
      asking = true;
      const rows = Object.entries(o?.rows && typeof o.rows === 'object' ? o.rows : {}).slice(0, 40).filter(([, v]) => typeof v !== 'object');
      try {
        await ask({ icon: 'extension', title: str(o?.title, 120) || ext.name, html: `<p class="muted">${esc(t('extensions.by', { name: ext.name }))}</p>${o?.text ? `<p>${esc(str(o.text, 2000))}</p>` : ''}${
          rows.length ? `<table class="prop-table">${rows.map(([k, v]) => `<tr><th>${esc(str(k, 80))}</th><td>${esc(str(v, 400))}</td></tr>`).join('')}</table>` : ''}`,
        buttons: [{ value: 'ok', label: t('common.close'), primary: true }] });
      } finally { asking = false; }
    },
    addMenuItem(icon, label, key) { addMenu?.(symbol(icon), esc(str(label, 40)) || esc(ext.name), () => box?.event(`menu-${Number(key)}`)); },
    addLayer(o) {
      needMap();
      if (!isId(o?.id)) fail('layer_id');
      if (!own.has(o.id) && own.size >= MAX_LAYERS) fail('too_many');
      // Ohne Quellenangabe nur aus dem eigenen Ordner; sonst gilt die der Ebene oder die der Erweiterung
      const credit = str(o.attribution, 200).trim() || str(ext.attribution, 200).trim();
      if (!credit && !ext.folder) fail('attribution');
      const spec = layerSpec(mapId(o.id), { ...o, attribution: credit }, rights.internet);
      undraw(o.id);
      own.set(o.id, { ...spec, credit, clicks: o.clicks === true });
      try { draw(o.id); } catch (err) { undraw(o.id); own.delete(o.id); throw err; }
    },
    removeLayer(id) { needMap(); if (own.has(id)) { undraw(id); own.delete(id); } },
    getView() { needMap(); return view(); },
    watchMove() { needMap(); if (!watching) { watching = true; map.on('moveend', moved); } },
    flyTo(o) {
      needMap();
      if (rights.tours) fail('no_fly');
      const c = o?.center;
      if (!Array.isArray(c) || !c.slice(0, 2).every(Number.isFinite) || Math.abs(c[1]) > 90) fail('point');
      map.flyTo({ center: [c[0], c[1]], ...(Number.isFinite(o.zoom) ? { zoom: zoom(o.zoom) } : {}) });
    },
    async getPosition() {
      if (!ext.position) {
        if (!await question({ icon: 'my_location', title: t('extensions.position.title', { name: ext.name }), yes: t('extensions.position.yes'),
          text: rights.internet.length ? t('extensions.position.internet', { hosts: rights.internet.join(', ') }) : t('extensions.position.text') })) fail('denied');
        ext.position = true;
        await extensions.patch(ext.id, { position: true });
      }
      const p = await new Promise((ok, no) => geo.once(ok, () => no(new Error(t('map.locate.unavailable'))), { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }));
      return { point: [p.coords.longitude, p.coords.latitude], accuracy: p.coords.accuracy };
    },
    async storageGet(k) { return (await kv.get(DATA(ext.id)))?.data?.[str(k, 80)] ?? null; },
    async storageSet(k, v) {
      const data = { ...(await kv.get(DATA(ext.id)))?.data };
      if (v === null || v === undefined) delete data[str(k, 80)]; else data[str(k, 80)] = JSON.parse(JSON.stringify(v));
      if (JSON.stringify(data).length > MAX_DATA) fail('storage');
      await kv.put({ id: DATA(ext.id), data });
    },
    async getTours() { needTours(); return (await tracks.all()).map(recorded); },
    async getPlannedTours() { needTours(); return tours.all().map(plan); },
    async getTour(id) {
      const { a, b } = await find(id);
      if (b) return { ...plan(b), coordinates: coordsOf(b.shape) };
      const full = await tracks.full(a).catch(() => null) ?? a;
      return { ...recorded(a), coordinates: trackCoords(full), geometry: trackGeometry(full), times: full.times ?? null };
    },
    async renameTour(id, name) {
      const { a, b } = await find(id);
      const n = str(name, 120).trim();
      if (!n) fail('name');
      if (a) await tracks.put({ ...a, name: n, nameAuto: n, updated: Date.now() }); else tours.save({ ...b, name: n });
    },
    async hideTour(id, hidden) {
      const { a } = await find(id);
      if (!a) fail('only_recorded');
      await tracks.put({ ...withShown(a, hidden === false), updated: Date.now() });
    },
    async deleteTour(id) {
      const { a, b } = await find(id);
      const name = (a ?? b).name || t(a ? 'wege.default_way' : 'wege.default_tour');
      if (!await question({ icon: 'delete', title: t('wege.delete.title', { name }), text: t('extensions.delete_tour', { name: ext.name }), yes: t('common.delete') })) return false;
      if (a) await tracks.remove(a.id); else tours.remove(b.id);
      return true;
    },
    async openTour(id) {
      const { a, b } = await find(id);
      if (openTour) openTour((a ?? b).id, !!b); else location.href = `./wege.html?${b ? 'tour' : 'id'}=${encodeURIComponent((a ?? b).id)}`;
    },
  };
  return {
    call(what, args) { return Object.hasOwn(calls, what) ? calls[what](...args) : fail('unknown', { what: str(what, 40) }); },
    use(b) { box = b; },
    close() {
      map?.off('style.load', again);
      map?.off('moveend', moved);
      if (map) for (const id of own.keys()) undraw(id);
      own.clear();
      box?.close();
      box = null;
    },
  };
}
