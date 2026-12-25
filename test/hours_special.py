"""Öffnungszeiten ändern: eigener Dialog nur mit Zeiten; einzelne Feiertage, eigene Tage und Zeiträume, jährlich oder einmalig
(osm/hours-editor.js, core/holidays.js comingHolidays); „Su,PH“ und feste Tage bleiben lesbar statt Textfeld; Anzeige im Ort mit
Name, Datum und Zeit (ui/poi-info.js). Nichts geht an OSM."""
import sys
import time
from common import Browser

bad = []


def ok(name, c, more=''):
    print('ok    ' if c else 'FALSCH', name, '' if c else more)
    if not c: bad.append(name)


SETUP = """return (async () => {
const { hoursField, mountHours } = await import('./js/osm/hours-editor.js');
const { comingHolidays } = await import('./js/core/holidays.js');
window.P = await import('./js/ui/poi-info.js');
localStorage.setItem('wmap.regions', JSON.stringify([{ p: [9.93, 51.53], c: 'de', s: 'Niedersachsen' }]));
window.H = comingHolidays({ country: 'de', state: 'Niedersachsen' }, new Date(2026, 11, 24));
window.mk = (v, o = {}) => { document.querySelector('#ohtest')?.remove(); const f = document.createElement('form'); f.id = 'ohtest'; f.innerHTML = hoursField(v, o); document.body.append(f); mountHours(f, { point: [9.93, 51.53], ...o }); return f; };
window.val = () => document.querySelector('#ohtest [name=opening_hours]').value;
window.ex = (name) => [...document.querySelectorAll('#ohtest .oh-exception')].find((x) => x.querySelector('.oh-name').textContent.includes(name));
window.act = (name, a) => ex(name).querySelector(`[data-oh="${a}"]`).click();
window.put = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
return 1; })()"""
PIZZA = 'We-Fr 16:00-21:30; Sa 15:00-22:00; Su,PH 15:00-21:00; Oct 3 15:00-21:00; Oct 31 15:00-21:00'

with Browser(412, 900, page=True) as b:
    b.open('index.html', 1)
    b.js("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1')")
    b.open('index.html', 2)
    b.js(SETUP)
    h = b.js("return H.map((x) => [x.name, x.date.getMonth() + 1, x.date.getDate(), x.fixed, x.easter])")
    names = [x[0] for x in h]
    ok('Feiertage in Niedersachsen, Heiligabend und Silvester', names[:4] == ['Heiligabend', '1. Weihnachtstag', '2. Weihnachtstag', 'Silvester'] and 'Ostermontag' in names and len(h) == 12, h)
    ok('fest oder nach Ostern', dict((x[0], x[3:]) for x in h)['Ostermontag'] == [False, 1] and dict((x[0], x[3:]) for x in h)['Neujahr'][0] is True, h)
    r = b.js("mk(arguments[0]); return [val(), !document.querySelector('#ohtest .oh-raw'), ex('Tag der Deutschen Einheit')?.querySelectorAll('.oh-span').length, document.querySelectorAll('#ohtest [data-day=\"7\"] .oh-span').length]", PIZZA)
    ok('„Su,PH“ und feste Tage lesbar, Wert unverändert', r == [PIZZA, True, 1, 1], r)
    b.js("document.querySelector('#ohtest [data-day=\"0\"] [data-oh=add]').click()")
    r = b.js('return val()')
    ok('Beim Ändern bleibt alles erhalten', r == 'Mo 08:00-18:00; We-Fr 16:00-21:30; Sa 15:00-22:00; Su 15:00-21:00; PH 15:00-21:00; Oct 3 15:00-21:00; Oct 31 15:00-21:00', r)
    r = b.js("mk('Mo-Fr 08:00-18:00; PH off', { holidays: true }); act('Heiligabend', 'h-times'); put(ex('Heiligabend').querySelector('.oh-b'), '13:00'); return val()")
    ok('Heiligabend jedes Jahr', r == 'Mo-Fr 08:00-18:00; PH off; Dec 24 10:00-13:00', r)
    r = b.js("put(ex('Heiligabend').querySelector('.oh-repeat'), 'once'); return [val(), new Date().getFullYear()]")
    ok('… nur dieses Mal', r[0].startswith('Mo-Fr 08:00-18:00; PH off; 20') and r[0].endswith(' Dec 24 10:00-13:00'), r)
    r = b.js("act('Heiligabend', 'special-del'); act('Ostermontag', 'h-off'); act('Karfreitag', 'h-times'); return val()")
    ok('Ostermontag zu, Karfreitag offen', r == 'Mo-Fr 08:00-18:00; PH off; easter +1 day off; easter -2 days 10:00-14:00', r)
    ok('… wieder gelesen', b.js("const v = val(); mk(v); return [ex('Ostermontag').dataset.s, ex('Karfreitag').querySelectorAll('.oh-span').length, val() === v]") == ['0', 1, True])
    r = b.js("""mk('Mo-Fr 08:00-18:00'); document.querySelector('#ohtest [data-oh="special-add"]').click(); const x = ex('Besonderer Tag');
      put(x.querySelector('.oh-from'), '2036-12-28'); put(x.querySelector('.oh-until'), '2037-01-03'); return val()""")
    ok('Zeitraum über den Jahreswechsel', r == 'Mo-Fr 08:00-18:00; 2036 Dec 28-2037 Jan 3 off', r)
    r = b.js("put(ex('Besonderer Tag').querySelector('.oh-from'), '2036-12-10'); put(ex('Besonderer Tag').querySelector('.oh-until'), '2036-12-14'); const v = val(); mk(v); return [v, val(), document.querySelector('#ohtest .oh-until').value]")
    ok('Zeitraum im Monat, wieder gelesen', r == ['Mo-Fr 08:00-18:00; 2036 Dec 10-14 off'] * 2 + ['2036-12-14'], r)
    r = b.js("mk('Mo-Fr 08:00-18:00; 2020 Jul 1-14 off'); const a = val(); document.querySelector('#ohtest [data-day=\"5\"] [data-oh=add]').click(); return [a, val()]")
    ok('Vergangenes fällt erst beim Ändern weg', r == ['Mo-Fr 08:00-18:00; 2020 Jul 1-14 off', 'Mo-Sa 08:00-18:00'], r)
    for v in ('Jan-Mar Mo 10:00-12:00; Apr-Dec Mo-Fr 08:00-18:00', 'Mo-Fr 08:00-18:00; SH Mo-Fr 10:00-12:00', 'Dec 24 Mo-Fr 08:00-12:00; Mo-Fr 08:00-18:00'):
        ok(f'Text bleibt Text: {v[:24]}…', b.js("mk(arguments[0]); return !!document.querySelector('#ohtest .oh-raw') && val() === arguments[0]", v))
    ok('Zu lang: Hinweis', b.js("mk('Mo-Fr 08:00-18:00'); for (let i = 0; i < 14; i += 1) document.querySelectorAll('#ohtest [data-oh=h-times]')[0]?.click(); return !document.querySelector('.oh-long').hidden || val().length <= 255"))
    b.js("document.querySelector('#ohtest').remove()")
    # Anzeige
    rows = b.js("""const d = document.createElement('div'); d.innerHTML = P.hoursDays('Mo-Sa 08:00-18:00; PH off; Dec 24 08:00-13:00; 2026 Dec 29 10:00-12:00; 2027 Jan 11-15 off', { point: [9.93, 51.53], now: new Date(2026, 11, 23, 12), tags: { shop: 'bakery' } });
      return [...d.querySelectorAll('tr')].map((r) => [...r.cells].map((c) => c.textContent.trim()))""")
    t = [' | '.join(x) for x in rows]
    ok('Tabelle: Name, Datum, Zeit', any('24.12' in x and '08:00–13:00 | Heiligabend' in x for x in t) and any('29.12' in x and '10:00–12:00 | Abweichend' in x for x in t), t)
    ok('Danach: Urlaub als Zeitraum', len(t) == 8 and '11.01' in t[7] and '15.01' in t[7] and 'geschlossen' in t[7], t)
    r = b.js("return P.formatHours('Dec 24 08:00-13:00; easter +1 day off; 2026 Jul 10-24 off')")
    ok('Als Text lesbar', r.split('\n') == ['24. Dez. 08:00–13:00', 'Ostermontag geschlossen', '10. Juli–24. Juli 2026 geschlossen'], r)
    # Dialog am Ort
    b.js("""window._sent = []; const own = fetch; window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (/openstreetmap|osm\\.org/.test(s) && (o?.method ?? 'GET') !== 'GET') { _sent.push(s + ' ' + (o.body ?? '')); return new Response('{"properties":{"id":1}}', { headers: { 'content-type': 'application/json' } }); } return own(u, o); }""")
    b.js("""return (async () => { const { showPlace } = await import('./js/app/place.js'); showPlace({ type: 'Feature', geometry: { type: 'Point', coordinates: [9.93, 51.53] }, properties: { name: 'Bäcker', osm_type: 'N', osm_id: 1, _tags: { name: 'Bäcker', shop: 'bakery', opening_hours: 'Mo-Fr 08:00-18:00' } } }); return 1; })()""")
    ok('Knopf zum Ändern und für Feiertage', b.wait("return !!document.querySelector('.poi-hours-wrap h4 [data-edit-hours]') && !!document.querySelector('[data-edit-hours=holidays]')", 6) is not None)
    time.sleep(.5); b.shot('zeiten_ort')
    b.js("document.querySelector('[data-edit-hours=holidays]').click()")
    b.wait("return document.querySelector('dialog[open] button[value=note]')", 5)
    b.js("document.querySelector('dialog[open] button[value=note]').click()")
    b.wait("return document.querySelector('.osm-edit[open] .oh-special')?.open", 5)
    r = b.js("const d = document.querySelector('.osm-edit[open]'); return [[...d.querySelectorAll('.osm-form [name]')].map((x) => x.name), d.querySelector('.oh-special').open, d.scrollWidth <= d.clientWidth + 1]")
    ok('Dialog: nur Zeiten, Feiertage offen, nichts breiter', r == [['opening_hours', 'gone'], True, True], r)
    time.sleep(.8); b.shot('zeiten_feiertage')
    b.js("[...document.querySelectorAll('.osm-edit .oh-exception')].find((x) => x.textContent.includes('Heiligabend')).querySelector('[data-oh=h-times]').click(); document.querySelector('.osm-edit [data-oh=special-add]').click(); document.querySelector('.osm-edit .oh-exception').scrollIntoView({ block: 'center' })")
    time.sleep(.4); b.shot('zeiten_eigene')
    b.js("[...document.querySelectorAll('.osm-edit .oh-exception')].find((x) => x.textContent.includes('Besonderer Tag')).querySelector('[data-oh=special-del]').click(); document.querySelector('.osm-edit[open] button[value=ok]').click()")
    b.wait('return _sent.length', 6)
    r = b.js("return _sent.map((x) => decodeURIComponent(x.replaceAll('+', ' ')))")
    ok('Hinweis enthält nur die Zeiten', len(r) == 1 and 'opening_hours=Mo-Fr 08:00-18:00; Dec 24 10:00-14:00' in r[0] and 'name=' not in r[0], r)

sys.exit(bool(bad))
