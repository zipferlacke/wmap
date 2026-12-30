/** Ersatz für das, was die Karten-Dateien aus der App brauchen (tools/embed/build.sh setzt ihn ein) */
import de from '../../appdata/lang/de_DE.json';
import en from '../../appdata/lang/en_GB.json';

const german = /^de/i.test(document.documentElement.lang || navigator.language);
const own = { satellite: ['Satellit', 'Satellite'], buildings: ['3D-Gebäude', '3D buildings'], relief: ['Relief', 'Relief'], trails: ['Wanderwege', 'Hiking trails'] };
const find = (o, key) => key.split('.').reduce((x, k) => x?.[k], o);
const texts = german ? de : en;
export const t = (key, vars = {}) => {
  if (own[key]) return own[key][german ? 0 : 1];
  const s = find(texts, key);
  return typeof s === 'string' ? s.replace(/\{(\w+)\}/g, (all, k) => vars[k] ?? all) : key;
};
export const words = () => [];
export const locale = german ? 'de-DE' : 'en-GB';
export const theme = { dark: false, route: '#1a73e8' };
export const local = { get: (k, or = null) => or, set: () => true };
export const ask = async () => null, toast = () => {};
export const geo = {}, geolocationApi = {};
export const smoothGeolocation = () => {}, enhanceDot = () => {}, tiltGestures = () => {}, mountBuildings = () => null;
export const imperial = () => false;
export const feature = () => {}, served = () => {};
export const POI_ICON = null, addPoiIcon = () => false;
export const byId = () => null, CATEGORIES = [];
