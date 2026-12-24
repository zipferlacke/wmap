"""Bus & Bahn außerhalb Deutschlands über Transitous (services/timetable/motis.js), nachgestellt nach echten Antworten.
1. In Deutschland wird Transitous nicht gefragt, solange die EFA antwortet; scheitert alles andere, springt es ein.
2. Paris: Abfahrten (Verspätung, Steig, Ausfall), Verlauf der Fahrt, Verbindung mit Fußwegen und Verlauf; Quelle genannt.
3. Kein Buchungslink der Bahn in Übersee. Ein unbekannter Halt schickt Transitous nicht in Pause."""
import sys
from common import Browser

FAKE = """
const real = window.fetch;
window._urls = []; window._efa = true; window._leer = false;
const J = (x) => new Response(JSON.stringify(x));
const iso = (min) => new Date(Math.floor(Date.now() / 6e4) * 6e4 + min * 6e4).toISOString();
const P = (stopId, name, lat, lon, min, late = 0) => ({ stopId, name, lat, lon, track: '3', departure: iso(min + late), scheduledDeparture: iso(min), arrival: iso(min + late), scheduledArrival: iso(min) });
const IENA = P('fr_1', "Pont d'Iena", 48.860928, 2.2919645, 10, 2), ARTS = P('fr_2', 'Pont des Arts', 48.85904, 2.3384848, 23), MID = P('fr_3', 'Concorde', 48.8638, 2.3206, 18);
const enc = (pts) => { let o = '', a = 0, b = 0; const f = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } o += String.fromCharCode(v + 63); }; for (const [lat, lon] of pts) { const x = Math.round(lat * 1e6), y = Math.round(lon * 1e6); f(x - a); f(y - b); a = x; b = y; } return { points: o, precision: 6, length: pts.length }; };
const legs = (dx) => { const m = (p) => ({ ...p, lon: p.lon + dx }); const g = (...a) => enc(a.map((p) => [p.lat, p.lon]));
  const S = { name: 'START', lat: 48.85837, lon: 2.29448 + dx }, E = { name: 'END', lat: 48.86056, lon: 2.33764 + dx };
  return [
    { mode: 'WALK', from: S, to: m(IENA), duration: 540, startTime: iso(1), endTime: iso(10), distance: 577, legGeometry: g(S, m(IENA)) },
    { mode: dx ? 'REGIONAL_RAIL' : 'BUS', from: m(IENA), to: m(ARTS), duration: 780, startTime: iso(12), endTime: iso(23), scheduledStartTime: iso(10), scheduledEndTime: iso(23), realTime: true, headsign: 'Gare de Lyon', displayName: '72', routeShortName: '72', tripId: 't72', intermediateStops: [m(MID)], legGeometry: g(m(IENA), m(MID), m(ARTS)) },
    { mode: 'WALK', from: m(ARTS), to: E, duration: 240, startTime: iso(23), endTime: iso(27), distance: 247, legGeometry: g(m(ARTS), E) }]; };
window.fetch = async (u, o) => {
  const url = String(u?.url ?? u);
  window._urls.push(url);
  if (/XML_[A-Z]+_REQUEST/.test(url)) {
    if (!window._efa) return new Response('', { status: 503 });
    const t = iso(5);
    return J({ locations: [{ id: 'de:1', name: 'Markt', type: 'stop', coord: [51.53, 9.93] }], stopEvents: [{ location: { id: 'de:1:1', name: 'Markt' }, departureTimePlanned: t, transportation: { id: 'x', number: '21', product: { class: 5 }, destination: { name: 'Bahnhof' }, properties: {} } }] });
  }
  if (url.includes('api/transit') || url.includes('trias') || url.includes('hafas')) return new Response('', { status: 503 });
  if (url.includes('transitous')) {
    const x = new URL(url);
    if (window._leer) return J({ stopTimes: [] });
    if (x.pathname.endsWith('/stoptimes')) return J({ stopTimes: [{ place: IENA, mode: 'BUS', realTime: true, headsign: 'Gare de Lyon', displayName: '72', tripId: 't72' }, { place: { ...IENA, track: undefined }, mode: 'SUBWAY', realTime: false, headsign: 'Nation', routeShortName: '9', tripId: 't9', cancelled: true }] });
    if (x.pathname.endsWith('/trip')) return J({ legs: [legs(0)[1]] });
    if (x.pathname.endsWith('/plan')) return J({ itineraries: [{ legs: legs(x.searchParams.get('fromPlace').includes('-') ? -76 : 0) }] });
  }
  return real(u, o);
};
"""

with Browser(412, 915, page=True) as b:
    b.open('index.html', 3)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    b.js("const t = document.createElement('script'); t.textContent = arguments[0]; document.head.append(t);", FAKE)
    tt = lambda code, *a: b.js("return import('./js/services/timetable/index.js').then(async (T) => { window._urls.length = 0; " + code + " })", *a)
    r = tt("const d = await T.departures([9.93, 51.53]); return { src: d.src, n: d.list.length, mo: _urls.some((u) => u.includes('transitous')) }")
    ok('Deutschland: EFA, Transitous bleibt in Ruhe', r['src'] != 'motis' and not r['mo'], r)
    r = tt("const d = await T.departures([2.29196, 48.86093]); return { src: d.src, stop: d.stop, l: d.list.map((x) => [x.line, x.to, x.delay, x.platform, x.cancelled, x.product, x.color]), efa: _urls.some((u) => u.includes('XML_')) }")
    ok('Paris: Abfahrten', r['src'] == 'motis' and r['stop'] == "Pont d'Iena" and r['l'][0][:5] == ['72', 'Gare de Lyon', 2, '3', False] and r['l'][1][4] and not r['efa'], r)
    r = tt("const d = await T.departures([2.29196, 48.86093]); const c = await T.tripCourse(d.list[0]); return { n: c.coords.length, s: c.stops.map((x) => x.name), i: c.index }")
    ok('Paris: Fahrtverlauf', r == {'n': 3, 's': ["Pont d'Iena", 'Concorde', 'Pont des Arts'], 'i': 0}, r)
    r = tt("const [x] = await T.journeys([2.29448, 48.85837], [2.33764, 48.86056], {}); const w = x.transit.legs; return { src: x.transit.src, legs: w.map((l) => [l.walk, l.line, l.stops, l.coords.length]), from: w[0].from, delay: w[1].delay, time: x.time, booking: x.transit.booking }")
    ok('Paris: Verbindung', r['src'] == 'motis' and [l[0] for l in r['legs']] == [True, False, True] and r['legs'][1][1:] == ['72', 2, 3] and r['delay'] == 2 and r['time'] == 1560, r)
    r = tt("const [x] = await T.journeys([-73.70552, 48.85837], [-73.66236, 48.86056], {}); return { src: x.transit.src, booking: x.transit.booking ?? null, cls: x.transit.legs[1].cls }")
    ok('Übersee: Zug ohne bahn.de', r['cls'] == 0 and not r['booking'], r)
    r = tt("_leer = true; await T.departures([-73.7, 40.7]).catch(() => 0); _leer = false; const d = await T.departures([2.29196, 48.86093]); return [d.src, _urls.filter((u) => u.includes('XML_')).length]")
    ok('unbekannter Halt: keine Pause', r[0] == 'motis', r)
    r = tt("_efa = false; const d = await T.departures([9.93, 51.53]); return d.src")
    ok('Deutschland: alles andere fällt aus', r == 'motis', r)
    sys.exit(b.report() or bool(bad))
