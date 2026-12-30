"""Overpass (js/services/overpass.js, overpass-regions.js, bEnd/overpass.php) gegen nachgestellte Server:

1. Reihenfolge: zuerst private.coffee oder dresel.systems, overpass-api.de zuletzt
2. dresel.systems nur, wo sein Gebiet sicher passt – nicht für Abfragen nach Nummer und nicht mit `fresh`
3. Fällt einer aus oder antwortet mit 200, leer und „runtime error“, kommt der nächste
4. `share`: zuerst der WMap-Server; sagt er ab, die anderen; gezählt wird, wer geliefert hat

Aufruf: python3 test/overpass.py [http://127.0.0.1:8080/wmap/] – braucht playwright
"""
import json
import os
import shutil
import sys
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

URL = next((a for a in sys.argv[1:] if a.startswith('http')), 'http://127.0.0.1:8080/wmap/')
HEAD = {'access-control-allow-origin': '*'}
asked, answer, checks = [], {}, {}
NAMES = {'overpass.private.coffee': 'coffee', 'ovp.dresel.systems': 'dresel', 'maps.mail.ru': 'mail', 'overpass-api.de': 'fossgis'}


def check(name, ok, info=''):
    checks[name] = bool(ok)
    print('ok    ' if ok else 'FALSCH', name, '' if ok else info)


def serve(r):
    u = urlparse(r.request.url)
    who = 'wmap' if u.path.endswith('/bEnd/overpass.php') else NAMES.get(u.hostname)
    if not who:
        return r.continue_() if u.hostname in ('127.0.0.1', 'localhost') else r.abort()
    asked.append((who, u.path))
    status, body = answer.get(who, (200, {'elements': [{'type': 'node', 'id': 1, 'lat': 51.5, 'lon': 9.9}]}))
    return r.fulfill(status=status, headers=HEAD, content_type='application/json', body=json.dumps(body))


with sync_playwright() as p:
    chrome = os.environ.get('CHROME') or next(filter(None, map(shutil.which, ('google-chrome', 'chromium', 'chromium-browser'))), None)
    b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])

    def ask(query, opts='{}', tries=1):
        """Frische Seite → [(gefragt, Zahl der Treffer oder Fehler)]"""
        out = []
        for _ in range(tries):
            c = b.new_context(service_workers='block')
            g = c.new_page()
            g.route('**/*', serve)
            g.goto(URL + 'offline.html')
            asked.clear()
            n = g.evaluate("""async ([q, o]) => { localStorage.setItem('wmap.stats.asked', '1');
              const { run } = await import('./js/services/overpass.js');
              try { return (await run(q, undefined, o)).length; } catch (e) { return String(e.message); } }""", [query, json.loads(opts)])
            out.append(([a[0] for a in asked], n, [a[1] for a in asked], g.evaluate("JSON.parse(localStorage.getItem('wmap.usage') ?? '{}')")))
            c.close()
        return out

    here = '[out:json][timeout:25];node[amenity=cafe](51.5,9.9,51.6,10.0);out 5;'
    got = ask(here, tries=14)
    check('1. private.coffee und dresel.systems wechseln sich ab', {g[0][0] for g in got} == {'coffee', 'dresel'} and all(len(g[0]) == 1 for g in got), [g[0] for g in got])
    answer.update(coffee=(429, {}), dresel=(504, {}))
    got = ask(here)[0]
    check('1. overpass-api.de erst nach den anderen', got[0][-1] == 'mail' and set(got[0][:2]) == {'coffee', 'dresel'}, got)
    answer.update(mail=(503, {}))
    got = ask(here)[0]
    check('1. zuletzt overpass-api.de', got[0][-1] == 'fossgis' and len(got[0]) == 4 and got[1] == 1, got)
    answer.clear()
    answer.update(coffee=(500, {}))
    got = ask('[out:json][timeout:25];node(around:300,43.65,-79.38)[amenity=cafe];out 5;')[0]
    check('2. Toronto: Datenbank für Nordamerika', '/api-na/interpreter' in got[2], got)
    for name, q, o in (('nach Nummer', '[out:json][timeout:25];rel(12);out geom;', '{}'), ('fresh', here, '{"fresh": true}'), ('Tunis', here.replace('51.5,9.9,51.6,10.0', '36.7,10.1,36.8,10.2'), '{}')):
        got = ask(q, o)[0]
        check(f'2. {name}: ohne dresel.systems', 'dresel' not in got[0] and got[1] == 1, got)
    answer.clear()
    bad = (200, {'elements': [], 'remark': 'runtime error: open64: 2 No such file or directory'})
    answer.update(coffee=bad, dresel=bad)
    got = ask(here)[0]
    check('3. 200, leer, „runtime error“: der nächste', got[0][-1] == 'mail' and got[1] == 1, got)
    answer.clear()
    got = ask(here, '{"share": true}')[0]
    check('4. share: nur der WMap-Server', got[0] == ['wmap'] and got[3].get('src:overpass:wmap') == 1, got)
    answer.update(wmap=(502, [1, 'Kein Server erreichbar']))
    got = ask(here, '{"share": true}')[0]
    check('4. sagt er ab: die anderen', got[0][0] == 'wmap' and got[0][1] in ('coffee', 'dresel') and got[1] == 1 and got[3].get('srcfail:overpass:wmap') == 1, got)
    b.close()
sys.exit(0 if all(checks.values()) else 1)
