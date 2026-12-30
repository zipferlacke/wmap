"""Ausschnitt herunterladen (data/area-export.js, ui/area-export.js) und 3D-Gebäude aus – mit nachgestellten Kacheln

    python3 test/area_export.py [Adresse]      braucht playwright, rasterio, mgrs, pyproj und Chrome ($CHROME)

1. ZIP mit Bild, Lage, Höhen, lage.json, LIZENZ.md; „Nur Höhe“ und „Nur Bild“ lassen das andere weg
2. rasterio (GDAL) liest Bild (JPG, PNG, WebP) und Höhen am richtigen Ort; Farben und Höhen stimmen dort
3. Ecken in lage.json: UTM und MGRS wie pyproj und mgrs
4. Lizenzen: nur Länder, deren Dienst hier ein Bild liefert; eigene Ebene „selbst klären“
6. Luftbilder anderer Länder: angefragt nur im Land, weißer Rand an der Grenze durchsichtig, Quelle genannt
5. 3D-Gebäude aus: keine Hochgezogenen, dafür Grundrisse; auf Satellit gar keine. Jahr: nur dieses Satellitenbild
"""
import io
import json
import math
import os
import re
import shutil
import sys
import zipfile
from urllib.parse import parse_qs, urlparse

import mgrs
import numpy as np
import rasterio
from PIL import Image
from playwright.sync_api import sync_playwright
from pyproj import Transformer
from rasterio.io import MemoryFile

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8080/wmap/'
HALF = 20037508.342789244
TILE = 512
SPLIT = 9.935 * HALF / 180
GREY = math.log(math.tan(math.pi / 4 + math.radians(42.31) / 2)) * 6378137
checks = {}


def check(name, ok, info=''):
    checks[name] = bool(ok)
    print('ok    ' if ok else 'FALSCH', name, info if not ok else '')


def ground(x, y):
    """Höhe (m) an einem Ort in EPSG:3857"""
    return 200 + 80 * np.sin(x / 900) + 50 * np.cos(y / 700)


def colour(x, y):
    """Farbe des „Luftbilds“ – glatt, damit JPG sie nicht verfälscht"""
    return np.stack([128 + 90 * np.sin(x / 400), 128 + 90 * np.cos(y / 400), np.full_like(x, 90.)], -1)


def mesh(x0, y1, span, n):
    a = (np.arange(n) + .5) / n * span
    return np.meshgrid(x0 + a, y1 - a)


def png(a, fmt='PNG'):
    b = io.BytesIO()
    Image.fromarray(a.astype('uint8')).save(b, fmt, **({'lossless': True} if fmt == 'WEBP' else {}))
    return b.getvalue()


asked = []
# Hier hat das nachgestellte Mapterhorn scharfe Bilder: München, östlich von 11,6° nichts mehr. Das Quadrat der Liste ist größer
FINE = (11.4, 48.0, 11.6, 48.3)


def coverage(z, x, y):
    """Vektorkachel (Ebene „coverage“) mit FINE als Fläche, dazu Sentinel-2 überall"""
    def varint(n):
        out = b''
        while n > 127:
            out, n = out + bytes([n & 127 | 128]), n >> 7
        return out + bytes([n])
    zig = lambda n: varint(n * 2 if n >= 0 else -n * 2 - 1)
    part = lambda f, b: varint(f << 3 | 2) + varint(len(b)) + b
    X = lambda lon: round(((lon + 180) / 360 * 2 ** z - x) * 4096)
    Y = lambda lat: round(((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * 2 ** z - y) * 4096)
    clip = lambda v: int(min(4176, max(-80, v)))

    def ring(x0, y0, x1, y1):
        return varint(9) + zig(x0) + zig(y0) + varint(3 << 3 | 2) + zig(x1 - x0) + zig(0) + zig(0) + zig(y1 - y0) + zig(x0 - x1) + zig(0) + varint(15)
    feature = lambda v, g: part(2, part(2, varint(0) + varint(v)) + varint(3 << 3) + varint(3) + part(4, g))
    layer = varint(15 << 3) + varint(2) + part(1, b'coverage') + feature(0, ring(-80, -80, 4176, 4176))
    box = [clip(X(FINE[0])), clip(Y(FINE[3])), clip(X(FINE[2])), clip(Y(FINE[1]))]
    if box[0] < box[2] and box[1] < box[3]:
        layer += feature(1, ring(*box))
    return part(3, layer + part(3, b'source') + part(4, part(1, b'sentinel2')) + part(4, part(1, b'debayern')) + varint(5 << 3) + varint(4096))


def tiles(r):
    u = r.request.url
    asked.append(u)
    head = {'access-control-allow-origin': '*'}
    if m := re.search(r'mapterhorn\.com/(imagery/)?(\d+)/(\d+)/(\d+)\.webp', u):
        z, x, y = map(int, m.groups()[1:])
        lon = (x + .5) / 2 ** z * 360 - 180
        if z > (12 if m[1] else 14) and not (m[1] and z <= 17 and FINE[0] < lon < FINE[2]):        # so fein gibt es hier nichts → gröbere Kachel
            return r.fulfill(status=404, headers=head)
        span = 2 * HALF / 2 ** z
        X, Y = mesh(x * span - HALF, HALF - y * span, span, TILE)
        if m[1]:
            return r.fulfill(status=200, headers=head, content_type='image/webp', body=png(colour(X, Y), 'WEBP'))
        v = ground(X, Y) + 32768
        return r.fulfill(status=200, headers=head, content_type='image/webp', body=png(np.stack([v // 256, v % 256, (v * 256) % 256], -1), 'WEBP'))
    if u.endswith('/imagery/download_urls.json'):
        return r.fulfill(status=200, headers=head, content_type='application/json', body=json.dumps({'version': 'test', 'items': [
            {'name': 'planet.pmtiles', 'min_lon': -180, 'min_lat': -85, 'max_lon': 180, 'max_lat': 85, 'min_zoom': 0, 'max_zoom': 13},
            {'name': '7-68-44.pmtiles', 'min_lon': 11.25, 'min_lat': 47.04, 'max_lon': 14.0625, 'max_lat': 48.92, 'min_zoom': 14, 'max_zoom': 17}]}))
    if u.endswith('/imagery/attribution.json'):
        return r.fulfill(status=200, headers=head, content_type='application/json', body=json.dumps([
            {'source': 'sentinel2', 'name': 'COPERNICUS SENTINEL2', 'producer': 'Copernicus', 'license': 'COPERNICUS', 'website': 'https://x.example', 'resolution': 10.0},
            {'source': 'debayern', 'name': 'DOP20 Bayern', 'producer': 'Bayerische Vermessungsverwaltung', 'license': 'CC BY 4.0', 'website': 'https://y.example', 'resolution': 0.2}]))
    if m := re.search(r'imagery/coverage/(\d+)/(\d+)/(\d+)\.mvt', u):
        return r.fulfill(status=200, headers=head, content_type='application/x-protobuf', body=coverage(*map(int, m.groups())))
    if 'REQUEST=GetMap' in u:
        q = parse_qs(urlparse(u).query)
        w = int(q['WIDTH'][0])
        jpeg = q['FORMAT'][0] == 'image/jpeg'
        a = np.zeros((w, w, 4))
        if 'niedersachsen' in u:            # deckt den Westen ab, dieselben Farben; im Osten scheint das Satellitenbild durch
            b = list(map(float, q['BBOX'][0].split(',')))
            X, Y = mesh(b[0], b[3], b[2] - b[0], w)
            a = np.concatenate([colour(X, Y), np.where((X < SPLIT) | jpeg, 255., 0.)[..., None]], -1)
        if jpeg and 'nw_dop' in u:           # ein Dienst, der kein JPEG kann
            return r.fulfill(status=200, headers=head, content_type='text/xml', body='<ServiceExceptionReport/>')
        if jpeg:                            # kann nicht durchsichtig sein: außerhalb weiß
            a[a[..., 3] == 0] = 255
            return r.fulfill(status=200, headers=head, content_type='image/jpeg', body=png(a[..., :3], 'JPEG'))
        return r.fulfill(status=200, headers=head, content_type='image/png', body=png(a))
    if m := re.search(r'nationalmap\.gov/.*/tile/(\d+)/(\d+)/(\d+)', u):   # Detroit: südlich von 42,31° grau
        z, y, x = map(int, m.groups())
        span = 2 * HALF / 2 ** z
        X, Y = mesh(x * span - HALF, HALF - y * span, span, 256)
        a = colour(X, Y)
        a[Y < GREY] = 174
        return r.fulfill(status=200, headers=head, content_type='image/jpeg', body=png(a, 'JPEG'))
    if 'Inventaire_Ecoforestier' in u:      # füllt südlich der Grenze (45,01° N) mit grellem Grün
        q = parse_qs(urlparse(u).query)
        z, x, y = int(q['TILEMATRIX'][0]), int(q['TILECOL'][0]), int(q['TILEROW'][0])
        span = 2 * HALF / 2 ** z
        X, Y = mesh(x * span - HALF, HALF - y * span, span, 256)
        a = colour(X, Y)
        a[Y < 5621000 - 1500] = (0, 255, 0)
        return r.fulfill(status=200, headers=head, content_type='image/jpeg', body=png(a, 'JPEG'))
    if 'geopf.fr' in u:                     # ganze Kachel, jenseits der Grenze (Rhein, 7,8° O) weiß wie beim echten Dienst
        q = parse_qs(urlparse(u).query)
        z, x, y = int(q['TILEMATRIX'][0]), int(q['TILECOL'][0]), int(q['TILEROW'][0])
        span = 2 * HALF / 2 ** z
        X, Y = mesh(x * span - HALF, HALF - y * span, span, 256)
        a = colour(X, Y)
        a[X > 7.8 * HALF / 180] = 255
        return r.fulfill(status=200, headers=head, content_type='image/jpeg', body=png(a, 'JPEG'))
    if 'openfreemap' in u and '/styles/' in u:
        return r.fulfill(status=200, headers=head, content_type='application/json', body=json.dumps({
            'version': 8, 'glyphs': 'https://tiles.openfreemap.org/f/{fontstack}/{range}.pbf',
            'sources': {'openmaptiles': {'type': 'vector', 'tiles': ['https://tiles.openfreemap.org/x/{z}/{x}/{y}.pbf'], 'maxzoom': 14}},
            'layers': [{'id': 'background', 'type': 'background', 'paint': {'background-color': '#e8efe4'}},
                       {'id': 'building', 'type': 'fill', 'source': 'openmaptiles', 'source-layer': 'building', 'minzoom': 13, 'maxzoom': 14},
                       {'id': 'road_minor', 'type': 'line', 'source': 'openmaptiles', 'source-layer': 'transportation'},
                       {'id': 'building-3d', 'type': 'fill-extrusion', 'source': 'openmaptiles', 'source-layer': 'building', 'minzoom': 14, 'paint': {'fill-extrusion-height': 5}}]}))
    if 'photon' in u:
        return r.fulfill(status=200, headers=head, content_type='application/json', body=json.dumps({'features': [{'properties': {'countrycode': 'DE', 'state': 'Niedersachsen'}}]}))
    return r.fulfill(status=204, headers=head)


OWN = """async () => { const { layers, newLayer } = await import('./js/map/layers.js');
  const l = newLayer(JSON.stringify({ type: 'FeatureCollection', features: [0, 1, 2, 3, 4, 5].map((i) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [9.932, 51.53 + i * 0.002] } })) }), { name: 'Bohrpunkte', source: { kind: 'file' } });
  await layers.put({ ...l, onMain: true, visible: true, color: '#ff00ff' }); }"""

with sync_playwright() as p:
    chrome = os.environ.get('CHROME') or next(filter(None, map(shutil.which, ('google-chrome', 'chromium', 'chromium-browser'))), None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', accept_downloads=True, locale='de-DE', timezone_id='Europe/Berlin')
    g = c.new_page()
    errors = []
    g.on('pageerror', lambda e: errors.append(str(e)))
    g.route(lambda u: not u.startswith(URL.split('/wmap')[0]) and u.startswith('http'), tiles)
    g.goto(URL + 'index.html')
    g.evaluate("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1'); localStorage.setItem('wmap.layers', JSON.stringify({ base: 'sat' })); localStorage.setItem('wmap.view', JSON.stringify({ center: [9.935, 51.534], zoom: 15 }))")
    g.evaluate(OWN)
    g.goto(URL + 'index.html')
    g.wait_for_selector('.layer-ctrl button', timeout=30000)
    g.wait_for_timeout(5000)
    M = 'window.__wmap.map'
    look = f"() => {{ const m = {M}; const vis = (id) => !!m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== 'none'; return {{ d3: vis('building-3d'), flat: vis('building'), max: m.getLayer('building').maxzoom, sat: m.getStyle().layers.filter((l) => l.id.startsWith('sat-') && vis(l.id)).map((l) => l.id) }} }}"

    def menu(sel, value=None):
        if not g.locator('.layer-menu:not([hidden])').count():
            g.click('.layer-ctrl button')
        g.wait_for_timeout(400)
        g.click(sel) if value is None else g.select_option(sel, value)
        g.wait_for_timeout(700)

    # 5
    s = g.evaluate(look)
    check('5. Am schärfsten: Luftbilder über dem Satellitenbild von Mapterhorn, kein EOX', s['sat'][0] == 'sat-world' and not any('eox.at' in u for u in asked) and 'sat-ni' in s['sat'] and 'sat-fine' in s['sat'], s)
    menu('.layer-menu select[name=year]', '2018')
    s = g.evaluate(look)
    check('5. Jahr 2018: nur dieses Satellitenbild', s['sat'] == ['sat-s2-2018'], s)
    if len(sys.argv) > 2:
        g.screenshot(path=f'{sys.argv[2]}/menue.png')
    menu('.layer-menu .export-chip:has(input[name=houses])')
    s = g.evaluate(look)
    check('5. Satellit ohne Häuser', not s['d3'] and not s['flat'], s)
    menu('.layer-menu [data-base=map]')
    s = g.evaluate(look)
    check('5. Karte: Grundrisse statt Häuser', not s['d3'] and s['flat'] and s['max'] == 24, s)
    menu('.layer-menu .export-chip:has(input[name=houses])')
    s = g.evaluate(look)
    check('5. wieder an', s['d3'] and s['max'] == 14, s)
    menu('.layer-menu [data-base=sat]')
    menu('.layer-menu select[name=year]', '')

    # 1–4
    menu('[data-l=export]')
    g.wait_for_timeout(2500)
    if len(sys.argv) > 2:
        g.screenshot(path=f'{sys.argv[2]}/auswahl.png')
    text = g.inner_text('.export-body')
    check('4. Quellen je Ebene: Niedersachsen, Satellit, eigene Ebene', '© LGLN' in text and 'Copernicus' in text and 'Lizenz prüfen' in text and 'GDI-Th' not in text, text)
    # 8: Dialog, Rahmen, Ecken
    DLG = "window.__wmap.areaExport"
    frame = lambda: g.evaluate(f'{DLG}.bounds()')
    a = frame()
    box = g.locator('.export-frame .bottom_right').bounding_box()
    g.mouse.move(box['x'] + 8, box['y'] + 8); g.mouse.down(); g.mouse.move(box['x'] - 42, box['y'] - 32, steps=4); g.mouse.up()
    z = frame()
    check('8. Ecke gezogen: nur sie bewegt sich', z[0] == a[0] and z[3] == a[3] and z[2] < a[2] and z[1] > a[1], (a, z))
    check('8. vier Koordinaten am Rahmen und darunter', len([x for x in g.locator('.export-frame i small').all_inner_texts() if '° N' in x]) == 4 and len(g.locator('[data-edit] b').all_inner_texts()) == 4)
    g.evaluate("document.querySelector('[data-edit=top_left]').click()")
    g.fill('.export-corners input', '51.5362, 9.9291'); g.press('.export-corners input', 'Enter')
    check('8. Ecke genau eingegeben', '51,53620° N' in g.inner_text('[data-edit=top_left]') and '9,92910° O' in g.inner_text('[data-edit=top_left]'), g.inner_text('[data-edit=top_left]'))
    g.evaluate("document.querySelector('[data-edit=top_left]').click()")
    g.fill('.export-corners input', '51,53650° N 9,92900° O'); g.press('.export-corners input', 'Enter')
    check('8. auch in der angezeigten Schreibweise', '51,53650° N' in g.inner_text('[data-edit=top_left]') and '9,92900° O' in g.inner_text('[data-edit=top_left]'), g.inner_text('[data-edit=top_left]'))
    has = lambda n: g.evaluate(f"(n) => {DLG}.map.getStyle().layers.some((l) => l.id.startsWith(n))", n)
    check('8. eigene Ebene in der Vorschau', has('own-'))
    g.evaluate("document.querySelector('.export-layers [value^=\"own:\"]').click()")
    g.wait_for_timeout(500)
    check('8. ausgeschaltet: auch dort weg', not has('own-'))
    g.click('.export-add'); g.click('.export-rest [data-add^="own:"]')
    g.wait_for_timeout(500)
    check('8. wieder dazu', has('own-'))
    zoom = lambda: g.evaluate("(() => { const e = document.querySelector('.export-body [name=zoom]'); return [+e.min, +e.max, +e.value]; })()")
    check('8. Zoomstufe wählbar', zoom()[0] < zoom()[2] <= zoom()[1], zoom())
    if len(sys.argv) > 2:
        g.wait_for_timeout(1200)
        g.screenshot(path=f'{sys.argv[2]}/dialog.png')
        g.evaluate("document.querySelector('.export-body').scrollTop = 9999")
        g.wait_for_timeout(300)
        g.screenshot(path=f'{sys.argv[2]}/dialog2.png')
    g.evaluate("(() => { const e = document.querySelector('.export-body [name=stamp]'); if (e.checked) e.click(); })()")

    def go_to(lon, lat, zoom):
        g.evaluate(f"{DLG}.map.jumpTo({{ center: [{lon}, {lat}], zoom: {zoom} }})")
        g.wait_for_timeout(300)
        g.click('.export-tools [data-x=fit]')
        g.wait_for_timeout(1500)

    def what(*parts):
        for k in ('image', 'heights'):
            g.evaluate("([k, on]) => { const e = document.querySelector(`.export-body [name=${k}]`); if (e.checked !== on) e.click(); }", [k, k in parts])
        g.wait_for_timeout(1200)

    def load():
        with g.expect_download(timeout=150000) as d:
            g.click('.area-export [data-x=go]')
        z = zipfile.ZipFile(d.value.path())
        g.wait_for_function("!document.querySelector('.area-export fieldset').disabled")
        return {n: z.read(n) for n in z.namelist()}

    def pick(name, value):
        g.evaluate("([n, v]) => { const e = document.querySelector(`.area-export input[name=${n}][value=\"${v}\"]`); e.click(); }", [name, value])
        g.wait_for_timeout(1500)

    def rast(files, name):
        with rasterio.Env(CPL_DEBUG=False):
            os.makedirs('/tmp/area_export', exist_ok=True)
            for n, d in files.items():
                open(f'/tmp/area_export/{n}', 'wb').write(d)
            return rasterio.open(f'/tmp/area_export/{name}')

    f = load()
    check('1. Inhalt', sorted(f) == sorted(['bild.jpg', 'bild.jgw', 'bild.prj', 'bild.jpg.aux.xml', 'hoehen.tif', 'lage.json', 'LIZENZ.md']), list(f))
    lage = json.loads(f['lage.json'])
    print('   ', lage['size_m'], lage['image']['width_px'], lage['elevation']['width_px'], len(f['bild.jpg']) // 1024, 'KB')
    for fmt in ('jpg', 'png', 'webp'):
        if fmt != 'jpg':
            pick('format', fmt)
            f = load()
        with rast(f, f'bild.{fmt}') as r:
            a = r.read()[:3].astype(float)
            h, w = a.shape[1:]
            X = r.transform.c + (np.arange(w) + .5) * r.transform.a
            Y = r.transform.f + (np.arange(h) + .5) * r.transform.e
            X, Y = np.meshgrid(X, Y)
            diff = np.abs(a - np.moveaxis(colour(X, Y), -1, 0)).max(0)
            check(f'2. {fmt}: EPSG:3857 und Farben am richtigen Ort', r.crs.to_epsg() == 3857 and np.percentile(diff, 98) < 8, (r.crs, np.percentile(diff, 98)))
            check(f'2. {fmt}: eigene Ebene ist drauf', ((a[0] > 220) & (a[1] < 60) & (a[2] > 220)).any())
    with rast(f, 'hoehen.tif') as r:
        a = r.read(1)
        X = r.transform.c + (np.arange(r.width) + .5) * r.transform.a
        Y = r.transform.f + (np.arange(r.height) + .5) * r.transform.e
        d = np.abs(a - ground(*np.meshgrid(X, Y)))
        check('2. Höhen: EPSG:3857, auf 0,5 m am richtigen Ort', r.crs.to_epsg() == 3857 and r.nodata == -9999 and d.max() < .5, (r.crs, r.nodata, d.max()))
    lage = json.loads(f['lage.json'])
    bo = lage['image']['bounds']
    back = Transformer.from_crs(3857, 4326, always_xy=True)
    off = 0
    same = True
    for name, (x, y) in {'top_left': (0, 3), 'top_right': (2, 3), 'bottom_left': (0, 1), 'bottom_right': (2, 1)}.items():
        k = lage['corners'][name]
        lo, la = back.transform(bo[x], bo[y])
        e, n = Transformer.from_crs(4326, k['utm']['epsg'], always_xy=True).transform(lo, la)
        off = max(off, abs(e - k['utm']['easting']), abs(n - k['utm']['northing']))
        m = mgrs.MGRS().toMGRS(la, lo, MGRSPrecision=5)
        same &= m[:5] == k['mgrs'][:5] and abs(int(m[5:10]) - int(k['mgrs'][5:10])) <= 1 and abs(int(m[10:]) - int(k['mgrs'][10:])) <= 1
    check('3. UTM und MGRS der Ecken', off < .05 and same, off)
    text = f['LIZENZ.md'].decode()
    check('4. LIZENZ.md', '© LGLN' in text and 'Bohrpunkte' in text and 'Copernicus' in text and 'EOX' not in text and '{' not in text, text)
    check('4. Kein EOX im Download', not any('eox.at' in u for u in asked[-40:]))
    what('heights')
    f = load()
    check('1. Nur Höhe', sorted(f) == ['LIZENZ.md', 'hoehen.tif', 'lage.json'], list(f))
    what('image')
    pick('base', 'none')
    f = load()
    with rast(f, 'bild.webp') as r:
        check('1. Nur Bild, ohne Grundkarte', 'hoehen.tif' not in f and np.median(r.read()[:3]) > 250)
    pick('base', 'map')
    f = load()
    check('4. Karte: OpenStreetMap genannt', 'OpenStreetMap' in f['LIZENZ.md'].decode())
    ni = [u for u in asked if 'niedersachsen' in u and 'WIDTH=512' in u]
    check('6. Bundesland: im Land JPEG', any('image/jpeg' in u for u in ni), ni[:2])
    pick('base', 'sat')
    go_to(6.96, 50.94, 14)
    g.wait_for_timeout(3000)
    nw = [u for u in asked if 'nw_dop' in u and 'WIDTH=512' in u]
    check('6. Kein JPEG beim Dienst: PNG springt ein', any('image/jpeg' in u for u in nw) and any('image/png' in u for u in nw), nw[:2])
    # 9: ohne Schrift über 4096 Punkte, aus Stücken zusammengesetzt; Quellenangabe unten im Bild
    what('image')
    pick('format', 'jpg')
    go_to(9.935, 51.534, 13.4)
    before = zoom()
    g.evaluate("document.querySelector('.export-layers [value=names]').click()")
    g.wait_for_timeout(800)
    for k in ('relief', 'own:'):
        g.evaluate("(k) => document.querySelector(`.export-layers [value^=\"${k}\"]`)?.click()", k)
    g.evaluate("(() => { const e = document.querySelector('.export-body [name=zoom]'); e.value = e.max; e.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.export-body [name=stamp]').click(); })()")
    g.wait_for_timeout(1500)
    check('9. ohne Straßen und Namen geht eine Stufe mehr', zoom()[1] > before[1], (before, zoom()))
    f = load()
    with rast(f, 'bild.jpg') as r:
        w, h = r.width, r.height
        a = r.read()[:3, ::5, ::5].astype(float)      # jeder fünfte Punkt reicht und spart Speicher
        X, Y = np.meshgrid(r.transform.c + (np.arange(0, w, 5) + .5) * r.transform.a, r.transform.f + (np.arange(0, h, 5) + .5) * r.transform.e)
        diff = np.abs(a - np.moveaxis(colour(X, Y), -1, 0)).max(0)
        cut = int(len(a[0]) * .9)
        check('9. aus Stücken: überall am richtigen Ort', max(w, h) > 4096 and np.percentile(diff[:cut], 99) < 12, (w, h, np.percentile(diff[:cut], 99)))
        check('9. Quellenangabe unten im Bild', np.percentile(diff[-3:], 50) > 40 and json.loads(f['lage.json'])['image']['width_px'] == w, np.percentile(diff[-3:], 50))
    g.evaluate("document.querySelector('.export-body [name=stamp]').click()")
    g.click('.export-rest [data-add=names]')
    # 6: Straßburg – links Frankreich, rechts Deutschland (hier nur das Satellitenbild)
    check('6. In Niedersachsen fragt niemand die Nachbarn', not any(h in u for u in asked for h in ('geopf.fr', 'pdok.nl', 'wien.gv.at', 'ngi.be', 'cuzk')))
    go_to(7.8, 48.58, 14)
    g.wait_for_timeout(4000)
    pick('base', 'sat')
    pick('format', 'png')
    what('image')
    f = load()
    with rast(f, 'bild.png') as r:
        a = r.read()[:3].astype(float)
        X = r.transform.c + (np.arange(r.width) + .5) * r.transform.a
        Y = r.transform.f + (np.arange(r.height) + .5) * r.transform.e
        X, Y = np.meshgrid(X, Y)
        diff = np.abs(a - np.moveaxis(colour(X, Y), -1, 0)).max(0)
        cut = 7.8 * HALF / 180
        check('6. Grenze: kein weißer Rand, beide Seiten richtig', X.min() < cut < X.max() and np.percentile(diff, 99) < 12, np.percentile(diff, 99))
    check('6. Frankreich angefragt und genannt', any('geopf.fr' in u for u in asked) and 'IGN, BD ORTHO' in f['LIZENZ.md'].decode() and 'Licence Ouverte 2.0' in f['LIZENZ.md'].decode())
    go_to(-83.03, 42.31, 14)
    g.wait_for_timeout(4000)
    f = load()
    with rast(f, 'bild.png') as r:
        a = r.read()[:3].astype(float)
        Y = r.transform.f + (np.arange(r.height) + .5) * r.transform.e
        X, Y = np.meshgrid(r.transform.c + (np.arange(r.width) + .5) * r.transform.a, Y)
        diff = np.abs(a - np.moveaxis(colour(X, Y), -1, 0)).max(0)
        check('6. USA: graue Füllung an der Grenze weg', Y.min() < GREY < Y.max() and np.percentile(diff, 99) < 12, np.percentile(diff, 99))
    check('6. USA genannt', 'USGS' in f['LIZENZ.md'].decode())
    go_to(-72.5, 45.012, 13)
    g.wait_for_timeout(4000)
    f = load()
    with rast(f, 'bild.png') as r:
        a = r.read()[:3].astype(float)
        green = ((a[1] > 230) & (a[0] < 40) & (a[2] < 40)).mean()
        check('6. Québec: am Umriss abgeschnitten, kein Grün', any('Inventaire_Ecoforestier' in u for u in asked) and green < .001, green)
    check('6. Québec mit Namen genannt', 'Kanada (Québec)' in f['LIZENZ.md'].decode())
    # 7: Mapterhorn hat Vorrang – ganz abgedeckt: der Dienst des Landes bleibt ungefragt; am Rand beide; ohne Abdeckung nur er
    check('7. Ohne feine Bilder keine Abfrage der Abdeckung', not any('.mvt' in u for u in asked), [u for u in asked if '.mvt' in u][:2])
    g.evaluate("localStorage.setItem('wmap.stats.asked', '1'); localStorage.removeItem('wmap.usage')")
    for name, lon, by, mh in (('ganz', 11.5, False, True), ('Rand', 11.6, True, True), ('ohne', 11.72, True, False)):
        g.wait_for_timeout(2000)     # Kacheln des vorigen Ausschnitts sind sonst noch unterwegs
        asked.clear()
        go_to(lon, 48.14, 16)
        g.wait_for_timeout(5000)
        got = any('geoservices.bayern' in u for u in asked), any(re.search(r'mapterhorn\.com/imagery/1[4-9]/', u) for u in asked)
        check(f'7. Mapterhorn {name}', got == (by, mh), got)
        if name == 'ganz':
            f = load()
            text = f['LIZENZ.md'].decode()
            check('7. Quelle von Mapterhorn genannt', 'DOP20 Bayern' in text and 'Luftbild Bayern' not in text)
            with rast(f, 'bild.png') as r:
                a = r.read()[:3].astype(float)
                X, Y = np.meshgrid(r.transform.c + (np.arange(r.width) + .5) * r.transform.a, r.transform.f + (np.arange(r.height) + .5) * r.transform.e)
                diff = np.abs(a - np.moveaxis(colour(X, Y), -1, 0)).max(0)
                check('7. Bild am richtigen Ort', np.percentile(diff, 99) < 12, np.percentile(diff, 99))
    g.wait_for_timeout(5500)
    use = g.evaluate("JSON.parse(localStorage.getItem('wmap.usage') ?? '{}')")
    check('7. Gezählt: wer liefert', all(use.get(k, 0) > 0 for k in ('src:aerial:mapterhorn', 'src:aerial:de_by', 'srcms:aerial:de_by')), use)
    g.click('.area-export [data-x=close]')
    g.wait_for_timeout(300)
    check('Zugemacht: Dialog weg', not g.locator('.area-export').count())
    check('keine JS-Fehler', not errors, errors)
    b.close()
sys.exit(0 if all(checks.values()) else 1)
