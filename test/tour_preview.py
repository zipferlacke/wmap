"""Wanderweg-Vorschau und Rundenvorschlag (services/tour-preview.js, services/roundtrips.js, pages/tour-rounds.js), Dienste nachgestellt.
1. Entdecken: Weg antippen → Strecke, Dauer, Anstieg, unbefestigt, Höhenprofil, Parkplatz und Haltestelle, „schon gegangen“ aus eigenen
    ok('Starten führt in die Navigation', b.js("return !location.pathname.endsWith('entdecken.html')"), b.js('return location.href'))
2. Tourenplaner: Runde vorschlagen – drei Richtungen, Länge passt, höchstens sechs Anfragen, auf der Karte wählbar, Übernehmen und Rückgängig.
3. Rechnung: Hin und zurück auf demselben Weg wird erkannt und fällt weg."""
import re
import sys
import time
from common import Browser

MOCK = r"""
const G = await import('./js/core/geo.js');
const own = window.fetch; window._req = []; window._down = false; window._spike = false;
const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
const merc = ([x, y]) => [x * 20037508.34 / 180, Math.log(Math.tan((90 + y) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180];
// Rundweg von rund 9,4 km
const ring = Array.from({ length: 121 }, (_, i) => { const a = i / 120 * 2 * Math.PI; return [9.95 + Math.sin(a) * 0.0215, 51.53 + Math.cos(a) * 0.0135]; });
window._ring = ring;
// Kachel mit einem Parkplatz und einer Haltestelle (Ebene poi)
const vi = (n) => { const o = []; do { o.push((n & 127) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return o; };
const f = (id, type, data) => [...vi(id << 3 | type), ...(type === 2 ? [...vi(data.length), ...data] : vi(data))];
const str = (s) => [...new TextEncoder().encode(s)];
function tile(z, x, y) {
  const keys = ['name', 'class', 'subclass'], vals = [], feats = [];
  for (const [name, cls, sub, p] of [['Wanderparkplatz', 'parking', 'parking', [9.95, 51.5445]], ['Roringen', 'bus', 'bus_stop', [9.9502, 51.5455]]]) {
    const n = 2 ** z, lat = p[1] * Math.PI / 180;
    const px = Math.floor(((p[0] + 180) / 360 * n - x) * 4096), py = Math.floor(((1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2 * n - y) * 4096);
    if (px < 0 || py < 0 || px > 4095 || py > 4095) continue;
    const tags = [name, cls, sub].flatMap((v, i) => { vals.push(v); return [i, vals.length - 1]; });
    feats.push([...f(1, 0, feats.length + 1), ...f(2, 2, tags.flatMap(vi)), ...f(3, 0, 1), ...f(4, 2, [9, px * 2, py * 2].flatMap(vi))]);
  }
  const layer = [...f(15, 0, 2), ...f(1, 2, str('poi')), ...feats.flatMap((x) => f(2, 2, x)), ...keys.flatMap((k) => f(3, 2, str(k))), ...vals.flatMap((v) => f(4, 2, f(1, 2, str(v)))), ...f(5, 0, 4096)];
  return new Uint8Array(f(3, 2, layer));
}
window.fetch = async (u, o) => {
  const url = String(u?.url ?? u);
  if (url.includes('waymarkedtrails')) {
    if (url.includes('list/')) return json({ results: [{ type: 'relation', id: 77, name: 'Hainberg-Runde', ref: 'HR', group: 'LOC' }] });
    if (url.includes('details/')) return json({ route: { length: 9400, main: [{ start: 0, ways: [{ geometry: { type: 'LineString', coordinates: ring.map(merc) } }] }] }, tags: { roundtrip: 'yes' }, group: 'LOC' });
  }
  // Orte am Weg: einer mit Bild in OSM, einer ohne
  if (/interpreter/.test(url)) return json({ elements: [
    { type: 'node', lon: ring[30][0], lat: ring[30][1], tags: { name: 'Bismarckturm', tourism: 'viewpoint', image: `${location.origin}${location.pathname.replace(/[^/]*$/, '')}appdata/wmap-maskable-512.png` } },
    { type: 'node', lon: ring[70][0], lat: ring[70][1], tags: { name: 'Gasthaus Hainberg', amenity: 'restaurant' } }] });
  const m = url.match(/tiles\.openfreemap\.org\/x\/(\d+)\/(\d+)\/(\d+)/);
  if (m) return new Response(tile(+m[1], +m[2], +m[3]), { status: 200 });
  if (/valhalla/.test(url)) {
    const kind = url.match(/\/(route|height|trace_attributes)/)?.[1];
    const q = JSON.parse(o?.body ?? new URL(url).searchParams.get('json') ?? '{}');
    window._req.push([kind, q]);
    if (window._down) return new Response('{}', { status: 400 });
    if (kind === 'height') return json({ range_height: Array.from({ length: 300 }, (_, i) => [i * 30, 200 + 100 * Math.sin(i / 299 * Math.PI)]) });
    if (kind === 'trace_attributes') return json({ edges: [{ length: 6, surface: 'gravel', use: 'track' }, { length: 2, surface: 'paved', use: 'road', road_class: 'residential' }] });
    if (kind === 'route') {
      // Echte Wege sind länger als die Luftlinie: Umweg-Faktor 1,2 durch Zickzack
      const L = q.locations.map((l) => [l.lon, l.lat]); let c = [];
      if (window._spike) { const [a, b] = [L[0], L[2]]; const h = Array.from({ length: 50 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 49, a[1] + (b[1] - a[1]) * i / 49]); c = [...h, ...h.slice(0, -1).reverse()]; }
      else L.slice(1).forEach((b, k) => { const a = L[k]; for (let i = 0; i < 20; i += 1) { const w = i % 2 ? 0.04 : 0; c.push([a[0] + (b[0] - a[0]) * i / 20 - (b[1] - a[1]) * w, a[1] + (b[1] - a[1]) * i / 20 + (b[0] - a[0]) * w * 0.4]); } if (k === L.length - 2) c.push(b); });
      const len = G.cumulative(c).at(-1), x = c.map((p) => p[0]), y = c.map((p) => p[1]);
      const sum = { length: len / 1000, time: len / 1.2, min_lon: Math.min(...x), max_lon: Math.max(...x), min_lat: Math.min(...y), max_lat: Math.max(...y) };
      return json({ trip: { status: 0, legs: [{ shape: G.encodePolyline(c), summary: sum, maneuvers: [], elevation_interval: 30, elevation: Array.from({ length: Math.floor(len / 30) }, (_, i) => 200 + 60 * Math.sin(i * 30 / len * Math.PI)) }], summary: sum } });
    }
  }
  return own(u, o);
};
"""
call = lambda b, code: b.d.execute_async_script('const done = arguments[arguments.length - 1]; (async () => {' + code + '})().then(done, (e) => done("FEHLER " + e.stack))')
WALKS = """
const { buildTrack, tracks } = await import('./js/data/tracks.js');
for (const t of await tracks.all()) await tracks.removeQuiet(t.id);
localStorage.removeItem('wmap.tours');
const T = (y, m) => Date.UTC(y, m, 18, 9);
const mk = async (id, pts, t0, profile) => tracks.putQuiet({ ...buildTrack(pts.map((p, i) => [p[0], p[1] + 0.00008, t0 + i * 60000]), { kind: 'rec', profile, name: id, keepAll: true }), id });
await mk('w1', window._ring, T(2026, 3), 'foot'); await mk('w2', window._ring.slice().reverse(), T(2026, 9), 'foot');
await mk('teil', window._ring.slice(0, 40), T(2026, 10), 'foot'); await mk('rad', window._ring, T(2026, 11), 'bike');
return (await tracks.all()).length;
"""
TEXT = "return document.querySelector(arguments[0])?.innerText.replace(/\\s+/g, ' ').trim() ?? null"
TAP = "const m = window.__wmap.map, p = arguments[0], q = m.project(p); m.fire('click', { lngLat: new maplibregl.LngLat(p[0], p[1]), point: q, originalEvent: {} });"

with Browser(412, 915, page=True) as b:
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    b.open('entdecken.html', 4)
    call(b, MOCK)
    n = call(b, WALKS)
    ok('vier Aufzeichnungen liegen bereit', n == 4, n)
    b.js("window.__wmap.map.jumpTo({ center: [9.95, 51.5435], zoom: 13 })")
    time.sleep(1)
    b.js(TAP, [9.95, 51.5435])
    b.wait("return /\\d/.test(document.querySelector('[data-p=\"unpaved\"]')?.textContent ?? '') && !/…/.test(document.querySelector('.ent-rows').innerText)", 15)
    tiles = b.js(TEXT, '.ent-tiles')
    ok('Kacheln: Strecke, Dauer, Anstieg, unbefestigt', tiles and '9,4 km' in tiles and '99 m' in tiles and '75 %' in tiles and '…' not in tiles, tiles)
    ok('Höhenprofil', b.js("return document.querySelector('.ent-elevation').childElementCount > 0 && document.querySelector('.ent-elevation').offsetHeight > 40"))
    rows = b.js(TEXT, '.ent-rows')
    ok('zweimal gegangen, Radfahrt und Teilstück zählen nicht', rows and '2×' in rows and '2026' in rows and 'Okt' in rows, rows)
    ok('Parkplatz und Haltestelle', rows and rows.count(' m') >= 2 and ('Roringen' in rows or re.search(r'directions_bus \d', rows)), rows)
    ok('nichts läuft seitlich über', b.js("const c = document.querySelector('.ent-tiles').parentElement; return [...c.querySelectorAll('.ent-tiles > div, .ent-rows > div, .weg-actions > *')].every((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth)"))
    b.wait("return document.querySelector('.ent-places img') && document.querySelector('.place-dot')", 15)
    ok('Orte am Weg in ihrer Reihenfolge, mit Bild in der Liste und auf der Karte', b.js("return [[...document.querySelectorAll('.place-row strong')].map((x) => x.textContent), document.querySelectorAll('.ent-places img').length, document.querySelectorAll('.place-dot').length]") == [['Bismarckturm', 'Gasthaus Hainberg'], 1, 1])
    b.js("document.querySelector('[data-known=\"save\"]').click()")
    time.sleep(2)
    b.js("document.querySelector('[data-known=\"save\"]').click()")
    time.sleep(.5)
    s = b.js("return JSON.parse(localStorage.getItem('wmap.tours') ?? '[]').map((t) => [t.known, t.name, t.profile, t.fixed, !!t.shape, t.points.length, Math.round(t.stats.ascent)])")
    ok('Merken: einmal unter „Geplant“, mit Verlauf', len(s) == 1 and s[0][0] == 77 and s[0][2] == 'hike' and s[0][3] and s[0][4] and s[0][6] == 99, s)
    b.js("document.querySelector('[data-known=\"start\"]').click()")
    time.sleep(.6)
    ok('Starten fragt, womit und ob aufgezeichnet wird', b.js("return !!document.querySelector('.tour-go [data-as=hike][aria-pressed=true]') && document.querySelector('.tour-go .go-way').hidden"))
    b.js("document.querySelector('.tour-go .primary').click()")
    time.sleep(3)
    ok('Starten führt in die Navigation', b.js("return !location.pathname.endsWith('entdecken.html')"), b.js('return location.href'))

    b.open('entdecken.html', 4)
    call(b, MOCK + 'window._down = true;')
    b.js("window.__wmap.map.jumpTo({ center: [9.95, 51.5435], zoom: 13 })")
    time.sleep(1)
    b.js(TAP, [9.95, 51.5435])
    time.sleep(5)
    tiles = b.js(TEXT, '.ent-tiles')
    ok('ohne Höhendienst: Dauer geschätzt, Rest Striche', tiles and '9,4 km' in tiles and tiles.count('–') == 2 and '…' not in tiles, tiles)

    b.open('tour.html', 4)
    call(b, MOCK)
    b.js("localStorage.removeItem('wmap.roundKm'); window.__wmap.map.jumpTo({ center: [9.95, 51.53], zoom: 12 }); document.querySelector('#rounds').click()")
    time.sleep(.5)
    ok('Längen für zu Fuß', b.js("return [...document.querySelectorAll('.tour-rounds [data-km]')].map((x) => x.dataset.km)") == ['5', '10', '15', '25'])
    b.js("document.querySelector('.tour-rounds [data-act=\"find\"]').click()")
    b.wait("return document.querySelectorAll('.tour-rounds [data-round]').length === 3 && !document.querySelector('.tour-rounds .spin') && /75 %/.test(document.querySelector('.round-list li:last-child').innerText)", 20)
    r = b.js("return { rows: [...document.querySelectorAll('.tour-rounds [data-round]')].map((x) => x.innerText.replace(/\\s+/g, ' ')), n: window._req.filter((x) => x[0] === 'route').length, types: window._req.find((x) => x[0] === 'route')[1].locations.map((l) => l.type) }")
    ok('drei Richtungen', len(r['rows']) == 3 and 'Norden' in r['rows'][0] and 'Südosten' in r['rows'][1] and 'Südwesten' in r['rows'][2], r)
    km = [float(x.split('·')[1].strip().split(' ')[0].replace(',', '.')) for x in r['rows']]
    ok('Länge passt (10 km ± 12 %)', all(8.8 <= k <= 11.2 for k in km), km)
    ok('höchstens sechs Anfragen, Punkte ohne Halt', r['n'] <= 6 and r['types'] == ['break', 'through', 'through', 'through', 'break'], r)
    ok('Anstieg und Belag', all('↑' in x and '75 %' in x for x in r['rows']), r['rows'])
    b.js("const m = window.__wmap.map; const s = m.getSource('rounds').serialize().data.features.find((f) => f.properties.i === 2); const p = s.geometry.coordinates[30]; m.fire('click', { lngLat: new maplibregl.LngLat(...p), point: m.project(p), originalEvent: {} });")
    ok('auf der Karte gewählt, kein Punkt gesetzt', b.js("return document.querySelector('.tour-rounds [data-round=\"2\"]').getAttribute('aria-pressed') === 'true' && !document.querySelector('.wp-marker')"))
    first = b.js("return window._req.filter((x) => x[0] === 'route')[0][1].locations[1].lon")
    b.js("window._req.length = 0; document.querySelector('.tour-rounds [data-act=\"more\"]').click()")
    b.wait("return document.querySelectorAll('.tour-rounds [data-round]').length === 3 && !document.querySelector('.tour-rounds .spin')", 20)
    ok('„Andere vorschlagen“: andere Runden', b.js("return window._req.filter((x) => x[0] === 'route')[0][1].locations[1].lon") != first)
    took = b.js("return [document.querySelector('.tour-rounds [data-round][aria-pressed=\"true\"] small').textContent.split(' · ')[0]]")
    b.js("document.querySelector('.tour-rounds [data-act=\"take\"]').click()")
    b.wait("return /km/.test(document.querySelector('.st-length').textContent)", 10)
    ok('Übernommen: Strecke steht, Vorschläge zu', b.js("return document.querySelector('.tour-rounds').hidden && document.querySelectorAll('.wp-marker').length > 3 && window.__wmap.map.getSource('rounds').serialize().data.features.length === 0"))
    # Der nachgestellte Höhendienst nennt andere Höhen als die Route – darum auf eine Viertelstunde genau
    mins = lambda s: sum(int(n) * f for n, f in zip(re.findall(r'\d+', s), (60, 1)))
    now = b.js("return document.querySelector('.st-time').textContent")
    ok('Dauer wie in der Liste', abs(mins(took[0]) - mins(now)) <= 15, [took, now])
    b.js("document.querySelector('#undo').click()")
    time.sleep(.6)
    ok('Rückgängig', b.js("return document.querySelector('.st-length').textContent === '–' && !document.querySelector('.wp-marker')"))
    b.js("window._spike = true; document.querySelector('#rounds').click()")
    b.js("document.querySelector('.tour-rounds [data-act=\"find\"]').click()")
    b.wait("return document.querySelector('.tour-rounds .error')", 20)
    ok('Hin und zurück ist keine Runde', b.js("return document.querySelectorAll('.tour-rounds [data-round]').length") == 0 and 'keine passende Runde' in b.js(TEXT, '.tour-rounds .error'))
    b.js("window._spike = false; window._down = true; document.querySelector('.tour-rounds [data-act=\"find\"]').click()")
    b.wait("return /berechnet/.test(document.querySelector('.tour-rounds .error')?.innerText ?? '')", 20)
    ok('Dienst fällt aus: Hinweis und noch einmal möglich', 'nicht berechnet' in (b.js(TEXT, '.tour-rounds .error') or '') and b.js("return !!document.querySelector('.tour-rounds [data-act=\"find\"]')"))
    sys.exit(b.report() or bool(bad))
