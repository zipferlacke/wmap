"""Weg mit Puls und Frequenz: Diagramm-Reihen frei kombinierbar (Chip schaltet dazu/weg, je Reihe eine Skala), Diagramm im Vollbild, Runden (1/2/5 km), schnellste/langsamste, GPX mit Messwerten; Tooltip bei Berührung nach dem Scrollen."""
import sys
import time
from common import Browser

# 6,3 km nach Osten, alle 10 s ein Punkt; km 2–3 schnell, km 4–5 langsam
MAKE = """
const { buildTrack, tracks, trackGpx, parseGpx } = await import('./js/data/tracks.js');
const pts = []; let lon = 9.90, t0 = Date.UTC(2026, 8, 20, 8, 0, 0), ms = t0;
while ((lon - 9.90) * 69500 < 6300) {
  const km = (lon - 9.90) * 69.5;
  const v = km >= 2 && km < 3 ? 4.5 : km >= 4 && km < 5 ? 2.0 : 3.0;   // m/s
  pts.push([lon, 51.53, ms, 120 + Math.round(v * 10), 160 + Math.round(v * 5), 0]);
  lon += v * 10 / 69500; ms += 10000;
}
// Runden der Uhr: zwei Marken (nach 10 und 25 Minuten) → drei Runden
const t = { ...buildTrack(pts, { kind: 'gpx', profile: 'foot', name: 'Testlauf' }), id: 'wtest1', marks: [600, 1500] };
await tracks.put(t);
const back = parseGpx(trackGpx(t))[0];
// Als FIT geschrieben und wieder gelesen: dieselben Punkte, Messwerte, Runden und die Art
const { trackFit, parseFit } = await import('./js/data/fit.js');
const mean = (a) => { const v = (a ?? []).filter((x) => x > 0); return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : 0; };
const { encodeTrack, decodeTrack } = await import('./js/data/track-share.js');
const linkMarks = (await decodeTrack(await encodeTrack(t))).marks;
const bytes = trackFit({ ...t, sport: 'rowing' });
const fit = parseFit(bytes.buffer, 'Testlauf.fit')[0];
const fitBack = { size: bytes.length, start: fit.start === t.start, end: fit.end === t.end, km: Math.abs(fit.length - t.length) < t.length * 0.02, hr: [mean(t.hr), mean(fit.hr)], cad: [mean(t.cad), mean(fit.cad)], marks: fit.marks, sport: fit.sport };
return { n: t.times.length, hr: !!t.hr, cad: !!t.cad, gpxHr: !!back.hr, gpxCad: !!back.cad, gpxMarks: back.marks, linkMarks, fit: fitBack };
"""

# Finger auf der Mitte des Diagramms
TOUCH = """
const el = document.querySelector('.dg_canvas svg'), r = el.getBoundingClientRect();
for (const [i, type] of arguments[0].entries()) {
  const at = [new Touch({ identifier: 1, target: el, clientX: r.left + r.width / 2 + i * 6, clientY: r.top + r.height / 2 })];
  el.dispatchEvent(new TouchEvent(type, { touches: type === 'touchend' ? [] : at, targetTouches: type === 'touchend' ? [] : at, changedTouches: at, bubbles: true, cancelable: true }));
}"""

with Browser(width=420, height=900, touch=True) as b:
    b.open('wege.html', wait=3)
    made = b.d.execute_async_script(
        'const done = arguments[0]; (async () => {' + MAKE + '})().then(done, (e) => done(String(e) + e.stack))')
    print('Weg angelegt:', made)
    f = made['fit'] if isinstance(made, dict) else {}
    print('ok    ' if f and f['start'] and f['end'] and f['km'] and f['hr'][0] == f['hr'][1] and abs(f['cad'][0] - f['cad'][1]) <= 1 and f['marks'] == [600, 1500] and f['sport'] == 'rowing' else 'FALSCH', 'FIT schreiben und lesen: Start, Ende, Länge, Puls, Frequenz, Runden und Art stimmen')
    print('ok    ' if isinstance(made, dict) and made['linkMarks'] == [600, 1500] and made['gpxMarks'] == [600, 1500] else 'FALSCH', 'Runden der Uhr gehen im geteilten Link und in der GPX-Datei mit')
    b.open('wege.html?id=wtest1', wait=5)
    tabs = b.js("return [...document.querySelectorAll('.weg-chart-tabs .chip')].map(c => c.innerText.trim() + (c.getAttribute('aria-pressed') === 'true' ? ' *' : ''))")
    print('Diagramme:', tabs)
    print('ok    ' if tabs and all(x.endswith(' *') for x in tabs) else 'FALSCH', 'Ohne eigene Wahl alle Reihen in einem Diagramm')
    b.js("localStorage.setItem('wmap.chart', JSON.stringify(['ele']))")
    b.open('wege.html?id=wtest1', wait=5)
    # Chips schalten Reihen dazu und weg – mindestens eine bleibt; der Titel nennt, was gezeigt wird
    b.js("localStorage.setItem('wmap.chart', JSON.stringify(['ele'])); document.querySelector('[data-chart=speed]').click(); document.querySelector('[data-chart=speed]').click()")
    shown = []
    for kind in ['hr', 'ele', 'speed', 'hr', 'cad', 'speed', 'cad']:
        b.js(f"document.querySelector('[data-chart={kind}]').click()")
        time.sleep(.4)
        shown.append(b.js("return [document.querySelector('.elevation .elev-mountain')?.title, [...document.querySelectorAll('.weg-chart-tabs [aria-pressed=true]')].map(c => c.dataset.chart).join('+'), document.querySelectorAll('.elevation .dg_chip, .elevation [class*=chip]').length]"))
    print('Kombiniert:', shown)
    want = [['Höhe + Puls', 'ele+hr'], ['Puls', 'hr'], ['Puls + Tempo', 'speed+hr'], ['Tempo', 'speed'], ['Tempo + Schrittfrequenz', 'speed+cad'], ['Schrittfrequenz', 'cad'], ['Schrittfrequenz', 'cad']]
    for name, ok in {
        'Reihen kombinieren: Puls zur Höhe, Höhe weg, Tempo dazu …, die letzte bleibt': [x[:2] for x in shown] == want,
        'Zwei Reihen: je ein Chip mit dem Durchschnitt in ihrer Farbe': shown[2][2] >= 2,
    }.items():
        print('ok    ' if ok else 'FALSCH', name)
    b.shot('weg-diagramm')
    # Vollbild: dasselbe Diagramm im Dialog, die Umschalter ziehen mit; zu per Knopf und per Esc, danach wieder zu öffnen
    state = "const d = document.querySelector('dialog.dg_fs'), bar = document.querySelector('.weg-chart-tabs'); return [!!d?.open, !!bar?.closest('dialog.dg_fs'), [...(bar?.querySelectorAll('[aria-pressed=true]') ?? [])].map(c => c.dataset.chart).join('+'), document.querySelector('.dg_fsbtn')?.title, document.querySelector('.elev-mountain')?.title, document.querySelector('.elevation').offsetHeight > 400]"
    b.js("document.querySelector('.elevation .dg_fsbtn').click()"); time.sleep(1)
    full = b.js(state)
    b.js("document.querySelector('dialog.dg_fs [data-chart=hr]').click()"); time.sleep(1)
    switched = b.js(state)
    b.shot('weg-diagramm-vollbild')
    b.js("document.querySelector('dialog.dg_fs .dg_fsbtn').click()"); time.sleep(1)
    closed = b.js(state)
    b.js("document.querySelector('.elevation .dg_fsbtn').click()"); time.sleep(1)
    again = b.js(state)
    b.js("document.querySelector('dialog.dg_fs').close()"); time.sleep(1)
    esc = b.js(state)
    print('Vollbild:', full, switched, closed, again, esc)
    for name, ok in {
        'Vollbild: Diagramm füllt den Dialog, Umschalter sind dabei': full == [True, True, 'cad', 'Vollbild verlassen', 'Schrittfrequenz', True],
        'Vollbild: Puls dazu, Knopf bleibt „verlassen“': switched == [True, True, 'hr+cad', 'Vollbild verlassen', 'Schrittfrequenz + Puls', True],
        'Vollbild: zu per Knopf – Diagramm und Umschalter zurück im Blatt, Auswahl bleibt': closed == [False, False, 'hr+cad', 'Vollbild', 'Schrittfrequenz + Puls', False],
        'Vollbild: geht danach wieder auf, zu per Esc': again[:2] == [True, True] and esc == closed,
    }.items():
        print('ok    ' if ok else 'FALSCH', name)
    # Tooltip bei Berührung, dazwischen gescrollt: steht direkt über dem Diagramm, die Seite wird nicht größer
    tips = []
    for block in ['end', 'center', 'start']:
        b.js("document.querySelector('.dg_canvas').scrollIntoView({block: arguments[0]})", block); time.sleep(.4)
        b.js(TOUCH, ['touchstart', 'touchmove']); time.sleep(.8)
        tips.append(b.js("""const tip = [...document.querySelectorAll('div')].find((d) => /z-index: 9999999/.test(d.style.cssText));
          const r = tip?.getBoundingClientRect(), dg = document.querySelector('.elevation').getBoundingClientRect(), e = document.documentElement;
          return r ? [Math.round(dg.top - r.bottom), e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight] : null"""))
        b.js(TOUCH, ['touchend']); time.sleep(.3)
    print('Tooltip bei Berührung (Abstand zum Diagramm, Überstand rechts, unten):', tips)
    print('ok    ' if all(t and 0 <= t[0] <= 10 and t[1:] == [0, 0] for t in tips) else 'FALSCH', 'Tooltip bei Berührung: direkt über dem Diagramm, auch nach dem Scrollen; nichts lässt sich schieben')
    b.js("document.querySelector('[data-lap-size=watch]').click()")
    watch = b.js("return [[...document.querySelectorAll('[data-lap-size]')].map(c => c.innerText.trim()), [...document.querySelectorAll('.laps-table tbody tr')].map(r => r.innerText.replace(/\\s+/g, ' ').split(' ').slice(0, 4).join(' '))]")
    print('Runden der Uhr:', watch)
    for name, ok in {
        'Runden der Uhr: Auswahl „Uhr“ steht vorn, drei Runden mit Strecke und Zeit (10:00, 15:00, Rest)': watch[0][0] == 'Uhr' and len(watch[1]) == 3 and '10:00' in watch[1][0] and '15:00' in watch[1][1] and 'km' in watch[1][0],
    }.items():
        print('ok    ' if ok else 'FALSCH', name)
    for size in [1000, 2000, 5000]:
        b.js(f"document.querySelector('[data-lap-size=\"{size}\"]').click()")
        rows = b.js("return [...document.querySelectorAll('.laps-table tbody tr')].map(r => r.className + ': ' + r.innerText.replace(/\\s+/g, ' '))")
        print(f'Runden {size // 1000} km:', rows)
    b.js("document.querySelector('[data-lap-size=\"1000\"]').click()")
    b.js("document.querySelector('.laps-table tr.fast').click()")
    import time; time.sleep(1)
    print('Runde auf der Karte:', b.js("const m = window.__wmap.map; return [!!m.getLayer('lap-sel'), m.querySourceFeatures('lap-sel').length, document.querySelector('.laps-table tr.shown')?.innerText.replace(/\\s+/g, ' ')]"))
    b.shot('weg-runden')
    b.js("indexedDB && 1")
    b.d.execute_async_script("const done = arguments[0]; import('./js/data/tracks.js').then(m => m.tracks.remove('wtest1')).then(() => done(1), () => done(0))")
    sys.exit(b.report())
