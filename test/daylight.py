"""Reicht das Tageslicht? (core/daylight.js) – Göttingen, 24.12.2026: Sonnenaufgang 8:28, Sonnenuntergang 16:12 Uhr.
1. Rechnung: hell, zu spät, länger als der Tag, schon dunkel, kurze Wege ohne Hinweis; spätester Start.
2. Routen-Sheet: zu Fuß mit Hinweis, im Auto ohne. Tourenplaner: „Heute bis … losgehen“."""
import sys
import time
from common import Browser

with Browser(412, 915, page=True) as b:
    b.open('index.html', 3)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    r = b.js("""return import('./js/core/daylight.js').then((D) => {
      const c = [[9.93, 51.53], [9.95, 51.54]], at = (h, m = 0) => +new Date(2026, 11, 24, h, m);
      const d = (h, hours) => { const x = D.daylight(c, hours * 3600, at(h)); return x && [x.kind, (x.set ?? x.rise).toTimeString().slice(0, 5)]; };
      const l = D.lastStart(c, 3 * 3600, at(9));
      return { hell: d(10, 3), spaet: d(14, 3), lang: d(9, 9), nacht: d(20, 2), frueh: d(6, 1), kurz: D.daylight(c, 300, at(16)), start: l.latest.toTimeString().slice(0, 5), vorbei: D.lastStart(c, 3 * 3600, at(14)),
        polar: D.daylight([[18.9, 69.65], [18.95, 69.65]], 3600, at(12)) };
    })""")
    near = lambda a, b: abs(int(a[:2]) * 60 + int(a[3:]) - int(b[:2]) * 60 - int(b[3:])) <= 3
    ok('hell', r['hell'] is None, r)
    ok('zu spät', r['spaet'][0] == 'late' and near(r['spaet'][1], '16:12'), r)
    ok('länger als der Tag', r['lang'][0] == 'long', r)
    ok('schon dunkel: nächster Sonnenaufgang', r['nacht'][0] == 'night' and near(r['nacht'][1], '08:28') and r['frueh'][0] == 'night', r)
    ok('kurze Wege ohne Hinweis', r['kurz'] is None, r)
    ok('spätester Start', near(r['start'], '13:12') and r['vorbei'] is None, r)
    ok('Polarnacht: nichts behaupten', r['polar'] is None, r)
    # Uhr der Seite auf 15 Uhr stellen und eine Route von 3 Stunden zeigen
    SHOW = """const D0 = Date; const T = +new D0(2026, 11, 24, 15); window.Date = class extends D0 { constructor(...a) { a.length ? super(...a) : super(T); } static now() { return T; } };
      return Promise.all([import('./js/app/core.js'), import('./js/app/route-results.js')]).then(([{ state }, R]) => {
        state.profile = arguments[0];
        const coords = [[9.93, 51.53], [9.95, 51.54]];
        state.routes = [{ id: 0, coords, cum: [0, 1800], length: 12000, time: 10800, maneuvers: [], bounds: [9.93, 51.53, 9.95, 51.54] }];
        R.selectRoute(0); window.Date = D0;
        const e = document.querySelector('.route-light'); return [e.hidden, e.textContent];
      })"""
    r = b.js(SHOW, 'foot')
    ok('zu Fuß: Hinweis', not r[0] and '16:1' in r[1] and '18:00' in r[1], r)
    r = b.js(SHOW, 'car')
    ok('Auto: keiner', r[0], r)
    b.open('tour.html', 3)
    r = b.js("return document.querySelector('.tour-light').hidden")
    ok('Tourenplaner: ohne Route nichts', r is True, r)
    sys.exit(b.report() or bool(bad))
