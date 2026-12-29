// Reihenfolge der Kacheln (js/sw/tile-queue.js): node test/tile_queue.mjs
import assert from 'node:assert/strict';

const told = [];
globalThis.self = { navigator: {}, clients: { matchAll: async () => [{ postMessage: (m) => told.push(m) }] } };
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
let log = [], open = {}, ms = 0, bytes = 0;
globalThis.fetch = async (req, { signal }) => {
  log.push(req.url);
  await new Promise((ok, no) => {
    const t = setTimeout(ok, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); log.push(`${req.url} ab`); no(signal.reason); });
  });
  return new Response(new Uint8Array(bytes), { headers: { 'content-length': String(bytes) } });
};
const { fetchInTurn, isSlow } = await import('../js/sw/tile-queue.js');
const get = (url, rank) => fetchInTurn({ url, signal: new AbortController().signal }, rank, {});

// Gutes Netz: alles sofort und gleichzeitig
ms = 50; bytes = 60000;
let all = [get('hoehe', 2), get('fein', 1), get('grob', 0)];
await wait(5);
assert.deepEqual(log, ['hoehe', 'fein', 'grob']);
assert.equal((await (await all[1]).arrayBuffer()).byteLength, 60000);
await Promise.all(all);
assert.equal(isSlow(), false);

// Kacheln kommen nicht voran: schlecht – die laufende Höhenkachel macht Platz und kommt zuletzt noch einmal
log = []; ms = 1600; bytes = 20000;
all = [get('hoehe', 2), get('fein', 1)];
await wait(1300);
assert.equal(isSlow(), true);
assert.deepEqual(told.at(-1), { type: 'net', slow: true });
all.push(get('fein2', 1), get('grob', 0));
await Promise.all(all);
assert.deepEqual(log, ['hoehe', 'fein', 'hoehe ab', 'grob', 'fein2', 'hoehe']);

// Wieder schnell
log = []; ms = 20; bytes = 90000;
await get('fein', 1);
assert.equal(isSlow(), false);
console.log('ok');
process.exit(0);
