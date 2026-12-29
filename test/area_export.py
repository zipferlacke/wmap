"""Ausschnitt herunterladen (data/area-export.js, ui/area-export.js) und 3D-Gebäude aus – mit nachgestellten Kacheln

    python3 test/area_export.py [Adresse]      braucht playwright, rasterio, mgrs, pyproj und Chrome ($CHROME)

1. ZIP mit Bild, Lage, Höhen, lage.json, LIZENZ.md; „Nur Höhe“ und „Nur Bild“ lassen das andere weg
2. rasterio (GDAL) liest Bild (JPG, PNG, WebP) und Höhen am richtigen Ort; Farben und Höhen stimmen dort
3. Ecken in lage.json: UTM und MGRS wie pyproj und mgrs
4. Lizenzen: nur Länder, deren Dienst hier ein Bild liefert; eigene Ebene „selbst klären“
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


def tiles(r):
    u = r.request.url
    asked.append(u)
    head = {'access-control-allow-origin': '*'}
    if m := re.search(r'mapterhorn\.com/(imagery/)?(\d+)/(\d+)/(\d+)\.webp', u):
        z, x, y = map(int, m.groups()[1:])
        if not m[1] and z > 14:             # so fein gibt es hier nichts → gröbere Kachel
            return r.fulfill(status=404, headers=head)
        span = 2 * HALF / 2 ** z
        X, Y = mesh(x * span - HALF, HALF - y * span, span, TILE)
        if m[1]:
            return r.fulfill(status=200, headers=head, content_type='image/webp', body=png(colour(X, Y), 'WEBP'))
        v = ground(X, Y) + 32768
        return r.fulfill(status=200, headers=head, content_type='image/webp', body=png(np.stack([v // 256, v % 256, (v * 256) % 256], -1), 'WEBP'))
    if 'REQUEST=GetMap' in u:
        q = parse_qs(urlparse(u).query)
        w = int(q['WIDTH'][0])
        a = np.zeros((w, w, 4))
        if 'niedersachsen' in u:            # deckt alles ab, dieselben Farben
            b = list(map(float, q['BBOX'][0].split(',')))
            X, Y = mesh(b[0], b[3], b[2] - b[0], w)
            a = np.concatenate([colour(X, Y), np.full((w, w, 1), 255.)], -1)
        return r.fulfill(status=200, headers=head, content_type='image/png', body=png(a))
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
        if not g.locator('.layer-menu:not([hidden]):not(.area-export)').count():
            g.click('.layer-ctrl button')
        g.wait_for_timeout(400)
        g.click(sel) if value is None else g.select_option(sel, value)
        g.wait_for_timeout(700)

    # 5
    s = g.evaluate(look)
    check('5. Am schärfsten: Luftbilder über dem neuesten Satellitenbild', 'sat-s2-2025' in s['sat'] and 'sat-ni' in s['sat'] and 'sat-ch' in s['sat'], s)
    menu('.layer-menu select[name=year]', '2018')
    s = g.evaluate(look)
    check('5. Jahr 2018: nur dieses Satellitenbild', s['sat'] == ['sat-s2-2018'], s)
    if len(sys.argv) > 2:
        g.screenshot(path=f'{sys.argv[2]}/menue.png')
    menu('.layer-menu input[name=houses]')
    s = g.evaluate(look)
    check('5. Satellit ohne Häuser', not s['d3'] and not s['flat'], s)
    menu('.layer-menu [data-base=map]')
    s = g.evaluate(look)
    check('5. Karte: Grundrisse statt Häuser', not s['d3'] and s['flat'] and s['max'] == 24, s)
    menu('.layer-menu input[name=houses]')
    s = g.evaluate(look)
    check('5. wieder an', s['d3'] and s['max'] == 14, s)
    menu('.layer-menu [data-base=sat]')
    menu('.layer-menu select[name=year]', '')

    # 1–4
    menu('[data-l=export]')
    g.wait_for_timeout(2500)
    if len(sys.argv) > 2:
        g.screenshot(path=f'{sys.argv[2]}/auswahl.png')
        g.evaluate("document.querySelector('.area-export').scrollTop = 9999")
        g.wait_for_timeout(300)
        g.screenshot(path=f'{sys.argv[2]}/unten.png')
    names = g.locator('.export-sources li > span:last-child').all_inner_texts()
    check('4. Quellen: Niedersachsen, Satellit, Höhen, eigene Ebene', len(names) == 4 and 'Luftbild Niedersachsen' in names[0] and 'selbst klären' in ' '.join(names) and 'Thüringen' not in ' '.join(names), names)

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
    pick('what', 'heights')
    f = load()
    check('1. Nur Höhe', sorted(f) == ['LIZENZ.md', 'hoehen.tif', 'lage.json'], list(f))
    pick('what', 'image')
    pick('base', 'none')
    f = load()
    with rast(f, 'bild.webp') as r:
        check('1. Nur Bild, ohne Grundkarte', 'hoehen.tif' not in f and np.median(r.read()[:3]) > 250)
    pick('base', 'map')
    f = load()
    check('4. Karte: OpenStreetMap genannt', 'OpenStreetMap' in f['LIZENZ.md'].decode())
    g.click('.area-export [data-x=close]')
    check('Zugemacht: Rahmen weg', not g.locator('.area-frame').count() and not g.evaluate("document.body.classList.contains('exporting')"))
    check('keine JS-Fehler', not errors, errors)
    b.close()
sys.exit(0 if all(checks.values()) else 1)
