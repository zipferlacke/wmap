"""Erweiterungen verwalten (bEnd/stats.php, bEnd/api_plugins.php). Eigener PHP-Server mit einer Kopie von bEnd/ in einem
Temp-Ordner: eigener Schlüssel, eigene Datenbank. Hat das PHP hier kein SQLite, läuft er im Container (Image dev-php).

1. Ohne oder mit falschem Schlüssel: 403, auch beim Löschen – nichts geändert
2. Liste: öffentliche und gesperrte; von privaten nur die Zahl; Fremdes steht als Text da, nicht als HTML
3. Sperren: weg aus dem Katalog, der Ersteller sieht sie als privat, kann sie ändern, aber nicht veröffentlichen; Freigeben
4. Löschen fragt nach; Suchen und Filtern
5. Zähler ohne Doppelpunkt (overpass_hit) und neue Dienste stehen richtig da, keine Meldungen von PHP

stats.php liegt nicht im Repository – fehlt sie, wird der Test übersprungen."""
import hashlib
import json
import os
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
    today = time.strftime('%Y-%m-%d', time.gmtime())
    for name, n in (('overpass_hit', 30), ('proxy:overpass', 10), ('client:motis', 4), ('feat:aerial', 2), ('src:aerial:de_by', 9), ('srcms:aerial:de_by', 900)):
        db('INSERT INTO Counts VALUES (?, ?, ?)', (today, name, n), 'stats')

    checks['1. ohne Schlüssel 403'] = post('bEnd/stats.php', {'plugin': a, 'do': 'delete'})[0] == 403 and post(f'bEnd/stats.php?key={KEY}', {'key': 'falsch', 'plugin': a, 'do': 'delete'})[0] == 403 and status(a) == 'public'
    checks['1. private lassen sich nicht anfassen'] = post('bEnd/stats.php', {'key': KEY, 'plugin': private, 'do': 'delete'})[0] == 200 and status(private) == 'private'

    with Browser(1100, 1000) as b:
        b.open(f'bEnd/stats.php?key={KEY}', 3)
        html = b.d.page_source
        text = b.js("return document.querySelector('#plugins').textContent")
        checks['2. Liste: öffentliche, private nur als Zahl'] = 'Pegel' in text and 'Wetter' in text and 'Dazu 1 private' in text and 'Geheimes' not in html
        checks['2. Fremdes bleibt Text'] = '<img src=x' in text and not b.js('return window.boese || 0')
        words = b.js("return document.body.textContent")
        checks['5. keine Meldungen von PHP'] = not any(x in words for x in ('Warning:', 'Notice:', 'Deprecated:', 'Fatal error'))
        checks['5. Zwischenspeicher, neue Dienste'] = '30 von 40' in words and '(75 %)' in words and 'Bus & Bahn (Transitous)' in words and 'Amtliche Luftbilder' in words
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
