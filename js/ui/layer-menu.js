/**
 * Ebenen-Menü der Karte – Knopf mit dem Ebenen-Symbol oben rechts.
 *
 *   Grundkarte   Karte · Satellit (Sentinel-2 weltweit, in 12 Bundesländern und
 *                11 anderen Ländern amtliche Luftbilder – Straßen und Namen
 *                bleiben obenauf, Häuser mit Luftbild auf dem Dach); das
 *                Satellitenbild auch nach Jahr, dann ohne Luftbilder
 *                Umsehen (Beta, nur mit `street`): startet Street View (map/street.js) in der Kartenmitte
 *   Auf der Karte  Relief, 3D-Gebäude (aus: nur das flache Bild)
 *   Erweiterungen  was unter „Erweiterungen“ aktiviert ist (pages/plugins.js), an/aus: mitgelieferte Ebenen
 *                (data/builtin-layers.js) – Wander-, Rad- und MTB-Wege, Pisten und Loipen (Waymarked Trails),
 *                Bahnstrecken (map/rail-lines.js) – sowie eigene
 *                Ebenen und Plugins (IndexedDB, map/layers.js). Mit Wander-, Rad- oder MTB-Wegen treten große
 *                Straßen zurück und das Relief hervor. Alles Weitere (holen, eigene Quelle, Deckkraft) unter
 *                „Verwalten“
 *   Herunterladen  der Ausschnitt als ZIP (ui/area-export.js)
 * Das Popup hängt am Knopf. Es zeigt höchstens fünf dieser Ebenen: was an ist, dann die zuletzt benutzten. Gibt es
 * mehr, führt „Alle Ebenen“ zu einer Liste mit Suche, nach Herkunft sortiert (an, eigene, Erweiterungen). Ein Hinweis
 * bzw. die Legende steht nur bei dem, was an ist.
 *
 * Die Wahl bleibt gespeichert (localStorage „wmap.layers“).
 */
import { readLayers, saveLayers } from '../data/builtin-layers.js';
import { RELIEF, RELIEF_FOCUS, underRoute } from '../map/map.js';
import { layers as ownLayers, showLayer, hideLayer } from '../map/layers.js';
import { extLayers, showExt } from '../extensions/on-map.js';
import { aerialProtocol } from '../map/aerial.js';
import { SAT, YEARS, satOf, showSatellite } from '../map/satellite.js';
import { showRails, RAIL_KINDS } from '../map/rail-lines.js';
import { linkNote } from '../data/map-share.js';
import { refreshLive, isShared } from '../data/own-map.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

const DEFAULT = { base: 'map', relief: true, hiking: false, cycling: false, mtb: false, slopes: false, rails: false, houses: true, year: '', added: [], recent: [] };
const ROWS = 5;                         // so viele Ebenen stehen gleich im Popup
const GROUP = 3;                        // so viele je Herkunft in „Alle Ebenen“, der Rest auf Wunsch

const TRAILS = {
  hiking: { label: t('layers_menu.trails.hiking'), icon: 'hiking', url: 'hiking' },
  cycling: { label: t('layers_menu.trails.cycling'), icon: 'directions_bike', url: 'cycling' },
  mtb: { label: t('layers_menu.trails.mtb'), icon: 'landscape', url: 'mtb' },
  slopes: { label: t('layers_menu.trails.slopes'), icon: 'downhill_skiing', url: 'slopes' },
};
/* Mitgelieferte Ebenen, wie sie im Menü heißen (data/builtin-layers.js) */
const EXTRA = { ...TRAILS, rails: { label: t('layers_menu.rails.title'), icon: 'train' } };
const trailTiles = (x) => `https://tile.waymarkedtrails.org/${x.url}/{z}/{x}/{y}.png`;
const WMT_ATTR = t('layers_menu.attribution.trails');

/* Mit diesen Wegen treten große Straßen zurück */
const OUTDOOR = ['hiking', 'cycling', 'mtb'];
/* Große Straßen – Ebenen-IDs von OpenMapTiles/Liberty */
const BIG_ROADS = /(motorway|trunk|primary|secondary)/;

export function mountLayerMenu(map, { toast = () => {}, street = false } = {}) {
  aerialProtocol();
  // Eingebettet (einbinden.html): so, wie der Webseitenbetreiber es will, und nichts merken
  const embed = document.documentElement.classList.contains('embed');
  let state = { ...DEFAULT, ...(embed ? { base: /[?&]einbetten=sat\b/.test(location.search) ? 'sat' : 'map' } : readLayers()) };
  const outdoor = () => OUTDOOR.some((k) => state[k]);
  let shown = [];                       // eigene Ebenen auf der Karte
  let own = [];
  const save = () => { if (!embed) saveLayers(state); };

  /* ── Auf die Karte ────────────────────────────────────────────────────── */

  // Unter den Routen und Treffern der App, über der Grundkarte
  const appLayer = () => underRoute(map);

  function applyBase() {
    const sat = state.base === 'sat';
    const list = satOf(state.year);
    showSatellite(map, sat, list);
    // Häuser: graue Wände, das Luftbild auf dem Dach (map/buildings.js)
    map.wmapBuildings?.setSat(sat, list);
    map.wmapBuildings?.setFlat(!state.houses);
    document.body.classList.toggle('base-sat', sat);
  }

  function applyTrails() {
    for (const [k, t] of Object.entries(TRAILS)) {
      const on = state[k];
      const id = `wmt-${k}`;
      if (on && !map.getSource(id)) {
        map.addSource(id, { type: 'raster', tileSize: 256, maxzoom: 17, tiles: [trailTiles(t)], attribution: WMT_ATTR });
        map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.85 } }, appLayer());
      }
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    }
  }

  function applyOutdoor() {
    if (map.getLayer('hillshade')) {
      map.setLayoutProperty('hillshade', 'visibility', state.relief ? 'visible' : 'none');
      map.setPaintProperty('hillshade', 'hillshade-exaggeration', outdoor() ? RELIEF_FOCUS : RELIEF);
    }
    // Auf dem Luftbild alle Straßen etwas zurückgenommen, mit Wegen darauf die großen noch mehr
    const sat = state.base === 'sat' ? 0.7 : 1;
    for (const l of map.getStyle().layers) {
      if (l.type !== 'line' || l['source-layer'] !== 'transportation') continue;
      map.setPaintProperty(l.id, 'line-opacity', (outdoor() && BIG_ROADS.test(l.id) ? 0.4 : 1) * sat);
    }
  }

  async function applyOwn() {
    try { own = (await ownLayers.all()).filter((l) => !isShared(l) || l.onMain); } catch { own = []; }
    for (const l of shown) hideLayer(map, l.id);
    shown = own.filter((l) => l.onMain && l.visible);
    for (const l of shown) showLayer(map, l, { before: appLayer() });
  }

  const applyRails = () => showRails(map, state.rails, appLayer());

  function applyAll() { applyBase(); applyTrails(); applyRails(); applyOutdoor(); }

  /* ── Knopf und Menü ───────────────────────────────────────────────────── */

  const ctrl = {
    onAdd() {
      const el = document.createElement('div');
      el.className = 'maplibregl-ctrl maplibregl-ctrl-group layer-ctrl';
      el.innerHTML = `<button type="button" title="${t('layers_menu.button')}" aria-haspopup="dialog"><span class="msr">layers</span></button>`;
      el.querySelector('button').addEventListener('click', () => toggle());
      return el;
    },
    onRemove() {},
  };
  map.addControl(ctrl, 'top-right');

  const box = document.createElement('div');
  box.className = 'layer-menu';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', t('layers_menu.title'));
  document.body.append(box);

  let page = 'main';                    // 'main' | 'all'
  let query = '', wide = new Set();     // „Alle Ebenen“: Suche und aufgeklappte Gruppen
  let picked = [];                      // Ebenen im Popup; bleiben stehen, solange es offen ist
  let items = [];
  function toggle(open = box.hidden) {
    box.hidden = !open;
    if (!open) return;
    page = 'main'; query = ''; wide = new Set(); picked = [];
    paint();
  }
  document.addEventListener('click', (e) => {
    if (!box.hidden && !e.composedPath().includes(box) && !e.target.closest('.layer-ctrl') && !e.target.closest('dialog')) toggle(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { if (page === 'all') { page = 'main'; paint(); } else toggle(false); } });
  addEventListener('resize', () => { if (!box.hidden) place(); });

  /** Neben den Knopf; passt es darunter nicht hin, rückt es nach oben */
  function place() {
    const b = document.querySelector('.layer-ctrl')?.getBoundingClientRect();
    if (!b) return;
    const edge = 8 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0);
    box.style.right = `${innerWidth - b.left + 6}px`;
    box.style.maxHeight = `${innerHeight - edge - 8}px`;
    box.style.top = `${Math.max(edge, Math.min(b.top, innerHeight - box.offsetHeight - 8))}px`;
  }

  /** Alles, was man zur Karte dazuschalten kann: Mitgeliefertes, eigene Ebenen, Ebenen von Erweiterungen */
  async function collect() {
    try { own = (await ownLayers.all()).filter((l) => !isShared(l) || l.onMain); } catch { own = []; }
    items = [
      ...state.added.map((k) => ({ key: k, kind: k === 'rails' ? 'rails' : 'trail', mine: false, label: EXTRA[k].label, icon: EXTRA[k].icon, from: 'WMap', on: !!state[k],
        ...(TRAILS[k] ? { id: `wmt-${k}`, tiles: trailTiles(TRAILS[k]) } : {}) })),
      ...own.map((l) => ({ key: `own:${l.id}`, kind: 'own', mine: !['plugin', 'preset'].includes(l.source?.kind), label: l.name, icon: l.raster ? 'grid_on' : 'scatter_plot', from: l.operator || l.source?.operator || '', on: !!(l.onMain && l.visible), layer: l })),
      ...extLayers().map((x) => ({ key: `ext:${x.id}`, kind: 'ext', mine: false, label: x.name, icon: 'extension', from: x.operator, on: x.on, ext: x })),
    ];
  }

  const row = (key, on, icon, label, hint = '') => `<label class="layer-row"><span class="msr">${icon}</span><span><strong>${label}</strong>${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" data-shape="toggle" name="${esc(key)}" ${on ? 'checked' : ''}></label>`;
  const chip = (key, on, icon, label) => `<label class="export-chip"><input type="checkbox" name="${key}" ${on ? 'checked' : ''}><span class="msr">${icon}</span>${label}</label>`;
  const itemRow = (x, from = false) => row(x.key, x.on, x.icon, esc(x.label), from ? esc(x.from) : '');
  const base = (key, label) => `<button type="button" data-base="${key}" aria-pressed="${state.base === key}"><span class="layer-thumb thumb-${key}"></span>${label}</button>`;
  const link = (icon, label, attr, extra = '') => `<${attr.startsWith('href') ? 'a' : 'button type="button"'} class="layer-row layer-go" ${attr}><span class="msr">${icon}</span><span><strong>${label}</strong></span>${extra}<span class="msr">chevron_right</span></${attr.startsWith('href') ? 'a' : 'button'}>`;

  function mainHtml() {
    if (!picked.length) {
      const recent = (x) => { const i = state.recent.indexOf(x.key); return i < 0 ? 999 : i; };
      picked = [...items].sort((a, b) => b.on - a.on || recent(a) - recent(b)).slice(0, ROWS).map((x) => x.key);
    }
    const list = picked.map((k) => items.find((x) => x.key === k)).filter(Boolean);
    const more = items.filter((x) => x.on && !picked.includes(x.key)).length;
    const notes = own.filter((l) => l.onMain && linkNote(l));
    return `
      <div class="layer-bases">
        ${base('map', t('layers_menu.base.map'))}
        ${base('sat', t('layers_menu.base.sat'))}
        ${street && !embed ? `<button type="button" data-l="street"><span class="layer-thumb thumb-street"><span class="msr">streetview</span><small class="layer-beta">${t('layers_menu.base.beta')}</small></span>${t('layers_menu.base.street')}</button>` : ''}
      </div>
      ${state.base === 'sat' ? `<label class="settings-select layer-year"><span><strong>${t('layers_menu.year.title')}</strong><small>${t(state.year ? 'layers_menu.year.hint_year' : 'layers_menu.year.hint_best')}</small></span>
        <select name="year"><option value="">${t('layers_menu.year.best')}</option>${YEARS.map((y) => `<option value="${y}" ${String(y) === String(state.year) ? 'selected' : ''}>${y}</option>`).join('')}</select></label>` : ''}
      <div class="export-chips layer-look">${chip('relief', state.relief, 'terrain', t('layers_menu.relief.title'))}${chip('houses', state.houses, 'apartment', t('layers_menu.houses.title'))}</div>
      <div class="layer-part">${list.map((x) => itemRow(x)).join('') || `<p class="layer-note">${t('layers_menu.own.none')}</p>`}
        ${state.rails && picked.includes('rails') ? `<p class="layer-note rail-kinds">${RAIL_KINDS.map((k) => `<span><i style="--c:${k.color}"></i>${t(`layers_menu.rails.${k.key}`)}</span>`).join(' ')}</p>` : ''}
        ${outdoor() ? `<p class="layer-note">${t('layers_menu.trails.note')}</p>` : ''}
        ${notes.map((l) => `<p class="layer-note">${esc(l.name)}: <span class="link-note">${esc(linkNote(l))}</span></p>`).join('')}
        ${items.length > ROWS ? link('layers', t('layers_menu.all'), 'data-l="all"', `<small>${more ? t('layers_menu.more_on', { n: more }) : items.length}</small>`) : ''}</div>
      <div class="layer-part">
        ${embed ? '' : `${link('add_location_alt', t('own_map.new'), 'href="./karte.html?neu"')}
        ${link('tune', t('layers_menu.manage'), `href="./plugins.html${own.length ? '?f=own' : '?f=layer'}"`)}`}
        ${link('download', t('area_export.title'), 'data-l="export"')}</div>`;
  }
  function allList() {
    const q = query.trim().toLowerCase();
    if (q) return items.filter((x) => `${x.label} ${x.from}`.toLowerCase().includes(q)).map((x) => itemRow(x, true)).join('') || `<p class="layer-note">${t('layers_menu.no_match')}</p>`;
    const by = (a, b) => a.label.localeCompare(b.label);
    const group = (key, title, list) => {
      if (!list.length) return '';
      const few = key === 'on' || wide.has(key) || list.length <= GROUP + 1 ? list : list.slice(0, GROUP);
      return `<h4>${title}<small>${list.length}</small></h4>${few.map((x) => itemRow(x, true)).join('')}${few.length < list.length ? `<button type="button" class="link-button" data-wide="${key}">${t('layers_menu.show_more', { n: list.length - few.length })}</button>` : ''}`;
    };
    const off = items.filter((x) => !x.on).sort(by);
    return group('on', t('layers_menu.groups.on'), items.filter((x) => x.on).sort(by)) + group('own', t('layers_menu.groups.own'), off.filter((x) => x.mine)) + group('ext', t('layers_menu.groups.ext'), off.filter((x) => !x.mine));
  }
  const allHtml = () => `
      <header><button type="button" class="button" data-shape="round no-background" data-l="back" title="${t('common.back')}"><span class="msr">arrow_back</span></button><strong>${t('layers_menu.all')}</strong></header>
      <input type="search" name="q" placeholder="${t('layers_menu.search', { n: items.length })}" value="${esc(query)}">
      <div class="layer-all">${allList()}</div>`;

  async function paint() {
    await collect();
    const y = box.scrollTop;
    box.classList.toggle('all', page === 'all');
    box.innerHTML = page === 'all' ? allHtml() : mainHtml();
    box.scrollTop = y;
    place();
  }

  box.addEventListener('click', async (e) => {
    const base = e.target.closest('[data-base]')?.dataset.base;
    if (base) { state.base = base; save(); applyBase(); applyOutdoor(); paint().then(() => box.querySelector(`[data-base="${base}"]`)?.focus({ preventScroll: true })); return; }
    const group = e.target.closest('[data-wide]')?.dataset.wide;
    if (group) { wide.add(group); box.querySelector('.layer-all').innerHTML = allList(); place(); return; }
    const act = e.target.closest('[data-l]')?.dataset.l;
    if (act === 'all' || act === 'back') { page = act === 'all' ? 'all' : 'main'; query = ''; if (act === 'back') picked = []; paint(); }
    if (act === 'export') {
      toggle(false);
      const { openAreaExport } = await import('./area-export.js');
      const dialog = openAreaExport(map, { state: { base: state.base, relief: state.relief }, sat: SAT, layers: items, toast });
      if (window.__wmap) window.__wmap.areaExport = dialog;
    }
    if (act === 'street') { toggle(false); dispatchEvent(new CustomEvent('wmap:street')); }
  });
  box.addEventListener('input', (e) => {
    if (e.target.name === 'q') { query = e.target.value; box.querySelector('.layer-all').innerHTML = allList(); place(); }
  });
  box.addEventListener('change', async (e) => {
    const { name, checked, type, value } = e.target;
    if (!name || name === 'q') return;
    const item = items.find((x) => x.key === name);
    if (item) state.recent = [name, ...state.recent.filter((k) => k !== name)].slice(0, 20);
    if (item?.kind === 'own') {
      const l = item.layer;
      l.onMain = checked;
      if (checked) l.visible = true;
      save();
      await ownLayers.put(l);
      await applyOwn();
    } else if (item?.kind === 'ext') {
      showExt(item.ext.id, checked);
      save();
    } else {
      state[name] = type === 'checkbox' ? checked : value;
      save();
      applyAll();
    }
    // In „Alle Ebenen“ bleibt die Liste stehen, damit nichts unter dem Finger wegrutscht
    if (page === 'all') { item.on = checked; return; }
    // Neu gezeichnet: der Fokus bleibt auf dem Schalter bzw. der Auswahl
    paint().then(() => box.querySelector(`[name="${CSS.escape(name)}"]`)?.focus({ preventScroll: true }));
  });

  // Behaltene Karten mit eigener Adresse: einmal je Start nachsehen, ob es etwas Neues gibt
  const start = () => { applyAll(); applyOwn().then(refreshLive).then((news) => { if (news) return applyOwn(); }).catch(() => {}); };
  if (map.loaded()) start(); else map.once('load', start);

  return {
    /** Eigene Ebenen, die gerade auf der Karte liegen (für Klicks) */
    shown: () => shown,
    open: () => toggle(true),
    /** Grundkarte ('map' | 'sat') – Street View schaltet das Luftbild nur für sich an (`save: false`) */
    base: () => state.base,
    setBase(b, { save: keep = true } = {}) {
      state.base = b;
      if (keep) save();
      applyBase(); applyOutdoor();
      if (!box.hidden) paint();
    },
  };
}
