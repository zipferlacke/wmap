"""Ebenen Skipisten und Bahnstrecken (map/rail-lines.js), Kacheln nachgestellt:

1. Erst unter „Erweiterungen“ aktiviert stehen beide im Ebenen-Menü
2. Skipisten kommen von Waymarked Trails, Bahnstrecken aus der Grundkarte ohne weiteren Dienst
3. Die Wahl bleibt nach dem Neuladen

Aufruf: python3 test/extra_layers.py [http://127.0.0.1:8080/wmap/] – braucht playwright
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8080/wmap/')
SHOT = next((a for a in sys.argv[1:] if a.endswith('.png')), None)
STYLE = {'version': 8, 'sources': {'openmaptiles': {'type': 'vector', 'tiles': ['https://tiles.openfreemap.org/x/{z}/{x}/{y}.pbf'], 'maxzoom': 14}}, 'layers': [{'id': 'background', 'type': 'background'}]}
asked, ok = [], True


def check(name, good, info=''):
    global ok
    ok = ok and bool(good)
    print('ok    ' if good else 'FALSCH', name, '' if good else info)


def serve(r):
    u = r.request.url
    if u.startswith(URL.split('/wmap')[0]):
        return r.continue_()
    asked.append(u)
    if '/styles/' in u:
        return r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(STYLE))
    return r.fulfill(status=204, headers={'access-control-allow-origin': '*'})


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(viewport={'width': 420, 'height': 900}, service_workers='block', locale='de-DE')
    c.add_init_script("if (location.protocol !== 'about:') localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); if (location.protocol !== 'about:') localStorage.setItem('wmap.stats.asked', '1')")
    g = c.new_page()
    errs = []
    g.on('pageerror', lambda e: errs.append(str(e)))
    g.route('**/*', serve)
    names = lambda: g.evaluate("[...document.querySelectorAll('.layer-menu input[type=checkbox]')].map((x) => x.name)")
    for n in ('slopes', 'rails'):
        g.goto(URL + f'plugins.html?id=wmt-{n}')
        g.click('.plug-actions [data-act=toggle]')
        g.wait_for_function("document.querySelector('.plug-actions [data-act=toggle]:not(.primary)')")
    asked.clear()
    g.goto(URL + 'index.html#13/51.54/9.94')
    g.wait_for_function('window.__wmap?.map?.loaded?.()', timeout=30000)
    g.wait_for_timeout(800)
    g.click('.layer-ctrl button')
    g.wait_for_timeout(400)
    check('1. Skipisten und Bahnstrecken im Menü', set(names()) == {'relief', 'houses', 'slopes', 'rails'} and g.evaluate("document.querySelector('.layer-menu [name=rails]').checked"), names())
    g.evaluate("window.__wmap.map.jumpTo({ center: [9.94, 51.54], zoom: 13 })")
    if SHOT:
        g.locator('.layer-menu input[name=rails]').scroll_into_view_if_needed()
        g.wait_for_timeout(300)
        g.screenshot(path=SHOT)
    g.wait_for_timeout(1200)
    check('2. Skipisten von Waymarked Trails', any('waymarkedtrails.org/slopes/' in u for u in asked))
    rail = g.evaluate("['rails-line', 'rails-tunnel'].map((id) => window.__wmap.map.getLayoutProperty(id, 'visibility'))")
    check('2. Bahnstrecken aus der Grundkarte', rail == ['visible', 'visible'] and not any('railway' in u for u in asked), rail)
    g.reload()
    g.wait_for_function('window.__wmap?.map?.loaded?.()', timeout=30000)
    g.wait_for_timeout(2500)
    check('3. Wahl bleibt nach dem Neuladen', g.evaluate("window.__wmap.map.getLayoutProperty('rails-line', 'visibility') === 'visible'"))
    check('keine JS-Fehler', not errs, errs)
    b.close()
sys.exit(0 if ok else 1)
