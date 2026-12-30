/**
 * „WMap auf deiner Webseite“ (einbinden.html): Code zum Kopieren mit Vorschau.
 *   #anfahrt      index.html?ort=…&einbetten – die Karte mit Suche und Route, ohne Menüleiste (css .embed, js/app.js)
 *   #entwickler   embed.js für die eigene MapLibre-Karte (tools/embed/)
 */
import { mountAppBar } from '../ui/appbar.js';
import { toast } from '../ui/dialogs.js';
import { placeUrl } from '../ui/share.js';
import * as geocode from '../services/geocode.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

const $ = (s, root = document) => root.querySelector(s);
const HOME = 'https://app.wuefl.de/wmap/';
mountAppBar();

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-copy]');
  if (!b) return;
  try { await navigator.clipboard.writeText($('.own-code', b.parentElement).textContent); toast(t('own_map.share.embed.copied')); } catch { toast(t('own_map.copy_failed')); }
});

/* ── Anfahrt ──────────────────────────────────────────────────────────────── */

const q = $('#embed-q'), hits = $('.embed-hits'), name = $('#embed-name'), sat = $('#embed-sat'), out = $('.embed-out');
let point = null, found = [], turn = 0, timer = null;
q.addEventListener('input', () => {
  clearTimeout(timer);
  const n = ++turn, text = q.value.trim();
  if (text.length < 3) { hits.hidden = true; return; }
  timer = setTimeout(async () => {
    try { found = await geocode.search(text, { limit: 5 }); } catch (err) { toast(err.message); return; }
    if (n !== turn) return;
    hits.hidden = false;
    hits.innerHTML = found.length ? found.map((f, i) => { const d = geocode.describe(f); return `<li><button type="button" data-hit="${i}"><strong>${esc(d.title)}</strong> <small>${esc(d.subtitle ?? '')}</small></button></li>`; }).join('') : `<li class="muted">${t('embed.route.nothing')}</li>`;
  }, 350);
});
hits.addEventListener('click', (e) => {
  const b = e.target.closest('[data-hit]');
  if (!b) return;
  const f = found[Number(b.dataset.hit)], d = geocode.describe(f);
  point = f.geometry.coordinates;
  name.value ||= d.title;
  q.value = [d.title, d.subtitle].filter(Boolean).join(', ');
  hits.hidden = true;
  paintRoute();
});
name.addEventListener('change', paintRoute);
sat.addEventListener('change', paintRoute);
function paintRoute() {
  if (!point) return;
  const query = `?${placeUrl(point, name.value.trim()).split('?')[1]}&einbetten${sat.checked ? '=sat' : ''}`;
  out.hidden = false;
  $('iframe', out).src = `./index.html${query}`;
  $('.own-code', out).textContent = `<iframe src="${HOME}index.html${query.replaceAll('&', '&amp;')}" title="${esc(name.value.trim() || 'WMap')}" style="width:100%;height:480px;border:0" loading="lazy" allow="geolocation"></iframe>`;
}

/* ── Für Entwickler ───────────────────────────────────────────────────────── */

const OPTS = [['satellite', false, true], ['buildings', true, true], ['relief', true, true], ['trails', false, false]];
const state = Object.fromEntries(OPTS.map(([k, on, button]) => [k, { on, button }]));
$('.embed-opts tbody').innerHTML = OPTS.map(([k]) => `<tr><td>${t(`embed.dev.layers.${k}`)}</td>${['on', 'button'].map((c) => `<td><input type="checkbox" data-k="${k}" data-c="${c}" ${state[k][c] ? 'checked' : ''} aria-label="${t(`embed.dev.layers.${k}`)}: ${t(`embed.dev.${c}`)}"></td>`).join('')}</tr>`).join('');
$('.embed-opts').addEventListener('change', (e) => { state[e.target.dataset.k][e.target.dataset.c] = e.target.checked; paintDev(); });
const dev = document.querySelector('[data-tab="entwickler"]');
let map = null, load = null;
function options() {
  const buttons = OPTS.map(([k]) => k).filter((k) => state[k].button);
  return { ...Object.fromEntries(OPTS.map(([k]) => [k, state[k].on])), ...(buttons.length ? { buttons } : {}) };
}
async function paintDev() {
  const o = options();
  const ver = window.maplibregl?.getVersion?.() ?? '6';
  $('.own-code', dev).textContent = `<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@${ver}/dist/maplibre-gl.css">
<script src="${HOME}embed.js"></script>
<div id="map" style="height:480px"></div>
<script type="module">
  import * as maplibregl from 'https://unpkg.com/maplibre-gl@${ver}/dist/maplibre-gl.mjs';

  // ohne „style“, den setzt WMap
  const map = new maplibregl.Map({ container: 'map', center: [9.93, 51.53], zoom: 13 });
  const wmap = WMap.add(map, {
    maplibregl,
${Object.entries(o).map(([k, v]) => `    ${k}: ${JSON.stringify(v).replaceAll('"', "'").replaceAll(',', ', ')},`).join('\n')}
  });

  map.on('load', () => {
    // hier deine eigenen Quellen und Ebenen: map.addSource(…), map.addLayer(…)
  });
</script>`;
  load ??= new Promise((ok, no) => { document.head.append(Object.assign(document.createElement('script'), { src: './embed.js', onload: ok, onerror: no })); });
  await load;
  map?.remove();
  map = new maplibregl.Map({ container: 'embed-map', center: [9.93, 51.53], zoom: 14, pitch: 45 });
  window.__embed = window.WMap.add(map, { ...o, maplibregl });
}

function tab() {
  const id = location.hash === '#entwickler' ? 'entwickler' : 'anfahrt';
  for (const s of document.querySelectorAll('[data-tab]')) s.hidden = s.dataset.tab !== id;
  for (const a of document.querySelectorAll('.embed-tabs a')) a.setAttribute('aria-selected', String(a.hash === `#${id}`));
  if (id === 'entwickler' && !map) paintDev();
}
addEventListener('hashchange', tab);
tab();
