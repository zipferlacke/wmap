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
import { firstRoadLayer, RELIEF, RELIEF_FOCUS } from '../map/map.js';
import { layers as ownLayers, showLayer, hideLayer } from '../map/layers.js';
import { aerialSources, aerialProtocol, state as stateLayer } from '../map/aerial.js';
import { showRails, RAIL_KINDS } from '../map/rail-lines.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

const KEY = 'wmap.layers';
const DEFAULT = { base: 'map', focus: false, relief: true, hiking: false, cycling: false, mtb: false, slopes: false, rails: false, roads: false, houses: true, year: '' };

/** Jahresbilder von EOX (nicht gewerblich) – nur, wenn jemand ein Jahr wählt */
const YEARS = [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2016];
const eox = (year) => ({
  id: `sat-s2-${year}`, tiles: `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless${year === 2016 ? '' : `-${year}`}_3857/default/g/{z}/{y}/{x}.jpg`, tileSize: 256, maxzoom: 14,
  attribution: year === 2016 ? t('layers_menu.attribution.satellite', { year }).replace('CC BY-NC-SA 4.0', 'CC BY 4.0') : t('layers_menu.attribution.satellite', { year }),
});
/** Mapterhorn: Sentinel-2 weltweit (10 m) – WebP, auch gewerblich frei */
const MAPTERHORN = 'https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp';

/*
 * Luftbilder (alle erst beim Heranzoomen), von unten nach oben:
 *   sat-world  weltweit Sentinel-2 von Mapterhorn (10 m, bis Zoom 13 – fehlt eine Kachel, springt die gröbere ein)
 *   sat-fine   was Mapterhorn schon scharf hat, fragt map/mapterhorn.js selbst ab
 *   der Rest   Dienste der Länder und Bundesländer (map/aerial.js) – nur, wo Mapterhorn noch nichts hat. Alle, die offen
 *              sind und Abrufe aus dem Browser erlauben (Sachsen-Anhalt sperrt sie, Hamburg hat keinen passenden Dienst).
 *              Außerhalb ihres Landes sind sie durchsichtig. Hessen zeigt sein 20-cm-Bild erst ab Zoom 15, darüber
 *              die gröberen Übersichten (3,2 m, 50 m) desselben Dienstes
 */
const SAT = [
  { id: 'sat-world', tiles: MAPTERHORN, tileSize: 512, maxzoom: 13, attribution: t('layers_menu.attribution.sat_world') },
  // Mapterhorn, dann Österreich, Frankreich, Niederlande …: map/aerial.js. Unter den deutschen Ländern, die sind an der Grenze sauber
  ...aerialSources(),
  { id: 'sat-ni', ...stateLayer('de_ni'), bounds: [6.6, 51.29, 11.6, 53.9], attribution: t('layers_menu.attribution.sat_ni') },
  { id: 'sat-nw', ...stateLayer('de_nw'), bounds: [5.86, 50.32, 9.47, 52.53], attribution: t('layers_menu.attribution.sat_nw') },
  { id: 'sat-by', ...stateLayer('de_by'), bounds: [8.97, 47.27, 13.84, 50.56], attribution: t('layers_menu.attribution.sat_by') },
  { id: 'sat-he', ...stateLayer('de_he'), bounds: [7.77, 49.39, 10.24, 51.66], attribution: t('layers_menu.attribution.sat_he') },
  { id: 'sat-th', ...stateLayer('de_th'), bounds: [9.87, 50.2, 12.66, 51.65], attribution: t('layers_menu.attribution.sat_th') },
  { id: 'sat-sn', ...stateLayer('de_sn'), bounds: [11.87, 50.17, 15.04, 51.69], attribution: t('layers_menu.attribution.sat_sn') },
  { id: 'sat-bb', ...stateLayer('de_bb'), bounds: [11.26, 51.36, 14.77, 53.56], attribution: t('layers_menu.attribution.sat_bb') },
  { id: 'sat-be', ...stateLayer('de_be'), bounds: [13.08, 52.33, 13.77, 52.68], attribution: t('layers_menu.attribution.sat_be') },
  { id: 'sat-mv', ...stateLayer('de_mv'), bounds: [10.59, 53.11, 14.42, 54.69], attribution: t('layers_menu.attribution.sat_mv') },
  { id: 'sat-rp', ...stateLayer('de_rp'), bounds: [6.11, 48.96, 8.51, 50.95], attribution: t('layers_menu.attribution.sat_rp') },
  { id: 'sat-sl', ...stateLayer('de_sl'), bounds: [6.35, 49.1, 7.41, 49.64], attribution: t('layers_menu.attribution.sat_sl') },
  { id: 'sat-bw', ...stateLayer('de_bw'), bounds: [7.5, 47.53, 10.5, 49.8], attribution: t('layers_menu.attribution.sat_bw') },
];

/** Was „Satellit“ zeigt: das Schärfste, was es gibt – oder nur das Satellitenbild eines Jahres */
const satOf = (year) => (YEARS.includes(Number(year)) ? [eox(Number(year))] : SAT);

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
  let state = { ...DEFAULT, ...local.get(KEY, {}) };
  let shown = [];                       // eigene Ebenen auf der Karte
  let own = [];
  const save = () => local.set(KEY, state);

  /* ── Auf die Karte ────────────────────────────────────────────────────── */

  // Unter den Routen und Treffern der App, über der Grundkarte
  const appLayer = () => map.getStyle().layers.find((l) => /^(route|hl-|highlight|reach|traffic|poi-dot)/.test(l.id))?.id;

  function applyBase() {
    const sat = state.base === 'sat';
    const list = satOf(state.year);
    // Quellen eines anderen Jahres wieder weg
    for (const s of map.getStyle().layers.filter((l) => l.id.startsWith('sat-') && !list.some((x) => x.id === l.id))) { map.removeLayer(s.id); map.removeSource(s.id); }
    for (const s of list) {
      if (sat && !map.getSource(s.id)) {
        map.addSource(s.id, { type: 'raster', tiles: [s.tiles], tileSize: s.tileSize, minzoom: s.minzoom ?? 0, maxzoom: s.maxzoom ?? 20, attribution: s.attribution, ...(s.bounds ? { bounds: s.bounds } : {}) });
        map.addLayer({ id: s.id, type: 'raster', source: s.id, ...(s.minzoom ? { minzoom: s.minzoom } : {}), paint: { 'raster-fade-duration': 200 } }, firstRoadLayer(map));
      }
      if (map.getLayer(s.id)) map.setLayoutProperty(s.id, 'visibility', sat ? 'visible' : 'none');
    }
    // Flüsse und Bäche über das Luftbild (sonst liegen sie darunter), leicht
    // durchscheinend – Wasserflächen bleiben darunter, das Bild zeigt sie ja
    for (const l of map.getStyle().layers) {
      if (l['source-layer'] !== 'waterway' || l.type !== 'line') continue;
      if (sat) map.moveLayer(l.id, firstRoadLayer(map)); else if (map.getLayer('water')) map.moveLayer(l.id, 'water');
      map.setPaintProperty(l.id, 'line-opacity', sat ? 0.75 : 1);
    }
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
    try { own = await ownLayers.all(); } catch { own = []; }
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
    try { own = await ownLayers.all(); } catch { own = []; }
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
        esc(l.source?.kind === 'plugin' ? t('layers_menu.own.plugin_by', { operator: l.source.operator ?? '?' }) : l.raster?.auth ? t('layers_menu.own.private') : l.raster ? t('layers_menu.own.tiles') : t('layers_menu.own.objects', { count: l.count ?? '' })))).join('')
        : `<p class="muted">${t('layers_menu.own.none')}</p>`}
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

  const start = () => { applyAll(); applyOwn(); };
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
