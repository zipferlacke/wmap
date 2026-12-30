/**
 * Reihenfolge der Kartenkacheln (nur Service Worker, sw-app.js). Bei gutem Netz lädt alles gleichzeitig. Bei schlechtem
 * teilen sich die Kacheln eine schmale Leitung; dann geht es der Reihe nach:
 *   0  grobe Kartenkachel (bis Zoom 12, map/slow-net.js): deckt mit einer Datei den ganzen Bildschirm ab
 *   1  feine Kartenkacheln: alle Straßen, Geschäfte, Hausumrisse
 *   2  Höhen (Mapterhorn): je Kachel ein Mehrfaches der Karte
 *   3  Vorladen der Strecke (sw-app.js prefetch)
 * Was schlechtes Netz ist, messen die Kartenkacheln selbst: Bytes je Zeit, solange welche unterwegs sind.
 */
const SLOW = 190;           // kB/s, darunter schlecht (≈ 1,5 Mbit/s)
const FAST = 320;           // kB/s, darüber wieder gut – mit Abstand, damit es nicht hin und her springt
const WAIT = 1200;          // ms: so lange darf es dauern, bevor geurteilt wird
const MIN_BYTES = 40000;    // weniger sagt über das Tempo nichts aus
const LIMIT = [4, 4, 1, 3]; // gleichzeitig je Stufe
const STUCK = 20000;        // ms: hängt eine Kachel so lange, hält sie die übrigen nicht mehr auf

const conn = self.navigator?.connection;
const guess = () => /2g|3g/.test(conn?.effectiveType ?? '');

let slow = guess();
let queue = [];             // { rank, go }
const active = [0, 0, 0, 0];
let timer = null;
const yielding = new Set();

const tell = async () => {
  for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ type: 'net', slow });
};
function setSlow(value) {
  if (value === slow) return;
  slow = value;
  // Was schon läuft und warten kann, macht den Kartenkacheln Platz und stellt sich wieder an
  if (slow && active[0] + active[1]) for (const stop of yielding) stop();
  tell();
  later();
}
export const isSlow = () => slow;
// Anderes Netz (WLAN ↔ Mobilfunk): von vorn
conn?.addEventListener?.('change', () => { span = null; if (guess() !== slow) setSlow(guess()); });

/* ── Tempo ─────────────────────────────────────────────────────────────────── */

let span = null;            // { t, bytes, open, timer } – so lange am Stück Kartenkacheln unterwegs sind

function begin() {
  if (!span) {
    const s = { t: performance.now(), bytes: 0, open: 0 };
    s.timer = setTimeout(() => judge(s), WAIT);
    span = s;
  }
  span.open += 1;
  return span;
}
function judge(s) {
  const ms = performance.now() - s.t;
  const rate = s.bytes / ms;                                           // Bytes je ms = kB/s
  // Der Zeitgeber darf ein paar Millisekunden zu früh kommen
  if (ms >= WAIT - 20 && rate < SLOW) setSlow(true);
  else if (s.bytes >= MIN_BYTES && rate > FAST) setSlow(false);
}
function finish(s) {
  s.open -= 1;
  judge(s);
  if (s.open) return;
  clearTimeout(s.timer);
  if (span === s) span = null;
}

/* ── Warteschlange ─────────────────────────────────────────────────────────── */

// Kurz warten: MapLibre fragt die feinen Kacheln einen Augenblick vor der groben an
const later = () => { timer ??= setTimeout(() => { timer = null; pump(); }, 30); };

function pump() {
  // Das zuletzt Gewünschte zuerst: Nach dem Verschieben zählt der neue Ausschnitt
  for (let i = queue.length - 1; i >= 0; i -= 1) {
    const { rank, go } = queue[i];
    if (slow) {
      const before = active.slice(0, rank).some(Boolean) || queue.some((q) => q.rank < rank);
      if (before || active[rank] >= LIMIT[rank]) continue;
    }
    queue.splice(i, 1);
    active[rank] += 1;
    go();
  }
}

/** Warten, bis `rank` an der Reihe ist → Funktion, die den Platz wieder freigibt */
async function turn(rank, signal) {
  if (!slow) active[rank] += 1;
  else {
    await new Promise((resolve, reject) => {
      const item = { rank, go: resolve };
      queue.push(item);
      signal?.addEventListener('abort', () => { queue = queue.filter((q) => q !== item); later(); reject(signal.reason); }, { once: true });
      later();
    });
  }
  let done = false;
  const free = () => { if (done) return; done = true; clearTimeout(stuck); active[rank] -= 1; if (queue.length) later(); };
  const stuck = setTimeout(free, STUCK);
  return free;
}

const NEXT = Symbol('wieder anstellen');

/** Kachel holen, wenn sie dran ist. `rank` siehe oben; gemessen wird, solange Kartenkacheln (0 und 1) unterwegs sind */
export async function fetchInTurn(req, rank, opts) {
  for (;;) {
    const free = await turn(rank, req.signal);
    const ctl = new AbortController();
    const quit = () => ctl.abort(req.signal.reason);
    const yieldNow = () => ctl.abort(NEXT);
    if (req.signal?.aborted) quit(); else req.signal?.addEventListener('abort', quit, { once: true });
    if (rank >= 2) yielding.add(yieldNow);
    const s = rank < 2 ? begin() : null;
    try {
      const res = await fetch(req, { ...opts, signal: ctl.signal });
      // Erst ganz geladen gibt sie den Platz frei
      const body = await read(res);
      return new Response(res.status === 204 ? null : body, { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch (e) {
      if (ctl.signal.reason !== NEXT) throw e;
    } finally {
      req.signal?.removeEventListener('abort', quit);
      yielding.delete(yieldNow);
      if (s) finish(s);
      free();
    }
  }
}

/** Antwort lesen und dabei mitzählen */
async function read(res) {
  const parts = [];
  let size = 0, counted = 0;
  const count = (n) => { if (span) span.bytes += n; counted += n; };
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.byteLength;
    count(value.byteLength / 2);        // hier schon entpackt, übertragen wird etwa die Hälfte
  }
  count((Number(res.headers.get('content-length')) || size) - counted);
  return new Blob(parts);
}
