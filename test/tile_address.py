"""Adresse sofort aus der Karte (map/tile-address.js, app/place.js showPoint), Kacheln und Photon nachgestellt.
1. Haus gedrückt: „Lange Straße 12“ steht nach 150 ms im Titel, bevor Photon antwortet; danach Postleitzahl und Ort darunter.
2. Photon kennt eine andere Adresse: sie gilt.
3. An einer Ecke (zwei Straßen fast gleich nah) nur „bei …“, nicht im Titel.
4. Keine Hausnummer in der Nähe: „Punkt auf der Karte“ wie bisher.
5. Photon nicht erreichbar: die Adresse aus der Karte bleibt."""
import math
import sys
import time
from common import Browser

SETUP = """
const real = window.fetch;
window._reply = null; window._fail = false; window._wait = 1500;
window.fetch = async (u, o) => {
  if (!String(u).includes('/reverse')) return real(u, o);
  await new Promise((r) => setTimeout(r, window._wait));
  if (window._fail) throw new TypeError('Failed to fetch');
  return new Response(JSON.stringify({ features: window._reply ? [window._reply] : [] }));
};
window._photon = (street, housenumber) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [9.9, 51.5] },
  properties: { street, housenumber, postcode: '37073', city: 'Göttingen', osm_key: 'building', osm_value: 'yes', type: 'house' } });
const bytes = new Uint8Array(TILE);
const load = window.fetch;
window.fetch = (u, o) => (String(u).includes('testkachel') ? Promise.resolve(new Response(String(u).endsWith('/8642/5444') ? bytes : new Uint8Array())) : load(u, o));
const t = document.createElement('script'); t.type = 'module';
t.textContent = `const { map } = await import('./js/app/core.js'); window._place = await import('./js/app/place.js');
  const source = map.getSource.bind(map);
  map.getSource = (id) => (id === 'openmaptiles' ? { tiles: ['https://testkachel/{z}/{x}/{y}'] } : source(id));`;
document.head.append(t);
"""


# Kachel 14/8642/5444 von Hand gebaut (Vector Tile, Protocol Buffers): Hausnummern als Punkte, Straßen als Linien
TX, TY = 8642, 5444


def lonlat(px, py):
    n = 2 ** 14
    return (TX + px / 4096) / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (TY + py / 4096) / n))))


def varint(n):
    out = b''
    while n > 127:
        out += bytes([n & 127 | 128])
        n >>= 7
    return out + bytes([n])


def part(field, data):
    return varint(field << 3 | 2) + varint(len(data)) + data


def layer(name, features):
    """features: [(Linienzug oder [Punkt], {Merkmale})]"""
    keys, values, body = [], [], b''
    for pts, props in features:
        tags = b''
        for k, v in props.items():
            keys.append(k)
            values.append(v)
            tags += varint(len(keys) - 1) + varint(len(values) - 1)
        geom, x, y = b'', 0, 0
        for i, (px, py) in enumerate(pts):
            geom += varint(1 << 3 | 1) if i == 0 else varint(len(pts) - 1 << 3 | 2) if i == 1 else b''
            for d in (px - x, py - y):
                geom += varint(d * 2 if d >= 0 else -d * 2 - 1)
            x, y = px, py
        body += part(2, part(2, tags) + varint(3 << 3) + varint(1 if len(pts) == 1 else 2) + part(4, geom))
    body = part(1, name.encode()) + body + b''.join(part(3, k.encode()) for k in keys) + b''.join(part(4, part(1, v.encode())) for v in values)
    return part(3, body + varint(5 << 3) + varint(4096) + varint(15 << 3) + varint(2))


# 1 m sind hier rund 2,7 Einheiten
street = lambda name, a, b, cls='minor': ([a, b], {'name': name, 'class': cls})
house = lambda nr, x, y: ([(x, y)], {'housenumber': nr})
TILE = layer('housenumber', [house('12', 500, 1000), house('14', 580, 1000), house('1', 2000, 1000), house('3;5', 3000, 1000)]) + layer('transportation_name', [
    street('Lange Straße', (300, 960), (700, 960)), street('Kurze Straße', (300, 860), (700, 860)), street('Wanderweg', (300, 998), (700, 998), 'path'),
    street('Eckweg', (1800, 960), (2200, 960)), street('Quergasse', (2045, 800), (2045, 1200)), street('Lange Straße', (2800, 960), (3200, 960))])
SETUP = SETUP.replace('TILE', str(list(TILE))).replace('9.9, 51.5', '%f, %f' % lonlat(500, 1000))

with Browser(412, 915) as b:
    b.open('index.html', 4)
    b.js(SETUP)
    time.sleep(1)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more)
        if not c: bad.append(name)
    seen = lambda: b.js("return ['.place-title', '.place-sub'].map((s) => document.querySelector('[data-view=place] ' + s).textContent.trim())")
    def press(lon, lat, reply='null', fail='false'):
        """drückt → [Titel, Zeile darunter] sofort und nach der Antwort"""
        now = b.js(f"window._reply = {reply}; window._fail = {fail}; window._place.showPoint([{lon}, {lat}]);"
                   "return new Promise((r) => setTimeout(() => r(['.place-title', '.place-sub'].map((s) => document.querySelector('[data-view=place] ' + s).textContent.trim())), 150))")
        time.sleep(4.5 if fail == 'true' else 2.2)
        return now, seen()
    now, then = press(*lonlat(505, 1005), "_photon('Lange Straße', '12')")
    ok('sofort im Titel', now == ['Lange Straße 12', ''], now)
    ok('Ort kommt nach', then[0] == 'Lange Straße 12' and '37073' in then[1], then)
    _, then = press(*lonlat(505, 1005), "_photon('Kurze Straße', '12a')")
    ok('Photon berichtigt', then[0] == 'Kurze Straße 12a', then)
    _, then = press(*lonlat(3005, 1000), "_photon('Fernstraße', '9')")
    ok('Photon-Haus zu weit weg', then[0] == 'Lange Straße 3, 5' and '37073' in then[1], then)
    now, then = press(*lonlat(2000, 1000))
    ok('Ecke nur „bei“', now[0] == 'Punkt auf der Karte' and 'Eckweg 1' in now[1], now)
    ok('Ecke bleibt „bei“', 'Eckweg 1' in then[1], then)
    now, _ = press(*lonlat(3000, 1000))
    ok('Doppelnummer', now[0] == 'Lange Straße 3, 5', now)
    now, _ = press(*lonlat(3800, 3000))
    ok('kein Haus', now[0] == 'Punkt auf der Karte', now)
    _, then = press(*lonlat(505, 1005), fail='true')
    ok('ohne Photon', then == ['Lange Straße 12', ''], then)
    b.shot('tile_address')
    sys.exit(b.report() or bool(bad))
