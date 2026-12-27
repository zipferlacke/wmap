"""Ausführliche Neuigkeiten news/index.html: jede Version in jeder Sprache mit Bildern, Versionsleiste, Zurück-Pfeil,
fehlende Sprache; dazu der Verweis über der Kurzfassung in der App."""
import json
import sys
import time
from pathlib import Path
from common import Browser

ROOT = Path(__file__).resolve().parent.parent
LOG = [v['version'] for v in json.load(open(ROOT / 'appdata/messages.json', encoding='utf-8'))['changelog'] if v.get('news')]
LANGS = ['de', 'en', 'fr', 'da', 'nb', 'pl', 'sv']
READ = """const q = (s) => [...document.querySelectorAll(s)];
  q('main img').forEach((i) => { i.loading = 'eager'; });
  return { lang: document.documentElement.lang, h1: q('main h1').map((x) => x.textContent), h2: q('main h2').length, h3: q('main h3').length,
    fix: q('main li strong').map((x) => x.textContent), raw: /\\*\\*|###|!\\[/.test(document.querySelector('main').innerText),
    wide: document.documentElement.scrollWidth > innerWidth, time: !!document.querySelector('main time'), nav: q('nav a').map((x) => x.textContent), now: q('nav a[aria-current]').map((x) => x.textContent) }"""
BROKEN = "return [...document.querySelectorAll('main img')].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src)"


with Browser(412, 915, page=True) as b:
    def check(name, good, *seen):
        print(name, *seen, '→', 'ok' if good else 'FALSCH')
        if not good:
            b.errors.append(('news_page', name))

    for v in LOG:
        short = json.load(open(ROOT / f'news/{v}/short.json', encoding='utf-8'))
        for code in LANGS:
            b.open(f'news/index.html?v={v}&lang={code}', .4)
            d = b.js(READ)
            time.sleep(.4)
            bad = b.js(BROKEN)
            good = d['lang'] == code and d['h1'] == [f'WMap {v}'] and d['h3'] == len(short['new']) and d['nav'] == LOG and d['now'] == [v] \
                and d['fix'] == [f'Fix {i + 1}:' for i in range(len(short['fix']))] and d['time'] and not d['raw'] and not d['wide'] and not bad
            if not good or code == 'de':
                check(f'{v} {code}:', good, d if not good else f"{d['h3']} Neuerungen, {len(d['fix'])} Fixes", bad or '')
    b.open('news/index.html?lang=xx', .5)
    check('ohne Version die neueste:', b.js(READ)['h1'] == [f'WMap {LOG[0]}'])
    b.open('news/index.html?v=0.0.1&lang=de', .8)
    check('unbekannte Version:', b.js("return document.querySelector('main').innerText").startswith('Gerade nicht zu laden'))

    # Aus der App: Verweis steht vor den Neuerungen, der Pfeil führt zurück, auch nach einem Wechsel der Version
    b.open('dashboard.html', 1.5)
    b.js("document.querySelector('.dash-version').click()")
    time.sleep(2)
    d = b.js("""const s = document.querySelector('dialog.news[open] .news-release'), a = s.querySelector('.news-more');
      return { href: a.getAttribute('href'), first: !!(a.compareDocumentPosition(s.querySelector('h4')) & 4), fix: s.parentNode.querySelector('.news-fixes li').textContent }""")
    check('Verweis in der App:', d['href'] == f'./news/index.html?v={LOG[0]}&lang=de' and d['first'] and d['fix'].startswith('Fix 1: '), d)
    b.js("document.querySelector('dialog.news[open] .news-more').click()")
    time.sleep(1.5)
    b.js("document.querySelectorAll('nav a')[1].click()")
    time.sleep(1.5)
    there = b.js('return location.search')
    b.js("document.querySelector('.back').click()")
    time.sleep(1.5)
    back = b.js('return location.pathname')
    check('Zurück in die App:', f'v={LOG[1]}' in there and back.endswith('/dashboard.html'), there, back)
    sys.exit(b.report())
