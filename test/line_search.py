"""Linie suchen: „Bus 11“, „Göttingen Linie 9“, „Darmstadt Bus L“, „S3“ (services/transit.js, app/lines.js).
1. Der Text wird richtig gelesen – auch Ort davor oder dahinter; „Busstation“, „Linienstraße“, „Bus nach“ meinen keine Linie.
2. In der Suche steht die Linie als erster Vorschlag.
3. Antippen (Overpass und Photon nachgestellt): beim Ort gesucht, nur der Verbund der nächsten Linie, erste Richtung auf der Karte,
   die andere Richtung wählbar; Zurück und Schließen räumen die Linie weg.
4. Nichts gefunden: eine klare Meldung.
5. Aus dem Fahrplan (EFA nachgestellt nach echten Antworten vom 24.12.2026): „Göttingen Bus 154“ und „Darmstadt Bus H“ – unter
   allen Linien dieses Namens die richtige, beide Richtungen, zwei Fahrplanjahre zusammen, nachts die Fahrt vom Morgen.
6. Kommt aus dem Fahrplan kein Verlauf, springt OpenStreetMap ein. Außerhalb Deutschlands: Transitous.
7. Varianten: je Richtung die Ziele als Auswahl, auch solche, die heute nicht fahren (Beispielfahrt mit Hinweis); „über …“ an der Fahrt.
   Linien außerhalb der Nähe über den weiten Umkreis; viele Relationen aus OpenStreetMap ergeben zwei Richtungen mit Varianten."""
import sys
import time
from common import Browser

FAKE = """
const real = window.fetch;
const rel = (id, ref, net, lon, lat, from, to) => ({ type: 'relation', id, center: { lon, lat }, tags: { type: 'route', route: 'bus', ref, network: net, from, to, name: 'Bus ' + ref } });
window._asked = [];
window._urls = [];
window._efa = true; window._efaCourse = true;
const J = (x) => new Response(JSON.stringify(x));
/* Ausschnitte echter Antworten der EFA (Felder und Kennungen) */
const L = (id, number, cls, description, dest, op) => ({ id, name: number === '???' ? undefined : 'Bus ' + number, number, disassembledName: number, description, product: { class: cls }, destination: { name: dest }, operator: { name: op } });
const LINES = {
  154: [L('ovf:22154: :H:j26', '154', 5, 'Bamberg - Hallstadt', 'Hallstadt', 'OVF'), L('bvg:N1:R:H:j26', 'R154', 5, 'Göttingen - Kassel', 'Kassel', 'X'),
    ...['j26', 'j27'].flatMap((y) => [L('rbb:49A00:L:H:' + y, '154', 6, 'Göttingen - Kerstlingerode - Beienrode', 'Beienrode Kirche', 'RBB'), L('rbb:49A00:L:R:' + y, '154', 6, 'Beienrode - Kerstlingerode - Göttingen', 'Göttingen Bahnhof/ZOB', 'RBB')]),
    L('ast:154: :H:j26', '???', 10, 'Göttingen AST', '', '')],
  H: [L('hvv:H1: :H:j26', 'H', 5, 'Hamburg - Harburg', 'Harburg', 'HVV'),
    ...['j26', 'j27'].flatMap((y) => [L('rmv:02030: :H:' + y, 'H', 5, undefined, 'Darmstadt-Kranichstein Kesselhutweg', 'HEAG'), L('rmv:02030: :R:' + y, 'H', 5, undefined, 'Darmstadt Anne-Frank-Straße', 'HEAG')])],
};
const S = (id, name, town, lat, lon) => ({ id, name, parent: { name: town }, coord: [lat, lon] });
const GOE = [S('de:03152:33962', 'Göttingen Jüdenstraße', 'Göttingen', 51.5332, 9.937), S('de:03152:33853', 'Göttingen Bahnhof/ZOB', 'Göttingen', 51.5352, 9.926)];
const DA = [S('de:06411:4734', 'Darmstadt Luisenplatz', 'Darmstadt', 49.8728, 8.6512)];
const SEQ = {
  'rbb:49A00:L:H': [GOE[1], S('de:03159:1', 'Kerstlingerode Kirche', 'Gleichen', 51.46, 10.08), S('de:03159:2', 'Beienrode Kirche', 'Gleichen', 51.45, 10.1)],
  'rmv:02030: :H': [S('de:06411:9', 'Darmstadt Anne-Frank-Straße', 'Darmstadt', 49.84, 8.64), DA[0], S('de:06411:8', 'Darmstadt-Kranichstein Kesselhutweg', 'Darmstadt-Kranichstein', 49.9, 8.68)],
  'ovf:22154: :H': [S('de:09461:1', 'Bamberg ZOB', 'Bamberg', 49.89, 10.88), S('de:09461:2', 'Hallstadt', 'Hallstadt', 49.92, 10.87)],
};
SEQ['rbb:49A00:L:R'] = [...SEQ['rbb:49A00:L:H']].reverse(); SEQ['rmv:02030: :R'] = [...SEQ['rmv:02030: :H']].reverse();
const seqOf = (id) => SEQ[id.split(':').slice(0, -1).join(':')] ?? [];
const MORGEN = new Date(Date.now() + 8 * 3600e3);
function efa(u) {
  const q = u.searchParams;
  if (u.pathname.includes('SERVINGLINES')) return { lines: LINES[q.get('lineName')] ?? [] };
  if (u.pathname.includes('XML_COORD')) return { locations: q.get('coord').startsWith('8.') ? DA : window._far && q.get('radius_1') === '8000' ? [S('de:03152:1', 'Friedland Bahnhof', 'Friedland', 51.42, 9.92)] : GOE };
  if (u.pathname.includes('LINESTOP')) return { locationSequence: seqOf(q.get('line')).map(({ coord, ...x }) => x) };
  if (u.pathname.includes('XML_DM')) {
    const id = q.getAll('line').at(-1);
    if (!id || !window._efaCourse) return { stopEvents: [] };
    const s = seqOf(id);
    // Gewöhnlicher Dienstag: eine Fahrt endet früher und fährt über Diemarden
    const day = q.get('itdDate'), P3 = (x, town) => ({ id: x.id + '::1', name: x.name, parent: { id: x.id, name: x.name, parent: { name: town ?? x.parent.name } } });
    if (q.get('limit') === '40' && id.startsWith('rbb:49A00:L:H')) return { stopEvents: [[s[2], 78, []], [s[1], 79, [S('x', 'Diemarden Kleebreite', 'Diemarden', 51.5, 10)]]].map(([end, tripCode, extra]) => ({
      location: { ...P3(s[0]), coord: s[0].coord }, departureTimePlanned: `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T09:00:00Z`,
      onwardLocations: [...extra, ...s.slice(1, s.indexOf(end) + 1)].map((x) => P3(x, x.id === s[1].id ? 'Kerstlingerode' : x.id === s[2].id ? 'Beienrode (Gleichen)' : null)),
      transportation: { id, number: '154', product: { class: 6 }, destination: { name: end.name }, properties: { tripCode } } })) };
    if (day) return { stopEvents: [] };
    return { stopEvents: [{ location: { id: s[0].id + ':1:A', name: s[0].name, coord: s[0].coord }, departureTimePlanned: MORGEN.toISOString(),
      ...(id.startsWith('rbb:49A00:L:H') ? { onwardLocations: s.slice(1).map((x) => P3(x, x.id === s[1].id ? 'Kerstlingerode' : 'Beienrode (Gleichen)')) } : {}),
      transportation: { id, number: q.get('name_dm') && id.includes('rmv') ? 'H' : '154', product: { class: 5 }, destination: { name: s.at(-1).name }, properties: { tripCode: 77 } } }] };
  }
  if (u.pathname.includes('STOPSEQ')) {
    const s = seqOf(q.get('line'));
    return { leg: { stopSequence: s.map((x, i) => ({ id: x.id, name: x.name, coord: x.coord, departureTimePlanned: new Date(+MORGEN + i * 6e5).toISOString() })), coords: s.map((x) => x.coord) } };
  }
  return {};
}
/* Transitous (MOTIS): London, Linie 24 */
const P = (stopId, name, lat, lon, time) => ({ stopId, name, lat, lon, departure: time, scheduledDeparture: time, arrival: time });
const T0 = new Date(Date.now() + 6e5).toISOString(), T1 = new Date(Date.now() + 18e5).toISOString();
function motis(u) {
  if (u.pathname.endsWith('/stoptimes')) return { stopTimes: ['24', '29'].map((n) => ({ place: P('gb_1', 'Trafalgar Square', 51.508, -0.128, T0), mode: 'BUS', realTime: true, headsign: 'Pimlico', tripFrom: { name: 'Hampstead Heath' }, tripTo: { name: 'Pimlico' }, agencyName: 'TfL', routeShortName: n, displayName: n, tripId: 't' + n })) };
  if (u.pathname.endsWith('/trip')) return { legs: [{ mode: 'BUS', from: P('gb_0', 'Hampstead Heath', 51.55, -0.16, T0), to: P('gb_2', 'Pimlico', 51.49, -0.14, T1), intermediateStops: [P('gb_1', 'Trafalgar Square', 51.508, -0.128, T0)], legGeometry: { points: '', precision: 6, length: 0 } }] };
  return {};
}
window.fetch = async (u, o) => {
  const url = String(u);
  window._urls.push(url);
  if (/XML_[A-Z]+_REQUEST/.test(url)) return window._efa ? J(efa(new URL(url))) : new Response('', { status: 503 });
  if (url.includes('proxy.php/')) return new Response('', { status: 503 });     // RMV und TRIAS antworten sonst echt
  if (url.includes('transitous')) return J(motis(new URL(url)));
  if (url.includes('photon') && /q=(G%C3%B6ttingen|London)/.test(url)) { const gb = url.includes('London'); return J({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: gb ? [-0.1276, 51.5072] : [9.9356, 51.5328] }, properties: { name: gb ? 'London' : 'Göttingen', type: 'city', osm_value: 'city', osm_type: 'R', osm_id: gb ? 5 : 4 } }] }); }
  if (url.includes('photon') && /q=Wien/.test(url)) return J({ features: [url.includes('lon=') ? ['Wiensen', 'village', 9.62, 51.65] : ['Wien', 'city', 16.37, 48.21]].map(([name, kind, lon, lat]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { name, type: 'city', osm_key: 'place', osm_value: kind, osm_type: 'R', osm_id: lat } })) });
  if (url.includes('photon') && /q=Haupt/.test(url)) return new Response(JSON.stringify({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [8.6, 49.8] }, properties: { name: 'Hauptstraße', type: 'street', osm_key: 'highway', osm_value: 'residential', osm_type: 'W', osm_id: 2 } }] }));
  if (url.includes('photon')) return new Response(JSON.stringify({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [8.65, 49.87] }, properties: { name: 'Darmstadt', type: 'city', osm_value: 'city', osm_type: 'R', osm_id: 1 } }] }));
  if (o?.body instanceof URLSearchParams) {
    const q = o.body.get('data');
    window._asked.push(q);
    if (q.includes('rel(')) {
      const id = Number(q.match(/rel\\((\\d+)\\)/)[1]);
      return new Response(JSON.stringify({ elements: [{ type: 'relation', id, tags: { route: 'bus', ref: '11' }, members: [
        { type: 'way', role: '', ref: 1, geometry: [{ lon: 9.9, lat: 51.5 }, { lon: 9.95, lat: 51.55 }] }] }] }));
    }
    if (q.includes('"^L$"')) return new Response(JSON.stringify({ elements: [rel(3, 'L', 'RMV', 8.66, 49.88, 'Arheilgen', 'Eberstadt')] }));
    if (q.includes('"^77$"')) {
      const node = (id, lon, name) => ({ type: 'node', id, lon, lat: 51.5, tags: { name } });
      const way = (id, a, b, tags = {}) => ({ ...rel(id, '77', 'VSN', 9.93, 51.53), tags: { type: 'route', route: 'bus', ref: '77', network: 'VSN', ...tags }, members: [a, b].map((ref) => ({ type: 'node', role: 'stop', ref })) });
      return new Response(JSON.stringify({ elements: [node(901, 9.9, 'Adorf'), node(902, 10, 'Mitte'), node(903, 10.1, 'Zell'),
        way(71, 901, 902), way(72, 903, 901), way(73, 901, 903, { from: 'Adorf', to: 'Zell' }), way(74, 902, 901), way(75, 901, 903, { from: 'Adorf', to: 'Zell' })] }));
    }
    if (q.includes('"^99$"')) return new Response(JSON.stringify({ elements: [] }));
    return new Response(JSON.stringify({ elements: [
      rel(1, '11', 'VSN', 9.93, 51.53, 'Nikolausberg', 'Bahnhof'), rel(2, '11', 'VSN', 9.931, 51.531, 'Bahnhof', 'Nikolausberg'),
      rel(9, '11', 'NVV', 9.8, 51.7, 'Northeim', 'Einbeck')] }));
  }
  return real(u, o);
};
"""

with Browser(412, 915, page=True) as b:
    b.open('index.html', 4)
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more)
        if not c: bad.append(name)
    cases = {
        'Bus 11': ['11', 'Bus 11', ''], 'Linie9': ['9', 'Linie 9', ''], 'Göttingen Linie 11': ['11', 'Linie 11', 'Göttingen'],
        'Bus 11 in Göttingen': ['11', 'Bus 11', 'Göttingen'], 'Darmstadt Bus L': ['L', 'Bus L', 'Darmstadt'], 'Bus 154': ['154', 'Bus 154', ''],
        'S3': ['S3', 'S-Bahn S3', ''], 'Göttingen Bus Linie 154': ['154', 'Bus 154', 'Göttingen'], 'Bus-Linie 154': ['154', 'Bus 154', ''], 'Linie Nr. 154': ['154', 'Linie 154', ''], 'Linie: 154': ['154', 'Linie 154', ''], 'Tram 3': ['3', 'Tram 3', ''], 'Busstation': None, 'Linienstraße': None, 'Bus nach': None, 'Linien': None,
        'Bahnhof': None, 'Hauptstraße 11': None,
    }
    got = b.js("""return import('./js/services/transit.js').then((t) => Object.fromEntries(arguments[0].map((x) => { const r = t.parseLineQuery(x); return [x, r && [r.ref, r.label, r.place]]; })))""", list(cases))
    for k, v in cases.items():
        ok(f'lesen: {k}', got[k] == v, got[k])
    b.js("const t = document.createElement('script'); t.textContent = arguments[0]; document.head.append(t);", FAKE)
    # Module nur aus der Seite holen – import() aus der Sandbox von Selenium startet die App ein zweites Mal
    b.js("""const t = document.createElement('script'); t.type = 'module';
      t.textContent = `window._stops = await import('./js/app/stops.js'); window._search = await import('./js/app/search.js');`;
      document.head.append(t);""")
    time.sleep(1)
    first = lambda s: b.js("return _search.placeSuggestions(arguments[0], () => {}).then((l) => l[0]?.title + ' / ' + l[0]?.type)", s)
    shown = lambda: b.js("return _stops.transitLine.shown")
    b.js("document.querySelector('.user-dialog .close, dialog[open] [data-close]')?.click()")
    type_ = lambda s: b.js("const q = document.querySelector('#q'); q.focus(); q.value = arguments[0]; q.dispatchEvent(new Event('input', { bubbles: true }));", s)
    f = first('Bus 11')
    ok('Vorschlag oben', f == 'Bus 11 / Linie', f)
    f = first('Hauptstraße 11')
    ok('sonst kein Linien-Vorschlag', 'Linie' not in f, f)
    for q in ('154', 'Göttingen 154'):
        f = first(q)
        ok(f'ohne „Bus“ keine Linie: {q}', 'Linie' not in (f or ''), f)
    type_('Bus 11')
    pick = lambda: (time.sleep(.5), b.js("document.querySelector('#search-form').requestSubmit();"))
    pick()
    for _ in range(30):
        time.sleep(.3)
        if b.js("return !!document.querySelector('[data-view=lines] .line-dirs [aria-pressed=true]') && !document.querySelector('.line-dirs .spin')"): break
    ok('Seitenleiste offen, Zurück oben links', b.js("return document.querySelector('#lines-panel[open] .uD-bar-group-left button')?.textContent.trim()") == 'arrow_back')
    ids = b.js("return [...document.querySelectorAll('[data-view=lines] [data-line]')].map((x) => x.dataset.line)")
    ok('nur der nächste Verbund', sorted(ids) == ['1', '2'], ids)
    ok('erste Richtung gewählt', b.js("return document.querySelector('[data-view=lines] [aria-pressed=true]')?.dataset.line") == '1')
    b.js("document.querySelector('[data-view=lines] [data-line=\"2\"]').click()")
    time.sleep(1.5)
    ok('andere Richtung', b.js("return document.querySelector('[data-view=lines] [aria-pressed=true]')?.dataset.line") == '2')
    ok('auf der Karte', shown() == 2)
    b.js("document.querySelector('#lines-panel .uD-bar-group-right button').click()")
    time.sleep(.5)
    ok('Schließen räumt weg', shown() is None)
    type_('Darmstadt Bus L')
    pick()
    for _ in range(30):
        time.sleep(.3)
        if b.js("return !!document.querySelector('[data-view=lines] [aria-pressed=true]') && !document.querySelector('.line-dirs .spin')"): break
    q = b.js("return _asked.find((x) => x.includes('\"^L$\"')) ?? ''")
    ok('beim Ort gesucht', '49.' in q and '8.' in q, q[60:150])
    b.js("document.querySelector('#lines-panel .uD-bar-group-right button').click()")
    type_('Bus 99')
    pick()
    for _ in range(20):
        time.sleep(.3)
        t = b.js("return document.querySelector('[data-view=lines] .lines-list').textContent")
        if 'Keine Linie' in t: break
    ok('nichts gefunden', 'Keine Linie 99' in t, t[:50])
    def line(q):
        b.js("document.querySelector('#lines-panel .uD-bar-group-right button')?.click()")
        type_(q)
        pick()
        for _ in range(40):
            time.sleep(.3)
            if b.js("return (!!document.querySelector('[data-view=lines] [aria-pressed=true]') && !document.querySelector('.line-dirs .spin')) || /Keine Linie|nicht/.test(document.querySelector('[data-view=lines] .lines-list').textContent)"): break
        return b.js("return { ids: [...document.querySelectorAll('[data-view=lines] [data-line]')].map((x) => x.dataset.line), text: document.querySelector('[data-view=lines]').textContent, active: document.querySelector('[data-view=lines] [aria-pressed=true]')?.dataset.line }")
    r = line('Göttingen Bus 154')
    ok('Fahrplan: nur Göttingen, beide Richtungen, Jahre zusammen', sorted(r['ids']) == ['efa|rbb:49A00:L:H', 'efa|rbb:49A00:L:R'], r['ids'])
    ok('Fahrplan: Verlauf und Halte', 'Kerstlingerode Kirche' in r['text'] and str(shown()).startswith('line:efa|rbb'), shown())
    ok('Fahrplan: beide Jahre gefragt', b.js("const u = _urls.filter((x) => x.includes('XML_DM')).at(-1); return new URL(u).searchParams.getAll('line').length") == 2)
    b.shot('line_search')
    b.js("[...document.querySelectorAll('[data-view=lines] [data-line]')].find((x) => x.getAttribute('aria-pressed') !== 'true').click()")
    time.sleep(1.5)
    ok('Fahrplan: andere Richtung', b.js("return document.querySelector('[data-view=lines] [aria-pressed=true]')?.dataset.line") not in (None, r['active']))
    deps = lambda: b.wait("return !!document.querySelector('[data-view=lines] .dep-list, [data-view=lines] .line-none')", 8) and b.js("return { stop: document.querySelector('.line-stop select')?.selectedOptions[0].textContent, stops: [...document.querySelectorAll('.line-stop option')].map((x) => x.textContent), to: [...document.querySelectorAll('[data-dep] .dep-to')].map((x) => x.textContent.trim()) }")
    d = deps()
    ok('Abfahrten: nur diese Richtung, Halt beim Ort', d['to'] and set(d['to']) == {'Göttingen Bahnhof/ZOB'} and 'Göttingen Bahnhof/ZOB' not in d['stops'], d)
    r = line('Göttingen Linie 154'); d = deps()
    ok('Abfahrten: Halt beim Ort, kein Endhalt', d['stop'] == 'Göttingen Bahnhof/ZOB' and set(d['to']) == {'Beienrode Kirche'} and 'Beienrode Kirche' not in d['stops'], d)
    b.js("const s = document.querySelector('.line-stop select'); s.value = '1'; s.dispatchEvent(new Event('change', { bubbles: true }))"); time.sleep(.6)
    ok('Anderer Halt: neu gefragt', b.js("return new URL(_urls.filter((x) => x.includes('XML_DM')).at(-1)).searchParams.get('name_dm')") == 'de:03159:1' and deps()['stop'] == 'Kerstlingerode Kirche')
    b.js("document.querySelector('[data-view=lines] [data-dep]').click()"); time.sleep(.8)
    ok('Abfahrt angetippt: Fahrt mit Halten', b.js("return document.querySelectorAll('[data-view=lines] .trip-detail li').length") == 3)
    ok('Karte bei der Linie', b.js("const c = __wmap.map.getCenter(); return Math.abs(c.lng - 10) < .3 && Math.abs(c.lat - 51.5) < .3"))
    ok('Fahrplan: „Göttingen Linie 154“', len(r['ids']) == 2, r['ids'])
    r = line('Darmstadt Bus H')
    ok('Fahrplan: Darmstadt H (Ziel nur aus dem Namen)', sorted(r['ids']) == ['efa|rmv:02030: :H', 'efa|rmv:02030: :R'] and 'Luisenplatz' in r['text'], r['ids'])
    ways = lambda: b.js("return [...document.querySelectorAll('[data-variant]')].map((x) => x.textContent + (x.getAttribute('aria-pressed') === 'true' ? '*' : ''))")
    pickway = lambda n: (b.js("[...document.querySelectorAll('[data-variant]')].find((x) => x.textContent === arguments[0]).click()", n), time.sleep(1.2))
    b.js("_far = true")
    r = line('Göttingen Bus 154'); d = deps(); time.sleep(.6)
    ok('Halte weiter weg: trotzdem aus dem Fahrplan', sorted(r['ids']) == ['efa|rbb:49A00:L:H', 'efa|rbb:49A00:L:R'], r['ids'])
    ok('Varianten: alle Ziele, auch die von anderen Tagen', ways() == ['Alle*', 'Beienrode', 'Kerstlingerode'], ways())
    pickway('Kerstlingerode'); d = deps()
    ok('Variante: ihre Fahrt eines Werktags mit Hinweis', d['to'] == ['Kerstlingerode Kirche'] and b.js("return !!document.querySelector('.line-example') && /über Diemarden/.test(document.querySelector('[data-dep]').textContent)"), d)
    ok('Variante auf der Karte', shown() == 'line:efa|rbb:49A00:L:H|Kerstlingerode', shown())
    pickway('Beienrode'); d = deps()
    ok('Andere Variante: nächste Abfahrt', set(d['to']) == {'Beienrode Kirche'} and not b.js("return !!document.querySelector('.line-example')"), d)
    pickway('Alle')
    ok('Alle: wieder die ganze Richtung', shown() == 'line:efa|rbb:49A00:L:H' and ways()[0] == 'Alle*', shown())
    b.js("_far = false")
    r = line('Göttingen Bus 77'); time.sleep(.5)
    ok('OpenStreetMap: fünf Relationen, zwei Richtungen', r['ids'] == ['72', '73'], r['ids'])
    ok('OpenStreetMap: Varianten bei einem Ziel nach dem Start', ways() == ['Alle*', 'ab Zell', 'ab Mitte'], ways())
    pickway('ab Mitte')
    ok('OpenStreetMap: Variante auf der Karte', shown() == 74 and 'ab Mitte*' in ways(), shown())
    b.js("document.querySelector('[data-view=lines] [data-line=\"73\"]').click()"); time.sleep(1.2)
    ok('OpenStreetMap: Gegenrichtung mit ihren Zielen', ways() == ['Alle*', 'Zell', 'Mitte'], ways())
    b.js("_efaCourse = false")
    r = line('Göttingen Bus 154')
    ok('kein Verlauf im Fahrplan: OpenStreetMap', r['active'] in ('1', '2'), r['active'])
    b.js("_efa = false")
    r = line('London Bus 24')
    ok('London: Transitous', len(r['ids']) == 1 and r['ids'][0].startswith('motis|') and 'Hampstead Heath' in r['text'], r['ids'])
    line('Wien Bus 24')
    u = b.js("return _urls.filter((x) => x.includes('stoptimes')).find((x) => decodeURIComponent(x).includes('center=48.21')) ?? ''")
    ok('Wien: die Stadt, nicht „Wiensen“ nebenan', bool(u), u[:120])
    sys.exit(b.report() or bool(bad))
