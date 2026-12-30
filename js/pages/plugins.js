/**
 * Erweiterungen (im Code: Plugins) – wie ein App-Store, ohne Karte.
 *
 *   Kartenebenen   aus dem Katalog (WMap-Server) und mitgelieferte (Wege, Pisten,
 *                  Bahnstrecken). Aktivieren legt sie auf die Hauptkarte
 *                  (Ebenen-Menü), deaktivieren nimmt sie wieder weg.
 *   Themes         Farben, Ecken, Schrift (core/look.js, Editor: pages/plugin-look.js) –
 *                  mitgeliefert, eigene, aus dem Katalog, per Link (#theme=…) oder Datei
 *   Funktionen     kleine Programme (map/extensions.js), jedes in seinem Kasten. Vor dem Aktivieren steht da,
 *                  was es darf; will eine neue Fassung mehr, fragt WMap noch einmal (extensions/manage.js).
 *   Eigene         selbst geladene Ebenen: Datei, Adresse (auch mit Passwort),
 *                  Plugin-Ordner (mehrere, gemerkt – data/plugin-folders.js,
 *                  Aufbau: plugin-anleitung.html). Nur auf diesem Gerät.
 *
 * Antippen zeigt ein Plugin groß: Beschreibung, Anbieter, Stand, Quelle –
 * und den Knopf Aktivieren/Deaktivieren.
 *
 * Aufruf: plugins.html · ?f=layer|theme|extension|own|active · ?id=…
 */
import { licenseFields, creditFrom } from '../core/licenses.js';
import { mountAppBar } from '../ui/appbar.js';
import { api } from '../services/api.js';
import { konto, ensureLogin } from '../services/konto.js';
import { local } from '../data/store.js';
import { readLayers, setBuiltin } from '../data/builtin-layers.js';
import { theme } from '../core/theme.js';
import { layers, newLayer, rasterLayer } from '../map/layers.js';
import { readMap } from '../data/own-map.js';
import { extensions } from '../map/extensions.js';
import { sourceUrl, fetchExtension, approve, take, checkUpdate, rightsHtml, badText } from '../extensions/manage.js';
import { paintSharedMaps, isShared } from './shared-maps.js';
import { getFile, fileUrl, provider } from '../services/fetch.js';
import { linkNote, createShare, shareUrl, readShare, openShare } from '../data/map-share.js';
import { addOwnSource, addOwnFiles } from '../ui/own-source.js';
import { pluginFolders, folderMode } from '../data/plugin-folders.js';
import { ask, toast } from '../ui/dialogs.js';
import { esc } from '../core/geo.js';
import { LOOKS, lookStore, cleanLook, newLookId } from '../core/look.js';
import { thumb, lookName, openEditor, shareLook, lookFromHash } from './plugin-look.js';
import { PRESETS, legendHtml } from '../map/presets.js';
import { locale, t } from '../core/i18n.js';

const $ = (s, root = document) => root.querySelector(s);
mountAppBar();
const looks = lookStore(local);

const FILTERS = [
  ['all', 'apps', t('plugins.filter.all')],
  ['layer', 'layers', t('plugins.filter.layer')],
  ['theme', 'palette', t('plugins.filter.theme')],
  ['extension', 'bolt', t('plugins.filter.extension')],
  ['own', 'folder', t('plugins.filter.own')],
  ['active', 'check_circle', t('plugins.filter.active')],
];
const KIND_LABEL = { layer: t('plugins.kind.layer'), theme: t('plugins.kind.theme'), extension: t('plugins.kind.extension'), own: t('plugins.kind.own') };
const TYPE = { geojson: t('plugins.type.geojson'), raster: t('plugins.type.raster'), stored: t('plugins.type.stored'), script: t('plugins.type.script') };

/* Mitgeliefert (data/builtin-layers.js): aktiviert stehen sie im Ebenen-Menü */
const BUILTIN = [
  { key: 'hiking', icon: 'hiking', name: t('plugins.builtin.hiking.name'), text: t('plugins.builtin.hiking.text') },
  { key: 'cycling', icon: 'directions_bike', name: t('plugins.builtin.cycling.name'), text: t('plugins.builtin.cycling.text') },
  { key: 'mtb', icon: 'landscape', name: t('plugins.builtin.mtb.name'), text: t('plugins.builtin.mtb.text') },
  { key: 'slopes', icon: 'downhill_skiing', name: t('layers_menu.trails.slopes'), text: t('plugins.builtin.slopes.text') },
  { key: 'rails', icon: 'train', name: t('layers_menu.rails.title'), about: t('plugins.builtin.rails.text'), operator: 'OpenStreetMap', url: 'https://www.openstreetmap.org' },
];

let filter = new URLSearchParams(location.search).get('f') || 'all';
let query = '';
let items = [];
let sharedMaps = [];                 // „Mit mir geteilt“: eigener Abschnitt unter „Eigene“
let serverError = '';

/* ── Daten zusammentragen ─────────────────────────────────────────────────── */

async function load() {
  const [own, exts] = await Promise.all([layers.all().catch(() => []), extensions.all()]);
  let server = [];
  serverError = '';
  try { server = await api(['plugins', 'list']); } catch (err) { serverError = err.message; }
  const { added } = readLayers();

  sharedMaps = own.filter(isShared);
  const look = looks.active(), mineLooks = looks.own();
  const lookItem = (l, more = {}) => ({ id: `t${l.id}`, kind: 'theme', icon: 'palette', name: lookName(l), operator: l.by, look: l, active: look === l.id, ...more });
  items = [
    ...LOOKS.map((l) => lookItem(l, { description: t(`plugins.look.texts.${l.id}`), operator: 'WMap', shipped: true })),
    ...mineLooks.filter((l) => !server.some((p) => p.source_type === 'theme' && l.id === `p${p.id}`)).map((l) => lookItem(l, { operator: l.by || t('plugins.source.self'), localOnly: true })),
    ...server.filter((p) => p.source_type === 'theme').map((p) => {
      let l = null;
      try { l = cleanLook({ ...JSON.parse(p.look), id: `p${p.id}`, name: p.name, by: p.operator || p.author }); } catch { /* unbrauchbar */ }
      return l && lookItem(l, { description: p.description, contact: p.contact, status: p.status, mine: !!+p.mine, server: p });
    }).filter(Boolean),
    ...BUILTIN.map((b) => ({
      id: `wmt-${b.key}`, kind: 'layer', icon: b.icon, name: b.name, operator: b.operator ?? 'Waymarked Trails', type: b.about ? '' : t('plugins.type.raster'),
      description: b.about ?? t('plugins.builtin.description', { text: b.text }), builtin: b.key,
      active: added.includes(b.key), url: b.about ? b.url : 'https://waymarkedtrails.org',
    })),
    ...PRESETS.map((p) => {
      const installed = own.find((l) => l.source?.presetId === p.id);
      return {
        id: p.id, kind: 'layer', icon: p.icon, name: p.name, operator: p.operator, type: t('plugins.type.raster'),
        description: p.text, attribution: p.attribution.replace(/<[^>]+>/g, ''), url: p.url, preset: p, installed, active: !!installed,
      };
    }),
    ...server.filter((p) => p.source_type !== 'theme').map((p) => {
      const ext = p.source_type === 'script';
      const installed = ext ? exts.find((x) => x.pluginId === p.id) : own.find((l) => l.source?.pluginId === p.id);
      return {
        id: `p${p.id}`, kind: ext ? 'extension' : 'layer', icon: ext ? 'bolt' : p.source_type === 'raster' ? 'grid_on' : 'scatter_plot',
        name: p.name, operator: p.operator || p.author, type: TYPE[p.source_type] ?? p.source_type, description: p.description,
        dataDate: p.data_date, attribution: p.attribution, contact: p.contact, url: p.source_url, status: p.status, mine: !!+p.mine,
        server: p, installed, active: ext ? !!installed?.active : !!installed,
      };
    }),
    ...exts.filter((x) => !x.pluginId).map((x) => ({
      id: `x${x.id}`, kind: 'extension', icon: 'bolt', name: x.name, operator: x.operator || t('plugins.source.self'), type: t('plugins.type.script'),
      description: x.description || (x.folder ? t('plugins.source.ext_folder', { path: x.path }) : t('plugins.source.ext_url')), url: x.url, ext: x, active: !!x.active, localOnly: true,
    })),
    ...own.filter((l) => !['plugin', 'preset'].includes(l.source?.kind) && !isShared(l)).map((l) => ({
      id: `l${l.id}`, kind: 'own', icon: l.raster ? 'grid_on' : 'scatter_plot', name: l.name,
      operator: l.operator || (l.source?.kind === 'own' ? t('own_map.page') : l.source?.kind === 'url' ? new URL(l.source.url).hostname : l.source?.folder ? t('plugins.source.plugin_folder') : l.source?.path ? t('plugins.source.folder') : t('plugins.source.file')),
      type: l.raster ? (l.raster.auth ? t('plugins.type.raster_private') : t('plugins.type.raster')) : t('plugins.type.objects', { count: (l.count ?? 0).toLocaleString(locale) }),
      description: linkNote(l) || l.description || (l.source?.path ? t('plugins.source.file_path', { path: l.source.path }) : l.source?.url ?? ''), attribution: l.attribution, layer: l, active: !!(l.onMain && l.visible),
    })),
  ];
}

/* ── Liste ────────────────────────────────────────────────────────────────── */

function visible() {
  const q = query.trim().toLowerCase();
  return items.filter((i) => (filter === 'all' || (filter === 'active' ? i.active : i.kind === filter))
    && (!q || [i.name, i.operator, i.description, i.type].some((x) => String(x ?? '').toLowerCase().includes(q))));
}

function paintFilter() {
  $('.plug-filter').innerHTML = FILTERS.map(([k, icon, label]) => {
    const n = k === 'all' ? items.length : k === 'active' ? items.filter((i) => i.active).length : items.filter((i) => i.kind === k).length + (k === 'own' ? sharedMaps.length : 0);
    return `<button type="button" class="chip" data-f="${k}" aria-pressed="${k === filter}"><span class="msr">${icon}</span>${label} <small>${n}</small></button>`;
  }).join('');
}

function paintGrid() {
  paintFilter();
  const shared = filter === 'own' && !query;
  const list = visible();
  paintSharedMaps($('.plug-shared'), shared ? sharedMaps : [], async () => { await load(); paintGrid(); });
  $('.plug-grid').innerHTML = list.length ? list.map((i) => `
    <button type="button" class="plug-card${i.active ? ' active' : ''}" data-id="${esc(i.id)}">
      ${i.look ? thumb(i.look) : `<span class="msr plug-icon kind-${i.kind}">${i.icon}</span>`}
      <span class="plug-text">
        <strong>${esc(i.name)}</strong>
        <small>${esc([i.operator, KIND_LABEL[i.kind]].filter(Boolean).join(' · '))}</small>
        ${i.description ? `<span class="plug-desc">${esc(i.description)}</span>` : ''}
      </span>
      ${i.active ? `<span class="plug-badge"><span class="msr">check</span> ${t('plugins.filter.active')}</span>` : ''}
    </button>`).join('')
    : shared && sharedMaps.length ? '' : `<p class="muted plug-empty">${filter === 'own' ? t('plugins.list.empty_own')
      : filter === 'active' ? t('plugins.list.empty_active') : t('plugins.list.empty')}</p>`;
  if (serverError && filter !== 'own') $('.plug-grid').insertAdjacentHTML('beforeend', `<p class="muted">${t('plugins.list.server_error', { error: esc(serverError) })}</p>`);
}

/* ── Ein Plugin groß ──────────────────────────────────────────────────────── */

function showDetail(id, { push = true } = {}) {
  const i = items.find((x) => x.id === id);
  if (!i) { showList({ push }); return; }
  if (push) history.pushState({ id }, '', `?id=${encodeURIComponent(id)}`);
  document.title = t('plugins.detail.page_title', { name: i.name });
  $('.plug-grid').hidden = true;
  $('.plug-shared').hidden = true;

  $('.plug-filter').hidden = true;
  $('.plug-more').hidden = true;
  $('.plug-plus').hidden = true;
  const box = $('.plug-detail');
  box.hidden = false;
  const x = i.ext ?? i.installed;
  const facts = [
    ['category', i.type ? `${KIND_LABEL[i.kind]} · ${i.type}` : KIND_LABEL[i.kind]],
    ['business', i.operator && t('plugins.detail.operator', { operator: i.operator })],
    ['event', i.dataDate && t('plugins.detail.data_date', { date: i.dataDate })],
    ['copyright', i.attribution],
    ['mail', i.contact && t('plugins.detail.contact', { contact: i.contact })],
    ['tag', (i.ext ?? i.installed)?.version && i.kind === 'extension' && t('extensions.version', { version: (i.ext ?? i.installed).version })],
    ['lock', i.status === 'private' ? t('plugins.detail.private') : i.kind === 'own' || i.localOnly ? t('plugins.detail.local') : ''],
  ].filter(([, v]) => v);
  box.innerHTML = `
    <button type="button" class="button plug-back" data-act="back"><span class="msr">arrow_back</span> ${t('plugins.detail.back')}</button>
    <div class="plug-hero">
      ${i.look ? thumb(i.look) : `<span class="msr plug-icon big kind-${i.kind}">${i.icon}</span>`}
      <div><h2>${esc(i.name)}</h2><p class="muted">${esc(i.operator ?? '')}</p></div>
    </div>
    <div class="plug-actions">
      <button type="button" class="button ${i.active ? '' : 'primary'}" data-act="toggle" ${i.look?.id === 'standard' && i.active ? 'hidden' : ''}>
        <span class="msr">${i.active ? 'toggle_off' : 'toggle_on'}</span> ${i.active ? t('plugins.detail.deactivate') : t('plugins.detail.activate')}</button>
      ${i.look ? `${i.shipped ? '' : `<button type="button" class="button" data-act="look-share"><span class="msr">share</span> ${t('share.button')}</button>`}
        <button type="button" class="button" data-act="look-edit"><span class="msr">${i.localOnly ? 'edit' : 'content_copy'}</span> ${i.localOnly ? t('plugins.look.edit') : t('plugins.look.copy')}</button>
        ${i.localOnly ? `<button type="button" class="button" data-act="look-offer"><span class="msr">publish</span> ${t('plugins.look.offer')}</button>` : ''}` : ''}
      ${i.kind === 'own' ? `<a class="button" href="${i.layer.raster ? './ebenen.html' : `./karte.html?id=${encodeURIComponent(i.layer.id)}&zurueck=eigene`}"><span class="msr">map</span> ${t('plugins.detail.on_map')}</a>` : ''}
      ${i.kind === 'extension' && x?.url && x.code ? `<button type="button" class="button" data-act="ext-check"><span class="msr">update</span> ${t('extensions.check')}</button>` : ''}
      ${i.server && !i.mine ? `<a class="button" href="${esc(reportMail(i))}"><span class="msr">flag</span> ${t('extensions.report')}</a>` : ''}
      ${i.kind === 'own' || i.localOnly || i.mine ? `<button type="button" class="button" data-act="delete"><span class="msr">delete</span> ${t('common.delete')}</button>` : ''}
    </div>
    ${extensionHtml(i)}
    ${i.description ? `<p class="plug-long">${esc(i.description)}</p>` : ''}
    ${opacityHtml(i)}
    ${i.preset ? legendHtml(i.preset) : ''}
    <ul class="plug-facts">${facts.map(([icon, v]) => `<li><span class="msr">${icon}</span>${esc(v)}</li>`).join('')}</ul>
    ${i.url ? `<p class="muted plug-url">${t('plugins.detail.source', { url: /^https?:/.test(i.url) ? `<a href="${esc(i.url.split('{')[0])}" target="_blank" rel="noopener">${esc(i.url)}</a>` : esc(i.url) })}</p>` : ''}`;
  window.scrollTo({ top: 0 });
}

/** Funktion: was sie darf, ob sie sich nicht starten lässt, ob eine neue Fassung wartet */
function extensionHtml(i) {
  if (i.kind !== 'extension') return '';
  const x = i.ext ?? i.installed;
  if (x?.bad) return `<p class="plug-warn"><span class="msr">warning</span> ${esc(badText(x.bad))}</p>`;
  if (!x?.code) return `<p class="muted">${t('extensions.rights_later')}</p>`;
  return `${rightsHtml(x)}${x.pending ? `<div class="plug-warn"><span class="msr">update</span><span>${t('extensions.pending')}</span>
      <button type="button" class="button" data-act="ext-take">${t('extensions.look_at')}</button></div>` : ''}`;
}
/** Eintrag im Katalog melden: Mail an WMap mit Name und Nummer */
const reportMail = (i) => `mailto:contact@wuefl.de?subject=${encodeURIComponent(`WMap: ${t('extensions.report')} – ${i.name} (${i.id})`)}`;

/* ── Deckkraft einer installierten Ebene ──────────────────────────────────── */

const layerOf = (i) => i.layer ?? (i.kind === 'layer' && i.installed?.id && !i.builtin ? i.installed : null);

function opacityHtml(i) {
  const l = layerOf(i);
  if (!l) return '';
  const v = Math.round((l.opacity ?? (l.raster ? 0.7 : 1)) * 100);
  return `<label class="plug-opacity"><span class="msr">opacity</span><span>${t('plugins.detail.opacity.title')}</span>
      <input type="range" min="10" max="100" step="5" value="${v}" data-act="opacity" aria-label="${t('plugins.detail.opacity.label')}">
      <output>${t('plugins.detail.opacity.value', { v })}</output></label>`;
}

let opacityTimer = null;
document.addEventListener('input', (e) => {
  if (!e.target.matches('[data-act="opacity"]')) return;
  const id = new URLSearchParams(location.search).get('id');
  const l = layerOf(items.find((x) => x.id === id) ?? {});
  if (!l) return;
  l.opacity = Number(e.target.value) / 100;
  e.target.nextElementSibling.textContent = t('plugins.detail.opacity.value', { v: e.target.value });
  // Gespeichert wird kurz nach dem Loslassen; die Karte nimmt es beim nächsten Öffnen
  clearTimeout(opacityTimer);
  opacityTimer = setTimeout(() => layers.put(l).catch((err) => toast(err.message)), 300);
});

function showList({ push = true } = {}) {
  if (push) history.pushState(null, '', filter === 'all' ? './plugins.html' : `?f=${filter}`);
  document.title = t('plugins.page_title');
  $('.plug-detail').hidden = true;
  $('.plug-grid').hidden = false;
  $('.plug-filter').hidden = false;
  $('.plug-more').hidden = false;
  $('.plug-plus').hidden = false;
  paintGrid();
}

/* ── Aktivieren, Deaktivieren, Löschen ────────────────────────────────────── */

async function toggle(i) {
  const on = !i.active;
  if (i.look) {
    looks.use(on ? i.look : null);
  } else if (i.builtin) {
    setBuiltin(i.builtin, on);
  } else if (i.kind === 'own') {
    Object.assign(i.layer, { onMain: on, visible: on || i.layer.visible });
    await layers.put(i.layer);
  } else if (i.kind === 'extension') {
    let x = i.ext ?? i.installed ?? { id: `s${i.server.id}`, name: i.name, url: i.url, operator: i.operator, attribution: i.attribution, pluginId: i.server.id };
    if (on) {
      try {
        if (!x.code) x = { ...x, ...await got(sourceUrl(x.url) ?? x.url, x), source: sourceUrl(x.url) ?? x.url };
        if (x.bad) throw new Error(badText(x.bad));
      } catch (err) { toast(err.message); throw err; }
      if (!await approve(x)) { showDetail(i.id, { push: false }); return; }
    }
    await extensions.set({ ...x, active: on });
  } else if (on && i.preset) {
    const p = i.preset;
    const l = rasterLayer({ name: p.name, tiles: p.tiles, attribution: p.attribution, minzoom: p.minzoom, maxzoom: p.maxzoom,
      source: { kind: 'preset', presetId: p.id, url: p.url, operator: p.operator } });
    l.onMain = true;
    await layers.put(l);
  } else if (on) {
    await installLayer(i);
  } else {
    await layers.remove(i.installed.id);
  }
  toast(on ? t(i.kind === 'extension' ? 'extensions.on' : 'plugins.toast.active', { name: i.name }) : t('plugins.toast.off', { name: i.name }));
  await load();
  showDetail(i.id, { push: false });
}

/** Erweiterung von ihrer Adresse holen; Name und Anbieter aus dem Katalog gehen vor */
async function got(url, known = {}) {
  const n = await fetchExtension(url);
  return { ...n, name: known.name || n.name || new URL(url).pathname.split('/').pop(), operator: known.operator || n.operator || ownerOf(url), attribution: known.attribution || n.attribution, description: n.description, checked: Date.now() };
}
const ownerOf = (url) => { const u = new URL(url); return u.hostname === 'raw.githubusercontent.com' ? `${u.pathname.split('/')[1]} (GitHub)` : u.hostname; };

/** Katalog-Ebene holen und auf die Hauptkarte legen */
async function installLayer(i) {
  const p = i.server;
  const source = { kind: 'plugin', url: p.source_url, operator: p.operator || p.author, updated: p.data_date, pluginId: p.id };
  try {
    let l;
    if (p.source_type === 'raster') l = rasterLayer({ name: p.name, tiles: p.source_url, attribution: p.attribution, source });
    else {
      const text = p.source_type === 'stored' ? JSON.stringify(await api(['plugins', 'data'], { id: p.id }))
        : new TextDecoder().decode((await (readShare(p.source_url) ? openShare(readShare(p.source_url)) : getFile(p.source_url))).bytes);
      l = { ...newLayer(text, { name: p.name, source, index: Date.now() % 8 }), attribution: p.attribution };
    }
    l.onMain = true;
    await layers.put(l);
  } catch (err) {
    toast(err.name === 'TypeError' ? t('plugins.error.unreachable') : err.message);
    throw err;
  }
}

async function remove(i) {
  const v = await ask({ icon: 'delete', title: t('plugins.delete.title', { name: i.name }),
    text: i.mine && i.server ? t('plugins.delete.server') : t('plugins.delete.local'),
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('common.delete'), primary: true }] });
  if (v !== 'yes') return;
  try {
    if (i.look && !i.server) looks.remove(i.look.id);
    else if (i.kind === 'own') await layers.remove(i.layer.id);
    else if (i.localOnly) await extensions.remove(i.ext.id);
    else if (i.mine) {
      await api(['plugins', 'delete'], { id: i.server.id });
      if (i.look) looks.remove(i.look.id);
      if (i.installed) await (i.kind === 'extension' ? extensions.remove(i.installed.id) : layers.remove(i.installed.id));
    }
    toast(t('plugins.delete.done'));
  } catch (err) { toast(err.message); }
  await load();
  showList();
}

/* ── Hinzufügen ───────────────────────────────────────────────────────────── */

async function addScript(url) {
  const source = sourceUrl(url);
  if (!source) { toast(t('plugins.script.bad_url')); return; }
  const id = `u${Date.now().toString(36)}`;
  try {
    const x = await got(source);
    if (x.bad) throw new Error(badText(x.bad));
    await extensions.set({ id, ...x, url, source, active: false });
  } catch (err) { toast(err.message); return; }
  await load();
  showDetail(`x${id}`);
}

/* ── Themes: bauen, ändern, anbieten ──────────────────────────────────────── */

function editLook(i = null) {
  const own = i?.localOnly;
  const start = own ? i.look : { ...(i?.look ?? LOOKS[0]), id: newLookId(), by: '', name: i && !i.shipped ? t('plugins.look.copy_name', { name: i.name }) : '' };
  history.pushState(null, '', '?f=theme');
  document.title = t('plugins.page_title');
  $('.plug-plus').hidden = true;
  for (const s of ['.plug-grid', '.plug-shared', '.plug-filter', '.plug-more']) $(s).hidden = true;
  const box = $('.plug-detail');
  box.hidden = false;
  window.scrollTo({ top: 0 });
  openEditor(box, start, { onDone: async (l) => {
    if (l) { looks.put(l); if (!own) looks.use(l); }
    await load();
    filter = 'theme';
    if (l || own) showDetail(`t${l?.id ?? i.look.id}`); else showList({ push: false });
  } });
}
async function offerLook(i) {
  if (!await ensureLogin(t('plugins.offer.login_reason'))) return;
  const v = await ask({
    icon: 'publish', title: t('plugins.look.offer_title', { name: i.name }),
    html: `<div class="plugin-form"><label>${t('plugins.offer.description')}<textarea name="description" rows="3" maxlength="2000"></textarea></label>
        <label>${t('plugins.offer.operator')}<input type="text" name="operator" maxlength="60" value="${esc(konto.user()?.name ?? '')}"></label>
        <label class="plugin-public"><input type="checkbox" name="publish" checked> ${t('plugins.offer.publish')}</label></div>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('plugins.look.offer'), primary: true }],
    read: (dlg) => Object.fromEntries([...dlg.querySelectorAll('.plugin-form [name]')].map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.value.trim()])),
  });
  if (!v || v === 'no') return;
  try {
    const { light, dark, corners, space, font } = i.look;
    const r = await api(['plugins', 'save'], { ...v, name: i.look.name, source_type: 'theme', data: JSON.stringify({ light, dark, corners, space, font }) });
    toast(r.status === 'public' ? t('plugins.offer.published') : t('plugins.offer.private'));
    await load();
    filter = 'theme';
    showList();
  } catch (err) { toast(err.message); }
}
async function addLook(l) {
  looks.put(l);
  await load();
  showDetail(`t${l.id}`);
}

async function offer(before = null) {
  if (!await ensureLogin(t('plugins.offer.login_reason'))) return;
  const v = await ask({
    icon: 'publish', title: t('plugins.add.offer'),
    html: `<p class="muted">${t('plugins.offer.hint')}</p>
      <div class="plugin-form">
        <label>${t('plugins.offer.name')}<input type="text" name="name" maxlength="120" required></label>
        <label>${t('plugins.offer.description')}<textarea name="description" rows="3" maxlength="2000"></textarea></label>
        <label>${t('plugins.offer.operator')}<input type="text" name="operator" maxlength="120" value="${esc(konto.user()?.name ?? '')}"></label>
        <label>${t('plugins.offer.contact')}<input type="text" name="contact" maxlength="200"></label>
        <label>${t('plugins.offer.kind.title')}<select name="source_type"><option value="geojson">${t('plugins.offer.kind.geojson')}</option><option value="raster">${t('plugins.offer.kind.raster')}</option><option value="script">${t('plugins.offer.kind.script')}</option></select></label>
        <label>${t('plugins.offer.link')}<input type="text" name="source_url" inputmode="url" placeholder="https://…"></label>
        ${licenseFields()}
        <label>${t('plugins.offer.data_date')}<input type="month" name="data_date"></label>
        <label class="plugin-public"><input type="checkbox" name="publish"> ${t('plugins.offer.publish')}</label>
      </div>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('common.save'), primary: true }],
    setup: (dlg) => { for (const [k, x] of Object.entries(before ?? {})) { const el = dlg.querySelector(`.plugin-form [name="${k}"]`); if (el) el[el.type === 'checkbox' ? 'checked' : 'value'] = x; } },
    read: (dlg) => Object.fromEntries([...dlg.querySelectorAll('.plugin-form [name]')].map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.value.trim()])),
  });
  if (!v || v === 'no') return;
  v.attribution = creditFrom(v, v.publish);
  if (v.attribution === null) { toast(t('licenses.needed')); return offer(v); }
  try {
    if (v.source_type === 'script') {
      v.source_url = sourceUrl(v.source_url) ?? '';
      if (!v.source_url) throw new Error(t('plugins.script.bad_url'));
      const x = await fetchExtension(v.source_url);
      if (x.bad) throw new Error(badText(x.bad));
    }
    // Unbekannter Server: Der Katalog ist für alle zu sehen
    if (v.source_type !== 'stored' && /^https:/.test(v.source_url) && !provider(v.source_url.replace(/\{[^}]*\}/g, '0'))) {
      const host = new URL(v.source_url.replace(/\{[^}]*\}/g, '0')).hostname, geo = v.source_type === 'geojson';
      const how = await ask({ icon: 'shield', title: t('own_map.share.hide.title'), text: t(geo ? 'plugins.offer.address.file' : 'plugins.offer.address.other', { host }), className: 'stacked',
        buttons: [...(geo ? [{ value: 'hide', label: t('own_map.share.hide.yes'), primary: true }] : []), { value: 'show', label: t('own_map.share.hide.no') }, { value: 'no', label: t('common.cancel') }] });
      if (!['hide', 'show'].includes(how)) return;
      if (how === 'hide') {
        const s = await createShare('ziel', fileUrl(v.source_url), { days: 365, renew: true });
        local.set('wmap.catalogShares', [...(local.get('wmap.catalogShares', []) ?? []), s]);
        v.source_url = shareUrl(s);
      }
    }
    const r = await api(['plugins', 'save'], v);
    toast(r.status === 'public' ? t('plugins.offer.published') : t('plugins.offer.private'));
    await load();
    showList();
  } catch (err) { toast(err.message); }
}

/* ── Ereignisse ───────────────────────────────────────────────────────────── */

document.addEventListener('click', async (e) => {
  const f = e.target.closest('[data-f]');
  if (f) { filter = f.dataset.f; showList(); return; }
  const card = e.target.closest('.plug-card');
  if (card) { showDetail(card.dataset.id); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  const current = items.find((x) => x.id === new URLSearchParams(location.search).get('id'));
  if (act === 'back') showList();
  if (act === 'toggle' && current) { e.target.closest('button').disabled = true; try { await toggle(current); } catch { showDetail(current.id, { push: false }); } }
  if (act === 'delete' && current) remove(current);
  if (act === 'ext-check' && current) {
    try {
      const r = await checkUpdate(current.ext ?? current.installed);
      toast(t(`extensions.checked.${r}`));
    } catch (err) { toast(err.message); }
    await load();
    showDetail(current.id, { push: false });
  }
  if (act === 'ext-take' && current) {
    const x = current.ext ?? current.installed;
    if (await approve({ ...x, ...x.pending, name: x.name, operator: x.operator }, { update: true })) { await take(x, { ...x.pending, name: x.name }); await load(); showDetail(current.id, { push: false }); }
  }
  if (act === 'look-share' && current) shareLook(current.look);
  if (act === 'look-edit' && current) editLook(current);
  if (act === 'look-offer' && current) offerLook(current);
  if (act === 'add') add();
  const fa = e.target.closest('[data-folder-act]');
  if (fa) {
    const id = fa.closest('[data-folder]').dataset.folder;
    const name = fa.closest('[data-folder]').dataset.name;
    if (fa.dataset.folderAct === 'reload') {
      fa.disabled = true;
      try { folderLoaded(name, await pluginFolders.reload(id, { index: items.length })); } catch (err) { toast(err.message); }
      fa.disabled = false;
    }
    if (fa.dataset.folderAct === 'remove') {
      const v = await ask({ icon: 'folder_off', title: t('plugins.folders.remove.title', { name }), text: t('plugins.folders.remove.text'),
        buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('plugins.folders.remove.button'), primary: true }] });
      if (v === 'yes') { await pluginFolders.remove(id); await load(); showList(); paintFolders(); }
    }
  }
});
document.addEventListener('change', async (e) => {
  const inp = e.target.closest('input[data-add]');
  if (!inp?.files?.length) return;
  if (inp.dataset.add === 'folder-once') {
    const r = await pluginFolders.readOnce(inp.files, { index: items.length });
    inp.value = '';
    folderLoaded(r.name, r);
    return;
  }
  const files = [...inp.files];
  inp.value = '';
  // Ein Theme ist auch JSON: am Inhalt zu erkennen
  if (files.length === 1 && /\.json$/i.test(files[0].name)) {
    let l = null;
    try { l = cleanLook({ ...JSON.parse(await files[0].text()), id: '' }); } catch { /* kein Theme */ }
    if (l) { addLook(l); return; }
  }
  const r = await addOwnFiles(files, { index: items.length });
  // KML, KMZ und CSV werden zu eigenen Karten
  for (const f of files.filter((x) => /\.(km[lz]|csv)$/i.test(x.name))) {
    try {
      const l = await readMap(new Uint8Array(await f.arrayBuffer()), { file: f.name, source: { kind: 'own' } });
      await layers.put(l);
      r.added.push(l);
    } catch { r.failed.push(f.name); }
  }
  loaded(r);
});

/** Ein Knopf für alles, was dazukommen kann */
async function add() {
  const row = (v, icon, key) => `<button type="button" data-pick="${v}"><span class="msr">${icon}</span><span><strong>${t(`plugins.choose.${key}.title`)}</strong><small>${t(`plugins.choose.${key}.text`)}</small></span><span class="msr">chevron_right</span></button>`;
  const v = await ask({
    icon: 'add_circle', title: t('plugins.add.title'), className: 'plug-choose',
    html: `<h3>${t('plugins.choose.make')}</h3><div class="own-ways">${row('map', 'add_location_alt', 'map')}${row('look', 'palette', 'look')}</div>
      <h3>${t('plugins.choose.load')}</h3><div class="own-ways">${row('files', 'upload_file', 'file')}${row('address', 'link', 'address')}${row('folder', 'folder', 'folder')}${row('cloud', 'cloud', 'cloud')}</div>
      <h3>${t('plugins.choose.publish')}</h3><div class="own-ways">${row('offer', 'publish', 'offer')}</div>`,
    buttons: [{ value: 'no', label: t('common.close') }],
    setup: (dlg, done) => dlg.addEventListener('click', (e) => {
      const pick = e.target.closest('[data-pick]')?.dataset.pick;
      if (!pick) return;
      // Dateiauswahl: nur direkt im Klick erlaubt der Browser sie sicher
      if (pick === 'files') $('input[data-add=files]').click();
      if (pick === 'folder' && folderMode === 'once') $('input[data-add=folder-once]').click();
      done(pick);
    }),
  });
  if (v === 'map') location.href = './karte.html?neu&zurueck=eigene';
  if (v === 'look') editLook();
  if (v === 'offer') offer();
  if (v === 'cloud') addCloudFolder();
  if (v === 'address' && await addOwnSource({ toast, index: items.length, script: (url) => addScript(url) })) { await load(); filter = 'own'; showList(); }
  if (v === 'folder' && folderMode !== 'once') {
    try { const r = await pluginFolders.add({ index: items.length }); folderLoaded(r.folder.name, r); } catch (err) {
      if (err.name !== 'AbortError') toast(t('plugins.folders.add_failed', { error: err.message }));
    }
  }
}

/** Ordner in der Cloud: Link zu einem geteilten Ordner oder mit Anmeldung – nirgends veröffentlicht */
async function addCloudFolder() {
  const [{ sharedFolder }, { folder }] = await Promise.all([import('../data/cloud.js'), import('../data/folder.js')]);
  const v = await ask({
    icon: 'cloud', title: t('plugins.cloud_folder.title'), className: 'stacked',
    html: `<p>${t('plugins.cloud_folder.text')}</p><div class="plugin-form"><label>${t('plugins.cloud_folder.link')}<input type="text" inputmode="url" name="link" placeholder="https://cloud.example.org/s/…"></label>
      <label>${t('plugins.cloud_folder.password')}<input type="password" name="password" autocomplete="off"></label></div>`,
    buttons: [{ value: 'ok', label: t('plugins.cloud_folder.connect'), primary: true }, { value: 'login', label: t('plugins.cloud_folder.login') }],
    read: (dlg) => ({ link: dlg.querySelector('[name=link]').value.trim(), password: dlg.querySelector('[name=password]').value }),
  });
  let cloud = null;
  if (v === 'login') {
    const { connectCloud } = await import('../ui/cloud-connect.js'), now = (await folder.info().catch(() => null))?.cloud;
    cloud = await connectCloud(now ? { ...now, path: [now.path, 'Erweiterungen'].filter(Boolean).join('/') } : { type: 'nextcloud', server: '', user: '', path: 'WMap/Erweiterungen' });
  } else if (v?.link) {
    cloud = sharedFolder(v.link, v.password);
    if (!cloud) { toast(t('plugins.cloud_folder.bad_link')); return; }
  }
  if (!cloud) return;
  try { const r = await pluginFolders.addCloud(cloud, { index: items.length }); folderLoaded(r.folder.name, r); } catch (err) { toast(t('plugins.folders.add_failed', { error: err.message })); }
}

/** Nach dem Einlesen eines Plugin-Ordners */
async function folderLoaded(name, { layers: nl = 0, extensions: ne = 0, failed = [] }) {
  const what = [nl ? t('plugins.folders.layers', { n: nl }) : '', ne ? t('plugins.folders.extensions', { n: ne }) : ''].filter(Boolean).join(t('plugins.folders.and'));
  toast(`${what ? t('plugins.folders.loaded', { what, name }) : t('plugins.folders.nothing', { name })}${failed.length ? t('plugins.folders.unreadable', { files: failed.slice(0, 3).join(', ') }) : ''}`);
  await load();
  filter = 'own';
  showList();
  paintFolders();
}

/*
 * Plugin-Ordner: in der App und in Chrome/Edge gemerkt (neu einlesen,
 * entfernen); Firefox/Safari können nur einmal einlesen.
 */
async function paintFolders() {
  const box = $('.plug-folders');
  const list = await pluginFolders.list();
  box.innerHTML = list.length ? `<h3>${t('plugins.folders.title')}</h3><ul>${list.map((f) => `
    <li data-folder="${esc(f.id)}" data-name="${esc(f.name)}"><span class="msr">${f.cloud ? 'cloud' : 'folder'}</span><strong>${esc(f.name)}</strong>
      <button type="button" class="button" data-folder-act="reload"><span class="msr">refresh</span> ${t('plugins.folders.reload')}</button>
      <button type="button" class="button" data-folder-act="remove" title="${t('plugins.folders.remove.label')}" aria-label="${t('plugins.folders.remove.label')}"><span class="msr">folder_off</span></button></li>`).join('')}</ul>` : '';
}
paintFolders();

async function loaded({ added, failed }) {
  toast(added.length ? `${t('plugins.files.loaded', { n: added.length })}${failed.length ? t('plugins.files.some_failed', { n: failed.length }) : ''}`
    : failed.length ? t('plugins.files.invalid', { files: failed.slice(0, 3).join(', ') }) : t('plugins.files.none'));
  await load();
  filter = 'own';
  showList();
}

$('.plug-search input').addEventListener('input', (e) => { query = e.target.value; if (!$('.plug-detail').hidden) showList(); else paintGrid(); });
addEventListener('popstate', () => {
  const p = new URLSearchParams(location.search);
  filter = p.get('f') || filter;
  if (p.get('id')) showDetail(p.get('id'), { push: false }); else showList({ push: false });
});

await load();
const startId = new URLSearchParams(location.search).get('id');
if (startId) showDetail(startId, { push: false }); else showList({ push: false });
/* Geteiltes Theme: ansehen, dann nehmen oder nicht */
async function sharedLook() {
  const l = await lookFromHash();
  if (!l) return;
  history.replaceState(null, '', './plugins.html?f=theme');
  theme.tryLook(l);
  const v = await ask({ icon: 'palette', title: t('plugins.look.shared.title', { name: lookName(l) }), text: t('plugins.look.shared.text'),
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('plugins.look.shared.use'), primary: true }] });
  theme.tryLook(undefined);
  filter = 'theme';
  if (v !== 'yes') { showList({ push: false }); return; }
  looks.put(l);
  looks.use(l);
  await load();
  showDetail(`t${l.id}`);
}
addEventListener('hashchange', sharedLook);
sharedLook();
