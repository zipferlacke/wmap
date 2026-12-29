/**
 * Ordner verbinden: alles, was du in WMap anlegst, liegt als Datei in einem
 * Ordner, den ein Sync-Programm abgleicht – Nextcloud, Proton Drive, Google
 * Drive, Syncthing … Jede WMap, die denselben Ordner verbindet, liest ihn
 * ein und gleicht mit ab: dieselben Daten auf mehreren Geräten, ohne Konto
 * und ohne Server.
 *
 *   settings.json                     Einstellungen (Hell/dunkel, Navigation …)
 *   Geplante Touren/Harzer Hexenstieg.gpx
 *   Aufgezeichnete Touren/2026/09 September/2026-09-27 Radtour am Samstag….gpx
 *   Aufgezeichnete Touren/2026/09 September/2026-09-27 Rudern.fit   FIT der Uhr – bleibt, wie sie ist
 *   Bus & Bahn/2026-09-30 08.15 Göttingen → Kassel.json   je gemerkte Verbindung
 *   Lesezeichen.json                  Zuhause, Arbeit, Lesezeichen
 *   Gelöscht.json                     was auf einem Gerät gelöscht wurde (ein Jahr)
 *   Kartenausschnitt.json             wo die Karte zuletzt stand (readView/writeView)
 *   Inhalt.json                       Verzeichnis: je Datei ID, Art, Fingerabdruck, Stand
 *   Unbekannte Dateien/                was keine Tour ist oder sich nicht lesen ließ – 30 Tage
 *
 * Alles liegt direkt im gewählten Ordner. Bis 2.2 lag es im Unterordner
 * „WMap“ – der Inhalt zieht beim Abgleich eine Ebene hoch (liftOld), ebenso
 * Dateien aus der alten Ordnung (Geplant/, Abgeschlossen/, Gemerkt.json).
 * Dieselbe Ordnung hat der Export als ZIP (zipBackup, dort unter „WMap/“).
 *
 * Abgeglichen wird jede GPX- und FIT-Datei im Ordner, egal wo sie liegt
 * (außer unter „Unbekannte Dateien/“), dazu „Bus & Bahn/“ und die Dateien von
 * WMap selbst. Andere Dateien (Fotos, Dokumente …) und Ordner ohne
 * Tourendateien bleiben unberührt. Was nicht an seinem Platz liegt – eigener
 * Unterordner, falscher Ordner –, zieht dorthin; leer gewordene Ordner gehen.
 *
 * Neue Dateien (ohne WMap-Kennung, keinem Gerät bekannt: Export der Uhr,
 * Garmin, Komoot …) fasst der Abgleich erst an, wenn entschieden ist – sie
 * stehen in `inbox`, die Seite fragt (ui/folder-inbox.js; `sync({ decide })`):
 *   GPX ohne Zeiten      geplante Tour, als WMap-Datei unter „Geplante Touren/“
 *   neue Aufzeichnung    GPX wird zur WMap-Datei unter Jahr/Monat; FIT bleibt
 *                        FIT und zieht dorthin. Name, Art und Farbe einer
 *                        FIT-Tour stehen im Verzeichnis (Inhalt.json `meta`) –
 *                        dort steht auch ihre Kennung, auf allen Geräten dieselbe
 *   gibt es schon        zusammenführen mit Haken je Angabe (duplicates.js
 *                        choices/combine): Die WMap-Datei des Wegs trägt das
 *                        Ergebnis, GPX geht, FIT bleibt und steht für den Weg.
 *                        Hat die Datei nichts anderes, ohne Frage
 *   nicht importieren    nach „Unbekannte Dateien/“
 * Gefragt wird erst nach den neuen, danach nach denen zu vorhandenen Touren;
 * die Antwort gilt, bis ein Abgleich durch ist (c.decide).
 * Lesbar, aber keine Tour darin: nach „Unbekannte Dateien/“ – nach 30 Tagen
 * gelöscht, bis dahin auf „Sicherung & Synchronisation“ genannt. Leere und
 * gerade nicht lesbare Dateien (Cloud-Ordner hakt) bleiben liegen. Geht mit
 * einer einzelnen Datei etwas nicht (nicht gefunden, gesperrt …), macht der
 * Abgleich ohne sie weiter; die Seite nennt sie, das nächste Mal ist sie wieder dran.
 * Löscht man eine Datei von Hand, die dieses Gerät schon kannte, verschwindet
 * der Eintrag auch in WMap.
 *
 * Schnell bleibt der Abgleich durch das Verzeichnis Inhalt.json: Jede WMap
 * trägt dort ein, was sie geschrieben oder gelesen hat. Gelesen wird der
 * Ordner als Liste (Namen, Änderungszeit) und das Verzeichnis – den Inhalt
 * einer Datei holt WMap nur, wenn sie neu ist (nicht im Verzeichnis, also von
 * Hand hineingelegt), sich laut Änderungszeit bzw. Verzeichnis geändert hat
 * oder hier noch fehlt. Manche Cloud-Ordner unter Android melden keine
 * Änderungszeit – ohne Verzeichnis müsste WMap dort jedes Mal alles lesen.
 * Das Verzeichnis ist nur eine Abkürzung: Was wirklich da ist, sagt die Liste
 * des Ordners; fehlt oder irrt das Verzeichnis, wird gelesen wie früher.
 *
 * Abgleich (je Datei, erkannt am Stichwort „wmap:ID“, an der ID im JSON
 * oder am Pfad):
 *   nur im Ordner       → übernehmen
 *   nur in WMap         → Datei schreiben – oder, wenn die Datei schon mal da
 *                         war und im Ordner gelöscht wurde, auch hier löschen;
 *                         bleibt sie eine Stunde weg, kommt sie in Gelöscht.json
 *   beides geändert     → das Neuere gewinnt
 *   in WMap gelöscht    → Datei löschen und in Gelöscht.json eintragen
 *   in Gelöscht.json    → auch hier löschen, nie wieder schreiben – so weiß
 *                         es jedes Gerät, auch eins, das noch nie oder lange
 *                         nicht abgeglichen hat (sonst schriebe es die Datei
 *                         mit seinem alten Stand zurück)
 * Derselbe Weg zweimal bleibt einmal – auf jedem Gerät derselbe, sonst
 * löschte jedes einen anderen:
 *   dieselbe Kennung in zwei Dateien (Kopie)   die mit dem kleineren Pfad bleibt
 *   dieselbe Aufzeichnung unter zwei Kennungen (dasselbe Training aus Health
 *   Connect, gleicher Start und gleiche Länge – etwa nach einer Neuinstallation
 *   noch einmal geholt)                        die Datei mit der kleineren
 *                                              Kennung bleibt, was nur die andere
 *                                              hatte (Puls …), kommt dazu; die
 *                                              andere steht in Gelöscht.json
 * Eine fremde GPX-Datei, die schon vor 2.3.0 im Ordner lag und für einen Weg
 * steht, wird zur WMap-Datei, sobald sie nicht an ihrem Platz liegt.
 * Geändert heißt: andere Änderungszeit und anderer Inhalt als beim letzten
 * Abgleich (manche Cloud-Ordner unter Android melden keine Zeit).
 *
 * In der App oder nur im Ordner: Mit verbundenem Ordner müssen nicht alle Wege
 * doppelt liegen. Ganz in der App bleiben die der letzten Zeit (folder.keep,
 * Standard 30 Tage) und was als „offline verfügbar“ markiert ist (pin); von
 * den anderen bleibt eine Karteikarte (tracks.js stubOf: Name, Zeiten, Strecke,
 * grober Verlauf), sobald ihre Datei im Ordner denselben Stand hat. Öffnet man
 * so einen Weg, kommt er aus dem Ordner (readTrack). Ändert man die
 * Karteikarte (Name, Farbe, Art), schreibt der Abgleich die Datei aus ihrem
 * Inhalt und der Karteikarte neu – nie aus der Karteikarte allein. Vor dem
 * Trennen des Ordners holt WMap alles zurück in die App (fillAll). Geplante
 * Touren, Verbindungen und Lesezeichen bleiben immer ganz in der App.
 *
 * Zugang zum Ordner:
 *   Browser   File System Access API (Chrome und Edge, Rechner und Android)
 *   App       Tauri-Plugin „folder“ (src-tauri/plugins/folder): Android über
 *             den Speicherzugriff des Systems, am Rechner ein Ordnerdialog –
 *             das WebView der App kennt die API von Chrome nicht
 *   Cloud     Nextcloud, HiDrive und andere über WebDAV (data/cloud.js) – überall, auch in Firefox und Safari
 * Verbunden ist je Gerät immer nur eines davon.
 */
import { store } from './db.js';
import { tracks, trackGpx, parseGpx, sameTrack, backup, restore, bulk, stubOf, fromFile, unstub, hasValues } from './tracks.js';
import { merge, offers, picksFor, combine, dataOf, withoutData } from './duplicates.js';
import { parseFit, trackFit } from './fit.js';
import { incoming, guessFile } from './incoming.js';
import { makeZip, readZip } from './zip.js';
import { tours, toGpx, coordsOf, shapeOf, local } from './store.js';
import { simplifyTo, distance } from '../core/geo.js';
import { connections, mergePlaces, mergeSaved } from './saved.js';
import { cloudBackend, forgetCloud } from './cloud.js';
import { toGeoJson, shareable } from './map-file.js';
import { devLog } from '../core/devlog.js';
import { tauri } from '../core/tauri.js';
import { parseXml } from '../core/xml.js';
import { inSw } from './store.js';
import { locale, t } from '../core/i18n-text.js';
// Seite: Gleicht der Service Worker ab (js/sw/sync.js)? Dann geht die Arbeit dorthin – ein Seitenwechsel bricht sie
// nicht ab. Ohne ihn (erster Besuch, alter Browser, Tests mit _useBackend) läuft sie hier
const link = inSw ? null : import('../core/sw-link.js');
async function viaSw() {
  if (inSw || testBackend) return null;
  const { swSync, swCall } = await link;
  return (await swSync())?.folder ? swCall : null;
}
// Seite: Stand des Abgleichs im Service Worker (aus seinen Meldungen)
let remote = { busy: false, progress: null };
if (!inSw) {
  addEventListener('wmap:folder-progress', (e) => {
    const d = e.detail ?? {};
    if (!d.remote) return;
    if (d.done) remote = { busy: false, progress: null };
    else if (d.busy && !Number.isFinite(d.n)) remote = { busy: true, progress: remote.progress };
    else remote = { busy: true, progress: { i: d.i, n: d.n, since: d.since, what: d.what } };
  });
}

const kv = store('kv');
const KEY = 'folder';
const DELETED = 'wmap.folder.deleted';   // in WMap gelöscht, Datei noch löschen
const GONE_KEEP_MS = 365 * 24 * 3600 * 1000;   // so lange steht Gelöschtes in Gelöscht.json
const REVIVED = 'wmap.folder.revived';   // gelöscht, dann hier wieder angelegt (ZIP, Import) – gilt wieder
const KEEP = 'wmap.tracks.keep';          // 'all' | Tage ('30', '90', '365'): so alte Wege bleiben ganz in der App
const DAY_MS = 24 * 3600 * 1000;
const AUTO_EVERY_MS = 5 * 60000;          // beim Öffnen einer Seite höchstens so oft
const AUTO = 'wmap.sync.auto';            // 'off' | 'start' (beim Öffnen und nach Änderungen) | 'every30' (dazu alle 30 min)

// App: Plugin „folder“ – im Service Worker über die Brücke (core/tauri.js, erst nach tauri.ready() bekannt)
const nativeHere = () => tauri.here;
// Browser: Ordner wählen geht nur in der Seite, ein gewählter Ordner geht auch im Service Worker
const browserHere = typeof window !== 'undefined' ? 'showDirectoryPicker' in window : typeof FileSystemDirectoryHandle !== 'undefined';

let supportedSet = null;  // von Hand gesetzt (Tests)
let conf = null;          // { id, native? | handle? | cloud?, name, index: { pfad: { id, kind, at, hash, rev } }, last, result, error, pending }
let syncing = null;
let running = null;       // die Verbindung (conf), mit der gerade abgeglichen wird; `stopped`: soll aufhören
let filling = false;      // holt gerade Karteikarten ganz in die App (vor dem Trennen oder Wechseln)
let progress = null;      // { i, n, since } während des Abgleichs
let syncTracks = null;    // alle Wege, einmal je Abgleich geladen (Doppelte erkennen)
let testBackend = null;   // nur für Tests: ein Ordner im Speicher
const VIEW_FILE = 'Kartenausschnitt.json';
const MANIFEST = 'Inhalt.json';
const ASK_EARLY = 10;     // ab so vielen neuen Dateien gleich fragen, nicht erst nach dem Lesen
const LOOK_EVERY_MS = 20000;   // „Meine Touren“ geöffnet: so oft wenigstens die Liste des Ordners ansehen
const READ_AHEAD = 4;     // so viele Dateien werden zugleich gelesen
const VIEW_EVERY_MS = 2 * 60 * 1000;
const MISSING_WAIT_MS = 60 * 60 * 1000;   // von Hand gelöscht: so lange warten, ob die Datei wiederkommt (Cloud-Ordner)
let viewWritten = 0, viewText = null;

async function load() {
  if (testBackend) return conf;
  conf = (await kv.get(KEY).catch(() => null)) ?? null;
  // App: Ordner im Plugin gewählt, aber hier nie angekommen (die Antwort des
  // Ordnerdialogs ging unterwegs verloren) – dann jetzt übernehmen
  if (!conf && nativeHere()) {
    let i = null, slot = '';
    for (slot of SLOTS) { i = await call('info', { slot }).catch(() => null); if (i?.connected) break; }
    if (i?.connected) {
      conf = { id: KEY, native: true, slot, name: i.name ?? t('sync.folder.fallback_name'), index: {}, last: null, result: null, error: null };
      await kv.put(conf).catch(() => {});
    }
  }
  // Eintrag ohne Ordner-Zugriff (z. B. aus einer Android-Sicherung wiederhergestellt –
  // den Zugriff selbst stellt niemand wieder her): gilt als nicht verbunden
  if (conf && !conf.native && !conf.cloud && typeof conf.handle?.entries !== 'function') {
    conf = null;
    await kv.remove(KEY).catch(() => {});
  }
  return conf;
}
const persist = (c = conf) => (testBackend || c?.stopped ? null : kv.put(c));

/* ── Zugang: Browser-API oder App-Plugin ──────────────────────────────────── */

/*
 * So lange (ms) darf ein Befehl des Plugins dauern. Android antwortet manchmal nie – eine Datei im Cloud-Ordner, die
 * der Anbieter nicht herausgibt, oder eine Antwort, die beim Wechsel in den Hintergrund verloren geht. Ohne Grenze
 * hingen daran der ganze Abgleich, das Trennen und das Wechseln. Dialoge (pick) haben keine.
 */
const LIMIT = { info: 10000, disconnect: 10000, list: 120000, read: 30000, write: 30000, remove: 30000, rename: 30000 };
const HURRY_MS = 10000;      // beim Trennen und Wechseln wartet jemand davor
const MUTE_MAX = 3;          // so oft hintereinander keine Antwort: der Ordner antwortet gar nicht
let hurry = false;
let mute = 0;
let silent = [];             // Dateien ohne Antwort in diesem Lauf
let skipped = [];            // Dateien, mit denen etwas nicht ging (nicht gefunden, gesperrt …) – der Lauf macht ohne sie weiter

/**
 * Betrifft der Fehler nur diese eine Datei? Dann überspringt der Abgleich sie und versucht es beim nächsten Mal.
 * Ist der ganze Ordner weg (Cloud nicht erreichbar, voll, kein Recht, keine Antwort mehr), bricht er ab.
 */
const ONE_FILE = new Set(['missing', 'no_parent', 'exists', 'locked', 'large', 'status']);
const onlyThisFile = (err) => !running?.stopped && (err?.noAnswer ? mute < MUTE_MAX
  : err?.code && typeof err.code === 'string' ? ONE_FILE.has(err.code) : !['NotAllowedError', 'QuotaExceededError'].includes(err?.name));
/** Überspringen und merken – oder weiterwerfen */
function skipFile(path, err) {
  if (!onlyThisFile(err)) throw err;
  devLog('Ordner: übersprungen', path, String(err?.message ?? err));
  if (path) skipped.push(path);
}

/*
 * Zwei Plätze im Plugin für den Ordner: Beim Wechseln kommt der neue auf den freien. So geht die Auswahl sofort auf,
 * und der alte bleibt lesbar, bis zurückgeholt ist, was nur in ihm lag. `conf.slot` sagt, welcher gilt
 */
const SLOTS = ['', 'b'];

/**
 * Wo der gewählte Ordner liegt, zum Anzeigen: „Interner Speicher › Documents › WMap“. Android nennt Speicher und Pfad
 * nur bei Ordnern auf dem Gerät, bei anderen (Nextcloud, Drive …) steht die App davor. null: nicht bekannt
 * (Plugin vor 3.3.0)
 */
export function placeText(i) {
  if (i?.path) return i.path;
  if (!i?.doc) return null;
  if (i.authority === 'com.android.externalstorage.documents') {
    const [volume, rest = ''] = i.doc.split(/:(.*)/s);
    const where = volume === 'primary' ? [t('sync.folder.place.internal')] : volume === 'home' ? [t('sync.folder.place.internal'), 'Documents'] : [t('sync.folder.place.card')];
    return [...where, ...rest.split('/').filter(Boolean)].join(' › ');
  }
  return [i.app, i.name].filter(Boolean).join(' › ') || null;
}
let place = null;            // zuletzt vom Plugin genannt

const noAnswer = (path) => Object.assign(new Error(path ? t('sync.folder.error.no_answer_file', { file: path.split('/').pop() }) : t('sync.folder.error.no_answer')), { noAnswer: true });

async function call(cmd, args = {}) {
  const job = () => tauri.invoke(`plugin:folder|${cmd}`, args);
  if (!LIMIT[cmd]) return job();
  const own = cmd !== 'info' && cmd !== 'disconnect' && SLOTS.includes(args.slot ?? '');
  if (own && mute >= MUTE_MAX) throw noAnswer();
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(noAnswer(args.path)), hurry ? Math.min(HURRY_MS, LIMIT[cmd]) : LIMIT[cmd]); });
  try {
    const r = await Promise.race([job(), late]);
    if (own) mute = 0;
    return r;
  } catch (err) {
    if (err?.noAnswer && own) {
      mute += 1;
      if (args.path) silent.push(args.path);
      devLog(`Ordner: ${cmd} ohne Antwort`, args.path ?? '');
    }
    throw err;
  } finally { clearTimeout(timer); }
}

/** In der App: das Plugin „folder“ */
const nativeBackend = (slot = '') => ({
  // Keine Antwort heißt nicht „weg“: Darauf würde getrennt
  permission: async () => { const i = await call('info', { slot }).catch(() => null); if (i) place = placeText(i); return !i || i.connected ? 'granted' : 'gone'; },
  list: async () => (await call('list', { slot, all: true })).files.map((f) => ({ path: f.path, lastModified: f.modified || 0 })),
  read: async (path) => (await call('read', { slot, path })).text,
  bytes: async (path) => Uint8Array.from(atob((await call('read', { slot, path, binary: true })).data), (c) => c.charCodeAt(0)).buffer,
  write: async (path, text) => (await call('write', { slot, path, text })).modified || 0,
  remove: (path) => call('remove', { slot, path }).catch(() => {}),
  move: async (path, to) => (await call('rename', { slot, path, to })).modified || 0,
});

const freeSlots = async () => { for (const slot of SLOTS) await call('disconnect', { slot }).catch(() => {}); place = null; };

/** Im Browser: ein Ordner-Handle (File System Access API) */
function handleBackend(root) {
  const dirOf = async (path, create) => {
    const parts = path.split('/');
    const name = parts.pop();
    let dir = root;
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create });
    return [dir, name];
  };
  return {
    async permission(ask) {
      if (!root?.queryPermission) return 'granted';
      const opts = { mode: 'readwrite' };
      let p = await root.queryPermission(opts);
      if (p === 'prompt' && ask) p = await root.requestPermission(opts);
      return p;
    },
    async list() {
      const out = [];
      const walk = async (dir, prefix, depth) => {
        for await (const [name, h] of dir.entries()) {
          if (name.startsWith('.')) continue;
          const path = prefix + name;
          if (h.kind === 'directory') { if (depth < 5) await walk(h, `${path}/`, depth + 1); }
          // Steht in der Liste, lässt sich aber nicht öffnen (gerade verschoben, Platzhalter der Cloud): bleibt mit in
          // der Liste – ohne sie hielte der Abgleich die Tour für gelöscht
          else out.push({ path, lastModified: await h.getFile().then((f) => f.lastModified, (err) => { if (err?.name === 'NotAllowedError') throw err; return 0; }) });
        }
      };
      await walk(root, '', 0);
      return out;
    },
    async read(path) {
      const [dir, name] = await dirOf(path, false);
      return (await (await dir.getFileHandle(name)).getFile()).text();
    },
    async bytes(path) {
      const [dir, name] = await dirOf(path, false);
      return (await (await dir.getFileHandle(name)).getFile()).arrayBuffer();
    },
    async write(path, text) {
      const [dir, name] = await dirOf(path, true);
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      await w.write(text);
      await w.close();
      return (await fh.getFile()).lastModified;
    },
    async remove(path) {
      try { const [dir, name] = await dirOf(path, false); await dir.removeEntry(name); } catch { /* schon weg */ }
      // Leer gewordene Ordner gehen mit (removeEntry nimmt nur leere)
      const parts = path.split('/').slice(0, -1);
      try {
        for (; parts.length; parts.pop()) { const [dir, name] = await dirOf(parts.join('/'), false); await dir.removeEntry(name); }
      } catch { /* nicht leer */ }
    },
    async move(path, to) {
      const [dir, name] = await dirOf(path, false);
      const data = await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer();
      const [dir2, name2] = await dirOf(to, true);
      const fh = await dir2.getFileHandle(name2, { create: true });
      const w = await fh.createWritable();
      await w.write(data);
      await w.close();
      await this.remove(path);
      return (await fh.getFile()).lastModified;
    },
  };
}

const backendOf = (c) => testBackend ?? (c.cloud ? cloudBackend(c.cloud) : c.native ? nativeBackend(c.slot) : handleBackend(c.handle));

/* ── Verbinden, Stand ─────────────────────────────────────────────────────── */

export const folder = {
  /** Geht hier ein Ordner auf dem Gerät? (App immer, Browser nur Chrome/Edge) – eine Cloud geht überall */
  /** Datei einer eigenen Karte im Ordner (Karten/…) oder null */
  async mapFile(id) { return (await load())?.maps?.[id]?.path ?? null; },
  get supported() { return supportedSet ?? (nativeHere() || browserHere); },
  set supported(v) { supportedSet = v; },

  /** Selbst abgleichen: 'off', 'start' (beim Öffnen und nach Änderungen, Standard), 'every30' (dazu alle 30 min) */
  get auto() { const v = local.get(AUTO, 'start'); return v === true ? 'start' : v === false ? 'off' : v; },
  set auto(v) { local.set(AUTO, v); },

  /**
   * Wie alte Wege ganz in der App bleiben: 'all' oder Tage als Text ('30',
   * '90', '365'). Ältere liegen nur im Ordner (Karteikarte in der App) – außer
   * sie sind „offline verfügbar“ (pin). Gilt je Gerät.
   */
  get keep() { const v = String(local.get(KEEP, '30')); return v === 'all' || Number(v) > 0 ? v : '30'; },
  set keep(v) { local.set(KEEP, String(v)); },

  /** Läuft gerade ein Abgleich? (hier oder im Service Worker) */
  get busy() { return !!syncing || filling || remote.busy; },

  /** Wie weit? { i, n, since } – Dateien bzw. Einträge, seit wann (ms) – oder null */
  get progress() { return progress ?? remote.progress; },

  /** Stand für die Anzeige: { connected, name, permission, last, result, error, pending } */
  async info() {
    const c = await load();
    if (!c) return { connected: false };
    const permission = await backendOf(c).permission(false).catch(() => 'gone');
    if (permission === 'gone') { await this.disconnect({ keepStubs: true }); return { connected: false }; }
    return { connected: true, name: c.name, permission, last: c.last ?? null, result: c.result ?? null, error: c.error ?? null, pending: !!c.pending, skipped: c.skipped ?? [], inbox: c.inbox ?? [], broken: c.broken ?? {}, others: c.others ?? [], sweep: c.sweep ?? null, native: !!c.native, cloud: c.cloud ?? null, place: c.native ? place : null };
  },

  /**
   * Ordner auswählen (braucht einen Klick) und gleich abgleichen. Beim Wechseln kommt nach der Auswahl erst in die
   * App, was nur im alten lag (`onPicked`: gewählt, ab jetzt wird gearbeitet); `onMissing(n)`: so viele Touren waren nicht zu holen – trotzdem weiter? (sonst AbortError).
   * `cloud`: statt eines Ordners auf dem Gerät dieser Zugang (cloud.js, eingegeben in ui/cloud-connect.js)
   */
  async connect({ onMissing = null, onPicked = null, cloud = null } = {}) {
    const leave = async () => {
      if (!await load()) return;
      const n = await this.fillAll({ stop: true });
      if (n && onMissing && !await onMissing(n)) throw Object.assign(new Error('abgebrochen'), { name: 'AbortError' });
    };
    if (cloud) {
      onPicked?.();
      const old = (await load())?.cloud;
      const same = old && ['type', 'root', 'path'].every((k) => old[k] === cloud[k]);
      // Nur das Passwort neu: derselbe Ordner, alles Gemerkte gilt weiter
      if (same) Object.assign(conf, { cloud, error: null });
      else {
        await leave();
        if (nativeHere()) await freeSlots();
        await forgetCloud();
        conf = { id: KEY, cloud, name: [cloud.name, cloud.path].filter(Boolean).join(' › '), index: {}, last: null, result: null, error: null };
      }
      await persist();
      if (!same) local.set(DELETED, []);
      return this.sync({ interactive: true });
    }
    if (nativeHere()) {
      const old = await load();
      const slot = old?.native ? SLOTS.find((s) => s !== (old.slot ?? '')) : '';
      let r;
      try { r = await call('pick', { slot }); } catch (err) {
        if (/abgebrochen|cancel/i.test(String(err))) throw Object.assign(new Error('abgebrochen'), { name: 'AbortError' });
        throw new Error(String(err?.message ?? err));
      }
      onPicked?.();
      // Doch nicht gewechselt: der alte gilt weiter
      try { await leave(); } catch (err) { await call('disconnect', { slot }).catch(() => {}); throw err; }
      if (old?.native) await call('disconnect', { slot: old.slot ?? '' }).catch(() => {});
      if (old?.cloud) await forgetCloud();
      place = placeText(r);
      conf = { id: KEY, native: true, slot, name: r.name ?? t('sync.folder.fallback_name'), index: {}, last: null, result: null, error: null };
    } else {
      const handle = await window.showDirectoryPicker({ id: 'wmap', mode: 'readwrite', startIn: 'documents' });
      onPicked?.();
      // Der Browser zeigt den Dialog nur kurz nach dem Klick – darum erst jetzt
      await leave();
      conf = { id: KEY, handle, name: handle.name, index: {}, last: null, result: null, error: null };
    }
    await persist();
    local.set(DELETED, []);
    return this.sync({ interactive: true });
  },

  /**
   * Alle Karteikarten wieder ganz in die App holen (vor dem Trennen oder Wechseln des Ordners); meldet den
   * Fortschritt. Antwortet der Ordner nicht mehr, hört es bald auf. `stop`: einen laufenden Abgleich vorher
   * beenden. → Anzahl, die nicht zu holen war
   */
  async fillAll({ stop = false } = {}) {
    const sw = await viaSw();
    if (sw) return sw('sync:fill', { opts: { stop } });
    if (stop && running) running.stopped = true;
    const cards = (await tracks.all()).filter((x) => x.stub);
    if (!cards.length) return 0;
    const p = { i: 0, n: cards.length, since: Date.now(), what: 'fill' };
    const tell = () => dispatchEvent(new CustomEvent('wmap:folder-progress', { detail: { ...p } }));
    let missing = 0, k = 0;
    filling = true; hurry = true; mute = 0; silent = [];
    const worker = async () => {
      while (k < cards.length) {
        const card = cards[k]; k += 1;
        try { await tracks.putQuiet(await readTrack(card)); } catch { missing += 1; }
        p.i += 1;
        tell();
      }
    };
    tell();
    try { await Promise.all(Array.from({ length: READ_AHEAD }, worker)); } finally {
      filling = false; hurry = false; mute = 0;
      dispatchEvent(new CustomEvent('wmap:folder-progress', { detail: { done: true } }));
    }
    return missing;
  },

  /** Den verbundenen Ordner (bzw. einen Unterordner) im Dateimanager zeigen – nur in der App */
  async reveal(path = '') {
    const c = await load();
    if (!c?.native) throw new Error(t('sync.folder.error.app_only'));
    await call('reveal', { slot: c.slot ?? '', path });
  },

  /**
   * Trennen – vorher kommt alles, was nur im Ordner lag, in die App. `keepStubs`: ohne das (Ordner ist weg).
   * `onMissing(n)`: so viele Touren waren nicht zu holen – trotzdem trennen? → getrennt?
   */
  async disconnect({ keepStubs = false, onMissing = null } = {}) {
    if (!keepStubs && await load()) {
      const n = await this.fillAll({ stop: true });
      if (n && onMissing && !await onMissing(n)) return false;
    }
    const sw = await viaSw();
    if (sw) { await sw('sync:disconnect', { opts: { keepStubs: true } }); conf = null; return true; }
    if (running) running.stopped = true;
    if (conf?.native || nativeHere()) await freeSlots();
    if (conf?.cloud) await forgetCloud();
    conf = null;
    await kv.remove(KEY);
    await incoming.set('folder', []);
    local.set(DELETED, []);
    dispatchEvent(new CustomEvent('wmap:folder', { detail: { disconnected: true } }));
    return true;
  },

  /**
   * Entscheidung über neue Dateien, während noch gelesen wird (viele auf einmal, „wmap:folder-many“) – gilt für den
   * laufenden Abgleich; läuft keiner, für einen neuen
   */
  async decideNow(decide) {
    const sw = await viaSw();
    if (sw) return sw('sync:decide', { decide });
    if (!running) return this.sync({ decide });
    running.decide = { ...running.decide, ...decide };
    await persist(running);
    return syncing;
  },

  /** Eine neue Datei ansehen, bevor sie eingelesen ist → Weg wie aus parseGpx; wirft, wenn sie nicht zu lesen ist */
  async peek(path) {
    const c = await load();
    if (!c) throw new Error(t('sync.folder.error.not_connected'));
    const be = backendOf(c);
    if (await be.permission(false).catch(() => 'gone') !== 'granted') throw new Error(t('sync.folder.error.unreachable'));
    const [w] = parseGpx(await textOfFile(be, path));
    if (!w) throw new Error(t('sync.folder.error.file_unreadable'));
    return w;
  },

  /**
   * Abgleichen. Ohne `interactive` nur, wenn das Recht noch gilt – sonst
   * { needsPermission: true } (der Browser fragt nur nach einem Klick).
   * → { imported, written, removed, moved, inbox } oder null (nicht verbunden)
   *
   * `decide`: was mit neu entdeckten Dateien geschieht (siehe Kopf, „Neue Dateien“) –
   *   neue        { fresh: 'take' | 'skip' | 'later' | { hr, cad, pow, marks }, news: { Pfad: dasselbe } }
   *   zu Touren, die es schon gibt   { merge: 'best' | 'skip' | 'later' | { shape, hr, … }, merges: { Pfad: … } }
   *   beide (bis 2.3.1)              { rest, files }
   * 'skip': nach „Unbekannte Dateien/“; Haken mit false: bleibt weg. Gemerkt (c.decide), bis ein Abgleich
   * durch ist. Ohne Entscheidung bleiben sie liegen und stehen in `inbox`. `others`: siehe folder-inbox.js.
   */
  async sync({ interactive = false, decide = null } = {}) {
    const sw = await viaSw();
    if (sw) {
      // Im Browser fragt nur die Seite nach dem Recht (braucht den Klick) – danach darf er es auch
      const c = interactive ? await load() : null;
      const ask = c && !c.native ? await backendOf(c).permission(true).catch(() => 'denied') : null;
      const r = await sw('sync:folder', { opts: { decide } });
      // Er darf den Ordner nicht (Browser ohne dauerhafte Freigabe), die Seite schon: dann hier
      if (!r?.needsPermission) return r;
      const here = await load();
      if (!here || (ask ?? await backendOf(here).permission(false).catch(() => 'denied')) !== 'granted') return r;
    }
    // Mit Entscheidung: einen laufenden Abgleich erst zu Ende, dann eigens noch einmal
    // – ebenso einen, der aufhören soll (Ordner gewechselt)
    if (syncing && (decide || running?.stopped)) await syncing.catch(() => {});
    if (syncing) return syncing;
    // „Fertig“ erst melden, wenn `busy` nicht mehr gilt: Wer darauf neu zeichnet (pages/sync.js, dashboard.js),
    // fragt `folder.busy`
    syncing = run(interactive, decide).finally(() => {
      syncing = null;
      dispatchEvent(new CustomEvent('wmap:folder-progress', { detail: { done: true } }));
    });
    dispatchEvent(new CustomEvent('wmap:folder-progress', { detail: { busy: true } }));
    return syncing;
  },

  /**
   * Letzter Kartenausschnitt über den Ordner (WMap/Kartenausschnitt.json) –
   * beim Start der Karte gleich gelesen, ohne den ganzen Abgleich; nur ohne
   * Rückfrage (im Browser also nur, wenn das Recht noch gilt). → { center, zoom, pitch, bearing, at } | null
   */
  async readView() {
    const c = await load();
    if (!c) return null;
    const be = backendOf(c);
    if (await be.permission(false).catch(() => 'gone') !== 'granted') return null;
    try {
      const v = JSON.parse(await be.read(VIEW_FILE));
      return Array.isArray(v?.center) && Number.isFinite(v.zoom) && Number.isFinite(v.at) ? v : null;
    } catch { return null; }
  },

  /**
   * Ausschnitt in den Ordner – beim Verlassen der Karte (`now`) bzw. höchstens
   * alle 2 Minuten, damit der Cloud-Ordner nicht bei jeder Bewegung hochlädt.
   */
  async writeView(view, { now = false } = {}) {
    if (!view || (!now && Date.now() - viewWritten < VIEW_EVERY_MS)) return false;
    const text = JSON.stringify({ app: 'WMap', ...view }, null, 1);
    if (text === viewText) return false;
    const c = await load();
    if (!c) return false;
    const be = backendOf(c);
    if (await be.permission(false).catch(() => 'gone') !== 'granted') return false;
    viewWritten = Date.now();
    viewText = text;
    await be.write(VIEW_FILE, text).catch(() => { viewText = null; });
    return true;
  },

  /** Tests: Ordner im Speicher statt echtem Ordner ({ list, read, write, remove }, für FIT dazu bytes) */
  _useBackend(backend, name = 'Test') {
    testBackend = backend;
    conf = { id: KEY, name, index: {}, last: null, result: null, error: null };
  },
};

/* ── Abgleich ─────────────────────────────────────────────────────────────── */

/**
 * Zeitmessung um den Zugang: wie oft und wie lange aufgelistet, gelesen, geschrieben und gelöscht wurde.
 * Gelesen wird zu mehreren zugleich (READ_AHEAD) – die Lesezeit ist darum die Summe aller Aufrufe und kann
 * über der Gesamtdauer liegen. → { be, done() → { total, list, read, write, remove: [Anzahl, ms] } }
 */
function clocked(be) {
  const t0 = performance.now(), ops = { list: [0, 0], read: [0, 0], write: [0, 0], remove: [0, 0] };
  const wrap = (name) => async (...args) => {
    if (running?.stopped) throw new Error('beendet');
    const t = performance.now();
    // Hängt ein Aufruf, steht er im Protokoll, bevor er zurückkommt
    const stuck = setTimeout(() => devLog(`Ordner: ${name} wartet seit 5 s`, args[0] ?? ''), 5000);
    try { return await be[name](...args); } finally {
      clearTimeout(stuck);
      const ms = performance.now() - t;
      ops[name][0] += 1; ops[name][1] += ms;
      if (ms > 1000 || name === 'list') devLog(`Ordner: ${name} ${Math.round(ms)} ms`, args[0] ?? '');
    }
  };
  return {
    be: { ...be, permission: (...a) => be.permission(...a), list: wrap('list'), read: wrap('read'), bytes: (...a) => be.bytes(...a), ...(be.move ? { move: (...a) => be.move(...a) } : {}), write: wrap('write'), remove: wrap('remove') },
    done: () => ({ total: Math.round(performance.now() - t0), ...Object.fromEntries(Object.entries(ops).map(([k, [n, ms]]) => [k, [n, Math.round(ms)]])) }),
  };
}

async function run(interactive, decide = null) {
  const c = await load();
  if (!c) return null;
  const be = backendOf(c);
  if (await be.permission(interactive) !== 'granted') return { needsPermission: true };
  running = c;
  mute = 0; silent = []; skipped = [];
  try {
    // Bis zum Ende „angefangen“: bricht er ab, macht die nächste Seite weiter
    if (!c.pending && !testBackend) { c.pending = true; await persist(c); }
    // Über neue Dateien entschieden: gilt, bis ein Abgleich durch ist – auch wenn dieser abbricht (Seite gewechselt),
    // macht der nächste damit weiter, statt noch einmal zu fragen
    const { others: _o, ...choice } = decide ?? {};
    if (Object.keys(choice).length) {
      c.decide = choice;
      c.inbox = (c.inbox ?? []).filter((x) => (x.kind === 'merge' ? !(choice.merge || choice.merges?.[x.path] || choice.rest || choice.files?.[x.path]) : !(choice.fresh || choice.news?.[x.path] || choice.rest || choice.files?.[x.path])));
      await persist(c);
    }
    const watch = clocked(be);
    devLog('Abgleich beginnt');
    // Ein anderes Gerät hat dazwischen geschrieben (Cloud): mit dessen Stand noch einmal
    const out = await syncAll(c, watch.be, decide).catch((err) => {
      if (err?.code !== 'changed' || c.stopped) throw err;
      devLog('Abgleich: in der Cloud geändert, noch einmal');
      return syncAll(c, watch.be, decide);
    });
    if (c.stopped) return null;
    c.decide = null;
    c.looked = Date.now();
    out.times = watch.done();
    devLog('Abgleich fertig:', syncSummary(out), '·', syncTimes(out));
    c.last = Date.now();
    c.result = out;
    // Durch, aber einzelne Dateien wurden übersprungen: die Seite nennt sie
    c.error = null;
    c.skipped = [...new Set([...silent, ...skipped])];
    c.pending = false;
    await persist(c);
    c.inbox = out.inbox;
    c.broken = out.broken;
    c.others = out.others;
    if (decide?.others) c.sweep = decide.others === 'move';
    await persist(c);
    if (out.imported || out.removed || out.merged || out.settings === 'imported' || out.inbox.length || decide) dispatchEvent(new CustomEvent('wmap:folder', { detail: out }));
    // Neue Dateien, über die noch nicht entschieden ist: fragen (ui/folder-inbox.js)
    if (out.inbox.length && !decide) dispatchEvent(new CustomEvent('wmap:folder-inbox', { detail: { inbox: out.inbox } }));
    // Andere Dateien (keine Touren), über die noch nie entschieden wurde: einmal fragen
    if (out.others.length && c.sweep === undefined && !decide) dispatchEvent(new CustomEvent('wmap:folder-others', { detail: { others: out.others } }));
    return out;
  } catch (err) {
    if (c.stopped) return null;
    c.error = { at: Date.now(), message: String(err?.message ?? err) };
    devLog('Abgleich abgebrochen:', c.error.message);
    await persist(c);
    dispatchEvent(new CustomEvent('wmap:folder', { detail: { error: c.error } }));
    throw err;
  } finally {
    running = null;
    progress = null;
    syncTracks = null;
  }
}

const rev = (item) => item.updated ?? item.created ?? 0;

/** Kurzer Fingerabdruck des Inhalts (FNV-1a) */
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

async function syncAll(c, be, decide = null) {
  const base = '';
  progress = { i: 0, n: 0, since: Date.now(), what: 'list' };
  dispatchEvent(new CustomEvent('wmap:folder-progress', { detail: { ...progress } }));
  // Bis 2.2: alles lag im Unterordner „WMap“ – eine Ebene hoch
  const listed = await liftOld(c, be, await be.list());
  const at = (path) => listed.find((f) => f.path === path) ?? null;

  // Alte Ordnung: Gemerkt.json → Bus & Bahn/ und Lesezeichen.json
  const legacy = at(`${base}Gemerkt.json`);
  if (legacy) mergeSaved(await be.read(legacy.path).catch((err) => { if (be.strict && err?.code !== 'missing') throw err; return null; }));

  // Nur die Ordnung: Geplante Touren/, Aufgezeichnete Touren/, Bus & Bahn/ (und die Ordner bis 1.0)
  const inPlace = (path) => !path.startsWith(BROKEN_DIR) && (TOUR_FILE.test(path) || CONN_DIR.test(path));
  // Fest sortiert: bei Kopien bleibt so auf jedem Gerät dieselbe Datei – die ohne „ (2)“ zuerst
  // FIT zuletzt: Sie stehen oft für einen Weg, dessen WMap-Datei dann schon gelesen ist
  const order = (f) => [isFit(f.path) ? 1 : 0, plain(f.path), String(f.path.length).padStart(5, '0'), f.path].join('\n');
  const files = listed.filter((f) => inPlace(f.path)).map((f) => [order(f), f]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, f]) => f);
  const there = new Set(listed.map((f) => f.path));
  // Verzeichnis: Pfad (ab dem WMap-Ordner) → { id, kind, hash, rev }
  const manPath = `${base}${MANIFEST}`;
  let manText = null, manifest = {}, brokenThere = {};
  if (at(manPath)) {
    manText = await be.read(manPath).catch((err) => { if (be.strict && err?.code !== 'missing') throw err; return null; });
    try { const m = JSON.parse(manText); manifest = m.files ?? {}; brokenThere = m.broken ?? {}; } catch { manifest = {}; }
  }
  // Unbekannte Dateien: nach 30 Tagen weg (seit wann, steht im Verzeichnis und hier)
  const broken = {};
  for (const f of listed) {
    if (!f.path.startsWith(BROKEN_DIR)) continue;
    const since = Math.min(brokenThere[f.path] ?? Infinity, c.broken?.[f.path] ?? Infinity, Date.now());
    if (Date.now() - since > BROKEN_KEEP_MS) await be.remove(f.path).catch((err) => { skipFile(f.path, err); broken[f.path] = since; }); else broken[f.path] = since;
  }
  const locals = new Map();
  for (const t of await tracks.all()) locals.set(t.id, { kind: 'track', item: t });
  for (const t of tours.all()) locals.set(t.id, { kind: 'tour', item: t });
  for (const x of connections.all()) locals.set(x.id, { kind: 'conn', item: x });
  // Gelöscht: hier seit dem letzten Abgleich und auf allen Geräten (Gelöscht.json)
  const gonePath = `${base}Gelöscht.json`;
  const goneFile = at(gonePath);
  let goneThere = {};
  // Nicht lesbar (Cloud-Ordner hat sie noch nicht geholt): die Datei bleibt in diesem Lauf, wie sie ist – mit ihr
  // gingen die Einträge der anderen Geräte verloren. Lesbar, aber kaputt: neu schreiben
  let goneReadable = true;
  if (goneFile) {
    const text = await be.read(gonePath).catch(() => null);
    if (text === null) goneReadable = false;
    else { try { goneThere = JSON.parse(text).deleted ?? {}; } catch { /* kaputt: neu schreiben */ } }
  }
  const gone = { ...goneThere };
  const deletedHere = local.get(DELETED, []) ?? [];
  const revivedHere = local.get(REVIVED, []) ?? [];
  for (const id of deletedHere) gone[id] ??= Date.now();
  for (const id of revivedHere) delete gone[id];
  // Von Hand im Ordner gelöscht (Datei fehlt, hier bekannt): { Kennung: seit wann } – bleibt sie weg, kommt sie
  // nach MISSING_WAIT_MS in Gelöscht.json
  const missing = { ...(c.missing ?? {}) };
  for (const [id, when] of Object.entries(gone)) if (Date.now() - when > GONE_KEEP_MS) delete gone[id];
  const deleted = new Set(Object.keys(gone));
  const index = c.index ?? {};
  const next = {};
  const seen = new Set();
  const used = new Set([...files, ...listed.filter((f) => f.path.startsWith(BROKEN_DIR))].map((f) => f.path.toLowerCase()));
  const out = { imported: 0, written: 0, removed: 0, moved: 0, merged: 0, skipped: 0, inbox: [], broken, others: [] };
  const kept = new Map();     // Inhalt geparkter Dateien, falls die Entscheidung noch in diesem Lauf kommt (höchstens rund 40 MB)
  let keptSize = 0;
  const exact = new Set();    // in diesem Lauf aus dem Weg geschrieben: Datei und Weg stimmen sicher überein
  const waiting = {};         // neu entdeckt, noch nicht entschieden: Pfad → { at, item }
  // Entscheidung: neue Dateien (fresh, je Datei news) und Dateien zu vorhandenen Touren (merge, je Datei merges) –
  // `files`/`rest` gelten für beide (so fragte WMap bis 2.3.1). Gemerkt in c.decide, bis ein Abgleich durch ist
  // Kann noch während des Lesens kommen (folder.decideNow)
  const chosen = () => c.decide ?? null;
  const choiceFor = (path, kind = 'new') => (kind === 'merge'
    ? chosen()?.merges?.[path] ?? chosen()?.files?.[path] ?? chosen()?.merge ?? chosen()?.rest
    : chosen()?.news?.[path] ?? chosen()?.files?.[path] ?? chosen()?.fresh ?? chosen()?.rest) ?? null;
  const first = new Map();    // ID → erste Datei dazu { path, ours }
  const blocked = new Set();  // nicht lesbare, unbekannte Dateien (Pfad ohne „ (2)“)
  syncTracks = [...locals.values()].filter((e) => e.kind === 'track').map((e) => e.item);

  /*
   * Fortschritt melden und unterwegs speichern: Wer die Seite wechselt,
   * bricht den Abgleich ab – die nächste Seite macht dort weiter, statt
   * alle Dateien noch einmal zu lesen (Dateien im Index gelten als bekannt).
   */
  // Erst die Dateien; was danach noch zu schreiben ist, kommt am Ende dazu
  progress = { i: 0, n: files.length, since: Date.now(), what: 'files' };
  let told = 0, saved = Date.now(), shown = 0;
  const step = async () => {
    progress.i += 1;
    const now = Date.now();
    if (now - told > 250 || progress.i === progress.n) {
      told = now;
      dispatchEvent(new CustomEvent('wmap:folder-progress', { detail: { ...progress } }));
    }
    if (now - saved > 2000) {
      saved = now;
      c.index = { ...index, ...next };
      c.pending = true;
      await persist(c);
      // Schon Übernommenes zeigen (Meine Touren), nicht erst am Ende
      if (out.imported > shown) {
        shown = out.imported;
        dispatchEvent(new CustomEvent('wmap:folder', { detail: { partial: true, imported: out.imported } }));
      }
    }
  };

  /**
   * Schreiben und merken. Liegt die Datei nicht, wo sie hingehört, zieht sie
   * um – als WMap-Datei (eine fremde GPX-Datei wird dabei zu einer).
   */
  const put = async (path, entry, text, move = true) => {
    // Karteikarte: Die Datei entsteht aus ihrem jetzigen Inhalt und der Karteikarte (fullFrom unten)
    if (entry.item.stub) {
      const full = await fullFrom(entry.item, path);
      if (!full) { if (path && index[path]) next[path] = index[path]; return null; }
      text = serialize({ kind: 'track', item: full });
      await tracks.putQuiet({ ...entry.item, fhash: hash(text) });
    }
    text ??= serialize(entry);
    const want = pathOf(entry.kind, entry.item, base);
    let target = path;
    if (!path || (move && dirname(path) !== dirname(want))) {
      target = freePath(want, used);
      used.add(target.toLowerCase());
    }
    const modified = await be.write(target, text);
    if (path && target !== path) { await be.remove(path); out.moved += 1; }
    next[target] = { id: entry.item.id, kind: entry.kind, at: modified, hash: hash(text), rev: rev(entry.item), ours: true };
    if (entry.kind === 'track') exact.add(target);
    return target;
  };

  /*
   * Muss der Inhalt gelesen werden? Nein, wenn
   *   - die Datei bekannt ist und ihre Änderungszeit noch stimmt,
   *   - sie bekannt ist, der Ordner keine Zeit meldet und das Verzeichnis
   *     denselben Fingerabdruck nennt wie beim letzten Abgleich,
   *   - sie hier neu ist (Ordner neu verbunden), das Verzeichnis aber sagt:
   *     gleiche ID und gleicher Inhalt wie der Eintrag, den es hier schon gibt.
   */
  const entryIn = (f) => manifest[f.path.slice(base.length)] ?? null;
  const twinOf = (f) => {
    const man = entryIn(f);
    const mine = man && !index[f.path] ? locals.get(man.id) : null;
    return mine && mine.kind === man.kind && localHash(mine) === man.hash ? man : null;
  };
  const unread = (f) => {
    const known = index[f.path] ?? null;
    if (!known) return !!twinOf(f);
    if (f.lastModified && known.at) return f.lastModified === known.at;
    return entryIn(f)?.hash === known.hash;
  };
  // Vorauslesen: ein paar Dateien zugleich – jede einzeln zu holen dauert beim
  // ersten Abgleich (alles neu) sonst ewig
  const reading = new Map();
  const read = (path) => {
    if (!reading.has(path)) reading.set(path, (isFit(path) ? fitText(be, path) : be.read(path).then((t) => (typeof t === 'string' && TOUR_FILE.test(path) && !t.trim() ? null : t))).catch(() => null));
    return reading.get(path);
  };
  // Wartet auf eine Entscheidung und ist unverändert: nicht noch einmal lesen
  const parked = (f) => { const w = c.waiting?.[f.path]; return w && !index[f.path] && f.lastModified && w.at === f.lastModified && !choiceFor(f.path, w.item?.kind) ? w : null; };
  const toRead = files.filter((f) => !unread(f) && !parked(f)).map((f) => f.path);
  let ahead = 0;
  const textOf = async (path) => {
    const i = toRead.indexOf(path, Math.max(0, ahead - READ_AHEAD));
    for (; i >= 0 && ahead < Math.min(toRead.length, i + READ_AHEAD); ahead += 1) read(toRead[ahead]);
    const text = await read(path);
    reading.delete(path);
    return text;
  };

  /*
   * Sofort zeigen, was neu ist: Name und Datum aus der Liste des Ordners, noch ohne eine Datei zu öffnen
   * (data/incoming.js). Sind es viele, fragt die Seite gleich jetzt („Alle übernehmen“) – dann genügt ein Durchgang,
   * statt alles erst für die Frage und danach noch einmal zu lesen (folder.decideNow).
   */
  const keyOf = (path) => `folder:${path}`;
  const isNew = (f) => TOUR_FILE.test(f.path) && !TOUR_DIR.test(f.path) && !index[f.path] && !twinOf(f) && !locals.has(entryIn(f)?.id) && !deleted.has(entryIn(f)?.id);
  const fresh = files.filter(isNew);
  await incoming.set('folder', fresh.filter((f) => parked(f)?.item?.kind !== 'merge' && parked(f)?.item?.kind !== 'tour').map((f) => {
    const w = parked(f)?.item;
    return { key: keyOf(f.path), path: f.path, ...guessFile(f.path, f.lastModified), ...(w ? { name: w.name || guessFile(f.path).name, start: w.start, length: w.length, read: true } : {}) };
  }));
  const unknown = fresh.filter((f) => !parked(f) && !entryIn(f));
  if (unknown.length >= ASK_EARLY && !chosen()) dispatchEvent(new CustomEvent('wmap:folder-many', { detail: { n: unknown.length } }));

  /** Karteikarte + Datei im Ordner → der ganze Weg (null: Datei fehlt oder ist nicht lesbar) */
  const fullFrom = async (stub, path) => {
    const from = path ?? Object.keys(next).find((p) => next[p].id === stub.id) ?? Object.keys(index).find((p) => index[p].id === stub.id && there.has(p));
    const text = from ? await read(from).finally(() => reading.delete(from)) : null;
    try { const [t] = text ? parseGpx(text) : []; return t ? fromFile(stub, t) : null; } catch { return null; }
  };

  /** Datei verschieben (FIT bleibt, wie sie ist) → [neuer Pfad, Änderungszeit] */
  const moveTo = async (path, want) => {
    const target = freePath(want, used);
    used.add(target.toLowerCase());
    const at = await moveFile(be, path, target);
    out.moved += 1;
    return [target, at];
  };

  /** Lesbar, aber keine Tour darin: nach „Unbekannte Dateien/“ – dort bleibt sie 30 Tage */
  const toBroken = async (f) => {
    const [target] = await moveTo(f.path, BROKEN_DIR + f.path.slice(f.path.lastIndexOf('/') + 1));
    broken[target] = Date.now();
  };

  /*
   * Was keine Tour ist und nicht von WMap (Bilder, PDFs, Tabellen …): nach „Unbekannte Dateien/“ – aber erst,
   * wenn das einmal bestätigt ist (c.sweep bzw. decide.others = 'move'): Wer einen Ordner mit anderem Inhalt
   * verbindet, soll ihn nicht ungefragt leergeräumt finden. Bis dahin stehen sie in out.others.
   */
  const sweep = decide?.others ? decide.others === 'move' : c.sweep === true;
  for (const f of listed) {
    if (!foreign(f.path)) continue;
    used.add(f.path.toLowerCase());
    if (sweep) await toBroken(f).catch((err) => { skipFile(f.path, err); out.others.push(f.path); }); else out.others.push(f.path);
  }

  /** Die FIT-Datei bleibt und steht für den Weg `item` – an ihrem Platz (Jahr/Monat) */
  const stand = async (f, item, text, known = null, data = known?.data) => {
    let path = f.path, at = f.lastModified;
    const want = pathOf('track', item, base).replace(/\.gpx$/, '.fit');
    if (dirname(path) !== dirname(want)) [path, at] = await moveTo(path, want);
    // `data`: was die Datei an Messdaten hat – nur wenn der Weg hier genau das hat, darf er zur Karteikarte werden
    next[path] = { id: item.id, kind: 'track', at, hash: text !== null ? hash(text) : known?.hash, rev: rev(item), ours: false, fit: true, ...(data ? { data } : {}) };
    return path;
  };

  /*
   * Neue Datei, die kein Gerät kennt (von Hand hineingelegt, egal wohin: Export
   * der Uhr, Garmin, Komoot …). Was geschieht, sagt `decide` – ohne das bleibt
   * sie liegen und steht in out.inbox (die Seite fragt, ui/folder-inbox.js).
   *   ohne Zeiten      geplante Tour: als WMap-Datei unter „Geplante Touren/“
   *   neue Aufzeichnung  GPX wird zur WMap-Datei unter Jahr/Monat; FIT bleibt
   *                    FIT und zieht dorthin (stand)
   *   gibt es schon    zusammenführen – mit den Haken aus der Rückfrage bzw. bei
   *                    'best' mit dem Vorschlag (duplicates.js choices): Die
   *                    WMap-Datei des Wegs wird neu geschrieben, GPX geht, FIT
   *                    bleibt und steht für den Weg. Hat die Datei nichts
   *                    anderes, ist keine Frage nötig
   */
  const take = async (f, text, what) => {
    const fit = isFit(f.path), name = f.path.slice(f.path.lastIndexOf('/') + 1);
    let choice = choiceFor(f.path);
    const park = (item) => {
      out.inbox.push(item);
      waiting[f.path] = { at: f.lastModified, item };
      if (keptSize + text.length < 20e6) { kept.set(f.path, text); keptSize += text.length; }
      incoming.note(keyOf(f.path), item.kind === 'new' ? { name: item.name || guessFile(f.path).name, start: item.start, length: item.length, read: true } : null);
    };
    let go = choice && choice !== 'later' && choice !== 'skip';
    // „Nicht importieren“: nach „Unbekannte Dateien/“ – dort löscht WMap sie nach 30 Tagen
    const skip = async () => { await toBroken(f); out.skipped += 1; };
    if (what === 'tour') {
      const t = tourFromGpx(text, name);
      if (tours.all().some((x) => x.shape === t.shape && x.name === t.name)) { await be.remove(f.path); out.moved += 1; return; }
      if (choice === 'skip') { await skip(); return; }
      if (!go) { park({ path: f.path, file: name, name: t.name, length: t.stats?.length ?? 0, kind: 'tour', has: [] }); return; }
      const got = await importFile({ ...f, text, path: `Geplante Touren/${name}` }, null, null);
      const entry = got && await entryOf(got.id);
      if (!entry) return;
      first.set(got.id, { path: await put(null, entry, null), ours: true });
      seen.add(got.id);
      out.imported += 1;
      await be.remove(f.path);
      out.moved += 1;
      return;
    }
    const [t] = parseGpx(text);
    const twin = (syncTracks ?? []).find((x) => sameTrack(x, t));
    if (!twin) {
      if (choice === 'skip') { await skip(); return; }
      if (!go) { park({ path: f.path, file: name, name: t.name, start: t.start, length: t.length, kind: 'new', has: dataOf(t), look: { sport: t.sport ?? null, profile: t.profile ?? null } }); return; }
      // Abgewählte Messwerte (Haken aus „Auswählen“) kommen nicht mit
      const less = typeof choice === 'object' && Object.values(choice).includes(false) ? choice : null;
      const got = await importFile({ ...f, text, parsed: t, path: `Aufgezeichnete Touren/${name}` }, null, null, less);
      const entry = got && await entryOf(got.id);
      if (!entry) return;
      seen.add(got.id);
      out.imported += 1;
      // FIT mit weniger als in der Datei: Den Weg trägt eine WMap-Datei – die FIT-Datei bleibt daneben, ohne dass
      // aus ihr später wieder geholt wird, was abgewählt war
      if (fit && less) {
        first.set(got.id, { path: await put(null, entry, null), ours: true });
        await stand(f, entry.item, text);
      } else if (fit) first.set(got.id, { path: await stand(f, entry.item, text, null, dataKey(entry.item)), ours: false });
      else {
        first.set(got.id, { path: await put(null, entry, null), ours: true });
        await be.remove(f.path);
        out.moved += 1;
      }
      return;
    }
    // Gibt es schon – darüber wird für sich entschieden (nach den neuen, ui/folder-inbox.js)
    choice = choiceFor(f.path, 'merge');
    go = choice && choice !== 'later' && choice !== 'skip';
    if (choice === 'skip') { await skip(); return; }
    // Karteikarte: erst ganz holen – geht das gerade nicht, nächstes Mal
    const keep = twin.stub ? await fullFrom(twin, null) : twin;
    if (!keep) return;
    // Hat die Datei nur die gröbere Strecke und sonst nichts anderes, gibt es nichts zu fragen
    const list = offers(keep, t);
    if (list.length && !go) { park({ path: f.path, file: name, name: t.name, start: t.start, length: t.length, kind: 'merge', keep: { id: keep.id, name: keep.name, sport: keep.sport ?? null, profile: keep.profile ?? null }, list }); return; }
    let item = keep;
    if (list.length) {
      const merged = combine(keep, t, picksFor(list, choice));
      if (merged !== keep) {
        item = { ...merged, updated: Date.now() };
        await tracks.putQuiet(item);
        if (syncTracks) syncTracks = syncTracks.map((x) => (x.id === item.id ? item : x));
        if (locals.has(item.id)) locals.set(item.id, { kind: 'track', item });
        // Seine Datei ist in diesem Lauf schon durch: gleich neu schreiben. Hat er (noch) keine und bleibt hier
        // nur die FIT-Datei stehen, bekommt er eine – in ihr steht, was zusammenkam
        const own = Object.keys(next).find((p) => next[p].id === item.id && next[p].ours);
        if (own) await put(own, { kind: 'track', item }, null);
        else if (fit) { first.set(item.id, { path: await put(null, { kind: 'track', item }, null), ours: true }); seen.add(item.id); }
        out.merged += 1;
      }
    }
    if (fit) await stand(f, item, text);
    else { await be.remove(f.path); out.moved += 1; }
  };

  const unreadable = (f, known) => {
    skipped.push(f.path);
    if (known) { next[f.path] = known; seen.add(known.id); if (!first.has(known.id)) first.set(known.id, { path: f.path, ours: !!known.ours }); }
    else blocked.add(plain(f.path));
  };

  // Eingelesen, übernommen oder keine Tour: Die Vorab-Zeile geht – außer sie wartet noch auf eine Entscheidung
  const settle = (f) => { if (waiting[f.path]?.item?.kind !== 'new') incoming.note(keyOf(f.path), null); };
  let working = null;         // Kennung der Datei, die gerade dran ist
  const one = async (f) => {
    working = null;
    const w = parked(f);
    if (w) { out.inbox.push(w.item); waiting[f.path] = w; return; }
    const known = index[f.path] ?? null;
    const twin = known ? null : twinOf(f);
    const skip = unread(f);
    let text = null;
    if (!skip) text = await textOf(f.path);
    // Nicht lesbar (Cloud-Ordner hakt): bekannt bleibt bekannt – sonst hielte
    // das Gerät die Datei später für neu und schriebe sie nach dem Löschen zurück
    // und was nicht zu lesen war, wird in diesem Lauf nicht noch einmal daneben geschrieben
    if (!skip && text === null) { unreadable(f, known); return; }
    // FIT trägt keine Kennung: Sie steht im Verzeichnis (auf allen Geräten dieselbe)
    let id = (text !== null ? idIn(f.path, text) : null) ?? known?.id ?? twin?.id ?? (isFit(f.path) ? entryIn(f)?.id : null) ?? null;
    working = id;
    // Bekannt, aber der Eintrag fehlt hier (und ist nicht gelöscht): doch lesen und übernehmen
    if (text === null && id && !locals.has(id) && !deleted.has(id) && !seen.has(id)) {
      text = await textOf(f.path);
      if (text === null) { unreadable(f, known); return; }
      id = idIn(f.path, text) ?? id;
      working = id;
    }
    // Von WMap geschrieben (mit ID) – nur solche Dateien ziehen um
    const ours = text !== null ? !!idIn(f.path, text) : known ? !!known.ours : true;
    if (id && deleted.has(id)) {
      await be.remove(f.path);
      out.removed += 1;
      return;
    }
    if (id && seen.has(id)) {
      // Kopie: dieselbe Kennung noch einmal. Eigene Dateien bleiben einmal (die
      // erste nach Pfad); eine fremde Datei bleibt liegen und steht für den Eintrag
      if (ours && first.get(id)?.ours) { await be.remove(f.path); out.merged += 1; }
      else {
        const e = locals.get(id) ?? await entryOf(id);
        if (e) next[f.path] = { id, kind: e.kind, at: f.lastModified, hash: text !== null ? hash(text) : known?.hash, rev: rev(e.item), ours, ...(isFit(f.path) ? { fit: true } : {}) };
        if (ours) first.set(id, { path: f.path, ours });
      }
      return;
    }
    const mine = id ? locals.get(id) : null;

    if (!mine) {
      // Lesbar, aber keine Tour darin
      const what = text !== null ? kindOf(f.path, text) : null;
      if (text !== null && !what) { await toBroken(f); return; }
      // Neu hineingelegt – keine Kennung, keinem Gerät bekannt
      if (what !== 'conn' && !ours && !known && !id) { await take(f, text, what); return; }
      const got = await importFile({ ...f, text }, id, null);
      // FIT, die ein anderes Gerät schon eingeordnet hat: Kennung und Name, Art, Farbe aus dem Verzeichnis
      if (got && isFit(f.path)) {
        let item = (await entryOf(got.id)).item;
        const meta = entryIn(f)?.meta;
        if (meta) { item = { ...item, ...meta, updated: entryIn(f).rev ?? item.updated }; await tracks.putQuiet(item); }
        seen.add(got.id);
        first.set(got.id, { path: await stand(f, item, text, known, dataKey(item)), ours: false });
        out.imported += 1;
        return;
      }
      if (got) {
        // Fremde Datei zu einem Weg, den es schon gibt: steht für ihn (got.id ist dann seiner)
        const again = seen.has(got.id);
        seen.add(got.id);
        if (!first.has(got.id) || (ours && !first.get(got.id).ours)) first.set(got.id, { path: f.path, ours });
        if (!again && !locals.has(got.id)) out.imported += 1;
        const entry = await entryOf(got.id);
        // Eigene Dateien (mit WMap-ID) ziehen in die neue Ordnung um
        if (entry && ours && dirname(f.path) !== dirname(pathOf(entry.kind, entry.item, base))) {
          await put(f.path, entry, null);
        } else next[f.path] = { id: got.id, kind: got.kind, at: f.lastModified, hash: hash(text), rev: got.rev, ours };
      }
      return;
    }
    seen.add(id);
    first.set(id, { path: f.path, ours });
    if (isFit(f.path)) {
      // Die FIT-Datei ändert sich nie; Name, Art, Farbe stehen im Verzeichnis – das Neuere gilt
      let item = mine.item;
      const man = entryIn(f);
      if (man?.meta && (man.rev ?? 0) > rev(item)) {
        item = { ...item, ...man.meta, updated: man.rev };
        await tracks.putQuiet(item);
        locals.set(id, { kind: 'track', item });
        out.imported += 1;
      }
      // Hier kam etwas dazu, was die FIT-Datei nicht hat (Puls aus Health Connect …): Das trägt eine WMap-Datei
      if (known?.data && dataKey(item) !== known.data && !Object.values(next).some((v) => v.id === id && v.ours)) {
        const full = item.stub ? null : item;
        if (full) await put(null, { kind: 'track', item: full }, null);
      }
      await stand(f, item, text, known);
      return;
    }
    const r = rev(mine.item);
    const h = text === null ? (known?.hash ?? twin.hash) : hash(text);
    let fileNew, localNew;
    if (known) {
      fileNew = h !== known.hash;
      localNew = r !== known.rev;
    } else {
      // Noch nie abgeglichen (z. B. neues Gerät): gleich? Sonst zählt die Zeit
      const same = h === localHash(mine);
      fileNew = !same && f.lastModified > r + 60000;
      localNew = !same && !fileNew;
    }
    if (localNew && (!fileNew || r > f.lastModified)) {
      await put(f.path, mine, null);
      out.written += 1;
    } else if (fileNew) {
      // Auf einem anderen Gerät geändert
      const got = await importFile({ ...f, text }, id, mine.item);
      const entry = await entryOf(id);
      if (entry && dirname(f.path) !== dirname(pathOf(entry.kind, entry.item, base))) await put(f.path, entry, null);
      else next[f.path] = { id, kind: mine.kind, at: f.lastModified, hash: h, rev: got?.rev ?? r, ours };
      out.imported += 1;
    } else if (dirname(f.path) !== dirname(pathOf(mine.kind, mine.item, base))) {
      await put(f.path, mine, null);                   // falscher Platz (alte Ordnung, eigener Unterordner) → an seinen
    } else next[f.path] = { id, kind: mine.kind, at: f.lastModified, hash: h, rev: r, ours };
  };
  /*
   * Ging mit der Datei etwas schief (seit dem Auflisten weg, gesperrt …): Sie bleibt, wie sie zuletzt bekannt war, und
   * ihre Tour bleibt – weder gilt sie als gelöscht, noch wird sie in diesem Lauf ein zweites Mal geschrieben
   */
  const leave = (f, err) => {
    skipFile(f.path, err);
    const known = index[f.path] ?? null, id = working ?? known?.id;
    if (id && deleted.has(id)) { if (known) next[f.path] = known; return; }
    if (known && !Object.values(next).some((v) => v.id === known.id)) next[f.path] = known;
    if (id) { seen.add(id); if (!first.has(id)) first.set(id, { path: f.path, ours: !!known?.ours }); } else blocked.add(plain(f.path));
  };
  let current = null;
  for (const f of files) {
    if (current) settle(current);
    current = f;
    await step();
    try { await one(f); } catch (err) { leave(f, err); }
  }

  if (current) settle(current);
  // Die Entscheidung kam, während noch gelesen wurde: was bis dahin geparkt war, jetzt übernehmen
  for (const f of files) {
    const w = waiting[f.path];
    if (!w || !choiceFor(f.path, w.item.kind)) continue;
    const text = kept.get(f.path) ?? await read(f.path).finally(() => reading.delete(f.path));
    if (text === null) continue;
    delete waiting[f.path];
    out.inbox = out.inbox.filter((x) => x.path !== f.path);
    working = null;
    try { await take(f, text, kindOf(f.path, text)); } catch (err) { leave(f, err); }
    settle(f);
    await step();
  }

  /*
   * Dieselbe Aufzeichnung unter zwei Kennungen: dasselbe Training aus Health
   * Connect oder gleicher Start und gleiche Länge (sameTrack) – etwa weil die
   * App neu installiert und Health Connect noch einmal gelesen wurde, während
   * der Ordner die Wege schon hatte. Es bleibt die Datei mit der kleinsten
   * Kennung (auf jedem Gerät dieselbe Wahl), sonst der Eintrag, für den eine
   * fremde Datei steht, sonst die kleinste Kennung. Ihr Inhalt wird der
   * vollständigste der Gruppe (aus Health Connect vor einer wieder
   * eingelesenen Datei, mit Puls vor ohne), was nur die anderen hatten, kommt
   * dazu; deren Dateien gehen, ihre Kennungen stehen in Gelöscht.json –
   * andere Geräte löschen sie dann auch.
   */
  const rich = (t) => (t.kind !== 'gpx' ? 8 : 0) + (t.source?.health ? 4 : 0) + (hasValues(t) ? 2 : 0) + (t.stub ? 0 : 1);
  const pathsOf = (id) => Object.keys(next).filter((p) => next[p].id === id);
  for (const group of sameRecordings(await tracks.all())) try {
    const filed = (t, own) => pathsOf(t.id).some((p) => !!next[p].ours === own);
    const byId = (a, b) => (a.id < b.id ? -1 : 1);
    const keep = [...group].sort(byId).find((t) => filed(t, true)) ?? [...group].sort(byId).find((t) => filed(t, false)) ?? [...group].sort(byId)[0];
    const rest = group.filter((t) => t !== keep);
    // Karteikarten ganz holen, damit Puls & Co. beim Zusammenlegen mitkommen
    const whole = async (t) => (t.stub ? await fullFrom(t, null) ?? t : t);
    const base0 = await whole(keep);
    const all = [base0, ...await Promise.all(rest.map(whole))];
    const best = [...all].sort((a, b) => rich(b) - rich(a))[0];
    let item = best;
    for (const other of all) if (other !== best) item = merge(item, other);
    if ((item !== base0 || best !== base0) && !item.stub) {
      item = { ...item, id: keep.id, updated: Date.now() };
      await tracks.putQuiet(item);
      const own = pathsOf(keep.id).find((p) => next[p].ours);
      // Steht für ihn nur eine FIT-Datei, bekommt er eine WMap-Datei – in ihr steht, was zusammenkam
      if (own || pathsOf(keep.id).some((p) => next[p].fit)) await put(own ?? null, { kind: 'track', item }, null);
    }
    if (locals.has(keep.id)) locals.set(keep.id, { kind: 'track', item });
    for (const other of rest) {
      const paths = pathsOf(other.id);
      for (const p of paths) {
        if (next[p].ours) { await be.remove(p); delete next[p]; } else next[p] = { ...next[p], id: keep.id, rev: rev(item) };
      }
      // Andere Geräte kennen ihn unter dieser Kennung: dort auch löschen
      if (paths.length || Object.values(index).some((v) => v.id === other.id)) gone[other.id] = Date.now();
      await trackStore.remove(other.id);
      locals.delete(other.id);
      out.merged += 1;
    }
    // Der bleibende steht im Ordner (und sei es als fremde Datei): nicht noch einmal schreiben
    if (pathsOf(keep.id).length) seen.add(keep.id);
  } catch (err) { skipFile(pathsOf(group[0].id)[0], err); }

  progress.n += [...locals.keys()].filter((id) => !seen.has(id)).length;
  for (const [id, entry] of locals) {
    if (seen.has(id)) continue;
    await step();
    const byHand = !deleted.has(id) && Object.entries(index).some(([path, v]) => v.id === id && inPlace(path));
    if (deleted.has(id) || byHand) {
      // Auf einem Gerät gelöscht bzw. war schon im Ordner und ist dort weg
      if (byHand) missing[id] ??= Date.now();
      if (entry.kind === 'track') await tracks.removeQuiet(id);
      else if (entry.kind === 'conn') connections.removeQuiet(id);
      else tourRemoveQuiet(id);
      out.removed += 1;
      continue;
    }
    // Dazu lag vielleicht schon eine Datei da, die gerade nicht zu lesen war: nächstes Mal
    if (blocked.has(plain(pathOf(entry.kind, entry.item, base)))) continue;
    // Karteikarte ohne Datei (anderer Ordner verbunden): bleibt, wie sie ist – schreiben lässt sich nur der ganze Weg
    if (entry.item.stub) continue;
    try { await put(null, entry, null); out.written += 1; } catch (err) { skipFile(pathOf(entry.kind, entry.item, base), err); }
  }

  // Lesezeichen: eine Datei, je Eintrag gewinnt das Neuere
  const bmPath = `${base}Lesezeichen.json`;
  const bm = at(bmPath);
  const merged = mergePlaces(bm ? await readOrNew(be, bmPath) : null);
  if (merged.changed) await writeAnyway(be, bmPath, merged.text);
  await syncMaps(c, be, there);

  out.settings = await syncSettings(c, be, at(`${base}settings.json`), `${base}settings.json`);
  // Von Hand gelöscht und nach der Wartezeit immer noch weg: für alle Geräte gelöscht – auch für eins, das die
  // Datei nie im Ordner gesehen hat (neu verbunden) und sie sonst zurückschriebe. Ist sie wieder da, gilt sie
  const back = new Set(Object.values(next).map((v) => v.id));
  for (const [id, since] of Object.entries(missing)) {
    if (back.has(id)) delete missing[id];
    else if (Date.now() - since >= MISSING_WAIT_MS) { gone[id] = Date.now(); delete missing[id]; }
  }
  if (goneReadable && JSON.stringify(gone) !== JSON.stringify(goneThere)) {
    await be.write(gonePath, JSON.stringify({ app: 'WMap', note: 'Auf einem Gerät gelöscht – nicht wieder anlegen', deleted: gone }, null, 1));
  }
  if (legacy) await be.remove(legacy.path).catch((err) => skipFile(legacy.path, err));

  await shelve(next, be, out, exact);

  // Verzeichnis für alle Geräte: was jetzt im Ordner liegt. Was ein anderes
  // Gerät eingetragen hat und hier noch nicht angekommen ist (nicht in der
  // Liste, hier nie gesehen), bleibt stehen
  const files2 = {};
  for (const [path, v] of Object.entries(next)) {
    if (!inPlace(path)) continue;
    files2[path] = { id: v.id, kind: v.kind, hash: v.hash, rev: v.rev };
    if (v.fit) {
      const t = await tracks.get(v.id).catch(() => null);
      if (t) files2[path] = { ...files2[path], rev: rev(t), meta: Object.fromEntries(FIT_META.filter((k) => t[k] !== undefined && t[k] !== null).map((k) => [k, t[k]])) };
    }
  }
  for (const [rel, v] of Object.entries(manifest)) {
    // … ebenso, was in diesem Lauf übersprungen wurde (die Kennung einer FIT-Datei steht nur hier)
    if (!files2[rel] && (skipped.includes(base + rel) || (!there.has(base + rel) && !index[base + rel]))) files2[rel] = v;
  }
  const sorted = Object.fromEntries(Object.keys(files2).sort().map((k) => [k, files2[k]]));
  const manNext = JSON.stringify({ app: 'WMap', note: 'Verzeichnis für den Abgleich – wird von WMap geschrieben, nicht ändern', files: sorted, ...(Object.keys(broken).length ? { broken } : {}) }, null, 1);
  if (manNext !== manText) await writeAnyway(be, manPath, manNext);

  c.index = next;
  c.waiting = waiting;
  c.missing = missing;
  // Nur was dieser Lauf verarbeitet hat – was währenddessen dazukam, gilt beim nächsten. Ohne lesbare
  // Gelöscht.json bleibt alles stehen, bis es dort eingetragen ist
  if (goneReadable) {
    local.set(DELETED, (local.get(DELETED, []) ?? []).filter((id) => !deletedHere.includes(id)));
    local.set(REVIVED, (local.get(REVIVED, []) ?? []).filter((id) => !revivedHere.includes(id)));
  }
  return out;
}

/**
 * Eigene Karten nach „Karten/<Name>.geojson“ schreiben, wenn sich etwas geändert hat; hier gelöschte gehen auch dort.
 * Der Dateiname bleibt, auch wenn die Karte umbenannt wird: Sonst ginge ein Freigabelink darauf ins Leere.
 * Fremde Dateien in dem Ordner rührt WMap nicht an. c.maps: Kennung → { path, hash }
 */
async function syncMaps(c, be, there) {
  const all = await store('layers').all().catch(() => null);
  if (!all) return;
  const was = c.maps ?? {}, now = {}, used = new Set([...there].map((p) => p.toLowerCase()));
  for (const l of all.filter((x) => x.styled && x.source?.kind === 'own' && x.data?.features?.length)) {
    const text = toGeoJson(shareable(l)), print = hash(text);
    let path = was[l.id]?.path;
    if (path && was[l.id].hash === print && there.has(path)) { now[l.id] = was[l.id]; continue; }
    if (!path) path = freePath(`${MAPS_DIR}${String(l.name).replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'Karte'}.geojson`, used);
    used.add(path.toLowerCase());
    if (await writeAnyway(be, path, text)) now[l.id] = { path, hash: print }; else if (was[l.id]) now[l.id] = was[l.id];
  }
  for (const [id, v] of Object.entries(was)) if (!now[id] && there.has(v.path)) await be.remove(v.path).catch((err) => { skipFile(v.path, err); now[id] = v; });
  c.maps = now;
}

/**
 * In der App oder nur im Ordner (siehe Kopf): ältere Wege, deren Datei im
 * Ordner denselben Stand hat, werden zur Karteikarte; Karteikarten, die
 * wieder ganz da sein sollen (offline verfügbar, Einstellung geändert),
 * kommen aus dem Ordner zurück.
 */
async function shelve(next, be, out, exact = new Set()) {
  const keep = folder.keep;
  const limit = keep === 'all' ? -Infinity : Date.now() - Number(keep) * DAY_MS;
  // Die WMap-Datei des Wegs – sonst die FIT-Datei, die für ihn steht
  const pathOfId = new Map();
  for (const [path, v] of Object.entries(next)) if (v.kind === 'track' && v.ours && !pathOfId.has(v.id)) pathOfId.set(v.id, path);
  for (const [path, v] of Object.entries(next)) if (v.kind === 'track' && v.fit && !pathOfId.has(v.id)) pathOfId.set(v.id, path);
  out.shelved = 0;
  out.filled = 0;
  for (const t of await tracks.all()) {
    const path = pathOfId.get(t.id);
    const here = !!t.pin || t.start >= limit;
    if (!t.stub && !here && path && next[path].rev === rev(t)) {
      if (next[path].fit) {
        // FIT lässt sich nicht neu schreiben: Karteikarte nur, wenn die Datei alle Messdaten des Wegs hat
        if (!next[path].data || next[path].data !== dataKey(t)) continue;
      } else if (!exact.has(path)) {
        // Die Datei muss genau diesen Stand haben – sonst bliebe nichts Ganzes übrig.
        // Eine Datei aus einer älteren WMap (ohne alle Angaben) wird dafür erst neu geschrieben
        const text = trackGpx(t);
        if (next[path].hash !== hash(text)) {
          try { next[path] = { ...next[path], at: await be.write(path, text), hash: hash(text) }; } catch { continue; }
        }
      }
      await tracks.putQuiet(stubOf(t, next[path].hash));
      out.shelved += 1;
    } else if (t.stub && here && path) {
      try {
        const [parsed] = parseGpx(await textOfFile(be, path));
        if (parsed) { await tracks.putQuiet(fromFile(t, parsed)); out.filled += 1; }
      } catch { /* bleibt Karteikarte */ }
    }
  }
}

/**
 * Speicher voll (tracks.js makeRoom): die ältesten ganzen Wege, deren Datei im
 * Ordner genau diesen Stand hat, zur Karteikarte machen – ohne den Ordner
 * anzufassen. „Offline verfügbar“ Markiertes bleibt. → Anzahl, oder null,
 * wenn kein Ordner verbunden ist
 */
export async function shelveOldest(count = 10, exceptId = null) {
  const c = await load().catch(() => null);
  if (!c) return null;
  const known = new Map();
  for (const v of Object.values(c.index ?? {})) if (v.kind === 'track' && v.ours && !known.has(v.id)) known.set(v.id, v);
  let n = 0;
  for (const t of (await tracks.all()).reverse()) {
    if (n >= count) break;
    const v = known.get(t.id);
    if (t.stub || t.pin || t.id === exceptId || !v || v.rev !== rev(t) || v.hash !== hash(trackGpx(t))) continue;
    await tracks.putQuiet(stubOf(t, v.hash));
    n += 1;
  }
  return n;
}

/** Fingerabdruck dessen, was hier liegt – bei einer Karteikarte der der Datei, aus der sie entstand */
const localHash = (entry) => (entry.item.stub ? entry.item.fhash : hash(serialize(entry)));

/**
 * Karteikarte → der ganze Weg aus der Datei im verbundenen Ordner (für
 * tracks.full). Wirft, wenn der Ordner nicht verbunden oder die Datei nicht
 * zu lesen ist. `onStep(name, info)` meldet jeden Schritt, bevor er beginnt
 * (Zeitmessung in der Ansicht).
 */
export async function readTrack(stub, onStep) {
  onStep?.(t('sync.folder.step.load_setting'), { sync: !!progress });
  const c = await load();
  if (!c) throw new Error(t('sync.folder.error.not_connected'));
  const be = backendOf(c);
  onStep?.(t('sync.folder.step.check_folder'));
  if (await be.permission(false).catch(() => 'gone') !== 'granted') throw new Error(t('sync.folder.error.unreachable'));
  const paths = Object.keys(c.index ?? {}).filter((p) => c.index[p].id === stub.id);
  const path = paths.find((p) => c.index[p].ours) ?? paths[0];
  if (!path) throw new Error(t('sync.folder.error.file_missing'));
  onStep?.(t('sync.folder.step.read_file'), { path });
  const text = await textOfFile(be, path);
  onStep?.(t('sync.folder.step.evaluate'), { kb: Math.round(text.length / 1024) });
  const [parsed] = parseGpx(text);
  if (!parsed) throw new Error(t('sync.folder.error.file_unreadable'));
  return fromFile(stub, parsed);
}

/** Pfad ohne „ (2)“ und ohne Groß/klein – dieselbe Datei, ein zweites Mal geschrieben */
const plain = (path) => path.toLowerCase().replace(/ \(\d+\)(\.\w+)$/, '$1');

/**
 * Wege, die dieselbe Aufzeichnung sind: dasselbe Training aus Health Connect
 * oder gleicher Start und gleiche Länge (sameTrack). → Gruppen ab zwei
 */
export function sameRecordings(list) {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const groups = [], byHealth = new Map();
  for (const t of sorted) {
    let g = t.source?.health ? byHealth.get(t.source.health) : null;
    for (let i = groups.length - 1; !g && i >= 0 && groups[i].at(-1).start > t.start - 5000; i -= 1) {
      if (groups[i].some((x) => sameTrack(x, t))) g = groups[i];
    }
    if (g) g.push(t); else { g = [t]; groups.push(g); }
    if (t.source?.health) byHealth.set(t.source.health, g);
  }
  return groups.filter((g) => g.length > 1);
}

/** Inhalt einer Tourendatei als GPX-Text – FIT wird dafür gelesen und umgesetzt */
const textOfFile = (be, path) => (isFit(path) ? fitText(be, path) : be.read(path));

/** Was ein Weg an Messdaten hat (Punkte, Puls, Frequenz, Leistung) – auch von der Karteikarte */
const dataKey = (t) => `${t.stub ? t.n : t.times?.length ?? 0}|${['hr', 'cad', 'pow'].filter((k) => (t.stub ? t.has?.includes(k) : hasValues(t, k))).join(',')}`;

/** FIT-Datei aus dem Ordner → GPX-Text ohne Kennung (eine fremde Datei wie ein Garmin-Export); '' = keine Tour darin */
async function fitText(be, path) {
  const bytes = await be.bytes(path);
  // Leer: noch nicht da (Cloud-Ordner) – nicht kaputt
  if (!bytes?.byteLength) throw new Error('leer');
  try {
    const [t] = parseFit(bytes, path.slice(path.lastIndexOf('/') + 1));
    return t ? trackGpx(t).replace(/<keywords>[^<]*<\/keywords>/, '') : '';
  } catch { return ''; }   // lesbar, aber keine Tour darin: kaputt (kindOf)
}

/** Dateiinhalt → WMap-ID (GPX: Stichwort wmap:ID, Verbindung: id im JSON) */
function idIn(path, text) {
  if (!text) return null;
  if (/\.json$/i.test(path)) { try { return JSON.parse(text).id ?? null; } catch { return null; } }
  return text.match(/<keywords>[^<]*\bwmap:([\w-]+)/)?.[1] ?? null;
}

async function entryOf(id) {
  const t = await tracks.get(id).catch(() => null);
  if (t) return { kind: 'track', item: t };
  const tour = tours.all().find((x) => x.id === id);
  if (tour) return { kind: 'tour', item: tour };
  const conn = connections.get(id);
  return conn ? { kind: 'conn', item: conn } : null;
}

/* Löschen ohne Meldung (sonst merkt sich der Abgleich es als „in WMap gelöscht“) */
const trackStore = store('tracks');
function tourRemoveQuiet(id) {
  const list = local.get('wmap.tours', []).filter((t) => t.id !== id);
  local.set('wmap.tours', list);
}

/* ── Einstellungen: settings.json ─────────────────────────────────────────── */

/** Was auf allen Geräten gleich sein soll – nicht: Konten, Verlauf, Kartenausschnitt */
const SETTINGS = [
  'wmap.theme', 'wmap.look', 'wmap.looks', 'wmap.nav.zoom', 'wmap.nav.3d', 'wmap.voice', 'wmap.muted', 'wmap.offline', 'wmap.datasaver',
  'wmap.contribute', 'wmap.osm.anon', 'wmap.history', 'wmap.routePrefs', 'wmap.profile', 'wmap.myname',
  'wmap.lapsize', 'wmap.lapcols', 'wmap.chart', 'wmap.tankerkoenig', 'wmap.units', 'wmap.clock',
];

function snapshot() {
  const v = {};
  for (const k of SETTINGS) {
    const raw = local.raw(k);
    if (raw !== null) v[k] = raw;
  }
  return v;
}

/**
 * Hier geändert (seit dem letzten Abgleich) → Datei schreiben; nur dort
 * geändert → übernehmen. Beim ersten Abgleich eines Geräts gilt die Datei.
 * → 'imported' | 'written' | null
 */
/**
 * Lesezeichen und Einstellungen: Lässt sich die Datei auch beim zweiten Mal nicht lesen → null, dann schreibt dieses
 * Gerät seinen Stand hinein, damit wieder ein gültiger drinsteht. Lesezeichen anderer Geräte kommen mit deren
 * nächstem Abgleich zurück, bei den Einstellungen gilt dann dieses Gerät.
 */
async function readOrNew(be, path) {
  for (let tries = 0; ; tries += 1) {
    try { return await be.read(path); } catch (err) {
      if (tries && be.strict && err?.code !== 'missing') throw err;
      if (tries || err?.noAnswer) { devLog('Ordner: nicht lesbar, schreibe neu:', path); return null; }
    }
    await new Promise((r) => { setTimeout(r, 2000); });
  }
}

/** Schreiben; antwortet der Ordner dabei nicht, läuft der Abgleich weiter (die Seite nennt die Datei) → geschrieben? */
const writeAnyway = (be, path, text) => be.write(path, text).then(() => true, (err) => { skipFile(path, err); return false; });

/**
 * Einstellungen: je Einstellung zusammenführen, nie die ganze Datei überschreiben. Erst wird gelesen, was im
 * Ordner steht; verglichen wird mit dem Stand des letzten Abgleichs (`settingsSnap`):
 *   nur im Ordner geändert   → hier übernehmen
 *   nur hier geändert        → kommt in die Datei, alles andere dort bleibt stehen
 *   beides geändert          → die Änderung von hier gilt (sie ist die jüngste Handlung an diesem Gerät)
 * Beim ersten Abgleich (kein Stand) gilt der Ordner; was dort fehlt, kommt von hier dazu.
 */
async function syncSettings(c, be, file, path) {
  const mine = snapshot();
  let theirs = null;
  if (file) {
    const text = await readOrNew(be, path);
    try { theirs = JSON.parse(text); } catch { /* kaputt: neu schreiben */ }
  }
  const their = theirs?.values && typeof theirs.values === 'object' ? theirs.values : null;
  let base = null;
  try { base = c.settingsSnap ? JSON.parse(c.settingsSnap) : null; } catch { base = null; }
  if (!their) {
    const updated = Date.now();
    if (!await writeAnyway(be, path, JSON.stringify({ app: 'WMap', updated, values: mine }, null, 1))) return null;
    c.settingsAt = updated;
    c.settingsSnap = JSON.stringify(mine);
    return 'written';
  }
  // Was die Datei sonst noch trägt (Einstellungen einer neueren WMap), bleibt stehen
  const merged = { ...their };
  let took = false;
  for (const k of SETTINGS) {
    const m = mine[k], t = typeof their[k] === 'string' ? their[k] : undefined;
    if (m === t) continue;
    const changedHere = base ? m !== base[k] : t === undefined;
    if (changedHere) {
      if (m === undefined) delete merged[k]; else merged[k] = m;
    } else {
      took = true;
      local.setRaw(k, t === undefined ? null : t);
    }
  }
  const sorted = (o) => JSON.stringify(Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])));
  let wrote = false;
  if (sorted(merged) !== sorted(their)) {
    const updated = Date.now();
    await be.write(path, JSON.stringify({ app: 'WMap', updated, values: merged }, null, 1));
    c.settingsAt = updated;
    wrote = true;
  } else c.settingsAt = theirs.updated;
  c.settingsSnap = JSON.stringify(snapshot());
  return took ? 'imported' : wrote ? 'written' : null;
}

/* ── Pfade ────────────────────────────────────────────────────────────────── */

const clean = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'ohne Namen';
const pad = (x) => String(x).padStart(2, '0');
const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const dirname = (p) => p.slice(0, p.lastIndexOf('/') + 1);

// Neue und alte Ordnung (bis 1.0: Geplant/, Abgeschlossen/<Jahr>/)
const TOUR_DIR = /(^|\/)(Geplante Touren|Geplant)\//;
const TRACK_DIR = /(^|\/)(Aufgezeichnete Touren|Abgeschlossen)\//;
const CONN_DIR = /(^|\/)Bus & Bahn\/[^/]+\.json$/i;
// Was abgeglichen wird – Pfad ab dem WMap-Ordner
const TOUR_FILE = /\.(gpx|fit)$/i;
const isFit = (path) => /\.fit$/i.test(path);
const BROKEN_DIR = 'Unbekannte Dateien/';
// Eigene Karten (data/own-map.js) als GeoJSON – nur geschrieben, nie gelesen: zum Freigeben und als Sicherung
const MAPS_DIR = 'Karten/';
// Eigene Erweiterungen und Ebenen: liest data/plugin-folders.js, der Abgleich lässt sie in Ruhe
export const EXT_DIR = 'Erweiterungen/';
const BROKEN_KEEP_MS = 30 * DAY_MS;
// Was WMap selbst in den Ordner schreibt (neben Touren und Verbindungen)
const OWN_FILES = new Set([MANIFEST, VIEW_FILE, 'Gelöscht.json', 'Lesezeichen.json', 'Gemerkt.json', 'settings.json'].map((n) => n.toLowerCase()));
/** Weder Tour noch von WMap – gehört nicht in den Ordner */
const foreign = (path) => !TOUR_FILE.test(path) && !CONN_DIR.test(path) && !OWN_FILES.has(path.toLowerCase()) && !path.startsWith(BROKEN_DIR) && !path.startsWith(MAPS_DIR) && !path.startsWith(EXT_DIR);
// Was zu einer FIT-Datei im Verzeichnis steht (die Datei selbst bleibt, wie die Uhr sie schrieb)
const FIT_META = ['name', 'sport', 'profile', 'color', 'hidden', 'description'];

/** Verschieben: über den Zugang, sonst (ältere App, Tests) lesen, schreiben, löschen – das geht nur mit Text */
async function moveFile(be, path, to) {
  if (be.move) { try { return await be.move(path, to); } catch (err) { if (isFit(path)) throw err; } }
  if (isFit(path)) throw new Error(t('sync.folder.error.move_needs_app'));
  const at = await be.write(to, await be.read(path));
  await be.remove(path);
  return at;
}

/**
 * Bis 2.2 lag alles im Unterordner „WMap“ des gewählten Ordners. Jetzt liegt es
 * direkt darin: Der Inhalt zieht eine Ebene hoch (was es oben schon gibt, bleibt
 * oben), die gemerkten Pfade ziehen mit. → Liste mit den neuen Pfaden
 */
async function liftOld(c, be, listed) {
  const OLD = 'WMap/';
  const strip = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([p, v]) => [p.startsWith(OLD) ? p.slice(OLD.length) : p, v]));
  if (Object.keys(c.index ?? {}).some((p) => p.startsWith(OLD))) c.index = strip(c.index);
  if (!listed.some((f) => f.path.startsWith(OLD))) return listed;
  const there = new Set(listed.map((f) => f.path.toLowerCase()));
  const out = listed.filter((f) => !f.path.startsWith(OLD));
  const old = listed.filter((f) => f.path.startsWith(OLD));
  // Mit Fortschritt („Ziehe um … 40 von 243“) und zu viert zugleich – im Cloud-Ordner dauert jede Datei
  progress = { i: 0, n: old.length, since: Date.now(), what: 'lift' };
  const tell = () => dispatchEvent(new CustomEvent('wmap:folder-progress', { detail: { ...progress } }));
  tell();
  const one = async (f) => {
    const to = f.path.slice(OLD.length);
    let target = to;
    if (there.has(to.toLowerCase())) {
      // Oben liegt schon eine (ein anderes Gerät war schneller): Die Dateien von WMap selbst gibt es einmal,
      // eine Tour bekommt einen freien Namen
      if (!TOUR_FILE.test(to) && !foreign(to)) { await be.remove(f.path); return; }
      target = freePath(to, there);
    }
    there.add(target.toLowerCase());
    const at = await moveFile(be, f.path, target);
    if (target === to && c.index?.[to]) c.index[to] = { ...c.index[to], at };
    out.push({ path: target, lastModified: at });
  };
  let next = 0, saved = Date.now();
  const worker = async () => {
    while (next < old.length) {
      const f = old[next]; next += 1;
      // Bleibt liegen und zieht beim nächsten Mal um – in der Liste steht sie trotzdem, sonst gälte sie als gelöscht
      await one(f).catch((err) => { skipFile(f.path, err); out.push({ path: f.path.slice(OLD.length), lastModified: 0 }); });
      progress.i += 1;
      tell();
      // Unterwegs merken: Bricht der Umzug ab, kennt der nächste Lauf die schon umgezogenen
      if (Date.now() - saved > 3000) { saved = Date.now(); await persist(c); }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

/** Was in der Datei steckt: 'track' (mit Zeiten), 'tour', 'conn' – oder null: keine Tour darin */
function kindOf(path, text) {
  if (CONN_DIR.test(path)) { try { const c = JSON.parse(text); return c?.id && Array.isArray(c.legs) ? 'conn' : null; } catch { return null; } }
  try {
    if (!tourFromGpx(text, path)) return null;
    return /<trkpt[^>]*>(?:(?!<\/trkpt>)[\s\S])*<time>/.test(text) && parseGpx(text)[0] ? 'track' : 'tour';
  } catch { return null; }
}

function pathOf(kind, item, base = 'WMap/') {
  if (kind === 'track') {
    const d = new Date(item.start);
    return `${base}Aufgezeichnete Touren/${d.getFullYear()}/${pad(d.getMonth() + 1)} ${MONTHS[d.getMonth()]}/${day(item.start)} ${clean(item.name || 'Weg')}.gpx`;
  }
  if (kind === 'conn') {
    const d = new Date(item.dep);
    const name = [item.from?.label, item.to?.label].map((x) => String(x ?? '').split(',')[0]).join(' → ');
    return `${base}Bus & Bahn/${day(item.dep)} ${pad(d.getHours())}.${pad(d.getMinutes())} ${clean(name)}.json`;
  }
  return `${base}Geplante Touren/${clean(item.name || 'Tour')}.gpx`;
}

/** Gleicher Name schon vergeben? → „… (2).gpx“ */
function freePath(path, used) {
  if (!used.has(path.toLowerCase())) return path;
  for (let n = 2; ; n += 1) {
    const p = /\.\w+$/.test(path) ? path.replace(/(\.\w+)$/, ` (${n})$1`) : `${path} (${n})`;
    if (!used.has(p.toLowerCase())) return p;
  }
}

/* ── Dateien hin und her ──────────────────────────────────────────────────── */

function serialize({ kind, item }) {
  if (kind === 'track') return trackGpx(item);
  if (kind === 'conn') return JSON.stringify({ app: 'WMap', kind: 'connection', ...item }, null, 1);
  return toGpx(item, coordsOf(item.shape), () => null);
}

/**
 * Datei → Weg, Tour oder Verbindung. Unter „Aufgezeichnete Touren/“ immer ein
 * Weg, unter „Geplante Touren/“ eine Tour, unter „Bus & Bahn/“ eine
 * Verbindung, sonst: mit Zeitstempeln ein Weg. → { id, kind, rev } oder null
 */
async function importFile(f, id, before = null, less = null) {
  try {
    if (CONN_DIR.test(f.path)) {
      const c = JSON.parse(f.text);
      if (!c?.id || !Array.isArray(c.legs)) return null;
      const { app: _a, kind: _k, ...conn } = c;
      const item = { ...conn, updated: conn.updated ?? f.lastModified };
      connections.putQuiet(item);
      return { id: item.id, kind: 'conn', rev: item.updated };
    }
    const isTour = before ? !('start' in before) : TOUR_DIR.test(f.path) ? true : TRACK_DIR.test(f.path) ? false : !/<trkpt[^>]*>(?:(?!<\/trkpt>)[\s\S])*<time>/.test(f.text);
    if (isTour) {
      const t = tourFromGpx(f.text, f.path);
      if (!t) return null;
      // Ordner neu verbunden: dieselbe Tour nicht doppelt
      // gleicher Verlauf und gleicher Name – nur der Verlauf wäre zu grob (dieselbe Runde zweimal geplant)
      const twin = !before && !id && tours.all().find((x) => x.shape === t.shape && x.name === t.name);
      if (twin) return { id: twin.id, kind: 'tour', rev: rev(twin) };
      const tour = { ...t, id: id ?? before?.id ?? tours.newId(), created: before?.created ?? f.lastModified, updated: f.lastModified || Date.now(), preview: before?.shape === t.shape ? before.preview : null };
      tours.put(tour);
      return { id: tour.id, kind: 'tour', rev: tour.updated };
    }
    const [read] = f.parsed ? [f.parsed] : parseGpx(f.text);
    if (!read) return null;
    const t = withoutData(read, less);
    // Fremde Datei (ohne Kennung) zu einem Weg, den es schon gibt: bleibt der Weg.
    // Eine Datei mit Kennung wird immer ihr eigener Eintrag – dieselbe Aufzeichnung
    // unter zwei Kennungen legt der Abgleich danach zusammen (sameRecordings)
    const all = syncTracks ?? await tracks.all();
    const twin = !before && !id && all.find((x) => sameTrack(x, t));
    if (twin) return { id: twin.id, kind: 'track', rev: rev(twin), file: t };
    const source = before?.source || t.source ? { ...before?.source, ...t.source } : undefined;
    const track = { ...unstub(before), ...t, id: id ?? before?.id ?? t.id, ...(source ? { source } : {}), updated: f.lastModified || Date.now() };
    // Neue fremde Datei (Uhr, App): bekommt einen Namen aus Art, Gegend und Tageszeit (data/auto-name.js)
    if (!before && !id && (isFit(f.path ?? '') || !/<keywords>[^<]*\bwmap:/.test(f.text))) track.nameAuto = 'pending';
    await tracks.putQuiet(track);
    syncTracks?.push(track);
    return { id: track.id, kind: 'track', rev: track.updated };
  } catch { return null; }
}

/** GPX → Tour: Verlauf aus dem Track, die gesetzten Punkte aus den Wegpunkten */
export function tourFromGpx(text, path = '') {
  const doc = parseXml(text);
  if (doc.querySelector('parsererror')) return null;
  const pts = [...doc.querySelectorAll('trkpt, rtept')];
  if (pts.length < 2) return null;
  const coords = pts.map((p) => [+p.getAttribute('lon'), +p.getAttribute('lat')]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const ele = pts.map((p) => parseFloat(p.querySelector('ele')?.textContent ?? ''));
  let length = 0, ascent = 0, descent = 0, last = null;
  for (let i = 1; i < coords.length; i += 1) length += distance(coords[i - 1], coords[i]);
  for (const e of ele) {
    if (!Number.isFinite(e)) continue;
    // Kleine Schwankungen (Messrauschen) nicht mitzählen
    if (last === null) last = e;
    else if (e - last > 3) { ascent += e - last; last = e; } else if (last - e > 3) { descent += last - e; last = e; }
  }
  const keywords = doc.querySelector('metadata > keywords')?.textContent ?? '';
  const wpts = [...doc.querySelectorAll('gpx > wpt')].map((p) => [+p.getAttribute('lon'), +p.getAttribute('lat')]);
  const ours = /\bwmap:/.test(keywords);
  const fixed = !ours || /\bwmap-fixed\b/.test(keywords) || wpts.length < 2;
  const trk = doc.querySelector('trk, rte');
  const name = doc.querySelector('metadata > name')?.textContent?.trim() || trk?.querySelector(':scope > name')?.textContent?.trim()
    || path.split('/').pop().replace(/\.gpx$/i, '');
  const type = trk?.querySelector(':scope > type')?.textContent?.trim();
  return {
    name, description: doc.querySelector('metadata > desc')?.textContent?.trim() ?? '',
    profile: ['hike', 'walk', 'road', 'tour', 'gravel', 'mtb', 'drive'].includes(type) ? type : 'hike',
    points: fixed ? simplifyTo(coords, 20) : wpts, shape: shapeOf(coords), fixed,
    stats: { length: Math.round(length), time: null, ascent: Math.round(ascent), descent: Math.round(descent) },
  };
}

/* ── Automatisch: nach Änderungen kurz warten, dann abgleichen ────────────── */

let timer = null;
let soonDone = [];
addEventListener('wmap:data', (e) => {
  // Vom Service Worker gemeldet: dort schon vermerkt und abgeglichen
  if (e.detail?.remote) return;
  const id = e.detail?.id;
  if (id && e.detail.removed) local.set(DELETED, [...new Set([...local.get(DELETED, []), id])]);
  // Wieder angelegt (ZIP einspielen, Import, Bearbeiten): nicht mehr als gelöscht führen
  else if (id) {
    local.set(DELETED, (local.get(DELETED, []) ?? []).filter((x) => x !== id));
    local.set(REVIVED, [...new Set([...(local.get(REVIVED, []) ?? []), id])].slice(-500));
  }
  // Gleicht der Service Worker ab: gleich ihm sagen – er wartet selbst kurz, und ein Seitenwechsel verliert nichts
  viaSw().then((sw) => (sw ? sw('sync:soon') : later())).catch(() => {});
});
function later() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    // Health Connect holt gerade viele Wege: erst danach, einmal für alle
    if (bulk.active) { later(); return; }
    await syncing?.catch(() => {});
    const done = soonDone;
    soonDone = [];
    try {
      if (!await load()) { local.set(DELETED, []); return; }
      if (folder.auto !== 'off') await folder.sync().catch(() => { /* steht als Fehler auf der Seite „Sicherung & Synchronisation“ */ });
    } finally { done.forEach((r) => r()); }
  }, 2500);
}

/** Nach einer Änderung (Service Worker, „sync:soon“): kurz warten, dann abgleichen – fertig, wenn er durch ist */
export function syncSoon() {
  return new Promise((resolve) => { soonDone.push(resolve); later(); });
}

/* ── Ohne Ordner-Zugriff (Firefox, Safari): Dateien laden und teilen ──────── */

/**
 * GPX-Dateien einlesen – einzeln oder ein ganzer Ordner (<input webkitdirectory>).
 * Was es schon gibt (gleiche WMap-ID oder gleicher Weg), bleibt einmal.
 * → { imported, skipped }
 */
export async function importLoose(fileList) {
  const sw = await viaSw();
  const list = [...fileList];
  // Echte Dateien (<input>) gehen an den Service Worker – den Pfad im Ordner extra, er geht beim Übergeben verloren
  if (sw && list.every((f) => f instanceof File)) return sw('sync:import', { files: list.map((file) => ({ file, path: file.webkitRelativePath })) });
  const known = new Set([...(await tracks.all()).map((t) => t.id), ...tours.all().map((t) => t.id)]);
  const all = await tracks.all();
  const out = { imported: 0, skipped: 0 };
  for (const file of fileList) {
    if (!/\.gpx$/i.test(file.name)) continue;
    const text = await file.text();
    const wmapId = text.match(/<keywords>[^<]*\bwmap:([\w-]+)/)?.[1] ?? null;
    if (wmapId && known.has(wmapId)) { out.skipped += 1; continue; }
    const path = (file.webkitRelativePath || file.name).split('/').slice(file.webkitRelativePath ? 1 : 0).join('/');
    const probe = /<trkpt[^>]*>(?:(?!<\/trkpt>)[\s\S])*<time>/.test(text) && !TOUR_DIR.test(path) ? parseGpx(text)[0] : null;
    if (probe && all.some((t) => sameTrack(t, probe))) { out.skipped += 1; continue; }
    const got = await importFile({ path, text, lastModified: file.lastModified }, wmapId);
    if (got) { known.add(got.id); out.imported += 1; if (probe) all.push(probe); }
  }
  if (out.imported) dispatchEvent(new CustomEvent('wmap:folder', { detail: out }));
  return out;
}

/**
 * Einmal aus einem Ordner importieren, ohne ihn zu verbinden. Browser: die
 * Dateien aus <input webkitdirectory>; App (ohne `fileList`): Ordnerdialog
 * über das Plugin, eigener Platz „import“, danach wieder freigegeben.
 * Liegt eine wmap-sicherung.json darin (ausgepackter Export), kommt alles
 * daraus, sonst die GPX-Dateien. → { imported, skipped }
 */
export async function importFolder(fileList = null) {
  const sw = await viaSw();
  if (fileList) {
    const list = [...fileList];
    if (sw && list.every((f) => f instanceof File)) return sw('sync:import', { files: list.map((file) => ({ file, path: file.webkitRelativePath })) });
    return importFiles(list);
  }
  let picked;
  try { picked = await call('pick', { slot: 'import' }); } catch (err) {
    if (/abgebrochen|cancel/i.test(String(err))) throw Object.assign(new Error('abgebrochen'), { name: 'AbortError' });
    throw new Error(String(err?.message ?? err));
  }
  // Gewählt wird hier, eingelesen im Service Worker (die Dateien holt er über die Seite, core/tauri.js)
  if (sw) return sw('sync:import-slot', { name: picked.name ?? t('sync.folder.fallback_name') });
  return importSlot(picked.name ?? t('sync.folder.fallback_name'));
}

/** App: den eben gewählten Ordner (Platz „import“) einlesen, danach freigeben */
export async function importSlot(name) {
  try {
    const { files } = await call('list', { slot: 'import' });
    return await importFiles(files.map((f) => ({
      name: f.path.split('/').pop(),
      webkitRelativePath: `${name}/${f.path}`,
      lastModified: f.modified || Date.now(),
      text: async () => (await call('read', { slot: 'import', path: f.path })).text,
    })));
  } finally {
    await call('disconnect', { slot: 'import' }).catch(() => {});
  }
}

/** Dateien einlesen – mit wmap-sicherung.json alles daraus, sonst die GPX-Dateien */
export async function importFiles(files) {
  const full = files.find((f) => /^wmap-sicherung[^/]*\.json$/i.test(f.name));
  if (full) {
    const n = await restore(await full.text());
    dispatchEvent(new CustomEvent('wmap:folder', { detail: { imported: n } }));
    return { imported: n, skipped: 0 };
  }
  return importLoose(files);
}

/* ── Export als ZIP: dieselbe Ordnung wie im verbundenen Ordner ───────────── */

/**
 * Geplante und aufgezeichnete Touren als GPX, Bus & Bahn und Lesezeichen als
 * JSON, dazu die vollständige Sicherung (WMap/wmap-sicherung.json – mit allem,
 * was die Dateien nicht fassen). → Blob
 */
export async function zipBackup({ format = 'gpx' } = {}) {
  const used = new Set();
  // `format` 'fit': aufgezeichnete Touren als FIT (Format der Sportuhren) – geplante haben keine Zeiten und bleiben GPX.
  // Wieder einspielen lässt sich beides: Alles steht in wmap-sicherung.json
  const entry = (kind, item) => {
    const fit = format === 'fit' && kind === 'track';
    const path = freePath(fit ? pathOf(kind, item).replace(/\.gpx$/, '.fit') : pathOf(kind, item), used);
    used.add(path.toLowerCase());
    return { path, data: fit ? new Uint8Array(trackFit(item)) : serialize({ kind, item }), date: new Date(item.updated ?? item.created ?? item.start ?? Date.now()) };
  };
  const files = [
    ...tours.all().map((t) => entry('tour', t)),
    // Karteikarten ganz holen; was nicht zu holen ist, steht nur in der Sicherung (als Karteikarte)
    ...(await tracks.allFull()).list.filter((t) => !t.stub).map((t) => entry('track', t)),
    ...connections.all().map((x) => entry('conn', x)),
    { path: 'WMap/Lesezeichen.json', data: mergePlaces(null).text, date: new Date() },
    { path: 'WMap/wmap-sicherung.json', data: await backup(), date: new Date() },
  ];
  return makeZip(files);
}

/**
 * ZIP einspielen: mit wmap-sicherung.json alles daraus, sonst die GPX-Dateien
 * (auch ein gezippter Ordner von woanders). → Anzahl übernommen
 */
export async function restoreZip(file) {
  const sw = await viaSw();
  if (sw && file instanceof Blob) return sw('sync:restore-zip', { file });
  const entries = await readZip(file);
  const json = entries.find((e) => /(^|\/)wmap-sicherung[^/]*\.json$/i.test(e.path));
  if (json) return restore(await json.text());
  const gpx = await Promise.all(entries.filter((e) => /\.gpx$/i.test(e.path)).map(async (e) => {
    const text = await e.text();
    return { name: e.path.split('/').pop(), webkitRelativePath: e.path.includes('/') ? e.path : '', lastModified: Date.now(), text: async () => text };
  }));
  return (await importLoose(gpx)).imported;
}

/** „3 übernommen, 2 gespeichert“ */
export function syncSummary(r) {
  if (!r) return '';
  // (Wie viele nur noch als Karteikarte in der App liegen, steht auf der Seite – nicht in jeder Meldung)
  const parts = [r.imported && t('sync.summary.imported', { n: r.imported }), r.written && t('sync.summary.written', { n: r.written }), r.removed && t('sync.summary.removed', { n: r.removed }),
    r.moved && t('sync.summary.moved', { n: r.moved }), r.merged && t('sync.summary.merged', { n: r.merged }), r.skipped && t('sync.summary.skipped', { n: r.skipped }), r.settings === 'imported' && t('sync.summary.settings')].filter(Boolean);
  return parts.length ? parts.join(', ') : t('sync.summary.nothing');
}

/** Wie lange der Abgleich gedauert hat und womit: „4,2 s – auflisten 0,3 s · 93 gelesen 2,8 s · …“ */
export function syncTimes(r) {
  const times = r?.times;
  if (!times) return '';
  const s = (ms) => { const d = ms < 9950 ? 1 : 0; return `${(ms / 1000).toLocaleString(locale, { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false })} ${t('common.units.s')}`; };
  const parts = [times.list[0] && t('sync.times.list', { time: s(times.list[1]) }), times.read[0] && t('sync.times.read', { n: times.read[0], time: s(times.read[1]) }),
    times.write[0] && t('sync.times.write', { n: times.write[0], time: s(times.write[1]) }), times.remove[0] && t('sync.times.remove', { n: times.remove[0], time: s(times.remove[1]) })].filter(Boolean);
  return `${s(times.total)}${parts.length ? ` – ${parts.join(' · ')}` : ''}`;
}

/**
 * Still abgleichen – wenn verbunden, erlaubt und je nach Einstellung
 * (`periodic`: der 30-Minuten-Takt). Beim Öffnen einer Seite höchstens alle
 * 5 Minuten: WMap besteht aus mehreren Seiten, sonst liefe der Abgleich bei
 * jedem Wechsel neu an. Eigene Änderungen gehen ohnehin gleich in den Ordner
 * (wmap:data), ein abgebrochener Abgleich wird sofort fertig gemacht.
 */
/** Liegt etwas im Ordner, was dieses Gerät nicht kennt? Nur die Liste, keine Datei */
async function somethingNew() {
  const c = await load();
  if (!c || Date.now() - Math.max(c.looked ?? 0, c.last ?? 0) < LOOK_EVERY_MS) return false;
  c.looked = Date.now();
  const list = await backendOf(c).list().catch(() => []);
  return list.some((f) => TOUR_FILE.test(f.path) && !f.path.startsWith(BROKEN_DIR) && !c.index?.[f.path] && !c.waiting?.[f.path]);
}

export async function autoFolderSync({ periodic = false, look = false } = {}) {
  const mode = folder.auto;
  if (periodic && mode !== 'every30') return null;
  const i = await folder.info().catch(() => null);
  if (!i?.connected || i.permission !== 'granted') return null;
  const aborted = i.pending && !i.error;
  // Abgebrochen (Seite gewechselt): immer fertig machen, auch wenn „Aus“ gewählt ist
  if (mode === 'off' && !aborted) return null;
  if (!periodic && !aborted && Date.now() - Math.max(i.last ?? 0, i.error?.at ?? 0) < AUTO_EVERY_MS && !(look && await somethingNew().catch(() => false))) return null;
  return folder.sync().catch(() => null);
}
