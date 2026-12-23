"""Öffnungszeiten für die nächsten Tage (core/opening-hours.js, core/holidays.js, core/sun.js, core/region.js).
1. Feiertage je Land und Bundesland. 2. Status mit Feiertagsregel, festem Tag, Saison, über Mitternacht. 3. Feiertag ohne Angabe:
Läden „vermutlich geschlossen“, Lokale „kann abweichen“. 4. Uhrzeit am Ort statt am Gerät. 5. Tabelle mit Datum und Namen."""
import sys
from common import Browser

with Browser(width=420, height=900) as b:
    b.open('settings.html', wait=2)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more)
        if not c: bad.append(name)
    imp = "return Promise.all(['core/holidays', 'core/opening-hours', 'core/region', 'core/sun', 'ui/poi-info'].map((x) => import(`./js/${x}.js`))).then(([H, O, R, S, P]) => {"
    b.js("localStorage.setItem('wmap.regions', JSON.stringify([{ p: [9.93, 51.53], c: 'de', s: 'Niedersachsen' }, { p: [8.65, 49.87], c: 'de', s: 'Hessen' }, { p: [-74, 40.7], c: 'us', s: 'New York' }]))")
    hol = b.js(imp + """const h = (c, s, d) => H.holidayOn(new Date(`${d}T12:00`), { country: c, state: s })?.name ?? null;
      return { fron_he: h('de', 'Hessen', '2026-06-04'), fron_ni: h('de', 'Niedersachsen', '2026-06-04'), ref_hb: h('de', 'Hansestadt Bremen', '2026-10-31'), sachsen: h('de', 'Sachsen-Anhalt', '2026-11-18'), bettag: h('de', 'Sachsen', '2026-11-18'),
        thanks: h('us', 'Texas', '2026-11-26'), boxing: h('gb', 'England', '2026-12-28'), orth: h('gr', '', '2026-04-13'), midsommar: h('se', '', '2026-06-20'), king: h('nl', '', '2031-04-26'), none: h('de', 'Hessen', '2026-12-24') }; })""")
    ok('Fronleichnam nur in Hessen', hol['fron_he'] == 'Fronleichnam' and hol['fron_ni'] is None, hol['fron_he'])
    ok('Reformationstag in Bremen', hol['ref_hb'] == 'Reformationstag')
    ok('Buß- und Bettag nur in Sachsen', hol['bettag'] == 'Buß- und Bettag' and hol['sachsen'] is None)
    ok('andere Länder', hol['thanks'] == 'Thanksgiving' and hol['boxing'] and hol['orth'] == 'Ostermontag' and hol['midsommar'] == 'Mittsommer' and hol['king'] == 'Koningsdag', hol)
    ok('Heiligabend ist kein Feiertag', hol['none'] is None)
    state = lambda oh, when, tags='{}', point='[9.93, 51.53]': b.js(imp + f"const tags = {{ opening_hours: {oh!r}, ...{tags} }}; const s = P.openState(tags.opening_hours, new Date('{when}'), {{ point: {point}, tags }}); return s && {{ ...s, holiday: s.holiday?.name ?? null, nextDay: null }}; }})")
    s = state('Mo-Sa 07:00-20:00; PH off', '2026-12-25T10:00')
    ok('PH off: am 1. Weihnachtstag zu, Montag wieder', not s['open'] and s['nextIn'] == 3 and s['next'] == 420 and not s['guess'], s)
    s = state('Mo-Fr 08:00-18:00; Sa 08:00-14:00; Dec 24 08:00-13:00; PH off', '2026-12-24T10:00')
    ok('fester Tag: Heiligabend bis 13 Uhr', s['open'] and s['until'] == 780)
    s = state('Mo-Sa 07:00-20:00', '2026-12-25T10:00', "{ shop: 'supermarket' }")
    ok('Laden ohne Angabe: vermutlich zu', not s['open'] and s['guess'] == 'closed', s)
    s = state('Mo-Su 11:30-22:00', '2026-12-25T12:00', "{ amenity: 'restaurant' }")
    ok('Lokal ohne Angabe: offen, kann abweichen', s['open'] and s['guess'] == 'maybe')
    s = state('Fr,Sa 20:00-04:00', '2026-12-20T02:00')
    ok('über Mitternacht', s['open'] and s['until'] == 240, s)
    s = state('Feb-Oct: Mo-Su 10:00-18:00', '2026-12-10T12:00')
    ok('Saison: öffnet am 1. Februar', not s['open'] and s['nextIn'] == 53, s)
    ok('nicht lesbar: keine Angabe', state('nach Vereinbarung', '2026-12-10T12:00') is None)
    now = b.js(imp + "const n = new Date('2026-07-01T16:00:00Z'); return [R.localNow([-74, 40.7], n).getHours(), R.localNow([9.93, 51.53], n).getHours()]; })")
    ok('Uhrzeit am Ort (New York, Göttingen)', now == [12, 18], now)
    sun = b.js(imp + "const s = S.sunTimes(new Date(2026, 11, 24), [9.93, 51.53]); return [s.rise, s.set].map((d) => d.toISOString().slice(11, 16)); })")
    ok('Sonne am 24.12. in Göttingen', sun[0].startswith('07:2') and sun[1].startswith('15:1'), sun)
    row = b.js(imp + "const d = document.createElement('div'); const tags = { shop: 'supermarket', opening_hours: 'Mo-Sa 07:00-20:00' }; d.innerHTML = P.hoursDays(tags.opening_hours, { point: [9.93, 51.53], tags, now: new Date('2026-12-24T10:00') }); return [...d.querySelectorAll('tr')].map((x) => [...x.children].map((c) => c.textContent)).concat([[!!d.querySelector('[data-edit-hours]')]]); })")
    ok('Tabelle ab heute mit Namen', row[0] == ['Heute', '07:00–20:00', 'Heiligabend'] and row[1] == ['Fr 25.12.', 'vermutlich geschlossen', '1. Weihnachtstag'] and len(row) == 8 and row[7] == [True], row[:3])
    sys.exit(b.report() or bool(bad))
