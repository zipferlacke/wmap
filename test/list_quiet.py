"""Meine Touren während eines Abgleichs (pages/wege.js refreshList): Kommt etwas dazu, bleibt die Übersicht, wie sie ist

1. Zugeklapptes Jahr bleibt zu, offenes offen – bei wmap:folder (Zwischenstand und Ende) und wmap:data
2. Dieselbe Zeile steht danach an derselben Stelle, auch wenn darüber Touren dazukommen; Anzahl am Reiter stimmt
3. Finger auf der Liste: Erst danach wird nachgezogen
4. Auf dem Vergleich bleibt der Vergleich offen
"""
import sys
import time
from common import Browser

ADD = """const [from, n, year, done] = arguments; (async () => {
  const { buildTrack, tracks } = await import('./js/data/tracks.js');
  for (let k = from; k < from + n; k += 1) {
    const pts = []; for (let i = 0; i < 20; i++) pts.push([9.9 + i * 0.0004, 51.53, Date.UTC(year, 5, 1 + (k % 28), 8, k, i * 10)]);
    await tracks.putQuiet({ ...buildTrack(pts, { kind: 'gpx', profile: 'foot', name: 'Weg ' + k }), id: 'q' + k });
  } })().then(() => done(1), (e) => done(String(e)))"""
EV = "dispatchEvent(new CustomEvent('{}', {{ detail: {} }}))"
STATE = "return Object.fromEntries([...document.querySelectorAll('.wege-groups [data-fold]')].map((d) => [d.dataset.fold, d.open]))"
COUNT = "return Number(document.querySelector('[data-tab=wege] small').textContent)"
TOP = "return Math.round(document.querySelector('tr[data-id=\"q15\"]').getBoundingClientRect().top)"
BOX = "[...document.querySelectorAll('*')].find((e) => e.contains(document.querySelector('.wege-groups')) && e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY))"

with Browser(420, 850) as b:
    checks = {}
    b.open('index.html', 3)
    b.js("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1'); localStorage.setItem('wmap.sync.auto', 'off')")
    for args in ((0, 30, 2026), (100, 5, 2025), (200, 5, 2024)):
        print(b.d.execute_async_script(ADD, *args))
    b.open('wege.html', 5)
    start = b.js(STATE)
    print('Anfang', start, b.js(COUNT))
    # 2025 umklappen
    b.js("document.querySelector('[data-fold=\"2025\"] summary strong').click()")
    b.js(f"const r = document.querySelector('tr[data-id=\"q15\"]'); const c = {BOX}; c.scrollTop += r.getBoundingClientRect().top - c.getBoundingClientRect().top - 40")
    time.sleep(1)
    want, top, n = b.js(STATE), b.js(TOP), b.js(COUNT)
    print('vorher', want, top, n)
    k = 300
    for name, detail in (('wmap:folder', '{ partial: true }'), ('wmap:folder', '{ imported: 3 }'), ('wmap:data', "{ kind: 'track' }")):
        b.d.execute_async_script(ADD, k, 3, 2026)
        k += 3
        n += 3
        b.js(EV.format(name, detail))
        there = b.wait(f"{COUNT} === {n}".replace('return ', 'return (', 1).replace(' === ', ') === '), 6)
        time.sleep(.5)
        now = b.js(STATE)
        print(name, detail, there, now, b.js(TOP))
        checks[f'1. {name} {detail}: auf und zu bleibt'] = now == want and want['2025'] != start['2025']
        checks[f'2. {name} {detail}: Zeile bleibt stehen, Anzahl stimmt'] = bool(there) and abs(b.js(TOP) - top) <= 1
    # 3
    b.d.execute_async_script(ADD, k, 3, 2026)
    b.js("document.querySelector('.wege-groups').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))")
    b.js(EV.format('wmap:folder', '{ partial: true }'))
    time.sleep(2)
    held = b.js(COUNT)
    b.js("dispatchEvent(new PointerEvent('pointerup'))")
    then = b.wait(f"return Number(document.querySelector('[data-tab=wege] small').textContent) === {n + 3}", 5)
    print('Finger', held, then)
    checks['3. Finger auf der Liste: wartet'] = held == n and bool(then)
    # 4
    b.open('wege.html?compare=q1,q2', 4)
    before = b.js("return !!document.querySelector('.wege-groups')")
    b.js(EV.format('wmap:folder', '{ imported: 1 }'))
    time.sleep(1.5)
    checks['4. Vergleich bleibt offen'] = not before and not b.js("return !!document.querySelector('.wege-groups')")
    for name, v in checks.items():
        print('ok    ' if v else 'FALSCH', name)
    if not all(checks.values()):
        b.errors.append(('list_quiet', 'Prüfung fehlgeschlagen'))
    sys.exit(b.report())
