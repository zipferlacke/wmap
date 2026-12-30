"""Straßensperrungen und Baustellen: Sammler (bEnd/roads.php) und App (services/roads.js, app/roads-layer.js).
1. Formate lesen: DATEX II (Nachtsperrung mit Zeiten, zwei Richtungen, abgelaufen, nur ein Fahrstreifen), GeoJSON der Länder, UTM 33 aus Sachsen.
2. Antwort: Ausschnitt, Strecke (POST), Abgelaufenes fehlt, fehlende Quelle steht in `pending`.
3. Route: gesperrt nur, wenn ein Stück der Route auf der Linie liegt – nicht beim Kreuzen, nicht in Gegenrichtung, nicht nach dem Ende;
   Nachtsperrung nur nachts; „Umfahren“ legt eine kleine Sperrfläche an.
4. Karte: Linien und Symbole ab Zoom 12 ohne Schalter, kleine Bewegungen fragen nicht neu, Meldung mit Zeitraum und Quelle.
Braucht php auf dem Rechner (für 1 und 2)."""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from common import Browser

HERE = os.path.dirname(os.path.abspath(__file__))
bad = []
def ok(name, c, more=''):
    print('ok    ' if c else 'FALSCH', name, more if not c else '')
    if not c: bad.append(name)

NOW = int(time.time())
iso = lambda s: time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(NOW + s))
day = lambda s, f='%d.%m.%Y': time.strftime(f, time.localtime(NOW + s))
D = 86400

# ── 1. Formate ──────────────────────────────────────────────────────────────
rec = lambda id, extra, a, b, pos: f'''<s:situationRecord xsi:type="s:RoadOrCarriagewayOrLaneManagement" id="{id}"><s:validity><c:validityStatus>definedByValidityTimeSpec</c:validityStatus><c:validityTimeSpecification>
<c:overallStartTime>{iso(a)}</c:overallStartTime><c:overallEndTime>{iso(b)}</c:overallEndTime>{extra}</c:validityTimeSpecification></s:validity>
<s:generalPublicComment><s:comment><c:values><c:value lang="de">Brückenbau</c:value></c:values></s:comment></s:generalPublicComment>
<s:locationReference><l:gmlLineString><l:posList>{pos}</l:posList></l:gmlLineString></s:locationReference>'''
kind = lambda k: f'<s:complianceOption>mandatory</s:complianceOption><s:roadOrCarriagewayOrLaneManagementType>{k}</s:roadOrCarriagewayOrLaneManagementType></s:situationRecord>'
night = f'<c:validPeriod><c:startOfPeriod>{iso(-3600)}</c:startOfPeriod><c:endOfPeriod>{iso(3600)}</c:endOfPeriod></c:validPeriod>'
DATEX = ('<d:payload xmlns:d="http://datex2.eu/schema/3/d2Payload" xmlns:s="http://datex2.eu/schema/3/situation" xmlns:c="http://datex2.eu/schema/3/common" xmlns:l="http://datex2.eu/schema/3/locationReferencing" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
    + '<s:situation id="1">' + rec('hin', night, -D, D, '51.5 9.9 51.51 9.91') + kind('roadClosed') + rec('rueck', night, -D, D, '51.51 9.91 51.5 9.9') + kind('roadClosed') + '</s:situation>'
    + '<s:situation id="2">' + rec('alt', '', -3 * D, -D, '51.5 9.9 51.51 9.91') + kind('roadClosed') + '</s:situation>'
    + '<s:situation id="3">' + rec('spur', '', -D, D, '51.5 9.9 51.51 9.91') + kind('laneClosures') + '</s:situation></d:payload>')
feat = lambda props, geo, **k: json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': props, 'geometry': geo, **k}]})
LINE = {'type': 'LineString', 'coordinates': [[13.0, 52.4], [13.01, 52.41]]}
SAMPLES = {
    'datex': DATEX,
    'brandenburg': feat({'ID': '1', 'Art': 'Sperrung', 'Baustellen_Beginn': day(-D, '%Y-%m-%d'), 'Baustellen_Ende': day(0, '%Y-%m-%d'), 'Ortsangabe': 'Am See (Teltow) 300 m.', 'Straßenummner': 'L70', 'Verkehrsinformation': 'Neubau\n\nVollsperrung'}, LINE),
    'north': feat({'GmlID': 'x.1', 'Straßenname': 'B76', 'Dauer_der_Bauphase': f'{day(-D)} 07:00 Uhr bis {day(2 * D)} 17:00 Uhr', 'Verkehrseinschränkung': 'Sperrung', 'Art_der_Maßnahme': 'Sperrung Richtungsfahrbahn', 'Höchstgeschwindigkeit_in_km_h': 60}, LINE),
    'koeln': feat({'objectid': 5, 'name': 'Ringstraße', 'datum_von': (NOW - D) * 1000, 'datum_bis': (NOW + D) * 1000, 'typ': 3, 'beschreibung': 'Der linke Fahrstreifen ist gesperrt.'}, {'type': 'Point', 'coordinates': [6.9, 50.9]}),
}
if shutil.which('php'):
    tmp = tempfile.mkdtemp()
    os.makedirs(f'{tmp}/data')
    for f in ('roads.php', 'config.php'): shutil.copy(os.path.join(HERE, '..', 'bEnd', f), tmp)
    for k, v in SAMPLES.items():
        with open(f'{tmp}/{k}', 'w', encoding='utf-8') as fh: fh.write(v)
    code = ("const ROADS_AS_LIBRARY = 1; require '%s/roads.php'; $o = []; foreach (%s as $k) $o[$k] = array_values(array_filter(array_map(fn($e) => road_item($e, time()), (\"read_$k\")('%s/'.$k))));"
            " $o['utm'] = utm_to_lonlat(316485.65, 5684155.43, 33); echo json_encode($o);") % (tmp, "['" + "','".join(SAMPLES) + "']", tmp)
    raw = subprocess.run(['php', '-r', code], capture_output=True, text=True)
    r = json.loads(raw.stdout or '{}')
    x = r.get('datex', [])
    ok('DATEX: Nachtsperrung mit beiden Richtungen, Abgelaufenes weg', [i['kind'] for i in x] == ['closure', 'roadworks'] and len(x[0]['lines']) == 2 and len(x[0]['periods']) == 1 and x[0]['title'] == 'Brückenbau' and x[0]['lines'][0][0] == [9.9, 51.5], raw.stdout[:600] + raw.stderr[:400])
    x = r['brandenburg'][0]
    ok('Brandenburg: gilt bis Ende des letzten Tages', x['kind'] == 'closure' and x['road'] == 'L70' and x['title'] == 'Am See' and x['to'] > NOW, x)
    ok('Norden: „Sperrung“ mit Tempo 60 ist keine Vollsperrung', r['north'][0].get('soft') is True and r['north'][0]['road'] == 'B76', r['north'])
    ok('Köln: gesperrter Fahrstreifen ist eine Baustelle', r['koeln'][0]['kind'] == 'roadworks', r['koeln'])
    ok('Sachsen: UTM 33 nach Länge/Breite', abs(r['utm'][0] - 12.3681) < .002 and abs(r['utm'][1] - 51.2775) < .002, r['utm'])

    # ── 2. Antwort ──────────────────────────────────────────────────────────
    os.makedirs(f'{tmp}/data/roads')
    it = lambda id, line, **k: {'id': id, 'kind': 'closure', 'title': id, 'lines': [line], 'point': line[0], 'box': [min(p[0] for p in line), min(p[1] for p in line), max(p[0] for p in line), max(p[1] for p in line)], **k}
    with open(f'{tmp}/data/roads/de-be.json', 'w') as fh: json.dump([it('nah', [[13.4, 52.5], [13.41, 52.5]]), it('fern', [[13.7, 52.6], [13.71, 52.6]]), it('vorbei', [[13.4, 52.5], [13.41, 52.5]], to=NOW - 60)], fh)
    with open(f'{tmp}/data/roads/de-bb.json', 'w') as fh: json.dump([], fh)
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    srv = subprocess.Popen(['php', '-S', f'127.0.0.1:{port}', '-t', tmp], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        get = lambda q, body=None: json.load(urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{port}/roads.php{q}', data=body and json.dumps(body).encode(), headers={'Content-Type': 'application/json'}), timeout=90))
        d = get('?bbox=13.35,52.45,13.45,52.55')
        ok('Ausschnitt', [i['id'] for i in d['items']] == ['nah'] and 'Berlin' in d['sources']['de-be'][0], d)
        d = get('', {'line': [[13.3, 52.501], [13.5, 52.501]]})
        ok('Strecke: bis 300 m', [i['id'] for i in d['items']] == ['nah'], d)
        d = get('', {'line': [[13.3, 52.51], [13.5, 52.51]]})
        ok('Strecke: 1 km daneben nicht', d['items'] == [], d)
        try: get('?bbox=0,40,20,60'); ok('zu großer Ausschnitt', False)
        except urllib.error.HTTPError as e: ok('zu großer Ausschnitt: 400', e.code == 400, e.code)
    finally:
        srv.terminate()
        shutil.rmtree(tmp, ignore_errors=True)
else:
    print('ohne php: 1 und 2 übersprungen')

# ── 3. und 4. App ───────────────────────────────────────────────────────────
LON, LAT = 9.93, 51.53
K = 1 / 69300
item = lambda id, line, **k: {'id': id, 'src': 'de-bw', 'kind': 'closure', 'title': id, 'text': 'Umleitung ist beschildert', 'road': 'L 1', 'lines': [line], 'point': line[len(line) // 2], 'from': NOW - D, 'to': NOW + 5 * D, **k}
# Route: 2 km nach Osten, 200 s
ITEMS = [
    item('auf der Route', [[LON + 500 * K, LAT], [LON + 800 * K, LAT]]),
    item('kreuzt', [[LON + 1000 * K, LAT - .002], [LON + 1000 * K, LAT + .002]]),
    item('Gegenrichtung', [[LON + 1300 * K, LAT], [LON + 1100 * K, LAT]], oneway=True),
    item('nur nachts', [[LON + 1400 * K, LAT], [LON + 1500 * K, LAT]], periods=[[NOW + 8 * 3600, NOW + 12 * 3600]]),
    item('vielleicht', [[LON + 1550 * K, LAT], [LON + 1650 * K, LAT]], soft=True),
    item('erst morgen', [[LON + 1700 * K, LAT], [LON + 1800 * K, LAT]], **{'from': NOW + D}),
]
FAKE = """
const own = window.fetch; window._asked = [];
window.fetch = async (u, o) => {
  const s = String(u?.url ?? u);
  if (!s.includes('roads.php')) return own(u, o);
  window._asked.push([s, o?.body ?? null]);
  return new Response(JSON.stringify({ items: window._items, sources: { 'de-bw': ['Testamt', 'https://example.org'] }, pending: [] }));
};"""
with Browser(412, 915, page=True) as b:
    b.open('index.html', 4)
    b.js("const t = document.createElement('script'); t.textContent = arguments[0]; document.head.append(t); window._items = arguments[1];", FAKE, ITEMS)
    route = """const c = []; for (let i = 0; i <= 40; i += 1) c.push([%f + i * 50 * %r, %f]); const cum = c.map((_, i) => i * 50);
      const r = { coords: c, cum, length: 2000, time: 200 };""" % (LON, K, LAT)
    r = b.js("return import('./js/services/roads.js').then(async (R) => { " + route + " return (await R.roadsAlong(r)).map((x) => [x.title, x.blocked, Math.round(x.along), x.avoid?.m ?? null, R.whenText(x)]); })")
    ok('Route: gesperrt, Gegenrichtung und Kreuzung zählen nicht', [x[:2] for x in r] == [['auf der Route', True], ['nur nachts', False], ['vielleicht', False]], r)
    ok('Lage und Sperrfläche', abs(r[0][2] - 500) < 15 and r[0][3] == 18, r[0])
    ok('Zeiten', r[0][4].startswith('bis ') and ' bis ' in r[1][4], r)
    r = b.js("return import('./js/services/roads.js').then(async (R) => { " + route + " return (await R.roadsAlong(r, { start: Date.now() + 9 * 3600e3 })).filter((x) => x.blocked).map((x) => x.title); })")
    ok('nachts auch die Nachtsperrung', r == ['auf der Route', 'nur nachts'], r)

    b.js("return import('./js/app/core.js').then(({ map }) => { map.jumpTo({ center: [%f, %f], zoom: 14 }); })" % (LON + 900 * K, LAT))
    b.js("document.querySelector('dialog[open]')?.close()")
    time.sleep(2.5)
    n = b.js("return import('./js/app/core.js').then(({ map }) => map.querySourceFeatures('roads').length)")
    ok('auf der Karte ohne Schalter', n > 0 and b.js("return _asked.some((x) => x[0].includes('bbox='))"), n)
    b.js("return import('./js/app/core.js').then(({ map }) => { const p = map.project([%f, %f]); map.fire('click', { point: p, lngLat: map.unproject(p), originalEvent: new MouseEvent('click') }); })" % (LON + 650 * K, LAT))
    time.sleep(1.2)
    txt = b.js("return document.querySelector('[data-view=place]').textContent.replace(/\\s+/g, ' ')")
    ok('Meldung mit Zeitraum und Quelle', 'Sperrung' in txt and 'bis ' in txt and 'Testamt' in txt and 'auf der Route' in txt, txt[:300])
    b.shot('roads')
    BOX = "return _asked.filter((x) => x[0].includes('bbox=')).length"
    MOVE = "const [x, y, z] = arguments; return import('./js/app/core.js').then(({ map }) => { map.jumpTo({ center: [x, y], zoom: z }); })"
    before = b.js(BOX)
    b.js(MOVE, LON + 920 * K, LAT, 14)
    time.sleep(1.5)
    ok('kleine Bewegung fragt nicht neu', b.js(BOX) == before, [before, b.js(BOX)])
    b.js(MOVE, LON + 1, LAT, 11)
    time.sleep(1.5)
    ok('weiter draußen keine Anfrage', b.js(BOX) == before, [before, b.js(BOX)])
    sys.exit(b.report() or bool(bad))
