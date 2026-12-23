/**
 * Autobildschirm (Android Auto). Die App zeigt dort Googles Vorlagen – Suche,
 * Listen, Ort, Routenwahl, Anweisung –, gezeichnet vom Auto
 * (tools/android/car/*.kt). Nur die Karte malt WMap selbst: diese Seite mit
 * `?car`, in einem eigenen WebView auf der Kartenfläche des Autos, ohne
 * Suchleiste, Blätter und Knöpfe (html.car-mode, css/app/car.css).
 *
 * Kotlin fragt hier nach – Suche, Kategorien, Orte, Routen, Touren – und
 * bekommt Daten zurück; die Fachlogik ist dieselbe wie in der App:
 *
 *   Kotlin → Seite   wmapCar.call(id, 'methode', [argumente])
 *   Seite → Kotlin   WMapCar.post('reply', { id, ok, value | error })
 *                    WMapCar.post('guidance' | 'navEnd' | 'ask' | 'toast' | 'list', …)
 *                    WMapCar.post('texts', { … })   Texte der Vorlagen in der Sprache der App (car.native)
 *
 * Kurze Fragen (Pillen, „Immer noch Stau?“) und Hinweise erscheinen im Auto
 * als dessen Hinweise mit „Ja“/„Nein“ (osm/quick-ask.js, ui/dialogs.js).
 * Dialoge, die auf einen Klick warten, gibt es hier nicht.
 *
 * Im Browser (Tests: index.html?car) landet alles in window.__carOut.
 */
import { byId, matchCategory } from '../core/categories.js';
import * as geocode from '../services/geocode.js';
import * as overpass from '../services/overpass.js';
import * as osm from '../osm/objects.js';
import { briefChargers } from '../app/charging.js';
import { describePoi, categoryFor } from '../ui/poi-info.js';
import { places, PLACE_KINDS } from '../data/saved.js';
import { recent, tours } from '../data/store.js';
import { shareSync } from '../data/car-share.js';
import { theme } from '../core/theme.js';
import { capFps } from '../core/fps.js';
import { osmRef, BASE_POI_LAYERS } from '../map/map.js';
import { bboxAround, distance, fmtDistance, fmtDuration } from '../core/geo.js';
import { PROFILES } from '../core/config.js';
import { fmtAbout, maneuverIcon, roadDistances, ROAD_FIRST } from '../services/routing.js';
import { current, fitTo, map, parseTags, showHl, state } from '../app/core.js';
import { tilePoints } from '../app/category.js';
import { isPoi } from '../app/drive-target.js';
import { clearPlace, featureFromPoint, showPlace } from '../app/place.js';
import { enterRoute, leaveRouteMode, setProfile } from '../app/route-plan.js';
import { clearRoutes, computeRoutes, fitRoute, rememberRoute, selectRoute } from '../app/route-results.js';
import { prefs as routePrefs, reloadPrefs, setPref } from '../ui/route-prefs.js';
import { nav, navTour, startNav } from '../app/nav.js';
import { closeSheet } from '../app/views.js';
import { startDrive, pauseDrive, resumeDrive, hudInsets, recenterIcon } from './drive.js';
import { timed } from './carlog.js';
import { baseValue, ownValue, t } from '../core/i18n.js';

// Das Auto zeigt ein Video der Karte, meist mit 30 Bildern je Sekunde – mehr zu zeichnen kostet nur
// Rechenzeit und Wärme (core/fps.js). 20 reichen für eine ruhige Fahrt.
const CAR_FPS = 20;
const GESTURE_FPS = 30;
capFps(CAR_FPS);
// „Ziel erreicht“ bleibt so lange stehen, dann endet die Navigation von selbst
const ARRIVED_MS = 30000;

const bridge = window.WMapCar ?? null;
const send = (type, data) => {
  if (bridge) bridge.post(type, JSON.stringify(data ?? null));
  else (window.__carOut ??= []).push({ type, data });
};

/** Kategorien für „In der Nähe“ – was man im Auto sucht */
const NEARBY = ['parking', 'fuel', 'charging', 'rest', 'toilets', 'cafe', 'fastfood', 'restaurant', 'supermarket', 'bakery', 'pharmacy', 'hotel'];
const RADIUS_M = 4000;
const SAVED_FIRST = 3;             // Lesezeichen direkt in der leeren Suche

/**
 * Treffer der Listen – Kotlin wählt per Schlüssel. Im Schlüssel stehen auch Lage und Name: Lädt das Auto die Seite neu
 * (Grafik verloren, App im Hintergrund beendet), führt eine Zeile, die noch auf dem Bildschirm steht, trotzdem ans Ziel.
 */
const hits = new Map();
let seq = 0;
const keep = (f) => {
  const [lon, lat] = f.geometry.coordinates;
  const name = f.properties._point ? f.properties.name : geocode.describe(f).title;
  const key = `h${++seq}|${Number(lon).toFixed(6)},${Number(lat).toFixed(6)}|${isPoi(f) ? 1 : 0}|${name ?? ''}`;
  hits.set(key, f);
  return key;
};
function hitOf(key) {
  const known = hits.get(key);
  if (known) return known;
  const [, at, poi, ...name] = String(key ?? '').split('|');
  const point = (at ?? '').split(',').map(Number);
  if (point.length !== 2 || !point.every(Number.isFinite)) return null;
  return { type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: { name: name.join('|'), _point: true, _poi: poi === '1' } };
}

const here = () => state.position ?? map.getCenter().toArray();
const dist = (p) => (state.position ? distance(state.position, p) : null);
const ORIGINAL = { originalEvent: new Event('car') };

/* ── Symbole als Bild: das Auto kennt keine Schrift mit Symbolen ─────────── */

const ICONS = new Map();
async function icon(name, color = '#ffffff', size = 96) {
  const key = `${name}|${color}|${size}`;
  if (ICONS.has(key)) return ICONS.get(key);
  const font = `${Math.round(size * 0.8)}px "Material Symbols Rounded"`;
  try { await document.fonts.load(font, name); } catch { /* dann eben so */ }
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = c.getContext('2d');
  g.font = font;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, size / 2, size / 2);
  const png = c.toDataURL('image/png').split(',')[1];
  ICONS.set(key, png);
  return png;
}

/** Zeilen mit ihrem Symbol als Bild (Feld png) */
const withPng = async (items) => Promise.all(items.map(async (it) => (it.icon
  ? { ...it, png: await icon(it.icon, it.color ?? '#8ab4f8', 64) } : it)));

/* ── Orte ────────────────────────────────────────────────────────────────── */

/** Photon-Feature, Kategorie-Treffer oder Kartensymbol → Zeile für die Liste */
function row(f, { icon: ic, color, sub } = {}) {
  const d = f.properties._point ? { title: f.properties.name, subtitle: '', type: '', icon: 'location_on' } : geocode.describe(f);
  const m = dist(f.geometry.coordinates);
  return {
    key: keep(f), title: d.title, icon: ic ?? d.icon ?? 'location_on', color: color ?? null,
    sub: sub ?? [m !== null ? fmtDistance(m) : null, d.type, d.subtitle].filter(Boolean).join(' · '),
    rest: sub ?? [d.type, d.subtitle].filter(Boolean).join(' · '),
    point: f.geometry.coordinates, dist: m,
  };
}

/*
 * Entfernung auf der Straße statt Luftlinie: Bei den ersten drei Zeilen steht dieselbe Zahl wie danach in
 * der Routenwahl (Luftlinie 100 km, gefahren 139 – das wirkte wie ein Fehler, und entschieden wird nach der
 * Strecke). Die übrigen zeigen „≈“ und die Luftlinie – nicht jede Zeile soll den Server fragen
 * (services/routing.js roadDistances). Kommt keine Antwort, bleibt auch dort das „≈“.
 */
const ROAD_WAIT_MS = 3000;
function roadTo(points) {
  if (!state.position || !points.length) return Promise.resolve(null);
  return Promise.race([
    roadDistances(state.position, points, 'car').catch(() => null),
    new Promise((r) => { setTimeout(() => r(null), ROAD_WAIT_MS); }),
  ]);
}
async function withRoad(rows) {
  const at = rows.map((r, i) => (r.point && r.kind !== 'category' ? i : -1)).filter((i) => i >= 0);
  const road = await roadTo(at.slice(0, ROAD_FIRST).map((i) => rows[i].point));
  return rows.map((r, i) => {
    const k = at.indexOf(i);
    if (k < 0) return r;
    const m = road?.[k]?.length ?? null;
    // Genau: `dist`; ungefähr: `about` (Luftlinie) – das Auto zeigt beide als Entfernung, die ungefähre mit „≈“
    const air = m === null && r.dist !== null && r.dist !== undefined ? r.dist : null;
    return { ...r, dist: m, about: air, sub: [m !== null ? fmtDistance(m) : air !== null ? fmtAbout(air) : null, r.rest].filter(Boolean).join(' · ') };
  });
}

/** Ort mit allem, was das Auto zeigen kann – Details aus OSM, wenn es sie gibt */
async function details(f) {
  const d = f.properties._point ? { title: f.properties.name, subtitle: '', type: '' } : geocode.describe(f);
  let tags = f.properties._tags ?? (f.properties.osm_key ? { [f.properties.osm_key]: f.properties.osm_value } : {});
  const { osm_type: type, osm_id: id } = f.properties;
  if (!f.properties._tags && type && id) {
    try { tags = await osm.tags(type, id); f.properties._tags = tags; } catch { /* dann ohne */ }
  }
  const info = describePoi(tags, { name: d.title, fallbackType: d.type, point: f.geometry.coordinates });
  let address = d.subtitle;
  if (!address) {
    try { const r = await geocode.reverse(f.geometry.coordinates); if (r) address = [geocode.describe(r).title, geocode.describe(r).subtitle].filter(Boolean).join(', '); } catch { /* ohne Adresse */ }
  }
  const m = (await roadTo([f.geometry.coordinates]))?.[0]?.length ?? null;
  const air = dist(f.geometry.coordinates);
  const cat = info.category ?? categoryFor(tags);
  const saved = places.all().some((p) => distance(p.point, f.geometry.coordinates) < 15);
  return {
    key: keep(f), title: info.name, type: info.type ?? d.type ?? '', address, status: info.status ?? '',
    open: info.open, dist: m, distText: m !== null ? fmtDistance(m) : air !== null ? fmtAbout(air) : '', point: f.geometry.coordinates,
    icon: cat?.icon ?? 'location_on', color: cat?.color ?? '#e8590c', saved,
    png: await icon(cat?.icon ?? 'location_on', cat?.color ?? '#e8590c', 96),
    facts: info.facts.filter((x) => !x.unknown && !x.value.includes('\n')).slice(0, 3).map((x) => ({ label: x.label, value: x.value })),
  };
}

/** Ort auf der Karte zeigen (Marker, Umriss, hinfliegen) und beschreiben */
async function openPlace(f) {
  pauseDrive();
  showPlace(f, { fly: true, over: nav.active, push: false });
  return details(f);
}

/** Was liegt an dieser Stelle der Karte? (wie map-clicks.js, ohne Blatt) */
function hitAt(x, y) {
  const layers = ['hl-nr', 'poi-nr', 'hl-dot', 'poi-dot', ...BASE_POI_LAYERS].filter((id) => map.getLayer(id));
  const box = [[x - 12, y - 12], [x + 12, y + 12]];
  const hit = layers.length ? map.queryRenderedFeatures(box, { layers })[0] : null;
  if (!hit) return null;
  if (['hl-dot', 'poi-dot', 'hl-nr', 'poi-nr'].includes(hit.layer.id)) return featureFromPoint(hit);
  const ref = osmRef(hit);
  const pr = hit.properties;
  return {
    type: 'Feature', geometry: { type: 'Point', coordinates: hit.geometry.coordinates },
    properties: {
      name: pr['name:de'] ?? pr.name_de ?? pr.name, osm_type: ref?.type, osm_id: ref?.id,
      osm_key: pr.class === 'shop' ? 'shop' : 'amenity', osm_value: pr.subclass,
    },
  };
}

/* ── Kategorien ──────────────────────────────────────────────────────────── */

let catCtl = null;
async function catRows(cat, points) {
  const ref = here();
  const rows = points
    .map((p) => ({ p, m: distance(ref, p.geometry.coordinates) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, 30)
    .map(({ p, m }, i) => {
      const info = describePoi(parseTags(p.properties.tags), { name: p.properties.name, point: p.geometry.coordinates });
      const f = featureFromPoint(p);
      // Nummer am Namen und am Punkt auf der Karte – „Parkplatz, (3)“ in der Liste ist die 3 auf der Karte;
      // mit Komma und in Klammern, damit sie nicht wie ein Teil des Namens aussieht
      return {
        key: keep(f), nr: i + 1, title: `${info.name}, (${i + 1})`, icon: cat.icon, color: cat.color, point: p.geometry.coordinates, dist: m,
        sub: [fmtDistance(m), p.properties.brief, info.status].filter(Boolean).join(' · '), rest: [p.properties.brief, info.status].filter(Boolean).join(' · '),
      };
    });
  // Die nächsten drei mit der Strecke auf der Straße, die übrigen mit „≈“ und Luftlinie
  return withRoad(rows);
}

/** Die Treffer der Liste als nummerierte Punkte auf der Karte (statt der Symbole – die sagen nicht, welcher es ist) */
let numbered = [];
function showNumbers(rows = []) {
  numbered.forEach((n) => n.marker.remove());
  numbered = rows.map((r) => {
    const el = document.createElement('div');
    el.className = 'car-hit';
    // Symbol der Kategorie und die Nummer aus der Liste
    el.innerHTML = `<span class="msr">${r.icon ?? 'location_on'}</span><b>${r.nr}</b>`;
    el.style.setProperty('--c', r.color ?? '#1a73e8');
    return { key: r.key, marker: new maplibregl.Marker({ element: el }).setLngLat(r.point).addTo(map) };
  });
}
/** Treffer und ihre Nummern weg */
function clearHits() {
  showHl({});
  showNumbers();
}

/**
 * Karte auf die Treffer: von oben, herausgezoomt, mit dem eigenen Standort –
 * sonst bliebe sie in der Nahansicht der freien Fahrt und zeigte keinen
 * davon. Die nächsten reichen; die Liste des Autos verdeckt einen Teil
 * (carInsets). „Zentrieren“ bzw. zurück zur Karte folgt wieder dem Standort.
 */
function fitHits(points) {
  if (!points.length || nav.active) return;
  const ref = here();
  const near = points.map((p) => p.geometry.coordinates).sort((a, b) => distance(ref, a) - distance(ref, b)).slice(0, 8);
  const xs = [ref[0], ...near.map((p) => p[0])], ys = [ref[1], ...near.map((p) => p[1])];
  pauseDrive();
  fitTo([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 16, { flat: true });
}

/**
 * Sofort, was die Kartenkacheln kennen; Overpass ergänzt danach (Ereignis
 * „list“ mit derselben Nummer – Kotlin tauscht die Liste aus). Die Karte
 * zoomt auf die Treffer heraus.
 */
async function category(id) {
  const cat = byId(id);
  if (!cat) throw new Error(t('car.errors.unknown_category'));
  catCtl?.abort();
  catCtl = new AbortController();
  const { signal } = catCtl;
  const bounds = bboxAround(here(), RADIUS_M);
  const token = ++seq;
  const tiles = await tilePoints(cat, bounds, signal).catch(() => []);
  const first = await catRows(cat, tiles);
  showHl({});
  showNumbers(first);
  fitHits(tiles);
  overpass.inBbox(cat, bounds, { signal }).then(async ({ shapes, points }) => {
    if (signal.aborted) return;
    const ids = new Set(points.map((p) => p.properties.id));
    const all = [...points, ...tiles.filter((p) => p.properties.id && !ids.has(p.properties.id))];
    if (cat.id === 'charging') {
      // Belegung und Leistung der nächsten zwölf – so weit reicht die Liste im Auto
      const ref = here();
      await briefChargers([...all].sort((a, b) => distance(ref, a.geometry.coordinates) - distance(ref, b.geometry.coordinates)), { signal });
    }
    const rows = await catRows(cat, all);
    if (signal.aborted) return;
    showHl({ shapes });
    showNumbers(rows);
    fitHits(all);
    withPng(rows).then((items) => send('list', { token, title: cat.label, items, final: true }));
  }).catch(async (err) => {
    if (err.name !== 'AbortError') send('list', { token, title: cat.label, items: await withPng(first), final: true, error: tiles.length ? null : err.message });
  });
  return { token, title: cat.label, items: await withPng(first), final: false };
}

/* ── Suche ───────────────────────────────────────────────────────────────── */

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

const KIND_ORDER = ['home', 'work', 'fav', 'stop'];
const KIND_COLOR = { home: '#8ab4f8', work: '#8ab4f8', fav: '#fdd663', stop: '#81c995' };

function savedRows(text = '', limit = 6) {
  const w = fold(text).split(/\s+/).filter(Boolean);
  return places.all()
    .filter((p) => !w.length || w.every((x) => fold(`${p.name} ${p.label} ${PLACE_KINDS[p.kind]?.label ?? ''}`).includes(x)))
    .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
    .slice(0, limit)
    .map((p) => {
      const f = { type: 'Feature', geometry: { type: 'Point', coordinates: p.point }, properties: { name: p.name || p.label || PLACE_KINDS[p.kind]?.label || t('car.destination'), _point: true, _poi: !!p.poi } };
      const m = dist(p.point);
      return {
        ...row(f), kind: 'target', place: p.kind, icon: PLACE_KINDS[p.kind]?.icon ?? 'star', color: KIND_COLOR[p.kind] ?? null,
        sub: [m !== null ? fmtDistance(m) : null, p.label].filter(Boolean).join(' · '), rest: p.label ?? '',
      };
    });
}

let searchCtl = null;
async function search(text) {
  const q = String(text ?? '').trim();
  // Leer: die ersten Lesezeichen, dann zuletzt gefahren. Alle Lesezeichen stehen unter der Zeile „Lesezeichen“ (bookmarks) –
  // von hier ist es ein Bildschirm weniger bis zur Route, und Android Auto erlaubt nur fünf hintereinander
  if (q.length < 2) {
    shareSync();
    const marks = savedRows('', SAVED_FIRST);
    const recents = methods.recentTargets().filter((r) => !marks.some((m) => distance(m.point, r.point) < 30));
    return { items: await withPng(await withRoad([...marks, ...recents])) };
  }
  searchCtl?.abort();
  searchCtl = new AbortController();
  const found = await geocode.search(q, { center: here(), zoom: Math.max(map.getZoom(), 12), limit: 8, signal: searchCtl.signal });
  const items = found.map((f) => row(f));
  const cat = matchCategory(q, { loose: true });
  if (cat && !cat.place) {
    const c = cat.category;
    const item = { kind: 'category', id: c.id, title: c.label, icon: c.icon, color: c.color, sub: t('car.nearby') };
    if (cat.strong) items.unshift(item); else items.splice(2, 0, item);
  }
  return { items: await withPng(await withRoad([...savedRows(q), ...items])) };
}

/* ── Routen ──────────────────────────────────────────────────────────────── */

const routeRows = () => state.routes.map((r) => {
  const tags = [];
  if (r.hasHighway) tags.push(t('route.tags.highway'));
  else if (state.routes.some((x) => x.hasHighway)) tags.push(t('route.tags.no_highway'));
  if (r.hasToll) tags.push(t('route.tags.toll'));
  if (r.hasFerry) tags.push(t('route.tags.ferry'));
  return { id: r.id, time: r.time, length: r.length, title: `${fmtDuration(r.time)} · ${fmtDistance(r.length)}`, sub: tags.join(' · ') };
});

/** Warten, bis die Planung (app/route-results.js) fertig ist */
async function routesReady() {
  const failed = () => {
    const el = document.querySelector('[data-view="route"] .route-status.error');
    return el && !el.hidden ? el.textContent : null;
  };
  for (let i = 0; i < 240; i += 1) {
    if (state.routes.length) return { title: state.waypoints.at(-1)?.label ?? t('car.destination'), routes: routeRows(), selected: state.selected };
    const err = failed();
    if (err) throw new Error(err);
    await new Promise((r) => setTimeout(r, 125));
  }
  throw new Error(t('car.errors.no_route_computed'));
}

async function routeTo(key) {
  const f = hitOf(key);
  if (!f) throw new Error(t('car.errors.place_unknown'));
  const title = f.properties._point ? f.properties.name : geocode.describe(f).title;
  return routeToPoint(f.geometry.coordinates, title, isPoi(f));
}

/** `poi`: ein Geschäft, Lokal … – die Fahrt endet am Parkplatz davor (app/drive-target.js) */
async function routeToPoint(point, label, poi = false) {
  if (nav.active) nav.stop();
  pauseDrive();
  clearPlace();
  clearHits();
  // Autobahn, Maut, Fähren: wie zuletzt eingestellt – am Handy oder hier
  reloadPrefs();
  clearRoutes({ keepSheet: true });
  navTour.set(null);
  setProfile('car');
  // Der Standort läuft im Auto ständig mit – nicht erst auf eine neue Meldung warten
  const from = state.position ? { label: t('map.my_location'), point: state.position, me: false } : { label: t('map.my_location'), point: null, me: true };
  enterRoute({ waypoints: [from, { label, point, me: false, ...(poi === true ? { poi: true } : {}) }], push: false });
  return routesReady();
}

/**
 * Vom Handy gesendet („Ans Auto“, data/car-link.js): ein Ort, die dort geplante Route oder eine geplante Tour.
 * → wie routeToPoint: die Routenübersicht. Bei einer Route dieselben Punkte wie am Handy; gewählt ist die
 * Alternative, die der dort gewählten am nächsten kommt (Länge und Fahrzeit) – gerechnet wird hier neu, vom
 * Standort des Autos aus, wenn die Route am Handy bei „Mein Standort“ begann.
 */
async function shared(text) {
  const p = typeof text === 'string' ? JSON.parse(text) : text;
  if (p?.type === 'tour') { shareSync(); return tour(p.id); }
  if (p?.type === 'place') return routeToPoint(p.point, p.label || t('car.destination'), !!p.poi);
  if (p?.type !== 'route' || !(p.waypoints?.length >= 2)) throw new Error(t('car.errors.sent_unreadable'));
  if (nav.active) nav.stop();
  pauseDrive();
  clearPlace();
  clearHits();
  reloadPrefs();
  clearRoutes({ keepSheet: true });
  shareSync();
  navTour.set(p.tour ? tours.get(p.tour) ?? null : null);
  setProfile(PROFILES[p.profile]?.costing === 'auto' ? p.profile : 'car');
  const waypoints = p.waypoints.map((w) => (w.me || !w.point
    ? (state.position ? { label: t('map.my_location'), point: state.position, me: false } : { label: t('map.my_location'), point: null, me: true })
    : { label: w.label, point: w.point, me: false, ...(w.poi ? { poi: true } : {}) }));
  enterRoute({ waypoints, push: false });
  const r = await routesReady();
  if (Number.isFinite(p.length) && state.routes.length > 1) {
    const off = (x) => Math.abs(x.length - p.length) / Math.max(1, p.length) + Math.abs(x.time - (p.time ?? x.time)) / Math.max(1, p.time ?? x.time);
    const best = state.routes.reduce((a, b) => (off(b) < off(a) ? b : a));
    if (best.id !== state.selected) selectRoute(best.id, { fit: true });
  }
  return { ...r, selected: state.selected };
}

/* ── Touren ──────────────────────────────────────────────────────────────── */

/** Fürs Auto geplant? – Wander- und Radtouren gehören nicht auf den Autobildschirm */
const forCar = (plan) => PROFILES[plan.profile]?.costing === 'auto';

function tourList() {
  return tours.all().filter((plan) => plan.points?.length >= 2 && forCar(plan)).slice(0, 40).map((plan) => ({
    id: plan.id, title: plan.name || t('car.tour'),
    sub: [plan.stats?.length ? fmtDistance(plan.stats.length) : null, PROFILES[plan.profile]?.label].filter(Boolean).join(' · '),
    icon: PROFILES[plan.profile]?.icon ?? 'route',
  }));
}

/** Geplante Tour als Route (wie „?tour=“ in app.js) – gerechnet wird mit dem Auto */
async function tour(id) {
  const plan = tours.get(id);
  if (!plan?.points?.length) throw new Error(t('car.errors.tour_missing'));
  if (!forCar(plan)) throw new Error(t('car.errors.tour_not_car'));
  if (nav.active) nav.stop();
  pauseDrive();
  clearPlace();
  clearHits();
  reloadPrefs();
  clearRoutes({ keepSheet: true });
  setProfile('car');
  navTour.set(plan);
  const n = plan.points.length;
  enterRoute({ waypoints: plan.points.map((point, i) => ({ label: i === 0 ? t('route.waypoint.tour_start', { name: plan.name }) : i === n - 1 ? plan.name : `${plan.name} · ${i}`, point, me: false })), push: false });
  return routesReady();
}

/* ── Karte: Gesten und Knöpfe des Autos ───────────────────────────────────── */

/** „Zentrieren“: wieder dem eigenen Standort folgen – mit Route die Navigation */
function recenter() {
  // Folgt die Karte schon: geneigt ↔ flach (wie der Knopf in der Navigation am Handy)
  if (nav.active) document.querySelector('#nav .nav-recenter')?.click();
  else resumeDrive({ toggle: true });
}
/** Selbst verschoben oder gezoomt: nicht zurückreißen */
const gesture = { dx: 0, dy: 0, zoom: 0, at: null, frame: null };
function applyGesture() {
  if (gesture.frame !== null) return;
  gesture.frame = requestAnimationFrame(() => {
    const { dx, dy, zoom, at } = gesture;
    Object.assign(gesture, { dx: 0, dy: 0, zoom: 0, at: null, frame: null });
    if (dx || dy) map.panBy([dx, dy], { duration: 0 }, ORIGINAL);
    if (zoom) map.zoomTo(map.getZoom() + zoom, { duration: 0, around: at ? map.unproject(at) : undefined }, ORIGINAL);
  });
}

let gestureTimer = null;
function hold() {
  nav.pauseFollow();
  pauseDrive();
  // Mit dem Finger auf der Karte zählt jedes Bild: währenddessen öfter zeichnen, damit das Verschieben nicht ruckelt
  capFps(GESTURE_FPS);
  clearTimeout(gestureTimer);
  gestureTimer = setTimeout(() => capFps(CAR_FPS), 1200);
}

/** Freie Fläche der Karte (Rest verdecken die Vorlagen des Autos), CSS-Pixel */
function setInsets(ins) {
  map.carInsets = { top: 0, right: 0, bottom: 0, left: 0, ...ins };
  hudInsets(map.carInsets);
  map.resize();
  if (!nav.active && state.routes.length) fitRoute();
}

/* ── Anweisungen der Navigation an das Auto ───────────────────────────────── */

// Mit dem Pfeil als Bild – das Auto zeigt ihn groß neben der Entfernung
let arrivedTimer = null;
addEventListener('wmap:guidance', async (e) => {
  const g = e.detail;
  const name = g.arrived ? 'sports_score' : g.type === 'via' ? 'flag' : maneuverIcon({ type: g.type });
  if (g.arrived && arrivedTimer === null) {
    arrivedTimer = setTimeout(() => { arrivedTimer = null; if (nav.active) nav.stop(); }, window.__carArrivedMs ?? ARRIVED_MS);
  }
  const png = await icon(name, '#ffffff', 128);
  const done = timed('hinweis');
  send('guidance', { ...g, icon: png });
  done();
});
let wasNav = false;
new MutationObserver(() => {
  const now = document.body.classList.contains('navigating');
  if (now === wasNav) return;
  wasNav = now;
  clearTimeout(arrivedTimer);
  arrivedTimer = null;
  send(now ? 'navStart' : 'navEnd', { destination: state.waypoints.at(-1)?.label ?? '' });
}).observe(document.body, { attributes: true, attributeFilter: ['class'] });

/* ── Fragen und Hinweise ─────────────────────────────────────────────────── */

const asks = new Map();
let askSeq = 0;
/** osm/quick-ask.js: Pille bzw. Karte → Hinweis im Auto; → 'yes' | 'no' | null */
window.wmapCarAsk = (opts, setClose) => new Promise((resolve) => {
  const id = ++askSeq;
  // Pille wie am Handy: ✕ (schließen, nicht mehr fragen) und „Bestätigen“
  const options = opts.pill
    ? [{ value: 'no', label: t('common.close'), close: true }, { value: 'yes', label: t('car.ask.confirm') }]
    : (opts.options ?? []).slice(0, 2).map((o) => ({ value: o.value, label: o.label }));
  // Nur ein Knopf: daneben das ✕ – das Auto erlaubt je Hinweis zwei
  if (!opts.pill && options.length === 1) options.unshift({ value: null, label: t('common.close'), close: true });
  if (opts.input || !options.length) { resolve(null); return; }
  const done = (v) => { if (!asks.has(id)) return; asks.delete(id); send('askEnd', { id }); resolve(v); };
  asks.set(id, done);
  setClose?.(() => done(null));
  icon(opts.icon ?? 'help', '#ffffff').then((png) => send('ask', {
    id, title: opts.title, sub: opts.sub ?? '', icon: png, options, timeout: opts.timeout ?? (opts.pill ? 12000 : 15000),
  }));
});
window.wmapCarToast = (text) => send('toast', { text });

/* ── Schnittstelle ───────────────────────────────────────────────────────── */

const methods = {
  init({ dark = null, insets = null } = {}) {
    if (dark !== null) theme.force(dark);
    if (insets) setInsets(insets);
    closeSheet();
    startDrive();
    return { navigating: nav.active, tours: tourList().length };
  },
  dark: (on) => theme.force(on),
  insets: setInsets,
  /** Standort (wieder) abfragen – nach der Freigabe am Handy */
  locate() { startDrive(); return true; },
  // Verschieben und Zoomen mit dem Finger: Das Auto meldet viele kleine Schritte – je Bild einer,
  // zusammengefasst (einzeln abgearbeitet liefe die Karte dem Finger hinterher)
  pan(dx, dy) {
    hold();
    gesture.dx += dx; gesture.dy += dy;
    applyGesture();
  },
  zoom(factor, x, y) {
    hold();
    gesture.zoom += Math.log2(factor);
    if (x !== undefined) gesture.at = [x, y];
    applyGesture();
  },
  zoomBy(d) { hold(); map.zoomTo(map.getZoom() + d, { duration: 300 }); },
  /** Wischen mit Schwung: weiterrollen, langsamer werdend */
  fling(vx, vy) {
    hold();
    map.panBy([vx * 0.25, vy * 0.25], { duration: 700, easing: (x) => 1 - (1 - x) ** 3 }, ORIGINAL);
  },
  recenter,
  async click(x, y) {
    // Routenwahl: eine andere Route antippen wählt sie
    if (!nav.active && state.routes.length > 1) {
      const line = map.getLayer('route-alt') ? map.queryRenderedFeatures([[x - 16, y - 16], [x + 16, y + 16]], { layers: ['route-alt'] })[0] : null;
      if (line) {
        const id = Number(line.properties.id);
        selectRoute(id, { fit: false });
        send('routeSelected', { id });
        return null;
      }
    }
    // Nummerierter Treffer: der nächste unter dem Finger
    const near = numbered.map((n) => { const p = map.project(n.marker.getLngLat()); return { n, d: Math.hypot(p.x - x, p.y - y) }; })
      .filter((h) => h.d <= 26).sort((a, b) => a.d - b.d)[0];
    if (near && hits.get(near.n.key)) return openPlace(hits.get(near.n.key));
    const f = hitAt(x, y);
    return f ? openPlace(f) : null;
  },
  categories: () => withPng(NEARBY.map(byId).filter(Boolean).map((c) => ({ id: c.id, title: c.label, icon: c.icon, color: c.color }))),
  category,
  search,
  /** Lesezeichen als Kacheln: Zuhause, Arbeit, Gemerktes, Haltestellen – ein Tipp führt zur Routenwahl */
  async bookmarks() {
    shareSync();
    const rows = await withRoad(savedRows('', 60));
    return { items: await Promise.all(rows.map(async (r) => ({ ...r, png: await icon(r.icon, r.color ?? '#8ab4f8', 96) }))) };
  },
  recentTargets() {
    const seen = new Set();
    return recent.list('route')
      .map((r) => r.to).filter((target) => target?.point && !target.me)
      .filter((target) => { const k = target.point.map((v) => v.toFixed(4)).join(); if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, 6)
      .map((target) => ({ ...row({ type: 'Feature', geometry: { type: 'Point', coordinates: target.point }, properties: { name: target.label, _point: true, _poi: !!target.poi } }), kind: 'target', icon: 'history' }));
  },
  /** „Ziel wählen“: Zuhause, Arbeit, Lesezeichen, zuletzt gefahren */
  async targets() {
    shareSync();
    return { items: await withPng(await withRoad([...savedRows(), ...methods.recentTargets()])) };
  },
  async place(key) {
    const f = hitOf(key);
    if (!f) throw new Error(t('car.errors.place_unknown'));
    return openPlace(f);
  },
  save(key) {
    const f = hitOf(key);
    if (!f) return false;
    const title = f.properties._point ? f.properties.name : geocode.describe(f).title;
    places.save({ kind: 'fav', name: title, point: f.geometry.coordinates, poi: isPoi(f) });
    return true;
  },
  routeTo,
  routeToPoint,
  shared,
  selectRoute(id) { selectRoute(id, { fit: true }); return true; },
  /** Filter der Routenplanung fürs Auto: was vermieden wird (true = vermeiden) */
  routePrefs() {
    reloadPrefs();
    return { highways: !routePrefs.highways, tolls: !routePrefs.tolls, ferries: !routePrefs.ferries };
  },
  setRoutePref(key, avoid) {
    if (!['highways', 'tolls', 'ferries'].includes(key)) throw new Error(t('car.errors.unknown_setting'));
    setPref(key, !avoid);
    return true;
  },
  /** Nach einer geänderten Einstellung: dieselbe Strecke neu rechnen */
  async routesAgain() {
    clearRoutes({ keepSheet: true });
    computeRoutes();
    return routesReady();
  },
  async start() {
    if (!current()) throw new Error(t('car.errors.no_route'));
    rememberRoute();
    await startNav();
    return true;
  },
  stop() { if (nav.active) nav.stop(); return true; },
  /**
   * Simulierte Fahrt (Googles Prüfung, onAutoDriveEnabled): Die Seite lädt sich mit ?sim neu – ab dann fährt
   * jede Navigation die Route von selbst ab, ohne Aufzeichnung und ohne Fahrten zu merken (wie ?sim sonst).
   */
  autoDrive() {
    const u = new URL(location.href);
    if (u.searchParams.has('sim')) return true;
    if (nav.active) nav.stop();
    u.searchParams.set('sim', '');
    location.replace(u);
    return true;
  },
  /** Ganze Route zeigen (Navigation) – „Zentrieren“ holt zurück */
  overview() { document.querySelector('#nav .nav-overview')?.click(); return true; },
  /** Ansagen an/aus → true, wenn jetzt stumm */
  mute() {
    const b = document.querySelector('#nav .nav-mute');
    b?.click();
    return b?.querySelector('.msr')?.textContent === 'volume_off';
  },
  /** Zurück zur Karte: Planung, Ort und Treffer weg */
  clear() {
    if (!nav.active) { leaveRouteMode(); clearRoutes({ keepSheet: true }); }
    clearPlace();
    catCtl?.abort();
    clearHits();
    closeSheet();
    if (!nav.active) resumeDrive();
    return true;
  },
  /** Meine Touren – die fürs Auto geplanten; mit Text nur die, deren Name passt */
  async tours(text = '') {
    shareSync();
    const w = fold(text).split(/\s+/).filter(Boolean);
    const list = tourList().filter((entry) => w.every((x) => fold(`${entry.title} ${entry.sub}`).includes(x)));
    return { items: await withPng(list) };
  },
  tour,
  answer(id, value) { asks.get(id)?.(value ?? null); return true; },
  icon,
  async icons(list) { return Promise.all(list.map(([n, c, s]) => icon(n, c, s))); },
};

window.wmapCar = {
  call(id, method, args = []) {
    const fn = methods[method];
    Promise.resolve()
      .then(() => { if (!fn) throw new Error(`Unbekannt: ${method}`); return fn(...args); })
      .then((value) => send('reply', { id, ok: true, value: value ?? null }),
        (err) => send('reply', { id, ok: false, error: err?.message ?? String(err) }));
  },
};

// Standort-Knopf: sein Symbol an das Auto melden, wenn es sich ändert
let shownIcon = null;
setInterval(() => {
  const name = recenterIcon();
  if (name === shownIcon) return;
  shownIcon = name;
  send('recenter', { icon: name });
}, 400);

// Grafik verloren (kommt im Auto vor, z. B. nach dem Wechsel der Fläche):
// kommt sie nicht gleich wieder, wird die Seite neu geladen (die Karte bliebe weiß)
map.on('webglcontextlost', () => {
  console.warn('WebGL-Kontext verloren');
  const timer = setTimeout(() => location.reload(), 3000);
  map.once('webglcontextrestored', () => clearTimeout(timer));
});

// Texte der Vorlagen in der Sprache der App (tools/android/car/CarTexts.kt) – vor allem anderen
send('texts', ownValue('car.native') ?? baseValue('car.native') ?? {});
// Stand der Karte gleich melden: Kotlin wartet darauf, bevor es fragt
if (map.loaded()) send('ready', {}); else map.once('load', () => send('ready', {}));
export { methods as carMethods };
