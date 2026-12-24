/**
 * Speisekarte eines Restaurants – der WMap-Server sucht sie auf dessen Website (bEnd/menu.php, dort steht auch, was zurückkommt).
 *   fetchMenu(tags)        → { kind: 'items' | 'files' | 'page' | 'none', … } oder null (kein Lokal, keine Website)
 *   fileUrl(file)          Adresse einer PDF-Karte über den Server (der Browser darf fremde Dateien nicht lesen)
 */
import { PUBLIC_URL } from '../core/config.js';
import { used } from './usage.js';

const web = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost';
const URL_ = web ? new URL('bEnd/menu.php', location.href.replace(/[^/]*$/, '')).href : `${PUBLIC_URL}bEnd/menu.php`;
const FOOD = new Set(['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'biergarten', 'food_court', 'ice_cream']);
const cache = new Map();

export const isFood = (tags = {}) => FOOD.has(tags.amenity) || ['pastry', 'coffee', 'bakery'].includes(tags.shop) || tags.cuisine !== undefined;

export async function fetchMenu(tags = {}, { signal } = {}) {
  const site = tags.website ?? tags['contact:website'] ?? tags.url, menu = tags['website:menu'] ?? tags['contact:menu'] ?? tags.menu;
  // Bäckereien und Läden: nur, wenn eine Karte eingetragen ist
  if (!isFood(tags) || (!menu && (!site || !FOOD.has(tags.amenity)))) return null;
  const q = new URLSearchParams({ ...(site ? { site } : {}), ...(menu && /^https?:/.test(menu) ? { menu } : {}) }).toString();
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
