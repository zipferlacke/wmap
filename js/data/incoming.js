/**
 * Touren, die WMap schon kennt, aber noch nicht eingelesen hat: neue Dateien im verbundenen Ordner und Trainings aus
 * Health Connect. Beide nennt eine schnelle Liste (Dateinamen bzw. Trainings) – so stehen auch 150 auf einmal sofort
 * unter „Aufgezeichnete Touren“, eingelesen werden sie danach im Hintergrund. Tippt man vorher auf eine, holt die Seite
 * genau diese (pages/wege.js openIncoming).
 *
 *   Zeile: { key: 'folder:<Pfad>' | 'health:<ID>', from, name, start (ms, aus dem Namen geschätzt, bis `read`), end?, length?,
 *            path? | session?, read?: schon gelesen, wartet auf die Entscheidung (ui/folder-inbox.js) }
 *
 * Eigener Eintrag in IndexedDB, nicht bei den Wegen: Der Abgleich hielte sie sonst für welche. Jede Änderung meldet
 * „wmap:incoming“ (auch aus dem Service Worker, js/sw/sync.js), gebündelt höchstens alle 400 ms.
 */
import { store } from './db.js';

const kv = store('kv');
const KEY = 'incoming';
let rows = null, timer = null, writing = Promise.resolve();

async function mine() {
  rows ??= new Map(((await kv.get(KEY).catch(() => null))?.rows ?? []).map((x) => [x.key, x]));
  return rows;
}
function flush() {
  clearTimeout(timer);
  timer = null;
  const list = [...(rows ?? new Map()).values()];
  writing = writing.then(() => kv.put({ id: KEY, rows: list })).catch(() => {}).then(() => dispatchEvent(new CustomEvent('wmap:incoming', { detail: { n: list.length } })));
  return writing;
}
const soon = () => { timer ??= setTimeout(flush, 400); };

export const incoming = {
  /** Was gerade aussteht – frisch aus der Datenbank (die Seite liest, was der Service Worker schreibt) */
  all: async () => (await kv.get(KEY).catch(() => null))?.rows ?? [],
  /** Alle Zeilen einer Quelle ersetzen, sofort sichtbar */
  async set(from, list) {
    const m = await mine();
    const had = [...m.values()].some((x) => x.from === from);
    if (!had && !list.length) return;
    for (const [k, x] of m) if (x.from === from) m.delete(k);
    for (const x of list) m.set(x.key, { ...x, from });
    await flush();
  },
  /** Beim Einlesen: Genaueres eintragen (`more`) bzw. austragen (null) */
  async note(key, more) {
    const m = await mine();
    if (!m.has(key)) return;
    if (more) m.set(key, { ...m.get(key), ...more }); else m.delete(key);
    soon();
  },
};

const DATE = /(?:^|\D)((?:19|20)\d\d)[-_. ]?([01]\d)[-_. ]?([0-3]\d)(?:[T_ -]*([0-2]\d)[-_.: ]?([0-5]\d)(?:[-_.: ]?[0-5]\d)?)?(?!\d)/;
/** Name und Zeit einer Datei, ohne sie zu öffnen: Datum aus dem Dateinamen, sonst die Änderungszeit */
export function guessFile(path, modified) {
  const file = path.slice(path.lastIndexOf('/') + 1).replace(/\.(gpx|fit)$/i, '');
  const m = DATE.exec(file);
  const at = m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 12), +(m[5] ?? 0)).getTime() : NaN;
  const name = file.replace(DATE, ' ').replace(/[_\s]+/g, ' ').replace(/^[\s.-]+|[\s.-]+$/g, '');
  return { name: name || file, start: Number.isFinite(at) ? at : modified || Date.now() };
}
