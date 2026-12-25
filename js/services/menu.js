/**
 * Speisekarte eines Restaurants – der WMap-Server sucht sie auf dessen Website (bEnd/menu.php, dort steht auch, was zurückkommt).
 *   fetchMenu(tags)        → { kind: 'items' | 'files' | 'page' | 'none', … } oder null (kein Lokal, keine Website)
 *                            Andere Orte mit Website (Geschäfte, Hotels, Museen …): nur { kind: 'none', photos }
 *   fileUrl(file)          Adresse einer PDF-Karte über den Server (der Browser darf fremde Dateien nicht lesen)
 */
import { PUBLIC_URL } from '../core/config.js';
import { used } from './usage.js';

const web = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost';
const URL_ = web ? new URL('bEnd/menu.php', location.href.replace(/[^/]*$/, '')).href : `${PUBLIC_URL}bEnd/menu.php`;
const FOOD = new Set(['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'biergarten', 'food_court', 'ice_cream']);
const cache = new Map();

/** Lokal, zu dem eine Speisekarte gehört */
export const isEatery = (tags = {}) => FOOD.has(tags.amenity);
/** Eingetragener Link zur Speisekarte */
export const menuLink = (tags = {}) => tags['website:menu'] ?? tags['contact:menu'] ?? tags.menu;

export const isFood = (tags = {}) => FOOD.has(tags.amenity) || ['pastry', 'coffee', 'bakery'].includes(tags.shop) || tags.cuisine !== undefined;

// Orte, deren Website Bilder von ihnen selbst zeigt. Behörden, Ärzte, Schulen und Ähnliches bewusst nicht: dort sind es Porträts
const PHOTO_AMENITY = new Set(['theatre', 'cinema', 'arts_centre', 'nightclub', 'events_venue', 'community_centre', 'library', 'marketplace', 'bicycle_rental', 'studio']);
const PHOTO_KEYS = ['shop', 'craft', 'tourism', 'leisure', 'historic'];
/** Kette mit der Startseite des Konzerns: zeigt Werbung, nicht die Filiale */
const chainHome = (tags, site) => {
  if (!tags.brand && !tags['brand:wikidata']) return false;
  try { return /^\/?([a-z]{2}\/?)?$/i.test(new URL(/^https?:/i.test(site) ? site : `https://${site}`).pathname); } catch { return true; }
};
export function hasPhotos(tags = {}) {
  const site = tags.website ?? tags['contact:website'] ?? tags.url;
  return !!site && !chainHome(tags, site) && (isFood(tags) || PHOTO_KEYS.some((k) => tags[k]) || PHOTO_AMENITY.has(tags.amenity));
}

export async function fetchMenu(tags = {}, { signal } = {}) {
  const site = tags.website ?? tags['contact:website'] ?? tags.url, menu = menuLink(tags);
  // Bäckereien und Läden: eine Karte nur, wenn sie eingetragen ist – sonst wie andere Orte nur Bilder
  const food = isFood(tags) && (menu || (site && FOOD.has(tags.amenity)));
  if (!food && (!site || !hasPhotos(tags))) return null;
  const q = new URLSearchParams({ ...(site ? { site } : {}), ...(food ? (menu && /^https?:/.test(menu) ? { menu } : {}) : { only: 'photos' }) }).toString();
  if (!q) return null;
  if (cache.has(q)) return cache.get(q);
  used('menu');
  const res = await fetch(`${URL_}?${q}`, { signal });
  if (!res.ok) return null;
  const d = await res.json();
  if (!d.kind) return null;
  cache.set(q, d);
  return d;
}

export const fileUrl = (f) => `${URL_}?${f.get}`;
