/**
 * Schlechtes Netz: Die Karte bleibt flach und kommt der Reihe nach. Das Tempo misst der Service Worker an den Kacheln
 * (js/sw/tile-queue.js, dort auch die Reihenfolge); ohne ihn gilt, was der Browser meint (navigator.connection).
 *
 *   slowNet()              ist das Netz gerade schlecht?
 *   mountSlowNet(map)      zuerst eine grobe Kachel über den ganzen Ausschnitt; 3D-Häuser aus, bis das Netz wieder gut ist
 *   „wmap:net“             Ereignis auf window, wenn es wechselt
 */
const conn = navigator.connection;
const guess = () => /2g|3g/.test(conn?.effectiveType ?? '');
const sw = navigator.serviceWorker ?? null;
let slow = guess();

function set(value) {
  if (value === slow) return;
  slow = value;
  dispatchEvent(new CustomEvent('wmap:net', { detail: { slow } }));
}
export const slowNet = () => slow;

/** Zoomstufe der groben Kacheln: eine deckt 16 feine ab, mit den größeren Straßen, Wasser und Ortsnamen */
const COARSE = 12;

/**
 * MapLibre zeigt eine gröbere Kachel, solange die feine fehlt, holt sie aber nicht von selbst. Hier kommt sie dazu: Der
 * Service Worker lädt sie vor den feinen, so steht nach einer einzigen Datei schon die Karte
 */
function addCoarse(map) {
  if (!slow) return;
  const tiles = map.style?.tileManagers?.openmaptiles;
  if (!tiles?._inViewTiles || !tiles._source?.loaded?.()) return;
  for (const id of tiles._inViewTiles.getAllIds()) {
    const tile = tiles._inViewTiles.getTileById(id);
    if (!tile || tile.hasData() || tile.tileID.canonical.z <= COARSE) continue;
    let covered = false;
    for (let z = tile.tileID.overscaledZ - 1; z >= COARSE - 3 && !covered; z -= 1) covered = !!tiles.getTile(tile.tileID.scaledTo(z));
    if (!covered) tiles._addTile(tile.tileID.scaledTo(COARSE));
  }
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  sw?.addEventListener('message', (e) => { if (e.data?.type === 'net') set(e.data.slow); });
  sw?.controller?.postMessage({ type: 'net' });
  conn?.addEventListener?.('change', () => { if (!sw?.controller) set(guess()); });
}

export function mountSlowNet(map) {
  listen();
  // „dataloading“ je Kachel: gleich nach der ersten feinen, danach ist der Ausschnitt schon abgedeckt
  let asked = false;
  map.on('sourcedataloading', (e) => {
    if (!slow || asked || e.sourceId !== 'openmaptiles' || !e.tile) return;
    asked = true;
    queueMicrotask(() => { asked = false; try { addCoarse(map); } catch { /* andere MapLibre-Fassung: dann ohne */ } });
  });
  const flat = () => {
    // Sonst wirft MapLibre die grobe Kachel wieder weg, bevor sie da ist
    map.cancelPendingTileRequestsWhileZooming = !slow;
    // Nicht mitten in der Navigation: Häuser, die bei jedem Funkloch kommen und gehen, lenken ab
    if (!document.body.classList.contains('navigating')) map.wmapBuildings?.setSlow(slow);
  };
  flat();
  addEventListener('wmap:net', () => {
    flat();
    try { addCoarse(map); } catch { /* wie oben */ }
  });
  map.on('moveend', flat);
  // Die Häuser entstehen erst im selben Ereignis (map.js)
  map.once('load', () => queueMicrotask(flat));
}
