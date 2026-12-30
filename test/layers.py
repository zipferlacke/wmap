"""Ebenen-Menü, Straßennummern und Farbe der Linie im Planer (Kacheln und Wege von den echten Servern):

1. Kacheln Karte, Satellit und Umsehen (Beta); ohne Aktiviertes nur Relief und 3D-Gebäude; der Fokus bleibt nach dem Antippen
2. „Wandern & Rad“ aus 3.3.0 wird zu Wanderwegen und Relief
3. Hinweis und Legende nur zu dem, was an ist
4. Kachel „Umsehen“ startet Street View
5. Nummern von Autobahnen bei Zoom 7, von Autobahnen und Bundesstraßen bei Zoom 9,5
6. Planer: keine Umsehen-Kachel; Farbe der Linie im Blatt (nicht bei leerer Tour), Tippen färbt die Linie und bleibt
7. Unter „Erweiterungen“ aktivieren und deaktivieren
9. Ab sechs Ebenen: fünf im Popup, alle in der Liste mit Suche
8. Farbige Linien und Flächen (Wege, Bahnstrecken, Route, Verkehr, Sperrungen) liegen unter der Beschriftung

Aufruf: python3 test/layers.py [http://127.0.0.1:8080/wmap/] – braucht playwright
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8080/wmap/')
ok = True


def check(name, good, info=''):
    global ok
    ok = ok and bool(good)
    print('ok    ' if good else 'FALSCH', name, '' if good else info)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(viewport={'width': 1100, 'height': 900}, service_workers='block', locale='de-DE')
    c.add_init_script("""if (location.protocol !== 'about:') { localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] }));
      localStorage.setItem('wmap.stats.asked', '1');
      if (!localStorage.getItem('wmap.layers')) localStorage.setItem('wmap.layers', JSON.stringify({ base: 'map', relief: false, focus: true, rails: true })); }""")
    g = c.new_page()
    errs = []
    g.on('pageerror', lambda e: errs.append(str(e)))
    saved = lambda: json.loads(g.evaluate("localStorage.getItem('wmap.layers')"))
    on = lambda n: g.evaluate("(n) => document.querySelector(`.layer-menu [name=${n}]`).checked", n)
    tap = lambda n: (g.click(f'.layer-menu .layer-row:has([name={n}])'), g.wait_for_timeout(400))
    refs = "() => window.__wmap.map.queryRenderedFeatures({ layers: ['highway-shield-non-us'] }).map((f) => f.properties.ref)"

    g.goto(URL + 'index.html?view=9.93,51.53,9.5,0')
    g.wait_for_function('window.__wmap?.map?.loaded?.()', timeout=40000)
    g.click('.layer-ctrl button')
    g.wait_for_selector('.layer-bases button')
    tiles = [' '.join(x.replace('streetview', '').split()) for x in g.locator('.layer-bases button').all_inner_texts()]
    check('1. Karte, Satellit, Umsehen Beta', tiles == ['Karte', 'Satellit', 'Umsehen Beta'], tiles)
    check('2. „Wandern & Rad“ übernommen', on('hiking') and on('relief') and g.locator('.layer-menu [name=focus]').count() == 0)
    names = lambda: g.evaluate("[...document.querySelectorAll('.layer-menu input[type=checkbox]')].map((x) => x.name)")
    check('2. nur, was an war, steht im Menü', names() == ['relief', 'houses', 'hiking', 'rails'], names())
    tap('rails')
    check('3. ohne Bahnstrecken keine Legende, der Knopf bleibt', g.locator('.rail-kinds').count() == 0 and 'rails' in names())
    tap('rails')
    check('3. mit Bahnstrecken Legende', g.locator('.rail-kinds').count() == 1 and saved()['rails'] and 'focus' not in saved(), saved())
    check('1. Fokus bleibt auf dem Knopf', g.evaluate('document.activeElement.name') == 'rails', g.evaluate('document.activeElement.outerHTML.slice(0, 80)'))
    g.click('.layer-bases [data-base=sat]')
    g.wait_for_timeout(500)
    check('1. Fokus bleibt auf der Kachel', g.evaluate('document.activeElement.dataset.base') == 'sat')
    g.click('.layer-bases [data-base=map]')
    tap('rails')
    tap('hiking')
    check('3. ohne Wege kein Hinweis', g.locator('.layer-menu .layer-note').count() == 0, g.locator('.layer-menu .layer-note').all_inner_texts())

    check('9. zwei Ebenen: keine Liste', g.locator('.layer-menu [data-l=all]').count() == 0)
    g.evaluate("""async () => { const { layers, newLayer } = await import('./js/map/layers.js');
      for (let i = 0; i < 6; i += 1) await layers.put({ ...newLayer(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [9.93, 51.53] } }] }), { name: `Punkte ${i}`, source: { kind: 'file' } }), id: `t${i}` }); }""")
    g.keyboard.press('Escape')
    g.click('.layer-ctrl button')
    g.wait_for_timeout(400)
    check('9. viele Ebenen: fünf im Popup, der Rest in der Liste', g.locator('.layer-part .layer-row input').count() == 5 and '8' in g.inner_text('.layer-menu [data-l=all]'), g.inner_text('.layer-menu'))
    g.click('.layer-menu [data-l=all]')
    g.fill('.layer-menu [name=q]', 'punkte 4')
    check('9. Suche', g.locator('.layer-all .layer-row').count() == 1)
    g.click('.layer-all .layer-row')
    g.wait_for_timeout(500)
    g.click('.layer-menu [data-l=back]')
    g.wait_for_timeout(400)
    check('9. dazugeschaltet: auf der Karte und im Popup', g.evaluate("!!window.__wmap.map.getLayer('own-t4-point')") and 'Punkte 4' in g.inner_text('.layer-part >> nth=0'), g.inner_text('.layer-menu'))

    try:
        g.wait_for_function(f"() => {{ const r = ({refs})(); return r.some((x) => /^A/.test(x)) && r.some((x) => /^B/.test(x)); }}", timeout=15000)
    except Exception:
        pass
    r = g.evaluate(refs)
    check('5. Zoom 9,5: Autobahnen und Bundesstraßen', any(x[0] == 'A' for x in r) and any(x[0] == 'B' for x in r), r)
    over = g.evaluate("""() => { const l = window.__wmap.map.getStyle().layers, first = l.findIndex((x) => x.type === 'symbol' && /label|name/.test(x.id));
      return l.slice(first).filter((x) => ['line', 'fill', 'raster'].includes(x.type)).map((x) => x.id); }""")
    check('8. keine Linie über der Beschriftung', over == [], over)
    g.evaluate('window.__wmap.map.jumpTo({ zoom: 7 })')
    try:
        g.wait_for_function(f"() => new Set(({refs})().filter((x) => /^A/.test(x))).size > 4", timeout=15000)
    except Exception:
        pass
    r = g.evaluate(refs)
    check('5. Zoom 7: mehrere Autobahnen', len({x for x in r if x[0] == 'A'}) > 4, r)

    g.evaluate('window.__wmap.map.jumpTo({ center: [9.93512, 51.53455], zoom: 17 })')
    g.evaluate("document.querySelector('.layer-bases [data-l=street]').click()")
    try:
        g.wait_for_function('window.__wmap.map.wmapStreet?.active', timeout=20000)
    except Exception:
        pass
    check('4. Umsehen startet', g.evaluate('!!window.__wmap.map.wmapStreet?.active') and g.locator('.layer-menu').is_hidden())

    g.goto(URL + 'tour.html')
    g.wait_for_selector('[data-begin=tap]', timeout=20000)
    check('6. leere Tour ohne Farbwahl', g.locator('.track-color').is_hidden())
    g.click('[data-begin=tap]')
    g.wait_for_timeout(1500)
    for x, y in ((700, 300), (820, 400)):
        g.mouse.click(x, y)
        g.wait_for_timeout(1200)
    g.wait_for_selector('.track-color [data-plan-color=surface]', timeout=30000)
    line = """() => { const m = window.__wmap?.map ?? window.__tour?.map; return JSON.stringify(m ? m.getStyle().layers.filter((l) => l.type === 'line' && l.paint?.['line-gradient']).map((l) => l.paint['line-gradient']) : null); }"""
    g.wait_for_timeout(2500)
    before = g.evaluate(line)
    g.click('.track-color [data-plan-color=surface]')
    g.wait_for_timeout(1000)
    after = g.evaluate(line)
    check('6. Tippen färbt die Linie um', before != after, (before or '')[:200])
    check('6. Wahl gemerkt', g.evaluate("localStorage.getItem('wmap.planColor')") == '"surface"' and g.evaluate('document.activeElement.dataset.planColor') == 'surface')
    g.click('.layer-ctrl button')
    g.wait_for_selector('.layer-bases button')
    check('6. im Planer keine Umsehen-Kachel', g.locator('.layer-bases button').count() == 2)
    g.goto(URL + 'plugins.html?id=wmt-cycling')
    act = '.plug-actions [data-act=toggle]'
    g.click(act + '.primary')
    g.wait_for_selector(act + ':not(.primary)')
    check('7. Radwege aktiviert: im Menü und an', 'cycling' in saved()['added'] and saved()['cycling'], saved())
    g.click(act)
    g.wait_for_selector(act + '.primary')
    check('7. deaktiviert: weg', 'cycling' not in saved()['added'] and not saved()['cycling'], saved())
    check('ohne Skriptfehler', not errs, errs)
    b.close()
sys.exit(0 if ok else 1)
