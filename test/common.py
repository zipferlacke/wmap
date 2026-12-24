"""Gemeinsames für die Browser-Tests: Firefox ohne Fenster, JS-Fehler sammeln.

Adresse der App: $WMAP_URL, sonst der lokale Docker-Server.
Screenshots landen in test/out/ (nicht im Repository).
"""
import json
import os
import time
from pathlib import Path
from selenium import webdriver

BASE = os.environ.get('WMAP_URL', 'http://localhost:8080/web/wuefl_products/wmap/')
OUT = Path(__file__).resolve().parent / 'out'
OUT.mkdir(exist_ok=True)
CANCELLED = 'A ServiceWorker intercepted the request and encountered an unexpected error'


class Browser:
    """with Browser() as b: b.open('index.html'); b.js('return 1'); b.errors"""

    def __init__(self, width=1300, height=900, touch=False, page=False):
        o = webdriver.FirefoxOptions()
        o.add_argument('-headless')
        # Gerätesprache Deutsch: Firefox meldet sonst Englisch, und WMap startet beim ersten Mal in der Sprache des Geräts
        o.set_preference('intl.accept_languages', 'de-DE, de')
        if touch:
            o.set_preference('dom.w3c_touch_events.enabled', 1)   # Touch-Ereignisse wie am Handy
            o.set_preference('dom.w3c_touch_events.legacy_apis.enabled', True)   # ontouchstart in window – daran erkennt ECharts Touch
        o.enable_bidi = True
        self.d = webdriver.Firefox(options=o)
        self.errors = []
        self.page = page     # True: js() läuft in der Seite selbst (siehe js)
        self.d.script.add_javascript_error_handler(lambda e: self.errors.append((self.d.current_url, e.text)))
        self.d.set_window_size(width, height)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.d.quit()

    def open(self, path, wait=3):
        if not getattr(self, '_test_cookie', False):
            # Cookie vor der ersten echten Seite: der Server zählt alles aus den Tests getrennt (test:…, bEnd/api_stats.php)
            self.d.get(BASE + 'test-cookie')
            self.d.add_cookie({'name': 'wmap_test', 'value': '1', 'path': '/'})
            self._test_cookie = True
        self.d.get(BASE + path)
        time.sleep(wait)

    # Selenium führt Skripte in Firefox neben der Seite aus: eigene globale Variablen und ein eigenes Object. Objekte von
    # dort nimmt MapLibre nicht an, Variablen ohne window. sieht die Seite nicht. Als <script> eingefügt gilt beides.
    IN_PAGE = """const [code, args, done] = arguments, s = document.createElement('script');
      s.dataset.args = args;
      s.addEventListener('test-done', () => { const { result, error } = s.dataset; s.remove(); done([result ?? null, error ?? null]); });
      s.textContent = `{ const s = document.currentScript; (async () => (function () { ${code}\n}).apply(null, JSON.parse(s.dataset.args)))()
        .then((v) => { s.dataset.result = JSON.stringify(v ?? null); }, (e) => { s.dataset.error = String(e) + ' ' + (e?.stack ?? ''); })
        .finally(() => s.dispatchEvent(new Event('test-done'))); }`;
      document.head.append(s);"""

    def js(self, code, *args):
        if not self.page:
            return self.d.execute_script(code, *args)
        result, error = self.d.execute_async_script(self.IN_PAGE, code, json.dumps(args))
        if error:
            raise RuntimeError(error)
        return json.loads(result) if result else None

    def wait(self, code, seconds=60):
        """Wartet, bis der JS-Ausdruck (mit return) etwas Wahres liefert."""
        for _ in range(seconds * 2):
            v = self.js(code)
            if v:
                return v
            time.sleep(.5)
        return None

    def long_press(self, selector, seconds=0.7):
        """Lange auf ein Element drücken (Maus halten) – etwa eine Zeile in Meine Touren auswählen"""
        from selenium.webdriver.common.action_chains import ActionChains
        el = self.css(selector)
        self.d.execute_script('arguments[0].scrollIntoView({block: "center"})', el)
        ActionChains(self.d).click_and_hold(el).pause(seconds).release().perform()
        time.sleep(.4)

    def css(self, selector):
        return self.d.find_element('css selector', selector)

    def shot(self, name):
        self.d.save_screenshot(str(OUT / f'{name}.png'))

    def theme(self, mode):
        """'light' | 'dark' – gilt ab dem nächsten Laden"""
        self.js(f"localStorage.setItem('wmap.theme', '{mode}')")

    def report(self):
        # Firefox meldet abgebrochene Abrufe, die über den Service Worker liefen (Seite gewechselt,
        # Karte weiterbewegt), als „… encountered an unexpected error“ – das ist kein Fehler der
        # Seite. Solche Zeilen stehen als Hinweis im Log, lassen den Test aber nicht scheitern.
        cancelled = [e for e in self.errors if CANCELLED in e[1]]
        errors = [e for e in self.errors if CANCELLED not in e[1]]
        for url, text in cancelled:
            print('HINWEIS (abgebrochener Abruf)', url, text)
        if errors:
            for url, text in errors:
                print('FEHLER', url, text)
            return 1
        print('keine JS-Fehler')
        return 0
