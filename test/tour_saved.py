"""Geplante Tour trägt ihre Strecke selbst (data/tour-route.js, pages/tour.js, pages/wege.js), Farbe der Linie im Diagramm.

1. Erstes Öffnen rechnet, danach fragt der Planer den Routenserver nicht mehr – gleiche Zahlen, Diagramm und Wegtypen, nicht neu gespeichert
2. Übersicht der Tour: auch ohne Anfrage
3. Einen Punkt verschoben: nur seine zwei Abschnitte und einmal die Wegtypen
4. Farbe der Linie steht ganz oben; der Tooltip im Diagramm nennt Untergrund, Wegtyp, Steigung bzw. Höhe
5. Alte Tour ohne gespeicherte Strecke, Server weg: die Linie steht trotzdem da
6. Etappen einer gespeicherten Tour sind auf der Karte
7. Fester Verlauf: zweites Öffnen ohne Anfrage

Aufruf: python3 test/tour_saved.py [http://127.0.0.1:8080/wmap/] – braucht playwright und den Routenserver
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8080/wmap/')
TOUR = {'id': 'probe', 'name': 'Probe', 'profile': 'hike', 'description': '', 'created': 1, 'updated': 1,
        'points': [[9.935, 51.533], [9.955, 51.54], [9.975, 51.55], [9.99, 51.54], [9.97, 51.525], [9.94, 51.53]]}
ok = True


def check(name, good, info=''):
    global ok
    ok = ok and bool(good)
    print('ok    ' if good else 'FALSCH', name, '' if good else info)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(viewport={'width': 1100, 'height': 800}, service_workers='block', locale='de-DE')
    c.add_init_script("""if (location.protocol !== 'about:') { localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] }));
      localStorage.setItem('wmap.stats.asked', '1'); if (!localStorage.getItem('wmap.tours')) localStorage.setItem('wmap.tours', JSON.stringify([%s])); }""" % json.dumps(TOUR))
    g = c.new_page()
    errs, asked = [], []
    g.on('pageerror', lambda e: errs.append(str(e)))
    g.on('request', lambda r: asked.append(r.url.split('/')[-1].split('?')[0]) if 'valhalla' in r.url and r.method == 'POST' else None)
    stored = lambda: g.evaluate("JSON.parse(localStorage.getItem('wmap.tours')).find((x) => x.id === 'probe')")

    def put(js):
        g.goto(URL + 'datenschutz-gibt-es-nicht.html')
        g.evaluate("(js) => { const l = JSON.parse(localStorage.getItem('wmap.tours')); const t = l[0]; (0, eval)(`(t) => { ${js} }`)(t); localStorage.setItem('wmap.tours', JSON.stringify(l)); }", js)

    def openit(page='tour.html?id=probe', wait=".tour-ways .ways-bar"):
        asked.clear()
        g.goto(URL + page)
        if wait:
            g.wait_for_selector(wait, timeout=40000)
            g.wait_for_selector('.elevation svg path', state='attached', timeout=20000)
        g.wait_for_timeout(2500)

    numbers = lambda: g.evaluate("[...document.querySelectorAll('.tour-stats strong, .ways-legend')].map((x) => x.innerText)")

    def soon(js):
        try:
            g.wait_for_function(js, timeout=15000)
            return True
        except Exception:
            return False

    openit()
    first, before = numbers(), stored()
    check('1. erstes Öffnen rechnet und speichert', asked.count('route') == 5 and before.get('route', {}).get('y') and before['route'].get('s'), [asked, before.get('route')])
    print('      gespeichert:', len(json.dumps(before['route'])), 'Zeichen für', round(before['stats']['length'] / 1000, 1), 'km')
    openit()
    check('1. zweites Öffnen ohne Anfrage', not asked, asked)
    check('1. gleiche Zahlen und Wegtypen', numbers() == first, [first, numbers()])
    check('1. nicht neu gespeichert', stored()['updated'] == before['updated'])

    top = g.evaluate("(() => { const y = (s) => document.querySelector(s).getBoundingClientRect().top; return y('.track-color') < y('.tour-stats'); })()")
    check('4. Farbe der Linie ganz oben', top)
    box = g.locator('.elevation .dg_canvas').bounding_box()
    for mode, want in (('surface', 'Untergrund'), ('way', 'Wegtyp'), ('grade', 'Steigung'), ('ele', 'Höhe')):
        g.click(f'[data-plan-color={mode}]')
        g.mouse.move(box['x'] + box['width'] * .6, box['y'] + box['height'] * .5)
        g.wait_for_timeout(500)
        tip = g.evaluate("[...document.querySelectorAll('div')].filter((d) => / km/.test(d.innerText) && d.style.pointerEvents === 'none').map((d) => d.innerText)[0] ?? ''").split('\n')
        check(f'4. Tooltip nennt {want}', tip[1:2] == ['Höhe'] and tip[3:4] == [want] and len(tip) == 5 and tip[4], tip)
        g.mouse.move(900, 20)

    openit('wege.html?tour=probe')
    check('2. Übersicht ohne Anfrage', not asked, asked)

    put('t.points[2] = [9.978, 51.552]')
    openit()
    check('3. nur die zwei geänderten Abschnitte', asked.count('route') == 2 and asked.count('trace_attributes') == 1 and len(asked) == 3, asked)
    openit()
    check('3. danach wieder ohne Anfrage', not asked, asked)

    put('t.stages = [6000]')
    openit()
    check('6. Etappen auf der Karte', soon("window.__wmap.map.getSource('stages')"),
          g.evaluate("Object.keys(window.__wmap.map.getStyle().sources)"))

    put('t.fixed = true; delete t.route; t.stages = []')
    openit()
    check('7. fester Verlauf holt Höhen und Wegtypen', sorted(asked) == ['height', 'trace_attributes'], asked)
    openit()
    check('7. danach ohne Anfrage', not asked, asked)

    put('delete t.fixed; delete t.route')
    g.route(lambda u: 'valhalla' in u, lambda r: r.abort())
    openit(wait=None)
    check('5. Server weg: Strecke und Linie stehen da', any(ch.isdigit() for ch in g.inner_text('.st-length')) and soon("window.__wmap.map.querySourceFeatures('routes').length > 0"), g.inner_text('.st-length'))
    check('keine JS-Fehler', not errs, errs)
    b.close()
sys.exit(0 if ok else 1)
