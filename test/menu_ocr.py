"""Speisekarte, deren Text nur als Bild vorliegt (app/menu-ocr.js, app/menu-layout.js): WMap liest beim Öffnen eine gezeichnete Karte
mit Überschriften, Raster und Zeilen; der Dialog ist am Rechner groß, das Ergebnis bleibt gemerkt. Mit --echt das Pizza-Haus
Wöllmarshausen über das Netz, mit --handy in Handybreite."""
import json
import sys
import time
from common import Browser
from menu_pdf import FAKE, F, SHOW, ok, bad, start
WIDE = '--handy' not in sys.argv
SIZE = (1900, 1100) if WIDE else (412, 900)
READ = """return Object.fromEntries([...document.querySelectorAll('.menu-read section')].map((s) => [s.querySelector('h3')?.textContent ?? '', [...s.querySelectorAll('li')].map((l) => [l.querySelector('strong').textContent, l.querySelector('small')?.textContent ?? '', l.querySelector('span')?.textContent ?? ''])]))"""
# Karte im Browser malen und als JPEG in eine PDF stecken: kein Text darin
CARD = """const done = arguments[0], c = document.createElement('canvas'); c.width = 1700; c.height = 1500; const x = c.getContext('2d');
x.fillStyle = '#222'; x.fillRect(0, 0, 1700, 1500); x.fillStyle = '#fff'; const put = (px, s, a, b, bold) => { x.font = `${bold ? 'bold ' : ''}${px}px sans-serif`; x.fillText(s, a, b); };
put(80, 'Pizza', 60, 120, 1); [['1. Margherita', 'Tomaten, Basilikum', '8.50', '14.50'], ['2. Funghi', 'frische Champignons', '9.50', '15.50'], ['3. Tonno', 'Thunfisch, Zwiebeln', '9.90', '16.90']].forEach(([n, d, p, q], i) => { const l = 60 + i * 540; put(34, n, l, 260, 1); put(24, d, l, 300); put(36, p, l, 390); put(36, q, l + 150, 390); });
put(80, 'Salate', 60, 580, 1); [['Bauernsalat', 'mit Gurken und Oliven', '7.90'], ['Gemischter Salat', 'mit Tomaten', '6.40'], ['Thunfischsalat', 'mit Zwiebeln', '8.40']].forEach(([n, d, p], i) => { put(34, n, 60, 690 + i * 130, 1); put(24, d, 60, 728 + i * 130); put(36, p, 700, 690 + i * 130); });
c.toBlob(async (b) => { const jpg = new Uint8Array(await b.arrayBuffer()), enc = new TextEncoder(), parts = [enc.encode(`%PDF-1.4\\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 850 750]/Contents 4 0 R/Resources<</XObject<</I 5 0 R>>>>>>endobj\\n4 0 obj<</Length 29>>stream\\nq 850 0 0 750 0 0 cm /I Do Q \\nendstream endobj\\n5 0 obj<</Type/XObject/Subtype/Image/Width 1700/Height 1500/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\\n`), jpg, enc.encode('\\nendstream endobj\\ntrailer<</Root 1 0 R>>')];
window._pdf.a = new Uint8Array(await new Blob(parts).arrayBuffer()); done(true); }, 'image/jpeg', 0.95);"""
WANT = {'Pizza': [['Margherita', 'Tomaten, Basilikum', '8,50 / 14,50 €'], ['Funghi', 'Frische Champignons', '9,50 / 15,50 €'], ['Tonno', 'Thunfisch, Zwiebeln', '9,90 / 16,90 €']],
        'Salate': [['Bauernsalat', 'mit Gurken und Oliven', '7,90 €'], ['Gemischter Salat', 'mit Tomaten', '6,40 €'], ['Thunfischsalat', 'mit Zwiebeln', '8,40 €']]}


def read(b, most):
    b.js("document.querySelector('.menu-chip').click()")
    ok('Erkennung beginnt von selbst, mit Fortschritt', b.wait("return !!document.querySelector('.menu-view .menu-read progress, .menu-view .menu-read li')", 40))
    began = time.time()
    b.shot('ocr_vorher')
    b.wait("return !!document.querySelector('.menu-view .menu-read li')", most)
    print('Erkennung', round(time.time() - began, 1), 's')
    time.sleep(.5); b.shot('ocr_gelesen')
    r = b.js("const d = document.querySelector('.menu-view').getBoundingClientRect(); return [...document.querySelectorAll('.menu-read li > span')].filter((x) => x.getBoundingClientRect().right > d.right).length")
    ok('Preise im Bild, nichts ragt hinaus', r == 0, r)
    return b.js(READ)


with Browser(*SIZE, page=True) as b:
    start(b)
    if '--echt' in sys.argv:
        b.js(SHOW, 'Pizza-Haus & mehr', 'Wöllmarshausen', [10.0885, 51.4883], 'http://pizzahaus-und-mehr.de/')
        b.wait("return !!document.querySelector('.menu-chip')", 20)
        r = read(b, 170)
        flat = {n: p for s in (r or {}).values() for n, _, p in s}
        print(json.dumps(r, ensure_ascii=False, indent=0)[:9000] if '-v' in sys.argv else {k: len(v) for k, v in (r or {}).items()})
        want = {'Margherita': '10,30 / 19,40 / 30,90 €', 'BBQ-Pizza': '13,10 / 26,40 / 36,90 €', 'Cheeseburger': '12,70 €', 'Sportsalat': '7,40 / 12,40 €', 'mit Käse': '9,50 €', 'Pommes Frites': '4,90 / 6,90 €'}
        ok('Echt: über 80 Gerichte, Stichproben mit richtigem Preis', len(flat) > 80 and all(flat.get(k) == v for k, v in want.items()), {k: flat.get(k) for k in want})
        sys.exit(bool(bad))
    b.js(FAKE, {}, {'kind': 'files', 'url': 'https://wirt.example/', 'photos': [], 'files': [F('a', 'Speisekarte', 9e5, '2026-11-14')]})
    b.d.execute_async_script(CARD)
    b.js(SHOW, 'Bildkarte', 'x')
    b.wait("return !!document.querySelector('.menu-chip')", 8)
    r = read(b, 60)
    ok('Raster, Zeilen, Überschriften, Preise', r == WANT, r)
    w = b.js("const r = document.querySelector('dialog.menu-panel').getBoundingClientRect(); return [r.width / innerWidth, document.querySelector('dialog.menu-panel').scrollWidth <= innerWidth]")
    ok('Leiste: Handy ganz breit, Rechner daneben die Karte', (.25 < w[0] < .8 if WIDE else w[0] > .95) and w[1], w)
    b.js("document.querySelector('#menu-panel .uD-bar-group-left button').click(); setTimeout(() => document.querySelector('.menu-chip').click(), 500)")
    ok('Beim zweiten Mal gleich da', b.wait("return !!document.querySelector('.menu-panel[open] .menu-read li') && !document.querySelector('.menu-view progress')", 10))
sys.exit(bool(bad))
