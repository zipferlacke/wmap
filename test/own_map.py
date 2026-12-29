"""Eigene Karten (js/data/own-map.js, js/pages/karte.js), Einbetten (index.html?einbetten, einbinden.html, embed.js):

1. Lesen: GeoJSON (auch simplestyle), KML, CSV; Farben, Symbole und Links von außen sind sauber; große Dateien vollständig
2. Link: packen und auspacken ergibt dasselbe; 100 Punkte bleiben unter 3000 Zeichen; KML und GeoJSON hin und zurück
3. Anlegen: Punkt setzen, Titel, Link-Knopf, Symbol über die Suche, Farbe, verschieben, speichern
4. Teilen: Dialog, QR-Code, Schritte „Von einer Adresse“ samt Prüfung; fremde Karte ansehen und behalten
5. Eingebettet: nur die Karte; Startseite ohne Leiste und ohne eigene Daten
6. embed.js: eigene MapLibre-Karte, Schalter im Skript und Knöpfe, eigene Ebene darüber

Aufruf: python3 test/own_map.py [http://127.0.0.1:8080/wmap/] [bild.png] – braucht playwright
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8080/wmap/')
SHOT = next((a for a in sys.argv[1:] if a.endswith('.png')), None)
errs, ok = [], True
line = lambda i, t, sl: {'id': i, 'type': t, 'source': 'openmaptiles', 'source-layer': sl, **({'paint': {'line-color': '#fff'}} if t == 'line' else {'paint': {'fill-color': '#ddd'}} if t == 'fill' else {})}
STYLE = {'version': 8, 'glyphs': 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', 'sources': {'openmaptiles': {'type': 'vector', 'tiles': ['https://tiles.openfreemap.org/x/{z}/{x}/{y}.pbf'], 'maxzoom': 14}},
         'layers': [{'id': 'background', 'type': 'background', 'paint': {'background-color': '#eef0ea'}}, line('building', 'fill', 'building'), line('road_minor', 'line', 'transportation'),
                    {'id': 'building-3d', 'type': 'fill-extrusion', 'source': 'openmaptiles', 'source-layer': 'building', 'minzoom': 14}]}
REMOTE = {'type': 'FeatureCollection', 'name': 'Ferne <b>Karte</b>', 'features': [{'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [9.93, 51.53]},
          'properties': {'title': '<img src=x onerror=window.boese=1>', 'description': 'Siehe kita-linde.de/preise.', 'marker-color': 'red;}', 'marker-symbol': '"><script>', 'url': 'javascript:alert(1)'}}]}


def check(name, good, info=''):
    global ok
    ok = ok and bool(good)
    print('ok    ' if good else 'FALSCH', name, '' if good else str(info)[:700])


def serve(r):
    u = r.request.url
    head = {'access-control-allow-origin': '*'}
    if 'fetch.php' in u:
        return r.fulfill(status=502, content_type='application/json', body='{"error":"offline"}')
    if '/bEnd/' in u:
        return r.fulfill(status=200, content_type='application/json', body=json.dumps([0, []]))
    if u.startswith(URL.split('/wmap')[0]):
        return r.continue_()
    if u == 'https://raw.githubusercontent.com/a/b/main/karte.geojson':
        return r.fulfill(status=200, headers=head, body=json.dumps(REMOTE))
    if 'zu.example' in u:
        return r.abort()
    if '/styles/' in u:
        return r.fulfill(status=200, content_type='application/json', headers=head, body=json.dumps(STYLE))
    if 'photon' in u:
        return r.fulfill(status=200, content_type='application/json', headers=head, body=json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [9.9, 51.5]}, 'properties': {'name': 'Gasthaus Linde', 'osm_type': 'N', 'osm_id': 1, 'osm_key': 'amenity', 'osm_value': 'restaurant', 'city': 'Göttingen', 'street': 'Dorfstraße', 'housenumber': '4'}}]}))
    return r.fulfill(status=204, headers=head)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(viewport={'width': 420, 'height': 900}, service_workers='block', locale='de-DE')
    c.add_init_script("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1')")
    g = c.new_page()
    g.on('pageerror', lambda e: errs.append(str(e)))
    g.route('**/*', serve)
    shots = []

    def shot(what=g):
        if SHOT:
            what.wait_for_timeout(500)
            shots.append(SHOT.replace('.png', f'-{len(shots) + 1}.png'))
            what.screenshot(path=shots[-1])

    g.goto(URL + 'offline.html')
    r = g.evaluate("""async () => {
      const M = await import('./js/data/own-map.js');
      const read = async (s, file) => (await M.readMap(new TextEncoder().encode(s), { file }));
      const gj = await read(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [9.9, 51.5] }, properties: { title: 'A', 'marker-color': '#F00', 'marker-symbol': 'cake', url: 'https://a.de/x', url_text: 'Kuchen', pegel: 3 } }] }), 'x.geojson');
      const kml = await read('<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>K</name><Placemark><name>B</name><description>Hallo&lt;br&gt;Welt</description><styleUrl>#icon-1899-0288D1</styleUrl><Point><coordinates>9.9,51.5,0</coordinates></Point></Placemark></Document></kml>', 'k.kml');
      const csv = await read('Name;Breite;Länge;Preis\\n"C; D";51,5;9,9;2\\n', 'liste.csv');
      const many = M.emptyMap('Flohmarkt', 'Sonntag');
      many.data.features = Array.from({ length: 100 }, (_, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [+(9.93 + i * 0.0003).toFixed(5), 51.53] }, properties: { name: `Stand ${i + 1}`, text: ['Kleidung', 'Bücher', 'Spielzeug'][i % 3], url: '', icon: M.MAP_ICONS[i % 9], color: M.MAP_COLORS[i % 5] } }));
      const code = await M.packMap(many), back = await M.unpackMap(code);
      gj.name = 'Rund';
      const again = await read(M.toGeoJson(gj)), kagain = await read(M.toKml(gj), 'a.kml'), link = await M.unpackMap(await M.packMap(gj));
      const pr = (l) => l.data.features[0].properties;
      return { gj: pr(gj), kml: pr(kml), kmlName: kml.name, csv: pr(csv), csvAt: csv.data.features[0].geometry.coordinates, len: code.length, same: back.data.features.every((f, i) => Object.entries(many.data.features[i].properties).every(([k, v]) => f.properties[k] === v)), again: pr(again), kagain: pr(kagain), link: pr(link), raw: (await import('./js/services/fetch.js')).fileUrl('https://github.com/a/b/blob/main/karte.geojson') };
    }""")
    check('Lesen: GeoJSON, KML, CSV', r['gj'] == {'pegel': 3, 'name': 'A', 'text': '', 'url': 'https://a.de/x', 'url_text': 'Kuchen', 'icon': 'cake', 'color': '#ff0000'} and r['kml']['text'] == 'Hallo\nWelt' and r['kml']['color'] == '#0288d1' and r['kmlName'] == 'K'
          and r['csv']['name'] == 'C; D' and r['csvAt'] == [9.9, 51.5], r)
    check('Link, GeoJSON und KML hin und zurück', r['same'] and r['len'] < 3000 and r['again'] == r['gj'] and r['link'] == r['gj'] and r['kagain']['url_text'] == 'Kuchen' and r['kagain']['color'] == '#ff0000' and r['raw'].startswith('https://raw.github'), r)

    # 3 · Anlegen
    main = lambda text: g.locator('dialog[open]:not(#sheet) button', has_text=text).last.click()
    g.goto(URL + 'karte.html?neu')
    g.fill('dialog[open] input[name=name]', 'Dorfflohmarkt')
    main('Speichern')
    g.wait_for_selector('.karte-hint:not([hidden])')
    g.mouse.click(200, 400)
    g.wait_for_selector('.own-form')
    g.fill('[name=name]', 'Stand 1')
    g.fill('[name=text]', 'Preise: kita-linde.de/preise.')
    g.fill('[name=url]', 'kita-linde.de/kuchen')
    g.fill('[name=url_text]', 'Kuchenliste')
    g.click('[data-act=icons]')
    g.wait_for_selector('.icon-grid')
    shot()
    g.fill('.icon-search input', 'kuch')
    g.wait_for_timeout(300)
    first = g.get_attribute('.icon-grid button', 'data-icon')
    g.fill('.icon-search input', 'volcano')
    g.wait_for_timeout(300)
    check('Symbolsuche: deutsch und in allen', first == 'cake' and g.get_attribute('.icon-grid button', 'data-icon') == 'volcano', first)
    g.click('.icon-grid [data-icon=volcano]')
    g.wait_for_selector('.own-form')
    g.click('[data-color="#2f9e44"]')
    shot()
    big = g.evaluate("""async () => {
      const M = await import('./js/data/own-map.js'), F = await import('./js/services/fetch.js'), n = 20000, note = 'x'.repeat(700);
      const s = JSON.stringify({ type: 'FeatureCollection', features: Array.from({ length: n }, (_, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [9 + (i % 200) / 200, 51 + i / n] }, properties: { name: `P${i}`, text: note, wert: i } })) });
      const old = window.fetch; window.fetch = async (u, o) => (String(u).startsWith('https://gross.example/') ? new Response(s, { headers: { 'content-length': s.length } }) : old(u, o));
      const l = await M.fetchMap('https://gross.example/karte.geojson'); window.fetch = old;
      return { mb: s.length / 1e6, count: l.count, max: (await import('./js/map/layers.js')).numericProps(l.data).find((x) => x.key === 'wert').max };
    }""")
    check('Große Datei von einer Adresse: alle Objekte, Farbverlauf über alle Werte', big['mb'] > 12 and big['count'] == 20000 and big['max'] == 19999, big)
    before = g.evaluate("async () => (await (await import('./js/map/layers.js')).layers.all()).at(-1)?.data.features.length")
    g.click('[data-act=save]')
    g.wait_for_selector('.own-link')
    shot()
    get = "async () => (await (await import('./js/map/layers.js')).layers.all()).at(-1)"
    l = g.evaluate(get)
    pr = l['data']['features'][0]['properties']
    check('Anlegen: gespeichert mit Symbol, Farbe, Link', before == 0 and pr['icon'] == 'volcano' and pr['color'] == '#2f9e44' and pr['url'] == 'https://kita-linde.de/kuchen' and pr['name'] == 'Stand 1' and l['name'] == 'Dorfflohmarkt', (before, pr))
    links = g.evaluate("[...document.querySelectorAll('.karte-view a[target=_blank]')].map((a) => [a.textContent.trim(), a.href])")
    check('Links im Text und als Knopf', ['kita-linde.de/preise', 'https://kita-linde.de/preise'] in links and any('Kuchenliste' in x[0] for x in links), links)
    g.click('[data-act=edit]')
    g.click('[data-act=move]')
    g.wait_for_selector('.own-pin:not([hidden])')
    g.wait_for_timeout(600)
    shot()
    tip = g.evaluate("(() => { const p = document.querySelector('.own-pin').getBoundingClientRect(); return [p.left + p.width / 2, p.bottom]; })()")
    g.mouse.move(200, 250)
    g.mouse.down()
    g.mouse.move(140, 200, steps=6)
    g.mouse.up()
    g.wait_for_timeout(900)
    want = g.evaluate("([x, y]) => __wmap.map.unproject([x, y]).toArray()", tip)
    g.click('[data-act=move-here]')
    g.wait_for_timeout(400)
    now = g.evaluate(get)['data']['features'][0]
    was = l['data']['features'][0]['geometry']['coordinates']
    at = now['geometry']['coordinates']
    check('Verschieben: sitzt unter der Spitze, Text bleibt', abs(at[0] - want[0]) < 1e-5 and abs(at[1] - want[1]) < 1e-5 and at != was and now['properties'] == pr, (was, at, want))

    # 4 · Teilen
    g.click('[data-act=cancel]')
    g.click('.karte-view [data-act=list]')
    g.click('[data-act=share]')
    g.wait_for_selector('.own-ways')
    shot()
    g.click('[data-pick=once]')
    g.wait_for_selector('.own-qr svg')
    shot()
    check('QR-Code da', g.locator('.own-qr svg path').count() > 0)
    main('Kopieren')
    g.click('[data-act=share]')
    g.click('[data-pick=forever]')
    g.fill('.own-forever [name=url]', 'https://zu.example/karte.geojson')
    g.wait_for_selector('.own-check.bad', timeout=5000)
    bad = g.inner_text('.own-check')
    g.fill('.own-forever [name=url]', 'https://github.com/a/b/blob/main/karte.geojson')
    g.wait_for_selector('.own-check.ok', timeout=5000)
    shot()
    check('Adresse wird geprüft', 'zu.example' in bad and '1' in g.inner_text('.own-check'), bad)
    main('QR-Code zeigen')
    g.wait_for_selector('.own-url')
    far = g.inner_text('.own-url')
    check('Link zur Adresse', '?von=https%3A%2F%2Fgithub.com' in far, far)
    f = c.new_page()
    f.on('pageerror', lambda e: errs.append(str(e)))
    f.route('**/*', serve)
    f.goto(URL + 'karte.html' + far[far.index('?'):])
    f.wait_for_selector('.own-list')
    f.click('.own-list button')
    html = f.inner_html('.karte-view')
    check('Fremde Karte: nichts Gefährliches', '&lt;img' in html and 'javascript:' not in html and f.evaluate('window.boese') is None and 'https://kita-linde.de/preise' in html, html)
    f.click('.karte-view [data-act=list]')
    f.click('[data-act=keep]')
    f.wait_for_timeout(500)
    kept = f.evaluate("async () => (await (await import('./js/map/layers.js')).layers.all()).find((x) => x.name.startsWith('Ferne'))")
    check('Behalten: eigene Ebene, bleibt aktuell', kept['source']['live'] and kept['onMain'] and f.locator('[data-act=add]').count() == 0, kept['source'])

    # 5 · Eingebettet
    f.goto(URL + 'karte.html' + far[far.index('?'):] + '&nur=karte')
    f.wait_for_timeout(1500)
    vis = lambda s: f.evaluate("(s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }", s)
    check('Eingebettet: nur Karte und Link zu WMap', not vis('.tour-head') and not vis('#sheet') and vis('.embed-open') and 'nur=karte' not in f.get_attribute('.embed-open', 'href'), f.get_attribute('.embed-open', 'href'))
    f.goto(URL + 'index.html?ort=9.9,51.5&name=Gasthaus%20Linde&einbetten')
    f.wait_for_selector('#sheet[open]', timeout=20000)
    f.wait_for_timeout(1200)
    shot(f)
    check('Startseite eingebettet: Suche und Ort, keine Leiste', vis('#search') and not vis('.appbar') and not vis('.appnav') and 'Gasthaus Linde' in f.inner_text('#sheet') and vis('.embed-open') and 'einbetten' not in f.get_attribute('.embed-open', 'href'), (vis('#search'), vis('.appbar'), vis('.appnav')))
    f.goto(URL + 'einbinden.html')
    f.fill('#embed-q', 'Gasthaus')
    f.wait_for_selector('.embed-hits button')
    f.click('.embed-hits button')
    f.wait_for_timeout(2500)
    shot(f)
    code = f.inner_text('[data-tab=anfahrt] .own-code')
    check('Code für die Anfahrt', 'index.html?ort=9.9,51.5&amp;name=Gasthaus%20Linde&amp;einbetten' in code and code.startswith('<iframe'), code)

    # 6 · embed.js
    f.goto(URL + 'einbinden.html#entwickler')
    f.wait_for_function("window.__embed?.map.getLayer('hillshade')", timeout=15000)
    f.evaluate("document.querySelector('.embed-map').scrollIntoView()")
    shot(f)
    r = f.evaluate("""async () => {
      const w = window.__embed, m = w.map, vis = (id) => !!m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== 'none';
      const out = { start: [w.satellite, w.buildings, w.relief, w.trails], b: vis('building-3d'), h: vis('hillshade'), knobs: document.querySelectorAll('.wmap-buttons button').length };
      w.relief = false; w.buildings = false; w.satellite = true; w.trails = true;
      Object.assign(out, { b2: vis('building-3d'), h2: vis('hillshade'), sat: vis('sat-world'), fine: vis('sat-ni'), trails: vis('wmap-trails') });
      document.querySelector('.wmap-buttons button').click();
      out.sat2 = vis('sat-world') || w.satellite;
      w.dark = true; out.dark = m.getPaintProperty('background', 'background-color'); w.dark = false; out.light = m.getPaintProperty('background', 'background-color');
      m.addSource('mein', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); m.addLayer({ id: 'mein', type: 'circle', source: 'mein' });
      out.own = !!m.getLayer('mein');
      return out;
    }""")
    check('embed.js: Schalter, Knöpfe, dunkel, eigene Ebene', r['start'] == [False, True, True, False] and r['b'] and r['h'] and r['knobs'] == 3 and not r['b2'] and not r['h2'] and r['sat'] and r['fine'] and r['trails'] and not r['sat2'] and r['dark'].startswith('hsl') and r['light'] == '#eef0ea' and r['own'], r)
    b.close()

check('Keine Fehler auf den Seiten', not errs, errs)
if shots:
    print('Bilder:', *shots)
print('ERGEBNIS', 'ok' if ok else 'FALSCH')
sys.exit(0 if ok else 1)
