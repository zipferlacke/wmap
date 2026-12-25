"""Speisekarte, Fotos und Spritpreise im Ortsblatt (app/menu.js, ui/photos.js, services/media.js), Antworten nachgestellt.
Was der Server liest, prüfen test/menu.php und test/fuel.php.
1. Speisekarte aus der Website: Chip neben der Website, alles mit Suche und Abschnitten in der Seitenleiste, Verweis auf die Quelle.
2. PDF-Karte: Seiten in der App gezeichnet; geht das nicht, ein Knopf zum Öffnen. Keine Karte: nichts.
   Dazu Bilder von der Website des Lokals: Winziges und Kaputtes fällt weg, Quelle verlinkt, Einbinden bleibt für die Website sperrbar.
3. Fotos: Leiste, groß mit Name und Lizenz; Karten und Winziges fehlen; für Haltestellen, Läden und Häuser wird nicht gefragt.
4. Spritpreise: Italien und Spanien (Euro), Mexiko (Peso), Island (Krone), Slowenien; Zeitpunkt und Quelle stehen dabei."""
import base64
import sys
from common import Browser

# Kleinste PDF-Datei mit zwei Seiten
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\ntrailer<</Root 1 0 R>>"
FAKE = r"""
const own = window.fetch; window._u = []; window._pdf = Uint8Array.from(atob(PDFB64), (c) => c.charCodeAt(0)); window._img = IMG;
const J = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
window._menu = { kind: 'items', url: 'https://www.loewen.example/speisekarte', title: 'Speisekarte', photos: SITE, sections: [
  { title: 'Vorspeisen', items: [{ name: 'Kürbissuppe', text: 'Kernöl, Croûtons', price: '6,90 €' }, { name: 'Feldsalat', text: 'Speck, Walnüsse, Kartoffeldressing', price: '8,50 €' }] },
  { title: 'Hauptgerichte', items: [{ name: 'Wiener Schnitzel', text: 'vom Kalb, mit Pommes und Preiselbeeren', price: '19,80 €' }, { name: 'Käsespätzle', text: 'Röstzwiebeln, grüner Salat', price: '13,50 €' }, { name: 'Zanderfilet', text: 'Rahmkraut, Kartoffelpüree', price: '22,50 €' }, { name: 'Waldpilzrisotto', text: 'Parmesan, Thymian (vegetarisch)', price: '16,90 €' }] },
  { title: 'Getränke', items: [{ name: 'Apfelschorle 0,4 l', text: '', price: '3,80 €' }, { name: 'Hausgemachte Limonade', text: 'Zitrone-Minze', price: '4,20 €' }] }] };
const pic = (id, title, w, h, mime = 'image/jpeg') => ({ pageid: id, title: `File:${title}.jpg`, index: id, imageinfo: [{ thumburl: window._img[id % window._img.length], width: w, height: h, mime, descriptionurl: 'https://commons.wikimedia.org/wiki/File:x.jpg',
  extmetadata: { Artist: { value: '<a href="//x">Erika Beispiel</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' }, ImageDescription: { value: `<b>${title}</b>` } } }] });
window._site = SITE;
const PRICE = { it: { p95: 1.869, diesel: 1.789, currency: 'EUR', at: 1798095600 }, es: { e5: 1.459, diesel: 1.399, currency: 'EUR', at: 1798095600 }, mx: { regular: 23.5, premium: 26.4, diesel: 26.9, currency: 'MXN', at: 1798095600 }, is: { p95: 232.1, diesel: 300.9, currency: 'ISK', at: 1798095600 } };
window.fetch = async (u, o) => {
  const s = String(u?.url ?? u); window._u.push(s);
  if (s.includes('menu.php?file=')) return window._nofile ? J([1, 'x'], 502) : new Response(window._pdf, { status: 200, headers: { 'content-type': 'application/pdf', 'content-length': String(window._pdf.length) } });
  if (s.includes('menu.php')) return J(window._menu);
  if (s.includes('commons.wikimedia.org/w/api')) return J({ query: { pages: [pic(1, 'Blick vom Ufer', 4000, 3000), pic(2, 'Stadtplan Karte', 4000, 3000), pic(3, 'Winzig', 300, 200), pic(4, 'Gasse am Abend', 3000, 4000), pic(5, 'Zeichnung', 3000, 2000, 'image/png'), pic(6, 'Altstadt', 3000, 2000)] } });
  if (s.includes('photon')) { const lon = Number(new URL(s).searchParams.get('lon')); const c = lon < -50 ? 'MX' : lon < -10 ? 'IS' : lon < 0 ? 'ES' : lon > 14 ? 'SI' : lon > 11 ? 'IT' : 'DE';
    return J({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, 48] }, properties: { countrycode: c, osm_type: 'N', osm_id: 1, name: 'x' } }] }); }
  if (s.includes('fuel.php')) { const lon = Number(new URL(s).searchParams.get('lon')); const c = lon < -50 ? 'mx' : lon < -10 ? 'is' : lon < 0 ? 'es' : 'it'; return J({ price: PRICE[c], source: [{ it: 'MIMIT', es: 'MITECO', mx: 'CNE', is: 'Gasvaktin' }[c], 'https://x.example', 'offen'], pending: false }); }
  if (s.includes('fuel_si')) return J({ results: [{ lat: 46.0581, lng: 14.5035, prices: { 95: 1.53, dizel: 1.657 } }] });
  return own(u, o);
};
"""
SHOW = """
const { showPlace } = await import('./js/app/place.js'); const [n, tags, p] = arguments[0];
showPlace({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: { name: n, osm_type: 'N', osm_id: 1, osm_key: Object.keys(tags)[0], osm_value: Object.values(tags)[0], _tags: { name: n, ...tags } } }); return 1;"""
IMGS = ['data:image/gif;base64,R0lGODlhAQABAIAAAAUEBAAAACwAAAAAAQABAAACAkQBADs=']


SVG = lambda w, h: 'data:image/svg+xml;base64,' + base64.b64encode(f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}"><rect width="100%" height="100%" fill="#b5651d"/></svg>'.encode()).decode()
SITE = [SVG(1200, 800), SVG(120, 90), 'data:image/png;base64,kaputt', SVG(1000, 1000)]


def main(b, imgs=IMGS, site=SITE, pdf=PDF, shot=lambda n: None, at=(9.93, 51.53)):
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    call = lambda code, *a: b.d.execute_async_script('const done = arguments[arguments.length - 1]; (async (...arguments_) => {' + code.replace('arguments[', 'arguments_[') + '})(...[...arguments].slice(0, -1)).then(done, (e) => done("FEHLER " + e.stack))', *a)
    text = lambda sel: b.js("return document.querySelector(arguments[0])?.innerText.replace(/\\s+/g, ' ').trim() ?? null", sel)
    call(FAKE.replace('PDFB64', repr(base64.b64encode(pdf).decode())).replace('IMG', repr(imgs), 1).replace('= IMG', '= ' + repr(imgs)).replace('SITE', repr(site)))
    b.js("localStorage.removeItem('wmap.regions'); document.querySelectorAll('dialog[open]').forEach((d) => { if (!d.querySelector('[data-view]')) d.remove(); })")
    V = '[data-view="place"] '
    # 1. Speisekarte
    call(SHOW, ['Gasthaus Löwen', {'amenity': 'restaurant', 'cuisine': 'regional', 'website': 'https://www.loewen.example', 'opening_hours': 'We-Mo 11:30-14:00,17:30-22:00'}, list(at)])
    b.wait("return document.querySelector('.menu-chip') && document.querySelector('.photo-row')", 10)
    ok('Speisekarte als Chip neben der Website', b.js("const c = document.querySelector('.poi-links .menu-chip'); return [c.textContent, c.nextElementSibling.textContent].join()").replace('menu_book', '').replace('language', '') == 'Speisekarte,Website')
    getattr(b, 'g', None) and b.g.wait_for_timeout(500)
    b.js("document.querySelectorAll('.photo-row img').forEach((x) => { x.loading = 'eager'; })")
    getattr(b, 'g', None) and b.g.wait_for_timeout(800)
    strip = b.js("const s = document.querySelector('.photo-strip'); return [s.querySelector('h3').textContent, s.querySelectorAll('button').length, s.querySelector('.photo-source').textContent, s.querySelector('img').referrerPolicy]")
    ok('Bilder des Lokals zuerst, Winziges und Kaputtes weg, Quelle dabei', strip == ['Bilder von der Website', 2, 'Bilder von loewen.example', 'origin'], strip)
    shot('ort-speisekarte')
    b.js("document.querySelectorAll('.photo-strip button')[1].click()")
    b.wait("return document.querySelector('.photo-view[open] figure')", 5)
    ok('Groß: nur die gezeigten, mit Verweis', b.js("return [document.querySelectorAll('.photo-view figure').length, document.querySelector('.photo-view figcaption a').href]") == [2, 'https://www.loewen.example/speisekarte'])
    getattr(b, 'g', None) and b.g.wait_for_timeout(500)
    shot('bilder-lokal')
    b.js("document.querySelector('dialog.confirm[open] .uD-bar-right').click()")
    b.js("document.querySelector('.menu-chip').click()")
    b.wait("return document.querySelector('.menu-panel[open] .menu-list')", 5)
    ok('Ganze Karte in der App, mit Quelle', b.js("return [document.querySelectorAll('.menu-view .menu-list li').length, document.querySelectorAll('.menu-view .menu-tabs .chip').length, document.querySelector('.menu-view .menu-source a').href]") == [8, 3, 'https://www.loewen.example/speisekarte'])
    shot('speisekarte')
    b.js("const i = document.querySelector('.menu-search'); i.value = 'vegetarisch'; i.dispatchEvent(new Event('input', { bubbles: true }))")
    ok('Von der Website: nicht experimentell', b.js("return !document.querySelector('.menu-view .menu-trial')"))
    ok('Suche in der Karte', b.js("return [...document.querySelectorAll('.menu-view li')].filter((x) => x.offsetHeight).map((x) => x.querySelector('strong').textContent)") == ['Waldpilzrisotto'])
    shot('speisekarte-suche')
    b.js("const i = document.querySelector('.menu-search'); i.value = 'sushi'; i.dispatchEvent(new Event('input', { bubbles: true }))")
    ok('Nichts gefunden', b.js("return !document.querySelector('.menu-none').hidden"))
    close = "document.querySelector('#menu-panel .uD-bar-group-left button, dialog.confirm[open] .uD-bar-right').click()"
    b.js(close)
    # 2. PDF
    b.js("window._menu = { kind: 'files', url: 'https://wirt.example/karte', photos: [], files: [{ type: 'pdf', url: 'https://wirt.example/karte.pdf', label: 'Abendkarte', get: 'file=x&sig=y' }] }")
    call(SHOW, ['Wirtshaus', {'amenity': 'restaurant', 'website': 'https://wirt.example'}, list(at)])
    b.wait("return document.querySelector('.menu-chip') && !document.querySelector('.menu-panel')", 10)
    b.js("document.querySelector('.menu-chip').click()")
    b.wait("const k = document.querySelector('.menu-view [data-kind=pages]'); if (k?.getAttribute('aria-pressed') === 'false') k.click(); return document.querySelectorAll('.menu-view canvas').length === 2", 20)
    b.js("return 1")
    ok('PDF: beide Seiten in der App', b.js("const c = [...document.querySelectorAll('.menu-view canvas')]; return c.length === 2 && c.every((x) => x.width > 300 && x.offsetWidth <= innerWidth)"), text('.menu-view'))
    import time
    time.sleep(1)
    getattr(b, 'g', None) and b.g.wait_for_timeout(1200)
    shot('speisekarte-pdf')
    b.js(close)
    b.js("window._nofile = true; document.querySelector('.menu-chip').click()")
    b.wait("return document.querySelector('.menu-view [data-pdf] a')", 20)
    ok('PDF nicht erreichbar: Knopf zum Öffnen', b.js("return document.querySelector('.menu-view [data-pdf] a')?.href") == 'https://wirt.example/karte.pdf')
    b.js(close)
    b.js("window._menu = { kind: 'none', photos: [] }")
    call(SHOW, ['Imbiss', {'amenity': 'fast_food', 'website': 'https://imbiss.example'}, list(at)])
    b.wait("return window._u.some((u) => u.includes('imbiss'))", 5)
    getattr(b, 'g', None) and b.g.wait_for_timeout(600)
    ok('Keine Karte gefunden: nichts zeigen', b.js("return !document.querySelector('.menu-chip')"))
    # 3. Fotos
    n = b.js("return window._u.length")
    call(SHOW, ['Lindenhof', {'tourism': 'viewpoint'}, list(at)])
    b.wait("return document.querySelectorAll('.photo-row button').length", 10)
    ok('Fotos: Karte, Winziges und Zeichnung fehlen', b.js("return document.querySelectorAll('.photo-row button').length") == 3)
    shot('ort-fotos')
    b.js("document.querySelectorAll('.photo-row button')[1].click()")
    b.wait("return document.querySelector('.photo-view[open] figure')", 5)
    f = text('.photo-view .slide:not([close])')
    ok('Groß mit Name und Lizenz', f and 'Gasse am Abend' in f and '© Erika Beispiel' in f and 'CC BY-SA 4.0' in f and 'Wikimedia Commons' in f, f)
    getattr(b, 'g', None) and b.g.wait_for_timeout(500)
    ok('Das angetippte Foto steht da', b.js("return [...document.querySelectorAll('.photo-view .slide')].findIndex((x) => !x.hasAttribute('close'))") == 1)
    ok('Slideshow passt ins Fenster', b.js("const r = document.querySelector('.photo-view').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1"))
    shot('foto-gross')
    b.js(close)
    b.js("window._u.length = 0")
    for tags in ({'shop': 'supermarket'}, {'highway': 'bus_stop'}, {'amenity': 'parking'}):
        call(SHOW, ['x', tags, list(at)])
        getattr(b, 'g', None) and b.g.wait_for_timeout(300)
    ok('Läden, Haltestellen, Parkplätze: keine Anfragen', b.js("return window._u.filter((u) => /commons|menu\\.php/.test(u)).length") == 0)
    # Bilder für Geschäfte und andere Orte
    b.js("window._u.length = 0; window._menu = { kind: 'none', photos: window._site }")
    call(SHOW, ['Buchladen', {'shop': 'books', 'website': 'www.buchladen.example'}, list(at)])
    b.wait("return document.querySelector('.photo-strip')", 8)
    ok('Geschäft: Bilder von der Website, keine Speisekarte', b.js("return [document.querySelector('.photo-source').textContent, !document.querySelector('.menu-chip'), window._u.find((u) => u.includes('menu.php'))?.split('?')[1]]") == ['Bilder von buchladen.example', True, 'site=www.buchladen.example&only=photos'])
    getattr(b, 'g', None) and b.g.wait_for_timeout(500)
    shot('laden-bilder')
    b.js("window._u.length = 0")
    for tags in ({'shop': 'supermarket', 'brand': 'Kette', 'website': 'https://www.kette.example/de/'}, {'amenity': 'doctors', 'website': 'https://praxis.example'}, {'amenity': 'school', 'website': 'https://schule.example'}):
        call(SHOW, ['x', tags, list(at)])
        getattr(b, 'g', None) and b.g.wait_for_timeout(300)
    ok('Startseite einer Kette, Arztpraxis, Schule: nicht gefragt', b.js("return window._u.filter((u) => /menu\\.php/.test(u)).length") == 0)
    # 4. Spritpreise
    for name, p, want in (('Italien', [12.49, 41.9], ['Super 95 1,869 €', 'Diesel 1,789 €', 'Stand', 'MIMIT']), ('Spanien', [-3.7, 40.4], ['Super E5 1,459 €', 'MITECO']), ('Mexiko', [-99.13, 19.43], ['Normal 23,50', 'Premium 26,40', 'CNE']),
                          ('Island', [-21.9, 64.1], ['232,1', '300,9', 'Gasvaktin']), ('Slowenien', [14.5034, 46.058], ['Super 95 1,530 €', 'Diesel 1,657 €', 'goriva.si'])):
        b.js("document.querySelectorAll('.fuel-prices').forEach((x) => x.remove())")
        call(SHOW, [f'Tankstelle {name}', {'amenity': 'fuel'}, p])
        b.wait("return document.querySelector('.fuel-prices')", 10)
        r = text('.fuel-prices')
        ok(f'Spritpreise {name}', r and all(w in r.replace('\u00a0', ' ') for w in want), r)
        shot(f'sprit-{name}')
    return bad


if __name__ == '__main__':
    with Browser(412, 915) as b:
        b.open('index.html', 3)
        bad = main(b)
        sys.exit(b.report() or bool(bad))
