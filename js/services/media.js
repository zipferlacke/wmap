/**
 * Was es zu einem Ort über die OSM-Tags hinaus gibt: ein Bild, eine
 * Kurzbeschreibung aus Wikipedia und – bei Tankstellen – aktuelle Preise.
 *
 * Quellen, der Reihe nach:
 *   image              direkter Bildlink in OSM
 *   wikimedia_commons  „File:…“ → Vorschaubild von Commons
 *   wikipedia          „de:Titel“ → Wikipedia-Zusammenfassung mit Bild
 *   wikidata           Q-Nummer → Bild (P18) und deutscher Artikel
 */
import { askServer } from './servers.js';
import { lookupRegion } from '../core/region.js';
import { API, PUBLIC_URL, TANKERKOENIG_KEY } from '../core/config.js';
import { local } from '../data/store.js';
import { distance } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { used } from './usage.js';

const WIDTH = 640;
const filePath = (name) => `${API.commons}/${encodeURIComponent(name.replace(/^File:/i, '').trim())}?width=${WIDTH}`;

/** Kleines Bild direkt aus den Tags (image, wikimedia_commons) – ohne weiteren Abruf; sonst null */
export function thumbOf(tags = {}, width = 160) {
  if (/^https?:\/\/.+\.(jpe?g|png|webp)(\?.*)?$/i.test(tags.image ?? '')) return tags.image;
  const file = [tags.image, tags.wikimedia_commons].find((v) => /^File:/i.test(v ?? ''));
  return file ? `${API.commons}/${encodeURIComponent(file.replace(/^File:/i, '').trim())}?width=${width}` : null;
}

/** `name`: Dienst für die Nutzungsstatistik (services/usage.js) */
async function json(url, signal, name) {
  used(name);
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

async function wikiSummary(lang, title, signal) {
  const d = await json(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, signal, 'wikipedia');
  return {
    image: d.originalimage?.source && d.thumbnail?.source ? d.thumbnail.source.replace(/\/\d+px-/, `/${WIDTH}px-`) : d.thumbnail?.source ?? null,
    extract: d.extract || null,
    link: d.content_urls?.desktop?.page ?? null,
  };
}

/** → { image, extract, link } – Felder fehlen, wenn es nichts gibt. */
export async function placeMedia(tags = {}, { signal } = {}) {
  const out = { image: null, extract: null, link: null };

  if (/^https?:\/\/.+\.(jpe?g|png|webp)(\?.*)?$/i.test(tags.image ?? '')) out.image = tags.image;
  else if (/^File:/i.test(tags.image ?? '')) out.image = filePath(tags.image);
  if (!out.image && /^File:/i.test(tags.wikimedia_commons ?? '')) out.image = filePath(tags.wikimedia_commons);

  try {
    let wp = tags.wikipedia?.match(/^([a-z]{2,3}):(.+)$/);
    let entity = null;
    if (tags.wikidata && (!wp || !out.image)) {
      const d = await json(`${API.wikidata}/${tags.wikidata}.json`, signal, 'wikidata');
      entity = d.entities?.[tags.wikidata];
      const p18 = entity?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (!out.image && p18) out.image = filePath(p18);
      const de = entity?.sitelinks?.dewiki?.title;
      if (de) wp = [null, 'de', de];
    }
    if (wp) {
      const s = await wikiSummary(wp[1], wp[2], signal);
      out.extract = s.extract;
      out.link = s.link;
      out.image ??= s.image;
    }
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    /* Bild und Text sind Zugabe */
  }
  return out;
}

/* ── Spritpreise ──────────────────────────────────────────────────────────── */

export const fuelKey = () => local.get('wmap.tankerkoenig', '') || TANKERKOENIG_KEY;

/**
 * Preise der Tankstelle an diesem Punkt oder null (nichts gemeldet, kein Schlüssel):
 *   { p95 | e5 | e10 | regular | premium | diesel, open, source, currency, at (Sekunden) }   p95: Super, Ethanolanteil nicht genannt
 *   Deutschland  Tankerkönig (Markttransparenzstelle), mit Schlüssel
 *   Frankreich   prix-carburants.gouv.fr, offen, alle Tankstellen; `open` null (nicht gemeldet)
 *   Österreich   E-Control Spritpreisrechner, offen, nennt nur die fünf billigsten je Sorte in der Gegend
 *   Slowenien    goriva.si, offen, alle Tankstellen
 *   Spanien, Italien, Mexiko, Island   gesammelt auf dem WMap-Server (bEnd/fuel.php), offen, alle Tankstellen
 */
export async function fuelPrices(point, { signal } = {}) {
  const country = (await lookupRegion(point))?.country ?? 'de';
  return { de: tankerkoenig, fr: france, at: austria, si: slovenia, es: collected, it: collected, mx: collected, is: collected }[country]?.(point, signal) ?? null;
}

// Die OSM-Tankstelle und die gemeldete liegen selten exakt übereinander
const FUEL_M = 150;

async function tankerkoenig([lon, lat], signal) {
  const key = fuelKey();
  if (!key) return null;
  const u = new URL(API.tankerkoenig);
  Object.entries({ lat, lng: lon, rad: 1, sort: 'dist', type: 'all', apikey: key })
    .forEach(([k, v]) => u.searchParams.set(k, String(v)));
  const d = await json(u, signal, 'tankerkoenig');
  if (!d.ok) throw new Error(d.message || t('services.media.fuel_no_answer'));
  const s = (d.stations ?? []).find((x) => distance([lon, lat], [x.lng, x.lat]) < FUEL_M);
  return s ? { e5: s.e5, e10: s.e10, diesel: s.diesel, open: s.isOpen, source: 'MTS-K, Tankerkönig' } : null;
}

async function ask(name, path, signal) {
  const res = await askServer(name, path, { signal });
  if (!res.ok) throw new Error(t('services.media.fuel_no_answer'));
  return res.json();
}

async function france([lon, lat], signal) {
  const q = new URLSearchParams({ where: `within_distance(geom, geom'POINT(${lon.toFixed(5)} ${lat.toFixed(5)})', ${FUEL_M}m)`, limit: '5', select: 'geom,gazole_prix,sp95_prix,sp98_prix,e10_prix' });
  const d = await ask('fuel_fr', `api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?${q}`, signal);
  const [s] = (d.results ?? []).filter((x) => x.geom).sort((a, b) => distance([lon, lat], [a.geom.lon, a.geom.lat]) - distance([lon, lat], [b.geom.lon, b.geom.lat]));
  return s && (s.gazole_prix || s.e10_prix || s.sp95_prix || s.sp98_prix)
    ? { e5: s.sp95_prix ?? s.sp98_prix, e10: s.e10_prix, diesel: s.gazole_prix, open: null, source: 'prix-carburants.gouv.fr' } : null;
}

async function austria([lon, lat], signal) {
  const find = async (type) => (await ask('fuel_at', `sprit/1.0/search/gas-stations/by-address?${new URLSearchParams({ latitude: lat.toFixed(5), longitude: lon.toFixed(5), fuelType: type, includeClosed: 'true' })}`, signal))
    .find((x) => distance([lon, lat], [x.location.longitude, x.location.latitude]) < FUEL_M);
  const [die, sup] = await Promise.all([find('DIE'), find('SUP')]);
  const price = (s, type) => s?.prices?.find((p) => p.fuelType === type)?.amount ?? null;
  const diesel = price(die, 'DIE'), e10 = price(sup, 'SUP');
  return diesel || e10 ? { e5: null, e10, diesel, open: (die ?? sup).open, source: 'E-Control Spritpreisrechner' } : null;
}

async function slovenia([lon, lat], signal) {
  const d = await ask('fuel_si', `api/v1/search/?${new URLSearchParams({ position: `${lat.toFixed(5)},${lon.toFixed(5)}`, radius: '500', format: 'json' })}`, signal);
  const [s] = (d.results ?? []).map((x) => ({ ...x, d: distance([lon, lat], [x.lng, x.lat]) })).filter((x) => x.d < FUEL_M).sort((a, b) => a.d - b.d);
  const p95 = s?.prices?.['95'], diesel = s?.prices?.dizel;
  return p95 || diesel ? { p95, diesel, open: null, source: 'goriva.si' } : null;
}

const web = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost';
const FUEL_URL = web ? new URL('bEnd/fuel.php', location.href.replace(/[^/]*$/, '')).href : `${PUBLIC_URL}bEnd/fuel.php`;
async function collected([lon, lat], signal) {
  for (let again = true; ; again = false) {
    const d = await json(`${FUEL_URL}?${new URLSearchParams({ lat: lat.toFixed(5), lon: lon.toFixed(5) })}`, signal, 'fuel');
    if (d.price) return { ...d.price, open: null, source: d.source[0] };
    if (!d.pending || !again) return null;
    // Der Server holt die Liste dieses Landes gerade zum ersten Mal
    await new Promise((ok) => { setTimeout(ok, 12000); });
    if (signal?.aborted) return null;
  }
}
