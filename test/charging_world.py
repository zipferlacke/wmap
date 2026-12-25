"""Ladesäulen außerhalb Deutschlands (services/charging.js worldChargers, Open Charge Map nachgestellt).
1. Die nächsten Standorte mit Leistung und Steckern, geplante fehlen; „ab 50 kW“ filtert; kein Chip „Nur freie“.
2. Ohne Schlüssel auf dem Server (503): keine Fehlermeldung, die Liste aus der Karte übernimmt, es wird nicht weiter gefragt.
3. „E-Tankstelle“, „Schnelllader“ … finden Ladesäulen, „Tankstelle“ bleibt Tankstelle. In Deutschland wird nie dort gefragt."""
import sys
from common import Browser

FAKE = """
const own = window.fetch; window._u = []; window._key = true;
const at = (id, title, lat, lon, kw, status = 50) => ({ ID: id, AddressInfo: { Title: title, Latitude: lat, Longitude: lon, Town: 'Paris' }, NumberOfPoints: 4, StatusTypeID: status,
  Connections: [{ ConnectionTypeID: 33, PowerKW: kw, Quantity: 2 }, { ConnectionTypeID: 1036, PowerKW: 11, Quantity: 2 }] });
window.fetch = async (u, o) => {
  const s = String(u?.url ?? u); window._u.push(s);
  if (s.includes('/ocm/')) return window._key ? new Response(JSON.stringify([at(1, 'Ionity', 48.861, 2.34, 350), at(2, 'Rue', 48.8606, 2.3376, 22), at(3, 'Bald', 48.86, 2.33, 50, 150)])) : new Response('[1,"x"]', { status: 503 });
  if (s.includes('/ocpdb/')) return new Response(JSON.stringify({ items: [] }));
  return own(u, o);
};"""
RUN = """return Promise.all([import('./js/app/charging.js'), import('./js/core/categories.js')]).then(async ([A, K]) => {
  A.chargeFilter.fast = arguments[0]; A.chargeFilter.plugs = [];
  const view = document.querySelector('[data-view=category]');
  const r = await A.runChargers({ cat: K.byId('charging'), ref: arguments[1], view, signal: new AbortController().signal, current: () => true, onPick() {}, redo() {} });
  return { r, text: view.querySelector('.cat-list').textContent.replace(/\\s+/g, ' ') };
})"""

with Browser(412, 915, page=True) as b:
    b.open('index.html', 3)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    b.js("const t = document.createElement('script'); t.textContent = arguments[0]; document.head.append(t);", FAKE)
    P = [2.33764, 48.86056]
    r = b.js(RUN, False, P)
    ok('nächste zuerst, mit Leistung', r['r'] and r['text'].index('Rue') < r['text'].index('Ionity') and '4 Ladepunkte · CCS 350 kW' in r['text'] and 'Bald' not in r['text'], r)
    ok('ohne „Nur freie“', 'Nur freie' not in r['text'], r)
    r = b.js(RUN, True, P)
    ok('ab 50 kW', 'Ionity' in r['text'] and 'Rue' not in r['text'], r)
    r = b.js("_key = false; " + RUN, False, P)
    ok('ohne Schlüssel: Liste aus der Karte', r['r'] is False, r)
    n = b.js("return _u.filter((x) => x.includes('/ocm/')).length")
    b.js(RUN, False, P)
    ok('fragt dann nicht weiter', b.js("return _u.filter((x) => x.includes('/ocm/')).length") == n)
    b.js("_u.length = 0; return import('./js/services/charging.js').then((C) => C.chargerAt([9.9360, 51.5341]))")
    ok('Deutschland: nur OCPDB', b.js("return _u.some((x) => x.includes('/ocpdb/')) && !_u.some((x) => x.includes('/ocm/'))"))
    m = b.js("return import('./js/core/categories.js').then((K) => Object.fromEntries(['Ladesäule', 'E-Ladesäulen', 'E-Tankstelle', 'Stromtankstelle', 'Schnelllader', 'Tankstelle'].map((x) => [x, K.matchCategory(x)?.category?.id])))")
    ok('Suchwörter', m.pop('Tankstelle') == 'fuel' and set(m.values()) == {'charging'}, m)
    sys.exit(b.report() or bool(bad))
