/**
 * Amtliche 3D-Gebäude für Deutschland (basemap.de 3D, LoD2): Höhe und Dachform aus der Landesvermessung. Bund und
 * Länder stellen sie als 3D-Tiles bereit; hier nur gelesen, gezeichnet wird in map/buildings.js mit den Farben von WMap.
 *
 * An und aus in core/config.js (officialOn). Die Bedingungen der Beta (Stand 12/2026) erlauben den Dienst „zu
 * Testzwecken“ und Speichern nur, solange die Seite läuft: darum `no-store`, nichts im Service Worker, nichts offline.
 *
 * Aufbau (Fassung für MapLibre, EPSG:3857, jedes Haus steht auf Höhe 0):
 *   lod2_3857_null.json              Streifen von Nord nach Süd: box [Mitte x, Mitte y, Breite, Höhe, …, Datei]
 *   …_data/red_external_<n>.json     Kacheln eines Streifens: b [x, y, Nummer] – Mitte, bezogen auf ORIGIN; 1000 Einheiten groß
 *   …_data/tiles/<Nummer>.b3dm       glTF: je Material Dreiecke (Dach rot, Wand hellgrau, Brücke dunkel), _BATCHID → gml_id.
 *                                    Lage bezogen auf ORIGIN, y zeigt nach oben. In der Stadt 1,5 bis 3 MB je Kachel
 */
const BASE = 'https://sgx.geodatenzentrum.de/gdz_basemapde_3d_gebaeude/';
const DATA = `${BASE}lod2_3857_null_data/`;
const ORIGIN = { x: 1163294.0910665058, y: 6679507.368477965, z: 573.385 };
const WORLD = 20037508.342789244;
const HALF = 500;
const BOUNDS = [5.8, 47.2, 15.1, 55.1];
const KEEP = 9;                            // so viele Kacheln bleiben im Arbeitsspeicher
const AT_ONCE = 2;
const TOO_LONG = 25000;                    // ms: dauert eine Kachel länger, eine Weile keine mehr
const PAUSE = 180000;
const CELL = 6;                            // Raster der Dachflächen (für `covers`)

export const WALL = 0, ROOF = 1, BRIDGE = 2;

/** Lage (Einheiten bezogen auf ORIGIN) → Mercator 0…1 bzw. Länge/Breite */
export const toMerc = (x, y) => [(x + ORIGIN.x + WORLD) / (2 * WORLD), (WORLD - y - ORIGIN.y) / (2 * WORLD)];
export const toLngLat = (x, y) => [((x + ORIGIN.x) / WORLD) * 180, (Math.atan(Math.exp(((y + ORIGIN.y) / WORLD) * Math.PI)) * 360) / Math.PI - 90];
export const fromLngLat = ([lng, lat]) => [(lng / 180) * WORLD - ORIGIN.x, (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) * WORLD - ORIGIN.y];

/**
 * Kachel lesen → [{ id, tris: Float32Array (je Dreieck 9 Werte: x, y, z – z in Metern ab 0), kinds: Uint8Array, box }]
 */
export function parseTile(buffer) {
  const v = new DataView(buffer), text = new TextDecoder();
  if (text.decode(new Uint8Array(buffer, 0, 4)) !== 'b3dm') throw new Error('keine b3dm-Kachel');
  const [fj, fb, bj, bb] = [12, 16, 20, 24].map((o) => v.getUint32(o, true));
  const ids = JSON.parse(text.decode(new Uint8Array(buffer, 28 + fj + fb, bj)) || '{}').gml_id ?? [];
  const glb = 28 + fj + fb + bj + bb;
  const jsonLen = v.getUint32(glb + 12, true);
  const g = JSON.parse(text.decode(new Uint8Array(buffer, glb + 20, jsonLen)));
  const bin = glb + 20 + jsonLen + 8;
  const read = (i, width) => {
    const a = g.accessors[i], b = g.bufferViews[a.bufferView];
    const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
    const at = bin + (b.byteOffset ?? 0) + (a.byteOffset ?? 0), stride = b.byteStride ?? size * width;
    const get = { 5121: (o) => v.getUint8(o), 5123: (o) => v.getUint16(o, true), 5125: (o) => v.getUint32(o, true), 5126: (o) => v.getFloat32(o, true) }[a.componentType];
    const out = a.componentType === 5126 ? new Float32Array(a.count * width) : new Uint32Array(a.count * width);
    for (let k = 0; k < a.count; k += 1) for (let c = 0; c < width; c += 1) out[k * width + c] = get(at + k * stride + c * size);
    return out;
  };
  const houses = new Map();
  for (const mesh of g.meshes) for (const p of mesh.primitives) {
    const [r, gr] = g.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1];
    const kind = r - gr > 0.3 ? ROOF : r > 0.8 ? WALL : BRIDGE;
    const pos = read(p.attributes.POSITION, 3), batch = read(p.attributes._BATCHID, 1);
    const idx = p.indices == null ? Uint32Array.from({ length: pos.length / 3 }, (_, i) => i) : read(p.indices, 1);
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const id = ids[batch[idx[i]]] ?? `${batch[idx[i]]}`;
      let h = houses.get(id);
      if (!h) houses.set(id, h = { id, tris: [], kinds: [], box: [Infinity, Infinity, -Infinity, -Infinity] });
      for (let k = 0; k < 3; k += 1) {
        const o = idx[i + k] * 3, x = pos[o], y = -pos[o + 2];
        h.tris.push(x, y, pos[o + 1] + ORIGIN.z);
        const b = h.box;
        if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y;
      }
      h.kinds.push(kind);
    }
  }
  return [...houses.values()].map((h) => ({ ...h, tris: Float32Array.from(h.tris), kinds: Uint8Array.from(h.kinds) }));
}

const cellKey = (x, y) => Math.floor(x / CELL) * 1e6 + Math.floor(y / CELL);
/** Wo steht amtlich ein Dach? Danach richtet sich, welche Häuser der Karte wegfallen (`covers`) */
function roofCells(houses) {
  const cells = new Set();
  for (const h of houses) {
    for (let i = 0; i < h.kinds.length; i += 1) {
      if (h.kinds[i] === WALL) continue;
      const t = h.tris, o = i * 9;
      const x0 = Math.min(t[o], t[o + 3], t[o + 6]), x1 = Math.max(t[o], t[o + 3], t[o + 6]);
      const y0 = Math.min(t[o + 1], t[o + 4], t[o + 7]), y1 = Math.max(t[o + 1], t[o + 4], t[o + 7]);
      for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x += 1) for (let y = Math.floor(y0 / CELL); y <= Math.floor(y1 / CELL); y += 1) cells.add(x * 1e6 + y);
    }
  }
  return cells;
}

/**
 * @param allowed  () → darf geladen werden? (Netz, Datensparen)
 * @param onTile   () neue Kachel da
 * → { want(Punkt, Umkreis m), near(Punkt, Umkreis m) → geladene Kacheln }; Kachel: { id, houses, covers([lng, lat]) }
 */
export function officialBuildings({ allowed = () => true, onTile = () => {} } = {}) {
  let strips = null;                       // [{ box, load() }]
  let quietUntil = 0;
  const files = new Map();                 // Streifen → Promise<[x, y, Nummer][]>
  const tiles = new Map();                 // Nummer → Kachel (zuletzt gebraucht hinten)
  let queue = [];
  const busy = new Map();                  // Nummer → AbortController

  const json = async (url) => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(`${r.status}`); return r.json(); };
  async function listNear([x, y], r) {
    strips ??= json(`${BASE}lod2_3857_null.json`).then((j) => j.root.children.map((c) => c.box)).catch((e) => { strips = null; throw e; });
    const hit = (await strips).filter((b) => Math.abs(b[0] - ORIGIN.x - x) <= b[2] / 2 + r && Math.abs(b[1] - ORIGIN.y - y) <= b[3] / 2 + r);
    const lists = await Promise.all(hit.map((b) => {
      const file = b[5];
      if (!files.has(file)) files.set(file, json(BASE + file).then((j) => j.root.children.map((c) => c.b)).catch((e) => { files.delete(file); throw e; }));
      return files.get(file);
    }));
    return lists.flat().filter((b) => Math.abs(b[0] - x) <= HALF + r && Math.abs(b[1] - y) <= HALF + r)
      .sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y));
  }
  const units = (p, m) => m / Math.cos((p[1] * Math.PI) / 180);

  function pump() {
    while (busy.size < AT_ONCE && queue.length) {
      const b = queue.shift();
      const ctl = new AbortController();
      busy.set(b[2], ctl);
      const timer = setTimeout(() => { quietUntil = Date.now() + PAUSE; queue = []; ctl.abort(); }, TOO_LONG);
      fetch(`${DATA}tiles/${b[2]}.b3dm`, { cache: 'no-store', signal: ctl.signal })
        .then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); })
        .then((buf) => {
          const houses = parseTile(buf), cells = roofCells(houses);
          tiles.set(b[2], { id: b[2], x: b[0], y: b[1], houses, covers: (p) => { const [x, y] = fromLngLat(p); return cells.has(cellKey(x, y)); } });
          while (tiles.size > KEEP) tiles.delete(tiles.keys().next().value);
          onTile();
        })
        .catch((e) => { if (e.name !== 'AbortError') quietUntil = Date.now() + PAUSE; })
        .finally(() => { clearTimeout(timer); busy.delete(b[2]); pump(); });
    }
  }

  let turn = 0;
  return {
    async want(p, radius) {
      const mine = ++turn;
      const out = p[0] < BOUNDS[0] || p[1] < BOUNDS[1] || p[0] > BOUNDS[2] || p[1] > BOUNDS[3];
      if (out || !allowed() || Date.now() < quietUntil) { queue = []; return; }
      try {
        const list = await listNear(fromLngLat(p), units(p, radius));
        if (mine !== turn) return;
        // Was nicht mehr gebraucht wird, abbrechen – es sind große Dateien
        for (const [id, ctl] of busy) if (!list.some((b) => b[2] === id)) ctl.abort();
        queue = list.filter((b) => !tiles.has(b[2]) && !busy.has(b[2]));
        pump();
      } catch { quietUntil = Date.now() + PAUSE; }
    },
    near(p, radius) {
      const [x, y] = fromLngLat(p), r = units(p, radius) + HALF;
      const hit = [...tiles.values()].filter((t) => Math.abs(t.x - x) <= r && Math.abs(t.y - y) <= r);
      for (const t of hit) { tiles.delete(t.id); tiles.set(t.id, t); }
      return hit;
    },
  };
}
