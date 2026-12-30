/**
 * Service Worker – der einzige: WMap läuft auch ohne Netz weiter, und genau eine Version. Dazu der Abgleich mit Ordner
 * und Health Connect (js/sw/sync.js). Angemeldet als Modul von js/data/offline.js.
 *
 *   App (eigene Dateien, libs/)      erst Speicher, sonst Netz – je Fassung ein Cache „wmap-app-<Version>-<Hashwert>“
 *   appdata/messages.json            erst Netz (sagt, ob es Neues gibt), ohne
 *                                    Netz der Cache mit „X-WMap-Offline: 1“
 *   news/                            ebenso: Neuerungen, auch die einer Version, die noch nicht geladen ist. Die der
 *                                    laufenden liegen für unterwegs bereit (keepNews)
 *   Kacheln, Schriften, Symbole      erst Cache, sonst Netz – die Adressen
 *                                    enthalten die Version, ändern sich also nie
 *   Suche, Routing, Overpass, bEnd/  nur Netz
 *
 * Update – alles hier, ohne neuen Service Worker:
 *
 *   1. appdata/sw-files.json auf dem Server nennt Version und Hashwert (`build`) der neuesten Fassung
 *      (appdata/version.py). Nachgesehen wird beim Öffnen einer Seite und bei „Aktualisieren“ (update)
 *   2. Hashwert wie bei der laufenden Fassung: nichts zu tun
 *   3. sonst alle Dateien in einen neuen Speicher; was gleich blieb, kommt aus dem alten, der Rest vom Server (download)
 *   4. jede Datei gegen ihren Hashwert. Passt eine nicht (Upload noch nicht fertig): Es bleibt bei der alten
 *   5. passt alles, liegt die neue bereit (`next`). „Aktualisieren“ (js/ui/news.js) schaltet um (apply) und lädt die
 *      Seite neu – oder der nächste Start, wenn vorher alle WMap-Tabs zu waren
 *
 * Welche Fassung läuft und welche bereitliegt, steht im Cache „wmap-state“. Diese Datei selbst ändert sich nur, wenn
 * sich am Service Worker oder am Abgleich etwas ändert – dann tauscht sie der Browser von sich aus aus.
 * In einer App, die älter ist als „appVersion“ der neuesten Version (messages.json), kommt die neue Fassung nicht
 * (appTooOld).
 *
 * Teilen-Menü am Handy (manifest share_target): die GPX-Dateien kommen per
 * POST an import.html – hier in den Cache „wmap-share“, dann weiter zu
 * import.html?shared (js/pages/import.js holt sie dort ab).
 *
 * Auf localhost (Entwicklung) erst Netz, sonst Cache – Änderungen sind sofort
 * zu sehen. Cache first testen: über 127.0.0.1 statt localhost öffnen.
 *
 * Offline-Gebiete (offline.html) liegen je in einem Cache „wmap-area-…“ und
 * bleiben, bis man sie löscht. Die Kacheln von OpenFreeMap stehen dort ohne
 * die Version im Pfad (planet/<Version>/ → planet/offline/) – OpenFreeMap
 * baut die Karte wöchentlich neu, das Gebiet passt so trotzdem weiter.
 *
 * Vor einer Navigation lädt die Seite die Kacheln entlang der Route vor
 * (Nachricht „prefetch“), damit Funklöcher unterwegs nicht auffallen. Jede
 * Navigation bekommt einen eigenen Cache „wmap-nav-<Zeit>“:
 *   - nach 10 Tagen wird er gelöscht
 *   - reicht der Platz nicht, weicht zuerst die älteste Navigation
 */
// Prüfsumme über diese Datei und alles, was sie einbindet (appdata/version.py). Sie muss sich hier ändern, sobald sich
// etwas davon ändert: Ist nur eine eingebundene Datei neu, startet Chromium den neuen Service Worker nicht
// („ServiceWorker cannot be started“)
// Stand: b74d89a6d5
import './js/sw/sync.js';
import { fetchInTurn, isSlow } from './js/sw/tile-queue.js';

const APP_PREFIX = 'wmap-app-';
const STATE = 'wmap-state';
const LIST = 'appdata/sw-files.json';
const SHARE = 'wmap-share';
const STREET = 'wmap-street';     // Street View: Mauern, Dächer, Bäume je Feld (map/street-shops.js)
const DEV = self.location.hostname === 'localhost';
const TILES = 'wmap-tiles-v1';
const MAX_TILES = 8000;
const NAV = 'wmap-nav-';
const NAV_MAX_AGE = 10 * 24 * 3600 * 1000;
const AREA = 'wmap-area-';
// Grob je Kachel samt Cache-Verwaltung – nur um vorher Platz zu schaffen
const TILE_BYTES = 60 * 1024;
// Kacheln am Browser-Cache vorbei holen: Sie liegen hier in eigenen Caches – über den HTTP-Cache lagen sie sonst
// ein zweites Mal auf dem Gerät (am Rechner gemessen: 263 MB zusätzlich)
const NO_STORE = { cache: 'no-store' };

const TILE_HOSTS = ['tiles.openfreemap.org', 'tiles.mapterhorn.com'];

/* ── Fassungen ────────────────────────────────────────────────────────────── */

const cacheOf = (v) => `${APP_PREFIX}${v.version}-${v.build}`;
const same = (a, b) => !!a && !!b && a.build === b.build && a.version === b.version;

let known = null;
/** { active, next } – je { version, build } oder null: was läuft und was fertig geladen bereitliegt */
function state() {
  known ??= caches.open(STATE).then((c) => c.match('state')).then((r) => r?.json())
    .then((s) => ({ active: s?.active ?? null, next: s?.next ?? null }))
    .catch(() => { known = null; return { active: null, next: null }; });
  return known;
}

async function setState(s) {
  await (await caches.open(STATE)).put('state', new Response(JSON.stringify(s), { headers: { 'Content-Type': 'application/json' } }));
  known = Promise.resolve(s);
}

/** Speicher der laufenden Fassung – null, wenn es (noch) keine gibt: dann alles aus dem Netz, nichts ablegen */
async function appCache() {
  const { active } = await state();
  return active ? caches.open(cacheOf(active)) : null;
}

/** Die bereitliegende Fassung nehmen, die alte wegwerfen → ob es eine gab */
async function apply() {
  const { next } = await state();
  if (!next) return false;
  await setState({ active: next, next: null });
  for (const k of await caches.keys()) if (k.startsWith(APP_PREFIX) && k !== cacheOf(next)) await caches.delete(k);
  return true;
}

async function tell(msg) {
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage(msg);
}

// Beim allerersten Mal und beim Wechsel von einer Fassung bis 3.2.0 (dort lud jeder Service Worker seine Dateien
// selbst) gibt es noch keinen Stand: erst alles laden. Klappt das nicht, installiert er sich nicht. Sonst ist nur der
// Service Worker neu, die Dateien der App bleiben
self.addEventListener('install', (e) => e.waitUntil((async () => {
  if ((await state()).active) return;
  const r = await update();
  if (r.state !== 'ready') throw new Error(`Nicht installiert: ${r.why ?? r.state}`);
})()));

/** Was der Server gerade anbietet → { version, build, files } oder null */
const offered = () => fetch(LIST, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

let job = null;
/**
 * Nachsehen und, wenn der Hashwert ein anderer ist, laden und prüfen → { state, version?, why? }
 *   none         die laufende Fassung ist die neueste
 *   ready        eine neue liegt vollständig und geprüft bereit (apply)
 *   unavailable  auf dem Server passt nicht alles zusammen, Upload noch nicht fertig
 *   app          die installierte App ist zu alt dafür
 *   offline      der Server ist nicht zu erreichen
 */
function update() {
  job ??= look().finally(() => { job = null; });
  return job;
}

async function look() {
  const list = await offered();
  if (!list) return { state: 'offline', why: `${LIST} nicht erreichbar` };
  const want = { version: list.version, build: list.build };
  if (!want.version || !want.build) return { state: 'unavailable', why: `${LIST} ohne Version oder Hashwert` };
  const { active, next } = await state();
  if (same(active, want) || (DEV && active)) {
    if (next) { await setState({ active, next: null }); await caches.delete(cacheOf(next)); }
    keepNews(want.version).catch(() => {});
    return { state: 'none', version: want.version };
  }
  if (same(next, want) && await caches.has(cacheOf(next))) return { state: 'ready', version: want.version };
  const app = await appTooOld();
  if (app) return { state: 'app', why: `WMap-App älter als ${app}` };
  const bad = await download(want, list.files);
  if (bad.length) {
    await caches.delete(cacheOf(want));
    const why = `${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ' …' : ''}`;
    await tell({ type: 'update-unavailable', why });
    return { state: 'unavailable', why };
  }
  if (next) await caches.delete(cacheOf(next));
  await setState({ active, next: want });
  // Gar nichts zu ersetzen (Speicher war weg): gleich nehmen
  if (!active && self.registration.active && self.serviceWorker?.state === 'activated') await apply();
  await tell({ type: 'update-ready', version: want.version, same: active?.version === want.version });
  return { state: 'ready', version: want.version };
}

const LOOK_MS = 60000;
let looked = 0;
/** Beim Öffnen einer Seite nachsehen: höchstens einmal je Minute und erst, wenn sie steht */
async function lookLater() {
  if (DEV || Date.now() - looked < LOOK_MS) return;
  looked = Date.now();
  await pause(3000);
  await update().catch(() => {});
}

/*
 * In der App (Tauri) gehört zu jeder Version eine App-Version: „appVersion“ am neuesten Eintrag im changelog
 * (appdata/messages.json). Ist die installierte App älter, kommt die Fassung nicht – die App bleibt bei ihrer
 * bisherigen Oberfläche und zeigt den Hinweis „App aktualisieren“ (js/ui/news.js); nach dem Update der App klappt es.
 * Gefragt werden die offenen Seiten (js/core/updater.js antwortet mit der Version der App, im Browser mit null).
 * Keine Antwort oder noch gar kein Service Worker da: laden – zurückzuhalten gäbe es dann ohnehin nichts.
 * → die nötige App-Version oder null
 */
async function appTooOld() {
  if (DEV || !self.registration.active) return null;
  let want = null;
  try { want = (await (await fetch('appdata/messages.json', { cache: 'no-store' })).json()).changelog?.find((x) => x.appVersion)?.appVersion ?? null; } catch { return null; }
  if (!want) return null;
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const answers = await Promise.all(pages.map((c) => new Promise((resolve) => {
    const ch = new MessageChannel();
    const t = setTimeout(() => resolve(undefined), 3000);
    ch.port1.onmessage = (ev) => { clearTimeout(t); resolve(ev.data); };
    try { c.postMessage({ type: 'app-version' }, [ch.port2]); } catch { clearTimeout(t); resolve(undefined); }
  })));
  const num = (v) => String(v).split('.').map((x) => parseInt(x, 10) || 0);
  const older = (a, b) => { const [x, y] = [num(a), num(b)]; for (let i = 0; i < 3; i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0); return false; };
  return answers.some((v) => typeof v === 'string' && older(v, want)) ? want : null;
}

const TRIES = 4;
const AGAIN_MS = 5000;

async function sha(res) {
  const buf = await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer());
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

const pause = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/** Mit dem Hashwert zu vergleichen? messages.json kommt ohnehin immer frisch (versionFile), localhost ändert sich dauernd */
const checked = (f, files) => !DEV && !!files?.[f] && f !== 'appdata/messages.json';

/*
 * Alle Dateien einer Fassung in ihren Speicher → was nicht passt ([] = vollständig). Im Hintergrund, sechs zugleich,
 * damit es dem Aufbau der Seite nicht die Leitung nimmt. Ist die Datei schon da – aus einem abgebrochenen Versuch oder
 * unverändert in der alten Fassung –, wird sie übernommen. Sonst beim Server nachgefragt („no-cache“: was der Browser
 * gerade erst geladen hat, kommt mit 304 aus seinem Cache). Passt sie nicht, ein paar Sekunden später noch einmal,
 * dann am Browser-Cache vorbei.
 */
async function download(want, files) {
  const cache = await caches.open(cacheOf(want));
  const old = await Promise.all((await caches.keys()).filter((k) => k.startsWith(APP_PREFIX)).map((k) => caches.open(k)));
  const all = Object.keys(files);
  // Sprachen: Deutsch (Rückfall) und die Liste immer, sonst nur, was hier schon geladen wurde – im Speicher der
  // alten Fassung oder im Browser-Cache (erster Besuch) –, nicht alle für jeden
  const kept = await Promise.all(all.map(async (f) => !/^appdata\/lang\/(?!de_DE\.|languages\.)/.test(f)
    || !!(await caches.match(f, { ignoreVary: true }))
    || (await fetch(f, { cache: 'only-if-cached', mode: 'same-origin' }).then((r) => r.ok, () => false))));
  const queue = all.filter((f, i) => kept[i] && f !== LIST);
  const total = queue.length;
  let done = 0;
  const bad = [];
  const reuse = async (f) => {
    for (const c of old) {
      const hit = await c.match(f, { ignoreVary: true });
      if (hit && await sha(hit) === files[f]) { await cache.put(f, hit); return true; }
    }
    return false;
  };
  const get = async (f) => {
    const check = checked(f, files);
    if (check && await reuse(f)) return true;
    for (let tries = 0; tries < TRIES; tries += 1) {
      if (tries) await pause(check ? AGAIN_MS : 800);
      try {
        const res = await fetch(new Request(f, { cache: tries ? 'reload' : 'no-cache' }));
        if (!check) {
          if (res.ok) await cache.put(f, res);
          if (res.ok || res.status === 404) return true;
        } else if (res.ok && await sha(res) === files[f]) {
          await cache.put(f, res);
          return true;
        }
      } catch { /* Aussetzer: noch einmal */ }
    }
    // Ohne Hashwert scheitert nicht gleich die ganze Fassung
    return !check;
  };
  // Passt eine Datei endgültig nicht, ist die Fassung ohnehin hin – nicht noch die übrigen versuchen
  const worker = async () => {
    while (queue.length && !bad.length) {
      const f = queue.shift();
      if (!await get(f).catch(() => false)) bad.push(f);
      done += 1;
      tell({ type: 'update-progress', done, total }).catch(() => {});
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  // Die Liste gehört zur Fassung – für „App prüfen“ (verify) auch ohne Netz
  if (!bad.length) await cache.put(LIST, new Response(JSON.stringify({ ...want, files }), { headers: { 'Content-Type': 'application/json' } }));
  return bad;
}

const ownList = (cache) => cache.match(LIST).then((r) => r?.json()).catch(() => null);

/*
 * „App prüfen“ (js/core/updater.js): jede Datei der laufenden Fassung gegen ihren Hashwert → { version, build, total,
 * bad: [Pfad], list }. `list: false`: Es gibt keine Fassung oder ihre Liste fehlt. Sprachdateien, die hier nie geladen
 * wurden, zählen nicht.
 */
async function verify() {
  const { active } = await state();
  const out = { ...active, total: 0, bad: [], list: true };
  if (DEV) return { ...out, dev: true };
  const cache = await appCache();
  const list = cache && await ownList(cache);
  if (!list?.files) return { ...out, list: false };
  for (const f of Object.keys(list.files)) {
    if (!checked(f, list.files)) continue;
    const hit = await cache.match(f, { ignoreVary: true });
    if (!hit && /^appdata\/lang\/(?!de_DE\.|languages\.)/.test(f)) continue;
    out.total += 1;
    if (!hit || await sha(hit) !== list.files[f]) out.bad.push(f);
  }
  return out;
}

/** Kaputte Dateien frisch vom Server – nur, wenn sie zu dieser Fassung passen → { ...verify, fixed, still: [Pfad] } */
async function repair() {
  const v = await verify();
  if (v.dev || !v.list) return { ...v, fixed: 0, still: v.bad };
  const cache = await appCache();
  const { files } = await ownList(cache);
  let fixed = 0;
  const still = [];
  for (const f of v.bad) {
    try {
      const res = await fetch(new Request(f, { cache: 'reload' }));
      if (res.ok && await sha(res) === files[f]) { await cache.put(f, res); fixed += 1; continue; }
    } catch { /* bleibt kaputt */ }
    still.push(f);
  }
  return { ...v, fixed, still };
}

/** Alle Fassungen verwerfen: Die Seiten kommen dann frisch vom Server, die neueste wird wieder geladen */
async function drop() {
  await setState({ active: null, next: null });
  for (const k of await caches.keys()) if (k.startsWith(APP_PREFIX)) await caches.delete(k);
  looked = 0;
}

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  // Der Vorgänger kann inzwischen umgeschaltet haben
  known = null;
  if (!(await state()).active) await apply();
  const s = await state();
  const keep = [STATE, TILES, SHARE, STREET, ...[s.active, s.next].filter(Boolean).map(cacheOf)];
  for (const k of await caches.keys()) if (!keep.includes(k) && !k.startsWith(NAV) && !k.startsWith(AREA)) await caches.delete(k);
  await dropOldNavs();
  await self.clients.claim();
})()));

/** Kacheln, Schriften, Symbole: die Adresse trägt die Version – ändert sich nie. */
function immutable(url) {
  if (url.hostname === 'tiles.mapterhorn.com') return /\/\d+\/\d+\/\d+\.webp$/.test(url.pathname);
  return /^\/(planet\/\d|fonts\/|sprites\/|natural_earth\/)/.test(url.pathname);
}

/** Schlüssel der Offline-Gebiete: Kacheln von OpenFreeMap ohne Version */
function areaKey(u) {
  return String(u).replace(/^(https:\/\/tiles\.openfreemap\.org\/planet\/)[^/]+\/(?=\d+\/)/, '$1offline/');
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/import.html')) { e.respondWith(sharedIn(req)); return; }
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (TILE_HOSTS.includes(url.hostname)) {
    e.respondWith(immutable(url) ? cacheFirst(e) : savedFirst(e));
  } else if (url.origin === self.location.origin) {
    if (url.pathname.includes('/bEnd/')) return;                     // Server-API: nur Netz
    if (/\/(appdata\/messages\.(json|php)$|news\/)/.test(url.pathname)) e.respondWith(versionFile(req));
    else e.respondWith(DEV ? devFirst(req) : appFirst(req));
    if (req.mode === 'navigate') e.waitUntil(lookLater());
  }
});

/** Geteilte Dateien ablegen, dann zur Seite, die sie öffnet */
async function sharedIn(req) {
  try {
    const form = await req.formData();
    const cache = await caches.open(SHARE);
    let i = 0;
    for (const f of form.getAll('files')) {
      if (typeof f === 'string') continue;
      await cache.put(`shared/${i += 1}`, new Response(f, { headers: { 'X-Name': encodeURIComponent(f.name || 'Datei.gpx') } }));
    }
  } catch { /* dann eben über die Auswahl */ }
  return Response.redirect('./import.html?shared', 303);
}

/** Ablegen, wenn die Datei zur laufenden Fassung passt – der Server kann schon weiter sein */
async function keepOwn(cache, req, res) {
  const f = decodeURIComponent(new URL(typeof req === 'string' ? req : req.url).href.split(/[?#]/)[0].slice(self.registration.scope.length)) || './';
  const list = await ownList(cache);
  if (checked(f, list?.files) && await sha(res) !== list.files[f]) return;
  await cache.put(req, res);
}

/** Eigene Dateien: aus dem Speicher der laufenden Fassung, nur Fehlendes aus dem Netz */
async function appFirst(req) {
  // Neu gestartet, keine WMap-Seite offen: eine bereitliegende Fassung gleich nehmen
  if (req.mode === 'navigate' && (await state()).next && !(await self.clients.matchAll({ type: 'window' })).length) await apply();
  const cache = await appCache();
  if (!cache) return fetch(req);
  const hit = await cache.match(req, { ignoreVary: true })
    ?? (req.mode === 'navigate' ? await cache.match(req, { ignoreSearch: true, ignoreVary: true }) : null);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) keepOwn(cache, req, res.clone()).catch(() => {});
  return res;
}

async function devFirst(req) {
  const { active } = await state();
  return active ? networkFirst(req, cacheOf(active)) : fetch(req);
}

/** messages.json bzw. messages.php (dieselbe Datei, zählt den Abruf) und die Neuerungen (news/): immer frisch vom Server; ohne Netz die gespeicherte – markiert */
async function versionFile(req) {
  const cache = await appCache();
  try {
    const res = await fetch(req, { cache: 'no-store' });
    if (res.ok) cache?.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache?.match(req, { ignoreSearch: true }) ?? (req.url.includes('/news/') ? null : await cache?.match('appdata/messages.json'));
    if (!hit) throw err;
    const headers = new Headers(hit.headers);
    headers.set('X-WMap-Offline', '1');
    return new Response(await hit.blob(), { status: 200, headers });
  }
}

/** Ausführliche Neuigkeiten der laufenden Fassung samt Bildern für ohne Netz ablegen, alle Sprachen, einmal je Fassung */
async function keepNews(version) {
  const cache = await appCache();
  const dir = `news/${version}/`, short = `${dir}short.json`;
  if (DEV || !cache || await cache.match(`${dir}fertig`)) return;
  const load = async (f) => { const res = await fetch(f, { cache: 'no-cache' }); if (!res.ok) throw new Error(f); await cache.put(f, res.clone()); return res; };
  const list = await (await load(short)).json();
  await load('news/index.html');
  const texts = await Promise.all(Object.keys(list.new[0]?.title ?? list.fix[0] ?? {}).map(async (l) => (await load(`${dir}${l}.md`)).text()));
  const images = new Set(texts.flatMap((x) => [...x.matchAll(/!\[[^\]]*\]\(([\w.-]+)\)/g)].map((m) => m[1])));
  for (const f of images) await load(dir + f);
  // Bricht es vorher ab, kommt beim nächsten Mal alles noch einmal
  await cache.put(`${dir}fertig`, new Response(''));
}

async function networkFirst(req, name) {
  const cache = await caches.open(name);
  try {
    // Eigene Dateien immer beim Server nachprüfen: Sonst liefert der HTTP-Cache
    // des Browsers eine alte app.js zur neuen index.html – und nichts passt
    const own = new URL(req.url).origin === self.location.origin;
    const res = await fetch(req, own ? { cache: 'no-cache' } : undefined);
    if (res.ok || res.type === 'opaque') cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    // Aufruf mit Parametern (?sim, ?q=…) findet die gespeicherte Seite trotzdem
    const hit = await cache.match(req, { ignoreVary: true })
      ?? (req.mode === 'navigate' ? await cache.match(req, { ignoreSearch: true, ignoreVary: true }) : null);
    if (hit) return hit;
    throw err;
  }
}

/**
 * Stil und TileJSON der Karte: gespeichert sofort, im Hintergrund frisch fürs nächste Mal. Bei schlechtem Netz wartete
 * die Karte sonst auf eine Antwort, obwohl alles schon hier liegt
 */
async function savedFirst(e) {
  const req = e.request;
  const cache = await caches.open(TILES);
  const hit = await cache.match(req, { ignoreVary: true }) ?? await caches.match(req, { ignoreVary: true });
  const old = hit?.clone();
  const fresh = (hit ? fetchInTurn(req.clone(), 3, NO_STORE) : fetch(req, NO_STORE)).then(async (res) => {
    if (res.ok) {
      await cache.put(req, res.clone());
      if (req.url === PLANET) {
        if (old && !(await planetVersions()).length) await noteVersion(old);
        await noteVersion(res.clone());
      }
    }
    return res;
  });
  if (!hit) return fresh;
  e.waitUntil(fresh.catch(() => {}));
  return hit;
}

/*
 * Die Kacheln von OpenFreeMap tragen den Stand der Daten in der Adresse (…/planet/20261227_080001_pt/14/…) und bekommen
 * etwa jede Woche einen neuen. Gespeichertes gilt darum auch unter den letzten Ständen – sonst wäre der ganze Speicher
 * jede Woche wertlos. Neueste zuerst.
 */
const PLANET = 'https://tiles.openfreemap.org/planet';
const PLANET_TILE = /^(https:\/\/tiles\.openfreemap\.org\/planet\/)([^/]+)(\/\d+\/.*)$/;
const KEEP_VERSIONS = 5;
let versions = null;

const planetVersions = () => (versions ??= caches.open(STATE).then((c) => c.match('planet')).then((r) => r?.json() ?? []).catch(() => []));
async function noteVersion(res) {
  const v = (await res.json().catch(() => null))?.tiles?.[0]?.match(/\/planet\/([^/]+)\/\{z\}/)?.[1];
  const known = await planetVersions();
  if (!v || known[0] === v) return;
  const list = [v, ...known.filter((x) => x !== v)].slice(0, KEEP_VERSIONS);
  versions = Promise.resolve(list);
  await (await caches.open(STATE)).put('planet', new Response(JSON.stringify(list), { headers: { 'Content-Type': 'application/json' } }));
}

/** Rang in der Warteschlange (js/sw/tile-queue.js); null: keine Kachel (Schriften, Symbole) – nie warten lassen */
function rankOf(url) {
  if (url.startsWith('https://tiles.mapterhorn.com/')) return 2;
  const tile = url.match(PLANET_TILE);
  return tile ? (Number(tile[3].split('/')[1]) <= 12 ? 0 : 1) : null;
}

let puts = 0;

async function cacheFirst(e) {
  const req = e.request;
  const cache = await caches.open(TILES);
  // Auch in den Caches der vorgeladenen Navigationen und der Offline-Gebiete suchen
  const hit = await caches.match(req, { ignoreVary: true })
    ?? (areaKey(req.url) !== req.url ? await caches.match(areaKey(req.url), { ignoreVary: true }) : undefined);
  if (hit) return hit;
  const tile = req.url.match(PLANET_TILE);
  const known = tile ? await planetVersions() : [];
  for (const v of known) {
    const old = v !== tile[2] && await cache.match(`${tile[1]}${v}${tile[3]}`, { ignoreVary: true });
    if (!old) continue;
    // Bei gutem Netz den heutigen Stand fürs nächste Mal holen
    if (!isSlow() && navigator.onLine) e.waitUntil(loadTile(req, cache, 3).catch(() => {}));
    return old;
  }
  let res;
  try {
    res = await loadTile(req, cache);
    // Der gespeicherte Stand ist auf dem Server schon weg: den neuesten nehmen
    if (res.status === 404 && known[0] && known[0] !== tile[2]) res = await loadTile(new Request(`${tile[1]}${known[0]}${tile[3]}`), cache);
  } catch {
    // Netz weg oder Aussetzer: sauber als fehlende Kachel melden
    return new Response(null, { status: 504, statusText: 'Offline' });
  }
  return res;
}

/**
 * Kachel holen und ablegen. Ab Zoom 15 schneidet MapLibre mehrere Kacheln aus derselben Datei und fragt sie für jede
 * einzeln an – unterwegs ist sie trotzdem nur einmal
 */
const loading = new Map();
async function loadTile(req, cache, rank) {
  let job = loading.get(req.url);
  if (!job) {
    const stop = new AbortController();
    job = { users: 0, stop };
    job.done = fetchTile(new Request(req, { signal: stop.signal }), cache, rank).finally(() => { if (loading.get(req.url) === job) loading.delete(req.url); });
    loading.set(req.url, job);
  }
  // Abbrechen erst, wenn sie keiner mehr braucht
  job.users += 1;
  req.signal?.addEventListener('abort', () => {
    job.users -= 1;
    if (job.users) return;
    if (loading.get(req.url) === job) loading.delete(req.url);
    job.stop.abort();
  }, { once: true });
  return (await job.done).clone();
}

async function fetchTile(req, cache, rank = rankOf(req.url)) {
  const res = rank == null ? await fetch(req, NO_STORE) : await fetchInTurn(req, rank, NO_STORE);
  if (res.ok) {
    await cache.put(req, res.clone()).catch(() => {});
    if (++puts % 250 === 0) trim(cache);
  }
  return res;
}

/** Älteste Kacheln zuerst verwerfen – der Cache wächst sonst unbegrenzt. */
async function trim(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_TILES))) await cache.delete(k);
}

/* ── Nachrichten der Seite ────────────────────────────────────────────────── */

self.addEventListener('message', (e) => {
  const { type, urls = [] } = e.data ?? {};
  const port = e.ports[0];
  if (type === 'skip-waiting') self.skipWaiting();
  const reply = (p) => e.waitUntil(p.then((r) => port?.postMessage(r), (err) => port?.postMessage({ error: String(err) })));
  // Version kommt vom Service Worker: Sie gehört zu den Dateien in seinem Speicher (js/core/updater.js). `own`: Er lädt
  // Updates selbst (bis 3.2.0 tat das ein neuer Service Worker)
  if (type === 'net') e.source?.postMessage({ type: 'net', slow: isSlow() });
  if (type === 'version') reply(version());
  if (type === 'update') reply(update());
  if (type === 'apply') reply(apply());
  if (type === 'verify') reply(verify());
  if (type === 'repair') reply(repair());
  if (type === 'drop') reply(drop());
  if (type === 'app-files') e.waitUntil(storeApp(urls));
  if (type === 'prefetch') e.waitUntil(prefetch(urls, port, e.data));
  if (type === 'area') e.waitUntil(areaBatch(e.data.cache, urls, port));
});

async function version() {
  const { active, next } = await state();
  // localhost: Es läuft, was auf der Platte liegt
  const now = DEV ? await offered() ?? active : active ?? next;
  return { version: now?.version ?? null, build: now?.build ?? null, next, own: true };
}

/** Was die Seite vor dem ersten Start des Service Workers geladen hat. */
async function storeApp(urls) {
  const app = await appCache();
  const tiles = await caches.open(TILES);
  await Promise.all(urls.map(async (u) => {
    const url = new URL(u);
    const cache = TILE_HOSTS.includes(url.hostname) ? tiles : app;
    if (!cache) return;
    if (await cache.match(u, { ignoreVary: true })) return;
    // Skripte ohne crossorigin kommen „opaque“ – so bleibt es gleich
    const opts = url.origin === self.location.origin ? {} : TILE_HOSTS.includes(url.hostname) ? NO_STORE : { mode: 'no-cors' };
    try {
      const res = await fetch(u, opts);
      if (res.ok && cache === app && url.origin === self.location.origin) await keepOwn(cache, u, res);
      else if (res.ok || res.type === 'opaque') await cache.put(u, res);
    } catch { /* nächstes Mal */ }
  }));
}

/* ── Vorgeladene Navigationen ──────────────────────────────────────────────── */

/** Caches der Navigationen, älteste zuerst → [{ name, at }] */
async function navCaches() {
  return (await caches.keys()).filter((k) => k.startsWith(NAV))
    .map((name) => ({ name, at: +name.slice(NAV.length) || 0 })).sort((a, b) => a.at - b.at);
}

/** Älter als 10 Tage: weg */
async function dropOldNavs() {
  for (const n of await navCaches()) if (Date.now() - n.at > NAV_MAX_AGE) await caches.delete(n.name);
}

/** Älteste Navigation löschen (nie die gerade laufende) → ob etwas gelöscht wurde */
async function dropOldestNav(keep) {
  const oldest = (await navCaches()).find((n) => n.name !== keep);
  if (!oldest) return false;
  await caches.delete(oldest.name);
  return true;
}

/** Vorher Platz schaffen: so lange die ältesten Navigationen löschen, bis es reicht */
async function makeRoom(bytes, keep) {
  const est = await self.navigator.storage?.estimate?.().catch(() => null);
  if (!est?.quota) return;
  let free = est.quota - est.usage;
  while (free < bytes) {
    const before = (await self.navigator.storage.estimate()).usage;
    if (!await dropOldestNav(keep)) return;
    free += Math.max(0, before - (await self.navigator.storage.estimate()).usage);
  }
}

/** Speichern; ist der Platz voll, weicht die älteste Navigation und es geht noch einmal */
async function putRoom(cache, u, res, keep) {
  try {
    await cache.put(u, res.clone());
  } catch (err) {
    if (err?.name !== 'QuotaExceededError' || !await dropOldestNav(keep)) throw err;
    await cache.put(u, res);
  }
}

/**
 * Kacheln vorladen, 6 gleichzeitig; meldet den Fortschritt über den Port. Lange Strecken kommen in Stapeln:
 * `into` ist der gemeinsame Cache, `left`, wie viele Adressen mit diesem Stapel noch fehlen
 */
async function prefetch(urls, port, { cache: into, left = urls.length } = {}) {
  await dropOldNavs();
  const name = into?.startsWith(NAV) ? into : `${NAV}${Date.now()}`;
  await makeRoom(left * TILE_BYTES, name);
  const cache = await caches.open(name);
  let done = 0, loaded = 0, failed = 0;
  const queue = urls.slice();
  const worker = async () => {
    while (queue.length) {
      const u = queue.shift();
      try {
        // Schon anderswo gespeichert (Karte angesehen, frühere Fahrt): nur übernehmen –
        // so bleibt diese Navigation vollständig, auch wenn die frühere gelöscht wird
        const known = await caches.match(u, { ignoreVary: true });
        if (known) await putRoom(cache, u, known, name);
        else {
          const res = await fetchInTurn(new Request(u), 3, NO_STORE);
          if (res.ok) { await putRoom(cache, u, res, name); loaded += 1; } else if (res.status !== 404) failed += 1;
        }
      } catch { failed += 1; }
      done += 1;
      if (done % 20 === 0) port?.postMessage({ done, total: urls.length });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  port?.postMessage({ done, total: urls.length, loaded, failed, finished: true });
}

/* ── Offline-Gebiete ──────────────────────────────────────────────────────── */

/**
 * Ein Stapel Adressen in den Cache eines Gebiets (die Seite schickt sie in
 * Stapeln, damit kein einzelnes Ereignis zu lange läuft). Schon Gespeichertes
 * bleibt – so lässt sich ein abgebrochenes Gebiet fortsetzen. Was anderswo
 * schon liegt (angesehen, Navigation), wird nur übernommen.
 * → { bytes, failed, full } über den Port
 */
async function areaBatch(name, urls, port) {
  const cache = await caches.open(name);
  let bytes = 0, failed = 0, full = false;
  const queue = urls.slice();
  const size = async (res) => (await res.clone().blob()).size;
  const worker = async () => {
    while (queue.length && !full) {
      const u = queue.shift();
      const key = areaKey(u);
      try {
        const own = await cache.match(key, { ignoreVary: true });
        if (own) { bytes += await size(own); continue; }
        let res = await caches.match(u, { ignoreVary: true });
        if (!res) {
          res = await fetch(u, NO_STORE);
          // Leere Kacheln (Meer, 204) und fehlende (404) gibt es – kein Fehler
          if (res.status === 204 || res.status === 404) continue;
          if (!res.ok) { failed += 1; continue; }
        }
        bytes += await size(res);
        await cache.put(key, res);
      } catch (err) {
        if (err?.name === 'QuotaExceededError') full = true; else failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  port?.postMessage({ bytes, failed, full });
}
