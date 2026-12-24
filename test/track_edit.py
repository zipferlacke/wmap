"""Aufgezeichnete Wege bearbeiten und einfärben (data/track-edit.js, data/track-color.js, pages/wege-edit.js).
1. Rechnen: abschneiden, teilen (längstes Stück behält die Kennung, das andere ohne Health-Connect-Kennung), Sprung entfernen, verbinden,
   Runden der Uhr verschoben, Original wiederherstellen – auch nach mehreren Änderungen Punkt für Punkt.
2. Seite: Griff ziehen, Zahlen ändern sich, „Übernehmen“ speichert, „Original wiederherstellen“ holt alles zurück; Abbrechen ändert nichts.
3. Farbe der Linie: Tempo, Steigung (mit Metern flach/bergauf/steil/bergab), Puls, einfarbig; gemerkt, Legende mit Werten."""
import sys
import time
from common import Browser

CALC = r"""
const { buildTrack, trackCoords, trackEnd } = await import('./js/data/tracks.js');
const E = await import('./js/data/track-edit.js');
const T0 = Date.UTC(2026, 5, 7, 12);
// 30 Minuten zu Fuß, danach 15 Minuten mit dem Auto; ein GPS-Sprung bei Punkt 20
const pts = []; let x = 9.9;
for (let i = 0; i <= 120; i += 1) { const car = i > 80; if (i) x += car ? 0.004 : 0.0004; pts.push([x, 51.53, T0 + i * 22500, 100 + i % 10]); }
const mk = (p, id, extra = {}) => ({ ...buildTrack(p, { kind: 'health', profile: 'foot', name: 'Test', keepAll: true }), id, ...extra });
const tk = mk(pts, 'e1', { source: { health: 'H', app: 'a', type: 'walking' }, marks: [600, 1200, 2400], tags: ['A'] });
const p = E.pointsOf(tk), mid = p[80][2];
const cut = E.applyEdit(tk, p, { cuts: [p[10][2], mid] });
const split = E.applyEdit(tk, p, { cuts: [p[0][2], mid], split: true });
const jump = p.slice(); jump[20] = [jump[20][0], 51.56, ...jump[20].slice(2)];
const s = E.smooth(jump, 'foot');
const a = mk(pts.slice(0, 40), 'a'), b = mk(pts.slice(41, 80), 'b');
const j = E.joinPoints(E.pointsOf(b), E.pointsOf(a));
const joined = E.applyEdit(a, j, { cuts: [j[0][2], j.at(-1)[2]], joined: [b] });
// zweimal nacheinander, dann zurück
const again = E.applyEdit(cut.track, E.pointsOf(cut.track), { cuts: [cut.track.start + 300000, trackEnd(cut.track)] });
const back = E.undoEdit(again.track);
const same = ['shape', 'start', 'end', 'length', 'moving'].every((k) => back.track[k] === tk[k]) && JSON.stringify([back.track.times, back.track.hr, back.track.marks]) === JSON.stringify([tk.times, tk.hr, tk.marks]) && !back.track.original;
const C = await import('./js/data/track-color.js');
const ele = { elevation: Array.from({ length: 101 }, (_, i) => [i * 0.05, i < 40 ? 200 : i < 60 ? 200 + (i - 40) * 3.5 : i < 80 ? 270 + (i - 60) * 8 : 430 - (i - 80) * 4]) };
return {
  cut: [cut.track.id, cut.track.length < tk.length * 0.4, cut.track.marks, cut.track.tags, cut.track.source.health, cut.extra.length, cut.track.start === p[10][2], cut.track.hr.length === cut.track.times.length],
  split: [split.track.id, split.extra.length, split.track.length > split.extra[0].length, split.extra[0].source.health ?? null, split.extra[0].id !== 'e1', split.extra[0].name, split.track.original.added.length],
  smooth: [s.removed, s.pts.length], clean: E.smooth(p.slice(0, 80), 'foot').removed,
  join: [joined.track.id, Math.round(joined.track.length / (a.length + b.length) * 100) / 100, joined.track.original.joined[0].id, E.undoEdit(joined.track).add.length], overlap: E.joinPoints(p, p.slice(5)),
  same, short: E.applyEdit(tk, p, { cuts: [p[0][2], p[3][2]] }),
  grade: Object.fromEntries(Object.entries(C.gradeParts(ele, 5000)).map(([k, v]) => [k, Math.round(v)])), stops: C.lineColor(tk, 'grade', ele).stops,
};
"""
SETUP = r"""
const { buildTrack, tracks } = await import('./js/data/tracks.js');
for (const t of await tracks.all()) await tracks.removeQuiet(t.id);
localStorage.removeItem('wmap.trackColor');
const T0 = Date.now() - 5 * 864e5, pts = [];
for (let i = 0; i <= 120; i += 1) pts.push([9.9 + i * 0.0005 + (i > 80 ? (i - 80) * 0.004 : 0), 51.53 + Math.sin(i / 9) * 0.002, T0 + i * 22500, 100 + (i % 30)]);
await tracks.putQuiet({ ...buildTrack(pts, { kind: 'rec', profile: 'foot', name: 'Runde mit Heimfahrt', keepAll: true }), id: 'edit1' });
return (await tracks.all())[0].length;
"""
call = lambda b, code: b.d.execute_async_script('const done = arguments[arguments.length - 1]; (async () => {' + code + '})().then(done, (e) => done("FEHLER " + e))')
STORED = "const { tracks } = await import('./js/data/tracks.js'); return (await tracks.all()).map((t) => [t.id, t.length, t.moving, !!t.original]);"
DRAG = "const r = document.querySelector(arguments[0]); r.value = arguments[1]; r.dispatchEvent(new Event('input', { bubbles: true }));"

with Browser(412, 915) as b:
    b.open('wege.html', 3)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    r = call(b, CALC)
    if isinstance(r, str): print(r); sys.exit(1)
    ok('abschneiden', r['cut'] == ['e1', True, [375, 975], ['A'], 'H', 0, True, True], r['cut'])
    ok('teilen', r['split'][0] == 'e1' and r['split'][1:5] == [1, True, None, True] and r['split'][5] == 'Test (2)' and r['split'][6] == 1, r['split'])
    ok('Sprung entfernt, sonst nichts', r['smooth'] == [1, 120] and r['clean'] == 0, [r['smooth'], r['clean']])
    ok('verbinden in zeitlicher Folge, zurück als zwei', r['join'][0] == 'a' and 1 <= r['join'][1] < 1.05 and r['join'][2:] == ['b', 1] and r['overlap'] is None, r['join'])
    ok('Original nach zwei Änderungen wieder genau gleich', r['same'])
    ok('unter 200 m geht nicht', r['short'] is None)
    g = r['grade']
    ok('Steigung', abs(g['flat'] - 2000) < 150 and abs(g['up'] - 1000) < 200 and abs(g['steep'] - 1000) < 200 and abs(g['down'] - 1000) < 200 and r['stops'] == ['0 %', '8 %', '≥ 16 %'], [g, r['stops']])

    full = call(b, SETUP)
    b.open('wege.html?id=edit1', 4)
    b.js("document.querySelectorAll('.user-dialog[open]').forEach((d) => d.close())")
    chips = b.js("return [...document.querySelectorAll('[data-line-color]')].map((x) => [x.dataset.lineColor, x.getAttribute('aria-pressed')])")
    ok('Farbe: Tempo zuerst, Puls und einfarbig dabei', chips[0] == ['speed', 'true'] and {'hr', 'plain'} <= {c[0] for c in chips}, chips)
    leg = b.js("return [...document.querySelectorAll('.track-legend span')].map((x) => x.textContent)")
    ok('Legende mit Werten', len(leg) == 3 and all('km/h' in x for x in leg), leg)
    grad = lambda: b.js("return JSON.stringify(window.__wmap.map.getPaintProperty('weg-sel', 'line-gradient') ?? null)")
    g1 = grad()
    b.js("document.querySelector('[data-line-color=hr]').click()")
    g2, leg = grad(), b.js("return document.querySelector('.track-legend').textContent")
    ok('Puls: andere Farben, bpm', g1 != g2 and 'bpm' in leg, leg)
    b.js("document.querySelector('[data-line-color=plain]').click()")
    ok('einfarbig: ohne Verlauf und Legende', grad() == 'null' and not b.js("return !!document.querySelector('.track-legend')"), grad())
    b.js("document.querySelector('[data-line-color=speed]').click()")
    b.shot('weg-farbe')

    b.js("document.querySelector('[data-do=edit]').click()")
    time.sleep(.6)
    ok('Übernehmen erst nach einer Änderung', b.js("return document.querySelector('[data-edit=apply]').disabled"))
    b.js(DRAG, '.edit-to', 660)
    st = b.js("return document.querySelector('.edit-stats').textContent")
    ok('Zahlen mit „statt“', 'statt' in st, st)
    b.shot('weg-schneiden')
    b.js("document.querySelector('[data-edit=cancel]').click()")
    time.sleep(.8)
    ok('Abbrechen: unverändert, Karte aufgeräumt', call(b, STORED) == [['edit1', full, call(b, STORED)[0][2], False]] and not b.js("return !!window.__wmap.map.getSource('weg-edit')"))
    b.js("document.querySelector('[data-do=edit]').click()")
    time.sleep(.5)
    b.js(DRAG, '.edit-to', 660)
    b.js("document.querySelector('[data-edit=apply]').click()")
    time.sleep(1.5)
    s = call(b, STORED)
    ok('Übernehmen: kürzer gespeichert, Original gemerkt', len(s) == 1 and s[0][1] < full * .4 and s[0][3] and b.js("return !!document.querySelector('[data-do=restore]')"), s)
    b.js("document.querySelector('[data-do=edit]').click()")
    time.sleep(.5)
    b.js(DRAG, '.edit-to', 500)
    b.js("document.querySelector('[data-edit=split]').click()")
    b.js("document.querySelector('[data-edit=apply]').click()")
    time.sleep(1.5)
    ok('Teilen: zwei Touren', len(call(b, STORED)) == 2, call(b, STORED))
    b.js("document.querySelector('[data-do=restore]').click()")
    time.sleep(.6)
    b.js("[...document.querySelectorAll('dialog[open] button')].filter((x) => x.textContent.includes('Original wiederherstellen')).at(-1).click()")
    time.sleep(1.5)
    s = call(b, STORED)
    ok('Original wiederhergestellt, abgeteiltes Stück weg', len(s) == 1 and s[0][1] == full and not s[0][3], s)
    sys.exit(b.report() or bool(bad))
