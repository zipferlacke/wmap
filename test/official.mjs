// Amtliche Gebäude lesen (js/map/official.js): eine kleine nachgebaute b3dm-Kachel – node test/official.mjs
import assert from 'node:assert/strict';
import { parseTile, toLngLat, toMerc, officialBuildings, ROOF, WALL } from '../js/map/official.js';

const Z = 573.385, X = -57500, Y = 36500;               // Göttingen, bezogen auf den Ursprung des Dienstes
const verts = (list) => list.flatMap(([x, y, z, id]) => [x, z - Z, -y, 0, 0, 0, id]);
const wall = verts([[X, Y, 0, 0], [X + 20, Y, 0, 0], [X + 20, Y, 6, 0]]), roof = verts([[X, Y, 6, 1], [X + 20, Y, 6, 1], [X + 10, Y + 8, 10, 1]]);
function b3dm() {
  const text = (s, by) => new TextEncoder().encode(s + ' '.repeat((by - (s.length % by)) % by));
  const bin = new Uint8Array(new Float32Array([...wall, ...roof]).buffer);
  const acc = (o, type, extra) => ({ bufferView: 0, byteOffset: o + extra, componentType: 5126, count: 3, type });
  const mat = (c) => ({ pbrMetallicRoughness: { baseColorFactor: c } });
  const json = text(JSON.stringify({ accessors: [acc(0, 'VEC3', 0), acc(0, 'SCALAR', 24), acc(84, 'VEC3', 0), acc(84, 'SCALAR', 24)],
    bufferViews: [{ buffer: 0, byteStride: 28 }], materials: [mat([0.949, 0.949, 0.949, 1]), mat([1, 0.36, 0.3, 1])],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, _BATCHID: 1 }, material: 0 }, { attributes: { POSITION: 2, _BATCHID: 3 }, material: 1 }] }] }), 4);
  const ft = text('{"BATCH_LENGTH":2}', 4), bt = text('{"gml_id":["H1","H1"]}', 4);
  const out = new Uint8Array(28 + ft.length + bt.length + 28 + json.length + bin.length), v = new DataView(out.buffer);
  out.set(new TextEncoder().encode('b3dm'));
  [1, out.length, ft.length, 0, bt.length, 0].forEach((n, i) => v.setUint32(4 + i * 4, n, true));
  out.set(ft, 28); out.set(bt, 28 + ft.length);
  const g = 28 + ft.length + bt.length;
  v.setUint32(g + 12, json.length, true); out.set(json, g + 20);
  v.setUint32(g + 20 + json.length, bin.length, true); out.set(bin, g + 28 + json.length);
  return out.buffer;
}

const [h, ...rest] = parseTile(b3dm());
assert.equal(rest.length, 0);                             // Wand und Dach desselben Hauses gehören zusammen
assert.deepEqual([h.id, [...h.kinds]], ['H1', [WALL, ROOF]]);
assert.ok(Math.abs(h.tris[2]) < 0.01);
assert.ok(Math.abs(Math.max(...[2, 5, 8, 11, 14, 17].map((i) => h.tris[i])) - 10) < 0.01);
const [lng, lat] = toLngLat(X, Y);
assert.ok(Math.abs(lng - 9.9335) < 0.001 && Math.abs(lat - 51.532) < 0.01, `${lng} ${lat}`);
const [mx, my] = toMerc(X, Y);
assert.ok(Math.abs(mx * 360 - 180 - lng) < 1e-9 && my > 0.3 && my < 0.4);

// Laden: nur in Deutschland, nur wenn erlaubt, ohne den Speicher des Browsers; zweites Mal aus dem Arbeitsspeicher
const asked = [];
globalThis.fetch = async (url, o) => {
  assert.equal(o.cache, 'no-store');
  asked.push(url.split('/').pop());
  if (url.endsWith('.b3dm')) return new Response(b3dm());
  return Response.json({ root: { children: url.endsWith('null.json') ? [{ box: [1163294.09 + X, 6679507.37 + Y, 6000, 9000, 1, 'a/red_external_1.json'] }] : [{ b: [X, Y, '7'] }, { b: [X + 5000, Y, '8'] }] } });
};
let ok = false, came = 0;
const o = officialBuildings({ allowed: () => ok, onTile: () => { came += 1; } });
const wait = () => new Promise((r) => { setTimeout(r, 30); });
await o.want([lng, lat], 250); await wait();
assert.deepEqual(asked, []);
ok = true;
await o.want([2.35, 48.86], 250); await wait();           // Paris
assert.deepEqual(asked, []);
await o.want([lng, lat], 250); await wait();
await o.want([lng, lat], 250); await wait();
assert.deepEqual(asked, ['lod2_3857_null.json', 'red_external_1.json', '7.b3dm']);
assert.equal(came, 1);
const [tile] = o.near([lng, lat], 250);
assert.equal(tile.covers(toLngLat(X + 10, Y + 3)), true);
assert.equal(tile.covers(toLngLat(X + 100, Y + 3)), false);
console.log('ok');
