"""Geteilte Karten (js/data/map-share.js, js/services/fetch.js, bEnd/api_maps.php, bEnd/fetch.php). Startet einen eigenen
PHP-Server mit nachgestelltem Internet (test/fetch_stub.php).

1. Server: anlegen, holen, nur der Ersteller ändert, zählt je Tag, verlängert, beendet; gesperrte Ziele und Dateien; Platz knapp
2. Adresse verschleiern: Beim Empfänger steht die Adresse des NAS nirgends – keine Anfrage, keine Antwort, nichts gespeichert
3. Beendet: Die Karte bleibt auf seinem Gerät, wer neu kommt, sieht eine Meldung
4. Verschlüsselte Kopie: Änderungen kommen an, der Ersteller sieht die Aufrufe
5. App: holt selbst über das Gerät, eine alte App über den Server; Cloud-Abgleich direkt
6. Mit mir geteilt: Auge, Aufräumen; Katalog verschleiert
7. Eigene Karten liegen im Abgleich unter Karten/

Aufruf: python3 test/map_share.py [bild.png]"""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SHOT = next((a for a in sys.argv[1:] if a.endswith('.png')), None)
ROOT = tempfile.mkdtemp()
os.symlink(os.path.dirname(HERE), ROOT + '/wmap')
LOG = tempfile.gettempdir() + '/wmap-fetch.log'
NAS = 'nas.beispiel-familie'
errs, ok, shots = [], True, []


def server(port, **env):
    return subprocess.Popen(['php', '-d', f'auto_prepend_file={HERE}/fetch_stub.php', '-d', 'post_max_size=40M', '-S', f'127.0.0.1:{port}', '-t', ROOT], env={**os.environ, 'PHP_CLI_SERVER_WORKERS': '4', **env}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def check(name, good, info=''):
    global ok
    ok = ok and bool(good)
    print('ok    ' if good else 'FALSCH', name, '' if good else str(info)[:900])


def post(url, fields, head=None):
    try:
        r = urllib.request.urlopen(urllib.request.Request(url, urllib.parse.urlencode(fields).encode(), head or {}))
        return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def api(port, what, data):
    return json.loads(post(f'http://127.0.0.1:{port}/wmap/bEnd/api.php', {'request': json.dumps(['maps', what]), 'data': json.dumps(data)})[1])


srv = [server(8099), server(8098, WMAP_TEST_MAX='3000')]
URL = 'http://127.0.0.1:8099/wmap/'
time.sleep(1.2)
try:
    # Frühere Läufe in derselben Minute zählen sonst mit
    subprocess.run(['php', '-r', f'(new PDO("sqlite:{os.path.dirname(HERE)}/bEnd/data/stats.sqlite"))->exec("DELETE FROM RateLimit");'])
    # 1 · Server. Die Grenze je Tag gilt auch hier: alte Einträge dieses Tests weg
    db = f'{os.path.dirname(HERE)}/bEnd/data/wmap.sqlite'
    api(8099, 'get', {'id': 'x'})
    sql = lambda q: subprocess.run(['php', '-r', f'$d=new PDO("sqlite:{db}");$r=$d->query($argv[1]);echo json_encode($r->fetchAll(PDO::FETCH_ASSOC));', q], capture_output=True, text=True).stdout
    sql('DELETE FROM MapShares')
    s = api(8099, 'put', {'kind': 'karte', 'code': 'abc', 'days': 365})[1]
    api(8099, 'get', {'id': s['id']})
    got = api(8099, 'get', {'id': s['id']})[1]
    mine = api(8099, 'mine', s)[1]
    check('Kopie: 30 Tage, zwei Aufrufe gezählt', got['code'] == 'abc' and mine['days'] == 30 and 29.9 < (s['expires'] - time.time()) / 86400 < 30.1 and list(mine['views'].values()) == [2], mine)
    no = [api(8099, w, {'id': s['id'], 'token': 'falsch', 'code': 'x'})[0] for w in ('mine', 'update', 'drop')]
    api(8099, 'update', {**s, 'code': 'neu', 'renew': True})
    sql(f"UPDATE MapShares SET expires = expires - 864000 WHERE id = '{s['id']}'")
    later = api(8099, 'get', {'id': s['id']})[1]
    check('Nur der Ersteller; Aufruf verlängert', no == [1, 1, 1] and later['code'] == 'neu' and later['expires'] - time.time() > 29.9 * 86400, (no, later))
    sql(f"UPDATE MapShares SET expires = 1000 WHERE id = '{s['id']}'")
    check('Abgelaufen: weg samt Zahlen', api(8099, 'get', {'id': s['id']})[0] == 1 and sql(f"SELECT (SELECT COUNT(*) FROM MapShares) + (SELECT COUNT(*) FROM MapViews WHERE id = '{s['id']}') AS n") == '[{"n":0}]')
    z = api(8099, 'put', {'kind': 'ziel', 'code': 'abc', 'days': 90})[1]
    F = URL + 'bEnd/fetch.php'
    err = lambda f, h=None: json.loads(post(F, f, h)[1])['error']
    seen = [api(8099, 'get', {'id': z['id']})[0], err({'id': z['id'], 'key': 'A' * 22}), err({'url': 'https://intern.beispiel.de/x'}), err({'url': 'https://www.beispiel.de/weiter-intern'}), err({'url': 'https://www.beispiel.de/seite.geojson'}),
            err({'url': 'http://www.beispiel.de/x'}), err({'url': 'https://gibtsnicht.de/x'}), err({'url': 'https://www.beispiel.de/seite.geojson'}, {'Origin': 'https://boese.de'}), err({'url': 'https://www.beispiel.de/seite.geojson'}, {'Sec-Fetch-Site': 'cross-site'})]
    check('Gesperrt: Heimnetz, Umwege dorthin, Webseiten, fremde Seiten', seen == [1, 'expired', 'private', 'private', 'not_map', 'https', 'not_found_server', 'bad_request', 'bad_request'], seen)
    check('Erweiterung über den Server', post(F, {'url': 'https://www.beispiel.de/ext/a.js', 'what': 'ext'})[0] == 200 and err({'url': 'https://www.beispiel.de/ext/a.js'}) == 'not_map')
    sql('DELETE FROM MapShares')
    many = [api(8098, 'put', {'kind': 'karte', 'code': 'x' * 700})[1] for _ in range(3)]
    sql(f"UPDATE MapShares SET last = last - 100 WHERE id = '{many[1]['id']}'")
    marks = [api(8098, 'mine', x)[1]['doomed'] for x in many]
    api(8098, 'get', {'id': many[1]['id']})
    sql(f"UPDATE MapShares SET last = last + 100 WHERE id = '{many[1]['id']}'")
    freed = api(8099, 'mine', many[1])[1]['doomed']
    check('Platz knapp: am längsten Ungeöffnetes vorgemerkt, Öffnen hebt es auf', marks[0] is None and marks[1] and marks[2] is None and freed is None, (marks, freed))
    sql('DELETE FROM MapShares')

    with sync_playwright() as p:
        b = p.chromium.launch(args=['--no-sandbox', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])

        def person(extra='', trace=None):
            c = b.new_context(viewport={'width': 420, 'height': 900}, service_workers='block', locale='de-DE')
            c.add_init_script("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1');" + extra)

            def serve(r):
                u = r.request.url
                if trace is not None:
                    trace.append(u + ' ' + str(r.request.post_data_buffer or b''))
                if u.startswith(URL):
                    return r.continue_()
                if '/styles/' in u:
                    return r.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps({'version': 8, 'sources': {}, 'layers': [{'id': 'background', 'type': 'background', 'paint': {'background-color': '#eef0ea'}}]}))
                return r.abort()
            c.route('**/*', serve)
            if trace is not None:
                def body(res):
                    if '/bEnd/' in res.url:
                        try: trace.append(res.text())
                        except Exception: pass
                c.on('response', body)
            c.set_default_timeout(8000)
            g = c.new_page()
            g.on('pageerror', lambda e: errs.append(str(e)))
            return c, g

        def shot(g):
            if SHOT:
                g.wait_for_timeout(500)
                shots.append(SHOT.replace('.png', f'-{len(shots) + 1}.png'))
                g.screenshot(path=shots[-1])
        press = lambda g, text: g.locator('dialog[open]:not(#sheet) button', has_text=text).last.click()
        ALL = "async () => (await (await import('./js/map/layers.js')).layers.all())"

        c, g = person()
        g.goto(URL + 'offline.html')
        mid = g.evaluate("""async () => { const M = await import('./js/data/own-map.js'), { layers } = await import('./js/map/layers.js'); const l = M.emptyMap('Dorfflohmarkt', '');
          l.overlay = { tiles: 'https://nas.beispiel-familie.de/t/{z}/{x}/{y}.png', attribution: '' };
          l.data.features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [9.93, 51.53] }, properties: { name: 'Stand 1', text: '', url: '', icon: 'storefront', color: '#e8590c' } }); M.touchMap(l); await layers.put(l); return l.id; }""")
        mine = lambda: next(x for x in g.evaluate(ALL) if x['id'] == mid)

        # 2 · Verschleiern
        g.goto(URL + 'karte.html?id=' + mid)
        g.click('[data-act=share]')
        g.wait_for_selector('dialog[open] >> text=Hintergrundbilder mitgeben')
        shot(g)
        press(g, 'Ohne Hintergrundbilder')
        g.wait_for_selector('.own-ways')
        shot(g)
        g.click('[data-pick=forever]')
        U = '.own-forever [name=url]'
        g.fill(U, 'https://nas.beispiel-familie.de/s/GibtEsNicht99')
        g.wait_for_selector('.own-check.bad')
        gone = g.inner_text('.own-check')
        shot(g)
        g.fill(U, 'https://drive.google.com/file/d/1aBcDeFgHiJkL/view')
        g.wait_for_selector('.own-check.ok')
        known = g.locator('.own-protect').is_visible()
        g.fill(U, 'https://nas.beispiel-familie.de/s/AbCdEfGh12345')
        g.wait_for_selector('.own-protect:not([hidden])')
        g.uncheck('[name=protect]')
        plain = g.inner_text('.own-protect .own-warn')
        g.check('[name=protect]')
        g.click('[data-days="90"]')
        warn = g.inner_text('.own-protect .own-warn')
        until = g.evaluate("new Date(Date.now() + 90 * 864e5).toLocaleDateString('de', { day: 'numeric', month: 'long' })")
        shot(g)
        press(g, 'QR-Code zeigen')
        g.wait_for_selector('.own-url')
        link = g.inner_text('.own-url')
        check('Dauerhaft: geprüft, NAS schützen nur bei unbekanntem Server', 'keine' in gone and not known and NAS in plain and until in warn and 'verlängert' in warn and '#z=' in link and NAS not in link, (gone, known, plain, warn, link))
        m = mine()
        check('Beim Ersteller: 90 Tage, verlängert sich', m['share']['url'].endswith('/s/AbCdEfGh12345/download') and m['share']['renew'] and 89.9 < (m['share']['expires'] - time.time()) / 86400 < 90.1, m['share'])
        code = sql('SELECT code FROM MapShares')
        check('Server kennt die Adresse nicht im Klartext', NAS not in code and len(code) > 40)
        g.click('dialog[open]:not(#sheet) .uD-bar-right')
        g.wait_for_selector('.own-views')
        shot(g)

        trace = []
        c2, f = person(trace=trace)
        f.goto(link)
        f.wait_for_selector('.own-list')
        got = json.dumps(f.evaluate(ALL)) + f.content() + ''.join(trace)
        check('Empfänger: Karte da, NAS nirgends', 'Stand 1' in got and NAS not in got and 'verborgen.invalid' in got, got[got.find(NAS) - 200:got.find(NAS) + 100])
        shot(f)
        f.goto(link + 'x')
        f.wait_for_selector('.own-empty')
        check('Kaputter Link: Meldung', 'unvollständig' in f.inner_text('.own-empty'), f.inner_text('.own-empty'))

        # 3 · Beenden
        g.reload()
        g.wait_for_selector('.own-views')
        check('Aufrufe stehen beim Ersteller', '1 Aufruf ' in g.inner_text('.own-views'), g.inner_text('.own-views'))
        g.click('[data-act=share-end]')
        press(g, 'Beenden')
        g.wait_for_selector('.own-shared', state='detached')
        f.goto(URL + 'offline.html')
        f.goto(link)
        f.wait_for_selector('.own-list')
        check('Beendet: bleibt beim Empfänger', 'abgelaufen' in f.inner_text('.karte-view') and len(f.evaluate(ALL)) == 1, f.inner_text('.karte-view'))
        c3, n = person()
        n.goto(link)
        n.wait_for_selector('.own-empty')
        check('Neu dazu: Meldung', 'nicht mehr geteilt' in n.inner_text('.own-empty'))

        # 4 · Kopie
        g.click('[data-act=share]')
        g.click('[data-pick=forever]')
        g.wait_for_selector('.own-park')
        closed = g.locator('[data-park]').is_visible()
        g.click('.own-park summary')
        shot(g)
        # Vier andere liegen schon da: erst nachfragen
        g.evaluate("""async () => { const M = await import('./js/data/own-map.js'), { layers } = await import('./js/map/layers.js'); for (let i = 1; i < 5; i += 1) await layers.put({ ...M.emptyMap('Karte ' + i), id: 'park' + i, onMain: false, share: { kind: 'karte', id: 'x', key: 'x', token: 'x', expires: Date.now() / 1000 + 9e5 } }); }""")
        g.click('[data-park]')
        g.wait_for_selector('.own-fair')
        shot(g)
        check('Bei WMap ablegen: zugeklappt, beim fünften Mal nachgefragt', not closed and '4 Karten' in g.inner_text('dialog[open]:not(#sheet)'))
        press(g, 'Trotzdem')
        g.wait_for_selector('.own-url')
        copy = g.inner_text('.own-url')
        g.click('dialog[open]:not(#sheet) .uD-bar-right')
        n.goto(URL + 'offline.html')
        n.goto(copy)
        n.wait_for_selector('.own-list')
        first = n.inner_text('.own-list')
        g.click('.own-list button')
        g.click('[data-act=edit]')
        g.fill('[name=name]', 'Stand 1 neu')
        g.click('[data-act=save]')
        g.wait_for_timeout(1200)
        n.reload()
        n.wait_for_selector('.own-list')
        check('Kopie: Änderung kommt an, eine Karte', 'Stand 1' in first and 'neu' not in first and 'Stand 1 neu' in n.inner_text('.own-list') and len(n.evaluate(ALL)) == 1 and NAS not in json.dumps(n.evaluate(ALL)), n.inner_text('.own-list'))
        check('Kopie: nichts lesbar auf dem Server', 'Stand' not in sql('SELECT code FROM MapShares'))
        n.goto(copy.replace('#m=', '?nur=karte#m='))
        n.wait_for_timeout(1200)
        check('Eingebettet geht', n.locator('.embed-open').is_visible())

        # Private Adresse in der Beschreibung: Liste, Punkt ändern, zurück zur Liste, ohne sie teilen
        g.evaluate("""async (id) => { const { layers } = await import('./js/map/layers.js'); const l = await layers.get(id); const f = l.data.features[0]; f.properties.text = 'Bilder: nas.beispiel-familie.de/fotos und kita-linde.de/preise';
          l.data.features.push({ ...f, geometry: { type: 'Point', coordinates: [9.931, 51.53] }, properties: { ...f.properties, name: 'Stand 2', text: '', url: 'http://192.168.178.5/liste', url_text: 'Liste' } }); await layers.put(l); }""", mid)
        g.goto(URL + 'karte.html?id=' + mid + '&zurueck=eigene')
        g.wait_for_selector('.own-views')
        g.click('[data-act=share]')
        g.wait_for_selector('.own-private')
        shot(g)
        rows = g.inner_text('.own-private')
        g.locator('.own-private button').nth(1).click()
        g.fill('.own-form [name=url]', '')
        g.click('[data-act=save]')
        g.wait_for_selector('.own-private')
        left2 = g.locator('.own-private button').count()
        press(g, 'Ohne diese Links')
        g.wait_for_selector('.own-ways')
        with g.expect_download() as d:
            g.click('[data-pick=file]')
            press(g, 'Herunterladen')
        out = open(d.value.path()).read()
        check('Private Adressen: Liste, ändern, zurück, ohne teilen', NAS in rows and '192.168.178.5' in rows and 'Stand 2' in rows and 'kita' not in rows and left2 == 1 and NAS not in out and 'kita-linde.de/preise' in out and g.get_attribute('.tour-head [data-back]', 'href').endswith('f=own'), (rows, left2, out[:600]))
        check('In der eigenen Karte bleiben sie', NAS in json.dumps(mine()['data']))
        g.evaluate("""async () => { const { layers } = await import('./js/map/layers.js'); for (const l of await layers.all()) if (l.id.startsWith('park')) await layers.remove(l.id); await layers.put({ ...(await layers.all())[0], id: 'adr', name: 'Messnetz', share: undefined, address: 'https://github.com/a/b/blob/main/karte.geojson' }); }""")
        # Alles Geteilte auf einer Seite: Karten, Touren, Aufzeichnungen, gemeinsam Geplantes
        links = g.evaluate("""async () => { const S = await import('./js/data/short-link.js'); const a = await S.shortLink('weg', 'zabc123', { name: 'Harzrunde', from: 'x' }), b = await S.shortLink('weg', 'zabc123', { name: 'Harzrunde', from: 'x' });
          await S.shortLink('tour', 'zdef', { name: 'Leinetour' }); await S.collabLink('zghi', 'Anna', { name: 'Vereinsfahrt' }); return [a, b]; }""")
        n.evaluate("async (l) => { const { api } = await import('./js/services/api.js'); await api(['share', 'get'], { id: l.match(/#k=(\\w+)/)[1], open: 1 }); }", links[0])
        g.goto(URL + 'geteilt.html')
        g.wait_for_selector('.geteilt-list .shared-row')
        g.wait_for_timeout(1200)
        shot(g)
        mineText = g.inner_text('.dash')
        g.locator('.shared-row', has_text='Harzrunde').locator('[data-more]').click()
        g.click('[data-pick=end]')
        press(g, 'Beenden')
        g.wait_for_timeout(600)
        over = json.loads(post(URL + 'bEnd/api.php', {'request': json.dumps(['share', 'get']), 'data': json.dumps({'id': links[0].split('#k=')[1].split('.')[0]})})[1])[0]
        check('Von mir geteilt: alles mit Name, Aufrufen, Platz; derselbe Link statt eines zweiten; beenden', links[0] == links[1] and all(x in mineText for x in ('Harzrunde', 'Leinetour', 'Vereinsfahrt', 'Gemeinsam geplant', '1 Aufruf ·', 'Platz bei WMap')) and over == 1 and g.locator('.shared-row', has_text='Harzrunde').count() == 0, (links, over, mineText))
        g.goto(URL + 'plugins.html?f=own')
        g.click('.plug-plus')
        g.wait_for_selector('.plug-choose')
        shot(g)
        n = g.locator('.plug-choose [data-pick]').count()
        g.click('[data-pick=address]')
        g.wait_for_selector('.own-more')
        shot(g)
        g.click('dialog[open] .uD-bar-right')
        with g.expect_file_chooser() as fc:
            g.click('.plug-plus')
            g.click('[data-pick=files]')
        fc.value.set_files({'name': 'orte.csv', 'mimeType': 'text/csv', 'buffer': b'Name;lat;lon\nA;51,5;9,9\n'})
        g.wait_for_timeout(700)
        check('Karten mit Adresse; ein Knopf zum Hinzufügen; CSV wird eigene Karte', 'Dorfflohmarkt' in mineText and 'Aufruf' in mineText and 'Liegt bei WMap' in mineText and 'github.com/a/b' in mineText and 'Läuft nicht ab' in mineText and n == 7 and any(x['name'] == 'orte' for x in g.evaluate(ALL)), (mineText, n))
        g.evaluate("async () => { const { layers } = await import('./js/map/layers.js'); for (const l of await layers.all()) if (l.id === 'adr' || l.name === 'orte') await layers.remove(l.id); }")
        g.goto(URL + 'karte.html?id=' + mid)
        g.click('.own-list button')

        # Einbinden: Punkte in der Seite, fremde Herkunft
        g.click('.karte-view [data-act=list]')
        g.click('[data-act=share]')
        g.click('[data-pick=embed]')
        g.wait_for_selector('.own-code')
        shot(g)
        c.grant_permissions(['clipboard-read', 'clipboard-write'])
        press(g, 'Code kopieren')
        g.wait_for_timeout(300)
        html = g.evaluate('navigator.clipboard.readText()')
        _, w = person()
        w.route('http://kita.example/**', lambda r: r.fulfill(status=200, content_type='text/html', body='<!DOCTYPE html><html><body><h1>Kita</h1>' + html + '</body></html>'))
        w.goto('http://kita.example/markt')
        w.wait_for_timeout(2500)
        fr = next((x for x in w.frames if 'karte.html' in x.url), None)
        inside = fr and fr.evaluate("[document.title, document.querySelector('.embed-open').href]")
        check('Webseite: Punkte stehen im Code, Karte zeigt sie', 'Stand 1 neu' in html and NAS not in html and 'token' not in html and inside and 'Dorfflohmarkt' in inside[0] and 'von=http%3A%2F%2Fkita.example%2Fmarkt%23dorfflohmarkt' in inside[1] and 'daten' not in inside[1], (html[:300], inside))
        w.goto(URL + 'karte.html?von=' + urllib.parse.quote('https://www.beispiel.de/flohmarkt#dorfflohmarkt', safe=''))
        w.wait_for_selector('.own-list')
        check('Adresse der Webseite: Punkte von dort', 'Stand 1' in w.inner_text('.own-list'))

        # 5 · App
        tauri = """window.__calls = []; window.__TAURI__ = { core: { invoke: async (cmd, a) => { window.__calls.push([cmd, a.url, a.method, a.open]); if (cmd !== 'fetch_url') throw 'x'; if (window.__old) throw 'Command fetch_url not found';
          const enc = new TextEncoder(), dav = a.url.includes('/remote.php/'); const xml = '<d:multistatus xmlns:d="DAV:"><d:response><d:href>/remote.php/dav/files/anna/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><d:getetag>"e1"</d:getetag></d:prop></d:propstat></d:response></d:multistatus>';
          const share = a.url.includes('/ocs/'); const head = enc.encode(JSON.stringify({ status: 200, headers: {}, url: a.url })), body = enc.encode(share ? '{"ocs":{"data":{"url":"https://c.de/s/AbCdEfGh1"}}}' : dav ? xml : '{"type":"FeatureCollection","features":[]}');
          const out = new Uint8Array(4 + head.length + body.length); new DataView(out.buffer).setUint32(0, head.length, true); out.set(head, 4); out.set(body, 4 + head.length); return out.buffer; } } };"""
        RUN = """async (old) => { window.__old = old; const F = await import('./js/services/fetch.js'), C = await import('./js/data/cloud.js'); const out = {}; window.__calls.length = 0;
          try { out.n = (await F.getFile('https://nas.beispiel-familie.de/s/AbCdEfGh12345')).bytes.length; } catch (e) { out.err = e.message; }
          out.calls = window.__calls.filter((x) => x[0] === 'fetch_url').slice();
          if (!old) { const cl = C.makeCloud({ type: 'nextcloud', server: 'cloud.example.org', user: 'anna', password: 'x', path: 'WMap' }); out.dirs = await C.browse(cl); out.share = await C.shareFile(cl, 'Karten/A.geojson'); out.all = window.__calls.filter((x) => x[0] === 'fetch_url'); }
          return out; }"""
        t1 = []
        _, a = person(tauri, t1)
        a.goto(URL + 'offline.html')
        r = a.evaluate(RUN, False)
        check('App: selbst geholt, nichts über den Server', r.get('n') == 42 and r['calls'][0][1].endswith('/s/AbCdEfGh12345/download') and r['calls'][0][3] is False and r['dirs'] == [] and r['share'] == 'https://c.de/s/AbCdEfGh1' and all(x[3] for x in r['all'][1:]) and not any('fetch.php' in x or 'webdav.php' in x for x in t1), r)
        a.reload()
        r = a.evaluate(RUN, True)
        check('Alte App: über den Server', r.get('n', 0) > 100 and any('fetch.php' in x for x in t1), r)

        # 6 · Mit mir geteilt
        f.evaluate("""async () => { const { layers } = await import('./js/map/layers.js'); const [l] = await layers.all(); await layers.put({ ...l, opened: Date.now() - 70 * 864e5 }); const { source } = l;
          await layers.put({ ...l, id: 'neu1', name: 'Messpunkte', opened: Date.now(), source: { kind: 'url', url: 'https://drive.google.com/uc?id=1', live: true } }); }""")
        f.goto(URL + 'plugins.html?f=own')
        f.wait_for_selector('.shared-row')
        shot(f)
        text = f.inner_text('.plug-shared')
        f.click('[data-shared=neu1] [data-do=eye]')
        f.wait_for_selector('[data-shared=neu1] [data-do=eye][aria-pressed=true]')
        f.click('[data-do=tidy]')
        f.wait_for_selector('.shared-tidy')
        shot(f)
        press(f, 'Ausgewählte')
        f.wait_for_timeout(500)
        left = f.evaluate(ALL)
        check('Mit mir geteilt: Zustand, Auge, Aufräumen', 'Abgelaufen' in text and 'Google Drive' in text and '1 Karte' in text and [x['id'] for x in left] == ['neu1'] and left[0]['onMain'], (text, [x['id'] for x in left]))

        # Übersicht für den Betreiber
        keys = os.path.dirname(HERE) + '/bEnd/keys.php'
        if not os.path.exists(keys):
            open(keys, 'w').write("<?php return ['stats' => 'test-schluessel'];")
            try:
                page = lambda q: urllib.request.urlopen(URL + 'bEnd/karten.php' + q).read().decode()
                tid = json.loads(post(URL + 'bEnd/api.php', {'request': json.dumps(['share', 'put']), 'data': json.dumps({'kind': 'tour', 'code': 'abc'})})[1])[1]['id']
                for o in (0, 1): post(URL + 'bEnd/api.php', {'request': json.dumps(['share', 'get']), 'data': json.dumps({'id': tid, 'open': o})})
                shut = post(URL + 'bEnd/karten.php', {'key': 'falsch'})[0]
                a.goto(URL + 'bEnd/karten.php?key=test-schluessel')
                shot(a)
                text2 = a.inner_text('body')
                n = a.locator('button[name=drop]').count()
                a.locator('button[name=drop]').first.click()
                a.wait_for_load_state()
                check('Übersicht: nur mit Schlüssel, Aufrufe, löschen', shut == 403 and 'Geplante Tour\n1 Aufruf in 3 Monaten' in text2 and 'Karte\n' in text2 and 'Angelegt heute' in text2 and n >= 2 and a.locator('button[name=drop]').count() == n - 1, (shut, n, text2[:300]))
            finally:
                os.remove(keys)

        # 7 · Karten/ im Abgleich
        r = g.evaluate("""async () => { const { folder } = await import('./js/data/folder.js'); const files = new Map([['Karten/fremd.pdf', 'x']]);
          const be = { permission: async () => 'granted', list: async () => [...files].map(([path]) => ({ path, lastModified: 1 })), read: async (p) => files.get(p), write: async (p, t) => { files.set(p, t); return 1; }, remove: async (p) => files.delete(p) };
          await folder._useBackend(be); await folder.sync(); const one = [...files.keys()], text = files.get('Karten/Dorfflohmarkt.geojson');
          const { layers } = await import('./js/map/layers.js'); const l = (await layers.all()).find((x) => x.name === 'Dorfflohmarkt'); await layers.put({ ...l, name: 'Anders' }); await folder.sync(); const two = [...files.keys()], name = JSON.parse(files.get('Karten/Dorfflohmarkt.geojson')).name;
          await layers.remove(l.id); await folder.sync(); return { one, text, two, name, three: [...files.keys()] }; }""")
        maps = lambda k: sorted(x for x in r[k] if x.startswith('Karten/'))
        check('Karten im Abgleich: schreiben, Name bleibt, löschen, Fremdes bleibt', maps('one') == ['Karten/Dorfflohmarkt.geojson', 'Karten/fremd.pdf'] and NAS not in r['text'] and 'token' not in r['text'] and r['name'] == 'Anders' and maps('two') == maps('one') and maps('three') == ['Karten/fremd.pdf'], r)
        # Erweiterungen aus einem geteilten Cloud-Ordner: nichts veröffentlicht, Änderung kommt von selbst
        _, a = person()
        a.goto(URL + 'offline.html')
        r = a.evaluate("""async () => { const C = await import('./js/data/cloud.js'), { pluginFolders } = await import('./js/data/plugin-folders.js'), { extensions } = await import('./js/map/extensions.js'), { layers } = await import('./js/map/layers.js'), { store } = await import('./js/data/db.js');
          const files = { 'Test/wmap-plugin.json': '{"name":"Zähler","script":"main.js"}', 'Test/main.js': 'export function activate(){}', 'Punkte.geojson': '{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"Point","coordinates":[9,51]},"properties":{"name":"A"}}]}' }; let etag = 1; const seen = [], real = window.fetch;
          const row = (p, dir) => `<d:response><d:href>/public.php/webdav/${p}${dir ? '/' : ''}</d:href><d:propstat><d:prop><d:resourcetype>${dir ? '<d:collection/>' : ''}</d:resourcetype><d:getetag>"${etag}"</d:getetag><d:getlastmodified>${new Date(1.7e12 + etag * 1e6).toUTCString()}</d:getlastmodified></d:prop></d:propstat></d:response>`;
          window.fetch = async (u, i) => { if (!String(u?.url ?? u).includes('webdav.php')) return real(u, i); const h = i.headers, p = decodeURIComponent(h['X-Dav-Url'].split('/webdav/')[1]).replace(/\\/$/, ''); seen.push(h['X-Dav-Method']); if (atob(h['X-Dav-Auth']) !== 'AbCdEfGh1:') return new Response('{"error":"denied"}', { status: 401 });
            if (h['X-Dav-Method'] === 'GET') return new Response(files[p]); return new Response(`<d:multistatus xmlns:d="DAV:">${p ? row('Test', true) + row('Test/wmap-plugin.json') + row('Test/main.js') : `<d:response><d:href>/public.php/webdav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>` + row('Test', true) + row('Punkte.geojson')}</d:multistatus>`); };
          const cloud = C.sharedFolder('https://cloud.example.org/index.php/s/AbCdEfGh1'), bad = C.sharedFolder('https://cloud.example.org/apps/files'); const got = await pluginFolders.addCloud(cloud); const one = (await extensions.all()).map((x) => [x.name, x.active]), lay = (await layers.all()).filter((l) => l.source?.folder).map((l) => l.name);
          const same = await pluginFolders.refresh(); const kv = store('kv'); const old = async () => { const k = await kv.get('plugin-folders'); for (const f of k.list) f.checked = 0; await kv.put(k); }; await old(); const still = await pluginFolders.refresh();
          files['Test/wmap-plugin.json'] = '{"name":"Zähler 2","script":"main.js"}'; etag = 5; await old(); const news = await pluginFolders.refresh(); const two = (await extensions.all()).map((x) => x.name); await pluginFolders.remove(got.folder.id);
          return { got, one, lay, same, still, news, two, bad, left: (await extensions.all()).length, writes: seen.filter((x) => !['GET', 'PROPFIND'].includes(x)) }; }""")
        check('Erweiterungen aus der Cloud: ohne Konto, nur lesen, aktualisiert sich', r['one'] == [['Zähler', False]] and r['lay'] == ['Punkte'] and not r['same'] and not r['still'] and r['news'] and r['two'] == ['Zähler 2'] and r['bad'] is None and r['left'] == 0 and r['writes'] == [], r)
        b.close()
finally:
    for s in srv:
        s.terminate()
check('Keine Fehler auf den Seiten', not errs, errs)
if shots:
    print('Bilder:', *shots)
print('ERGEBNIS', 'ok' if ok else 'FALSCH')
sys.exit(0 if ok else 1)
