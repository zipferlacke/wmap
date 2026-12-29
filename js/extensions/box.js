/**
 * Der Kasten, in dem eine Erweiterung läuft: ein iframe mit eigener, leerer Herkunft (sandbox="allow-scripts",
 * ohne allow-same-origin). Darin gibt es keine Daten von WMap, keine Anmeldung, keinen Speicher – und kein
 * Internet außer den Adressen, die in der Beschreibungsdatei stehen (Content-Security-Policy). Der Kasten kann
 * nur über den Boten (MessagePort) um etwas bitten; was erlaubt ist, entscheidet js/extensions/api.js.
 *
 *   const box = await openBox({ code, hosts, mode: 'map' | 'tab', info, words, parent, onCall, onFail });
 *   box.event('move', {…}); box.close();
 *
 * Drei Dinge halten zusammen dicht (test/extensions.py versucht, sie zu umgehen):
 *   1. Regeln im Kasten: Bilder, Abrufe, Schriften nur von den erlaubten Adressen; eval, Formulare, Rahmen gar nicht
 *   2. Regel in der WMap-Seite: `frame-src 'none'` – sonst könnte der Kasten sich selbst auf eine fremde Adresse
 *      schicken und Daten daran hängen
 *   3. Der Anlasser (boot) nimmt weg, was die Regeln nicht kennen – WebRTC, die Brücken der Handy- und Rechner-App –,
 *      bevor die Erweiterung läuft. Klappt das nicht, startet sie nicht.
 */

import { theme } from '../core/theme.js';

/** Läuft im Kasten, als Text eingesetzt: darf nichts von außen benutzen. */
function boot() {
  const wmapWindow = parent;
  addEventListener('message', async function first(e) {
    if (e.source !== wmapWindow || !e.ports[0]) return;
    removeEventListener('message', first);
    e.stopImmediatePropagation();
    const port = e.ports[0];
    const { code, mode, info, words, vars, dark, hosts } = e.data;
    const risky = () => Object.getOwnPropertyNames(self).filter((k) => /RTC|^__TAURI|^__WRY|^WMap|^ipc$/i.test(k));
    for (const k of risky()) { try { delete self[k]; } catch { /* unten geprüft */ } }
    for (const k of ['chrome', 'webkit']) { try { delete self[k]; } catch { /* unten geprüft */ } }
    if (risky().length || self.chrome?.webview || self.webkit?.messageHandlers) { port.postMessage({ failed: 'unsafe' }); return; }

    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);

    let last = 0;
    const waiting = new Map(), listeners = new Map();
    const call = (what, ...args) => new Promise((ok, no) => {
      waiting.set(++last, [ok, no]);
      try { port.postMessage({ id: last, what, args }); } catch (err) { waiting.delete(last); no(err); }
    });
    const on = (name, fn) => {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    };
    port.onmessage = ({ data }) => {
      if (data.event) {
        for (const fn of listeners.get(data.event) ?? []) { try { fn(data.data); } catch (err) { console.error(err); } }
        return;
      }
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) w?.[1](new Error(data.error)); else w?.[0](data.value);
    };
    let menus = 0;
    const gone = () => { throw new Error(words.no_map); };
    const wmap = Object.freeze({
      ...info,
      toast: (msg) => call('toast', msg),
      showInfo: (o) => call('showInfo', o),
      addMenuItem: (icon, label, fn) => { const key = ++menus; on(`menu-${key}`, fn); return call('addMenuItem', icon, label, key); },
      addLayer: ({ onClick, ...layer }) => { if (onClick) on(`click-${layer.id}`, onClick); return call('addLayer', { ...layer, clicks: !!onClick }); },
      removeLayer: (id) => call('removeLayer', id),
      getView: () => call('getView'),
      onMove: (fn) => { on('move', fn); return call('watchMove'); },
      flyTo: (o) => call('flyTo', o),
      getPosition: () => call('getPosition'),
      storage: Object.freeze({ get: (k) => call('storageGet', k), set: (k, v) => call('storageSet', k, v) }),
      getTours: () => call('getTours'),
      getPlannedTours: () => call('getPlannedTours'),
      getTour: (id) => call('getTour', id),
      renameTour: (id, name) => call('renameTour', id, name),
      hideTour: (id, hidden = true) => call('hideTour', id, hidden),
      deleteTour: (id) => call('deleteTour', id),
      openTour: (id) => call('openTour', id),
      onToursChanged: (fn) => on('tours', fn),
      // Bis WMap 3.3 bekamen Erweiterungen die Karte selbst in die Hand
      get map() { return gone(); },
      get maplibregl() { return gone(); },
      onMapReady: gone,
    });
    addEventListener('securitypolicyviolation', (v) => {
      if (/^https?:/.test(v.blockedURI)) console.warn(`WMap: ${v.blockedURI} – „internet“: ${JSON.stringify(hosts)}`);
    });
    try {
      const mod = await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      if (mode === 'tab') {
        if (!mod.tab) throw new Error(words.no_tab);
        const root = document.createElement('main');
        document.body.append(root);
        const size = () => port.postMessage({ height: Math.ceil(document.documentElement.getBoundingClientRect().height) });
        new ResizeObserver(size).observe(document.documentElement);
        await mod.tab(wmap, root);
        size();
      } else await mod.activate?.(wmap);
      port.postMessage({ ready: true });
    } catch (err) { port.postMessage({ failed: String(err?.message ?? err).slice(0, 300) }); }
  });
}
const BOOT = `(${boot})()`;

/* Aussehen wie WMap, damit ein eigener Reiter ohne CSS schon passt */
const STYLE = `
  :root { font: 1rem/1.4 var(--font, system-ui, sans-serif); color: var(--clr-neutral-900, CanvasText); background: transparent; }
  body { margin: 0; overflow: hidden; }
  main { display: grid; gap: .6rem; padding: .25rem 0 1rem; }
  h2, h3, p { margin: 0; } h2 { font-size: 1.1rem; } h3 { font-size: 1rem; }
  small, .muted { color: var(--muted); font-size: .85rem; }
  button, input, select { font: inherit; font-size: .9rem; color: inherit; padding: .35rem .7rem; border: 1px solid var(--line); border-radius: var(--br-input, 2rem); background: var(--surface-2); }
  button { cursor: pointer; } button.primary { background: var(--route); border-color: var(--route); color: #fff; }
  table { width: 100%; border-collapse: collapse; } th, td { padding: .4rem .25rem; text-align: left; border-bottom: 1px solid var(--line); } th { font-weight: 600; }
  .card { padding: .6rem .8rem; border-radius: var(--br-default, .75rem); background: var(--surface-2); }
`;
const VARS = ['--font', '--route', '--surface', '--surface-2', '--line', '--muted', '--clr-neutral-900', '--br-input', '--br-default'];

const sha = async (s) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
/** Kennung einer Fassung */
export const hashOf = sha;

/** Regeln für den Kasten; `hosts` hat js/extensions/rights.js schon geprüft */
export async function policy(hosts = []) {
  const net = hosts.map((h) => ` https://${h}`).join('');
  return `default-src 'none'; script-src 'sha256-${await sha(BOOT)}' blob:; worker-src 'none'; style-src 'unsafe-inline'; img-src data: blob:${net}; `
    + `media-src data: blob:${net}; font-src data:${net}; connect-src${net || " 'none'"}; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'`;
}

/** Die WMap-Seite selbst: kein Rahmen darf irgendwohin gehen (gilt auch, wenn der Kasten sich selbst wegschickt) */
function guardPage() {
  if (document.head.querySelector('meta[data-ext-guard]')) return;
  const m = document.createElement('meta');
  m.httpEquiv = 'Content-Security-Policy';
  m.content = "frame-src 'none'";
  m.dataset.extGuard = '';
  document.head.append(m);
}

export async function openBox({ code, hosts = [], mode = 'map', info, words, parent = document.body, title = '', onCall, onReady, onFail }) {
  guardPage();
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.className = `ext-box ext-${mode}`;
  frame.title = title;
  if (mode === 'map') frame.hidden = true;
  frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${await policy(hosts)}"><style>${STYLE}</style></head><body><script>${BOOT}</script></body></html>`;
  const { port1, port2 } = new MessageChannel();
  let closed = false;
  const send = (m) => { if (!closed) port1.postMessage(m); };
  port1.onmessage = async ({ data }) => {
    if (closed || !data || typeof data !== 'object') return;
    if (data.ready) { onReady?.(); return; }
    if (data.failed) { onFail?.(String(data.failed)); return; }
    if ('height' in data) { if (mode === 'tab') frame.style.height = `${Math.min(30000, Math.max(80, Number(data.height) || 0))}px`; return; }
    if (typeof data.what !== 'string' || !Array.isArray(data.args)) return;
    try { send({ id: data.id, value: await onCall(data.what, data.args) }); } catch (err) { send({ id: data.id, error: String(err?.message ?? err) }); }
  };
  const css = getComputedStyle(document.documentElement);
  // Nur einmal: Lädt der Kasten je noch einmal, bekommt er nichts mehr
  frame.addEventListener('load', () => {
    frame.contentWindow.postMessage({ code, mode, info, words, hosts, dark: theme.dark,
      vars: Object.fromEntries(VARS.map((k) => [k, css.getPropertyValue(k).trim()]).filter(([, v]) => v)) }, '*', [port2]);
  }, { once: true });
  parent.append(frame);
  return { frame, event: (name, data) => send({ event: name, data }), close() { closed = true; port1.close(); frame.remove(); } };
}
