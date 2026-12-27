/**
 * Orte am Weg mit Bild (Entdecken → ein Wanderweg): Aussichtspunkte, Gipfel, Wasserfälle, Burgen, Hütten und Einkehr
 * nah an der Strecke – als Liste und als runde Bilder auf der Karte.
 *
 *   placesAlong({ box, map, coords, signal })   füllt `box`; mit `signal` verschwinden auch die Bilder der Karte
 *
 * Bilder, der Reihe nach: in OSM eingetragen (Commons, image), Wikipedia/Wikidata, bei Sehenswertem ein Foto von
 * Wikimedia Commons ganz in der Nähe, bei Lokalen und Museen das erste von ihrer Website (services/menu.js). Damit das
 * flott bleibt: kleine Fassungen (250 px, eine Standardgröße von Wikimedia – die liegt dort fertig bereit), geladen erst,
 * wenn die Zeile zu sehen ist, höchstens drei zugleich. Welches Bildformat (WebP, JPEG) kommt, handelt der Browser mit
 * dem Bildserver aus.
 */
import { run } from '../services/overpass.js';
import { placeMedia, thumbOf } from '../services/media.js';
import { fetchMenu, hasPhotos } from '../services/menu.js';
import { photosOf } from '../services/photos.js';
import { describePoi } from './poi-info.js';
import { cumulative, distance, esc, fmtDistance, nearestOnLine, simplifyTo } from '../core/geo.js';
import { t } from '../core/i18n.js';

const NEAR = 150;                       // Meter neben dem Weg
const MAX = 14, THUMB = 250;
const ICON = [
  ['tourism', { viewpoint: 'visibility', museum: 'museum', attraction: 'star', alpine_hut: 'cottage', wilderness_hut: 'cottage', artwork: 'palette' }],
  ['natural', { peak: 'landscape', cave_entrance: 'dark_mode', spring: 'water_drop' }], ['waterway', { waterfall: 'water_drop' }],
  ['historic', { castle: 'castle', ruins: 'castle', monument: 'account_balance', monastery: 'church' }],
  ['amenity', { restaurant: 'restaurant', cafe: 'local_cafe', biergarten: 'sports_bar', pub: 'sports_bar' }],
];
const iconOf = (tags) => { for (const [k, m] of ICON) if (m[tags[k]]) return m[tags[k]]; return 'place'; };
const isFood = (tags) => !!ICON[4][1][tags.amenity];
const small = (url) => url?.replace(/([?&]width=)\d+/, `$1${THUMB}`).replace(/\/\d+px-/, `/${THUMB}px-`) ?? null;

async function find(coords, signal) {
  const line = simplifyTo(coords, 60).map(([x, y]) => `${y.toFixed(5)},${x.toFixed(5)}`).join(',');
  const around = `(around:${NEAR},${line})`;
  const q = `[out:json][timeout:20];(${ICON.map(([k, m]) => `nwr["name"]["${k}"~"^(${Object.keys(m).join('|')})$"]${around};`).join('')});out tags center 150;`;
  const cum = cumulative(coords), seen = new Set();
  const list = (await run(q, signal, { background: true, feature: 'places' })).map((e) => {
    const point = e.center ? [e.center.lon, e.center.lat] : [e.lon, e.lat];
    return { tags: e.tags ?? {}, point, along: nearestOnLine(coords, cum, point).along };
  }).filter((x) => x.point.every(Number.isFinite) && !seen.has(x.tags.name) && seen.add(x.tags.name));
  // Zuerst, was wahrscheinlich ein Bild hat; Sehenswertes vor Einkehr – und über den Weg verteilt
  const rank = ({ tags }) => (thumbOf(tags) ? 4 : 0) + (tags.wikidata || tags.wikipedia ? 3 : 0) + (isFood(tags) ? 0 : 1) + (hasPhotos(tags) ? 1 : 0);
  const total = cum.at(-1) || 1, per = new Map();
  return list.sort((a, b) => rank(b) - rank(a)).filter((x) => { const k = Math.floor((x.along / total) * 7); per.set(k, (per.get(k) ?? 0) + 1); return per.get(k) <= 3; })
    .slice(0, MAX).sort((a, b) => a.along - b.along);
}

/** Seite mit Urheber und Lizenz zu einem Bild von Commons – aus der Bildadresse */
function commonsPage(url) {
  const name = url.match(/Special:FilePath\/([^?]+)/)?.[1] ?? url.match(/\/thumb\/\w\/\w\w\/([^/]+)\//)?.[1];
  return name ? `https://commons.wikimedia.org/wiki/File:${name}` : null;
}

/** → { src, page (Quelle), referrer? } oder null */
async function picture({ tags, point }, signal) {
  const own = thumbOf(tags, THUMB);
  if (own) return { src: own, page: commonsPage(own) ?? tags.image };
  if (tags.wikidata || tags.wikipedia) {
    const m = await placeMedia(tags, { signal });
    if (m.image) return { src: small(m.image), page: commonsPage(m.image) ?? m.link };
  }
  if (hasPhotos(tags)) {
    const m = await fetchMenu(tags, { signal });
    // Fotos einer Website kommen von dort, mit Herkunft (ui/photos.js sitePhotos)
    if (m?.photos?.length) return { src: m.photos[0], referrer: 'origin', page: describePoi(tags).website };
  }
  if (isFood(tags)) return null;
  const { list } = await photosOf(tags, point, { radius: 60, signal });
  return list[0] ? { src: small(list[0].thumb), page: list[0].page } : null;
}

export async function placesAlong({ box, map, coords, signal }) {
  const list = await find(coords, signal);
  if (signal.aborted || !list.length || !box.isConnected) return;
  box.innerHTML = `<h3 class="plan-h"><span class="msr">photo_camera</span> ${t('entdecken.places.title')}</h3>${list.map((x, i) => `
    <button type="button" class="place-row" data-place-at="${i}"><span class="place-pic"><span class="msr">${iconOf(x.tags)}</span></span>
      <span><strong>${esc(x.tags.name)}</strong><small>${esc(describePoi(x.tags, { name: x.tags.name, point: x.point }).type ?? '')}</small></span>
      <small>${t('entdecken.places.at', { km: fmtDistance(x.along) })}</small></button>`).join('')}
    <p class="photo-source">${t('entdecken.places.source')}</p>`;
  const markers = new Map();
  const clean = () => { for (const m of markers.values()) m.remove(); markers.clear(); seen.disconnect(); gone.disconnect(); };
  signal.addEventListener('abort', clean, { once: true });
  // Zurück zur Liste: Bilder auch von der Karte
  const gone = new MutationObserver(() => { if (!box.isConnected) clean(); });
  gone.observe(box.parentElement, { childList: true });
  box.addEventListener('click', (e) => {
    const source = e.target.closest('[data-source]')?.dataset.source;
    if (source) { open(source, '_blank', 'noopener'); return; }
    const x = list[e.target.closest('[data-place-at]')?.dataset.placeAt];
    if (x) map.flyTo({ center: x.point, zoom: Math.max(map.getZoom(), 14.5), duration: 700 });
  });

  let busy = 0;
  const queue = [];
  const next = () => {
    while (busy < 3 && queue.length && !signal.aborted) {
      const i = queue.shift(), x = list[i], slot = box.querySelector(`[data-place-at="${i}"] .place-pic`);
      busy += 1;
      picture(x, signal).then((p) => p && new Promise((done) => {
        const img = Object.assign(new Image(THUMB, THUMB), { alt: '', decoding: 'async', referrerPolicy: p.referrer ?? 'no-referrer' });
        img.onerror = done;
        img.onload = () => {
          done();
          // Von Websites kommen auch Symbole und Banner mit
          if (signal.aborted || !box.isConnected || Math.min(img.naturalWidth, img.naturalHeight) < 100 || img.naturalWidth / img.naturalHeight > 3.5) return;
          slot.replaceChildren(img);
          if (p.page) { slot.dataset.source = p.page; slot.title = new URL(p.page).hostname; }
          // Auf der Karte nicht übereinander: nur, wenn das nächste Bild weit genug weg ist
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'place-dot';
          el.title = x.tags.name;
          el.append(Object.assign(new Image(), { src: p.src, alt: '', referrerPolicy: img.referrerPolicy }));
          el.addEventListener('click', (e) => { e.stopPropagation(); box.querySelector(`[data-place-at="${i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
          const len = list.at(-1).along - list[0].along;
          if ([...markers.keys()].every((k) => distance(list[k].point, x.point) > Math.max(150, len / 14))) markers.set(i, new maplibregl.Marker({ element: el }).setLngLat(x.point).addTo(map));
        };
        img.src = p.src;
      })).catch(() => {}).finally(() => { busy -= 1; next(); });
    }
  };
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { seen.unobserve(e.target); queue.push(Number(e.target.dataset.placeAt)); }
    next();
  }, { rootMargin: '300px' });
  box.querySelectorAll('[data-place-at]').forEach((el) => seen.observe(el));
}
