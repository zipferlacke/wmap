"""Ortsblatt (app/place.js): nur Route, Teilen, Merken – der Rest hinter dem Pfeil, am Handy wie am Rechner.
Fehlende Öffnungszeiten und Speisekarte: Zeile mit „Vorschlagen“ (ohne Konto) bzw. „Hinzufügen“ (mit Konto), führt an die passende
Stelle im Bearbeiten-Dialog; der Link zur Speisekarte wird als website:menu gespeichert. Es wird nichts an OSM gesendet (nachgestellt)."""
import sys
import time
from common import Browser

FAKE = """
const own = window.fetch; window._sent = [];
window.fetch = async (u, o) => {
  const s = String(u?.url ?? u), m = o?.method ?? 'GET';
  const J = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } });
  if (s.includes('menu.php')) return J({ kind: 'none', photos: [] });
  if (/openstreetmap|osm\\.org|openstreetmap\\.org/.test(s) && m !== 'GET') { window._sent.push([m, s, String(o.body ?? '')]); return J({ properties: { id: 1 }, id: 1 }); }
  if (/overpass|commons\\.wikimedia|photon|wikipedia/.test(s)) return J({ features: [], elements: [], query: { pages: [] } });
  return own(u, o);
};"""
SHOW = """const [n, tags, id] = arguments[0]; const { showPlace } = await import('./js/app/place.js');
showPlace({ type: 'Feature', geometry: { type: 'Point', coordinates: [9.93, 51.53] }, properties: { name: n, osm_type: 'N', osm_id: id, _tags: { name: n, ...tags } } }); return 1;"""
BTN = """return [...document.querySelectorAll('[data-view=place] .actions button')].filter((x) => x.offsetParent).map((x) => x.classList.contains('actions-more') ? '…' : x.textContent.replace(x.querySelector('.msr').textContent, '').trim())"""
ADD = """return [...document.querySelectorAll('[data-view=place] .place-add')].filter((x) => x.offsetParent).map((x) => [x.children[1].textContent, x.querySelector('button').lastChild.textContent.trim()])"""
bad = []


def ok(name, c, more=''):
    print('ok    ' if c else 'FALSCH', name, '' if c else more)
    if not c: bad.append(name)


def call(b, code, *a):
    """In der Seite: eigene Module dort, nicht ein zweites Mal geladen (jeder Klick zählte sonst doppelt)"""
    return b.js('return (async (...args) => {' + code.replace('arguments[', 'args[') + '})(...arguments)', *a)


def run(b):
    b.open('index.html', 1)
    b.js("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1')")
    b.open('index.html', 3)
    call(b, FAKE)
    call(b, SHOW, ['Imbiss', {'amenity': 'fast_food'}, 1])
    b.wait("return document.querySelectorAll('[data-view=place] .place-add').length === 2", 8)


with Browser(360, 780, page=True) as b:
    run(b)
    r = b.js(BTN); ok('Handy: nur drei Knöpfe und Mehr', r == ['Route', 'Teilen', 'Merken', '…'], r)
    tops = b.js("return new Set([...document.querySelectorAll('[data-view=place] .actions button')].filter((x) => x.offsetParent).map((x) => x.offsetTop)).size")
    ok('… in einer Zeile bei 360 px', tops == 1, tops)
    r = b.js(ADD); ok('Ohne Konto: Vorschlagen', sorted(r) == [['Keine Speisekarte bekannt', 'Vorschlagen'], ['Keine Öffnungszeiten bekannt', 'Vorschlagen']], r)
    b.shot('ort_zu')
    b.js("document.querySelector('.actions-more').click()")
    r = b.js(BTN); ok('Mehr: alle Knöpfe', r == ['Route', 'Teilen', 'Merken', '…', 'Erreichbar', 'Umsehen', 'Bearbeiten'], r)
    ok('aria-expanded', b.js("return document.querySelector('.actions-more').getAttribute('aria-expanded')") == 'true')
    b.shot('ort_offen')
    call(b, SHOW, ['Kiosk', {'shop': 'kiosk'}, 2]); time.sleep(.6)
    r = b.js(BTN); ok('Nächster Ort: wieder eingeklappt', len(r) == 4, r)
    r = b.js(ADD); ok('Laden: Öffnungszeiten, keine Speisekarte', [x[0] for x in r] == ['Keine Öffnungszeiten bekannt'], r)
    b.js("""const g = document.querySelector('.sheet-grip'), y = g.getBoundingClientRect().top + 5; g.setPointerCapture = () => {};
      for (const [t, dy] of [['pointerdown', 0], ['pointermove', -15], ['pointermove', -60], ['pointerup', -60]]) g.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1, clientX: 100, clientY: y + dy }))""")
    r = b.js(BTN); ok('Aufziehen lässt die Knöpfe eingeklappt', len(r) == 4, r)
    for name, tags in (('mit Zeiten und Karte', {'amenity': 'restaurant', 'opening_hours': 'Mo-Fr 10:00-18:00', 'website:menu': 'https://x.example/k.pdf'}), ('Bank', {'amenity': 'bench'}), ('leerer Laden', {'shop': 'vacant'}), ('Parkplatz', {'amenity': 'parking'})):
        call(b, SHOW, ['X', tags, 3]); time.sleep(.6)
        r = b.js(ADD); ok(f'Nichts vorzuschlagen: {name}', r == [], r)
    # Ohne Konto: Erklärung mit Hinweis
    call(b, SHOW, ['Imbiss', {'amenity': 'fast_food'}, 1]); time.sleep(.8)
    b.js("document.querySelector('[data-edit-hours]').click()")
    ok('Ein Klick, ein Dialog', b.wait("return document.querySelectorAll('dialog[open] button[value=note]').length", 5) == 1)
    ok('Ohne Konto: Konto oder Hinweis', b.wait("return !!document.querySelector('dialog[open] button[value=note]') && !!document.querySelector('dialog[open] button[value=account]')", 5))
    b.js("document.querySelector('dialog[open] button[value=note]').click()")
    ok('Öffnungszeiten aufgeklappt', b.wait("return document.querySelector('.osm-edit[open] .oh-block')?.open", 5))
    time.sleep(.8); b.shot('ort_zeiten')
    b.js("document.querySelector('.osm-edit[open] button[value=cancel]').click()"); time.sleep(.5)
    # Speisekarte als Hinweis: ohne https:// eingegeben
    b.js("document.querySelector('[data-edit-menu]').click()")
    b.wait("return document.querySelector('dialog[open] button[value=note]')", 5)
    b.js("document.querySelector('dialog[open] button[value=note]').click()")
    b.wait("return document.activeElement?.name === 'website:menu'", 5)
    ok('Feld Speisekarte im Fokus', b.js("return document.activeElement?.name") == 'website:menu')
    b.shot('ort_karte')
    b.js("const i = document.querySelector('[name=\"website:menu\"]'); i.value = 'imbiss.example/karte.pdf'; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.osm-edit[open] button[value=ok]').click()")
    b.wait("return window._sent.length", 8)
    sent = b.js("return window._sent.map((x) => decodeURIComponent((x[1] + ' ' + x[2]).replaceAll('+', ' ')))")
    ok('Hinweis mit vollständigem Link', len(sent) == 1 and 'website:menu=https://imbiss.example/karte.pdf' in sent[0], sent)

with Browser(1200, 850, page=True) as b:
    run(b)
    r = b.js(BTN); ok('Rechner: auch nur drei Knöpfe und Mehr', r == ['Route', 'Teilen', 'Merken', '…'], r)
    ok('… in einer Zeile', b.js("return new Set([...document.querySelectorAll('[data-view=place] .actions button')].filter((x) => x.offsetParent).map((x) => x.offsetTop)).size") == 1)
    call(b, "const { account } = await import('./js/osm/api.js'); account.loggedIn = () => true; return 1")
    call(b, SHOW, ['Imbiss', {'amenity': 'fast_food'}, 1]); time.sleep(.8)
    r = b.js(ADD); ok('Mit Konto: Hinzufügen', r and all(x[1] == 'Hinzufügen' for x in r), r)

sys.exit(bool(bad))
