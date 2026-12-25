"""PDF-Speisekarte lesen (app/menu-pdf.js, app/menu.js): zwei Spalten, Abschnitte, Beschreibung, mehrere Größen, Allergene, Suche,
Original daneben, Datum aus dem PDF; bei mehreren Filialen die passende zuerst, weitere zur Auswahl; Namen nur
gezeichnet → nur das Original. Mit --echt zusätzlich das Pizza-Haus Wöllmarshausen über das Netz."""
import base64
import sys
import time
from common import Browser

bad = []


def ok(name, c, more=''):
    print('ok    ' if c else 'FALSCH', name, '' if c else more)
    if not c: bad.append(name)


def pdf(texts, date='20261109141811'):
    """[(x, y, Größe, Text)] → PDF mit einer Seite 600×800"""
    body = 'BT ' + ' '.join(f'/F1 {s} Tf 1 0 0 1 {x} {y} Tm ({t.replace("(", chr(92) + "(").replace(")", chr(92) + ")")}) Tj' for x, y, s, t in texts) + ' ET'
    objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
            f'<</Length {len(body.encode("cp1252"))}>>stream\n{body}\nendstream', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', f"<</ModDate(D:{date}+01'00')>>"]
    return ('%PDF-1.4\n' + '\n'.join(f'{i} 0 obj{o}endobj' for i, o in enumerate(objs, 1)) + '\ntrailer<</Root 1 0 R/Info 6 0 R>>').encode('cp1252')


CARD = [(200, 760, 24, 'Zum Löwen'),
        (40, 700, 16, 'Vorspeisen'), (40, 675, 10, 'Kürbissuppe (a,g)'), (240, 675, 10, '6,90'), (40, 662, 8, 'mit Kernöl und Croûtons'), (40, 640, 10, 'Feldsalat'), (240, 640, 10, '8,50'),
        (40, 600, 16, 'Pizza'), (40, 575, 10, 'Margherita'), (200, 575, 10, '8,00'), (240, 575, 10, '14,00'), (40, 562, 8, 'Tomaten, Mozzarella'), (40, 540, 10, 'Salami'), (200, 540, 10, '9,00'), (240, 540, 10, '15,00'),
        (330, 700, 16, 'Hauptgerichte'), (330, 675, 10, 'Wiener Schnitzel'), (530, 675, 10, '19,80 €'), (330, 662, 8, 'vom Kalb, mit Pommes'), (330, 640, 10, 'Käsespätzle'), (530, 640, 10, '13,50 €'),
        (330, 600, 16, 'Getränke'), (330, 575, 10, 'Apfelschorle 0,4 l ........ 3,80'), (330, 540, 8, 'Geöffnet 11.30 - 14.30 Uhr')]
DRAWN = [(300, 700 - 20 * i, 10, f'{10 + i},30') for i in range(12)]
WANT = {'Vorspeisen': [['Kürbissuppe', 'mit Kernöl und Croûtons', '6,90 €'], ['Feldsalat', '', '8,50 €']], 'Pizza': [['Margherita', 'Tomaten, Mozzarella', '8,00 / 14,00 €'], ['Salami', '', '9,00 / 15,00 €']],
        'Hauptgerichte': [['Wiener Schnitzel', 'vom Kalb, mit Pommes', '19,80 €'], ['Käsespätzle', '', '13,50 €']], 'Getränke': [['Apfelschorle 0,4 l', '', '3,80 €']]}
FAKE = """window._pdf = Object.fromEntries(Object.entries(arguments[0]).map(([k, v]) => [k, Uint8Array.from(atob(v), (c) => c.charCodeAt(0))])); window._got = []; window._menu = arguments[1];
const own = window.fetch; window.fetch = async (u, o) => { const s = String(u?.url ?? u); if (s.includes('menu.php?file=')) { const k = new URL(s).searchParams.get('file'); _got.push(k); return new Response(_pdf[k], { headers: { 'content-type': 'application/pdf' } }); }
  if (s.includes('menu.php')) return new Response(JSON.stringify(_menu), { headers: { 'content-type': 'application/json' } });
  if (/commons\\.wikimedia|photon|overpass/.test(s)) return new Response('{"features":[],"elements":[],"query":{"pages":[]}}', { headers: { 'content-type': 'application/json' } }); return own(u, o); };"""
SHOW = """const [name, district, at, site] = arguments; return import('./js/app/place.js').then(({ showPlace }) => { showPlace({ type: 'Feature', geometry: { type: 'Point', coordinates: at ?? [9.93, 51.53] },
  properties: { name, district, osm_type: 'N', osm_id: 1, _tags: { name, amenity: 'restaurant', website: site ?? 'https://wirt.example/' + name } } }); return 1; })"""
F = lambda k, label, size, date=None: {'type': 'pdf', 'url': f'https://wirt.example/{k}.pdf', 'label': label, 'get': f'file={k}&sig=x', 'size': size, **({'date': date} if date else {})}


def start(b):
    b.open('index.html', 1)
    b.js("localStorage.setItem('wmap.seen', JSON.stringify({ version: '9.9.9', messages: [] })); localStorage.setItem('wmap.stats.asked', '1')")
    b.open('index.html', 3)


def echt():
    with Browser(412, 900, page=True) as b:
        start(b)
        b.js(SHOW, 'Pizza-Haus & mehr', 'Wöllmarshausen', [10.0885, 51.4883], 'http://pizzahaus-und-mehr.de/')
        b.wait("return !!document.querySelector('.menu-chip')", 20)
        print('Pizza-Haus:', b.js("return document.querySelector('.menu-chip').innerText"))
        time.sleep(2); b.shot('pizzahaus')
        b.js("document.querySelector('.menu-chip').click()")
        b.wait("return document.querySelector('.menu-view progress')", 40)
        b.js("document.querySelector('.menu-view [data-kind=pages]').click()")
        b.wait("return document.querySelectorAll('.menu-view canvas').length", 40); time.sleep(4)
        ok('Echt: Wöllmarshausen zuerst, in der App gezeichnet', b.js("return document.querySelector('.menu-pick').selectedOptions[0].textContent.includes('Wöllmarshausen') && document.querySelector('.menu-view canvas').width > 300"))
        ok('Echt: Bovenden zur Auswahl, nicht geladen', b.js("return document.querySelector('.menu-pick').options[1].textContent.includes('31 MB') && document.querySelectorAll('.menu-view [data-pdf]').length === 1"))
        b.shot('pizzahaus_karte')
        b.js("const c = document.querySelector('.menu-view canvas'), r = c.getBoundingClientRect(); window._w = c.width; c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * 0.2, clientY: r.top + r.height * 0.13 }))")
        r = b.wait("const c = document.querySelector('.menu-view canvas'); return c.width > _w * 1.5 && [c.getBoundingClientRect().width / c.parentElement.clientWidth, document.querySelector('.menu-view').scrollWidth <= innerWidth]", 25)
        ok('Echt: Antippen vergrößert, scharf, Dialog bleibt schmal', r and abs(r[0] - 3) < .05 and r[1], r)
        time.sleep(.5); b.shot('pizzahaus_gross')


def main():
    if '--echt' in sys.argv:
        echt(); sys.exit(bool(bad))
    with Browser(412, 900, page=True) as b:
        start(b)
        enc = lambda x: base64.b64encode(x).decode()
        b.js(FAKE, {'a': enc(pdf(CARD)), 'b': enc(pdf(DRAWN)), 'c': enc(pdf(CARD, '20190301120000'))},
             {'kind': 'files', 'url': 'https://wirt.example/', 'photos': [], 'files': [F('b', 'Speisekarte Bovenden', 31e6), F('a', 'Speisekarte Wöllmarshausen', 20.3e6, '2026-11-14')]})
        b.js(SHOW, 'Haus', 'Wöllmarshausen')
        b.wait("return !!document.querySelector('.menu-chip')", 8)
        r = b.js("return [document.querySelector('.poi-links .menu-chip').textContent, document.querySelector('.menu-chip').nextElementSibling?.textContent]")
        ok('Chip vor der Website, noch nichts geladen', 'Speisekarte' in r[0] and b.js('return _got.length') == 0, r)
        b.js("document.querySelector('.menu-chip').click()")
        b.wait("return !!document.querySelector('.menu-view .menu-read li')", 20)
        r = b.js("""return Object.fromEntries([...document.querySelectorAll('.menu-read section')].map((s) => [s.querySelector('h3')?.textContent ?? '', [...s.querySelectorAll('li')].map((l) => [l.querySelector('strong').textContent, l.querySelector('small')?.textContent ?? '', l.querySelector('span')?.textContent ?? ''])]))""")
        ok('Zwei Spalten, Abschnitte, Beschreibung, Größen', r == WANT, r)
        r = b.js("const o = document.querySelector('.menu-pick').options; return [_got, o[0].textContent, document.querySelector('.menu-meta').textContent, o[1].textContent]")
        ok('Passende Filiale zuerst, Datum aus dem PDF, andere zur Auswahl', r[0] == ['a'] and r[1] == 'Wöllmarshausen' and 'Stand 9. November 2026' in r[2] and '(31 MB)' in r[3], r)
        r = b.js("const d = document.querySelector('.menu-panel .uD-header').getBoundingClientRect(), l = document.querySelector('.menu-read li').getBoundingClientRect(); return l.top - d.bottom")
        ok('Kopf knapp: erstes Gericht weit oben', r < 230, r)
        time.sleep(.6); b.shot('karte_gelesen')
        b.js("const i = document.querySelector('.menu-read .menu-search'); i.value = 'schnitzel'; i.dispatchEvent(new Event('input', { bubbles: true }))")
        b.js("document.querySelectorAll('.menu-read [data-section]')[1].scrollIntoView()"); time.sleep(.3)
        ok('Aus dem PDF: experimentell', b.js("return document.querySelector('.menu-view .menu-meta .menu-trial')?.textContent.includes('Experimentell')"))
        ok('Suche', b.js("return [...document.querySelectorAll('.menu-read li')].filter((x) => x.offsetHeight).length") == 1)
        b.js("document.querySelector('.menu-kind [data-kind=pages]').click()")
        ok('Original', b.wait("return document.querySelector('.menu-read').hidden && document.querySelectorAll('.menu-view .menu-pages canvas').length === 1", 10))
        b.js("const p = document.querySelector('.menu-pick'); p.value = '1'; p.dispatchEvent(new Event('change', { bubbles: true }))")
        ok('Nur Preise als Text: Original statt Liste', b.wait("const s = document.querySelectorAll('.menu-view [data-pdf]')[1]; return s?.querySelectorAll('canvas').length === 1 && document.querySelector('[data-kind=list]').disabled && document.querySelector('.menu-view [data-pdf]').hidden", 40))
        b.js("document.querySelector('#menu-panel .uD-bar-group-right button').click(); window._menu = { kind: 'files', url: 'https://wirt.example/', photos: [], files: [arguments[0]] }", F('c', 'Karte', 9e5, '2019-03-01'))
        b.js(SHOW, 'Alt', 'x')
        b.wait("return !!document.querySelector('.menu-chip')", 8); b.js("document.querySelector('.menu-chip').click()")
        r = b.wait("const c = document.querySelector('.menu-meta')?.innerText; return c?.includes('2019') ? c : null", 8)
        ok('Alte Karte: Hinweis', r and 'Stand 1. März 2019 · vielleicht veraltet' in r, r)
    sys.exit(bool(bad))


if __name__ == '__main__':
    main()
