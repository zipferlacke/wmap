"""Ordner der App antwortet nicht (js/data/folder.js LIMIT, js/core/tauri.js ack) – das Plugin ist nachgestellt:

1. Zwei Nachrichten des Service Workers an die Seite gehen verloren: der Abgleich läuft trotzdem durch
2. Eine Datei bleibt stumm: die andere neue kommt, die Seite nennt die stumme, danach steht nichts mehr auf „Gleiche ab“
3. Ein Abgleich hängt noch: „Ordner ändern“ zeigt den Ordnerdialog trotzdem gleich – der neue kommt auf den anderen
   Platz des Plugins, erst danach wird der alte frei; die Seite nennt, wo der Ordner liegt
4. Alles stumm: „Trennen“ fragt nach, „Trotzdem weiter“ trennt
"""
import sys
import time
from common import Browser
import re
from pathlib import Path

SRC = (Path(__file__).resolve().parent / 'sw_sync.py').read_text(encoding='utf-8')
PRELOAD = eval(re.search(r'^PRELOAD = (""".*?""")', SRC, re.S | re.M).group(1))
FILL = eval(re.search(r'^FILL = (""".*?""")', SRC, re.S | re.M).group(1))
PRELOAD = PRELOAD.replace("    disconnect: () => {", """    pick: (a) => { log('pick ' + (a.slot || '-')); localStorage.setItem('test.connected', '1'); localStorage.setItem('test.slot', a.slot ?? ''); return { name: 'Neu', authority: 'com.android.externalstorage.documents', doc: 'primary:Documents/Neu' }; },
    disconnect: (a) => {
      if ((a.slot ?? '') !== (localStorage.getItem('test.slot') ?? '')) { log('frei ' + (a.slot || '-')); return {}; }""").replace("      log('read ' + path);", """      log('read ' + path);
      if (localStorage.getItem('test.stumm') && path.includes(localStorage.getItem('test.stumm'))) await new Promise(() => {});""")
PRELOAD = PRELOAD.replace("name: 'Testordner' }", "name: 'Testordner', authority: 'com.android.externalstorage.documents', doc: 'primary:Documents/Neu' }")
LOSE = """() => { let n = 0; navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'tauri' && localStorage.getItem('test.verloren') && n++ < 2) e.stopImmediatePropagation(); }, true); }"""
COUNT = "const done = arguments[0]; import('./js/data/tracks.js').then(async (m) => done((await m.tracks.all()).length))"
IDLE = "return !document.querySelector('.folder-progress') && !!document.querySelector('button[data-act=sync]')"
YES = "const k = document.querySelector('dialog[open] button[value=yes]'); if (k) k.click(); return !!k"


def click(b, act, yes=False):
    b.js(f"document.querySelector('button[data-act={act}]').click()")
    if yes:
        b.wait(YES, 5)
        time.sleep(1)


with Browser(width=420, height=900) as b:
    checks = {}
    b.d.script.add_preload_script(PRELOAD)
    b.d.script.add_preload_script(LOSE)
    b.open('index.html', wait=4)
    b.wait("return navigator.serviceWorker.getRegistration().then((r) => !!r?.active)", 60)
    b.open('sync.html', wait=3)
    b.js("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1'); localStorage.setItem('test.verloren', '1')")
    b.open('sync.html', wait=3)

    b.d.execute_async_script(FILL, 0, 8)
    click(b, 'connect')
    time.sleep(2)
    done = b.wait(IDLE, 40)
    n = b.d.execute_async_script(COUNT)
    print('1.', done, n)
    checks['1. verlorene Nachrichten: Abgleich läuft durch'] = bool(done) and n == 8
    b.js("localStorage.removeItem('test.verloren')")

    b.d.execute_async_script(FILL, 10, 2)
    b.js("localStorage.setItem('test.stumm', 'Runde 10.gpx')")
    click(b, 'sync')
    time.sleep(2)
    done = b.wait(IDLE, 60)
    named = b.js("return document.querySelector('main').innerText.includes('Runde 10.gpx')")
    n = b.d.execute_async_script(COUNT)
    print('2.', done, named, n)
    checks['2. stumme Datei: die andere ist da, die stumme genannt'] = bool(done) and named and n == 9

    click(b, 'sync')
    time.sleep(1.5)
    b.js("localStorage.setItem('test.log', '[]')")
    start = time.time()
    click(b, 'change')
    b.wait(YES.replace('value=yes', 'value=local'), 5)
    picked = b.wait("return localStorage.getItem('test.log').includes('pick b')", 25)
    took = time.time() - start
    print('3.', picked, round(time.time() - start, 1), 's')
    checks['3. Ordnerdialog, obwohl der Abgleich hängt'] = bool(picked) and took < 5
    b.wait(IDLE, 90)
    log = b.js("return JSON.parse(localStorage.getItem('test.log'))")
    checks['3. alter Platz erst nach der Auswahl frei'] = 'frei -' in log and log.index('frei -') > log.index('pick b')
    checks['3. Pfad steht da'] = 'Interner Speicher › Documents › Neu' in b.js("return document.querySelector('main').innerText")

    b.js("localStorage.setItem('test.stumm', 'Runde')")
    click(b, 'disconnect', True)
    asked = b.wait("return document.querySelector('dialog[open]')?.innerText.includes('Nicht alles ließ sich holen')", 45)
    b.wait(YES, 5)
    off = b.wait("return !!document.querySelector('button[data-act=connect]:not([disabled])')", 20)
    print('4.', asked, off)
    checks['4. alles stumm: Rückfrage, dann getrennt'] = bool(asked) and bool(off)

    for k, v in checks.items():
        print('ok    ' if v else 'FALSCH', k)
    if not all(checks.values()):
        b.errors.append(('folder_silent', 'Prüfung fehlgeschlagen'))
    sys.exit(b.report())
