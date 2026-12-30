/**
 * Hell oder dunkel: wie das System (Standard) oder fest gewählt in den
 * Einstellungen → Darstellung. Gilt für die Oberfläche (wuefl-libs rechnet
 * alle Farben mit light-dark() aus `color-scheme`) und für die Karte
 * (map/map.js färbt den Kartenstil um).
 *
 * Dazu das gewählte Theme (core/look.js): Es setzt seine Farben für den jeweiligen Modus.
 *
 *   <html class="dark">       wenn gerade dunkel – für das, was light-dark()
 *                             nicht kann (z. B. MapLibre-Symbole umkehren)
 *   Ereignis „wmap:theme“     { dark } – bei jedem Wechsel, auch wenn das
 *                             System umschaltet oder ein anderer Tab wählt
 *   Ereignis „wmap:look“      jemand hat ein anderes Theme gewählt; danach „wmap:look-painted“
 */
// Weblinks in der App über WMap öffnen (jede Seite lädt theme.js)
import './links.js';
import { currentLook, paintLook, routeColor, isLookKey } from './look.js';

// Zurück von der OSM-Anmeldung (ohne Popup): auf dieser Seite einlösen
try { if (localStorage.getItem('wmap.osm.return')) import('../osm/login-return.js'); } catch { /* gesperrt */ }

const KEY = 'wmap.theme';
const system = matchMedia('(prefers-color-scheme: dark)');
let last = null;
/** Autobildschirm: Tag/Nacht bestimmt das Auto (car/car.js) – nicht gespeichert */
let forced = null;
/** Theme, das gerade nur ausprobiert wird (pages/plugin-look.js) – undefined: das gewählte */
let trial;

export const theme = {
  /** 'system' | 'light' | 'dark' */
  get() {
    try { return localStorage.getItem(KEY) || 'system'; } catch { return 'system'; }
  },
  set(value) {
    try {
      if (value === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, value);
    } catch { /* gesperrt – gilt dann nur bis zum Neuladen */ }
    apply(value);
  },
  get dark() { return last ?? isDark(this.get()); },
  /** Farbe der Route auf der Karte */
  get route() { return routeColor(look(), this.dark); },
  /** Theme nur auf dieser Seite zeigen, ohne es zu wählen; undefined = wieder das gewählte */
  tryLook(l) { trial = l; apply(); },
  /** Nur für diese Seite hell (false) oder dunkel (true), null = wieder wie gewählt */
  force(dark) {
    forced = dark === null ? null : dark ? 'dark' : 'light';
    apply();
  },
};

const look = () => (trial === undefined ? currentLook() : trial);

function isDark(choice) {
  return choice === 'dark' || (choice === 'system' && system.matches);
}

function apply(choice = forced ?? theme.get()) {
  const root = document.documentElement;
  root.style.colorScheme = choice === 'system' ? '' : choice;
  const dark = isDark(choice);
  root.classList.toggle('dark', dark);
  const l = look();
  paintLook(l, dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? l?.dark.bg ?? '#1b1e23' : l?.light.accent ?? '#1a73e8');
  if (dark === last) return;
  const first = last === null;
  last = dark;
  if (!first) dispatchEvent(new CustomEvent('wmap:theme', { detail: { dark } }));
}

/*
 * Android-App: Das WebView reicht bis unter Status- und Gestenleiste, meldet
 * aber kein env(safe-area-inset-*). Die Maße kommen aus der MainActivity
 * (tools/android/MainActivity.kt) und setzen --safe-top/--safe-bottom –
 * sonst lägen eingeklappte Sheets unter der Gestenleiste.
 */
function applyInsets(i) {
  if (!i) return;
  const root = document.documentElement.style;
  root.setProperty('--safe-top', `max(env(safe-area-inset-top, 0px), ${i.top}px)`);
  root.setProperty('--safe-bottom', `max(env(safe-area-inset-bottom, 0px), ${i.bottom}px)`);
  // Was aus Maßen rechnet (Karte, Kartenknöpfe unter der Suche), soll es mitbekommen
  requestAnimationFrame(() => dispatchEvent(new Event('resize')));
}
if (window.WMapAndroid?.insets) {
  try { applyInsets(JSON.parse(window.WMapAndroid.insets())); } catch { /* ältere App ohne Ränder */ }
  window.wmapInsets = applyInsets;
}

// Android-App: Touren, Lesezeichen und Ziele mit der Karte im Auto teilen (data/car-share.js)
if (typeof window.WMapAndroid?.shareGet === 'function') import('../data/car-share.js').catch(() => { /* geht auch ohne */ });

system.addEventListener('change', () => apply());
const lookChanged = () => { apply(); dispatchEvent(new Event('wmap:look-painted')); };
addEventListener('wmap:look', lookChanged);
addEventListener('storage', (e) => { if (e.key === KEY && !forced) apply(); if (isLookKey(e.key)) lookChanged(); });
apply();

// App: Kam eine GPX-Datei über „Öffnen mit“, „Teilen“ oder Doppelklick? Dann
// zur Seite zum Öffnen (pages/import.js holt sie beim Plugin „folder“ ab).
// Mit einem Shortcut gestartet (lange aufs App-Symbol, Rechtsklick im Menü)?
// Dann zu dessen Seite (`go`, z. B. index.html?action=route).
// Nicht in der eingepackten Kopie, die gleich zur Webversion wechselt (tauri-start.js).
if (window.__TAURI__?.core && !window.__wmapStarting && !/\/import\.html$/.test(location.pathname)) {
  window.__TAURI__.core.invoke('plugin:folder|opened', { peek: true })
    .then((r) => {
      if (r?.count) location.assign('./import.html');
      else if (r?.go) location.assign(new URL(r.go, location.href));
    })
    .catch(() => { /* ältere App ohne „opened“ */ });
}
// App: mit einem Link gestartet (geo:, geteilte Tour)? Am Handy kommt das Umschalten der App beim Start nicht
// an (die erste Seite lädt da noch) – darum hier abholen (src-tauri/src/lib.rs pending_link, einmal je Start).
if (window.__TAURI__?.core && !window.__wmapStarting) {
  window.__TAURI__.core.invoke('pending_link')
    .then((rel) => {
      const to = rel ? new URL(rel, location.href) : null;
      if (to && to.href !== location.href) location.replace(to);
    })
    .catch(() => { /* ältere App ohne „pending_link“ */ });
}
