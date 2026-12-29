/**
 * Eigene Karte (karte.html): ansehen, anlegen, teilen. Daten und Formate: data/own-map.js.
 *
 *   ?neu         neue Karte            ?id=…   eine eigene (Ebene dieses Geräts)
 *   #k=…         alles im Link         ?von=…  Datei bei GitHub, in einer Cloud oder auf einer Webseite, immer frisch
 *   #z=… #m=…    über den WMap-Server: verschleierte Adresse bzw. verschlüsselte Kopie (data/map-share.js)
 *   ?nur=karte&daten   Punkte aus der Webseite, in der die Karte steckt (karte-einbetten.js)
 *   &nur=karte   eingebettet auf einer fremden Seite: nur die Karte, Angetipptes darunter, „In WMap öffnen“
 *
 * Was jemand geteilt hat, merkt sich WMap beim Öffnen auf diesem Gerät (Erweiterungen › Eigene › Mit mir geteilt): So
 * bleibt es, wenn der Link abläuft. „Behalten“ legt es auch auf die Hauptkarte; die Karte aus einem langen Link lässt
 * sich danach ändern, die anderen nicht – sie kommen ja immer wieder von dort.
 */
import { createMap } from '../map/map.js';
import { mountLayerMenu } from '../ui/layer-menu.js';
import { Sheet } from '../ui/sheet.js';
import { ask, toast } from '../ui/dialogs.js';
import { share, pageUrl, placeUrl, shareFile } from '../ui/share.js';
import { pickIcon, usedIcon } from '../ui/icon-picker.js';
import { trapBack } from '../core/back.js';
import { local, download } from '../data/store.js';
import { places } from '../data/saved.js';
import { layers, showLayer, hideLayer, mapLayerIds, styledInfo } from '../map/layers.js';
import { MAP_COLORS, MAP_ICONS, emptyMap, mapLayer, touchMap, packMap, unpackMap, fetchMap, fetchShared, readMap, sameSource, isShared, renewed, shareable, toGeoJson, toKml } from '../data/own-map.js';
import { createShare, pushShare, setShare, endShare, shareInfo, shareUrl, readShare, isGone } from '../data/map-share.js';
import { provider, fileUrl } from '../services/fetch.js';
import { changed as dataChanged } from '../data/store.js';
import { esc, bbox } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const $ = (s, root = document) => root.querySelector(s);
const params = new URLSearchParams(location.search);
const EMBED = params.get('nur') === 'karte';

const at = local.get('wmap.view');
const { map } = createMap('map', { center: at?.center ?? [9.93, 51.53], zoom: at?.zoom ?? 6, auto3d: false });
window.__wmap = { map };
const sheetEl = $('#sheet'), view = $('.karte-view'), hint = $('.karte-hint');
new Sheet(sheetEl, { topLimit: () => (EMBED ? 0 : $('.tour-head').getBoundingClientRect().bottom) });
const ready = new Promise((r) => (map.loaded() ? r() : map.once('load', r)));

let m = null;                 // die Karte (Ebene)
let mine = false;             // liegt auf diesem Gerät
let open = -1;                // angetippter Punkt
let adding = false, moving = -1;

const features = () => m.data.features;
const f = () => features()[open];
const live = () => !!m.source?.live;
const canEdit = () => mine && !live() && !EMBED;
const button = (act, icon, label, cls = '') => `<button type="button" class="button ${cls}" data-act="${act}"><span class="msr">${icon}</span> ${label}</button>`;

/* ── Zeigen ───────────────────────────────────────────────────────────────── */

function show(html) {
  view.innerHTML = html;
  if (!sheetEl.open) { sheetEl.show(); document.activeElement?.blur(); }
  sheetEl.style.height = '';
}
async function draw() { await ready; showLayer(map, { ...m, visible: true }); }
function fit() {
  if (!m.bbox) return;
  const [w, s, e, n] = m.bbox;
  map.fitBounds([[w, s], [e, n]], { padding: { top: 90, bottom: EMBED ? 50 : Math.min(innerHeight * 0.45, sheetEl.getBoundingClientRect().height + 40), left: 50, right: 60 }, maxZoom: 16, duration: 0 });
}
const center = (g) => (g.type === 'Point' ? g.coordinates : (([w, s, e, n]) => [(w + e) / 2, (s + n) / 2])(bbox(g.type === 'LineString' ? g.coordinates : g.coordinates[0])));

function paintList() {
  open = -1;
  $('.tour-name').textContent = m.name;
  document.title = `${m.name} – WMap`;
  if (EMBED) { sheetEl.close(); return; }
  const rows = features().map(({ geometry, properties: p }, i) => `<li><button type="button" data-open="${i}"><span class="msr own-dot" style="--dot:${p.color}">${geometry.type === 'Point' ? esc(p.icon) : geometry.type === 'LineString' ? 'timeline' : 'pentagon'}</span>
    <span><strong>${esc(p.name || t('own_map.unnamed'))}</strong>${p.text ? `<small>${esc(p.text)}</small>` : ''}</span><span class="msr">chevron_right</span></button></li>`);
  show(`<div class="own-head"><h2>${esc(m.name)}</h2>${canEdit() ? `<button type="button" class="button" data-shape="round no-background" data-act="rename" title="${t('own_map.rename')}"><span class="msr">edit</span></button>` : ''}</div>
    ${m.note ? `<p class="own-note">${esc(m.note)}</p>` : ''}
    <div class="own-bar">${!mine ? button('keep', 'bookmark_add', t('own_map.keep'), 'primary') : canEdit() ? button('add', 'add_location_alt', t('own_map.add'), 'primary') : ''}
      ${button('share', 'share', t('own_map.share.button'))}${mine ? button('delete', 'delete', t('common.delete')) : ''}</div>
    ${fromText() ? `<p class="muted">${esc(fromText())}</p>` : ''}
    ${m.share && mine ? '<section class="own-shared" aria-live="polite"></section>' : ''}
    ${rows.length ? `<ul class="own-list">${rows.slice(0, 300).join('')}</ul>${rows.length > 300 ? `<p class="muted">${t('own_map.more', { n: rows.length - 300 })}</p>` : ''}` : `<p class="muted own-empty">${t('own_map.empty')}</p>`}`);
  if (m.share && mine) paintShared();
}
/** Woher eine geteilte Karte kommt und wie lange der Link noch gilt */
function fromText() {
  const s = m.source;
  if (s?.gone) return t('own_map.shared.gone');
  if (s?.kind === 'share') return s.expires ? t('own_map.shared.until', { date: day(s.expires) }) : t('own_map.shared.fresh');
  return live() ? t('own_map.live', { host: provider(s.url) ?? new URL(s.url).hostname }) : '';
}
const day = (sec) => new Date(sec * 1000).toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(new Date(sec * 1000).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });

/* ── Von mir geteilt ──────────────────────────────────────────────────────── */

let info = null;       // { id, … } vom Server (shareInfo) – dieselben Zahlen, nach denen er aufräumt
function paintShared() {
  const box = view.querySelector('.own-shared'), s = m.share, i = info?.id === s.id ? info : null;
  if (!box) return;
  const days = i ? Object.entries(i.views) : [], sum = days.reduce((n, [, v]) => n + v, 0);
  // 13 Wochen als kleine Säulen
  const weeks = Array(13).fill(0);
  for (const [d, n] of days) { const w = 12 - Math.floor((Date.now() - Date.parse(d)) / (7 * 864e5)); if (w >= 0) weeks[Math.min(12, w)] += n; }
  const top = Math.max(1, ...weeks);
  box.innerHTML = `<div class="own-shared-head" ${!s.gone && (i?.renew ?? s.renew) ? '' : 'data-ends'}><span class="msr">${s.gone ? 'link_off' : 'share'}</span><div><strong>${s.gone ? t('own_map.mine.over') : t((i?.renew ?? s.renew) ? 'own_map.mine.renews' : 'own_map.mine.ends', { date: day(i?.expires ?? s.expires) })}</strong>
      <small>${esc(s.dirty ? t('own_map.mine.dirty') : s.kind === 'karte' ? t('own_map.mine.copy') : t('own_map.mine.hidden', { host: new URL(s.url).hostname }))}</small></div></div>
    ${i?.doomed ? `<p class="own-doomed"><span class="msr">schedule</span> ${t('own_map.mine.doomed', { date: day(i.doomed) })}</p>` : ''}
    ${i ? `<div class="own-views"><div class="own-bars" aria-hidden="true">${weeks.map((n) => `<i style="--h:${n / top}"></i>`).join('')}</div><small>${t('own_map.mine.views', { n: sum })}<br>${t('own_map.mine.since', { date: day(i.created) })}</small></div>` : ''}
    <div class="own-chips">${s.gone ? '' : `<button type="button" class="chip" data-act="share-link"><span class="msr">link</span> ${t('own_map.mine.link')}</button>
      <button type="button" class="chip" data-act="share-longer"><span class="msr">update</span> ${t('own_map.mine.longer')}</button>
      <button type="button" class="chip" data-act="share-auto" aria-pressed="${!!(i?.renew ?? s.renew)}"><span class="msr">autorenew</span> ${t('own_map.mine.auto')}</button>`}
      <button type="button" class="chip" data-act="share-end"><span class="msr">link_off</span> ${s.gone ? t('own_map.mine.forget') : t('own_map.mine.end')}</button></div>`;
  if (!i && !s.gone) loadInfo();
}
async function loadInfo() {
  const s = m.share;
  try {
    // Beim letzten Mal ohne Netz geändert: jetzt nachreichen
    if (s.dirty) await push();
    info = { id: s.id, ...await shareInfo(s) };
    if (m.share?.id === s.id && (s.expires !== info.expires || s.renew !== info.renew)) { Object.assign(s, { expires: info.expires, renew: info.renew }); await layers.put(m); }
  } catch (err) { if (!isGone(err)) return; s.gone = true; await layers.put(m); }
  if (m.share?.id === s.id) paintShared();
}
/** Neue Fassung an alle, die den Link haben */
async function push() {
  const s = m.share;
  if (s?.kind !== 'karte' || s.gone) return;
  try { s.expires = await pushShare(s, await packMap(shareable(m))); delete s.dirty; } catch (err) { if (isGone(err)) s.gone = true; else s.dirty = true; }
  await layers.put(m);
}

function paintPoint(i) {
  open = i;
  const { geometry, properties: p } = f();
  const point = center(geometry);
  show(`<div class="own-head"><button type="button" class="button" data-shape="round no-background" data-act="list" title="${t('common.back')}" ${EMBED ? 'hidden' : ''}><span class="msr">arrow_back</span></button>
      <h2>${esc(p.name || t('own_map.unnamed'))}</h2><button type="button" class="button" data-shape="round no-background" data-act="${EMBED ? 'shut' : 'list'}" title="${t('common.close')}"><span class="msr">close</span></button></div>
    <p class="muted">${esc(m.name)}</p>
    ${styledInfo(p)}
    <div class="own-chips"><a class="chip" href="${esc(pageUrl('index.html'))}?to=${point.map((v) => v.toFixed(6)).join(',')}" ${EMBED ? 'target="_blank" rel="noopener"' : ''}><span class="msr">directions</span> ${t('own_map.route')}</a>
      ${EMBED ? '' : `<button type="button" class="chip" data-act="share-point"><span class="msr">share</span> ${t('share.button')}</button>
      <button type="button" class="chip" data-act="save-point"><span class="msr">${places.find(point) ? 'bookmark_added' : 'bookmark_add'}</span> ${t('own_map.remember')}</button>`}
      ${canEdit() ? `<button type="button" class="chip" data-act="edit"><span class="msr">edit</span> ${t('own_map.edit')}</button>` : ''}</div>`);
}

/* ── Bearbeiten ───────────────────────────────────────────────────────────── */

let draft = null;
function paintEdit() {
  const { geometry } = f(), p = draft;
  const recent = [...new Set([p.icon, ...(local.get('wmap.icons.last', []) ?? []), ...MAP_ICONS])].slice(0, 5);
  show(`<div class="own-head"><button type="button" class="button" data-shape="round no-background" data-act="cancel" title="${t('common.cancel')}"><span class="msr">close</span></button><h2>${esc(f().properties.name || t('own_map.new_point'))}</h2></div>
    <form class="own-form"><label>${t('own_map.form.name')}<input type="text" name="name" maxlength="120" value="${esc(p.name)}"></label>
      <label>${t('own_map.form.text')}<textarea name="text" rows="3" maxlength="2000">${esc(p.text)}</textarea></label>
      <div class="own-two"><label>${t('own_map.form.button')}<input type="text" name="url_text" maxlength="40" value="${esc(p.url_text ?? '')}" placeholder="${t('own_map.form.button_hint')}"></label>
        <label>${t('own_map.form.url')}<input type="text" inputmode="url" name="url" maxlength="1000" value="${esc(p.url)}" placeholder="https://…"></label></div>
      ${geometry.type === 'Point' ? `<p class="own-label">${t('own_map.form.icon')}</p><div class="own-chips own-icons">${recent.map((n) => `<button type="button" class="chip" data-icon="${esc(n)}" aria-pressed="${n === p.icon}" title="${esc(n)}"><span class="msr">${esc(n)}</span></button>`).join('')}
        <button type="button" class="chip" data-act="icons"><span class="msr">search</span> ${t('own_map.icon.all')}</button></div>` : ''}
      <p class="own-label">${t('own_map.form.color')}</p><div class="own-colors">${MAP_COLORS.map((c) => `<button type="button" data-color="${c}" aria-pressed="${c === p.color}" style="--dot:${c}" aria-label="${c}"></button>`).join('')}
        <label title="${t('own_map.form.any_color')}" ${MAP_COLORS.includes(p.color) ? '' : `data-on style="--dot:${esc(p.color)}"`}><span class="msr">colorize</span><input type="color" value="${esc(p.color)}"></label></div>
    </form>
    <div class="own-foot">${button('save', 'check', t('common.save'), 'primary')}${geometry.type === 'Point' ? button('move', 'open_with', t('own_map.move.button')) : ''}${button('remove', 'delete', t('common.delete'))}</div>`);
}
const readForm = () => { for (const el of view.querySelectorAll('.own-form [name]')) draft[el.name] = el.value.trim(); };
/** Farbe oder Symbol gleich auf der Karte zeigen */
function preview() {
  const keep = f().properties;
  f().properties = { ...keep, ...draft };
  showLayer(map, { ...m, visible: true });
  f().properties = keep;
}

async function save() {
  $('.tour-name').textContent = m.name;
  touchMap(m);
  m.updated = Date.now();
  if (m.share) m.share.dirty = m.share.kind === 'karte';
  await layers.put(m);
  mine = true;
  dataChanged({ kind: 'map' });
  if (m.share?.dirty) push().then(() => { if (open < 0) paintShared(); });
  history.replaceState(null, '', `?id=${encodeURIComponent(m.id)}`);
  await draw();
}

function startAdd() {
  adding = true;
  sheetEl.close();
  hint.textContent = t('own_map.tap_map');
  hint.hidden = false;
}
function stopAdd() { adding = false; hint.hidden = true; }

/* Verschieben: Der Punkt steht in der Mitte des freien Kartenteils, die Karte läuft darunter */
const pin = Object.assign(document.createElement('div'), { className: 'own-pin', hidden: true });
map.getContainer().append(pin);
async function startMove() {
  readForm();
  moving = open;
  const p = draft, from = f().geometry.coordinates;
  pin.innerHTML = `<span class="msr">${esc(p.icon)}</span>`;
  pin.style.setProperty('--dot', p.color);
  show(`<div class="own-head"><h2>${esc(p.name || t('own_map.new_point'))}</h2></div><p>${t('own_map.move.hint')}</p>
    <div class="own-foot">${button('move-here', 'check', t('own_map.move.here'), 'primary')}${button('move-back', 'undo', t('common.back'))}</div>`);
  showLayer(map, { ...m, visible: true, data: { ...m.data, features: features().filter((_, i) => i !== moving) } });
  const pad = { top: 0, left: 0, right: 0, bottom: innerWidth <= 700 ? sheetEl.getBoundingClientRect().height : 0 };
  pin.style.top = `calc(50% - ${pad.bottom / 2}px)`;
  pin.hidden = false;
  map.easeTo({ center: from, zoom: Math.max(map.getZoom(), 15), padding: pad, duration: 300 });
}
function endMove(take) {
  const box = map.getContainer().getBoundingClientRect(), p = pin.getBoundingClientRect();
  if (take) f().geometry = { type: 'Point', coordinates: map.unproject([p.left + p.width / 2 - box.left, p.bottom - box.top]).toArray().map((v) => +v.toFixed(6)) };
  pin.hidden = true;
  moving = -1;
  map.setPadding({ top: 0, left: 0, right: 0, bottom: 0 });
  if (take) save();
  preview();
  paintEdit();
}

/* ── Teilen ───────────────────────────────────────────────────────────────── */

const embedCode = (url) => `<iframe src="${url}" title="${esc(m.name)}" style="width:100%;height:420px;border:0" loading="lazy" allow="geolocation"></iframe>`;
const linkUrl = async () => (m.source?.kind === 'share' ? shareUrl(m.source.share)
  : live() ? `${pageUrl('karte.html')}?von=${encodeURIComponent(m.source.page ?? m.source.url)}` : `${pageUrl('karte.html')}#k=${await packMap(shareable(m))}`);
const fileName = (end) => `${m.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'karte'}.${end}`;
const copy = async (s, done) => { try { await navigator.clipboard.writeText(s); toast(done); } catch { toast(t('own_map.copy_failed')); } };

/**
 * Kartenbilder von einem unbekannten Server: Wer die Karte bekommt, sieht dessen Adresse. Einmal fragen, die Antwort gilt
 * für diese Bilder; ohne Antwort gehen sie nicht mit (shareable). → false: abgebrochen
 */
async function askOverlay() {
  if (live() || !m.overlay || shareable(m).overlay || m.overlayAsked === m.overlay.tiles) return true;
  const host = new URL(m.overlay.tiles.replace(/\{[^}]*\}/g, '0')).hostname;
  const v = await ask({ icon: 'shield', title: t('own_map.share.overlay.title'), text: t('own_map.share.overlay.text', { host }), className: 'stacked',
    buttons: [{ value: 'without', label: t('own_map.share.overlay.without'), primary: true }, { value: 'with', label: t('own_map.share.overlay.with') }] });
  if (!v) return false;
  m.overlayAsked = m.overlay.tiles;
  if (v === 'with') m.overlayOk = m.overlay.tiles;
  if (mine) await layers.put(m);
  return true;
}

/** Private Adressen in Beschreibungen und Knöpfen: zeigen, wo; antippen öffnet den Punkt, danach geht es hier weiter → weiter teilen? */
let after = null;                 // nach dem Ändern eines Punkts zurück zu dieser Liste
async function askLinks() {
  if (live()) return true;
  const { privateLinks } = await import('../data/private-links.js');
  const cloud = await myCloud();
  if (cloud) m.home = [cloud.root];
  const found = privateLinks(m), print = found.map((x) => `${x.i} ${x.url}`).join('\n');
  if (!found.length || m.linksAsked === print) return true;
  const v = await ask({
    icon: 'shield', title: t('own_map.share.links.title'), className: 'stacked',
    html: `<p>${t('own_map.share.links.text')}</p><div class="own-private">${found.slice(0, 50).map((x, n) => `<div><button type="button" data-n="${n}"><strong>${esc(x.i < 0 ? t('own_map.share.links.note') : x.name || t('own_map.unnamed'))}</strong><small>${esc(x.url)}</small></button>
      <a href="${esc(/^https?:/i.test(x.url) ? x.url : `https://${x.url}`)}" target="_blank" rel="noopener noreferrer" title="${t('own_map.share.links.open')}" aria-label="${t('own_map.share.links.open')}"><span class="msr">open_in_new</span></a></div>`).join('')}</div>${found.length > 50 ? `<p class="muted">${t('own_map.more', { n: found.length - 50 })}</p>` : ''}`,
    buttons: [{ value: 'without', label: t('own_map.share.links.without'), primary: true }, { value: 'with', label: t('own_map.share.links.with') }],
    setup: (dlg, done) => dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) done({ at: found[Number(b.dataset.n)].i }); }),
  });
  if (typeof v === 'object' && v) {
    if (v.at < 0) { if (await nameDialog()) { await save(); paintList(); } shareMap(); return false; }
    after = shareMap;
    paintPoint(v.at);
    if (canEdit()) { draft = { ...f().properties }; paintEdit(); }
    return false;
  }
  if (!v) return false;
  if (v === 'with') m.linksOk = [...new Set([...(m.linksOk ?? []), ...found.map((x) => x.host)])]; else m.linksAsked = print;
  if (mine) await layers.put(m);
  return true;
}

async function shareMap() {
  if (!await askOverlay() || !await askLinks()) return;
  const row = (v, icon, title, text) => `<button type="button" data-pick="${v}"><span class="msr">${icon}</span><span><strong>${title}</strong><small>${text}</small></span><span class="msr">chevron_right</span></button>`;
  const v = await ask({
    icon: 'share', title: t('own_map.share.title', { name: m.name }), className: 'own-share',
    html: `<div class="own-ways">${live() ? row('link', 'link', t('own_map.share.link.title'), t('own_map.share.link.live')) : `${row('once', 'link', t('own_map.share.once.title'), t('own_map.share.once.text'))}
      ${row('forever', 'sync', t('own_map.share.forever.title'), t('own_map.share.forever.text'))}`}
      ${row('embed', 'web', t('own_map.share.embed.title'), t('own_map.share.embed.text'))}
      ${row('file', 'download', t('own_map.share.file.title'), t('own_map.share.file.text'))}</div>`,
    buttons: [{ value: 'no', label: t('common.close') }],
    setup: (dlg, done) => dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) done(b.dataset.pick); }),
  });
  if (v === 'link') shareLink(await linkUrl());
  if (v === 'once') shareLink(await linkUrl(), t('own_map.share.once.title'));
  if (v === 'forever') shareForever();
  if (v === 'embed') showEmbed();
  if (v === 'file') chooseFile();
}
async function chooseFile() {
  const one = (v, name, text, on) => `<label class="own-choice"><input type="radio" name="kind" value="${v}" ${on ? 'checked' : ''}><span><strong>${name}</strong><small>${text}</small></span></label>`;
  const v = await ask({ icon: 'download', title: t('own_map.share.file.title'), html: `<div class="own-choices">${one('geojson', 'GeoJSON', t('own_map.share.file.geojson'), true)}${one('kml', 'KML', t('own_map.share.file.kml'))}</div>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('own_map.share.file.go'), primary: true }], read: (dlg) => dlg.querySelector('[name=kind]:checked').value });
  if (v === 'geojson' || v === 'kml') saveFile(v);
}
async function saveFile(kind) {
  const [body, type] = kind === 'kml' ? [toKml(shareable(m)), 'application/vnd.google-earth.kml+xml'] : [toGeoJson(shareable(m)), 'application/geo+json'];
  if (window.WMapAndroid && await shareFile(fileName(kind), body, type, m.name)) return;
  download(fileName(kind), body, type);
}

async function qrSvg(url) {
  const { default: qrcode } = await import('../../libs/qrcode/qrcode.js');
  const q = qrcode(0, 'L');
  q.addData(url, 'Byte');
  q.make();                          // wirft, wenn der Link zu lang ist
  return q.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
}
async function shareLink(url, title = t('own_map.share.link.title')) {
  let qr = '';
  try { qr = url.length < 2900 ? await qrSvg(url) : ''; } catch { /* zu lang */ }
  const v = await ask({
    icon: 'link', title,
    html: `${qr ? `<div class="own-qr">${qr}</div>` : `<p class="muted">${t('own_map.share.link.too_long')}</p>`}<p class="own-url">${esc(url.length > 160 ? `${url.slice(0, 160)}…` : url)}</p>`,
    buttons: [...(qr ? [{ value: 'qr', label: t('own_map.share.link.save_qr') }] : []), { value: 'copy', label: t('own_map.share.link.copy') }, { value: 'share', label: t('share.button'), primary: true }],
  });
  if (v === 'copy') copy(url, t('own_map.share.link.copied'));
  if (v === 'qr') download(fileName('svg'), qr, 'image/svg+xml');
  if (v === 'share') share({ title: m.name, text: m.name, url }, toast);
}
/**
 * Auf der eigenen Webseite: Die Punkte stehen im Code selbst, also in der Seite (karte-einbetten.js). Ihre Adresse geht damit
 * auch als dauerhafter Link: WMap liest die Punkte dort heraus (services/fetch.js fromPage). Karten von anderen: iframe
 */
const pageId = () => m.name.toLowerCase().replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss').normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'karte';
async function showEmbed() {
  const u = live() ? await linkUrl() : '';
  const code = u ? embedCode(u.includes('?') ? `${u}&nur=karte` : u.replace('#', '?nur=karte#'))
    : `<script type="application/geo+json" data-wmap="${pageId()}">\n${toGeoJson(shareable(m)).trim().replaceAll('<', '\\u003c')}\n</script>\n<script src="${pageUrl('karte-einbetten.js')}" async></script>`;
  const v = await ask({ icon: 'web', title: t('own_map.share.embed.title'), html: `<p>${u ? t('own_map.share.embed.how') : t('own_map.share.embed.inside')}</p><pre class="own-code">${esc(code.length > 700 ? `${code.slice(0, 500)}\n…\n${code.slice(-150)}` : code)}</pre>
      ${u ? '' : `<p class="muted">${t('own_map.share.embed.address')}</p>`}`,
    buttons: [{ value: 'no', label: t('common.close') }, { value: 'copy', label: t('own_map.share.embed.copy'), primary: true }] });
  if (v === 'copy') copy(code, t('own_map.share.embed.copied'));
}

/* ── Dauerhafter Link ─────────────────────────────────────────────────────── */

/** Abgleich mit einer Nextcloud? Dann kann WMap den Freigabelink für die Datei selbst anlegen */
async function myCloud() {
  const { folder } = await import('../data/folder.js');
  const s = await folder.info().catch(() => null);
  return s?.cloud?.type === 'nextcloud' ? s.cloud : null;
}
/** Adresse der Karte in der eigenen Nextcloud (nur diese Datei, nur lesen) */
async function cloudAddress(cloud) {
  const [{ folder }, { shareFile: cloudLink }] = await Promise.all([import('../data/folder.js'), import('../data/cloud.js')]);
  await folder.sync();
  const path = await folder.mapFile(m.id);
  if (!path) throw new Error(t('own_map.share.cloud.failed'));
  if (m.cloudShare?.path !== path) { m.cloudShare = { path, url: await cloudLink(cloud, path) }; await layers.put(m); }
  return m.cloudShare.url;
}

const active = () => (m.share && !m.share.gone ? m.share : null);
const inDays = (n) => day(Date.now() / 1000 + n * 86400);
/**
 * Ein Fenster für alles: Adresse der Datei (geprüft, bei Nextcloud schon eingetragen), bei einem unbekannten Server „NAS
 * schützen“, und zum Aufklappen die Kopie bei WMap für alle ohne eigenen Speicherplatz
 */
async function shareForever() {
  const cloud = mine && !isShared(m) ? await myCloud() : null, was = active(), packed = await packMap(shareable(m));
  let good = '';
  const v = await ask({
    icon: 'sync', title: t('own_map.share.forever.title'), className: 'own-forever',
    html: `<label class="own-address"><span class="own-label">${t('own_map.share.forever.where')}</span><input type="text" inputmode="url" name="url" placeholder="https://…" value="${esc(was?.url ?? m.address ?? '')}"></label>
      <p class="own-check" role="status"></p>
      <p class="muted own-from">${t('own_map.share.forever.none')} <button type="button" class="chip" data-get><span class="msr">download</span> ${esc(fileName('geojson'))}</button></p>
      <section class="own-protect" hidden><label class="own-switch"><span><strong>${t('own_map.share.protect.title')}</strong><small>${t('own_map.share.protect.text')}</small></span><input type="checkbox" role="switch" name="protect" checked></label>
        <div class="own-lasts"><p class="own-label">${t('own_map.share.valid')}</p><div class="own-chips own-days">${[30, 90, 365].map((d) => `<button type="button" class="chip" data-days="${d}" aria-pressed="${d === 30}">${d === 365 ? t('own_map.share.year') : t('own_map.share.days', { n: d })}</button>`).join('')}</div>
        <label class="own-renew"><input type="checkbox" name="renew" checked> <span>${t('own_map.share.renew')}</span></label></div><p class="own-warn"></p></section>
      <details class="own-park" ${was?.kind === 'karte' ? 'open' : ''}><summary><span class="msr">cloud_upload</span><span><strong>${t('own_map.share.park.title')}</strong><small>${t('own_map.share.park.text')}</small></span><span class="msr own-turn">expand_more</span></summary>
        <div><p>${t('own_map.share.park.how')}</p><label class="own-renew"><input type="checkbox" name="parkrenew" ${was?.kind === 'karte' && !was.renew ? '' : 'checked'}> <span>${t('own_map.share.renew')}</span></label>
        <p class="own-warn"><span class="msr">schedule</span><span>${t('own_map.share.park.warn', { size: `${Math.max(1, Math.round(packed.length / 1000)).toLocaleString(locale)} KB` })}</span></p>
        <button type="button" class="button primary" data-park><span class="msr">cloud_upload</span> ${was?.kind === 'karte' ? t('own_map.share.park.there') : t('own_map.share.park.go')}</button></div></details>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('own_map.share.forever.show'), primary: true, run: (dlg, done) => {
      if (good) done({ url: good, hide: !provider(good) && dlg.querySelector('[name=protect]').checked, days: Number(dlg.querySelector('.own-days [aria-pressed=true]').dataset.days), renew: dlg.querySelector('[name=renew]').checked });
      else dlg.querySelector('[name=url]').focus();
    } }],
    setup(dlg, done) {
      const $$ = (q) => dlg.querySelector(q), input = $$('[name=url]'), say = $$('.own-check'), box = $$('.own-protect'), from = $$('.own-from');
      let turn = 0, timer = null;
      const tell = (kind, text) => { say.className = `own-check ${kind}`; say.innerHTML = text ? `${kind ? `<span class="msr">${kind === 'ok' ? 'check_circle' : 'error'}</span> ` : ''}${esc(text)}` : ''; };
      const warn = () => {
        const on = $$('[name=protect]').checked, date = inDays(Number($$('.own-days [aria-pressed=true]').dataset.days));
        $$('.own-lasts').hidden = !on;
        $$('.own-protect .own-warn').innerHTML = `<span class="msr">${on ? 'schedule' : 'visibility'}</span><span>${on ? t($$('[name=renew]').checked ? 'own_map.share.protect.renews' : 'own_map.share.protect.ends', { date }) : t('own_map.share.protect.open', { host: esc(new URL(input.value.trim()).hostname) })}</span>`;
      };
      const test = (wait) => {
        const n = ++turn, url = input.value.trim();
        good = '';
        tell('', '');
        box.hidden = true;
        clearTimeout(timer);
        if (!/^\w+:\/\/\S+\.\S+/.test(url)) return;
        timer = setTimeout(async () => {
          tell('', t('own_map.share.url.checking'));
          try {
            const got = await fetchMap(url);
            if (n !== turn) return;
            good = url;
            tell('ok', t('own_map.share.url.found', { n: got.count }));
            from.innerHTML = m.cloudShare?.url === url ? t('own_map.share.forever.cloud') : t('own_map.share.url.later');
            box.hidden = !!provider(url);
            if (!box.hidden) warn();
          } catch (err) { if (n === turn) tell('bad', err.message); }
        }, wait);
      };
      input.addEventListener('input', () => test(500));
      dlg.addEventListener('change', (e) => { if (e.target.closest('.own-protect')) warn(); });
      dlg.addEventListener('click', (e) => {
        const d = e.target.closest('[data-days]');
        if (d) { for (const x of dlg.querySelectorAll('[data-days]')) x.setAttribute('aria-pressed', x === d); warn(); }
        if (e.target.closest('[data-get]')) saveFile('geojson');
        if (e.target.closest('[data-park]')) done({ park: true, renew: $$('[name=parkrenew]').checked });
      });
      if (input.value) test(0);
      else if (cloud) {
        tell('', t('own_map.share.cloud.busy'));
        cloudAddress(cloud).then((url) => { if (!input.value) { input.value = url; test(0); } }, (err) => { if (!input.value) tell('bad', err.message); });
      }
    },
  });
  if (v?.park) park(packed, v.renew);
  else if (v?.url) {
    m.address = v.url;
    await layers.put(m);
    if (!v.hide) { shareLink(`${pageUrl('karte.html')}?von=${encodeURIComponent(v.url)}`, t('own_map.share.forever.title')); return; }
    const same = active()?.kind === 'ziel' && fileUrl(active().url) === fileUrl(v.url);
    if (same) { if (active().renew !== v.renew) await setShare(m.share, { renew: v.renew }).then(() => { m.share.renew = v.renew; return layers.put(m); }).catch(() => {}); shareLink(shareUrl(m.share), t('own_map.share.forever.title')); } else startShare('ziel', fileUrl(v.url), v);
  }
}

const PARK_MANY = 4, PARK_BIG = 300000;       // ab der fünften Karte oder ab 300 KB: nachfragen, ob es auch woanders geht
/** Verschlüsselte Kopie auf dem WMap-Server */
async function park(packed, renew) {
  if (active()?.kind === 'karte') {
    if (m.share.renew !== renew) await setShare(m.share, { renew }).then(() => { m.share.renew = renew; return layers.put(m); }).catch(() => {});
    shareLink(shareUrl(m.share), t('own_map.share.forever.title'));
    return;
  }
  const there = (await layers.all()).filter((l) => l.id !== m.id && l.share?.kind === 'karte' && !l.share.gone && l.share.expires * 1000 > Date.now());
  const big = packed.length > PARK_BIG;
  if (big || there.length >= PARK_MANY) {
    const v = await ask({ icon: 'volunteer_activism', title: t('own_map.share.fair.title'), className: 'stacked',
      html: `<p>${big ? t('own_map.share.fair.big') : t('own_map.share.fair.many', { n: there.length })} ${t('own_map.share.fair.why')}</p>${there.length ? `<ul class="own-fair">${there.slice(0, 8).map((l) => `<li><a href="./karte.html?id=${encodeURIComponent(l.id)}">${esc(l.name)}</a></li>`).join('')}</ul>` : ''}`,
      buttons: [{ value: 'move', label: t('own_map.share.fair.move'), icon: 'download', primary: true }, { value: 'stay', label: t('own_map.share.fair.stay') }] });
    if (v === 'move') { await saveFile('geojson'); shareForever(); }
    if (v !== 'stay') return;
  }
  startShare('karte', packed, { renew });
}

async function startShare(kind, content, opts) {
  try {
    const s = await createShare(kind, content, opts);
    // Der Server nimmt den Namen seines Rechners aus der Datei; in gepackten (KMZ) kommt er nicht heran
    if (kind === 'ziel') {
      const seen = await fetchShared(s, { check: true }), host = new URL(content).hostname.toLowerCase();
      if (JSON.stringify([seen.name, seen.note, seen.overlay, seen.data]).toLowerCase().includes(host)) { await endShare(s); throw new Error(t('own_map.share.hide.inside')); }
    }
    // Nur einer je Karte: der alte Link gilt nicht weiter
    if (active()) endShare(m.share).catch(() => {});
    m.share = s;
    info = null;
    await layers.put(m);
    if (open < 0) paintList();
    shareLink(shareUrl(s), t('own_map.share.forever.title'));
  } catch (err) { toast(err.message); }
}

/* ── Bedienen ─────────────────────────────────────────────────────────────── */

async function nameDialog() {
  const v = await ask({ icon: 'edit', title: t('own_map.rename'), html: `<div class="plugin-form"><label>${t('own_map.form.map_name')}<input type="text" name="name" maxlength="120" value="${esc(m.name)}"></label><label>${t('own_map.form.note')}<textarea name="note" rows="2" maxlength="500">${esc(m.note ?? '')}</textarea></label></div>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('common.save'), primary: true }], read: (dlg) => ({ name: dlg.querySelector('input').value.trim(), note: dlg.querySelector('textarea').value.trim() }) });
  if (!v || v === 'no') return false;
  Object.assign(m, { name: v.name || m.name, note: v.note });
  return true;
}

const acts = {
  list: paintList,
  shut: () => { open = -1; sheetEl.close(); },
  add: startAdd,
  share: shareMap,
  edit: () => { draft = { ...f().properties }; paintEdit(); },
  cancel: async () => {
    // Neuer Punkt ohne Speichern: wieder weg
    if (draft.fresh) { features().splice(open, 1); await draw(); paintList(); } else { await draw(); paintPoint(open); }
  },
  async save() {
    readForm();
    if (draft.url && !/^https?:\/\//i.test(draft.url)) draft.url = `https://${draft.url}`;
    if (draft.url && !URL.canParse(draft.url)) { toast(t('own_map.bad_url')); return; }
    const { fresh, ...p } = draft;
    if (!p.url_text) delete p.url_text;
    f().properties = p;
    usedIcon(p.icon);
    await save();
    paintPoint(open);
  },
  move: startMove,
  'move-here': () => endMove(true),
  'move-back': () => endMove(false),
  async remove() {
    if (!draft.fresh && await ask({ icon: 'delete', title: t('own_map.remove.title', { name: f().properties.name || t('own_map.unnamed') }), buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('common.delete'), primary: true }] }) !== 'yes') return;
    features().splice(open, 1);
    await save();
    paintList();
  },
  async icons() {
    readForm();
    const n = await pickIcon(draft.icon, { color: draft.color });
    if (n) { draft.icon = n; preview(); }
    paintEdit();
  },
  async rename() { if (await nameDialog()) { await save(); paintList(); } },
  async keep() {
    m = { ...m, onMain: true, visible: true };
    await save();
    toast(t('own_map.kept'));
    paintList();
  },
  async delete() {
    if (await ask({ icon: 'delete', title: t('own_map.remove.title', { name: m.name }), text: t('own_map.remove.text'), buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('common.delete'), primary: true }] }) !== 'yes') return;
    if (m.share && !m.share.gone) await endShare(m.share).catch(() => {});
    await layers.remove(m.id);
    dataChanged({ kind: 'map' });
    location.replace('./plugins.html?f=own');
  },
  'share-link': () => shareLink(shareUrl(m.share)),
  async 'share-longer'() {
    try { m.share.expires = (await setShare(m.share, { prolong: true })).expires; info = null; await layers.put(m); toast(t('own_map.mine.until', { date: day(m.share.expires) })); paintShared(); } catch (err) { toast(err.message); }
  },
  async 'share-auto'() {
    const renew = !(info?.renew ?? m.share.renew);
    try { await setShare(m.share, { renew }); m.share.renew = renew; if (info) info.renew = renew; await layers.put(m); paintShared(); } catch (err) { toast(err.message); }
  },
  async 'share-end'() {
    if (!m.share.gone) {
      if (await ask({ icon: 'link_off', title: t('own_map.mine.end_title'), text: t('own_map.mine.end_text'), buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('own_map.mine.end'), primary: true }] }) !== 'yes') return;
      try { await endShare(m.share); } catch (err) { if (!isGone(err)) { toast(err.message); return; } }
    }
    delete m.share;
    info = null;
    await layers.put(m);
    paintList();
  },
  'share-point': () => share({ title: f().properties.name, text: f().properties.name, url: placeUrl(center(f().geometry), f().properties.name) }, toast),
  'save-point': () => {
    const point = center(f().geometry), old = places.find(point);
    if (old) places.remove(old.id); else places.save({ name: f().properties.name || t('own_map.unnamed'), label: m.name, point });
    toast(old ? t('own_map.forgotten') : t('own_map.remembered'));
    paintPoint(open);
  },
};
view.addEventListener('click', (e) => {
  const row = e.target.closest('[data-open]');
  if (row) { paintPoint(Number(row.dataset.open)); map.easeTo({ center: center(f().geometry), offset: [0, innerWidth <= 700 ? -sheetEl.getBoundingClientRect().height / 2 : 0] }); return; }
  const icon = e.target.closest('[data-icon]')?.dataset.icon, color = e.target.closest('[data-color]')?.dataset.color;
  if (icon || color) { readForm(); Object.assign(draft, icon ? { icon } : { color }); preview(); paintEdit(); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act) Promise.resolve(acts[act]?.()).then(() => { if (after && ['save', 'cancel', 'remove', 'list'].includes(act) && !view.querySelector('.own-form')) { const go = after; after = null; go(); } });
});
view.addEventListener('input', (e) => { if (e.target.type === 'color') { readForm(); draft.color = e.target.value; preview(); e.target.parentElement.style.setProperty('--dot', draft.color); e.target.parentElement.dataset.on = ''; } });
view.addEventListener('submit', (e) => { e.preventDefault(); acts.save(); });

map.on('click', (e) => {
  if (!m || moving >= 0) return;
  if (adding) {
    stopAdd();
    const last = features().at(-1)?.properties;
    m.data.features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: e.lngLat.toArray().map((v) => +v.toFixed(6)) }, properties: { name: '', text: '', url: '', icon: last?.icon ?? 'storefront', color: last?.color ?? MAP_COLORS[0] } });
    open = features().length - 1;
    draft = { ...f().properties, fresh: true };
    draw();
    paintEdit();
    view.querySelector('[name=name]')?.focus();
    return;
  }
  if (view.querySelector('.own-form') && !sheetEl.hidden && sheetEl.open) return;      // beim Bearbeiten nichts anderes öffnen
  const ids = mapLayerIds(m.id).filter((id) => map.getLayer(id));
  const hit = ids.length ? map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: ids })[0] : null;
  if (!hit) { if (EMBED) acts.shut(); return; }
  // Kacheln runden die Punkte: der nächste mit denselben Eigenschaften
  const same = features().map((x, i) => [i, x]).filter(([, x]) => (x.properties.name ?? '') === (hit.properties.name ?? '') && x.properties.color === hit.properties.color && (x.properties.text ?? '') === (hit.properties.text ?? ''));
  const near = ([, x]) => { const c = center(x.geometry); return Math.hypot(c[0] - e.lngLat.lng, c[1] - e.lngLat.lat); };
  const best = same.sort((a, b) => near(a) - near(b))[0];
  if (best) paintPoint(best[0]);
});
for (const type of ['mouseenter', 'mouseleave']) ready.then(() => map.on(type, `own-${m?.id}-point`, () => { map.getCanvas().style.cursor = type === 'mouseenter' ? 'pointer' : ''; }));

/* ── Start ────────────────────────────────────────────────────────────────── */

/** Geteilte Karte auf diesem Gerät merken (nicht eingebettet auf einer fremden Seite) */
async function remember(l) {
  if (EMBED) return [l, false];
  const known = await layers.get(l.id).catch(() => null);
  const next = { ...l, onMain: known ? l.onMain : false, opened: Date.now() };
  await layers.put(next).catch(() => { /* kein Platz: dann eben nur ansehen */ });
  return [next, !!next.onMain];
}
/** Eingebettet: Die Seite darum herum hat die Punkte. Sie werden gelesen wie jede fremde Datei */
const fromParent = () => new Promise((ok, no) => {
  const late = setTimeout(() => no(new Error(t('own_map.error.bad_link'))), 10000);
  addEventListener('message', (e) => {
    if (e.source !== parent || typeof e.data?.wmapKarte !== 'string') return;
    clearTimeout(late);
    readMap(new TextEncoder().encode(e.data.wmapKarte), { source: { kind: 'page' } }).then(ok, no);
  });
  parent.postMessage('wmap-karte', '*');
});
async function start() {
  if (EMBED && params.has('daten')) return [await fromParent(), false];
  if (params.get('id')) {
    let l = await layers.get(params.get('id'));
    if (!l?.data) throw new Error(t('own_map.error.not_here'));
    if (isShared(l)) {
      if (l.source.live) try { [l] = renewed(l, await (l.source.kind === 'share' ? fetchShared(l.source.share) : fetchMap(l.source.url))); } catch (err) { if (isGone(err)) l.source.gone ??= Date.now(); }
      l.opened = Date.now();
      await layers.put(l);
      return [l, true];
    }
    // Früher geladene GeoJSON-Ebene: gleich in der gemeinsamen Form (Farbe der Ebene für alles ohne eigene)
    if (l.styled) return [l, true];
    const own = mapLayer(l.data, { name: l.name, source: l.source, colorBy: l.colorBy });
    for (const x of own.data.features) if (!l.data.features.some((y) => y.properties?.color || y.properties?.['marker-color'] || y.properties?.stroke)) x.properties.color = l.color;
    return [{ ...l, ...own, id: l.id, color: l.color, onMain: l.onMain, visible: l.visible, source: { ...l.source, live: false } }, true];
  }
  const from = params.get('von'), share = readShare(location.hash), code = location.hash.match(/^#k=(.+)$/)?.[1];
  if (code) {
    let l;
    try { l = await unpackMap(code); } catch { throw new Error(t('own_map.error.bad_link')); }
    // Schon einmal geöffnet und vielleicht geändert: die von hier
    return remember(await sameSource(l.source) ?? l);
  }
  if (share || from) {
    const known = async () => sameSource(share ? { kind: 'share', share } : { kind: 'url', url: fileUrl(from) });
    try {
      const l = await (share ? fetchShared(share) : fetchMap(from)), old = await known();
      if (from) l.source.page = from;
      return remember(old ? renewed(old, l)[0] : l);
    } catch (err) {
      const old = await known().catch(() => null);
      if (!old) throw isGone(err) ? new Error(t('own_map.shared.over')) : err;
      if (isGone(err)) old.source.gone ??= Date.now();
      return remember(old);
    }
  }
  if (/^#[mz]=/.test(location.hash)) throw new Error(t('own_map.error.bad_link'));
  return [emptyMap(t('own_map.default_name')), false];
}

if (params.get('zurueck') === 'geteilt') $('.tour-head [data-back]').href = './geteilt.html';
if (params.get('zurueck') === 'eigene') $('.tour-head [data-back]').href = './plugins.html?f=own';
if (EMBED) {
  const a = $('.embed-open');
  const to = new URL(location.href);
  // Als Text entfernt: `searchParams` schriebe die übrige Adresse anders
  to.search = to.search.replace(/^\?/, '').split('&').filter((x) => x && !['nur=karte', 'daten', 'daten='].includes(x)).join('&');
  a.href = to.href;
  a.textContent = t('own_map.open_in');
  a.hidden = false;
} else {
  mountLayerMenu(map, { toast });
  trapBack(() => {
    if (adding) { stopAdd(); paintList(); return true; }
    if (moving >= 0) { endMove(false); return true; }
    const b = view.querySelector('[data-act="cancel"], [data-act="list"]');
    b?.click();
    return !!b;
  }, { links: /^#[kmz]=/ });
}
try {
  [m, mine] = await start();
  // Karte der Hauptkarten-Ebenen nicht doppelt: Das Ebenen-Menü zeichnet sie sonst unter derselben ID mit
  await ready;
  hideLayer(map, m.id);
  await draw();
  if (m.bbox) fit();
  const fresh = !mine && !params.get('von') && !location.hash;
  if (fresh) { if (await nameDialog()) { await save(); startAdd(); } else paintList(); } else paintList();
  if (m.bbox) fit();
} catch (err) {
  $('.tour-name').textContent = t('own_map.page');
  show(`<p class="own-empty"><span class="msr">error</span> ${esc(err.message)}</p>`);
}
addEventListener('hashchange', () => { if (/^#[kmz]=/.test(location.hash)) location.reload(); });
