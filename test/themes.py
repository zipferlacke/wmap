"""Themes (js/core/look.js, js/pages/plugin-look.js), Katalog nachgestellt:

1. cleanLook lässt nur Farben und bekannte Wörter durch; unlesbare Farben werden nachgerückt
2. Mitgeliefertes nutzen: Farben auf jeder Seite, Route auf der Karte, Standard nimmt alles zurück
3. Eigenes bauen: Seite zeigt es sofort, Abbrechen nimmt es zurück, Speichern behält es
4. Link (#theme=…): erst fragen, dann übernehmen; er überschreibt kein vorhandenes
5. Katalog: fremdes Theme mit HTML und Unsinn richtet nichts an

Aufruf: python3 test/themes.py [http://127.0.0.1:8080/wmap/] [bild.png] – braucht playwright
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8080/wmap/')
SHOT = next((a for a in sys.argv[1:] if a.endswith('.png')), None)
STYLE = {'version': 8, 'sources': {'openmaptiles': {'type': 'vector', 'tiles': ['https://tiles.openfreemap.org/x/{z}/{x}/{y}.pbf'], 'maxzoom': 14}}, 'layers': [{'id': 'background', 'type': 'background'}]}
SET = {'accent': '#ff0000', 'bg': '#101010', 'field': '#202020', 'text': '#f0f0f0', 'route': '#00ff00'}
CATALOG = [{'id': 7, 'name': '<img src=x onerror=window.boese=1>', 'description': 'x', 'operator': 'y', 'source_type': 'theme', 'status': 'public', 'mine': 0,
            'look': json.dumps({'light': {**SET, 'bg': 'url(https://boese.example/x)'}, 'dark': SET, 'corners': '</style>', 'font': 'constructor'})},
           {'id': 8, 'name': 'Kaputt', 'source_type': 'theme', 'status': 'public', 'mine': 0, 'look': 'nein'}]
errs, ok, foreign = [], True, []


def check(name, good, info=''):
    global ok
    ok = ok and bool(good)
    print('ok    ' if good else 'FALSCH', name, '' if good else info)


def serve(r):
    u = r.request.url
    if '/bEnd/' in u and 'plugins' in (r.request.post_data or ''):
        return r.fulfill(status=200, content_type='application/json', body=json.dumps([0, CATALOG]))
    if u.startswith(URL.split('/wmap')[0]):
        return r.continue_()
    foreign.append(u)
    if '/styles/' in u:
        return r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps(STYLE))
    return r.fulfill(status=204, headers={'access-control-allow-origin': '*'})


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(viewport={'width': 420, 'height': 900}, service_workers='block', locale='de-DE')
    c.add_init_script("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1')")
    g = c.new_page()
    g.on('pageerror', lambda e: errs.append(str(e)))
    g.route('**/*', serve)
    var = lambda n: g.evaluate("(n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim()", n)
    card = lambda text: g.locator('.plug-card', has_text=text).first.click()
    shots = []

    def shot():
        if SHOT:
            shots.append(SHOT.replace('.png', f'-{len(shots) + 1}.png'))
            g.screenshot(path=shots[-1])

    g.goto(URL + 'plugins.html?f=theme')
    g.wait_for_selector('.plug-card')
    r = g.evaluate("""async () => { const m = await import('./js/core/look.js');
      const bad = m.cleanLook({ id: '../x', name: 'a<b>', light: { accent: 'red', bg: '#ffffff', text: '#fefefe', field: '#ffffff', route: 'var(--x)' }, corners: '__proto__', font: 'x' });
      const s = m.shownColors(bad.light);
      return { bad, none: [null, 5, {}, { light: { accent: 'red' } }].map(m.cleanLook), text: m.contrast(s.text, '#ffffff'), all: m.LOOKS.flatMap((l) => ['light', 'dark'].map((k) => m.shownColors(l[k]).fixed.length)) }; }""")
    check('1. nur Farben und bekannte Wörter', r['bad']['light']['accent'] == '#1a73e8' and r['bad']['light']['route'] == '#1a73e8' and r['bad']['corners'] == 'round' and r['bad']['name'] == 'ab' and '/' not in r['bad']['id'] and r['none'] == [None] * 4, r)
    check('1. Unlesbares nachgerückt, Mitgeliefertes braucht das nicht', r['text'] >= 4.5 and not any(r['all']), r)
    shot()
    base = var('--surface-2')
    card('Wald')
    g.click('[data-act=toggle]')
    g.wait_for_timeout(500)
    check('2. Wald aktiv', var('--route') == '#2f7d4f', var('--route'))
    g.goto(URL + 'index.html#13/51.54/9.94')
    g.wait_for_function('window.__wmap?.map?.loaded?.()', timeout=30000)
    g.wait_for_timeout(800)
    line = lambda: json.dumps(g.evaluate("window.__wmap.map.getPaintProperty('route-main', 'line-color')"))
    check('2. gilt auf der Karte samt Route', var('--route') == '#2f7d4f' and '#d9480f' in line(), line())
    shot()
    g.goto(URL + 'plugins.html?f=theme')
    g.wait_for_selector('.plug-card')
    card('So kommt WMap')
    g.click('[data-act=toggle]')
    g.wait_for_timeout(500)
    check('2. Standard nimmt alles zurück', var('--surface-2') == base and g.evaluate("document.documentElement.style.getPropertyValue('--route')") == '', var('--surface-2'))

    g.goto(URL + 'plugins.html?f=theme')
    g.wait_for_selector('.plug-card')
    g.click('.plug-plus'); g.click('[data-pick=look]')
    g.evaluate("(() => { const i = document.querySelector('[data-look-color=accent]'); i.value = '#8b1a5c'; i.dispatchEvent(new Event('input', { bubbles: true })); })()")
    check('3. Seite zeigt es sofort', var('--route') == '#8b1a5c')
    g.click('[data-look=corners][data-v=square]')
    shot()
    g.click('[data-look=cancel]')
    g.wait_for_timeout(300)
    g.click('dialog[open] [value=yes]')
    g.wait_for_timeout(500)
    check('3. Abbrechen nimmt es zurück', var('--route') == '#1a73e8' and var('--round') == '1')
    g.click('.plug-plus'); g.click('[data-pick=look]')
    g.evaluate("(() => { const i = document.querySelector('[data-look-color=accent]'); i.value = '#8b1a5c'; i.dispatchEvent(new Event('input', { bubbles: true })); })()")
    g.fill('[data-look-text=name]', 'Beere')
    g.click('[data-look=mode][data-v=dark]')
    check('3. Name bleibt beim Umschalten', g.input_value('[data-look-text=name]') == 'Beere')
    g.click('[data-look=save]')
    g.wait_for_timeout(500)
    g.reload()
    g.wait_for_selector('.plug-hero')
    check('3. Gespeichert und aktiv nach dem Neuladen', var('--route') == '#8b1a5c' and 'Beere' in g.inner_text('.plug-hero'))
    shot()

    code = g.evaluate("(async () => { const { packJson } = await import('./js/data/store.js'); const own = JSON.parse(localStorage.getItem('wmap.looks'))[0]; return packJson({ ...own, name: 'Fremd', light: { ...own.light, accent: '#005f73' } }); })()")
    g.evaluate("(c) => { location.hash = `theme=${c}`; }", code)
    g.wait_for_selector('dialog[open] [value=yes]')
    asked = g.evaluate("localStorage.getItem('wmap.look')")
    g.wait_for_timeout(400)
    g.click('dialog[open] [value=yes]')
    g.wait_for_timeout(600)
    own = g.evaluate("JSON.parse(localStorage.getItem('wmap.looks')).map((l) => l.name)")
    check('4. Link: erst fragen, dann dazu, nichts überschrieben', 'Beere' in asked and own == ['Beere', 'Fremd'] and var('--route') == '#005f73', [asked, own])

    g.goto(URL + 'plugins.html?f=theme')
    g.wait_for_selector('.plug-card')
    n = g.locator('.plug-card').count()
    g.locator('.plug-card').filter(has_text='img src').first.click()
    g.click('[data-act=toggle]')
    g.wait_for_timeout(500)
    check('5. Fremdes Theme aus dem Katalog richtet nichts an', n == 7 and not g.evaluate('window.boese') and 'url' not in var('--surface') and not any('boese' in u for u in foreign), [n, foreign[-3:]])
    check('keine JS-Fehler', not errs, errs)
    b.close()
sys.exit(0 if ok else 1)
