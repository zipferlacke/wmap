"""Ausführliche Neuigkeiten news/index.html: jede Version in jeder Sprache mit Bildern, Versionsleiste, Zurück-Pfeil,
fehlende Sprache; dazu der Verweis über der Kurzfassung in der App."""
import json
import sys
import time
from concurrent.futures import ThreadPoolExecutor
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


def check(b, name, good, *seen):
    print(name, *seen, '→', 'ok' if good else 'FALSCH', flush=True)
    if not good:
        b.errors.append(('news_page', name))


def versions(some):
    """Diese Versionen in allen Sprachen, in einem eigenen Browser → Fehler"""
    with Browser(412, 915, page=True) as b:
        for v in some:
            short = json.load(open(ROOT / f'news/{v}/short.json', encoding='utf-8'))
            for code in LANGS:
                b.open(f'news/index.html?v={v}&lang={code}', .3)
                d = b.js(READ)
                for _ in range(50):          # Bilder laden lassen, höchstens 10 s
                    bad = b.js(BROKEN)
                    if not bad:
                        break
                    time.sleep(.2)
                good = d['lang'] == code and d['h1'] == [f'WMap {v}'] and d['h3'] == len(short['new']) and d['nav'] == LOG and d['now'] == [v] \
                    and d['fix'] == [f'Fix {i + 1}:' for i in range(len(short['fix']))] and d['time'] and not d['raw'] and not d['wide'] and not bad
                if not good or code == 'de':
                    check(b, f'{v} {code}:', good, d if not good else f"{d['h3']} Neuerungen, {len(d['fix'])} Fixes", bad or '')
        return b.errors


def rest():
    """Übersicht am Rand, unbekannte Version, Weg aus der App und zurück → Fehler"""
    with Browser(412, 915, page=True) as b:
        b.open('news/index.html?lang=xx', .5)
        check(b, 'ohne Version die neueste:', b.js(READ)['h1'] == [f'WMap {LOG[0]}'])
        b.open('news/index.html?v=0.0.1&lang=de', .8)
        check(b, 'unbekannte Version:', b.js("return document.querySelector('main').innerText").startswith('Der ausführliche Text zu dieser Version fehlt auf dem Server'))

        # Breites Fenster: links der Inhalt, springt ohne neuen Eintrag im Verlauf; am Handy ist er nicht da
        narrow = b.js("return getComputedStyle(document.querySelector('aside')).display")
        b.d.set_window_size(1300, 850)
        b.open('news/index.html?v=3.2.1&lang=de', 1)
        short = json.load(open(ROOT / 'news/3.2.1/short.json', encoding='utf-8'))
        d = b.js("""const a = document.querySelector('aside').getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect();
          return { left: a.width > 150 && a.left < 5 && a.right <= m.left && Math.abs((m.left + m.right) / 2 - document.documentElement.clientWidth / 2) < 2, links: [...document.querySelectorAll('aside a')].map((x) => x.textContent), n: history.length }""")
        want = [x['title']['de'] for x in short['new']] + [f"Fix {i}: {x['de']}" for i, x in enumerate(short['fix'], 1)]
        b.js("document.querySelectorAll('aside a')[3].click()")
        time.sleep(1.5)
        e = b.js("return { top: Math.round(document.querySelector('#neu-4').getBoundingClientRect().top), now: document.querySelector('aside a[aria-current]')?.textContent, hash: location.hash, n: history.length, side: document.querySelector('aside').getBoundingClientRect().top }")
        check(b, 'Inhalt links im breiten Fenster:', narrow == 'none' and d['left'] and d['links'] == want and 40 < e['top'] < 120 and e['now'] == want[3] and e['hash'] == '#neu-4' and e['n'] == d['n'] and e['side'] >= 40, d, e)
        b.shot('news-page-breit')
        b.d.set_window_size(412, 915)

        # Aus der App: Verweis steht vor den Neuerungen, der Pfeil führt zurück, auch nach einem Wechsel der Version
        b.open('dashboard.html', 1.5)
        b.js("document.querySelector('.dash-version').click()")
        time.sleep(2)
        d = b.js("""const s = document.querySelector('dialog.news[open] .news-release'), a = s.querySelector('.news-more');
          return { href: a.getAttribute('href'), first: !!(a.compareDocumentPosition(s.querySelector('h4')) & 4), fix: s.parentNode.querySelector('.news-fixes li').textContent }""")
        check(b, 'Verweis in der App:', d['href'] == f'./news/index.html?v={LOG[0]}&lang=de' and d['first'] and d['fix'].startswith('Fix 1: '), d)
        b.js("document.querySelector('dialog.news[open] .news-more').click()")
        time.sleep(1.5)
        b.js("document.querySelectorAll('nav a')[1].click()")
        time.sleep(1.5)
        there = b.js('return location.search')
        b.js("document.querySelector('.back').click()")
        time.sleep(1.5)
        back = b.js('return location.pathname')
        check(b, 'Zurück in die App:', f'v={LOG[1]}' in there and back.endswith('/dashboard.html'), there, back)
        return b.errors


with ThreadPoolExecutor(3) as pool:
    jobs = [pool.submit(versions, LOG[0::2]), pool.submit(versions, LOG[1::2]), pool.submit(rest)]
    errors = [e for job in jobs for e in job.result()]
for e in errors:
    print('FEHLER', *e)
if not errors:
    print('keine JS-Fehler')
sys.exit(bool(errors))
