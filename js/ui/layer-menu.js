/**
 * Ebenen-Menü der Karte – Knopf mit dem Ebenen-Symbol oben rechts.
 *
 *   Grundkarte   Karte · Satellit (Sentinel-2 weltweit, in 12 Bundesländern und
 *                11 anderen Ländern amtliche Luftbilder – Straßen und Namen
 *                bleiben obenauf, Häuser mit Luftbild auf dem Dach); das
 *                Satellitenbild auch nach Jahr, dann ohne Luftbilder
 *   3D-Gebäude   aus: nur das flache Bild
 *   Schwerpunkt  Wandern & Rad: große Straßen treten zurück, Wanderwege und
 *                Relief treten hervor
 *   Ebenen       Relief, Sperrungen & Baustellen (app/roads-layer.js), Wander-, Rad- und MTB-Wege, Pisten und Loipen
 *                (Waymarked Trails), Bahnstrecken (map/rail-lines.js)
 *   Eigene       eigene Ebenen und Plugins (IndexedDB, map/layers.js) an/aus –
 *                alles Weitere (holen, eigene Quelle, Deckkraft) unter
 *                „Verwalten“ auf der Plugins-Seite
 *   Herunterladen  der Ausschnitt als ZIP (ui/area-export.js)
 *
 * Die Wahl bleibt gespeichert (localStorage „wmap.layers“).
 */
import { local } from '../data/store.js';
import { RELIEF, RELIEF_FOCUS } from '../map/map.js';
import { layers as ownLayers, showLayer, hideLayer } from '../map/layers.js';
import { aerialProtocol } from '../map/aerial.js';
import { SAT, YEARS, satOf, showSatellite } from '../map/satellite.js';
import { showRails, RAIL_KINDS } from '../map/rail-lines.js';
import { linkNote } from '../data/map-share.js';
import { refreshLive, isShared } from '../data/own-map.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

const KEY = 'wmap.layers';
const DEFAULT = { base: 'map', focus: false, relief: true, hiking: false, cycling: false, mtb: false, slopes: false, rails: false, roads: false, houses: true, year: '' };

const TRAILS = {
  hiking: { label: t('layers_menu.trails.hiking'), icon: 'hiking', url: 'hiking' },
  cycling: { label: t('layers_menu.trails.cycling'), icon: 'directions_bike', url: 'cycling' },
  mtb: { label: t('layers_menu.trails.mtb'), icon: 'landscape', url: 'mtb' },
  slopes: { label: t('layers_menu.trails.slopes'), icon: 'downhill_skiing', url: 'slopes', hint: t('layers_menu.trails.slopes_hint') },
};
const trailTiles = (x) => `https://tile.waymarkedtrails.org/${x.url}/{z}/{x}/{y}.png`;
const WMT_ATTR = t('layers_menu.attribution.trails');

/* Große Straßen im Schwerpunkt „Wandern & Rad“ – Ebenen-IDs von OpenMapTiles/Liberty */
const BIG_ROADS = /(motorway|trunk|primary|secondary)/;

export function mountLayerMenu(map, { toast = () => {} } = {}) {
  aerialProtocol();
  // Eingebettet (einbinden.html): so, wie der Webseitenbetreiber es will, und nichts merken
  const embed = document.documentElement.classList.contains('embed');
  let state = { ...DEFAULT, ...(embed ? { base: /[?&]einbetten=sat\b/.test(location.search) ? 'sat' : 'map' } : local.get(KEY, {})) };
  let shown = [];                       // eigene Ebenen auf der Karte
  let own = [];
  const save = () => { if (!embed) local.set(KEY, state); };

  /* ── Auf die Karte ────────────────────────────────────────────────────── */

  // Unter den Routen und Treffern der App, über der Grundkarte
  const appLayer = () => map.getStyle().layers.find((l) => /^(route|hl-|highlight|reach|traffic|poi-dot)/.test(l.id))?.id;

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
      const on = state[k] || (state.focus && k === 'hiking');
      const id = `wmt-${k}`;
      if (on && !map.getSource(id)) {
        map.addSource(id, { type: 'raster', tileSize: 256, maxzoom: 17, tiles: [trailTiles(t)], attribution: WMT_ATTR });
        map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.85 } }, appLayer());
      }
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    }
  }

  function applyFocus() {
    if (map.getLayer('hillshade')) {
      map.setLayoutProperty('hillshade', 'visibility', state.relief || state.focus ? 'visible' : 'none');
      map.setPaintProperty('hillshade', 'hillshade-exaggeration', state.focus ? RELIEF_FOCUS : RELIEF);
    }
    // Auf dem Luftbild alle Straßen etwas zurückgenommen, im Schwerpunkt
    // „Wandern & Rad“ die großen noch mehr
    const sat = state.base === 'sat' ? 0.7 : 1;
    for (const l of map.getStyle().layers) {
      if (l.type !== 'line' || l['source-layer'] !== 'transportation') continue;
      map.setPaintProperty(l.id, 'line-opacity', (state.focus && BIG_ROADS.test(l.id) ? 0.4 : 1) * sat);
    }
    document.body.classList.toggle('focus-outdoor', state.focus);
  }

  async function applyOwn() {
    try { own = (await ownLayers.all()).filter((l) => !isShared(l) || l.onMain); } catch { own = []; }
    for (const l of shown) hideLayer(map, l.id);
    shown = own.filter((l) => l.onMain && l.visible);
    for (const l of shown) showLayer(map, l, { before: appLayer() });
  }

  // Sperrungen und Baustellen zeichnet app/roads-layer.js
  const applyRoads = () => dispatchEvent(new CustomEvent('wmap:roads', { detail: state.roads }));

  const applyRails = () => showRails(map, state.rails, appLayer());

  function applyAll() { applyBase(); applyTrails(); applyRails(); applyFocus(); applyRoads(); }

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

  const check = (name, on, icon, label, hint = '') => `
    <label class="layer-row"><span class="msr">${icon}</span><span><strong>${label}</strong>${hint ? `<small>${hint}</small>` : ''}</span>
      <input type="checkbox" data-shape="toggle" name="${name}" ${on ? 'checked' : ''}></label>`;

  async function paint() {
    try { own = (await ownLayers.all()).filter((l) => !isShared(l) || l.onMain); } catch { own = []; }
    box.innerHTML = `
      <header><strong>${t('layers_menu.title')}</strong><button type="button" class="button" data-shape="round no-background" data-l="close" title="${t('common.close')}"><span class="msr">close</span></button></header>
      <div class="layer-bases">
        <button type="button" data-base="map" aria-pressed="${state.base === 'map'}"><span class="layer-thumb thumb-map"></span>${t('layers_menu.base.map')}</button>
        <button type="button" data-base="sat" aria-pressed="${state.base === 'sat'}"><span class="layer-thumb thumb-sat"></span>${t('layers_menu.base.sat')}</button>
        <!-- Street View: vorerst nicht im Menü (Umsehen am Ort und Menü bleiben) -->
      </div>
      ${state.base === 'sat' ? `<label class="settings-select layer-year"><span><strong>${t('layers_menu.year.title')}</strong><small>${t(state.year ? 'layers_menu.year.hint_year' : 'layers_menu.year.hint_best')}</small></span>
        <select name="year"><option value="">${t('layers_menu.year.best')}</option>${YEARS.map((y) => `<option value="${y}" ${String(y) === String(state.year) ? 'selected' : ''}>${y}</option>`).join('')}</select></label>` : ''}
      ${check('houses', state.houses, 'apartment', t('layers_menu.houses.title'), t('layers_menu.houses.hint'))}
      ${check('focus', state.focus, 'hiking', t('layers_menu.focus.title'), t('layers_menu.focus.hint'))}
      <h4>${t('layers_menu.title')}</h4>
      ${check('relief', state.relief || state.focus, 'terrain', t('layers_menu.relief.title'), t('layers_menu.relief.hint'))}
      ${check('roads', state.roads, 'block', t('layers_menu.roads.title'), t('layers_menu.roads.hint'))}
      ${Object.entries(TRAILS).map(([k, trail]) => check(k, state[k] || (state.focus && k === 'hiking'), trail.icon, trail.label, trail.hint ?? t('layers_menu.trails.hint'))).join('')}
      ${check('rails', state.rails, 'train', t('layers_menu.rails.title'), `<span class="rail-kinds">${RAIL_KINDS.map((k) => `<span><i style="--c:${k.color}"></i>${t(`layers_menu.rails.${k.key}`)}</span>`).join(' ')}</span>`)}
      <h4>${t('layers_menu.own.title')}</h4>
      ${own.length ? own.map((l) => check(`own:${l.id}`, l.onMain && l.visible, l.raster ? 'grid_on' : 'scatter_plot', esc(l.name),
        linkNote(l) ? `<span class="link-note">${esc(linkNote(l))}</span>` : esc(l.source?.kind === 'plugin' ? t('layers_menu.own.plugin_by', { operator: l.source.operator ?? '?' }) : l.raster?.auth ? t('layers_menu.own.private') : l.raster ? t('layers_menu.own.tiles') : t('layers_menu.own.objects', { count: l.count ?? '' })))).join('')
        : `<p class="muted">${t('layers_menu.own.none')}</p>`}
      <a class="button layer-manage" href="./karte.html?neu"><span class="msr">add_location_alt</span> ${t('own_map.new')}</a>
      <a class="button layer-manage" href="./plugins.html${own.length ? '?f=own' : ''}"><span class="msr">tune</span> ${t('layers_menu.manage')}</a>
      <button type="button" class="layer-export" data-l="export"><span class="msr">download</span><span><strong>${t('area_export.title')}</strong><small>${t('area_export.hint')}</small></span><span class="msr">chevron_right</span></button>`;
  }

  box.addEventListener('click', async (e) => {
    const base = e.target.closest('[data-base]')?.dataset.base;
    if (base) { state.base = base; save(); applyBase(); applyFocus(); paint(); return; }
    const act = e.target.closest('[data-l]')?.dataset.l;
    if (act === 'close') toggle(false);
    if (act === 'export') {
      toggle(false);
      const { openAreaExport } = await import('./area-export.js');
      openAreaExport(map, {
        state: { base: state.base, relief: state.relief || state.focus, trails: Object.keys(TRAILS).filter((k) => state[k] || (state.focus && k === 'hiking')) },
        sat: SAT, own, toast,
        trails: Object.entries(TRAILS).map(([key, x]) => ({ key, id: `wmt-${key}`, tiles: trailTiles(x), label: x.label, icon: x.icon })),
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
    paint();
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
      applyBase(); applyFocus();
      if (!box.hidden) paint();
    },
  };
}
