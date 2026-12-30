/**
 * Themes: Farben, Ecken, Abstände und Schrift der Oberfläche, je für hell und dunkel. Ein Theme ist reine
 * Beschreibung, kein Programmcode und kein CSS:
 *
 *   { id, name, by,
 *     light: { accent, bg, field, text, route }, dark: { … },     Farben als #rrggbb
 *     corners: 'round' | 'medium' | 'square', space: 'normal' | 'compact', font: 'system' | 'rounded' | 'serif' }
 *
 * Alles von außen (Link, Datei, Katalog, Abgleich) geht durch cleanLook(): Was nicht genau so aussieht, fällt auf den
 * Standard zurück. Ein fremdes Theme kann also höchstens hässlich sein. Unlesbar auch nicht: Reicht der Kontrast nicht,
 * rückt paintLook() Schrift und Hauptfarbe nach.
 *
 * Gesetzt werden die Variablen von css/app/base.css und wuefl-libs am <html> (core/theme.js, jede Seite). Aktives
 * Theme: wmap.look (fehlt beim Standard), eigene: wmap.looks.
 */
export const COLORS = ['accent', 'bg', 'field', 'text', 'route'];
export const CORNERS = { round: [1, '999px', '12px'], medium: [0.6, '.6rem', '8px'], square: [0.2, '.2rem', '3px'] };
export const SPACES = ['normal', 'compact'];
export const FONTS = { system: '', rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", "Quicksand", system-ui, sans-serif', serif: 'ui-serif, "Noto Serif", Georgia, serif' };
const STANDARD = {
  light: { accent: '#1a73e8', bg: '#f9f9f9', field: '#f0f0f0', text: '#1a1a1a', route: '#1a73e8' },
  dark: { accent: '#1a73e8', bg: '#121212', field: '#1a1a1a', text: '#e6e6e6', route: '#1a73e8' },
};
const look = (id, light, dark, more = {}) => ({ id, name: '', by: '', light, dark, corners: 'round', space: 'normal', font: 'system', ...more });
const c = (accent, bg, field, text, route = accent) => ({ accent, bg, field, text, route });
/** Mitgeliefert; Namen: plugins.look.names.<id> */
export const LOOKS = [
  look('standard', STANDARD.light, STANDARD.dark),
  look('forest', c('#2f7d4f', '#f4f8f3', '#e4eee3', '#1d3326', '#d9480f'), c('#3f9a63', '#141c17', '#1f2a23', '#dfe9e1', '#ff8c42')),
  look('night_train', c('#b35c00', '#fbf7f0', '#f1e8d9', '#2b2230', '#5b3fd1'), c('#c2690a', '#161a28', '#232940', '#ece6da', '#f2a33a'), { corners: 'medium' }),
  look('contrast', c('#0033cc', '#ffffff', '#e8e8e8', '#000000', '#c2004b'), c('#2f6bff', '#000000', '#1f1f1f', '#ffffff', '#ffd400'), { corners: 'medium' }),
];

/* ── Farben rechnen ───────────────────────────────────────────────────────── */

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (v) => `#${v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, share) => { const [x, y] = [rgb(a), rgb(b)]; return hexOf(x.map((v, i) => v + (y[i] - v) * share)); };
const light = (hex) => { const [r, g, b] = rgb(hex).map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** `color` Richtung `to` rücken, bis der Kontrast zu allen `on` reicht */
function readable(color, to, on, min) {
  for (let i = 0; i <= 20; i += 1) { const v = mix(color, to, i / 20); if (on.every((o) => contrast(v, o) >= min)) return v; }
  return to;
}
/** Farben, wie sie wirklich gezeigt werden → { …, fixed: [was nachgerückt ist] } */
export function shownColors(set) {
  const { bg } = set, dark = contrast(bg, '#ffffff') > contrast(bg, '#000000');
  const ink = dark ? '#ffffff' : '#000000';
  // Felder dürfen sich vom Hintergrund nicht so weit entfernen, dass keine Schrift mehr auf beide passt
  let { field } = set;
  for (let i = 1; contrast(ink, field) < 4.5 && i <= 20; i += 1) field = mix(set.field, bg, i / 20);
  const text = readable(set.text, ink, [bg, field], 4.5);
  // Auf der Hauptfarbe steht weiße Schrift
  const accent = readable(set.accent, '#000000', ['#ffffff'], 3);
  const out = { accent, bg, field, text, route: set.route };
  return { ...out, fixed: COLORS.filter((k) => out[k] !== set[k]) };
}

/* ── Prüfen ───────────────────────────────────────────────────────────────── */

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const plain = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
/** Beliebiges Objekt → Theme (oder null, wenn gar keine Farbe darin steht) */
export function cleanLook(o) {
  if (!o || typeof o !== 'object' || ![o.light, o.dark].some((s) => COLORS.some((k) => isHex(s?.[k])))) return null;
  const set = (s, base) => Object.fromEntries(COLORS.map((k) => [k, isHex(s?.[k]) ? s[k].toLowerCase() : base[k]]));
  return {
    id: /^[\w-]{1,40}$/.test(o.id ?? '') ? o.id : newLookId(), name: plain(o.name, 60), by: plain(o.by, 60),
    light: set(o.light, STANDARD.light), dark: set(o.dark, STANDARD.dark),
    corners: Object.hasOwn(CORNERS, o.corners) ? o.corners : 'round', space: SPACES.includes(o.space) ? o.space : 'normal', font: Object.hasOwn(FONTS, o.font) ? o.font : 'system',
  };
}
export const newLookId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/* ── Merken ───────────────────────────────────────────────────────────────── */

const KEY = 'wmap.look', OWN = 'wmap.looks';
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
export const currentLook = () => { const l = cleanLook(read(KEY)); return l && l.id !== 'standard' ? l : null; };
export const isLookKey = (key) => key === KEY;
/** Speichern über data/store.js (local), damit Abgleich und Service Worker es mitbekommen */
export function lookStore(local) {
  return {
    active: () => currentLook()?.id ?? 'standard',
    use(l) { if (!l || l.id === 'standard') local.set(KEY, null); else local.set(KEY, cleanLook(l)); dispatchEvent(new Event('wmap:look')); },
    own: () => (Array.isArray(read(OWN)) ? read(OWN).map(cleanLook).filter(Boolean) : []),
    put(l) { local.set(OWN, [...this.own().filter((x) => x.id !== l.id), cleanLook(l)]); if (this.active() === l.id) this.use(l); },
    remove(id) { local.set(OWN, this.own().filter((x) => x.id !== id)); if (this.active() === id) this.use(null); },
  };
}

/* ── Zeigen ───────────────────────────────────────────────────────────────── */

/** Variablen eines Themes. null: Standard, dann gelten die Werte aus dem CSS */
export function lookVars(l, dark) {
  if (!l || l.id === 'standard') return {};
  const s = shownColors(dark ? l.dark : l.light);
  const [round, pill, ctrl] = CORNERS[l.corners];
  const step = (share) => mix(s.bg, s.text, share);
  return {
    '--route': s.accent, '--route-dark': mix(s.accent, '#000000', 0.2), '--clr-primary': s.accent,
    '--clr-neutral-50': s.bg, '--clr-neutral-100': s.field, '--clr-neutral-200': step(0.17), '--clr-neutral-300': step(0.28), '--clr-neutral-400': step(0.42),
    '--clr-neutral-500': step(0.55), '--clr-neutral-600': readable(step(0.68), s.text, [s.bg, s.field], 4), '--clr-neutral-700': step(0.8), '--clr-neutral-800': step(0.9), '--clr-neutral-900': s.text,
    '--round': String(round), '--pill': pill, '--br-default': `${round}rem`, '--br-input': pill, '--ctrl-radius': ctrl,
    ...(l.space === 'compact' ? { '--gap': '.35rem', '--input-height': '2rem', '--ctrl-size': '36px' } : {}),
    ...(FONTS[l.font] ? { '--font': FONTS[l.font] } : {}),
  };
}
const NAMES = Object.keys(lookVars({ ...LOOKS[1], space: 'compact', font: 'serif' }, false));
export function paintLook(l, dark, el = document.documentElement) {
  const vars = lookVars(l, dark);
  for (const k of NAMES) if (vars[k] === undefined) el.style.removeProperty(k); else el.style.setProperty(k, vars[k]);
}
/** Farbe der Route auf der Karte */
export const routeColor = (l, dark) => (dark ? l?.dark : l?.light)?.route ?? '#1a73e8';
