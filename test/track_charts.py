"""Weg mit Puls und Frequenz: Kurven an ihren Chips ein- und ausschalten, Werte je Kurve darunter, Vollbild, Runden nach Strecke, Zeit und Uhr, mit und ohne Pausen, schnellste/langsamste, GPX mit Messwerten; Tooltip bei Berührung nach dem Scrollen."""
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
    ITEMS = "return [...document.querySelectorAll('.elevation .dg_item, dialog.dg_fs .dg_item')].map((c) => c.dataset.key + (c.getAttribute('aria-pressed') === 'true' ? ' *' : ''))"
    ROWS = "return [...document.querySelectorAll('.dg_data_bottom .dg_row')].map((r) => r.querySelector('.dg_row_icon').title + ': ' + r.querySelectorAll('.dg_chip').length)"
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, '' if c else more)
        if not c: b.errors.append(name)
    tabs = b.js(ITEMS)
    print('Kurven:', tabs)
    ok('ohne eigene Wahl alle Kurven in einem Diagramm', len(tabs) >= 3 and all(x.endswith(' *') for x in tabs), tabs)
    click = lambda k: (b.js("[...document.querySelectorAll('.dg_item')].find((x) => x.dataset.key === arguments[0]).click()", k), time.sleep(.4))
    stored = lambda: b.js("return JSON.parse(localStorage.getItem('wmap.chart'))")
    click('cad'); click('ele') if 'ele *' in tabs else None
    ok('ausgeblendet: Zeile mit den Werten geht mit, Wahl gemerkt', b.js(ROWS) == ['Tempo: 3', 'Puls: 3'] and 'cad' not in stored() and 'speed' in stored(), [b.js(ROWS), stored()])
    click('hr'); click('speed')
    ok('die letzte Kurve bleibt', 'speed *' in b.js(ITEMS), b.js(ITEMS))
    b.shot('weg-diagramm')
    # Vollbild: dasselbe Diagramm im Dialog, die Chips sind dabei; zu per Knopf und per Esc, danach wieder zu öffnen
    state = "const d = document.querySelector('dialog.dg_fs'); return [!!d?.open, !!d?.querySelector('.dg_item'), document.querySelector('.dg_canvas').offsetHeight > 400]"
    b.js("document.querySelector('.elevation .dg_fsbtn').click()"); time.sleep(1)
    full = b.js(state)
    click('hr')
    switched = b.js(ROWS)
    b.shot('weg-diagramm-vollbild')
    b.js("document.querySelector('dialog.dg_fs .dg_fsbtn').click()"); time.sleep(1)
    closed = b.js(state)
    b.js("document.querySelector('.elevation .dg_fsbtn').click()"); time.sleep(1)
    again = b.js(state)
    b.js("document.querySelector('dialog.dg_fs').close()"); time.sleep(1)
    esc = b.js(state)
    ok('Vollbild: füllt den Dialog, Chips sind dabei', full == [True, True, True], full)
    ok('Vollbild: Puls dazu, Auswahl bleibt danach', switched == ['Tempo: 3', 'Puls: 3'] and b.js(ROWS) == switched, switched)
    ok('Vollbild: zu per Knopf und per Esc, geht wieder auf', closed[0] is False and again[0] is True and esc[0] is False, [closed, again, esc])
    # Tooltip bei Berührung, dazwischen gescrollt: steht direkt über dem Diagramm, die Seite wird nicht größer
    tips = []
    for block in ['end', 'center', 'start']:
        b.js("document.querySelector('.dg_canvas').scrollIntoView({block: arguments[0]})", block); time.sleep(.4)
        b.js(TOUCH, ['touchstart', 'touchmove']); time.sleep(.8)
        tips.append(b.js("""const tip = [...document.querySelectorAll('div')].find((d) => /z-index: 9999999/.test(d.style.cssText));
          window.__tip = tip?.innerText; const r = tip?.getBoundingClientRect(), dg = document.querySelector('.elevation').getBoundingClientRect(), e = document.documentElement;
          return r ? [Math.round(dg.top - r.bottom), e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight] : null"""))
        b.js(TOUCH, ['touchend']); time.sleep(.3)
    print('Tooltip bei Berührung (Abstand zum Diagramm, Überstand rechts, unten):', tips)
    ok( 'Tooltip bei Berührung: direkt über dem Diagramm, auch nach dem Scrollen; nichts lässt sich schieben', all(t and 0 <= t[0] <= 10 and t[1:] == [0, 0] for t in tips), tips)
    ok('Tooltip nennt alle sichtbaren Kurven', all(x in (b.js("return window.__tip") or '') for x in ('Tempo', 'Puls', 'nach ')), b.js("return window.__tip"))
    b.js("window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }))"); time.sleep(.6)
    ok('Tippen daneben: Tooltip weg', b.js("return [...document.querySelectorAll('.dg_tips > div')].every((d) => d.style.visibility === 'hidden' || getComputedStyle(d).opacity < .1 || !d.innerText)"))
    TABLE = "return [...document.querySelectorAll('.laps-table tbody tr')].map((r) => r.className + '|' + [...r.cells].map((c) => c.textContent.replace(/\\s+/g, ' ').trim()).join('|'))"
    pick = lambda x: (b.js("document.querySelector('[data-lap-size=\"' + arguments[0] + '\"]').click()", str(x)), time.sleep(.2))
    pick('watch')
    watch = b.js(TABLE)
    ok('Runden der Uhr: drei Runden (10:00, 15:00, Rest)', len(watch) == 3 and '10:00' in watch[0] and '15:00' in watch[1] and 'km' in watch[0], watch)
    for size in [1000, 2000, 5000]:
        pick(size)
        print(f'Runden {size // 1000} km:', b.js(TABLE))
    pick('t600')
    timed = b.js(TABLE)
    ok('Runden nach Zeit: je 10 min mit Strecke', len(timed) >= 3 and all('km' in x or ' m' in x for x in timed), timed)
    # Pausen: Zeit in Bewegung, dahinter mit Pausen; eine Lücke zählt gar nicht
    calc = b.d.execute_async_script("""const done = arguments[0]; (async () => {
      const { buildTrack, trackGpx, parseGpx, elapsed } = await import('./js/data/tracks.js'); const { laps } = await import('./js/data/track-stats.js');
      const pts = []; let x = 9.9, ms = Date.UTC(2026, 5, 1, 8);
      for (let i = 0; i <= 200; i += 1) { pts.push([x, 51.5, ms, 120, 0, 0]); if (i === 50) for (let k = 0; k < 18; k += 1) { ms += 10000; pts.push([x, 51.5, ms, 90, 0, 0]); } x += 30 / 69350; ms += 10000; }
      const t = buildTrack(pts, { kind: 'rec', profile: 'foot', name: 'P', keepAll: true });
      const g = pts.map((p) => p.slice()); const cut = [...g.slice(0, 100), ...g.slice(140)]; cut[100][6] = 1;
      const h = buildTrack(cut, { kind: 'rec', profile: 'foot', name: 'L', keepAll: true }), back = parseGpx(trackGpx({ ...h, id: 'x' }))[0];
      const r = laps(t, 1000), q = laps(h, 1000);
      return { pause: r.list.map((l) => [Math.round(l.time), Math.round(l.total)]), pauses: r.pauses, gap: [h.gaps, h.length, h.moving, elapsed(h), Math.round(q.list.at(-1).sumTotal)], back: [back.gaps, back.length, back.moving] };
    })().then(done, (e) => done(String(e)))""")
    ok('Pause in der zweiten Runde: 5:33 in Bewegung, 8:33 mit Pause', isinstance(calc, dict) and calc['pauses'] and any(b_ - a_ >= 175 for a_, b_ in calc['pause']) and all(320 <= a_ <= 345 for a_, _ in calc['pause'][:5]), calc)
    ok('Lücke zählt nicht mit – Strecke, Zeit, Runden – und übersteht die GPX-Datei', isinstance(calc, dict) and calc['gap'][0] == [100] and calc['gap'][3] == calc['gap'][4] and calc['back'] == calc['gap'][:3], calc)
    pick(1000)
    b.js("document.querySelector('[data-lap-col=hrMax]').click()")
    ok('Spalten wählbar und gemerkt', b.js("return [!!document.querySelector('.laps-table [data-col=hrMax]'), JSON.parse(localStorage.getItem('wmap.lapcols')).includes('hrMax')]") == [True, True])
    ok('unter der Tabelle: schnellste und langsamste erklärt', 'schnellste' in b.js("return document.querySelector('.laps-note').textContent") and 'langsamste' in b.js("return document.querySelector('.laps-note').textContent"))
    b.js("document.querySelector('[data-lap-size=\"1000\"]').click()")
    b.js("document.querySelector('.laps-table tr.fast').click()")
    import time; time.sleep(1)
    print('Runde auf der Karte:', b.js("const m = window.__wmap.map; return [!!m.getLayer('lap-sel'), m.querySourceFeatures('lap-sel').length, document.querySelector('.laps-table tr.shown')?.innerText.replace(/\\s+/g, ' ')]"))
    b.shot('weg-runden')
    b.js("indexedDB && 1")
    b.d.execute_async_script("const done = arguments[0]; import('./js/data/tracks.js').then(m => m.tracks.remove('wtest1')).then(() => done(1), () => done(0))")
    sys.exit(b.report())
