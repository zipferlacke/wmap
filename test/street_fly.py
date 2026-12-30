"""Umsehen: rennen, fliegen, nicht durch Wände (js/map/street.js, js/map/buildings.js), Zäune und Hecken. Overpass nachgestellt:

1. Zaun, Holzzaun und Hecke aus OSM werden gezeichnet
2. Zweimal W und halten rennt; einmal W geht; nach dem Loslassen gilt wieder gehen
3. Rennend gegen Häuser: nie in einem gezeichneten Haus, in 12 Richtungen
4. Leertaste steigt und bleibt oben, höchstens 80 m; über Häuser hinweg geht es, Shift sinkt bis aufs Dach, auf der Straße bis zum Boden
5. Im offenen Dialog (Teilen) steigt die Leertaste nicht
6. In der Luft geht der Blick bis senkrecht nach unten, nach dem Landen hebt er sich auf 55°; das Menü hat kein „Fliegen“ mehr

Aufruf: python3 test/street_fly.py [http://127.0.0.1:8080/wmap/] [Bild.png] – braucht playwright
"""
import json
import math
import sys
from playwright.sync_api import sync_playwright

URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8080/wmap/')
SHOT = next((a for a in sys.argv[1:] if a.endswith('.png')), None)
LON, LAT = 9.93512, 51.53455
KX = 111320 * math.cos(math.radians(LAT))
at = lambda e, n: {'lon': LON + e / KX, 'lat': LAT + n / 111320}
way = lambda i, tags, *pts: {'type': 'way', 'id': i, 'tags': tags, 'geometry': [at(*p) for p in pts]}
OSM = [
    way(1, {'barrier': 'fence', 'fence_type': 'wood'}, (-2, 9), (6, 12)),
    way(2, {'barrier': 'fence', 'fence_type': 'chain_link'}, (6, 12), (12, 14)),
    way(3, {'barrier': 'hedge'}, (0, 16), (10, 20)),
]
ok = True


def check(name, good, info=''):
    global ok
    ok = ok and bool(good)
    print('ok    ' if good else 'FALSCH', name, '' if good else info)


def dist(a, b):
    return math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * 111320)


with sync_playwright() as p:
    b = p.chromium.launch(args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    c = b.new_context(viewport={'width': 700, 'height': 480}, service_workers='block', locale='de-DE')
    c.add_init_script("if (location.protocol !== 'about:') { localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1'); }")
    g = c.new_page()
    errs = []
    g.on('pageerror', lambda e: errs.append(str(e)))
    fake = lambda r: r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps({'elements': OSM}))
    g.route(lambda u: 'overpass' in u and not u.split('?')[0].endswith('.js'), fake)
    g.goto(URL + f'index.html?street={LON},{LAT},20,84')
    g.wait_for_function('window.__wmap?.map?.wmapStreet?.active', timeout=40000)
    g.wait_for_function('window.__wmap.map.wmapBuildings.thingCount().walls >= 3 && window.__wmap.map.wmapBuildings.satState().houses > 0', timeout=40000)
    check('1. Zäune und Hecke gezeichnet', True)
    g.wait_for_timeout(2500)
    if SHOT:
        g.screenshot(path=SHOT)
    where = lambda: g.evaluate('window.__wmap.map.wmapStreet.where')
    # Fuß unter der Oberkante eines gezeichneten Hauses?
    inside = lambda: g.evaluate("(() => { const m = window.__wmap.map, w = m.wmapStreet.where; return m.wmapBuildings.top(w.point) > m.queryTerrainElevation(w.point) + w.up + 1; })()")
    restart = lambda bearing: g.evaluate("([point, bearing]) => { const s = window.__wmap.map.wmapStreet; if (s.active) s.stop(); s.start({ point, bearing, look: 84 }); }", [[LON, LAT], bearing])

    # m/s über die Zeit, mit der die App rechnet (je Bild höchstens 0,25 s); Tasten im Browser ausgelöst, damit sie dicht aufeinander folgen
    def pace(double):
        restart(200)
        g.wait_for_timeout(700)
        return g.evaluate("""([double, kx]) => new Promise((done) => {
          const key = (type) => document.body.dispatchEvent(new KeyboardEvent(type, { key: 'w', code: 'KeyW', bubbles: true, cancelable: true }));
          const spot = () => window.__wmap.map.wmapStreet.where.point;
          if (double) { key('keydown'); key('keyup'); }
          key('keydown');
          let n = 0, sum = 0, last = 0, from;
          requestAnimationFrame(function frame(now) {
            if (n === 2) from = spot();
            if (n > 2) sum += Math.min(0.25, (now - last) / 1000);
            last = now;
            if (n++ < 2 || sum < 1) return requestAnimationFrame(frame);
            const to = spot();
            key('keyup');
            done(Math.hypot((to[0] - from[0]) * kx, (to[1] - from[1]) * 111320) / sum);
          });
        })""", [double, KX])

    slow, quick = pace(False), pace(True)
    check('2. Zweimal W ist deutlich schneller', quick > slow * 1.8, [slow, quick])
    g.wait_for_timeout(500)
    again = pace(False)
    check('2. danach wieder gehen', again < quick / 1.5, [again, quick])

    bad = []
    for i in range(12):
        restart(i * 30)
        g.keyboard.press('w')
        g.keyboard.down('w')
        for _ in range(5):
            g.wait_for_timeout(400)
            if inside():
                bad.append(i * 30)
                break
        g.keyboard.up('w')
    check('3. nie in einem Haus', not bad, bad)

    restart(330)
    g.keyboard.down('Space')
    g.wait_for_function('window.__wmap.map.wmapStreet.where.up >= 79.9', timeout=40000)
    g.wait_for_timeout(500)
    g.keyboard.up('Space')
    up = where()['up']
    check('4. höchstens 80 m', abs(up - 80) < .01, up)
    g.wait_for_timeout(700)
    check('4. bleibt oben', where()['up'] == up, where())
    g.keyboard.down('w')
    over = False
    for _ in range(60):
        g.wait_for_timeout(200)
        if g.evaluate('window.__wmap.map.wmapBuildings.top(window.__wmap.map.wmapStreet.where.point)') and g.evaluate('window.__wmap.map.wmapBuildings.top(window.__wmap.map.wmapStreet.where.point) > 0'):
            over = True
            break
    g.keyboard.up('w')
    check('4. über ein Haus hinweg', over, where())
    g.keyboard.down('Shift')
    g.wait_for_timeout(200)
    last = -1
    for _ in range(80):
        g.wait_for_timeout(500)
        now = where()['up']
        if now == last:
            break
        last = now
    g.keyboard.up('Shift')
    check('4. landet auf dem Dach', last > 2 and not inside(), last)

    restart(330)
    g.keyboard.down('Space')
    g.wait_for_timeout(1000)
    g.keyboard.up('Space')
    high = where()['up']
    g.keyboard.down('Shift')
    try:
        g.wait_for_function('window.__wmap.map.wmapStreet.where.up === 0', timeout=20000)
    except Exception:
        pass
    g.keyboard.up('Shift')
    check('4. auf der Straße bis zum Boden', high > 1 and where()['up'] == 0, [high, where()['up']])

    g.evaluate("(() => { const d = document.createElement('dialog'); d.innerHTML = '<button>x</button>'; document.body.append(d); d.showModal(); })()")
    g.keyboard.down('Space')
    g.wait_for_timeout(600)
    g.keyboard.up('Space')
    check('5. im Dialog kein Flug', where()['up'] == 0, where())
    g.evaluate("document.querySelector('dialog[open]:modal')?.remove()")
    g.keyboard.down('Space')
    g.wait_for_function('window.__wmap.map.wmapStreet.where.up > 25', timeout=20000)
    g.keyboard.up('Space')
    g.keyboard.down('f')
    try:
        g.wait_for_function('window.__wmap.map.wmapStreet.where.look === 0', timeout=30000)
    except Exception:
        pass
    g.keyboard.up('f')
    g.wait_for_timeout(1500)
    pitch = g.evaluate('window.__wmap.map.getPitch()')
    check('6. Blick senkrecht nach unten', where()['look'] == 0 and pitch < .01, [where(), pitch])
    if SHOT:
        g.screenshot(path=SHOT.replace('.png', '_unten.png'))
    g.keyboard.down('Shift')
    try:
        g.wait_for_function('window.__wmap.map.wmapStreet.where.up === 0 && window.__wmap.map.wmapStreet.where.look === 55', timeout=30000)
    except Exception:
        pass
    g.keyboard.up('Shift')
    check('6. gelandet hebt sich der Blick', where()['look'] == 55, where())
    check('6. kein „Fliegen“ im Menü', g.evaluate("!document.querySelector('a[href*=\"action=fly\"]')"))
    check('keine JS-Fehler', not errs, errs)
    b.close()
sys.exit(0 if ok else 1)
