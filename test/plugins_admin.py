"""Seiten des Betreibers (bEnd/admin.php, bEnd/stats.php, bEnd/karten.php, bEnd/api_plugins.php). Eigener PHP-Server mit einer Kopie von bEnd/ in einem
Temp-Ordner: eigener Schlüssel, eigene Datenbank. Hat das PHP hier kein SQLite, läuft er im Container (Image dev-php).

1. Ohne oder mit falschem Schlüssel: 403, auch beim Löschen – nichts geändert
2. Liste: öffentliche und gesperrte; von privaten nur die Zahl; Fremdes steht als Text da, nicht als HTML
3. Sperren: weg aus dem Katalog, der Ersteller sieht sie als privat, kann sie ändern, aber nicht veröffentlichen; Freigeben
4. Löschen fragt nach; Suchen und Filtern
5. Zähler ohne Doppelpunkt (overpass_hit) und neue Dienste stehen richtig da, keine Meldungen von PHP
6. Nutzer zurzeit: Vormonat + dieser Monat − wer in beiden war; seit Beginn steht getrennt
   Alle Nutzer: hochgerechnet aus den Geräten je Tag; messages.php zählt jedes Gerät am Tag einmal, Vortage weg
7. Anmeldung mit OpenStreetMap (id_token mit eigenem Schlüssel unterschrieben): nur Konten aus 'admins', der Schlüssel im
   Link gilt dann nicht mehr; fremd, abgelaufen, alt, gefälscht → kein Zugang; ohne Formularfeld ändert nichts etwas; Konto aus
   der Liste genommen → sofort draußen; Abmelden
8. Teilen: höchstens 40 Links je Anschluss und Tag; der Prüfwert dafür ist am nächsten Tag gelöscht
9. Touren im Katalog: langer Verlauf bleibt ganz, die Liste liefert auf Wunsch den groben

stats.php liegt nicht im Repository – fehlt sie, wird der Test übersprungen."""
import base64
import hashlib
import http.cookiejar
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if not (ROOT / 'bEnd/stats.php').exists():
    print('bEnd/stats.php fehlt – übersprungen')
    sys.exit(0)
PORT = 8097
os.environ['WMAP_URL'] = URL = f'http://127.0.0.1:{PORT}/wmap/'
from common import Browser  # noqa: E402

KEY = 'test-schluessel'
TOKEN = 'testtoken-testtoken-testtoken'
checks = {}
tmp = Path(tempfile.mkdtemp())
(tmp / 'wmap/bEnd').mkdir(parents=True)
(tmp / 'wmap/libs').symlink_to(ROOT / 'libs')
(tmp / 'wmap/appdata').mkdir()
for f in ('messages.php', 'messages.json'):
    shutil.copy(ROOT / 'appdata' / f, tmp / 'wmap/appdata')
for f in [*(ROOT / 'bEnd').glob('*.php')]:
    if f.name != 'keys.php':
        shutil.copy(f, tmp / 'wmap/bEnd')
(tmp / 'wmap/bEnd/keys.php').write_text(f"<?php return ['stats' => '{KEY}'];")


def post(path, fields, head=None):
    try:
        with urllib.request.urlopen(urllib.request.Request(URL + path, urllib.parse.urlencode(fields).encode(), head or {}), timeout=30) as r:
            return r.status, r.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def api(what, data=None, login=True):
    return json.loads(post('bEnd/api.php', {'request': json.dumps(['plugins', what]), 'data': json.dumps(data or {})},
                           {'Authorization': f'Bearer {TOKEN}'} if login else {})[1])


def db(sql, args=(), file='wmap'):
    c = sqlite3.connect(tmp / f'wmap/bEnd/data/{file}.sqlite', timeout=10)
    try:
        with c:
            return c.execute(sql, args).fetchall()
    finally:
        c.close()


divmod_month = lambda n: (n // 12, n % 12 + 1)


def status(i):
    r = db('SELECT status FROM Plugins WHERE id = ?', (i,))
    return r[0][0] if r else None


php = ['php', '-d', 'display_errors=1', '-d', 'error_reporting=32767', '-S', f'127.0.0.1:{PORT}', '-t', str(tmp)]
if 'pdo_sqlite' not in subprocess.run(['php', '-m'], capture_output=True, text=True).stdout:
    # PHP hier ohne SQLite: Wegwerf-Container aus dem Image des lokalen Servers, Ordner unter denselben Pfaden
    libs = ROOT.parent
    php = ['docker', 'run', '--rm', '--init', '--name', f'wmap-test-{PORT}', '--network', 'host', '--security-opt', 'label=disable', '-u', f'{os.getuid()}:{os.getgid()}',
           '-v', f'{tmp}:{tmp}', '-v', f'{libs}:{libs}:ro', '--entrypoint', 'php', 'dev-php', *php[1:]]
srv = subprocess.Popen(php, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    time.sleep(3)
    api('list')   # legt die Datenbank an
    db("INSERT INTO Users (id, osm_id, name) VALUES (1, 42, 'Test Person')")
    db('INSERT INTO Sessions VALUES (?, 1, ?)', (hashlib.sha256(TOKEN.encode()).hexdigest(), int(time.time()) + 9999))
    make = lambda name, publish: {'name': name, 'source_url': 'https://example.org/wmap-plugin.json', 'source_type': 'script', 'publish': publish, 'description': 'Zeigt Pegel'}
    a = api('save', make('Pegel', 1))[1]['id']
    b2 = api('save', make('Wetter', 1))[1]['id']
    private = api('save', make('Geheimes Privates', 0))[1]['id']
    db('UPDATE Plugins SET operator = ? WHERE id = ?', ('<img src=x onerror="window.boese=1">', b2))
    now = time.gmtime()
    today = time.strftime('%Y-%m-%d', now)
    ago = lambda n: '%d-%02d-15' % divmod_month(now.tm_year * 12 + now.tm_mon - 1 - n)
    # Vor zwei Monaten 50, im Vormonat 40, diesen Monat 30, davon 25 schon im Vormonat: 40 + 30 − 25 = 45
    for day, name, n in ((ago(2), 'ping:month', 50), (ago(2), 'ping:back_month', 1), (ago(2), 'ping:new', 500), (ago(1), 'ping:month', 40), (ago(1), 'ping:app:month', 30), (ago(1), 'ping:web:month', 10),
                         (today, 'ping:month', 30), (today, 'ping:back_month', 25), (today, 'ping:app:month', 20), (today, 'ping:app:back_month', 18), (today, 'ping:web:month', 10), (today, 'ping:web:back_month', 7)):
        db('INSERT INTO Counts VALUES (?, ?, ?)', (day, name, n), 'stats')
    for name, n in (('overpass_hit', 30), ('proxy:overpass', 10), ('client:motis', 4), ('feat:aerial', 2), ('src:aerial:de_by', 9), ('srcms:aerial:de_by', 900)):
        db('INSERT INTO Counts VALUES (?, ?, ?)', (today, name, n), 'stats')

    checks['1. ohne Schlüssel 403'] = post('bEnd/stats.php', {'plugin': a, 'do': 'delete'})[0] == 403 and post(f'bEnd/stats.php?key={KEY}', {'key': 'falsch', 'plugin': a, 'do': 'delete'})[0] == 403 and status(a) == 'public'
    checks['1. private lassen sich nicht anfassen'] = post('bEnd/stats.php', {'key': KEY, 'plugin': private, 'do': 'delete'})[0] == 200 and status(private) == 'private'

    # 10 volle Tage: 20 Geräte, davon 10 mit Statistik → 45 × 2 = 90; der erste Tag (halb) zählt nicht mit
    for i in range(1, 12):
        d = time.strftime('%Y-%m-%d', time.gmtime(time.time() - i * 86400))
        db('INSERT INTO Counts VALUES (?, ?, ?)', (d, 'hit:device', 1 if i == 11 else 20), 'stats')
        db('INSERT INTO Counts VALUES (?, ?, ?)', (d, 'ping:active', 10), 'stats')
    db("INSERT INTO DaySalt VALUES ('2020-01-01', 'alt')", file='stats')
    db("INSERT INTO DayDevices VALUES ('2020-01-01', 'alt')", file='stats')
    db("INSERT INTO Shares (id, kind, code, created, who) VALUES ('gesternABC', 'tour', 'x', ?, 'alterwert')", (int(time.time()) - 86400,))
    news = lambda ua: urllib.request.urlopen(urllib.request.Request(URL + 'appdata/messages.php?lang=de', headers={'User-Agent': ua})).read()
    sizes = [len(news(ua)) for ua in ('A', 'A', 'B', 'A')]
    n = db("SELECT n FROM Counts WHERE day = ? AND name = 'hit:device'", (today,), 'stats')
    left = db('SELECT day FROM DaySalt', file='stats') + db('SELECT DISTINCT day FROM DayDevices', file='stats')
    checks['6. Geräte je Tag: jedes einmal, Vortage gelöscht'] = n == [(2,)] and set(left) == {(today,)} and min(sizes) > 1000

    share = lambda: json.loads(post('bEnd/api.php', {'request': json.dumps(['share', 'put']), 'data': json.dumps({'kind': 'tour', 'code': 'abc'})})[1])
    got = [share()[0] for _ in range(41)]
    who = dict(db('SELECT who, COUNT(*) FROM Shares GROUP BY who'))
    plain = hashlib.sha256(('127.0.0.1' + today).encode()).hexdigest()
    checks['8. Teilen: 40 am Tag, Prüfwert ohne Zufallswert nicht nachzurechnen, von gestern weg'] = got == [0] * 40 + [1] and who.get(None) == 1 and len(who) == 2 and plain not in who and 'alterwert' not in who
    maps = json.loads(post('bEnd/api.php', {'request': json.dumps(['maps', 'put']), 'data': json.dumps({'kind': 'karte', 'code': 'abc'})})[1])
    checks['8. Karten zählen getrennt'] = maps[0] == 0
    # 9. Touren: ganzer Verlauf auf dem Server, in der Liste auf Wunsch nur der grobe
    tour = lambda what, data: json.loads(post('bEnd/api.php', {'request': json.dumps(['tours', what]), 'data': json.dumps(data)}, {'Authorization': f'Bearer {TOKEN}'})[1])
    whole = '_p~iF~ps|U' + '??' * 200000
    made = tour('save', {'name': 'Lang', 'profile': 'tour', 'shape': whole, 'outline': '_p~iF~ps|U_ulL', 'length': 5, 'ascent': 1, 'bbox': [9, 51, 10, 52], 'publish': True})
    old = tour('save', {'name': 'Alt', 'profile': 'tour', 'shape': '_p~iF~ps|U', 'length': 5, 'ascent': 1, 'bbox': [9, 51, 10, 52], 'publish': True})
    shapes = lambda more: {x['name']: x['shape'] for x in tour('list', {'bbox': [9, 51, 10, 52], **more})[1]}
    checks['9. Tour mit langem Verlauf gespeichert und ganz geholt'] = made[0] == 0 and tour('get', {'id': made[1]['id']})[1]['shape'] == whole
    checks['9. Liste: grob auf Wunsch, ohne groben Verlauf der ganze'] = shapes({'outline': True}) == {'Lang': '_p~iF~ps|U_ulL', 'Alt': '_p~iF~ps|U'} and shapes({})['Lang'] == whole and old[0] == 0

    with Browser(1100, 1000) as b:
        b.open(f'bEnd/stats.php?key={KEY}', 3)
        html = b.d.page_source
        text = b.js("return document.querySelector('#plugins').textContent")
        checks['2. Liste: öffentliche, private nur als Zahl'] = 'Pegel' in text and 'Wetter' in text and 'Dazu 1 private' in text and 'Geheimes' not in html
        checks['2. Fremdes bleibt Text'] = '<img src=x' in text and not b.js('return window.boese || 0')
        words = b.js("return document.body.textContent")
        checks['5. keine Meldungen von PHP'] = not any(x in words for x in ('Warning:', 'Notice:', 'Deprecated:', 'Fatal error'))
        checks['5. Zwischenspeicher, neue Dienste'] = '30 von 40' in words and '(75 %)' in words and 'Bus & Bahn (Transitous)' in words and 'Amtliche Luftbilder' in words
        tiles = b.js("return [...document.querySelectorAll('#users .tile')].map((t) => t.innerText.replace(/\\s+/g, ' '))")
        checks['6. Nutzer zurzeit'] = tiles[0] == '45 Nutzer zurzeit App 32 · Website 13' and '500 Geräte haben sich' in words
        checks['6. Alle Nutzer, geschätzt'] = tiles[1].startswith('90 Alle Nutzer, geschätzt') and '50 % haben sie an' in tiles[1] or print(tiles)
        t = int(time.time() * 1000)
        line = json.loads(urllib.request.urlopen(f'{URL}bEnd/stats.php?key={KEY}&data=1&keys=nutzer:month&stufe=month&start={t - 40 * 86400000}&end={t}').read())['nutzer:month']
        checks['6. Nutzer im Diagramm'] = [x['change'] for x in line][-1] == 45
        checks['7. ohne admins: Hinweis, dass der Link allein reicht'] = 'Jeder mit diesem Link' in words
        b.shot('plugins_admin')

        press = lambda i, do: b.js(f"document.querySelector('#plugin-list input[name=plugin][value=\"{i}\"]').form.querySelector('[value={do}]').click()")
        press(a, 'block')
        time.sleep(3)
        mine = next(p for p in api('list')[1] if p['id'] == a)
        again = api('save', {**make('Pegel', 1), 'id': a})
        edit = api('save', {**make('Pegel neu', 0), 'id': a})
        checks['3. gesperrt: weg aus dem Katalog'] = status(a) == 'blocked' and a not in [p['id'] for p in api('list', login=False)[1]]
        checks['3. Ersteller: privat, ändern ja, veröffentlichen nein'] = mine['status'] == 'private' and again[0] == 1 and 'gesperrt' in again[1] and edit == [0, {'id': a, 'status': 'private'}] and status(a) == 'blocked'
        b.open(f'bEnd/stats.php?key={KEY}', 3)
        shown = "return [...document.querySelectorAll('#plugin-list li:not([hidden]) strong')].map((x) => x.textContent)"
        b.js("document.querySelector('#plugins .pill[data-state=blocked]').click()")
        only = b.js(shown)
        b.js("document.querySelector('#plugins .pill[data-state=\"\"]').click(); const s = document.querySelector('#plugin-search'); s.value = 'wett'; s.dispatchEvent(new Event('input'))")
        checks['4. filtern und suchen'] = only == ['Pegel neu'] and b.js(shown) == ['Wetter']
        press(a, 'free')
        time.sleep(3)
        checks['3. freigegeben: wieder im Katalog'] = status(a) == 'public' and a in [p['id'] for p in api('list', login=False)[1]]
        b.page = True   # confirm() der Seite ersetzen
        b.js("window.confirm = (q) => { document.title = q; return false; }")
        press(b2, 'delete')
        time.sleep(2)
        q, kept = b.js('return document.title'), status(b2)
        b.js("window.confirm = () => true")
        b.page = False
        press(b2, 'delete')
        time.sleep(3)
        checks['4. Löschen fragt nach'] = 'Wetter' in q and kept == 'public' and status(b2) is None and status(a) == 'public'
        b.d.set_window_size(500, 950)
        time.sleep(1.5)
        b.shot('plugins_admin_schmal')
        checks['Handy: nichts ragt seitlich hinaus'] = b.js('return document.documentElement.scrollWidth <= innerWidth')
        errors = b.errors

        # 7. Anmeldung mit OpenStreetMap: eigener Schlüssel statt des von OSM
        pem = tmp / 'k.pem'
        run = lambda *a, **k: subprocess.run(['openssl', *a], capture_output=True, check=True, **k).stdout
        run('genrsa', '-out', str(pem), '2048')
        b64 = lambda x: base64.urlsafe_b64encode(x).rstrip(b'=').decode()
        n = bytes.fromhex(run('rsa', '-in', str(pem), '-noout', '-modulus').decode().strip().split('=')[1])
        (tmp / 'wmap/bEnd/data/osm-jwks.json').write_text(json.dumps({'time': int(time.time()), 'keys': [{'kid': 'k', 'kty': 'RSA', 'n': b64(n), 'e': 'AQAB'}]}))
        client = re.search(r'OSM_CLIENT_ID = "([^"]+)"', (ROOT / 'bEnd/config.php').read_text())[1]

        def jwt(sub, **more):
            t = int(time.time())
            body = {'iss': 'https://www.openstreetmap.org', 'aud': client, 'sub': str(sub), 'preferred_username': f'Konto <b>{sub}</b>', 'iat': t, 'exp': t + 600, **more}
            text = b64(json.dumps({'alg': 'RS256', 'kid': 'k'}).encode()) + '.' + b64(json.dumps(body).encode())
            return text + '.' + b64(run('dgst', '-sha256', '-sign', str(pem), input=text.encode()))

        def person():
            o = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

            def go(path, fields=None):
                try:
                    with o.open(URL + 'bEnd/' + path, urllib.parse.urlencode(fields).encode() if fields else None, timeout=30) as r:
                        return r.status, r.read().decode()
                except urllib.error.HTTPError as e:
                    return e.code, e.read().decode()
            return go
        admins = lambda ids: (tmp / 'wmap/bEnd/keys.php').write_text(f"<?php return ['stats' => '{KEY}', 'admins' => [{ids}]];")
        s, page = person()('stats.php', {'id_token': jwt(42)})
        checks['7. noch keine Liste: Nummer steht da, kein Zugang'] = s == 403 and "'admins' =&gt; [42]" not in page and '=&gt; [42]' in page and '<b>42' not in page
        admins('42, 43')
        time.sleep(3)   # opcache
        checks['7. Schlüssel im Link gilt nicht mehr'] = all(person()(f'{p}?key={KEY}')[0] == 403 for p in ('stats.php', 'karten.php')) and post('bEnd/stats.php', {'key': KEY, 'plugin': a, 'do': 'delete'})[0] == 403
        good = jwt(42)
        bad = {'fremd': jwt(99), 'abgelaufen': jwt(42, exp=int(time.time()) - 999), 'alt': jwt(42, iat=int(time.time()) - 3600), 'andere Anwendung': jwt(42, aud='x'), 'gefälscht': good[:-12] + 'AAAAAAAAAAAA'}
        got = {k: person()('stats.php', {'id_token': v})[0] for k, v in bad.items()}
        checks['7. fremd, abgelaufen, alt, gefälscht: kein Zugang'] = set(got.values()) == {403} or print(got)
        one, two = person(), person()
        s, page = one('stats.php', {'id_token': good})
        s2 = two('stats.php', {'id_token': jwt(43)})[0]
        form = re.search(r'name="form" value="(\w+)"', page)
        checks['7. beide Konten kommen hinein, auch zu karten.php'] = s == s2 == 200 and 'Abmelden' in page and KEY not in page and one('karten.php')[0] == 200 and bool(form)
        no = one('stats.php', {'plugin': a, 'do': 'block'})[0], one('stats.php', {'plugin': a, 'do': 'block', 'form': 'falsch'})[0], status(a)
        yes = one('stats.php', {'plugin': a, 'do': 'block', 'form': form[1]})[0], status(a)
        checks['7. ändern nur mit Formularfeld'] = no == (403, 403, 'public') and yes == (200, 'blocked')
        admins('43')
        time.sleep(3)
        checks['7. aus der Liste genommen: sofort draußen'] = one('stats.php')[0] == 403 and two('stats.php')[0] == 200
        form = re.search(r'name="form" value="(\w+)"', two('stats.php')[1])[1]
        checks['7. abgemeldet'] = two('stats.php', {'logout': 1, 'form': form})[0] == 403 and two('stats.php')[0] == 403

        # Knopf: geht zu OSM, mit PKCE und nur „openid“; Rückkehr ohne passenden Vorgang meldet sich
        b.open('bEnd/stats.php', 2)
        b.shot('admin_anmelden')
        b.js("localStorage.setItem('wmap.osm.return', JSON.stringify({ code: 'x', state: 'falsch' }))")
        b.open('bEnd/stats.php', 2)
        checks['7. fremde Rückkehr wird abgelehnt'] = 'nicht geklappt' in b.js("return document.querySelector('#text').textContent")
        b.js("document.querySelector('#login').click()")
        time.sleep(6)
        there = urllib.parse.unquote(urllib.parse.unquote(b.d.current_url))
        checks['7. Knopf führt zu OpenStreetMap'] = there.startswith('https://www.openstreetmap.org/') and 'code_challenge' in there and 'scope=openid' in there and 'write_api' not in there or print(there)
finally:
    srv.terminate()
    srv.wait(20)
    shutil.rmtree(tmp)
checks['keine JS-Fehler'] = not errors
if errors:
    print(errors)
for k, v in checks.items():
    print('ok    ' if v else 'FALSCH', k)
sys.exit(0 if all(checks.values()) else 1)
