"""Große Dinge ohne Obergrenze:

1. Aufzeichnung mit 4.000 Punkten: der kurze Link trägt alle, der lange 500
2. Geplante Tour mit 30.000 Punkten: speichern, teilen (kurz: alle, lang: vereinfacht), laden
3. Voller localStorage: ein fester Verlauf bleibt ganz, ein neu berechneter wird vergröbert
4. Offline-Gebiet: Zahl der Kacheln gezählt und bei riesigen geschätzt (Abweichung klein), schnell genug
5. Lange Liste: 80 Einträge, „Mehr anzeigen“ holt den Rest, jeder Knopf öffnet den richtigen
6. Cloud: tief verschachtelte Ordner und mehr als 400
7. Eigene Karte: langer Text und viele Eigenschaften bleiben
"""
import json
import sys
from common import Browser

TEST = r"""
const out = {};
const S = await import('./js/data/store.js'), T = await import('./js/data/track-share.js'), { buildTrack } = await import('./js/data/tracks.js');
const A = await import('./js/data/offline-areas.js'), { pagedList } = await import('./js/ui/paged-list.js'), M = await import('./js/data/own-map.js');
const wave = (n) => Array.from({ length: n }, (_, i) => [+(9 + i * 0.0002).toFixed(5), +(51 + 0.01 * Math.sin(i / 9)).toFixed(5)]);
// 1
const t0 = Date.now() - 9e7, tk = buildTrack(wave(4000).map((p, i) => [...p, t0 + i * 5000]), { kind: 'rec', profile: 'foot', name: 'Lang', keepAll: true });
const n = S.coordsOf(tk.shape).length, pts = async (o) => S.coordsOf((await T.decodeTrack(await T.encodeTrack(tk, {}, o))).shape).length;
out.track = [n, await pts({ all: true }), await pts()];
// 2
const line = wave(30000), big = { id: 'gross', name: 'Quer', profile: 'tour', fixed: true, points: [line[0], line.at(-1)], shape: S.shapeOf(line) };
S.tours.save(big);
const back = async (o) => S.coordsOf((await S.decodeShare(await S.encodeShare(S.tours.get('gross'), o))).shape).length;
out.tour = [S.coordsOf(S.tours.get('gross').shape).length, await back(), await back({ brief: true })];
// 3
S.tours.save({ ...big, id: 'frei', fixed: false, name: 'Frei', shape: S.shapeOf(wave(9000)) });
const set = Storage.prototype.setItem; let limit = 0;
const now = localStorage.getItem('wmap.tours').length;
Storage.prototype.setItem = function (k, v) { if (k === 'wmap.tours' && v.length > now) throw new DOMException('voll', 'QuotaExceededError'); return set.call(this, k, v); };
S.tours.save({ id: 'klein', name: 'Klein', profile: 'tour', points: [line[0], line[9]], shape: S.shapeOf(wave(50)) });
Storage.prototype.setItem = set;
out.full = ['gross', 'frei', 'klein'].map((id) => S.coordsOf(S.tours.get(id)?.shape).length);
for (const id of ['gross', 'frei', 'klein']) S.tours.remove(id);
// 4
const box = (w, s, e, m) => [[w, s], [e, s], [e, m], [w, m]];
const small = A.tilesOf({ ring: box(9.8, 51.4, 10.1, 51.6), detail: 'full', terrain: false }).count;
const at = performance.now(), de = A.tilesOf({ ring: box(6, 47.3, 15, 55), detail: 'full', terrain: true }).count, world = A.tilesOf({ ring: box(-179, -80, 179, 80), detail: 'full', terrain: false }).count;
const ms = performance.now() - at, x = (l) => ((l + 180) / 360) * 16384, y = (b) => ((1 - Math.asinh(Math.tan(b * Math.PI / 180)) / Math.PI) / 2) * 16384;
out.tiles = { small, de, world, ms: Math.round(ms), z14: A.tilesOf({ ring: box(6, 47.3, 15, 55), detail: 'full', terrain: false }).levels.at(-1).n, real: (Math.floor(x(15)) - Math.floor(x(6)) + 1) * (Math.floor(y(47.3)) - Math.floor(y(55)) + 1) };
// 5
const ul = document.createElement('ul'); document.body.append(ul);
pagedList(ul, Array.from({ length: 200 }, (_, i) => i), (v, i) => `<li><button data-i="${i}">${v}</button></li>`, 80);
const count = () => ul.querySelectorAll('[data-i]').length, more = () => ul.querySelector('.list-more button');
out.list = [count(), more().textContent.trim()]; more().click(); out.list.push(count()); more().click(); out.list.push(count(), !more(), ul.lastElementChild.textContent); ul.remove();
// 6
const { cloudBackend } = await import('./js/data/cloud.js');
const own = window.fetch, deep = Array.from({ length: 9 }, (_, i) => `t${i}`).join('/');
const paths = new Map([['', []]]);
const addDir = (p) => { let at = ''; for (const s of p.split('/')) { const next = at ? `${at}/${s}` : s; if (!paths.has(next)) { paths.set(next, []); paths.get(at).push(next); } at = next; } };
addDir(deep); for (let i = 0; i < 450; i += 1) addDir(`viele/o${i}`);
const ask = (p) => { const row = (h, dir) => `<d:response><d:href>${h}</d:href><d:propstat><d:prop><d:resourcetype>${dir ? '<d:collection/>' : ''}</d:resourcetype><d:getetag>"x"</d:getetag><d:getlastmodified>Mon, 01 Jan 2024 00:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  return `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${row(`/dav/${p ? `${p}/` : ''}`, true)}${paths.get(p).map((c) => row(`/dav/${c}/`, true)).join('')}${p === deep ? row(`/dav/${p}/ziel.gpx`, false) : ''}</d:multistatus>`; };
window.fetch = async (u, o) => { const s = JSON.stringify([String(u?.url ?? u), o?.headers ?? {}, o?.body instanceof FormData ? [...o.body] : '']); const m = s.match(/cloud\.example\/dav\/?([^"?]*)/); if (!m) return own(u, o);
  const p = decodeURIComponent(m[1]).replace(/\/$/, ''); return paths.has(p) ? new Response(ask(p), { status: 207 }) : new Response('', { status: 404 }); };
try { out.cloud = (await cloudBackend({ type: 'webdav', root: 'https://cloud.example/dav', user: 'a', password: 'b', path: '', readonly: true }).list()).map((f) => f.path); } catch (e) { out.cloud = `Fehler ${e?.code ?? e}`; }
window.fetch = own;
// 7
const props = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [`wert${i}`, i]));
const l = await M.readMap(new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [9, 51] }, properties: { name: 'N'.repeat(300), text: 'T'.repeat(5000), ...props } }] })), { file: 'a.geojson' });
const p = l.data.features[0].properties; out.map = [p.name.length, p.text.length, Object.keys(M.extraProps(p)).length];
return out;
"""

with Browser() as b:
    b.open('ebenen.html', 3)
    r = b.d.execute_async_script(f"const done = arguments[arguments.length - 1]; (async () => {{ {TEST} }})().then(done, (e) => done('FEHLER ' + (e?.stack ?? e)));")
    print(json.dumps(r, ensure_ascii=False))
    if not isinstance(r, dict):
        print('FALSCH bricht ab')
        sys.exit(1)
    k = r['tiles']
    checks = {
        '1. kurzer Link mit allen Punkten, langer mit höchstens 500': r['track'][0] > 3000 and r['track'][1] == r['track'][0] and r['track'][2] <= 501,
        '2. geplante Tour behält jeden Punkt, der lange Link ist vereinfacht': r['tour'][:2] == [30000, 30000] and 2 < r['tour'][2] <= 1500,
        '3. voll: fester Verlauf bleibt, der berechnete wird gröber, die neue Tour ist da': r['full'][0] == 30000 and r['full'][1] <= 1500 and r['full'][2] == 50,
        '4. Kacheln: Deutschland und die ganze Welt': 0 < k['small'] < k['de'] < k['world'] and abs(k['z14'] - k['real']) / k['real'] < 0.02 and k['ms'] < 4000,
        '5. Liste in Stücken': r['list'][0] == 80 and '120' in r['list'][1] and r['list'][2:] == [160, 200, True, '199'],
        '6. Cloud: neun Ordner tief, über 400 Ordner': r['cloud'] == ['/'.join(f't{i}' for i in range(9)) + '/ziel.gpx'],
        '7. eigene Karte: Name, Text und Eigenschaften ganz': r['map'] == [300, 5000, 100],
    }
    for name, good in checks.items():
        print(('ok    ' if good else 'FALSCH') + ' ' + name)
    rc = b.report()
    sys.exit(1 if not all(checks.values()) else rc)
