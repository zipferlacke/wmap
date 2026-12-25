/**
 * Freie Fotos von Wikimedia Commons (ohne Schlüssel) – zu einem Ort und entlang eines Wegs.
 *   photosOf(tags, point, { radius })  → { list, own }   own: Fotos des Orts selbst (Kategorie), sonst aus der Umgebung
 *   photosAlong(coords)                → list            verteilt über den Weg
 *   Foto: { id, thumb, full, title, artist, license, licenseUrl, page, dist (m) | null }
 * Name und Lizenz gehören zu jedem Bild dazu – sie stehen in der großen Ansicht (ui/photos.js).
 */
import { cumulative, pointAt } from '../core/geo.js';
import { used } from './usage.js';

const API = 'https://commons.wikimedia.org/w/api.php';
const cache = new Map();

async function query(params, signal) {
  const q = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', origin: '*', prop: 'imageinfo|coordinates', colimit: 'max', iiprop: 'url|extmetadata|mime|size',
    iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|ImageDescription', iiextmetadatalanguage: 'de', iiurlwidth: '640', ...params,
  }).toString();
  if (!cache.has(q)) {
    used('commons');
    const res = await fetch(`${API}?${q}`, { signal });
    if (!res.ok) throw new Error(String(res.status));
    const d = await res.json();
    if (cache.size > 60) cache.clear();
    cache.set(q, (d.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0)).map(photo).filter(Boolean));
  }
  return cache.get(q);
}

const plain = (html) => { const d = new DOMParser().parseFromString(html ?? '', 'text/html'); return d.body.textContent.replace(/\s+/g, ' ').trim(); };

function photo(p) {
  const i = p.imageinfo?.[0], m = i?.extmetadata ?? {};
  // Nur echte Fotos in brauchbarer Größe – auf Commons liegen auch Karten, Wappen und Scans
  if (!i?.thumburl || i.mime !== 'image/jpeg' || Math.min(i.width, i.height) < 500 || i.width / i.height > 3.5) return null;
  if (/\b(map|karte|plan|wappen|logo|scan|diagram|coat of arms|flag|grundriss|urkunde|inschrift)\b/i.test(p.title)) return null;
  return {
    id: p.pageid, thumb: i.thumburl, full: i.responsiveUrls?.['2'] ?? i.thumburl, title: plain(m.ImageDescription?.value).slice(0, 160) || p.title.replace(/^File:|\.\w+$/g, ''),
    artist: plain(m.Artist?.value).slice(0, 80), license: m.LicenseShortName?.value ?? '', licenseUrl: /^https?:/.test(m.LicenseUrl?.value ?? '') ? m.LicenseUrl.value : null,
    page: i.descriptionurl, dist: p.coordinates?.[0]?.dist ?? null,
  };
}

const near = ([lon, lat], radius, limit, signal) => query({
  generator: 'geosearch', ggscoord: `${lat.toFixed(5)}|${lon.toFixed(5)}`, ggsradius: String(Math.max(10, Math.round(radius))), ggsnamespace: '6', ggslimit: String(limit),
}, signal);

export async function photosOf(tags, point, { radius = 100, signal } = {}) {
  const cat = /^Category:/i.test(tags.wikimedia_commons ?? '') ? tags.wikimedia_commons : null;
  if (cat) {
    const list = await query({ generator: 'categorymembers', gcmtitle: cat, gcmtype: 'file', gcmlimit: '20' }, signal);
    if (list.length) return { list: list.slice(0, 12), own: true };
  }
  return { list: (await near(point, radius, 20, signal)).slice(0, 12), own: false };
}

export async function photosAlong(coords, { signal, stops = 5 } = {}) {
  const cum = cumulative(coords), total = cum.at(-1);
  const n = Math.min(stops, Math.max(2, Math.round(total / 2000)));
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => near(pointAt(coords, cum, (total * (i + 0.5)) / n), Math.min(500, total / n / 2), 8, signal).catch((err) => {
    if (err.name === 'AbortError') throw err;
    return [];
  })));
  // Reihum von jeder Stelle eins, damit nicht der erste Ort alles füllt
  const out = new Map();
  for (let k = 0; k < 8 && out.size < 12; k += 1) for (const p of parts) if (p[k] && out.size < 12) out.set(p[k].id, p[k]);
  return [...out.values()];
}
