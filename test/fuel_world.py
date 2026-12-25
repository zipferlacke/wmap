"""Spritpreise je Land (services/media.js fuelPrices), nachgestellt nach echten Antworten vom 24.12.2026:
Frankreich, Österreich (nur die billigsten mit Preis), Deutschland ohne Schlüssel, Länder ohne Dienst: nichts."""
import sys
from common import Browser

FAKE = """
const own = window.fetch; window._u = [];
window.fetch = async (u, o) => {
  const s = String(u?.url ?? u); window._u.push(s);
  const J = (x) => new Response(JSON.stringify(x));
  if (s.includes('photon')) { const lon = Number(new URL(s).searchParams.get('lon')); const c = lon < 0 ? 'US' : lon < 5 ? 'FR' : lon > 14 ? 'AT' : 'DE'; return J({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, 48] }, properties: { countrycode: c, osm_type: 'N', osm_id: 1, name: 'x' } }] }); }
  if (s.includes('economie.gouv.fr')) return J({ total_count: 1, results: [{ geom: { lon: 2.37, lat: 48.879 }, gazole_prix: 2.097, sp95_prix: null, sp98_prix: 1.956, e10_prix: 1.856 }] });
  if (s.includes('e-control')) { const die = s.includes('DIE'); const st = (name, lat, lon, open, amount) => ({ name, location: { latitude: lat, longitude: lon }, open, prices: amount ? [{ fuelType: die ? 'DIE' : 'SUP', amount }] : [] });
    return J([st('Turmöl', 48.19633, 16.36464, false, die ? 1.894 : null), st('BP', 48.1947, 16.3537, true, null)]); }
  return own(u, o);
};"""
with Browser(412, 915) as b:
    b.open('index.html', 3)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    b.js("localStorage.removeItem('wmap.regions'); const t = document.createElement('script'); t.textContent = arguments[0]; document.head.append(t);", FAKE)
    get = lambda lon, lat: b.js("return import('./js/services/media.js').then((m) => m.fuelPrices(arguments[0], {}))", [lon, lat])
    r = get(2.3701, 48.8790)
    ok('Frankreich', r and r['e10'] == 1.856 and r['e5'] == 1.956 and r['diesel'] == 2.097 and r['open'] is None, r)
    r = get(16.3647, 48.1963)
    ok('Österreich', r and r['diesel'] == 1.894 and r['e10'] is None and r['open'] is False, r)
    ok('Österreich: ohne gemeldeten Preis nichts', get(16.3537, 48.1947) is None)
    ok('USA: kein Dienst', get(-73.98, 40.75) is None)
    n = b.js("return _u.filter((x) => /gouv|e-control/.test(x)).length")
    get(9.93, 51.53)
    ok('Deutschland fragt nicht im Ausland', b.js("return _u.filter((x) => /gouv|e-control/.test(x)).length") == n)
    sys.exit(b.report() or bool(bad))
