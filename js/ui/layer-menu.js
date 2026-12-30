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
 * An und aus geht alles mit Chips; ein Hinweis bzw. die Legende steht nur bei dem, was an ist.
 *
 * Die Wahl bleibt gespeichert (localStorage „wmap.layers“).
 */
import { readLayers, saveLayers } from '../data/builtin-layers.js';
import { RELIEF, RELIEF_FOCUS, underRoute } from '../map/map.js';
import { layers as ownLayers, showLayer, hideLayer } from '../map/layers.js';
import { aerialProtocol } from '../map/aerial.js';
import { SAT, YEARS, satOf, showSatellite } from '../map/satellite.js';
import { showRails, RAIL_KINDS } from '../map/rail-lines.js';
import { linkNote } from '../data/map-share.js';
import { refreshLive, isShared } from '../data/own-map.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

const DEFAULT = { base: 'map', relief: true, hiking: false, cycling: false, mtb: false, slopes: false, rails: false, houses: true, year: '', added: [] };

const TRAILS = {
  hiking: { label: t('layers_menu.trails.hiking'), icon: 'hiking', url: 'hiking' },
  cycling: { label: t('layers_menu.trails.cycling'), icon: 'directions_bike', url: 'cycling' },
  mtb: { label: t('layers_menu.trails.mtb'), icon: 'landscape', url: 'mtb' },
  slopes: { label: t('layers_menu.trails.slopes'), icon: 'downhill_skiing', url: 'slopes', hint: t('layers_menu.trails.slopes_hint') },
};
/* Mitgelieferte Ebenen, wie sie im Menü heißen (data/builtin-layers.js) */
const EXTRA = {
  ...Object.fromEntries(Object.entries(TRAILS).map(([k, x]) => [k, { ...x, hint: x.hint ?? t('layers_menu.trails.hint') }])),
  rails: { label: t('layers_menu.rails.title'), icon: 'train', hint: '' },
};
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

  function toggle(open = box.hidden) {
    box.hidden = !open;
    if (open) paint();
  }
  document.addEventListener('click', (e) => {
    if (!box.hidden && !box.contains(e.target) && !e.target.closest('.layer-ctrl') && !e.target.closest('dialog')) toggle(false);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) toggle(false); });

  const chip = (name, on, icon, label, hint = '') => `<label class="export-chip" ${hint ? `title="${hint}"` : ''}><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span class="msr">${icon}</span> ${label}</label>`;
  const chips = (label, list) => `<div class="export-chips" role="group" aria-label="${label}">${list.join('')}</div>`;
  const base = (key, label) => `<button type="button" data-base="${key}" aria-pressed="${state.base === key}"><span class="layer-thumb thumb-${key}"></span>${label}</button>`;
  /** Woher eine eigene Ebene kommt – im Tooltip */
  const ownHint = (l) => esc(l.source?.kind === 'plugin' ? t('layers_menu.own.plugin_by', { operator: l.source.operator ?? '?' }) : l.raster?.auth ? t('layers_menu.own.private') : l.raster ? t('layers_menu.own.tiles') : t('layers_menu.own.objects', { count: l.count ?? '' }));

  async function paint() {
    try { own = (await ownLayers.all()).filter((l) => !isShared(l) || l.onMain); } catch { own = []; }
    const notes = own.filter((l) => linkNote(l));
    const extra = [
      ...state.added.map((k) => chip(k, state[k], EXTRA[k].icon, EXTRA[k].label, EXTRA[k].hint)),
      ...own.map((l) => chip(`own:${l.id}`, l.onMain && l.visible, l.raster ? 'grid_on' : 'scatter_plot', `<span class="chip-name">${esc(l.name)}</span>`, ownHint(l))),
    ];
    box.innerHTML = `
      <header><strong>${t('layers_menu.title')}</strong><button type="button" class="button" data-shape="round no-background" data-l="close" title="${t('common.close')}"><span class="msr">close</span></button></header>
      <div class="layer-bases">
        ${base('map', t('layers_menu.base.map'))}
        ${base('sat', t('layers_menu.base.sat'))}
        ${street && !embed ? `<button type="button" data-l="street"><span class="layer-thumb thumb-street"><span class="msr">streetview</span></span><span>${t('layers_menu.base.street')} <small class="layer-beta">${t('layers_menu.base.beta')}</small></span></button>` : ''}
      </div>
      ${state.base === 'sat' ? `<label class="settings-select layer-year"><span><strong>${t('layers_menu.year.title')}</strong><small>${t(state.year ? 'layers_menu.year.hint_year' : 'layers_menu.year.hint_best')}</small></span>
        <select name="year"><option value="">${t('layers_menu.year.best')}</option>${YEARS.map((y) => `<option value="${y}" ${String(y) === String(state.year) ? 'selected' : ''}>${y}</option>`).join('')}</select></label>` : ''}
      <h4>${t('layers_menu.groups.map')}</h4>
      ${chips(t('layers_menu.groups.map'), [
    chip('relief', state.relief, 'terrain', t('layers_menu.relief.title'), t('layers_menu.relief.hint')),
    chip('houses', state.houses, 'apartment', t('layers_menu.houses.title'), t('layers_menu.houses.hint')),
  ])}
      <h4>${t('layers_menu.own.title')}</h4>
      ${extra.length ? chips(t('layers_menu.own.title'), extra) : `<p class="layer-note">${t('layers_menu.own.none')}</p>`}
      ${state.rails ? `<p class="layer-note rail-kinds">${RAIL_KINDS.map((k) => `<span><i style="--c:${k.color}"></i>${t(`layers_menu.rails.${k.key}`)}</span>`).join(' ')}</p>` : ''}
      ${outdoor() ? `<p class="layer-note">${t('layers_menu.trails.note')}</p>` : ''}
      ${notes.map((l) => `<p class="layer-note">${esc(l.name)}: <span class="link-note">${esc(linkNote(l))}</span></p>`).join('')}
      <div class="layer-actions">
        <a class="button layer-manage" href="./karte.html?neu"><span class="msr">add_location_alt</span> ${t('own_map.new')}</a>
        <a class="button layer-manage" href="./plugins.html${own.length ? '?f=own' : '?f=layer'}"><span class="msr">tune</span> ${t('layers_menu.manage')}</a>
      </div>
      <button type="button" class="layer-export" data-l="export"><span class="msr">download</span><span><strong>${t('area_export.title')}</strong><small>${t('area_export.hint')}</small></span><span class="msr">chevron_right</span></button>`;
  }

  box.addEventListener('click', async (e) => {
    const base = e.target.closest('[data-base]')?.dataset.base;
    if (base) { state.base = base; save(); applyBase(); applyOutdoor(); paint().then(() => box.querySelector(`[data-base="${base}"]`)?.focus({ preventScroll: true })); return; }
    const act = e.target.closest('[data-l]')?.dataset.l;
    if (act === 'close') toggle(false);
    if (act === 'export') {
      toggle(false);
      const { openAreaExport } = await import('./area-export.js');
      openAreaExport(map, {
        state: { base: state.base, relief: state.relief, trails: Object.keys(TRAILS).filter((k) => state[k]) },
        sat: SAT, own, toast,
        trails: Object.entries(TRAILS).filter(([key]) => state.added.includes(key)).map(([key, x]) => ({ key, id: `wmt-${key}`, tiles: trailTiles(x), label: x.label, icon: x.icon })),
      });
    }
    if (act === 'street') { toggle(false); dispatchEvent(new CustomEvent('wmap:street')); }
  });
  box.addEventListener('change', async (e) => {
    const t = e.target;
    if (!t.name) return;
    if (t.name.startsWith('own:')) {
      const l = own.find((x) => x.id === t.name.slice(4));
      if (!l) return;
      l.onMain = t.checked;
      if (t.checked) l.visible = true;
      await ownLayers.put(l);
      await applyOwn();
      return;
    }
    state[t.name] = t.type === 'checkbox' ? t.checked : t.value;
    save();
    applyAll();
    // Neu gezeichnet: der Fokus bleibt auf dem Chip bzw. der Auswahl
    paint().then(() => box.querySelector(`[name="${t.name}"]`)?.focus({ preventScroll: true }));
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
