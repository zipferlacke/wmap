/**
 * Meine Touren: alles Eigene auf einer Karte – zwei Reiter im Panel.
 *
 *   Geplant        Touren aus dem Planer, übernommene bekannte Wege, GPX-
 *                  Importe. Gruppiert nach Zu Fuß / Rad / Auto.
 *   Aufgezeichnet  Wege, die du gefahren oder gelaufen bist (Aufzeichnung,
 *                  Navigation, GPX mit Zeiten). Nach Jahren gruppiert, in der
 *                  Farbe ihrer Art (Gehen, Rad, Rudern … – oder einer eigenen,
 *                  data/track-look.js), je älter, desto blasser. Auf der Karte
 *                  liegt, was in den eingestellten Zeitraum fällt; Jahre und
 *                  einzelne Wege lassen sich ein- und ausblenden (Auge am
 *                  Jahr, ⋮ an der Zeile, im Weg selbst). Der
 *                  gewählte Weg zeigt Tempo, Höhe und Puls; dort wählt man
 *                  Art und Farbe, „offline verfügbar“ und navigiert ihn
 *                  erneut. GPX- und FIT-Dateien lassen sich auf die Seite ziehen.
 *   Bus & Bahn     gemerkte Verbindungen (data/saved.js): kommende oben,
 *                  vergangene zugeklappt darunter; im Detail alle Abschnitte
 *
 * Das Panel (Rechner links, Handy unten) zeigt die Liste – oben Suche, Filter
 * (pages/wege-filter.js) und „+“, darunter eine Tabelle je Gruppe – oder eine Tour/einen Weg im Detail. Kopfzeile siehe
 * ui/map-page.js: ← Übersicht bzw. Liste, ✕ zur Karte, Griff zum Einklappen.
 *
 * Vergleichen: in Aufgezeichnet lange auf eine Zeile tippen, weitere ankreuzen – Zahlen, Verläufe und Entwicklung
 * (pages/wege-compare.js), auf der Karte jeder in seiner Farbe.
 *
 * Aufruf: wege.html · ?tab=geplant · ?tab=bahn · ?tour=… (geplante Tour) · ?id=… (Weg) · ?conn=… (Verbindung)
 *         · ?compare=id,id,… (Wege vergleichen)
 *         · #weg=… (geteilte Aufzeichnung, data/track-share.js)
 *         · #datei (geöffnete GPX-/FIT-Datei als Vorschau, pages/import.js)
 */
import { createMap, firstLabelLayer, showHover } from '../map/map.js';
import { climb, heightsAlong, tourTime, wayInfo, waysFrom } from '../services/routing.js';
import { packRoute, unpackRoute } from '../data/tour-route.js';
import { waysHtml, colorAt, planColors, colorBar, PLAN_COLORS } from '../ui/ways.js';
import { startTour, tourToCar, TOUR_PROFILES } from '../ui/start-tour.js';
import { ElevationProfile, GREEN } from '../ui/elevation.js';
import { tracks, trackCoords, trackGpx, sameTrack, trackAsTour, trackGeometry, elapsed, hasValues, PROFILE_GROUP } from '../data/tracks.js';
import { sportOf, sportName, sportIcon, sportColor, colorOf, ageOpacity, shownOnMap, withShown, trackShow, paceOf, footPace, cadName, cadStat, lapSizes, SPORTS, COLORS } from '../data/track-look.js';
import { findDuplicates, choices, combine } from '../data/duplicates.js';
import { askMerge } from '../ui/merge-ask.js';
import { readFiles, fileOf } from '../data/import-files.js';
import { importAsk, importSummary } from '../ui/import-ask.js';
import { devLog } from '../core/devlog.js';
import { encodeTrack, decodeTrack, without, LINK_POINTS } from '../data/track-share.js';
import { tours, shapeOf, coordsOf, encodeShare, toGpx, download, local } from '../data/store.js';
import { metrics, laps, lapLine, lineOf, timeAt, PAUSE_MIN } from '../data/track-stats.js';
import { PROFILES } from '../core/config.js';
import { ask, toast } from '../ui/dialogs.js';
import { share, pageUrl, canShareFiles, shareFile } from '../ui/share.js';
import { shortLink, resolveShort, collabState } from '../data/short-link.js';
import { openLinkText } from '../ui/open-link.js';
import { linkTarget } from '../core/map-links.js';
import { folder } from '../data/folder.js';
import { incoming } from '../data/incoming.js';
import { autoSync } from '../data/auto-sync.js';
import { mapPage } from '../ui/map-page.js';
import { carLink } from '../data/car-link.js';
import { cumulative, pointAt, nearestOnLine, simplifyTo, distance, fmtDistance, fmtDuration, fmtTime, fmtSpan, fmtTempo, fmtSpeed, speedUnit, esc, bbox, clockFormat } from '../core/geo.js';
import { imperial, speedOf, M_PER_FOOT, M_PER_MILE } from '../core/units.js';
import { connections, places, DEFAULT_LIST, PLACE_KINDS } from '../data/saved.js';
import { packJson, unpackJson } from '../data/store.js';
import { legBadge, changesText, transitLegsHtml } from '../ui/transit-legs.js';
import { healthAvailable, refreshHealthValues, peekHealth, appName } from '../services/health.js';
import { paintCompare } from './wege-compare.js';
import { openEdit } from './wege-edit.js';
import { openFilter, setShow } from './wege-filter.js';
import { undoEdit } from '../data/track-edit.js';
import { COLOR_MODES, colorModes, lineColor } from '../data/track-color.js';
import { sameRoutes, SAME_LEVELS } from '../data/same-route.js';
import { nameAll } from '../data/auto-name.js';
import { extensions, tourTabs, startExtension } from '../map/extensions.js';
import { locale, t } from '../core/i18n.js';

const $ = (s, root = document) => root.querySelector(s);

const GROUP = {
  foot: { label: t('wege.groups.foot'), icon: 'directions_walk', color: '#e8590c' },
  bike: { label: t('wege.groups.bike'), icon: 'directions_bike', color: '#2f9e44' },
  car: { label: t('wege.groups.car'), icon: 'directions_car', color: '#1a73e8' },
};
const groupKey = (tk) => PROFILE_GROUP[tk.profile] ?? 'foot';
const groupOf = (tk) => GROUP[groupKey(tk)];
/** Symbol eines Wegs: seine Art (Rudern, Rad …) – ohne Art ein neutrales */
const iconOf = (tk) => sportIcon(sportOf(tk));
/** Art und Herkunft in der Liste: „Rudern · Zepp“, „Autofahrt · Navigation“, ohne Art nur „GPX“ */
const originOf = (tk) => [sportName(sportOf(tk)), tk.kind === 'health' ? appName(tk.source?.app) : tk.kind === 'nav' ? t('wege.origin.nav') : ''].filter(Boolean).join(' · ');
const yearOf = (tk) => new Date(tk.start).getFullYear();

/** In der Liste, unter ihrem Monat: „Fr., 18.“ */
const DAY = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric' });
const MONTH = new Intl.DateTimeFormat(locale, { month: 'long' });
const DATE = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' });
const SHORT = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
const LONG = new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** Kopf einer Tour: „So., 20.9.2026“ */
const HEAD = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
const TIME = new Intl.DateTimeFormat(locale, { ...clockFormat() });
const km = fmtDistance;
const moving = (tk) => tk.moving || (tk.end - tk.start) / 1000;

/* ── Zustand ──────────────────────────────────────────────────────────────── */

const params = new URLSearchParams(location.search);
/** Reiter von Erweiterungen (map/extensions.js) und was sie an der Leiste ändern */
const ext = await tourTabs();
let extBox = null;                 // die Erweiterung, deren Reiter offen ist
const extTab = (id) => ext.tabs.find((x) => x.id === id);
const tabOf = (p) => (extTab(p.get('tab')) ? p.get('tab') : p.get('tab') === 'bahn' || p.has('conn') ? 'bahn' : p.get('tab') === 'geplant' || p.has('tour') ? 'geplant'
  : p.get('tab') === 'orte' || p.has('liste') ? 'orte' : 'wege');
let tab = tabOf(params);
let all = [];                      // aufgezeichnete Wege
let coming = [];                   // noch nicht eingelesene (data/incoming.js) – stehen schon in der Liste
const COLLAB_BLUE = '#1a73e8';
/** Chip „Geteilt / Eingeladen von … · noch 28 Tage“ an gemeinsam geplanten Touren */
const collabChip = (c) => { const st = collabState(c); return `<span class="collab-chip${st.gone ? ' gone' : ''}"><span class="msr">${st.icon}</span>${esc(st.text)}</span>`; };
let planned = [];                  // geplante Touren
let conns = [];                    // gemerkte Verbindungen mit Bus & Bahn
const query = { wege: '', geplant: '', bahn: '', orte: '' };
let sharedList = null;             // geöffneter Link „?liste=“: { name, items: [{ name, label, point }] }
let selected = null;               // gewählter Weg oder Tour
let comparing = null;              // Wege im Vergleich (ganz geladen)
let compareFocus = null;           // ID des aktuellen Wegs im Vergleich (ohne Wahl der neueste)
let compareSame = null;            // gleiche Strecke: ID des Wegs, von dem aus verglichen wird
let compareView = null;            // paintCompare: { hover(id) }
let picking = null;                // Liste im Modus „Vergleichen“: Set der angekreuzten IDs
let folderOn = false;              // Ordner verbunden: „offline verfügbar“ anbieten
let lookOpen = false;              // Tour: Block „Art, Farbe und Anzeige“ aufgeklappt (bleibt es beim Neuzeichnen)

const content = $('.wege-content');

const { map } = createMap('map', { auto3d: false, zoom: 5 });
const ready = new Promise((r) => (map.loaded() ? r() : map.once('load', r)));
const page = mapPage($('.wege-src'), { map, title: t('wege.title'), onFit: () => fitView() });
const { panel } = page;

function fitView() {
  if (tab === 'orte' && !selected) {
    const pts = orteFeatures().map((f) => f.geometry.coordinates);
    if (!pts.length) return;
    const b = bbox(pts);
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: page.padding(), maxZoom: 15, duration: 600 });
    return;
  }
  const list = selected ? [selected] : comparing ?? (tab === 'geplant' ? visiblePlanned() : tab === 'bahn' ? visibleConns() : onMap());
  const boxes = list.map((tk) => (tk.legs ? bbox(connCoords(tk)) : tk.bbox ?? bboxOfTour(tk))).filter(Boolean);
  if (!boxes.length) return;
  const b = boxes.reduce((a, x) => [Math.min(a[0], x[0]), Math.min(a[1], x[1]), Math.max(a[2], x[2]), Math.max(a[3], x[3])], [180, 90, -180, -90]);
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: page.padding(), maxZoom: 15, duration: 600 });
}

const bboxCache = new Map();
function bboxOfTour(tk) {
  if (!tk.shape) return null;
  if (!bboxCache.has(tk.shape)) {
    const c = coordsOf(tk.shape);
    bboxCache.set(tk.shape, c.length ? c.reduce((a, [x, y]) => [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)], [180, 90, -180, -90]) : null);
  }
  return bboxCache.get(tk.shape);
}

/* ── Liste ────────────────────────────────────────────────────────────────── */

const norm = (s) => String(s ?? '').toLowerCase();

/*
 * Sortieren (Datum, Länge, Dauer, Tempo, Name) und filtern (Art, Tag, Zeitraum) – hinter dem Knopf neben der Suche.
 * Gemerkt in wmap.wegeView. Nach Datum bleiben Jahre und Monate, sonst eine Liste
 */
const VIEW_KEY = 'wmap.wegeView';
const SORTS = {
  date: [t('wege.view.sort.date'), (tk) => tk.start],
  length: [t('wege.view.sort.length'), (tk) => tk.length ?? 0],
  time: [t('wege.view.sort.time'), (tk) => moving(tk)],
  speed: [t('wege.view.sort.speed'), (tk) => (moving(tk) > 0 ? (tk.length ?? 0) / moving(tk) : 0)],
  name: [t('wege.view.sort.name'), (tk) => norm(tk.name)],
};
const SINCE = { '': t('wege.view.since.any'), 30: t('wege.view.since.days30'), 90: t('wege.view.since.days90'), 365: t('wege.view.since.year'), year: t('wege.view.since.this_year') };
const view = { sort: 'date', dir: -1, sport: '', tag: '', since: '', ...(local.get(VIEW_KEY) ?? {}) };
const saveView = () => local.set(VIEW_KEY, view);
const tagsOf = (tk) => tk.tags ?? [];
const allTags = () => [...new Set(all.flatMap(tagsOf))].sort((a, b) => a.localeCompare(b, locale));
// Ohne Art „-“: '' heißt im Filter „Alle Arten“
const sportKey = (tk) => sportOf(tk) ?? '-';
function sinceOk(tk) {
  if (!view.since) return true;
  if (view.since === 'year') return yearOf(tk) === new Date().getFullYear();
  return tk.start >= Date.now() - Number(view.since) * 864e5;
}
const filtered = () => !!(view.sport || view.tag || view.since);

function visible() {
  const q = norm(query.wege).trim();
  const list = all.filter((tk) => (!view.sport || sportKey(tk) === view.sport) && (!view.tag || tagsOf(tk).includes(view.tag)) && sinceOk(tk)
    && (!q || [tk.name, tk.from, tk.to, yearOf(tk), DATE.format(tk.start), LONG.format(tk.start), groupOf(tk).label, originOf(tk), ...tagsOf(tk)].some((x) => norm(x).includes(q))));
  const key = SORTS[view.sort]?.[1] ?? SORTS.date[1];
  return list.sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * view.dir; });
}

/** Was von der Voreinstellung abweicht, als Chips zum Wegnehmen */
function viewChips() {
  const show = trackShow.get();
  const chip = (key, icon, label) => `<button type="button" class="chip" data-view-clear="${key}" aria-pressed="true" title="${t('wege.view.clear')}"><span class="msr">${icon}</span>${esc(label)}<span class="msr">close</span></button>`;
  return [
    view.sort !== 'date' || view.dir > 0 ? chip('sort', view.dir < 0 ? 'arrow_downward' : 'arrow_upward', SORTS[view.sort]?.[0] ?? SORTS.date[0]) : '',
    view.sport ? chip('sport', sportIcon(view.sport === '-' ? null : view.sport), sportName(view.sport === '-' ? null : view.sport)) : '',
    view.tag ? chip('tag', 'sell', view.tag) : '',
    view.since ? chip('since', 'date_range', SINCE[view.since] ?? '') : '',
    show !== 'all' ? chip('show', 'visibility', trackShow.label()) : '',
  ].join('');
}
/** Andere Auswahl: merken, neu zeichnen – auf- und zugeklappt wie von sich aus */
function viewChanged() {
  saveView();
  for (const key of folds.keys()) if (key.startsWith(`${tab}:`)) folds.delete(key);
  paintGroups();
  fitView();
}
function pickFilter() {
  const sports = [...new Set(all.map(sportKey))].map((k) => { const id = k === '-' ? null : k; return [k, sportName(id), sportIcon(id)]; });
  openFilter({ view, sorts: Object.entries(SORTS).map(([k, [label]]) => [k, label]), sports, tags: allTags(), since: Object.entries(SINCE).sort(([a], [b]) => (a ? 1 : 0) - (b ? 1 : 0)), count: () => visible().length, onChange: viewChanged });
}
/** Was davon auf der Karte liegt (Zeitraum, Auge am Jahr und am Weg); mit Suche: alle Treffer */
const onMap = () => (norm(query.wege).trim() ? visible() : visible().filter((tk) => shownOnMap(tk)));
function visiblePlanned() {
  const q = norm(query.geplant).trim();
  if (!q) return planned;
  return planned.filter((tk) => [tk.name, tk.description, PROFILES[tk.profile]?.label, groupOf(tk).label].some((x) => norm(x).includes(q)));
}

const connCoords = (c) => c.legs.flatMap((l) => l.coords ?? []);
const connName = (c) => t('wege.conn.name', { from: c.from?.label?.split(',')[0] ?? t('wege.conn.start'), to: c.to?.label?.split(',')[0] ?? t('wege.conn.dest') });
function visibleConns() {
  const q = norm(query.bahn).trim();
  if (!q) return conns;
  return conns.filter((c) => [connName(c), DATE.format(c.dep), LONG.format(c.dep), ...c.legs.map((l) => l.line)].some((x) => norm(x).includes(q)));
}

/*
 * ← in einer Ansicht (Weg, Tour, Verbindung, Vergleich): im Verlauf zurück, wenn man innerhalb der Seite
 * hierher kam (Einträge mit `wege`) – dann führen ← und die Zurück-Taste (Handy, Browser) an dieselbe Stelle,
 * auch durch mehrere Wechsel hindurch. Direkt geöffnet (Link, Lesezeichen): zur Liste, ohne neuen Eintrag.
 */
function backToList() {
  if (history.state?.wege) { history.back(); return; }
  showList();
  history.replaceState(null, '', `./wege.html${tab === 'wege' ? '' : `?tab=${encodeURIComponent(tab)}`}`);
  fitView();
}

/** Weg vom Reiter einer Erweiterung: ihr Kasten geht zu, ihre Ebenen verschwinden */
function closeExt() { extBox?.close(); extBox = null; }

function showList({ push = false, quiet = false } = {}) {
  stopEdit();
  closeExt();
  if (listStale) { listStale = false; listSoon(); }
  selected = null;
  comparing = null;
  compareFocus = null;
  compareSame = null;
  compareView = null;
  if (tab !== 'wege') picking = null;
  // Eine Erweiterung ersetzt diesen Reiter
  tab = ext.tabs.find((x) => x.replaces === tab)?.id ?? tab;
  if (push) history.pushState({ wege: 1 }, '', `./wege.html${tab === 'wege' ? '' : `?tab=${encodeURIComponent(tab)}`}`);
  document.title = t('wege.page_title');
  page.header(t('wege.title'));
  const isPlan = tab === 'geplant', isBahn = tab === 'bahn', isOrte = tab === 'orte';
  const ownPlaces = places.all().filter((p) => p.kind !== 'home' && p.kind !== 'work');
  if (extTab(tab)) { showExtTab(extTab(tab), ownPlaces.length); return; }
  const empty = isOrte
    ? `<div class="tour-empty"><span class="msr">bookmarks</span><p>${t('wege.empty.places.title')}</p>
        <p class="muted">${t('wege.empty.places.text')}</p>
        <a class="button primary" href="./index.html"><span class="msr">map</span> ${t('wege.empty.places.button')}</a></div>`
    : isBahn
    ? `<div class="tour-empty"><span class="msr">directions_transit</span><p>${t('wege.empty.transit.title')}</p>
        <p class="muted">${t('wege.empty.transit.text')}</p>
        <a class="button primary" href="./index.html"><span class="msr">directions</span> ${t('wege.empty.transit.button')}</a></div>`
    : isPlan
    ? `<div class="tour-empty"><span class="msr">route</span><p>${t('wege.empty.planned.title')}</p>
        <p class="muted">${t('wege.empty.planned.text')}</p>
        <a class="button primary" href="./tour.html"><span class="msr">add_road</span> ${t('wege.tools.plan')}</a></div>`
    : `<div class="tour-empty"><span class="msr">timeline</span><p>${t('wege.empty.recorded.title')}</p>
        <p class="muted">${t('wege.empty.recorded.text')}</p>
        <a class="button primary" href="./index.html?action=record"><span class="msr">radio_button_checked</span> ${t('wege.tools.record')}</a></div>`;
  content.innerHTML = `
    ${tabsHtml(ownPlaces.length)}
    <div class="wege-top">
      <form class="wege-search tour-search" role="search">
        <span class="msr">search</span>
        <input type="search" placeholder="${t('wege.search.label')}" value="${esc(query[tab])}" aria-label="${t('wege.search.label')}">
      </form>
      ${tab === 'wege' && all.length ? `<button type="button" class="wege-round" data-list="filter" title="${t('wege.view.toolbar')}"><span class="msr">tune</span></button>` : ''}
      ${isBahn || isOrte ? '' : `<button type="button" class="wege-round" popovertarget="wege-add" title="${t('wege.tools.add')}"><span class="msr">add</span></button>
      <div class="weg-pop weg-more" id="wege-add" popover>${isPlan ? `
        <a href="./tour.html"><span class="msr">add_road</span> ${t('wege.tools.plan')}</a>` : `
        <a href="./index.html?action=record"><span class="msr">radio_button_checked</span> ${t('wege.tools.record')}</a>`}
        <label><span class="msr">upload_file</span> ${t('wege.tools.import')}<input type="file" accept=".gpx,.fit,application/gpx+xml" multiple hidden data-file="${isPlan ? 'gpx-tour' : 'gpx'}"></label>
      </div>`}
    </div>
    <button type="button" class="wege-open-link" data-list="open-typed" hidden><span class="msr">link</span><span>${t('wege.search.open_link')}</span><span class="msr">chevron_right</span></button>
    ${(isOrte ? (ownPlaces.length || sharedList ? [1] : []) : isBahn ? conns : isPlan ? planned : [...all, ...coming]).length ? '' : empty}
    ${isBahn || isOrte ? '' : `<a class="wege-sync-hint wege-dup-hint" href="./sync.html#doppelt" hidden>
      <span class="msr">content_copy</span><span></span><span class="msr">chevron_right</span>
    </a>`}
    ${tab === 'wege' && all.length ? '<div class="wege-head-box"></div>' : ''}
    ${tab === 'wege' && picking ? `<div class="compare-bar" role="region" aria-label="${t('wege.pick.label')}">
      <span class="compare-count"></span>
      <button type="button" class="button" data-list="pick-all"><span class="msr">select_all</span> ${t('wege.pick.all')}</button>
      <button type="button" class="button" data-list="compare-cancel">${t('common.cancel')}</button>
      <button type="button" class="button" data-list="pick-tag"><span class="msr">sell</span> ${t('wege.pick.tag')}</button>
      <button type="button" class="button primary" data-list="compare-go"><span class="msr">compare_arrows</span> ${t('wege.pick.compare')}</button>
    </div>` : ''}
    <div class="wege-groups"></div>
    <div class="weg-pop weg-more" id="row-menu" popover></div>
    <a class="wege-sync-hint" href="./sync.html">
      <span class="msr">sync</span>
      <span>${t('wege.sync_hint')}</span>
      <span class="msr">chevron_right</span>
    </a>`;
  paintGroups();
  paintLinkHit();
  paintDupHint();
  if (quiet) return;
  page.open();
  showChosenTab();
}
/** Gewählter Reiter sichtbar – am Handy scrollen die Reiter */
function showChosenTab() {
  const sel = content.querySelector('[role="tab"][aria-selected="true"]');
  sel?.parentElement.scrollTo({ left: sel.offsetLeft - 16 });
}

/** Leiste mit den Reitern; Erweiterungen dürfen welche dazustellen, ersetzen, umordnen, umbenennen und ausblenden */
function tabsHtml(placeCount) {
  const { order, hide, names } = ext.bar;
  const list = [
    { id: 'geplant', icon: 'route', label: t('wege.tabs.planned'), count: planned.length },
    { id: 'wege', icon: 'timeline', label: t('wege.tabs.recorded'), count: all.length + coming.length },
    { id: 'bahn', icon: 'directions_transit', label: t('wege.tabs.transit'), count: conns.length },
    { id: 'orte', icon: 'bookmarks', label: t('wege.tabs.places'), count: placeCount },
  ];
  const at = (id) => (order.includes(id) ? order.indexOf(id) : order.length + list.findIndex((x) => x.id === id));
  // Der offene Reiter steht immer da, auch wenn er ausgeblendet ist
  const shown = [...list].sort((a, b) => at(a.id) - at(b.id)).filter((x) => x.id === tab || !hide.includes(x.id)).map((x) => {
    const by = ext.tabs.find((e) => e.replaces === x.id);
    return by ? { id: by.id, icon: by.icon, label: esc(by.name) } : { ...x, label: names[x.id] ? esc(names[x.id]) : x.label };
  });
  for (const e of ext.tabs) if (!shown.some((x) => x.id === e.id)) shown.push({ id: e.id, icon: e.icon, label: esc(e.name) });
  return `<nav class="tours-tabs ent-tabs" role="tablist">${shown.map((x) => `
      <a role="tab" href="${x.id === 'wege' ? './wege.html' : `?tab=${encodeURIComponent(x.id)}`}" data-tab="${esc(x.id)}" aria-selected="${x.id === tab}"><span class="msr">${x.icon}</span> ${x.label}${x.count === undefined ? '' : ` <small>${x.count}</small>`}</a>`).join('')}
    </nav>`;
}

/** Reiter einer Erweiterung: darüber steht, von wem er ist, mit dem Knopf zum Abschalten */
async function showExtTab(x, placeCount) {
  content.innerHTML = `${tabsHtml(placeCount)}
    <p class="ext-by"><span class="msr">extension</span><span>${esc(t('extensions.tab_by', { name: x.ext.name, operator: x.ext.operator || t('plugins.source.self') }))}</span>
      <button type="button" class="button" data-ext="off">${t('extensions.off')}</button></p>
    <div class="ext-place"></div>`;
  page.open();
  showChosenTab();
  const place = $('.ext-place', content);
  const fail = (error) => { if (place.isConnected) place.innerHTML = `<p class="muted">${esc(t('layers.extensions.failed', { name: x.ext.name, error }))}</p>`; };
  await ready;
  if (!place.isConnected) return;
  const box = await startExtension(x.ext, { map, page: 'tours', parent: place, onFail: fail,
    openTour: (id, isPlan) => { if (isPlan) selectTour(id, { push: true }); else select(id, { push: true }); } }).catch((err) => { fail(err.message); return null; });
  if (!place.isConnected) box?.close(); else extBox = box;
}
content.addEventListener('click', async (e) => {
  if (!e.target.closest('[data-ext="off"]')) return;
  await extensions.patch(extTab(tab).ext.id, { active: false });
  location.replace('./wege.html');
});

/** Dieselbe Tour aus zwei Quellen (Uhr und Handy, Health Connect und Ordner): in der Übersicht Bescheid sagen */
function paintDupHint() {
  const dup = content.querySelector('.wege-dup-hint');
  if (dup) {
    findDuplicates().then((d) => {
      const n = (tab === 'geplant' ? d.tours : d.tracks).reduce((sum, g) => sum + g.length - 1, 0);
      if (!dup.isConnected) return;
      dup.hidden = !n;
      if (!n) return;
      dup.children[1].innerHTML = t('wege.dup_hint', { n });
    }).catch(() => {});
  }
}

/* ── Auf- und Zugeklapptes ────────────────────────────────────────────────── */

/** Je Reiter und Gruppe (Jahr, Art, Liste …): offen? Nur, was der Nutzer selbst umgestellt oder ein Nachziehen im Hintergrund vorgefunden hat */
const folds = new Map();
/** Attribute einer Gruppe; `open`: so steht sie von sich aus, `force`: immer offen (Suche) */
const fold = (key, open = true, force = false) => `data-fold="${esc(String(key))}" ${force || (folds.get(`${tab}:${key}`) ?? open) ? 'open' : ''}`;
content.addEventListener('click', (e) => {
  const box = e.target.closest('summary')?.parentElement;
  // Vor dem Umklappen: gleich ist sie andersherum. Das Auge im Kopf klappt nicht
  if (box?.dataset.fold && !e.target.closest('button')) folds.set(`${tab}:${box.dataset.fold}`, !box.open);
});
/** Nur schreiben, was sich geändert hat – sonst ginge z. B. eine offene Auswahl zu */
const written = new WeakMap();
function setHtml(el, html) {
  if (written.get(el) === html && el.childNodes.length) return;
  written.set(el, html);
  el.innerHTML = html;
}

/** Nur die Gruppen neu – das Suchfeld bleibt, wie es ist */
/* ── Orte: Lesezeichen in Listen ──────────────────────────────────────────── */

const LIST_COLORS = ['#1a73e8', '#e8590c', '#2f9e44', '#ae3ec9', '#f59f00', '#0c8599', '#e64980', '#5c940d'];
const listColor = (name) => LIST_COLORS[Math.max(0, places.lists().indexOf(name)) % LIST_COLORS.length];

/** Orte, die gerade passen: je Liste; Zuhause/Arbeit als eigene Gruppe vorn */
function visibleOrte() {
  const q = norm(query.orte).trim();
  const hit = (p) => !q || [p.name, p.label, p.list, PLACE_KINDS[p.kind]?.label].some((x) => norm(x).includes(q));
  const fixedPl = places.all().filter((p) => (p.kind === 'home' || p.kind === 'work') && hit(p));
  const groups = places.lists().map((name) => [name, places.inList(name).filter(hit)]).filter(([, l]) => l.length);
  return { fixedPl, groups };
}

/** Punkte für die Karte: eigene Orte und die einer geteilten Liste */
function orteFeatures() {
  const { fixedPl, groups } = visibleOrte();
  const f = (p, color, extra = {}) => ({ type: 'Feature', properties: { id: p.id ?? '', name: p.name, color, ...extra }, geometry: { type: 'Point', coordinates: p.point } });
  return [
    ...fixedPl.map((p) => f(p, '#1a73e8')),
    ...groups.flatMap(([name, l]) => l.map((p) => f(p, listColor(name)))),
    ...(sharedList?.items ?? []).map((p, i) => f({ ...p, id: `shared-${i}` }, '#e03131', { shared: true })),
  ];
}

function paintOrte(box) {
  const { fixedPl, groups } = visibleOrte();
  const row = (p) => `<tr data-place="${esc(p.id)}" tabindex="0">
      <td class="w-icon"><span class="msr" style="color:${p.kind === 'home' || p.kind === 'work' ? '#1a73e8' : listColor(p.list || DEFAULT_LIST)}">${PLACE_KINDS[p.kind]?.icon ?? 'star'}</span></td>
      <td class="w-name"><strong>${esc(p.name)}</strong><small>${esc(p.label || PLACE_KINDS[p.kind]?.label || '')}</small></td>
      <td class="w-num"><button type="button" class="button" data-shape="round no-background" data-place-route="${esc(p.id)}" title="${t('wege.places.route')}"><span class="msr">directions</span></button></td>
    </tr>`;
  const shared = sharedList ? `<section class="orte-shared">
      <p><span class="msr">share</span> ${t('wege.places.shared.text', { name: esc(sharedList.name), n: sharedList.items.length })}</p>
      <div class="orte-shared-actions">
        <button type="button" class="button primary" data-list-take><span class="msr">bookmark_add</span> ${t('wege.places.shared.take')}</button>
        <button type="button" class="button" data-list-drop>${t('wege.places.shared.drop')}</button>
      </div>
      <table class="wege-table"><tbody>${sharedList.items.map((p) => `<tr><td class="w-icon"><span class="msr" style="color:#e03131">place</span></td>
        <td class="w-name"><strong>${esc(p.name)}</strong><small>${esc(p.label ?? '')}</small></td><td></td></tr>`).join('')}</tbody></table>
    </section>` : '';
  setHtml(box, shared
    + (fixedPl.length ? `<details class="wege-year" ${fold('fixed')}><summary><span class="msr" style="color:#1a73e8">home</span><strong>${t('wege.places.fixed')}</strong><small>${fixedPl.length}</small></summary>
        <table class="wege-table"><tbody>${fixedPl.map(row).join('')}</tbody></table></details>` : '')
    + groups.map(([name, l]) => `<details class="wege-year" ${fold(`list:${name}`)}>
        <summary><i style="background:${listColor(name)}"></i><strong>${esc(name)}</strong><small>${t('wege.places.count', { n: l.length })}</small></summary>
        <div class="orte-list-actions">
          <button type="button" class="link-button" data-list-share="${esc(name)}"><span class="msr">share</span> ${t('wege.places.share')}</button>
          <button type="button" class="link-button" data-list-show="${esc(name)}"><span class="msr">zoom_out_map</span> ${t('wege.places.on_map')}</button>
        </div>
        <table class="wege-table"><tbody>${l.map(row).join('')}</tbody></table>
      </details>`).join('')
    + (query.orte && !fixedPl.length && !groups.length ? `<p class="muted">${t('wege.none_for', { q: esc(query.orte) })}</p>` : ''));
  paintMap();
}

/** Liste als Link: alle Orte stecken gepackt in der Adresse – ohne Server */
async function shareList(name) {
  const items = places.inList(name).map((p) => [+p.point[0].toFixed(5), +p.point[1].toFixed(5), p.name, p.label ?? '']);
  share({ title: t('wege.places.share_title', { name }), text: t('wege.places.share_text', { name, n: items.length }), url: async () => `${pageUrl('wege.html')}?liste=${await packJson({ n: name, p: items })}` }, toast);
}

content.addEventListener('click', (e) => {
  if (tab !== 'orte') return;
  const b = e.target.closest('[data-list-share], [data-list-show], [data-list-take], [data-list-drop], [data-place-route], tr[data-place]');
  if (!b) return;
  if (b.dataset.listShare) shareList(b.dataset.listShare);
  else if (b.dataset.listShow) {
    const pts = places.inList(b.dataset.listShow).map((p) => p.point);
    const bb = bbox(pts);
    map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: page.padding(), maxZoom: 15, duration: 600 });
  } else if (b.hasAttribute('data-list-take')) {
    let name = sharedList.name;
    // Gleichnamige eigene Liste: nicht mischen, sondern „(geteilt)“
    if (places.lists().includes(name) && places.inList(name).length) name = t('wege.places.name_shared', { name });
    const n = places.addList(name, sharedList.items);
    toast(t('wege.places.taken', { n, name }));
    sharedList = null;
    history.replaceState(null, '', './wege.html?tab=orte');
    showList();
  } else if (b.hasAttribute('data-list-drop')) {
    sharedList = null;
    history.replaceState(null, '', './wege.html?tab=orte');
    showList();
  } else if (b.dataset.placeRoute) {
    const p = places.all().find((x) => x.id === b.dataset.placeRoute);
    if (p) location.href = `./index.html?to=${p.point[0].toFixed(5)},${p.point[1].toFixed(5)}`;
  } else {
    const p = places.all().find((x) => x.id === b.closest('tr').dataset.place);
    if (p) map.flyTo({ center: p.point, zoom: Math.max(map.getZoom(), 15), padding: page.padding(), duration: 800 });
  }
});

/** ⋮ an der Zeile: Menü, ohne die Tour zu öffnen */
const dots = (tk) => `<button type="button" class="row-more" data-more="${esc(tk.id)}" aria-haspopup="menu" title="${t('wege.actions.more')}"><span class="msr">more_vert</span></button>`;

function paintGroups() {
  const box = $('.wege-groups', content);
  if (!box) return;
  if (tab === 'orte') { paintOrte(box); return; }
  if (tab === 'bahn') {
    const list = visibleConns();
    const now = Date.now();
    const row = (c) => `<tr data-conn="${esc(c.id)}" tabindex="0">
      <td class="w-icon"><span class="msr" style="color:#1a73e8">directions_transit</span></td>
      <td class="w-name"><strong>${esc(connName(c))}</strong><small>${DATE.format(c.dep)} · ${TIME.format(c.dep)}–${TIME.format(c.arr)} · ${changesText(c)}</small>
        <span class="legs">${c.legs.filter((l) => !l.walk).map(legBadge).join(' ')}</span></td>
      <td class="w-num">${fmtDuration((c.arr - c.dep) / 1000)}</td>
    </tr>`;
    const next = list.filter((c) => c.arr >= now), past = list.filter((c) => c.arr < now).reverse();
    setHtml(box, (next.length ? `<details class="wege-year" ${fold('next')}>
        <summary><span class="msr" style="color:#1a73e8">schedule</span><strong>${t('wege.conn.next')}</strong><small>${t('wege.conn.count', { n: next.length })}</small></summary>
        <table class="wege-table conn-table"><tbody>${next.map(row).join('')}</tbody></table></details>` : '')
      + (past.length ? `<details class="wege-year" ${fold('past', false)}>
        <summary><span class="msr" style="color:var(--muted)">history</span><strong>${t('wege.conn.past')}</strong><small>${t('wege.conn.count', { n: past.length })}</small></summary>
        <table class="wege-table conn-table"><tbody>${past.map(row).join('')}</tbody></table></details>` : '')
      + (conns.length && !list.length ? `<p class="muted">${t('wege.none_for', { q: esc(query.bahn) })}</p>` : ''));
  } else if (tab === 'geplant') {
    const list = visiblePlanned();
    const by = new Map(Object.keys(GROUP).map((k) => [k, []]));
    for (const tk of list) by.get(groupKey(tk)).push(tk);
    setHtml(box, [...by].filter(([, ts]) => ts.length).map(([k, ts]) => {
      const g = GROUP[k];
      const sum = ts.reduce((a, tk) => a + (tk.stats?.length ?? 0), 0);
      return `<details class="wege-year" ${fold(k)}>
        <summary><span class="msr" style="color:${g.color}">${g.icon}</span><strong>${g.label}</strong>
          <small>${t('wege.planned.sum', { n: ts.length, km: km(sum) })}</small></summary>
        <table class="wege-table"><tbody>${ts.map((tk) => `
          <tr data-tour="${esc(tk.id)}" tabindex="0">
            <td class="w-icon"><span class="msr" data-mark="${PROFILES[tk.profile]?.mark ?? ''}" style="color:${tk.collab ? COLLAB_BLUE : g.color}">${PROFILES[tk.profile]?.icon ?? g.icon}</span></td>
            <td class="w-name"><strong>${esc(tk.name || t('wege.default_tour'))}</strong>${tk.collab ? collabChip(tk.collab) : ''}<small>${esc([PROFILES[tk.profile]?.label, tk.fixed ? t('wege.planned.fixed') : '', tk.updated ? SHORT.format(tk.updated) : ''].filter(Boolean).join(' · '))}</small></td>
            <td class="w-num">${tk.stats?.length ? fmtDistance(tk.stats.length) : '–'}<small>${tk.stats?.ascent ? t('wege.planned.ascent', { v: tk.stats.ascent }) : ''}</small></td>
            <td class="w-more">${dots(tk)}</td>
          </tr>`).join('')}</tbody></table>
      </details>`;
    }).join('') + (planned.length && !list.length ? `<p class="muted">${t('wege.none_for', { q: esc(query.geplant) })}</p>` : ''));
  } else {
    const list = visible();
    const searching = !!norm(query.wege).trim() || filtered();
    const head = $('.wege-head-box', content);
    if (head) setHtml(head, viewChips());
    $('[data-list="filter"]', content)?.setAttribute('aria-pressed', String(!!head?.childElementCount));
    const byYear = new Map();
    // Noch nicht eingelesen: mit Namen und Datum schon dabei, solange nicht nach Art, Tag oder Zeitraum gefiltert ist
    const words = norm(query.wege).trim();
    const wait = filtered() ? [] : coming.filter((x) => !words || norm(`${x.name} ${LONG.format(x.start)}`).includes(words));
    const rowWait = (x) => `
          <tr data-incoming="${esc(x.key)}" tabindex="0" class="incoming">
            <td class="w-icon"><span class="msr">${x.read ? 'inbox' : x.from === 'health' ? 'monitor_heart' : 'draft'}</span></td>
            <td class="w-name"><strong>${esc(x.name)}</strong><small>${esc(DAY.format(x.start))} · ${x.read ? t('wege.incoming.waiting') : t('wege.incoming.reading')}</small></td>
            <td class="w-num">${x.length ? fmtDistance(x.length) : ''}</td><td class="w-more"></td>
          </tr>`;
    if (wait.length && view.sort === 'date') for (const x of [...list, ...wait].sort((a, b) => (b.start - a.start) * -view.dir)) { const y = yearOf(x); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(x); }
    else for (const tk of list) { const y = yearOf(tk); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(tk); }
    const mark = (icon, title) => `<span class="msr w-mark" title="${title}">${icon}</span>`;
    const tagLine = (tk) => (tagsOf(tk).length ? `<span class="w-tags">${tagsOf(tk).map((x) => `<i>${esc(x)}</i>`).join('')}</span>` : '');
    const rowOf = (tk) => `
          <tr data-id="${esc(tk.id)}" tabindex="0" class="${shownOnMap(tk) ? '' : 'off-map'}">
            <td class="w-icon"><span class="msr" style="color:${colorOf(tk)}">${iconOf(tk)}</span></td>
            <td class="w-name"><strong>${esc(tk.name || t('wege.default_way'))}</strong><small>${esc([view.sort === 'date' ? DAY.format(tk.start) : SHORT.format(tk.start), originOf(tk)].filter(Boolean).join(' · '))}${
              hasValues(tk) ? mark('monitor_heart', t('wege.row.health')) : ''}${tk.pin ? mark('offline_pin', t('wege.row.pinned')) : ''}${
              tk.stub ? mark('folder', t('wege.row.stub')) : ''}${shownOnMap(tk) ? '' : mark('visibility_off', t('wege.look.hidden'))}</small>${tagLine(tk)}</td>
            <td class="w-num">${view.sort === 'speed' ? tempo(tk, moving(tk) > 0 ? tk.length / moving(tk) : 0) : fmtDistance(tk.length)}<small>${fmtDuration(moving(tk))}</small></td>
            <td class="w-more">${picking ? `<input type="checkbox" class="row-pick" data-pick="${esc(tk.id)}" ${picking.has(tk.id) ? 'checked' : ''} aria-label="${t('wege.row.compare')}">` : dots(tk)}</td>
          </tr>`;
    // Nicht nach Datum: eine Liste, oben die Summe
    if (view.sort !== 'date') {
      const sum = list.reduce((a, tk) => a + tk.length, 0), time = list.reduce((a, tk) => a + moving(tk), 0);
      setHtml(box, (wait.length ? `<table class="wege-table"><tbody>${wait.map(rowWait).join('')}</tbody></table>` : '') + (list.length ? `<p class="muted wege-sum">${t('wege.recorded.sum', { n: list.length, km: km(sum), time: fmtTime(time) })}</p>
        <table class="wege-table"><tbody>${list.map(rowOf).join('')}</tbody></table>`
        : all.length ? `<p class="muted">${t('wege.recorded.none')}</p>` : ''));
      paintPicking();
      paintMap();
      return;
    }
    // Im Jahr nach Monaten, mit Strecke
    const months = (rows) => {
      const by = new Map();
      for (const x of rows) { const m = new Date(x.start).getMonth(); if (!by.has(m)) by.set(m, []); by.get(m).push(x); }
      return [...by.values()].map((xs) => {
        const sum = xs.reduce((a, x) => a + (x.key ? 0 : x.length), 0);
        return `<tr class="w-month"><th colspan="4" scope="colgroup"><span>${MONTH.format(xs[0].start)}</span><span>${sum ? km(sum) : ''}</span></th></tr>${xs.map((x) => (x.key ? rowWait(x) : rowOf(x))).join('')}`;
      }).join('');
    };
    setHtml(box, [...byYear].map(([y, rows]) => {
      const ts = rows.filter((x) => !x.key), waits = rows.length - ts.length;
      const sum = ts.reduce((a, tk) => a + tk.length, 0), time = ts.reduce((a, tk) => a + moving(tk), 0);
      const shown = ts.filter((tk) => shownOnMap(tk)).length;
      return `<details class="wege-year${shown || waits ? '' : ' off-map'}" ${fold(y, shown || waits, searching)}>
        <summary><strong>${y}</strong>
          <small>${t('wege.recorded.sum', { n: ts.length, km: km(sum), time: fmtDuration(time) })}${shown && shown < ts.length ? t('wege.recorded.shown', { n: shown }) : ''}${waits ? t('wege.incoming.sum', { n: waits }) : ''}</small>
          <button type="button" class="year-eye" data-year="${y}" aria-pressed="${shown > 0}"
            title="${shown ? t('wege.recorded.year_hide', { y }) : t('wege.recorded.year_show', { y })}"><span class="msr">${shown ? 'visibility' : 'visibility_off'}</span></button></summary>
        <table class="wege-table"><tbody>${months(rows)}</tbody></table>
      </details>`;
    }).join('') + (all.length && !list.length ? `<p class="muted">${t('wege.recorded.none')}</p>` : ''));
    paintPicking();
  }
  paintMap();
}

content.addEventListener('input', (e) => {
  if (!e.target.matches('.wege-search input')) return;
  query[tab] = e.target.value;
  paintLinkHit();
  paintGroups();
});
/* Ein geteilter WMap-Link in der Suche (Tour, gemeinsam planen, Aufzeichnung): „Link öffnen“ darunter, Enter öffnet */
function paintLinkHit() {
  const b = $('.wege-open-link', content);
  if (b) b.hidden = !linkTarget(query[tab] ?? '');
}
content.addEventListener('submit', (e) => {
  if (!e.target.matches('.wege-search')) return;
  e.preventDefault();
  if (linkTarget(query[tab] ?? '')) openLinkText(query[tab]);
});
content.addEventListener('click', (e) => {
  // Auge am Jahr: alle Wege des Jahres auf der Karte ein- bzw. ausblenden (klappt das Jahr nicht zu)
  const eye = e.target.closest('.year-eye');
  if (eye) {
    e.preventDefault();
    folds.delete(`${tab}:${eye.dataset.year}`);
    trackShow.setYear(Number(eye.dataset.year), eye.getAttribute('aria-pressed') !== 'true');
    paintGroups();
    fitView();
    return;
  }
  const more = e.target.closest('.row-more');
  if (more) { openRowMenu(more); return; }
  const rowDo = e.target.closest('[data-row-do]');
  if (rowDo) { rowAction(rowDo.dataset.rowDo, rowDo.parentElement.dataset.id); return; }
  const tk = e.target.closest('.ent-tabs [role="tab"]');
  if (tk) {
    e.preventDefault();
    if (tk.dataset.tab !== tab) { tab = tk.dataset.tab; showList({ push: true }); fitView(); }
    return;
  }
  const clear = e.target.closest('[data-view-clear]')?.dataset.viewClear;
  if (clear) {
    if (clear === 'show') setShow('all'); else if (clear === 'sort') Object.assign(view, { sort: 'date', dir: -1 }); else view[clear] = '';
    viewChanged();
    return;
  }
  const listDo = e.target.closest('[data-list]')?.dataset.list;
  // Alle sichtbaren (Filter, Suche) zum Vergleich ankreuzen – nochmal: keinen
  if (listDo === 'pick-all' && picking) {
    const ids = visible().map((x) => x.id);
    if (ids.every((id) => picking.has(id))) picking.clear(); else ids.forEach((id) => picking.add(id));
    paintGroups();
    return;
  }
  if (listDo === 'filter') { pickFilter(); return; }
  if (listDo === 'open-typed') { openLinkText(query[tab]); return; }
  if (listDo === 'compare-cancel') { picking = null; showList(); return; }
  if (listDo === 'compare-go' && picking?.size > 1) { openCompare([...picking], { push: true }); return; }
  if (listDo === 'pick-tag' && picking?.size) { tagPicked(); return; }
  const row = e.target.closest('tr[data-id]');
  // Nach langem Tippen kommt beim Loslassen oft noch ein Klick – der wählt nicht gleich wieder ab
  if (row && longPressed && Date.now() - longPressed < 400) { longPressed = 0; return; }
  // Vergleichen: die Zeile kreuzt an, statt den Weg zu öffnen
  if (row && picking) {
    const id = row.dataset.id;
    if (picking.has(id)) picking.delete(id); else picking.add(id);
    const box = $(`.row-pick[data-pick="${CSS.escape(id)}"]`, row);
    if (box) box.checked = picking.has(id);
    paintPicking();
    return;
  }
  const early = e.target.closest('tr[data-incoming]');
  if (early) { openIncoming(early.dataset.incoming); return; }
  if (row) { select(row.dataset.id, { push: true }); return; }
  const trow = e.target.closest('tr[data-tour]');
  if (trow) { selectTour(trow.dataset.tour, { push: true }); return; }
  const crow = e.target.closest('tr[data-conn]');
  if (crow) { selectConn(crow.dataset.conn, { push: true }); return; }
  // Abschnitt einer Verbindung auf- und zuklappen
  const leg = e.target.closest('.leg-head');
  if (leg) {
    const li = leg.closest('.leg');
    li.classList.toggle('open');
    leg.setAttribute('aria-expanded', li.classList.contains('open'));
    $('.leg-detail', li).hidden = !li.classList.contains('open');
    return;
  }
  const act = e.target.closest('[data-conn-do]')?.dataset.connDo;
  if (act === 'delete' && selected?.legs) {
    connections.remove(selected.id);
    conns = connections.all();
    toast(t('wege.conn.deleted'));
    backToList();
    return;
  }
});

/* ── Menü an der Zeile ────────────────────────────────────────────────────── */

const itemOf = (id) => (tab === 'geplant' ? planned : all).find((x) => x.id === id);
function openRowMenu(button) {
  const tk = itemOf(button.dataset.more), menu = $('#row-menu', content);
  if (!tk || !menu) return;
  const item = (act, icon, label, cls = '') => `<button type="button" class="${cls}" data-row-do="${act}"><span class="msr">${icon}</span> ${label}</button>`;
  const isTrack = 'start' in tk, shown = isTrack && shownOnMap(tk);
  menu.innerHTML = (isTrack ? item('eye', shown ? 'visibility_off' : 'visibility', shown ? t('wege.row.hide') : t('wege.row.show')) : '')
    + item('rename', 'edit', t('wege.row.rename'))
    + item('share', 'share', t('wege.actions.share'))
    + (isTrack ? item('compare', 'compare_arrows', t('wege.actions.compare')) : '')
    + item('delete', 'delete', t('common.delete'), 'danger');
  menu.dataset.id = tk.id;
  menu.opener = button;
  menu.showPopover();
}
content.addEventListener('scroll', () => { const m = $('#row-menu', content); if (m?.matches(':popover-open')) m.hidePopover(); }, { passive: true });

async function rowAction(act, id) {
  $('#row-menu', content)?.hidePopover();
  const tk = itemOf(id);
  if (!tk) return;
  const isTrack = 'start' in tk;
  if (act === 'eye') {
    await tracks.put({ ...withShown(tk, !shownOnMap(tk)), updated: Date.now() });
    await load();
    refreshList();
  } else if (act === 'rename') {
    const v = await ask({ icon: 'edit', title: t('wege.row.rename'), html: `<input type="text" name="name" maxlength="120" aria-label="${t('wege.view.sort.name')}" value="${esc(tk.name ?? '')}">`,
      buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('common.save'), primary: true }], read: (dlg) => ({ name: dlg.querySelector('input').value.trim() }) });
    if (!v?.name || v.name === tk.name) return;
    // Selbst benannt: WMap vergibt keinen Namen mehr (data/auto-name.js)
    if (isTrack) await tracks.put({ ...(itemOf(id) ?? tk), name: v.name, nameAuto: v.name, updated: Date.now() }); else tours.save({ ...tk, name: v.name });
    await load();
    refreshList();
  } else if (act === 'share') {
    if (!isTrack) { shareTour(tk); return; }
    // Liegt sie nur im Ordner: erst ganz holen
    const full = await tracks.full(tk).catch(() => null);
    if (full) shareTrack(full); else toast(t('wege.track.need_folder'));
  } else if (act === 'compare') {
    picking = new Set([id]);
    const y = content.scrollTop;
    showList({ quiet: true });
    content.scrollTop = y;
    toast(t('wege.pick.more'));
  } else if (act === 'delete' && await askDelete(tk)) {
    await load();
    refreshList();
    fitView();
  }
}
const shareTour = (tk) => share({ title: tk.name, text: tk.name, url: async () => `${pageUrl('tour.html')}#t=${await encodeShare(tk)}` }, toast);
/** Nachfragen und löschen → gelöscht? */
async function askDelete(tk) {
  const isTrack = 'start' in tk;
  const v = await ask({ icon: 'delete', title: t('wege.delete.title', { name: tk.name || (isTrack ? t('wege.default_way') : t('wege.default_tour')) }), text: isTrack ? t('wege.delete.track') : t('wege.delete.tour'),
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('common.delete'), primary: true }] });
  if (v !== 'yes') return false;
  if (isTrack) await tracks.remove(tk.id); else tours.remove(tk.id);
  return true;
}

content.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.matches('tr[data-incoming]')) openIncoming(e.target.dataset.incoming);
  if (e.target.matches('tr[data-id]')) select(e.target.dataset.id, { push: true });
  if (e.target.matches('tr[data-tour]')) selectTour(e.target.dataset.tour, { push: true });
  if (e.target.matches('tr[data-conn]')) selectConn(e.target.dataset.conn, { push: true });
});
content.addEventListener('mouseover', (e) => {
  const tr = e.target.closest('tr[data-id], tr[data-tour], tr[data-conn]');
  hover(tr?.dataset.id ?? tr?.dataset.tour ?? tr?.dataset.conn ?? null);
});
/** Leiste „Vergleichen“: wie viele angekreuzt sind – vergleichen geht ab zwei, ein Tag ab einem */
function paintPicking() {
  const bar = $('.compare-bar', content);
  if (!bar || !picking) return;
  const n = picking.size;
  $('.compare-count', bar).textContent = n ? t('wege.pick.count', { n }) : t('wege.pick.none');
  $('[data-list="compare-go"]', bar).disabled = n < 2;
  $('[data-list="pick-tag"]', bar).disabled = n < 1;
}

/*
 * Lange auf eine Zeile tippen (oder die Maus halten): auswählen statt öffnen – die Liste geht in den Modus
 * „Vergleichen“ mit dieser Zeile angekreuzt; weitere kreuzt ein kurzer Tipp an. Bewegt sich der Finger (scrollen),
 * zählt es nicht.
 */
const LONG_MS = 500;
let longPressed = 0;                  // Zeit des Loslassens nach langem Tippen (0: keins)
let pressTimer = null, pressAt = null;
content.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.wege-table tr[data-id]');
  if (!row || tab !== 'wege' || selected || e.button > 0 || e.target.closest('button, input, a')) return;
  pressAt = [e.clientX, e.clientY];
  longPressed = 0;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    pressTimer = null;
    longPressed = -1;                 // läuft – beim Loslassen die Zeit
    navigator.vibrate?.(15);
    const id = row.dataset.id;
    if (!picking) {
      // Die Leiste kommt über der Liste dazu – die gedrückte Zeile bleibt, wo der Finger ist
      const at = row.getBoundingClientRect().top, y = content.scrollTop;
      picking = new Set([id]);
      showList();
      const now = content.querySelector(`tr[data-id="${CSS.escape(id)}"]`);
      content.scrollTop = y + (now ? now.getBoundingClientRect().top - at : 0);
      return;
    }
    if (picking.has(id)) picking.delete(id); else picking.add(id);
    const box = $(`.row-pick[data-pick="${CSS.escape(id)}"]`, row);
    if (box) box.checked = picking.has(id);
    paintPicking();
  }, LONG_MS);
});
const pressEnd = () => { clearTimeout(pressTimer); pressTimer = null; };
content.addEventListener('pointermove', (e) => { if (pressTimer && pressAt && Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) > 10) pressEnd(); });
content.addEventListener('pointerup', () => { pressEnd(); if (longPressed === -1) longPressed = Date.now(); });
content.addEventListener('pointercancel', pressEnd);
// Langes Tippen öffnet am Handy sonst das Kontextmenü (Link kopieren …)
content.addEventListener('contextmenu', (e) => { if (e.target.closest('.wege-table tr[data-id]') && tab === 'wege') e.preventDefault(); });

/** Allen angekreuzten einen Tag geben – gespeichert wie im Weg selbst (auch in der GPX-Datei) */
async function tagPicked() {
  const ids = [...picking];
  const tag = await askTag(allTags());
  if (!tag) return;
  let n = 0;
  for (const id of ids) {
    const tk = await tracks.get(id).catch(() => null);
    if (!tk || tagsOf(tk).includes(tag)) continue;
    await tracks.put({ ...tk, tags: [...tagsOf(tk), tag], updated: Date.now() });
    n += 1;
  }
  await load();
  paintGroups();
  toast(n ? t('wege.pick.tagged', { tag, n }) : t('wege.pick.had_tag', { tag }));
}

/**
 * Wege vergleichen (pages/wege-compare.js) – liegen sie nur im Ordner, erst ganz holen. `focus`: der aktuelle (sonst
 * der neueste); `same`: gleiche Strecke vom Weg aus (Stufen oben). Ein anderer als aktueller (Auswahl, Doppelklick
 * auf der Karte) ist ein neuer Eintrag im Verlauf, Zurück führt wieder zum vorigen; andere Touren im Vergleich
 * (Mehrfachauswahl) ersetzen den Eintrag.
 */
async function openCompare(ids, { push = false, replace = false, focus = null, same = null } = {}) {
  stopEdit();
  tab = 'wege';
  selected = null;
  const url = `./wege.html?compare=${ids.map(encodeURIComponent).join(',')}${focus ? `&focus=${encodeURIComponent(focus)}` : ''}${same ? `&same=${encodeURIComponent(same)}` : ''}`;
  if (push) history.pushState({ wege: 1, compare: ids, focus, same }, '', url);
  else if (replace) history.replaceState({ ...history.state, compare: ids, focus, same }, '', url);
  const cards = ids.map((id) => all.find((tk) => tk.id === id)).filter(Boolean);
  const own = same && all.find((tk) => tk.id === same);
  document.title = t('wege.window_title', { name: own ? t('wege.compare.same_route') : t('wege.compare.title') });
  if (own) page.header(own.name || t('wege.compare.same_route'), backToList, { icon: 'compare_arrows', color: colorOf(own) });
  else page.header(t('wege.compare.title'), backToList);
  if (cards.length < 2) { toast(t('wege.compare.need_two')); showList(); return; }
  content.innerHTML = `<p class="muted">${t('wege.compare.loading')}</p>`;
  page.open();
  const list = [];
  for (const c of cards) {
    try { list.push(c.stub ? await tracks.full(c) : c); } catch { toast(t('wege.compare.folder_away', { name: c.name || t('wege.default_way') })); }
  }
  if (list.length < 2) { showList(); return; }
  comparing = list;
  compareFocus = list.some((tk) => tk.id === focus) ? focus : list.reduce((a, b) => (b.start > a.start ? b : a)).id;
  compareSame = own ? same : null;
  picking = null;
  compareView = paintCompare(content, list, {
    focus: compareFocus, same: !!own, pool: all,
    onHover: (id) => compareHover(id),
    onSwitch: (id) => openCompare(ids, { push: true, focus: id, same: compareSame }),
    onSet: (next) => {
      if (next.length < 2) toast(t('wege.compare.need_two'));
      openCompare(next.length < 2 ? ids : next, { replace: true, focus: compareFocus, same: compareSame });
    },
  });
  if (own) paintSameLevels(own);
  paintMap();
  fitView();
}

/* Karte im Vergleich: der aktuelle Weg kräftig in seiner Farbe, die anderen schmal und grau, der unter der Maus dunkler */
// Vergleich: die eigene Tour blau, die angetippte orange, die übrigen grau. Neben einer gewählten Tour sind alle anderen blassgrau
const CMP_GREY = '#868e96', CMP_HOT = '#f08c00', CMP_OWN = '#1a73e8', REST = '#9aa0a6';
const SEL_WIDTH = ['interpolate', ['linear'], ['zoom'], 6, 3.5, 14, 7];
const SEL_CASING = ['interpolate', ['linear'], ['zoom'], 6, 6, 14, 12];
let compareHot = null;              // Weg, der gerade hervorgehoben ist
function compareHover(id) {
  compareHot = id;
  if (!map.getLayer('weg-sel') || !comparing) return;
  const hot = ['==', ['get', 'id'], id ?? ''];
  const strong = ['any', hot, ['==', ['get', 'id'], compareFocus ?? '']];
  map.setPaintProperty('weg-sel', 'line-width', ['case', hot, 6, ['==', ['get', 'id'], compareFocus ?? ''], 6, 3]);
  map.setPaintProperty('weg-sel', 'line-color', ['case', hot, CMP_HOT, ['get', 'color']]);
  map.setPaintProperty('weg-sel', 'line-opacity', ['case', strong, 1, 0.8]);
  map.setPaintProperty('weg-sel-casing', 'line-width', ['case', strong, 10, 5]);
  // Die hervorgehobene obenauf
  map.setLayoutProperty('weg-sel', 'line-sort-key', ['case', hot, 2, ['==', ['get', 'id'], compareFocus ?? ''], 1, 0]);
}

/**
 * GPX- und FIT-Dateien übernehmen (gewählt oder hineingezogen) – als aufgezeichnete Touren (`gpx`) oder geplante
 * (`gpx-tour`). Aufzeichnungen: mehrere bzw. solche, die es schon gibt, mit der Rückfrage (ui/import-ask.js);
 * Dateien ohne Zeiten werden geplante Touren.
 */
async function importFiles(files, kind) {
  try {
    const read = await readFiles(await Promise.all(files.map((f) => fileOf(f))));
    const bad = read.filter((f) => f.error).length;
    const plan = read.filter((f) => !f.error && (kind === 'gpx-tour' || !f.track));
    for (const f of plan) tours.save({ ...f.tour, id: tours.newId(), description: f.tour.description || t('wege.import.description', { name: f.name }) });
    const planned = plan.length ? `${t('wege.import.planned', { n: plan.length })}${kind === 'gpx' ? t('wege.import.no_times') : t('wege.import.original')}` : '';
    const failed = bad ? t('wege.import.failed', { n: bad }) : '';
    if (kind === 'gpx' && read.some((f) => !f.error && f.track)) {
      const out = await importAsk(read);
      toast([out ? importSummary(out) : t('wege.import.nothing'), planned, failed].filter(Boolean).join(' · '));
    } else toast([planned, failed].filter(Boolean).join(' · ') || t('wege.import.no_tour'));
  } catch (err) { toast(err.message); }
  await load();
  showList();
  fitView();
  autoNames();
}
content.addEventListener('change', async (e) => {
  const inp = e.target.closest('[data-file]');
  if (!inp?.files?.length) return;
  inp.closest('[popover]')?.hidePopover();
  await importFiles([...inp.files], inp.dataset.file);
  inp.value = '';
});

/*
 * GPX- und FIT-Dateien auf die Seite ziehen, eine oder mehrere: unter „Geplant“
 * werden es Touren, sonst aufgezeichnete Wege (wie „GPX/FIT importieren“).
 */
const dropHint = Object.assign(document.createElement('div'), { className: 'wege-drop', hidden: true });
document.body.append(dropHint);
const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
let dragDepth = 0;
addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  dragDepth += 1;
  dropHint.innerHTML = `<div><span class="msr">upload_file</span><strong>${t('wege.drop.title')}</strong>
    <small>${tab === 'geplant' ? t('wege.drop.planned') : t('wege.drop.recorded')}</small></div>`;
  dropHint.hidden = false;
});
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
addEventListener('dragleave', (e) => { if (hasFiles(e) && (dragDepth -= 1) <= 0) { dragDepth = 0; dropHint.hidden = true; } });
addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dropHint.hidden = true;
  const files = [...e.dataTransfer.files].filter((f) => /\.(gpx|fit)$/i.test(f.name) || /gpx/.test(f.type));
  if (!files.length) { toast(t('wege.drop.bad')); return; }
  const plan = tab === 'geplant';
  if (!plan && tab !== 'wege') tab = 'wege';
  await importFiles(files, plan ? 'gpx-tour' : 'gpx');
});

/* ── Ein aufgezeichneter Weg ──────────────────────────────────────────────── */

let heights = null;
let elevation = null;
// Diagramm-Kilometer je Kilometer der Strecke (das Höhenprofil misst selbst)
let chartScale = 1;

/** Was das Diagramm zeigen kann – Höhe immer, der Rest, wenn gemessen */
const CHARTS = {
  ele: { name: t('wege.charts.ele'), icon: 'landscape' },
  speed: { name: t('wege.charts.speed'), unit: 'km/h', icon: 'speed', color: 'light-dark(#1a73e8, #74a7f5)', decimals: 1 },
  hr: { name: t('wege.charts.hr'), unit: 'bpm', icon: 'favorite', color: 'light-dark(#e03131, #ff8787)' },
  cad: { name: t('wege.charts.cad'), unit: '/min', icon: 'autorenew', color: 'light-dark(#ae3ec9, #e599f7)' },
  pow: { name: t('wege.charts.pow'), unit: 'W', icon: 'bolt', color: 'light-dark(#e8590c, #ffa94d)' },
};
const avg = (a) => { const v = (a ?? []).filter((x) => x > 0); return v.length ? Math.round(v.reduce((x, y) => x + y) / v.length) : null; };
const top = (a) => { const v = (a ?? []).filter((x) => x > 0); return v.length ? Math.max(...v) : null; };

/** Rundenlänge: gewählt (gemerkt), wenn es sie für die Art gibt – sonst 5 km fürs Rad, 1 km zu Fuß, 500 m auf dem Wasser */
const lapSize = (tk) => {
  const o = lapSizes(tk), want = local.get('wmap.lapsize');
  if (o.dist.includes(want) || o.time.includes(want) || (want === 'watch' && o.watch)) return want;
  return o.dist.includes(500) ? 500 : groupKey(tk) === 'foot' || paceOf(tk) ? o.dist[0] : o.dist[2];
};
/** „1 km“, „500 m“, „2 mi“, „5 min“, „1 h“, „Uhr“ */
const lapText = (x) => {
  if (x === 'watch') return t('wege.laps.watch');
  if (typeof x === 'string') { const min = Number(x.slice(1)) / 60; return min % 60 ? `${min} ${t('common.units.min')}` : `${min / 60} ${t('common.units.h')}`; }
  if (x % M_PER_MILE === 0) return `${x / M_PER_MILE} ${t('common.units.mi')}`;
  return x < 1000 ? t('wege.unit.m', { v: x }) : t('wege.unit.km', { v: x / 1000 });
};
/** Zu Fuß als Zeit je km, Rudern je 500 m, Schwimmen je 100 m – sonst km/h (track-look.js paceOf) */
const tempo = (tk, mps) => fmtTempo(paceOf(tk), mps);
/** Höhe in der eingestellten Einheit */
const fmtHeight = (m) => (imperial() ? `${Math.round(m / M_PER_FOOT)} ${t('common.units.ft')}` : t('wege.unit.m', { v: Math.round(m) }));
const num1 = (v) => v.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Wert in Bewegung, klein dahinter der mit Pausen – sind sie gleich, nur einer: „5:33 / 6:38“ */
const pair = (a, b) => (a === b || b == null ? a : `${a} <small class="with-pauses">/ ${b}</small>`);

async function select(id, { push = false } = {}) {
  stopEdit();
  closeExt();
  const card = all.find((x) => x.id === id);
  if (!card) { showList(); return; }
  tab = 'wege';
  selected = card;
  heights = null;
  elevation = null;
  chartScale = 1;
  showLap(null);
  if (push) history.pushState({ wege: 1, id }, '', `./wege.html?id=${encodeURIComponent(id)}`);
  document.title = t('wege.window_title', { name: card.name || t('wege.default_way') });
  trackHeader(card);
  // Liegt der Weg nur im Ordner (Karteikarte): erst zeigen, was die App weiß, dann alle Punkte holen
  let tk = card, missing = '';
  devLog('Tour geöffnet:', card.name || card.id, card.stub ? '(liegt nur im Ordner)' : '(ganz in der App)');
  if (card.stub) {
    paintTrack(card, t('wege.track.fetching'));
    const watch = folderWatch();
    try { tk = await tracks.full(card, watch.step); } catch (err) { missing = t('wege.track.missing', { error: folderError(err.message) }); }
    const took = watch.done(!missing);
    devLog(missing || 'Tour geholt.', took, selected !== card ? '– inzwischen etwas anderes gewählt, nicht gezeigt' : '');
    if (selected !== card) return;
    selected = tk;
    folderPaint = { id: tk.id, before: performance.now(), took };
  }
  paintTrack(tk, missing);
  paintSame(tk);
  if (tk.stub) return;
  paintCharts(tk);
  paintLaps(tk);
  if (folderPaint?.id === tk.id) {
    devLog('Tour gezeigt:', `${folderPaint.took} · anzeigen ${secs(performance.now() - folderPaint.before)}`);
    folderPaint = null;
  }
  showElevation(trackCoords(tk), tk, (h) => {
    if (editing) return;
    paintHeights(h);
    // Steigung und Höhe gibt es erst jetzt
    const grad = paintLegend(tk);
    if (map.getLayer('weg-sel')) paintLine(tk, grad);
    paintCharts(tk);
    paintLaps(tk);
  });
  // Aus Health Connect übernommen, aber noch ohne Puls & Co.: nachladen
  if (tk.kind === 'health' && healthAvailable && !tk.source?.values && !tk.original) {
    refreshHealthValues(tk).then(async (next) => {
      if (!next) return;
      await load();
      if (selected?.id === tk.id) select(tk.id);
    }).catch(() => {});
  }
}

/**
 * Angetippt, bevor WMap sie eingelesen hat: genau diese Tour jetzt holen – Datei aus dem Ordner bzw. Strecke aus Health
 * Connect – und zeigen. Ist sie inzwischen übernommen, gleich die richtige.
 */
async function openIncoming(key) {
  const x = coming.find((r) => r.key === key);
  if (!x) return;
  const row = content.querySelector(`tr[data-incoming="${CSS.escape(key)}"]`);
  row?.classList.add('busy');
  try {
    const tk = { ...await (x.from === 'health' ? peekHealth(x.session) : folder.peek(x.path)), incoming: x };
    if (!row?.isConnected && selected) return;
    const done = (await tracks.all()).find((o) => sameTrack(o, tk));
    if (done) { await load(); select(done.id, { push: true }); return; }
    if (!tk.name) tk.name = x.name;
    stopEdit();
    selected = tk;
    heights = null; elevation = null; chartScale = 1;
    showLap(null);
    history.pushState({ wege: 1, incoming: key }, '', './wege.html');
    document.title = t('wege.window_title', { name: tk.name });
    trackHeader(tk);
    paintTrack(tk);
    content.scrollTop = 0;
    paintCharts(tk);
    paintLaps(tk);
    showElevation(trackCoords(tk), tk, () => { paintCharts(tk); paintLaps(tk); });
  } catch (err) { toast(t('wege.incoming.failed', { name: x.name, error: err.message })); } finally { row?.classList.remove('busy'); }
}
/** Die gezeigte Tour ist inzwischen eingelesen: auf die richtige wechseln, ohne dass sich die Ansicht sonst ändert */
function settleIncoming() {
  const done = selected?.incoming && all.find((o) => sameTrack(o, selected));
  if (done) { history.replaceState({ wege: 1, id: done.id }, '', `./wege.html?id=${encodeURIComponent(done.id)}`); select(done.id); }
  return !!done;
}

/* Zeitmessung beim Holen aus dem Ordner – nur fürs Protokoll der Debug-Fassung (core/devlog.js): jeder Schritt,
   bevor er beginnt, und am Ende die Dauer jedes Schritts. In der Ansicht steht davon nichts. */
let folderPaint = null;
const secs = (ms) => { const digits = ms < 9950 ? 1 : 0; return `${(ms / 1000).toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })} s`; };
// Steht mitten im Satz: klein, wenn es unsere eigene Meldung zum Ordner ist
const folderError = (m) => ([t('sync.folder.error.not_connected'), t('sync.folder.error.unreachable')].includes(m) ? m[0].toLocaleLowerCase(locale) + m.slice(1) : m);
function folderWatch() {
  const steps = [], t0 = performance.now();
  let sync = false, file = '';
  return {
    step(name, info = {}) {
      devLog(`Tour aus dem Ordner: ${name} beginnt`, info.path ?? '', info.sync ? '(Abgleich läuft)' : '');
      steps.push({ name, at: performance.now() });
      if (info.sync) sync = true;
      if (info.kb != null) file = `, ${info.kb} kB`;
    },
    done(ok) {
      const end = performance.now();
      const parts = steps.map((s, i) => `${s.name} ${secs((steps[i + 1]?.at ?? end) - s.at)}`);
      return `${ok ? 'Aus dem Ordner in' : 'Versucht'} ${secs(end - t0)}${file}${sync ? ', während der Abgleich lief' : ''}: ${parts.join(' · ')}`;
    },
  };
}

/**
 * Gleiche Strecke schon öfter – in derselben Art (Lauf mit Lauf)? Dann im Weg nur eine Zeile „Mit 3 Touren
 * vergleichen“ (data/same-route.js). Wie streng
 * „gleich“ ist (Genau, Ähnlich, Grob), wählt man im Vergleich oben; gemerkt. Findet die gemerkte Stufe nichts, gilt
 * die strengste, die etwas findet.
 */
const SAME_KEY = 'wmap.sameLevel';
function sameFor(tk) {
  // Nur dieselbe Art: zu einem Lauf nur Läufe, keine Spaziergänge auf derselben Runde.
  // Grob zuerst (das Meiste) – Ähnlich und Genau suchen nur darin
  const rough = sameRoutes(tk, all.filter((x) => sportKey(x) === sportKey(tk)), 'rough');
  const found = Object.fromEntries(Object.keys(SAME_LEVELS).map((k) => [k, k === 'rough' ? rough : sameRoutes(tk, rough, k)]));
  let level = local.get(SAME_KEY) ?? 'exact';
  if (!found[level]?.length) level = Object.keys(SAME_LEVELS).find((k) => found[k].length) ?? 'exact';
  return { found, level, same: found[level] };
}
function paintSame(tk) {
  const box = $('.weg-same', content);
  if (!box || tk.shared) return;
  const { same } = sameFor(tk);
  box.hidden = !same.length;
  if (!same.length) return;
  box.innerHTML = `<button type="button" class="weg-same-go" data-do="same"><span class="msr">compare_arrows</span>
    <span>${t('wege.same.go', { n: same.length })}</span><span class="msr">chevron_right</span></button>`;
  box.dataset.ids = [tk.id, ...same.map((x) => x.id)].join(',');
}
/** Im Vergleich der gleichen Strecke oben: wie streng gleich – mit der Zahl je Stufe; ein Tipp vergleicht neu */
function paintSameLevels(own) {
  const { found, level } = sameFor(own);
  const row = Object.assign(document.createElement('div'), { className: 'chip-row same-level', role: 'group' });
  row.setAttribute('aria-label', t('wege.same.label'));
  row.innerHTML = Object.entries(SAME_LEVELS).map(([k, lv]) => `
    <button type="button" class="chip" data-same-level="${k}" aria-pressed="${k === level}" ${found[k].length ? '' : 'disabled'}
      title="${t('wege.same.title', { n: found[k].length, near: lv.near, len: Math.round(lv.len * 100) })}">${lv.label} <small>${found[k].length}</small></button>`).join('');
  content.prepend(row);
}
content.addEventListener('click', (e) => {
  const lv = e.target.closest('[data-same-level]')?.dataset.sameLevel;
  const own = compareSame && all.find((tk) => tk.id === compareSame);
  if (!lv || !own) return;
  local.set(SAME_KEY, lv);
  const { same } = sameFor(own);
  const ids = [own.id, ...same.map((x) => x.id)];
  if (same.length) openCompare(ids, { focus: ids.includes(compareFocus) ? compareFocus : own.id, same: own.id, replace: true });
});

/* Farbe der Linie: Tempo, Steigung, Puls, Höhe oder einfarbig – gemerkt; fehlt das Gemerkte, gilt das Tempo */
const COLOR_KEY = 'wmap.trackColor';
const colorName = (k) => (k === 'plain' ? t('wege.color.plain') : k === 'grade' ? t('wege.color.grade') : t(`wege.charts.${k}`));
const noGradient = () => { for (const id of ['weg-sel', 'weg-sel-casing']) map.setPaintProperty(id, 'line-gradient', undefined); };
/** Linie des gewählten Wegs färben: Verlauf oder eine Farbe. Über Lücken (herausgeschnitten) ist sie unsichtbar. */
function paintLine(tk, grad, color = colorOf(tk)) {
  const line = tk.gaps?.length && !tk.stub ? lineOf(tk) : null;
  if (!line) {
    noGradient();
    if (grad) map.setPaintProperty('weg-sel', 'line-gradient', grad); else map.setPaintProperty('weg-sel', 'line-color', color);
    return;
  }
  const whole = line.geo.at(-1) || 1;
  const holes = tk.gaps.map((g) => [line.geo[g - 1] / whole, line.geo[g] / whole]).filter(([a, b]) => b - a > 4e-5);
  const withHoles = (stops) => {
    const at = (p) => stops.reduce((c, x) => (x[0] <= p ? x[1] : c), stops[0][1]);
    const none = 'rgba(0,0,0,0)', e = 1e-5;
    const out = stops.filter(([p]) => !holes.some(([a, b]) => p >= a && p <= b));
    for (const [a, b] of holes) out.push([a, at(a)], [a + e, none], [b - e, none], [b, at(b)]);
    out.sort((x, y) => x[0] - y[0]);
    return ['interpolate', ['linear'], ['line-progress'], ...out.filter((x, i) => !i || x[0] > out[i - 1][0]).flat()];
  };
  const stops = [];
  for (let i = 3; grad && i < grad.length; i += 2) stops.push([grad[i], grad[i + 1]]);
  map.setPaintProperty('weg-sel', 'line-gradient', withHoles(stops.length ? stops : [[0, color], [1, color]]));
  map.setPaintProperty('weg-sel-casing', 'line-gradient', withHoles([[0, '#fff'], [1, '#fff']]));
}
/** Auswahl und Legende zeichnen → Farbverlauf für die Karte oder null (einfarbig) */
function paintLegend(tk) {
  const box = $('.track-color', content);
  if (!box) return null;
  const modes = colorModes(tk, heights);
  const want = local.get(COLOR_KEY, 'speed');
  const mode = modes.includes(want) ? want : modes[0];
  const c = lineColor(tk, mode, heights);
  box.hidden = modes.length < 2;
  box.innerHTML = `<h3 class="track-color-title">${t('wege.color.label')}</h3><div class="chip-row" role="group" aria-label="${t('wege.color.label')}">${modes.map((k) => `
      <button type="button" class="chip" data-line-color="${k}" aria-pressed="${k === mode}" title="${esc(colorName(k))}"><span class="msr">${COLOR_MODES[k]}</span>${k === 'plain' ? '' : ` ${esc(colorName(k))}`}</button>`).join('')}</div>
    ${c ? `<div class="track-legend"><i></i>${c.stops.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}`;
  return c?.gradient ?? null;
}
content.addEventListener('click', (e) => {
  const mode = e.target.closest('[data-line-color]')?.dataset.lineColor;
  if (!mode || !selected || !('start' in selected)) return;
  local.set(COLOR_KEY, mode);
  const grad = paintLegend(selected);
  paintLine(selected, grad);
});

/* ── Bearbeiten (wege-edit.js) ────────────────────────────────────────────── */

let editing = null;
/** Bearbeiten zu, auch wenn man über die Karte, einen Reiter oder die Zurück-Taste weggeht */
function stopEdit() {
  editing?.close();
  editing = null;
  if (map.getLayer('weg-sel-casing')) map.setPaintProperty('weg-sel-casing', 'line-opacity', 1);
}
function startEdit(tk) {
  elevation = null;
  showHover(map, null);
  showLap(null);
  markers.forEach((m) => m.remove());
  markers = [];
  map.getSource('weg-km')?.setData({ type: 'FeatureCollection', features: [] });
  // Die Vorschau liegt über dem Weg – sein Farbverlauf stört darunter
  for (const id of ['weg-sel', 'weg-sel-casing']) if (map.getLayer(id)) map.setPaintProperty(id, 'line-opacity', 0);
  trackHeader({ ...tk, name: t('wege.edit.title'), shared: true }, () => (editing ? editing.leave() : select(tk.id)));
  editing = openEdit({
    tk, all, heights, map, box: content, padding: () => page.padding(),
    onCancel: () => select(tk.id),
    onDone: async ({ track, extra, joined }) => {
      await tracks.put(track);
      for (const x of extra) await tracks.put(x);
      for (const x of joined) await tracks.remove(x.id);
      await load();
      await select(track.id);
      fitView();
      toast(extra.length ? t('wege.edit.done_split', { n: extra.length + 1 }) : t('wege.edit.done'), { action: { label: t('wege.edit.undo'), run: () => restoreTrack(track.id) } });
    },
  });
}
/** Zurück zum Verlauf vor der ersten Änderung: Abgeteiltes verschwindet, Verbundenes steht wieder einzeln da */
async function restoreTrack(id) {
  const tk = all.find((x) => x.id === id);
  const r = tk && undoEdit(tk);
  if (!r) return;
  await tracks.put(r.track);
  for (const x of r.remove) await tracks.remove(x);
  for (const x of r.add) await tracks.put(x);
  await load();
  await select(id);
  fitView();
  toast(t('wege.edit.restored'));
}

/** Dauer in der Kachel: „1:06 h“, unter einer Stunde „52:10 min“ */
const fmtLong = (sec) => { const s = Math.round(sec); return s >= 3600 ? `${fmtSpan(Math.round(s / 60))} ${t('common.units.h')}` : `${fmtSpan(s)} ${t('common.units.min')}`; };
/** „min/km“, „min/500 m“ */
const paceName = (pace) => `${t('common.units.min')}${pace.unit}`;

/** Höhenmeter in den Kacheln – sie kommen erst nach dem Zeichnen */
function paintHeights(h) {
  for (const [cls, k] of [['.st-up', 'ascent'], ['.st-down', 'descent']]) { const el = $(cls, content); if (el) el.textContent = h ? fmtHeight(h[k]) : '–'; }
}

/** Kopf, Zahlen, Aussehen und Knöpfe eines Wegs; `note`: Hinweis, solange bzw. weil die Punkte fehlen */
function paintTrack(tk, note = '') {
  const mv = moving(tk), all_ = Math.max(mv, elapsed(tk)), paused = all_ - mv >= Math.max(PAUSE_MIN, 0.005 * all_);
  // Tempo in Bewegung, dahinter klein mit Pausen
  const v = mv ? tk.length / mv : 0, vAll = paused ? tk.length / all_ : v;
  const hr = (tk.hr ?? []).filter((x) => x > 0);
  const pace = paceOf(tk), beats = cadStat(tk), snow = ['skiing', 'snowboarding'].includes(sportOf(tk));
  const sport = sportOf(tk);
  // Art, die ohne eigene Wahl gälte (Health Connect bzw. Profil) – „Standard“ in der Auswahl
  const { sport: _own, ...plain } = tk;
  const natural = sportOf(plain);
  const color = colorOf(tk);
  const shown = shownOnMap(tk);
  const topSpeed = `<div><strong>${tk.top ? Math.round(speedOf(tk.top)) : '–'}</strong><small>${t('wege.stats.max_kmh').replace(t('common.units.kmh'), speedUnit())}</small></div>`;
  content.innerHTML = `
    ${tk.imported ? `<p class="muted weg-note"><span class="msr">upload_file</span> ${t('wege.track.opened')}</p>` : tk.shared ? `<p class="muted weg-note"><span class="msr">share</span> ${t('wege.track.shared')}</p>` : ''}
    ${note ? `<p class="muted weg-note weg-folder"><span class="msr">folder</span><span>${esc(note)}</span></p>` : ''}
    <div class="weg-head">
      <p class="weg-when">${HEAD.format(tk.start)} · ${t('wege.track.time', { from: TIME.format(tk.start), to: TIME.format(tk.end) })}</p>
      <p class="muted">${esc([sport && !originOf(tk).includes(sportName(sport)) ? sportName(sport) : '', originOf(tk)].filter(Boolean).join(' · '))}${tk.kind === 'health' ? t('wege.track.from_health') : ''}
        ${tk.from || tk.to ? `<br>${esc([tk.from, tk.to].filter(Boolean).map((x) => x.split(',')[0]).join(' → '))}` : ''}</p>
      ${tk.imported || tk.shared || tk.incoming ? '' : `<div class="chip-row weg-tags" role="group" aria-label="${t('wege.tags.label')}">
        ${tagsOf(tk).map((x) => `<button type="button" class="chip" data-tag-del="${esc(x)}" aria-pressed="true" title="${t('wege.tags.remove')}">${esc(x)} <span class="msr">close</span></button>`).join('')}
        <button type="button" class="chip" data-tag-add><span class="msr">add</span> ${t('wege.tags.add')}</button></div>`}
    </div>
    <section class="track-color" hidden></section>
    <div class="weg-time" style="--part:${(mv / (all_ || 1) * 100).toFixed(1)}%">
      <p><strong>${fmtLong(mv)}</strong>${paused ? ` <span>/ ${fmtLong(all_)}</span>` : ''}</p>
      ${paused ? '<i aria-hidden="true"></i>' : ''}
      <small>${paused ? t('wege.stats.moving_pauses') : t('wege.stats.moving')}</small>
    </div>
    <div class="weg-stats">
      <div><strong>${fmtDistance(tk.length)}</strong><small>${t('wege.stats.length')}</small></div>
      ${pace ? `<div><strong>${v ? pair(fmtSpan(pace.per / v), fmtSpan(pace.per / vAll)) : '–'}</strong><small>${t('wege.stats.avg', { name: esc(paceName(pace)) })}</small></div>` : ''}
      <div><strong>${v ? pair(num1(speedOf(v)), num1(speedOf(vAll))) : '–'}</strong><small>${t('wege.stats.avg_kmh').replace(t('common.units.kmh'), speedUnit())}</small></div>
      ${topSpeed}
      ${tk.stub ? '' : `<div><strong class="st-up">…</strong><small>${t('wege.stats.up')}</small></div>`}
      ${hr.length ? `<div><strong>${avg(hr)}</strong><small>${t('wege.stats.avg_hr')}</small></div>
        <div><strong>${top(hr)}</strong><small>${t('wege.stats.max_hr')}</small></div>` : ''}
      ${beats ? `<div><strong>${beats.value.toLocaleString(locale)}</strong><small>${beats.sum ? t(`wege.stats.sum.${beats.kind}`) : t('wege.stats.avg', { name: esc(cadName(tk)) })}</small></div>` : ''}
      ${snow && !tk.stub ? `<div><strong class="st-down">…</strong><small>${t('wege.stats.run_down')}</small></div>` : ''}
      ${avg(tk.pow) ? `<div><strong>${t('wege.stats.watt', { v: avg(tk.pow) })}</strong><small>${t('wege.stats.avg_pow')}</small></div>` : ''}
    </div>
    <div class="elevation"></div>
    <section class="weg-laps" hidden></section>
    <div class="weg-same" hidden></div>
    <details class="weg-look" ${lookOpen && !tk.shared ? 'open' : 'hidden'}>
      <summary><span class="msr">palette</span><span class="weg-look-title">${t('wege.look.title')}</span>
        <small><i class="weg-look-dot" style="--c:${esc(color)}"></i>${esc([sportName(sport), shown ? '' : t('wege.look.hidden'), tk.pin ? t('wege.look.pinned') : ''].filter(Boolean).join(' · '))}</small>
        <span class="msr weg-look-arrow">expand_more</span></summary>
      <label class="weg-sport"><span>${t('wege.look.sport.title')}</span>
        <select name="sport" aria-label="${t('wege.look.sport.label')}">
          <option value="">${natural ? t('wege.look.sport.standard', { name: esc(sportName(natural)) }) : t('wege.look.sport.none')}</option>
          ${SPORTS.filter((k) => k !== natural).map((k) => `<option value="${k}" ${tk.sport === k ? 'selected' : ''}>${esc(sportName(k))}</option>`).join('')}
        </select>
      </label>
      <div class="weg-colors" role="group" aria-label="${t('wege.look.color.label')}">
        <span>${t('wege.look.color.title')}</span>
        <button type="button" class="swatch auto" data-color="" aria-pressed="${!tk.color}" title="${t('wege.look.color.auto', { name: esc(sportName(sport)) })}" style="--c:${sportColor(sport)}"><span class="msr">auto_awesome</span></button>
        ${COLORS.map((c) => `<button type="button" class="swatch" data-color="${c}" aria-pressed="${tk.color === c}" title="${c}" style="--c:${c}"></button>`).join('')}
        <label class="swatch pick" title="${t('wege.look.color.own')}" style="--c:${tk.color && !COLORS.includes(tk.color) ? tk.color : 'transparent'}" aria-pressed="${!!tk.color && !COLORS.includes(tk.color)}">
          <span class="msr">colorize</span><input type="color" name="color" value="${color}" aria-label="${t('wege.look.color.own')}"></label>
      </div>
      <div class="chip-row weg-flags">
        <button type="button" class="chip" data-flag="map" aria-pressed="${shown}"><span class="msr">${shown ? 'visibility' : 'visibility_off'}</span> ${t('wege.look.on_map')}</button>
        ${folderOn ? `<button type="button" class="chip" data-flag="pin" aria-pressed="${!!tk.pin}" title="${t('wege.look.pin_title')}"><span class="msr">offline_pin</span> ${t('wege.row.pinned')}</button>` : ''}
      </div>
    </details>
    <div class="weg-actions${tk.shared || tk.imported || tk.incoming ? '' : ' tiles'}">${tk.incoming ? (tk.incoming.read ? `
      <button type="button" class="button primary" data-do="take"><span class="msr">download_done</span> ${t('wege.incoming.take')}</button>` : `
      <p class="muted"><span class="msr spin">progress_activity</span> ${t('wege.incoming.note')}</p>`) : tk.imported ? `
      <button type="button" class="button primary" data-do="keep"><span class="msr">directions_walk</span> ${t('wege.actions.save_track')}</button>
      <button type="button" class="button" data-do="plan" title="${t('wege.actions.plan_title')}"><span class="msr">edit_road</span> ${t('wege.actions.open_plan')}</button>` : tk.shared ? '' : `
      <a class="button primary" data-do="start" href="./index.html?track=${encodeURIComponent(tk.id)}&start"><span class="msr">navigation</span> ${t('wege.actions.navigate')}</a>
      <button type="button" class="button" data-do="share" title="${t('wege.actions.share_title')}"><span class="msr">share</span> ${t('wege.actions.share')}</button>
      <button type="button" class="button" data-do="edit" title="${t('wege.edit.button_title')}"><span class="msr">content_cut</span> ${t('wege.edit.button')}</button>
      ${carTile()}
      <button type="button" class="button" popovertarget="weg-more"><span class="msr">more_horiz</span> ${t('wege.actions.more')}</button>
      <div class="weg-pop weg-more" id="weg-more" popover>
        <button type="button" data-do="look"><span class="msr">palette</span> ${t('wege.look.title')}</button>
        <button type="button" data-do="plan" title="${t('wege.actions.plan_title')}"><span class="msr">edit_road</span> ${t('wege.actions.as_plan')}</button>
        <button type="button" data-do="compare" title="${t('wege.actions.compare_title')}"><span class="msr">compare_arrows</span> ${t('wege.actions.compare')}</button>
        <button type="button" data-do="gpx" title="${t('wege.actions.download_title')}"><span class="msr">download</span> ${t('wege.actions.download_as')}</button>
        ${tk.original ? `<button type="button" data-do="restore"><span class="msr">history</span> ${t('wege.edit.restore')}</button>` : ''}
        <button type="button" class="danger" data-do="delete"><span class="msr">delete</span> ${t('common.delete')}</button>
      </div>`}
    </div>`;
  $('.weg-look', content)?.addEventListener('toggle', (e) => { lookOpen = e.target.open; });
  page.open();
  paintMap();
  fitView();
}

async function addTag(tk) {
  const tag = await askTag(allTags().filter((x) => !tagsOf(tk).includes(x)));
  if (!tag || tagsOf(tk).includes(tag)) return;
  await saveLook({ tags: [...tagsOf(tk), tag] });
}

/** Tag erfragen – vorhandene (`known`) zum Antippen → Text oder '' */
async function askTag(known) {
  const v = await ask({
    icon: 'sell', title: t('wege.tags.ask.title'),
    html: `<label>${t('wege.tags.ask.label')}<input type="text" name="tag" list="tag-list" maxlength="30" placeholder="${t('wege.tags.ask.placeholder')}"></label>
      <datalist id="tag-list">${known.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      ${known.length ? `<div class="chip-row">${known.map((x) => `<button type="button" class="chip" data-pick-tag="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('wege.tags.ask.add'), icon: 'add', primary: true }],
    // Nur „Hinzufügen“ liest das Feld – Abbrechen (oder Esc) gibt nichts, nicht den Text „null“
    read: (dlg) => ({ tag: dlg.querySelector('input').value.trim() }),
    setup: (dlg) => {
      const input = dlg.querySelector('input');
      input.focus();
      dlg.addEventListener('click', (e) => { const x = e.target.closest('[data-pick-tag]'); if (x) { input.value = x.dataset.pickTag; input.focus(); } });
    },
  });
  return typeof v?.tag === 'string' ? v.tag.replace(/\|/g, '/').trim() : '';
}

/** Art, Farbe, Sichtbarkeit, „offline verfügbar“ speichern und neu zeichnen */
async function saveLook(changes, { quiet = false } = {}) {
  const tk = { ...selected, ...changes };
  for (const k of Object.keys(changes)) if (changes[k] === undefined) delete tk[k];
  // „offline verfügbar“ gilt nur hier – das ist keine Änderung für den Ordner
  if (quiet) await tracks.putQuiet(tk); else await tracks.put({ ...tk, updated: Date.now() });
  if (!quiet) tk.updated = Date.now();
  selected = tk;
  await load();
  if ('sport' in changes || 'color' in changes) trackHeader(tk);
  // Die Ansicht wird neu gezeichnet – an derselben Stelle bleiben
  const keep = content.scrollTop;
  paintTrack(tk, $('.weg-folder span:last-child', content)?.textContent ?? '');
  if (!tk.stub) {
    metricCache = { id: null, m: {} };
    paintCharts(tk);
    paintLaps(tk);
    showElevation(trackCoords(tk), tk, (h) => { paintHeights(h); paintCharts(tk); paintLaps(tk); });
  }
  if (keep) content.scrollTop = keep;
}

content.addEventListener('click', (e) => {
  const tk = selected;
  if (!tk || !('start' in tk)) return;
  const sw = e.target.closest('.swatch[data-color]');
  if (sw) { saveLook({ color: sw.dataset.color || undefined }); return; }
  // Tags: „Rennen“, „Vorbereitung“ … – zum Filtern in der Liste, stehen auch in der GPX-Datei
  const del = e.target.closest('[data-tag-del]')?.dataset.tagDel;
  if (del) { const left = tagsOf(tk).filter((x) => x !== del); saveLook({ tags: left.length ? left : undefined }); return; }
  if (e.target.closest('[data-tag-add]')) { addTag(tk); return; }
  const flag = e.target.closest('[data-flag]')?.dataset.flag;
  if (flag === 'map') {
    saveLook({ hidden: withShown(tk, !shownOnMap(tk)).hidden });
  } else if (flag === 'pin') {
    saveLook({ pin: !tk.pin || undefined }, { quiet: true }).then(() => {
      toast(selected.pin ? t('wege.look.pin_on') : t('wege.look.pin_off'));
      // Gleich abgleichen: holt bzw. lagert aus
      folder.sync().then(() => load()).catch(() => {});
    });
  }
});
content.addEventListener('change', (e) => {
  if (!selected || !('start' in selected)) return;
  if (e.target.matches('.weg-sport select')) saveLook({ sport: e.target.value || undefined });
  if (e.target.matches('.weg-colors input[type="color"]')) saveLook({ color: e.target.value });
});

/**
 * Verlauf: Höhe, Tempo, Puls, Frequenz, Leistung in einem Diagramm, jede Kurve mit eigener Skala. Welche zu sehen
 * sind, schaltet man an ihren Chips (Legende im Diagramm, ui/elevation.js showTrack) – gemerkt in wmap.chart.
 */
let metricCache = { tk: null, m: {} };
const chartWant = () => { const v = local.get('wmap.chart') ?? Object.keys(CHARTS); return Array.isArray(v) ? v : [v]; };
function paintCharts(tk) {
  if (!elevation) return;
  if (metricCache.tk !== tk) metricCache = { tk, m: metrics(tk), line: lineOf(tk) };
  const { m, line } = metricCache;
  if (!line) { if (heights?.elevation?.length) elevation.show(heights); else $('.elevation', content).hidden = true; return; }
  const len = line.cum.at(-1), pace = paceOf(tk);
  // Tempo: zu Fuß als Zeit je km – die Kurve bleibt die Geschwindigkeit, oben ist schneller
  const kmh = (x) => fmtTempo(pace, x / 3.6);
  const list = [];
  if (heights?.elevation?.length) {
    // Das Höhenprofil misst selbst: auf die Kilometer der Strecke umgerechnet
    const k = heights.length / len || 1, ft = imperial() ? 1 / M_PER_FOOT : 1;
    list.push({ key: 'ele', name: CHARTS.ele.name, icon: CHARTS.ele.icon, color: GREEN, smooth: false, unit: t(`common.units.${imperial() ? 'ft' : 'm'}`),
      points: heights.elevation.map(([km, h]) => [km / k, h * ft]),
      chips: [['north_east', fmtHeight(heights.ascent), t('elevation.chips.ascent')], ['south_east', fmtHeight(heights.descent), t('elevation.chips.descent')],
        ['vertical_align_top', fmtHeight(heights.maxEle), t('elevation.chips.highest')], ['vertical_align_bottom', fmtHeight(heights.minEle), t('elevation.chips.lowest')]] });
  }
  const chips = (mean, max, min) => [['Ø', mean, t('wege.charts.mean')], ['vertical_align_top', max, t('wege.charts.max')], ['vertical_align_bottom', min, t('wege.charts.min')]];
  if (m.speed?.length) {
    const mv = moving(tk);
    list.push({ ...CHARTS.speed, key: 'speed', unit: speedUnit(), points: m.speed, format: kmh, trim: true,
      axis: (x) => (pace ? (x > 0.5 ? fmtSpan(pace.per / (x / 3.6)) : '') : String(Math.round(speedOf(x / 3.6)))),
      chips: chips(mv ? tempo(tk, tk.length / mv) : '–', tk.top ? tempo(tk, tk.top) : kmh(m.quick), kmh(m.slow)) });
  }
  for (const key of ['hr', 'cad', 'pow']) {
    if (!m[key]?.length) continue;
    const c = CHARTS[key], v = m[key].map((p) => p[1]), text = (x) => `${Math.round(x)} ${c.unit}`;
    list.push({ ...c, key, name: key === 'cad' ? cadName(tk) : c.name, points: m[key], chips: chips(text(avg(v)), text(Math.max(...v)), text(Math.min(...v))) });
  }
  const want = chartWant(), some = list.some((x) => want.includes(x.key));
  chartScale = 1;
  elevation.showTrack({
    title: t('wege.charts.title'), icon: 'show_chart', length: len,
    series: list.map((x, i) => ({ ...x, hidden: some ? !want.includes(x.key) : i > 0 })),
    note: (km) => t('wege.charts.after', { time: fmtLong(timeAt(line, km * 1000)) }),
    // Was es bei dieser Tour nicht gibt, bleibt gemerkt, wie es war
    onToggle: (keys) => local.set('wmap.chart', Object.keys(CHARTS).filter((k) => (list.some((x) => x.key === k) ? keys.includes(k) : want.includes(k)))),
  });
}

/* Spalten der Rundentabelle – welche man sieht, ist gemerkt (wmap.lapcols) */
const LAP_COLS = ['time', 'sum', 'pace', 'kmh', 'hr', 'hrMax', 'up', 'down', 'cad'];
const lapCols = (tk) => { const v = local.get('wmap.lapcols'); return Array.isArray(v) ? v : paceOf(tk) ? ['time', 'pace', 'kmh', 'hr', 'up'] : ['time', 'kmh', 'hr', 'up']; };
/** → { Spalte: [Überschrift, (Runde) → Zelle, gibt es Werte?] } */
function lapCells(tk, r, byTime) {
  const pace = paceOf(tk) ?? footPace(), has = (k) => r.list.some((l) => l[k] != null);
  // Mit Pausen nur, wo eine war – sonst stünde zweimal fast dasselbe da
  const both = (l, f) => pair(f(l.time, l.speed), l.total - l.time > PAUSE_MIN ? f(l.total, l.speedTotal) : null);
  return {
    time: byTime ? [t('wege.stats.length'), (l) => fmtDistance(l.dist), true] : [t('wege.laps.head.time'), (l) => both(l, (s) => fmtSpan(s)), true],
    sum: [t('wege.laps.head.sum'), (l) => pair(fmtSpan(l.sum), l.sumTotal - l.sum > PAUSE_MIN ? fmtSpan(l.sumTotal) : null), true],
    pace: [paceName(pace), (l) => both(l, (_, v) => (v ? fmtSpan(pace.per / v) : '–')), true],
    kmh: [speedUnit(), (l) => both(l, (_, v) => (v ? num1(speedOf(v)) : '–')), true],
    hr: [t('wege.stats.avg_hr'), (l) => l.hr ?? '–', has('hr')],
    hrMax: [t('wege.stats.max_hr'), (l) => l.hrMax ?? '–', has('hrMax')],
    up: [t('wege.stats.up'), (l) => (l.up == null ? '–' : fmtHeight(l.up)), has('up')],
    down: [t('wege.stats.down'), (l) => (l.down == null ? '–' : fmtHeight(l.down)), has('down')],
    cad: [cadName(tk), (l) => l.cad ?? '–', has('cad')],
  };
}

/** Runden je Strecke, je Zeit oder die der Uhr – schnellste grün, langsamste rot; antippen zeigt sie auf der Karte */
function paintLaps(tk) {
  const box = $('.weg-laps', content);
  if (!box) return;
  const size = lapSize(tk), sizes = lapSizes(tk);
  const line = lineOf(tk);
  box.hidden = !line || line.cum.at(-1) < Math.min(...sizes.dist) * 1.05;
  if (box.hidden) return;
  const chips = (list) => `<div class="chip-row" role="group">${list.map((x) => `<button type="button" class="chip" data-lap-size="${x}" aria-pressed="${x === size}">${esc(lapText(x))}</button>`).join('')}</div>`;
  const cells = lapCells(tk, laps(tk, size, heights) ?? { list: [] }, /^t/.test(size)), on = lapCols(tk);
  box.innerHTML = `<div class="laps-head">
      <h3><span class="msr">flag</span> ${t('wege.laps.title')}</h3>
      <button type="button" class="laps-pick" popovertarget="lap-sizes" title="${t('wege.laps.size')}">${size === 'watch' ? t('wege.laps.of_watch') : t('wege.laps.per', { v: esc(lapText(size)) })} <span class="msr">expand_more</span></button>
      <button type="button" class="laps-pick" popovertarget="lap-cols"><span class="msr">tune</span> ${t('wege.laps.columns')}</button>
      <div class="weg-pop" id="lap-sizes" popover>
        <h4>${t('wege.laps.by_dist')}</h4>${chips(sizes.dist)}
        <h4>${t('wege.laps.by_time')}</h4>${chips(sizes.time)}
        ${sizes.watch ? `<h4>${t('wege.laps.of_watch')}</h4>${chips(['watch'])}` : ''}
      </div>
      <div class="weg-pop" id="lap-cols" popover>
        <h4>${t('wege.laps.columns')}</h4>
        ${LAP_COLS.filter((k) => cells[k][2]).map((k) => `<label><input type="checkbox" data-lap-col="${k}" ${on.includes(k) ? 'checked' : ''}> ${esc(cells[k][0])}</label>`).join('')}
        <p class="muted">${t('wege.laps.units', { units: esc(t(`settings.look.units.options.${imperial() ? 'imperial' : 'metric'}`)) })} <a href="./settings.html">${t('wege.laps.units_change')}</a></p>
      </div>
    </div>
    <div class="laps-body"></div>`;
  paintLapTable(tk);
}
function paintLapTable(tk) {
  const box = $('.weg-laps .laps-body', content), size = lapSize(tk);
  const r = laps(tk, size, heights);
  if (!r || r.list.length < 2) { box.innerHTML = `<p class="muted">${t('wege.laps.too_long')}</p>`; return; }
  const byTime = /^t/.test(size), cells = lapCells(tk, r, byTime), on = lapCols(tk);
  const cols = LAP_COLS.filter((k) => on.includes(k) && cells[k][2]).map((k) => [k, ...cells[k]]);
  const mark = (l) => (l.n === r.fastest ? ` <span class="msr" title="${t('wege.laps.fastest')}">bolt</span>` : l.n === r.slowest ? ` <span class="msr" title="${t('wege.laps.slowest')}">hourglass_bottom</span>` : '');
  // Kürzer als die anderen (die letzte) bzw. Runden der Uhr: wie lang sie ist
  const short = (l) => (size === 'watch' || (!byTime && l.dist < size - 1) ? ` <small>${fmtDistance(l.dist)}</small>` : byTime && l.total < Number(size.slice(1)) - 1 ? ` <small>${fmtSpan(l.total)}</small>` : '');
  box.innerHTML = `<div class="laps-scroll"><table class="laps-table">
      <thead><tr><th>${t('wege.laps.head.lap')}</th>${cols.map(([, name]) => `<th>${esc(name)}</th>`).join('')}</tr></thead>
      <tbody>${r.list.map((l) => `
        <tr data-lap="${l.n}" tabindex="0" class="${l.n === r.fastest ? 'fast' : l.n === r.slowest ? 'slow' : ''}">
          <td>${l.n}${mark(l)}${short(l)}</td>${cols.map(([k, , cell]) => `<td data-col="${k}">${cell(l)}</td>`).join('')}
        </tr>`).join('')}</tbody>
    </table></div>
    <p class="laps-note">${r.pauses ? `${t('wege.laps.note_pauses')}<br>` : ''}${r.fastest ? t('wege.laps.note_marks', { fast: '<span class="msr fast">bolt</span>', slow: '<span class="msr slow">hourglass_bottom</span>' }) : ''}</p>`;
}

/** Aufklappendes (Runden, Spalten, Mehr) an seinen Knopf stellen – darunter, sonst darüber, nie aus dem Bild */
content.addEventListener('toggle', (e) => {
  const pop = e.target;
  if (!pop.matches?.('.weg-pop') || e.newState !== 'open') return;
  const b = (pop.opener ?? $(`[popovertarget="${pop.id}"]`, content))?.getBoundingClientRect();
  if (!b) return;
  const w = pop.offsetWidth, h = pop.offsetHeight, gap = 6;
  const below = b.bottom + gap + h <= innerHeight - gap;
  pop.style.left = `${Math.max(gap, Math.min(b.right - w, innerWidth - w - gap))}px`;
  pop.style.top = `${Math.max(gap, below ? b.bottom + gap : b.top - gap - h)}px`;
}, true);
content.addEventListener('change', (e) => {
  const col = e.target.dataset?.lapCol;
  if (!col || !selected) return;
  const on = [...content.querySelectorAll('[data-lap-col]:checked')].map((x) => x.dataset.lapCol);
  // Spalten, die es bei dieser Tour nicht gibt, bleiben gemerkt
  const shown = new Set([...content.querySelectorAll('[data-lap-col]')].map((x) => x.dataset.lapCol));
  local.set('wmap.lapcols', LAP_COLS.filter((k) => (shown.has(k) ? on.includes(k) : lapCols(selected).includes(k))));
  paintLapTable(selected);
});

/** Runde auf der Karte hervorheben (null: aus) */
let lapShown = null;
function showLap(line) {
  lapShown = line;
  if (!map.getSource('lap-sel')) {
    if (!line || !map.getSource('wege')) return;
    map.addSource('lap-sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const w = (a, b) => ['interpolate', ['linear'], ['zoom'], 6, a, 14, b];
    map.addLayer({ id: 'lap-sel-casing', type: 'line', source: 'lap-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': w(8, 15) } }, firstLabelLayer(map));
    map.addLayer({ id: 'lap-sel', type: 'line', source: 'lap-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fab005', 'line-width': w(5, 9) } }, firstLabelLayer(map));
  }
  map.getSource('lap-sel').setData(line ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } } : { type: 'FeatureCollection', features: [] });
  if (line) map.fitBounds(bbox(line), { padding: page.padding(), maxZoom: 16, duration: 600 });
}

content.addEventListener('click', (e) => {
  const tk = selected;
  if (!tk || !('start' in tk)) return;
  const size = e.target.closest('[data-lap-size]')?.dataset.lapSize;
  if (size) { local.set('wmap.lapsize', /^\d/.test(size) ? Number(size) : size); showLap(null); paintLaps(tk); return; }
  const row = e.target.closest('tr[data-lap]');
  if (row) {
    const on = !row.classList.contains('shown');
    content.querySelectorAll('tr[data-lap].shown').forEach((x) => x.classList.remove('shown'));
    const lap = on && laps(tk, lapSize(tk), heights)?.list.find((l) => l.n === Number(row.dataset.lap));
    row.classList.toggle('shown', !!lap);
    showLap(lap ? lapLine(tk, lap) : null);
    if (!lap) fitView();
  }
});
content.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('tr[data-lap]')) e.target.click();
});

/** Strecke je Punkt: bei Wegen ohne die Lücken – so wie in Diagramm und Tabelle */
const cumOf = (item, coords) => ('start' in item && !item.stub && lineOf(item)?.cum) || cumulative(coords);
/** Höhen entlang; mit Lücken je Stück geholt und aneinandergehängt */
async function heightsOf(item, coords) {
  const own = 'start' in item ? null : unpackRoute(item)?.elevation;
  if (own?.length) return { elevation: own, ...climb(own) };
  if (!('start' in item) || !item.gaps?.length) return heightsAlong(coords);
  const parts = await Promise.all(trackGeometry(item).coordinates.map((c) => heightsAlong(c)));
  const out = { elevation: [], ascent: 0, descent: 0 };
  let km = 0;
  for (const h of parts.filter((x) => x.elevation.length)) {
    out.elevation.push(...h.elevation.map(([x, y]) => [km + x, y]));
    out.ascent += h.ascent;
    out.descent += h.descent;
    out.minEle = Math.min(out.minEle ?? Infinity, h.minEle);
    out.maxEle = Math.max(out.maxEle ?? -Infinity, h.maxEle);
    km = out.elevation.at(-1)[0];
  }
  return out;
}

/** Höhenprofil unter den Zahlen; `done(h)` bekommt die Höhen (oder null) */
async function showElevation(coords, item, done) {
  const cum = cumOf(item, coords);
  elevation = new ElevationProfile($('.elevation', content), {
    onHover(km) { showHover(map, km === null ? null : pointAt(coords, cum, km * 1000 / chartScale)); },
  });
  // Tempo, Puls … gibt es sofort, die Höhe kommt nach
  if ('start' in item && !item.stub) paintCharts(item);
  try {
    const h = await heightsOf(item, coords);
    if (selected !== item) return;
    heights = { ...h, length: h.elevation.at(-1)?.[0] * 1000 || cum.at(-1) };
    done(h);
    // Touren: gleich das Höhenprofil; Wege wählen es über paintCharts
    if (!('start' in item)) {
      chartScale = heights.length / (cum.at(-1) || 1);
      if (h.elevation.length) elevation.show(heights);
    }
  } catch { done(null); }
}

/** Kopf eines Wegs: Symbol der Art, der Name als Feld zwischen ← und ✕ (geteilte und geöffnete: nur lesen) */
function trackHeader(tk, back = backToList) {
  page.header(tk.name ?? '', back, {
    icon: iconOf(tk), color: colorOf(tk),
    onRename: tk.shared ? null : async (name) => {
      if (!selected || selected.id !== tk.id) return;
      selected.name = name;
      // Selbst benannt: WMap vergibt keinen Namen mehr (data/auto-name.js)
      selected.nameAuto = name;
      selected.updated = Date.now();
      await tracks.put(selected);
      await load();
      document.title = t('wege.window_title', { name: name || t('wege.default_way') });
      toast(t('wege.track.name_saved'));
    },
  });
}

content.addEventListener('click', async (e) => {
  const act = e.target.closest('[data-do]')?.dataset.do;
  const tk = selected;
  if (!act || !tk) return;
  if (act === 'take') { e.target.closest('button').disabled = true; folder.sync({ decide: { news: { [tk.incoming.path]: 'take' } } }).catch((err) => toast(err.message)); return; }
  if (act === 'car') { tourToCar(startInfo(tk)); return; }
  if (act === 'start') { e.preventDefault(); startTour(startInfo(tk)); return; }
  if (act === 'text') { e.target.closest('[popover]')?.hidePopover?.(); editText(tk); return; }
  if (act === 'copy') {
    const { serverId: _s, collab: _c, preview: _p, goAs: _g, ...rest } = tk;
    location.href = `./tour.html?id=${encodeURIComponent(tours.save({ ...rest, id: tours.newId(), created: undefined, name: t('wege.planned.copy_name', { name: tk.name }) }).id)}`;
    return;
  }
  if (act === 'publish') {
    e.target.closest('[popover]')?.hidePopover?.();
    const { publishTour } = await import('./tour-publish.js');
    const serverId = await publishTour(tk, plan.coords, { ascent: tk.stats?.ascent ?? heights?.ascent ?? 0 });
    if (serverId) { tk.serverId = serverId; tours.save({ ...tk }); }
    return;
  }
  if (act === 'same') { openCompare($('.weg-same', content).dataset.ids.split(','), { push: true, focus: tk.id, same: tk.id }); return; }
  e.target.closest('[popover]')?.hidePopover?.();
  if (act === 'look') {
    const box = $('.weg-look', content);
    box.hidden = false;
    box.open = lookOpen = true;
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  if (act === 'compare') { picking = new Set([tk.id]); showList({ push: true }); toast(t('wege.pick.more')); return; }
  if (tk.stub && act !== 'delete') { toast(t('wege.track.need_folder')); return; }
  if (act === 'edit') { startEdit(tk); return; }
  if (act === 'restore') {
    const v = await ask({ icon: 'history', title: t('wege.edit.restore_title'), text: t('wege.edit.restore_text'), buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('wege.edit.restore'), primary: true }] });
    if (v === 'yes') await restoreTrack(tk.id);
    return;
  }
  if (act === 'plan') {
    // Der Verlauf als neue Planung im Planer – ungespeichert, wie eine geteilte Tour
    try { location.href = `./tour.html#t=${await encodeShare(asTour(tk))}`; } catch (err) { toast(err.message); }
  } else if (act === 'keep') {
    keepShared(tk);
  } else if (act === 'share' && 'start' in tk) {
    shareTrack(tk);
  } else if (act === 'share') {
    shareTour(tk);
  } else if (act === 'gpx' && 'start' in tk) {
    downloadTrack(tk);
  } else if (act === 'gpx') {
    download(`${(tk.name || t('wege.file_default')).replace(/[^\wäöüß]+/gi, '-')}.gpx`, 'start' in tk ? trackGpx(tk) : toGpx(tk, coordsOf(tk.shape)));
  } else if (act === 'delete') {
    if (!await askDelete(tk)) return;
    await load();
    backToList();
    fitView();
  }
});

/**
 * Aufzeichnung teilen: als Link (öffnet sich in WMap mit Diagrammen, der
 * Empfänger kann sie speichern) oder als GPX-Datei. Strecke, Zeiten und Tempo
 * gehen immer mit; Puls, Frequenz und Leistung nur, wenn angehakt.
 */
/**
 * Teilen: ein Dialog für alle Wege, auf denen eine Aufzeichnung das Gerät verlässt. Oben die Haken, was mit soll
 * (Puls, Frequenz, Leistung) – sie gelten für alles darunter:
 *   Als Link teilen      der Link trägt die Daten selbst (ohne Server)
 *   30 Tage online       kurzer Link, die Daten liegen so lange auf dem WMap-Server (data/short-link.js)
 *   Datei senden         GPX oder FIT über das Teilen-Menü des Geräts (wo es das gibt)
 *   Herunterladen        GPX oder FIT als Datei
 */
async function shareTrack(tk) {
  const kinds = [['hr', t('wege.charts.hr')], ['cad', cadName(tk)], ['pow', t('wege.charts.pow')]].filter(([k]) => tk[k]?.some((v) => v > 0));
  const keep = Object.fromEntries(kinds.map(([k]) => [k, true]));
  const how = await ask({
    icon: 'share', title: t('wege.share.title'), className: 'stacked',
    text: t('wege.share.text')
      + (kinds.length ? t('wege.share.choose') : ''),
    html: kinds.length ? `<div class="share-opts">${kinds.map(([k, l]) => `
      <label><input type="checkbox" name="${k}" checked> ${esc(l)}</label>`).join('')}</div>` : '',
    buttons: [
      { value: 'link', label: t('wege.share.link'), icon: 'link', primary: true },
      { value: 'short', label: t('wege.share.short'), icon: 'cloud_upload' },
      ...(canShareFiles() ? [{ value: 'send', label: t('wege.share.send'), icon: 'send' }] : []),
      { value: 'file', label: t('wege.share.file'), icon: 'download' },
      { value: 'no', label: t('common.cancel') },
    ],
    setup: (dlg) => dlg.addEventListener('change', (e) => { if (e.target.name in keep) keep[e.target.name] = e.target.checked; }),
  });
  if (how === 'file' || how === 'send') { await downloadTrack(without(tk, keep), how === 'send'); return; }
  if (how !== 'link' && how !== 'short') return;
  const facts = [fmtDistance(tk.length), fmtTime(moving(tk))].join(' · ');
  const title = tk.name || t('wege.default_tour'), text = t('wege.share.message', { title, facts });
  // Der kurze Link trägt alle Punkte, der lange bleibt kurz genug für Chats
  const short = async () => shortLink('weg', await encodeTrack(tk, keep, { all: true }), { name: title, from: tk.id });
  if (how === 'short') {
    let url;
    try { url = await short(); } catch (err) { toast(err.message || t('wege.share.short_failed')); return; }
    share({ title, text, url, note: t('wege.share.short_note') }, toast);
    return;
  }
  share({ title, text, url: `${pageUrl('wege.html')}#weg=${await encodeTrack(tk, keep)}`, short, note: trackCoords(tk).length > LINK_POINTS ? t('share.long.note') : '' }, toast);
}

/** Als GPX oder FIT: herunterladen – oder (`send`) über das Teilen-Menü des Geräts an jemanden schicken */
async function downloadTrack(tk, send = false) {
  const how = await ask({
    icon: send ? 'send' : 'download', title: send ? t('wege.download.send_title') : t('wege.download.title'), className: 'stacked',
    text: t('wege.download.text'),
    buttons: [
      { value: 'gpx', label: t('wege.download.gpx'), icon: 'draft', primary: true },
      { value: 'fit', label: t('wege.download.fit'), icon: 'watch' },
      { value: 'no', label: t('common.cancel') },
    ],
  });
  if (how !== 'gpx' && how !== 'fit') return;
  const name = `${(tk.name || t('wege.file_default')).replace(/[^\wäöüß]+/gi, '-')}.${how}`;
  const type = how === 'gpx' ? 'application/gpx+xml' : 'application/vnd.ant.fit';
  try {
    const body = how === 'gpx' ? trackGpx(tk) : (await import('../data/fit.js')).trackFit(tk);
    // Senden geht hier nicht (ältere App, Browser am Rechner): dann eben herunterladen
    if (send && await shareFile(name, body, type, tk.name || t('wege.default_tour'))) return;
    if (send) toast(t('wege.download.no_send'));
    await download(name, how === 'gpx' ? body : new Blob([body], { type }), how === 'gpx' ? undefined : type);
  } catch (err) { toast(err.message); }
}

const IMPORTED = 'wmap.import';   // geöffnete Datei als Weg (JSON), nur für diese Sitzung

/** Geteilte Aufzeichnung (wege.html#weg=…) bzw. geöffnete Datei (#datei) zeigen – gespeichert wird erst auf Wunsch */
async function openSharedTrack(code) {
  let tk;
  try {
    // #datei: eine geöffnete Datei (pages/import.js legt sie für diese Sitzung ab) – ansehen, dann entscheiden
    tk = code === null ? { ...JSON.parse(sessionStorage.getItem(IMPORTED)), id: 'geteilt', shared: true, imported: true }
      : { ...await decodeTrack(code), id: 'geteilt', shared: true };
  } catch (err) { toast(code === null ? t('wege.shared.file_gone') : err.message || t('wege.shared.bad_link')); showList(); return; }
  tab = 'wege';
  selected = tk;
  heights = null;
  chartScale = 1;
  document.title = t('wege.window_title', { name: tk.name });
  trackHeader(tk, () => { history.replaceState(null, '', './wege.html'); showList(); fitView(); });
  paintTrack(tk);
  paintCharts(tk);
  paintLaps(tk);
  if (folderPaint?.id === tk.id) {
    devLog('Tour gezeigt:', `${folderPaint.took} · anzeigen ${secs(performance.now() - folderPaint.before)}`);
    folderPaint = null;
  }
  showElevation(trackCoords(tk), tk, (h) => { paintHeights(h); paintCharts(tk); paintLaps(tk); });
}

/** Geteilte Aufzeichnung speichern – gibt es sie schon, dorthin */
async function keepShared(tk) {
  const twin = all.find((x) => sameTrack(x, tk));
  if (twin) {
    // Gibt es schon: zusammenführen – mit Haken, was aus der Datei kommt; Abbrechen ändert nichts
    let full;
    try { full = await tracks.full(twin); } catch (err) { toast(t('wege.shared.twin_folder', { error: err.message })); return; }
    const list = choices(full, tk);
    if (list.length) {
      const picks = await askMerge(full, list, { newName: t('wege.shared.new_name') });
      if (!picks) return;
      const next = combine(full, tk, picks);
      if (next !== full) { await tracks.put({ ...next, updated: Date.now() }); await load(); toast(t('wege.shared.merged', { name: full.name })); }
    } else toast(t('wege.shared.same'));
    sessionStorage.removeItem(IMPORTED);
    history.replaceState(null, '', `./wege.html?id=${encodeURIComponent(twin.id)}`);
    select(twin.id);
    return;
  }
  sessionStorage.removeItem(IMPORTED);
  const { shared: _s, imported: _i, ...rest } = tk;
  const saved = { ...rest, id: `w${tk.start.toString(36)}${Math.random().toString(36).slice(2, 5)}`, updated: Date.now() };
  await tracks.put(saved);
  await load();
  toast(t('wege.shared.saved'));
  history.replaceState(null, '', `./wege.html?id=${encodeURIComponent(saved.id)}`);
  select(saved.id);
}

/** Aus einem Weg eine Tour: fester Verlauf, ein paar Punkte zum Weiterplanen (data/tracks.js) */
const asTour = (tk) => trackAsTour(tk, heights, tours.newId());

/* ── Eine geplante Tour ───────────────────────────────────────────────────── */

function selectTour(id, { push = false } = {}) {
  closeExt();
  const tk = planned.find((x) => x.id === id);
  if (!tk) { showList(); return; }
  tab = 'geplant';
  selected = tk;
  heights = null;
  if (push) history.pushState({ wege: 1, tour: id }, '', `./wege.html?tour=${encodeURIComponent(id)}`);
  document.title = t('wege.window_title', { name: tk.name || t('wege.default_tour') });
  const p = PROFILES[tk.profile], g = groupOf(tk);
  page.header(tk.name || t('wege.default_tour'), backToList, { icon: p?.icon ?? g.icon, color: g.color });
  plan = { tk, info: null, coords: coordsOf(tk.shape) };
  content.innerHTML = `
    <section class="track-color plan-color"></section>
    <div class="plan-tiles"></div>
    <label class="tour-profile"><span class="tour-profile-pick"><span class="msr" aria-hidden="true"></span>
      <select data-plan-as aria-label="${t('tour.profile.title')}">${TOUR_PROFILES.map((x) => `<option value="${x}" ${x === (tk.goAs ?? tk.profile) ? 'selected' : ''}>${esc(PROFILES[x].label)}</option>`).join('')}</select></span>
      <small class="muted plan-as"></small></label>
    <div class="elevation"></div>
    <div class="tour-ways"></div>
    ${tk.description ? `<h3 class="plan-h"><span class="msr">notes</span> ${t('tour.description.title')}</h3><p class="tour-text">${esc(tk.description)}</p>` : ''}
    <p class="muted plan-when">${tk.fixed ? `${t('wege.planned.fixed')} · ` : ''}${t('wege.planned.updated', { date: tk.updated ? LONG.format(tk.updated) : '–' })}</p>
    <div class="weg-actions tiles">
      <a class="button primary" data-do="start" href="./index.html?tour=${encodeURIComponent(tk.id)}&start"><span class="msr">navigation</span> ${t('tour.start.short')}</a>
      <a class="button" href="./tour.html?id=${encodeURIComponent(tk.id)}"><span class="msr">edit_road</span> ${t('wege.planned.edit')}</a>
      ${carTile()}
      <button type="button" class="button" data-do="share"><span class="msr">share</span> ${t('wege.actions.share')}</button>
      <button type="button" class="button" popovertarget="weg-more"><span class="msr">more_horiz</span> ${t('wege.actions.more')}</button>
      <div class="weg-pop weg-more" id="weg-more" popover>
        <button type="button" data-do="publish"><span class="msr">public</span> ${t('wege.planned.publish')}</button>
        <button type="button" data-do="gpx"><span class="msr">download</span> ${t('wege.planned.download')}</button>
        <button type="button" data-do="copy"><span class="msr">content_copy</span> ${t('wege.planned.copy')}</button>
        <button type="button" data-do="text"><span class="msr">notes</span> ${t('wege.planned.text')}</button>
        <button type="button" class="danger" data-do="delete"><span class="msr">delete</span> ${t('common.delete')}</button>
      </div>
    </div>`;
  paintPlan();
  page.open();
  paintMap();
  fitView();
  showElevation(plan.coords, tk, () => { paintPlan(); keepRoute(tk); });
  // Untergrund und Wegtypen entlang der Strecke – für Balken, Diagramm und Linienfarbe
  if (plan.coords.length > 1) {
    const box = $('.tour-ways', content), key = `${tk.id}:${tk.updated}`;
    const own = unpackRoute(tk)?.ways;
    if (!own) box.innerHTML = `<p class="muted">${t('tour.ways.loading')}</p>`;
    (own ? Promise.resolve(waysFrom(own)) : wayCache.get(key) ?? wayInfo(plan.coords, tk.profile)).then((info) => {
      wayCache.set(key, Promise.resolve(info));
      if (selected !== tk) return;
      plan.info = info;
      box.innerHTML = waysHtml(info);
      paintPlan();
      keepRoute(tk);
    }).catch(() => { if (selected === tk) box.innerHTML = ''; });
  }
}

/** Höhen und Wegtypen sind da: in der Tour behalten, dann fragt das nächste Öffnen den Server nicht */
function keepRoute(tk) {
  if (selected !== tk || tk.route || !heights?.elevation?.length || !plan.info?.raw?.length || !tours.get(tk.id)) return;
  tk.route = packRoute({ coords: plan.coords, elevation: heights.elevation, ways: plan.info.raw, profile: tk.profile });
  try { tours.put({ ...tours.get(tk.id), route: tk.route }); } catch { /* Speicher voll: nächstes Mal wieder */ }
}

const PLAN_KEY = 'wmap.planColor';
const wayCache = new Map();
let plan = null;                         // gezeigte geplante Tour: { tk, info (wayInfo), coords }
const planMode = () => { const m = local.get(PLAN_KEY, 'grade'); return m in PLAN_COLORS ? m : 'grade'; };

/** Kacheln, Farbe der Linie, Diagramm – neu, sobald Höhen oder Wegtypen da sind → Farbverlauf für die Karte */
function paintPlan() {
  const { tk, info, coords } = plan;
  const box = $('.plan-color', content);
  if (!box || selected !== tk) return null;
  const st = tk.stats ?? {}, as = tk.goAs ?? tk.profile;
  const length = st.length ?? cumulative(coords).at(-1) ?? 0, up = st.ascent ?? heights?.ascent, down = st.descent ?? heights?.descent;
  $('.plan-tiles', content).innerHTML = [
    [length ? fmtDistance(length) : '–', t('wege.stats.length')], [length ? fmtDuration(tourTime(as, length, up, down)) : '–', t('tour.stats.time')],
    [up == null ? '…' : fmtHeight(up), t('wege.stats.up')], [down == null ? '…' : fmtHeight(down), t('wege.stats.down')],
  ].map(([v, name]) => `<div><strong>${esc(v)}</strong><small>${esc(name)}</small></div>`).join('');
  $('.tour-profile-pick .msr', content).textContent = PROFILES[as]?.icon ?? 'route';
  $('.tour-profile-pick .msr', content).dataset.mark = PROFILES[as]?.mark ?? '';
  const note = $('.plan-as', content);
  note.textContent = as === tk.profile ? '' : t('wege.planned.planned_as', { profile: PROFILES[tk.profile]?.label ?? '' });
  const c = planColors(planMode(), { coords, heights, info });
  box.innerHTML = colorBar(planMode(), c);
  if (map.getLayer('weg-sel')) paintLine(tk, c?.gradient ?? null, groupOf(tk).color);
  if (heights?.elevation?.length && elevation) elevation.show(heights, { spot: (km) => colorAt(planMode(), km, { heights, info }), title: t('wege.planned.profile') });
  return c?.gradient ?? null;
}
content.addEventListener('click', (e) => {
  const mode = e.target.closest('[data-plan-color]')?.dataset.planColor;
  if (!mode || !plan || selected !== plan.tk) return;
  local.set(PLAN_KEY, mode);
  paintPlan();
});
content.addEventListener('change', (e) => {
  if (!e.target.matches('[data-plan-as]') || !plan || selected !== plan.tk) return;
  // Womit man sie heute macht – die Planung selbst bleibt
  plan.tk.goAs = e.target.value === plan.tk.profile ? undefined : e.target.value;
  tours.save({ ...plan.tk });
  paintPlan();
});
/** Mit Android Auto verbunden: fünfter Knopf unten */
const carTile = () => `<button type="button" class="button" data-do="car" ${carLink.connected ? '' : 'hidden'} title="${t('tour.start.car')}"><span class="msr to-car">directions_car</span> ${t('route.sheet.car')}</button>`;
carLink.onChange(() => { const b = $('[data-do="car"]', content); if (b) b.hidden = !carLink.connected; });
/** Angaben für den Start-Dialog und „Ans Auto“ */
function startInfo(tk) {
  const isTrack = 'start' in tk, c = isTrack ? trackCoords(tk) : coordsOf(tk.shape);
  const as = isTrack ? trackAsTour(tk, heights) : tk;
  return { id: tk.id, kind: isTrack ? 'track' : 'tour', name: tk.name || t(isTrack ? 'wege.default_way' : 'wege.default_tour'), profile: as.profile, as: tk.goAs ?? as.profile,
    length: tk.length ?? tk.stats?.length ?? cumulative(c).at(-1) ?? 0, ascent: tk.stats?.ascent ?? heights?.ascent, descent: tk.stats?.descent ?? heights?.descent, start: c[0] ?? tk.points?.[0], coords: c, days: tk.stages?.length ? tk.stages.length + 1 : 1 };
}
/** Beschreibung ändern */
async function editText(tk) {
  const v = await ask({ icon: 'notes', title: t('tour.description.title'), html: `<textarea name="text" rows="5" placeholder="${t('tour.description.placeholder')}">${esc(tk.description ?? '')}</textarea>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('common.save'), primary: true }], read: (dlg) => ({ text: dlg.querySelector('textarea').value.trim() }) });
  if (typeof v?.text !== 'string') return;
  tours.save({ ...tk, description: v.text });
  await load();
  selectTour(tk.id);
}

/* ── Eine gemerkte Verbindung ─────────────────────────────────────────────── */

function selectConn(id, { push = false } = {}) {
  const c = conns.find((x) => x.id === id);
  if (!c) { showList(); return; }
  tab = 'bahn';
  selected = c;
  heights = null;
  if (push) history.pushState({ wege: 1, conn: id }, '', `./wege.html?conn=${encodeURIComponent(id)}`);
  document.title = t('wege.window_title', { name: connName(c) });
  page.header(connName(c), backToList);
  const pt = (x) => (x?.point ? x.point.map((v) => v.toFixed(5)).join(',') : '');
  const again = `./index.html?from=${pt(c.from)}&to=${pt(c.to)}&profile=transit`;
  content.innerHTML = `
    <p class="weg-when"><span class="msr" style="color:#1a73e8">directions_transit</span>
      ${LONG.format(c.dep)}<br><span class="muted">${TIME.format(c.dep)} – ${TIME.format(c.arr)} · ${fmtDuration((c.arr - c.dep) / 1000)} · ${changesText(c)}</span></p>
    ${c.arr < Date.now() ? `<p class="muted">${t('wege.conn.in_past')}</p>` : ''}
    <ol class="step-list conn-legs">${transitLegsHtml(c, null)}</ol>
    <div class="weg-actions">
      <a class="button primary" href="${again}"><span class="msr">search</span> ${t('wege.conn.again')}</a>
      ${c.booking ? `<a class="button" href="${esc(c.booking)}" target="_blank" rel="noopener"><span class="msr">confirmation_number</span> ${t('wege.conn.ticket')}</a>` : ''}
      <button type="button" class="button" data-conn-do="delete"><span class="msr">delete</span> ${t('common.delete')}</button>
    </div>`;
  page.open();
  paintMap();
  fitView();
}

/* ── Karte ────────────────────────────────────────────────────────────────── */

/** Startpunkte der Linien – für die Punkte weit draußen */
const startsOf = (fc) => ({ type: 'FeatureCollection', features: fc.features.filter((f) => f.geometry.coordinates.length)
  .map((f) => ({ type: 'Feature', properties: f.properties, geometry: { type: 'Point', coordinates: f.geometry.coordinates[0] } })) });

/** Kilometermarken entlang des gewählten Wegs bzw. der Tour */
function kmMarks(item) {
  const empty = { type: 'FeatureCollection', features: [] };
  if (!item || item.legs) return empty;
  const c = 'start' in item ? trackCoords(item) : coordsOf(item.shape);
  const cum = cumOf(item, c), total = cum.at(-1) ?? 0;
  const step = total > 100000 ? 10000 : total > 30000 ? 5000 : 1000;
  const features = [];
  for (let m = step, n = 0; m < total - step * 0.3; m += step, n += 1) {
    features.push({ type: 'Feature', properties: { km: String(m / 1000), n }, geometry: { type: 'Point', coordinates: pointAt(c, cum, m) } });
  }
  return { type: 'FeatureCollection', features };
}

let markers = [];
async function paintMap() {
  await ready;
  // Nur der aktive Reiter liegt auf der Karte – sonst mischt sich Geplantes mit Gefahrenem
  const fc = tab === 'orte' ? { type: 'FeatureCollection', features: [] } : tab === 'bahn'
    ? { type: 'FeatureCollection', features: visibleConns().map((c) => ({
      type: 'Feature', properties: { id: c.id, color: '#1a73e8' }, geometry: { type: 'LineString', coordinates: connCoords(c) },
    })) }
    : tab === 'geplant'
    ? { type: 'FeatureCollection', features: visiblePlanned().map((tk) => ({
      // Gemeinsam geplant: überall blau wie im Planer – auf jedem Gerät gleich, egal welche Art
      type: 'Feature', properties: { id: tk.id, color: tk.collab ? COLLAB_BLUE : groupOf(tk).color }, geometry: { type: 'LineString', coordinates: coordsOf(tk.shape) },
    })) }
    // Aufgezeichnet: in der Farbe der Art bzw. der eigenen, je älter, desto blasser – nur was eingeblendet ist
    : { type: 'FeatureCollection', features: [...onMap()].sort((a, b) => a.start - b.start).map((tk) => ({
      type: 'Feature', properties: { id: tk.id, color: colorOf(tk), opacity: ageOpacity(tk) }, geometry: trackGeometry(tk),
    })) };
  if (!map.getSource('wege')) {
    map.addSource('wege', { type: 'geojson', data: fc });
    map.addSource('weg-sel', { type: 'geojson', lineMetrics: true, data: { type: 'FeatureCollection', features: [] } });
    // Weit draußen: je Tour ein Punkt am Start, nah beieinander zusammengefasst mit Anzahl
    map.addSource('wege-pts', { type: 'geojson', data: startsOf(fc), cluster: true, clusterRadius: 44, clusterMaxZoom: 10 });
    map.addSource('weg-km', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const w = (a, b) => ['interpolate', ['linear'], ['zoom'], 6, a, 14, b];
    map.addLayer({ id: 'wege-casing', type: 'line', source: 'wege', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': w(3, 7), 'line-opacity': 0.8 } }, firstLabelLayer(map));
    map.addLayer({ id: 'wege-line', type: 'line', source: 'wege', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': w(1.8, 4), 'line-opacity': 0.9 } }, firstLabelLayer(map));
    map.addLayer({ id: 'wege-hover', type: 'line', source: 'wege', filter: ['==', ['get', 'id'], ''], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': w(4, 8) } }, firstLabelLayer(map));
    map.addLayer({ id: 'weg-sel-casing', type: 'line', source: 'weg-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': w(6, 12) } }, firstLabelLayer(map));
    map.addLayer({ id: 'weg-sel', type: 'line', source: 'weg-sel', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#1a73e8', 'line-width': w(3.5, 7) } }, firstLabelLayer(map));
    // Linien erst ab Zoom 9 – darunter die Punkte (sonst ein Knäuel, das man nicht auseinanderhält)
    for (const id of ['wege-casing', 'wege-line', 'wege-hover']) map.setLayerZoomRange(id, 9, 24);
    map.addLayer({ id: 'wege-cluster', type: 'circle', source: 'wege-pts', maxzoom: 9, filter: ['has', 'point_count'],
      paint: { 'circle-color': '#1a73e8', 'circle-opacity': 0.9, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
        'circle-radius': ['step', ['get', 'point_count'], 13, 10, 17, 50, 22] } });
    map.addLayer({ id: 'wege-cluster-n', type: 'symbol', source: 'wege-pts', maxzoom: 9, filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true },
      paint: { 'text-color': '#fff' } });
    map.addLayer({ id: 'wege-dot', type: 'circle', source: 'wege-pts', maxzoom: 9, filter: ['!', ['has', 'point_count']],
      paint: { 'circle-color': ['get', 'color'], 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    // Kilometer an der gewählten Tour: 1, 2, 3 … (lange Touren: alle 5 bzw. 10 km)
    map.addLayer({ id: 'weg-km-dot', type: 'circle', source: 'weg-km',
      paint: { 'circle-color': '#fff', 'circle-radius': 9, 'circle-stroke-color': '#1a73e8', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'weg-km', type: 'symbol', source: 'weg-km',
      layout: { 'text-field': ['get', 'km'], 'text-font': ['Noto Sans Bold'], 'text-size': 10, 'text-allow-overlap': true, 'symbol-sort-key': ['get', 'n'] },
      paint: { 'text-color': '#1a73e8' } });
    map.on('click', 'wege-cluster', async (e) => {
      const f = e.features[0];
      const z = await map.getSource('wege-pts').getClusterExpansionZoom(f.properties.cluster_id);
      map.easeTo({ center: f.geometry.coordinates, zoom: Math.max(z, 9.2) });
    });
    // Antippen mit Spielraum: Linien sind nur 2–4 px dünn – erst genau, dann immer weiter um den Punkt, am Handy
    // bis 24 px um den Finger, mit der Maus bis 8 px
    map.on('click', (e) => {
      // Beim Zuschneiden gehört ein Tipp auf die Karte den Punkten der Tour
      if (comparing || editing) return;
      const reach = matchMedia('(pointer: coarse)').matches ? [0, 8, 16, 24] : [0, 4, 8];
      const layers = ['wege-dot', 'wege-line'].filter((id) => map.getLayer(id));
      if (map.queryRenderedFeatures(e.point, { layers: ['wege-cluster'] }).length) return;   // geht auf (oben)
      for (const r of reach) {
        const { x, y } = e.point;
        const f = map.queryRenderedFeatures(r ? [[x - r, y - r], [x + r, y + r]] : e.point, { layers })[0];
        if (!f) continue;
        const id = f.properties.id;
        // Vergleichen: auf der Karte ankreuzen wie in der Liste
        if (picking && tab === 'wege') { content.querySelector(`tr[data-id="${CSS.escape(id)}"]`)?.click(); return; }
        if (tab === 'bahn') selectConn(id, { push: true }); else if (tab === 'geplant') selectTour(id, { push: true }); else select(id, { push: true });
        return;
      }
    });
    for (const id of ['wege-cluster', 'wege-dot']) {
      map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
    }
    map.on('mousemove', 'wege-line', (e) => { map.getCanvas().style.cursor = 'pointer'; hover(e.features[0].properties.id); });
    map.on('mouseleave', 'wege-line', () => { map.getCanvas().style.cursor = ''; hover(null); });
    map.on('mousemove', 'weg-sel', (e) => {
      if (!selected || !elevation) return;
      const c = 'start' in selected ? trackCoords(selected) : coordsOf(selected.shape), cum = cumOf(selected, c);
      const p = nearestOnLine(c, cum, e.lngLat.toArray());
      showHover(map, p.point);
      elevation.showAt(p.along / 1000 * chartScale);
    });
    map.on('mouseleave', 'weg-sel', () => { showHover(map, null); elevation?.showAt(null); if (comparing) { compareHover(null); compareView?.hover(null); } });
    // Vergleich: Maus über einer Linie hebt sie hervor (auch im Diagramm), Doppelklick macht sie zur aktuellen
    map.on('mousemove', 'weg-sel', (e) => {
      if (!comparing) return;
      const id = e.features[0]?.properties.id ?? null;
      compareHover(id === compareFocus ? null : id);
      compareView?.hover(id);
    });
    map.on('click', 'weg-sel', (e) => {
      if (!comparing || !compareFocus || !matchMedia('(pointer: coarse)').matches) return;
      const id = e.features[0]?.properties.id;
      if (!id || id === compareFocus) return;
      if (compareHot === id) { openCompare(comparing.map((tk) => tk.id), { push: true, focus: id, same: compareSame }); return; }
      compareHover(id);
      compareView?.hover(id);
    });
    map.on('dblclick', 'weg-sel', (e) => {
      const id = e.features[0]?.properties.id;
      if (!comparing || !compareFocus || !id || id === compareFocus) return;
      e.preventDefault();
      openCompare(comparing.map((tk) => tk.id), { push: true, focus: id, same: compareSame });
    });
  } else { map.getSource('wege').setData(fc); map.getSource('wege-pts').setData(startsOf(fc)); }
  // Orte: Punkte mit Namen, in der Farbe ihrer Liste (geteilte rot)
  const orte = { type: 'FeatureCollection', features: tab === 'orte' ? orteFeatures() : [] };
  if (!map.getSource('orte')) {
    map.addSource('orte', { type: 'geojson', data: orte });
    map.addLayer({ id: 'orte-dot', type: 'circle', source: 'orte',
      paint: { 'circle-color': ['get', 'color'], 'circle-radius': 7, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'orte-name', type: 'symbol', source: 'orte', minzoom: 11,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-anchor': 'left', 'text-offset': [0.9, 0], 'text-optional': true },
      paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });
    map.on('click', 'orte-dot', (e) => {
      const id = e.features[0].properties.id;
      content.querySelector(`tr[data-place="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  } else map.getSource('orte').setData(orte);
  // Ausgewählt: keine Punkte, nur die eine Linie (die weg-sel zeigt)
  for (const id of ['wege-cluster', 'wege-cluster-n', 'wege-dot']) map.setLayoutProperty(id, 'visibility', selected || comparing ? 'none' : 'visible');
  map.getSource('weg-km').setData(kmMarks(selected));

  // Gewähltes obenauf (Wege nach Tempo gefärbt); der Rest tritt zurück
  // (Wege tragen ihre Deckkraft nach Alter mit, alles andere gilt als 1)
  const age = ['coalesce', ['get', 'opacity'], 1];
  map.setPaintProperty('wege-line', 'line-opacity', ['*', age, selected ? 0.5 : 0.9]);
  map.setPaintProperty('wege-line', 'line-color', selected ? REST : ['get', 'color']);
  map.setPaintProperty('wege-casing', 'line-opacity', selected ? 0 : ['*', age, 0.8]);
  // Im Vergleich stören alle anderen nur
  for (const id of ['wege-casing', 'wege-line', 'wege-hover']) map.setLayoutProperty(id, 'visibility', comparing ? 'none' : 'visible');
  map.setPaintProperty('wege-dot', 'circle-opacity', age);
  markers.forEach((m) => m.remove());
  markers = [];
  if (!comparing && map.getLayer('weg-sel')) {
    map.setPaintProperty('weg-sel', 'line-width', SEL_WIDTH);
    map.setPaintProperty('weg-sel', 'line-opacity', 1);
    map.setPaintProperty('weg-sel-casing', 'line-width', SEL_CASING);
  }
  if (selected?.legs) {
    // Verbindung: jeder Abschnitt in seiner Farbe, Fußwege grau
    map.getSource('weg-sel').setData({ type: 'FeatureCollection', features: selected.legs.filter((l) => l.coords?.length > 1).map((l) => ({
      type: 'Feature', properties: { color: l.walk ? '#868e96' : (l.color ?? '#1a73e8') }, geometry: { type: 'LineString', coordinates: l.coords },
    })) });
    noGradient();
    map.setPaintProperty('weg-sel', 'line-color', ['get', 'color']);
    const c = connCoords(selected);
    for (const [p, cls, icon] of [[c[0], 'start', 'trip_origin'], [c.at(-1), 'dest', 'sports_score']]) {
      if (!p) continue;
      const el = Object.assign(document.createElement('div'), { className: `wp-marker ${cls}`, innerHTML: `<span class="msr">${icon}</span>` });
      markers.push(new maplibregl.Marker({ element: el }).setLngLat(p).addTo(map));
    }
  } else if (selected) {
    const isTrack = 'start' in selected;
    const c = isTrack ? trackCoords(selected) : coordsOf(selected.shape);
    map.getSource('weg-sel').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } });
    const grad = isTrack ? paintLegend(selected) : plan?.tk === selected ? paintPlan() : null;
    paintLine(selected, grad, isTrack ? colorOf(selected) : groupOf(selected).color);
    for (const [p, cls, icon] of [[c[0], 'start', 'trip_origin'], [c.at(-1), 'dest', 'sports_score']]) {
      if (!p) continue;
      const el = Object.assign(document.createElement('div'), { className: `wp-marker ${cls}`, innerHTML: `<span class="msr">${icon}</span>` });
      markers.push(new maplibregl.Marker({ element: el }).setLngLat(p).addTo(map));
    }
  } else if (comparing) {
    map.getSource('weg-sel').setData({ type: 'FeatureCollection', features: comparing.map((tk) => ({
      type: 'Feature', properties: { id: tk.id, color: tk.id === compareFocus ? CMP_OWN : CMP_GREY }, geometry: trackGeometry(tk),
    })) });
    noGradient();
    compareHover(null);
  } else {
    map.getSource('weg-sel').setData({ type: 'FeatureCollection', features: [] });
  }
  // Runde gehört zum gewählten Weg – sonst weg damit
  if (lapShown && !(selected && 'start' in selected)) showLap(null);
}

function hover(id) {
  if (editing) id = null;
  if (map.getLayer('wege-hover')) map.setFilter('wege-hover', ['==', ['get', 'id'], id ?? '']);
  content.querySelectorAll('tr.hover').forEach((r) => r.classList.remove('hover'));
  if (id) content.querySelector(`tr[data-id="${CSS.escape(id)}"], tr[data-tour="${CSS.escape(id)}"], tr[data-conn="${CSS.escape(id)}"]`)?.classList.add('hover');
}

/* ── Start ────────────────────────────────────────────────────────────────── */

async function load() {
  try { all = await tracks.all(); } catch { all = []; }
  coming = await incoming.all();
  planned = tours.all();
  conns = connections.all();
  folderOn = !!(await folder.info().catch(() => null))?.connected;
}

async function openSharedList(code) {
  try {
    const o = await unpackJson(code);
    sharedList = { name: String(o.n || t('wege.places.shared.default_name')).slice(0, 40), items: (o.p ?? []).filter((x) => Number.isFinite(x[0]) && Number.isFinite(x[1]))
      .map(([lon, lat, name, label]) => ({ point: [lon, lat], name: String(name || t('wege.places.shared.default_place')).slice(0, 80), label: String(label || '').slice(0, 120) })) };
  } catch { toast(t('wege.places.shared.bad')); }
}

function route() {
  const p = new URLSearchParams(location.search);
  tab = tabOf(p);
  const sharedTrack = location.hash.match(/^#weg=(.+)$/)?.[1];
  if (sharedTrack) openSharedTrack(sharedTrack);
  else if (location.hash === '#datei') openSharedTrack(null);
  else if (p.get('id')) select(p.get('id'));
  else if (p.get('conn')) selectConn(p.get('conn'));
  else if (p.get('tour')) selectTour(p.get('tour'));
  else if (p.get('compare')) openCompare(p.get('compare').split(',').filter(Boolean), { focus: p.get('focus'), same: p.get('same') });
  else showList();
}
addEventListener('popstate', () => { route(); fitView(); });
// Geteilte Aufzeichnung geöffnet, während die Seite schon offen ist
addEventListener('hashchange', async () => {
  if (/^#k=/.test(location.hash)) await openShort();
  if (/^#(weg=|datei$)/.test(location.hash)) { route(); fitView(); }
});
/** Kurzer Link (#k=…): den Inhalt vom Server holen – danach steht der lange in der Adresse */
async function openShort() {
  const r = await resolveShort();
  if (typeof r === 'string') toast(r);
}

/* Aus dem Ordner kam etwas dazu oder ging weg */
addEventListener('wmap:folder', async (e) => {
  // Zwischenstand beim Einlesen: gebündelt nachziehen, die Liste springt dabei nicht nach oben
  if (e.detail?.partial) { listSoon(); return; }
  await load();
  if (settleIncoming()) return;
  const list = tab === 'bahn' ? conns : tab === 'geplant' ? planned : all;
  if (selected?.incoming) return;
  if (selected) { if (!list.some((tk) => tk.id === selected.id)) showList(); else listStale = true; }
  else if (comparing) listStale = true;
  else { refreshList(); paintDupHint(); }
  autoNames();
});

/*
 * Im Hintergrund kamen Touren dazu oder änderten sich – Health Connect, Abgleich im Service Worker, Aufzeichnung,
 * Import, Teilen (wmap:data mit Art „track“/„tour“, wmap:health): Die Übersicht zieht nach, ohne die Ansicht zu
 * wechseln. Gesammelt (viele Meldungen beim Import), offen bleibt ein geöffneter Weg; angekreuzte bleiben angekreuzt.
 */
/* Finger auf der Liste oder sie rollt noch: nicht dazwischen neu zeichnen, sonst geht der Tipp ins Leere und das Rollen stoppt */
let touching = false, moved = 0;
content.addEventListener('pointerdown', () => { touching = true; }, { passive: true });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { touching = false; moved = Date.now(); }, { passive: true });
content.addEventListener('scroll', () => { moved = Date.now(); }, { passive: true });
const inHand = () => touching || Date.now() - moved < 400;

const rowKey = (r) => r.dataset.id ?? r.dataset.incoming ?? r.dataset.tour ?? r.dataset.conn ?? r.dataset.place;
let waitHand = null;
/** Übersicht nachziehen, ohne dass der Nutzer etwas merkt: Rollstand, Auf- und Zugeklapptes, Suche und Fokus bleiben */
function refreshList() {
  if (extTab(tab)) { extBox?.event('tours'); return; }
  if (waitHand) return;
  if (inHand()) { waitHand = setTimeout(() => { waitHand = null; if (selected || comparing) listStale = true; else refreshList(); }, 300); return; }
  const y = content.scrollTop;
  const empty = !{ wege: all.length + coming.length, geplant: planned.length, bahn: conns.length }[tab] && tab !== 'orte';
  const box = $('.wege-groups', content);
  // Erste oder letzte Tour: andere Teile auf der Seite, darum ganz neu
  if (!box || empty !== !!$('.tour-empty', content) || (tab === 'wege' && !!all.length !== !!$('.wege-head-box', content))) {
    showList({ quiet: true });
    content.scrollTop = y;
    return;
  }
  // Was gerade offen oder zu ist, bleibt so (bei der Suche ist alles offen)
  if (!norm(query[tab]).trim()) for (const d of box.querySelectorAll('[data-fold]')) folds.set(`${tab}:${d.dataset.fold}`, d.open);
  const top = content.getBoundingClientRect().top;
  const find = (k) => [...box.querySelectorAll('tr')].find((r) => rowKey(r) === k);
  // Die oberste sichtbare Zeile bleibt stehen, auch wenn darüber etwas dazukommt
  const first = y > 0 ? [...box.querySelectorAll('tr')].find((r) => { const b = r.getBoundingClientRect(); return b.height && b.bottom > top && rowKey(r); }) : null;
  const key = first && rowKey(first), was = first?.getBoundingClientRect().top;
  const focus = box.contains(document.activeElement) ? document.activeElement.closest('tr') : null;
  const focusKey = focus && rowKey(focus);
  const counts = { wege: all.length + coming.length, geplant: planned.length, bahn: conns.length, orte: places.all().filter((p) => p.kind !== 'home' && p.kind !== 'work').length };
  for (const tabEl of content.querySelectorAll('[role="tab"][data-tab]')) if ($('small', tabEl)) $('small', tabEl).textContent = counts[tabEl.dataset.tab];
  paintGroups();
  const now = key && find(key);
  content.scrollTop = now && now.getBoundingClientRect().height ? content.scrollTop + now.getBoundingClientRect().top - was : y;
  if (focusKey && !box.contains(document.activeElement)) find(focusKey)?.focus({ preventScroll: true });
}

let freshList = null;
let listStale = false;                            // kam etwas, während ein Weg offen war → beim Zurück nachziehen
function listSoon() {
  // Nicht jedes Mal neu warten: Beim Einlesen kommt ständig etwas, die Liste stünde sonst bis zum Ende still
  freshList ??= setTimeout(async () => {
    freshList = null;
    if (selected?.incoming) { await load(); if (settleIncoming()) return; }
    if (selected || comparing) { listStale = true; return; }
    const before = all.length;
    await load();
    if (selected || comparing) { listStale = true; return; }
    refreshList();
    if (all.length !== before) autoNames();
  }, 800);
}
addEventListener('wmap:data', (e) => { if (['track', 'tour'].includes(e.detail?.kind)) listSoon(); });
addEventListener('wmap:incoming', listSoon);
addEventListener('wmap:health', (e) => { if (e.detail?.added) listSoon(); });

/*
 * Namen vergeben (data/auto-name.js): frisch importierte Wege und solche, die nur nach Datei, App oder Datum
 * heißen – im Hintergrund, die Liste zieht alle paar Sekunden nach
 */
let nameRepaint = null;
async function autoNames() {
  const n = await nameAll(all, {
    onEach: (id, name) => {
      all = all.map((x) => (x.id === id ? { ...x, name, nameAuto: name } : x));
      nameRepaint ??= setTimeout(() => { nameRepaint = null; if (!selected && !comparing && tab === 'wege') refreshList(); }, 2000);
    },
  }).catch(() => 0);
  if (n) toast(t('wege.auto_names', { n }));
}

await load();
if (params.get('liste')) await openSharedList(params.get('liste'));
await openShort();
route();
fitView();
autoSync({ look: true });
autoNames();
// Lesezeichen geändert (auch aus dem Ordner): Orte neu
addEventListener('wmap:saved', () => { if (tab === 'orte' && !selected) refreshList(); });
