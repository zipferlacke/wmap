"""Geplante Tour und Planer (pages/wege.js, pages/tour.js, ui/start-tour.js, ui/tour-pick.js, ui/ways.js), Dienste nachgestellt.
1. Übersicht der Tour: vier Zahlen, Untergrund im Diagramm und als Linienfarbe, Wegtypen, „Unterwegs als“ ändert nur die Dauer, vier Knöpfe und „Mehr“.
2. Starten: andere Art, wie geplant oder neu berechnet, aufzeichnen; mit Android Auto verbunden „Ans Auto“ als fünfter Knopf, im Dialog, bis wann es hell ist.
3. Planer: leere Tour fragt, womit man anfängt; Tour auswählen (suchen, Hintergrund, bearbeiten); Hintergrund aus- und einblenden, entfernen; ← und ✕."""
import sys
import time
from common import Browser

MOCK = r"""
const own = window.fetch, json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
window.fetch = async (u, o) => {
  const url = String(u?.url ?? u);
  if (/height/.test(url)) return json({ range_height: Array.from({ length: 200 }, (_, i) => [i * 40, 200 + 80 * Math.sin(i / 20)]) });
  if (/trace_attributes/.test(url)) return json({ edges: [{ length: 6, surface: 'gravel', use: 'track' }, { length: 2, surface: 'paved_smooth', use: 'road', road_class: 'residential' }] });
  if (/valhalla/.test(url)) return new Response('{}', { status: 400 });
  return own(u, o);
};
"""
MAKE = """
const { tours, shapeOf } = await import('./js/data/store.js'), { tracks, buildTrack } = await import('./js/data/tracks.js');
for (const t of await tracks.all()) await tracks.removeQuiet(t.id);
for (const k of ['wmap.tours', 'wmap.planColor', 'wmap.startRecord']) localStorage.removeItem(k);
const line = Array.from({ length: 120 }, (_, i) => [9.9 + i * 0.001, 51.53 + 0.01 * Math.sin(i / 20)]);
tours.save({ id: 'a1', name: 'Waldrunde', profile: 'hike', fixed: true, points: [line[0], line[60], line[119]], shape: shapeOf(line), stats: { length: 8000, time: 9000, ascent: 160, descent: 150 } });
tours.save({ id: 'a2', name: 'Seerunde', profile: 'tour', points: [line[0], line[119]], shape: shapeOf(line.map(([x, y]) => [x, y + 0.02])), stats: { length: 8000, time: 1800, ascent: 90, descent: 90 } });
await tracks.putQuiet({ ...buildTrack(line.map((p, i) => [...p, Date.now() - 9e7 + i * 60000]), { kind: 'rec', profile: 'foot', name: 'Gestern', keepAll: true }), id: 'r1' });
return 1;"""
call = lambda b, code: b.d.execute_async_script('const done = arguments[arguments.length - 1]; (async () => {' + code + '})().then(done, (e) => done("FEHLER " + e))')
CAR = "window.WMapAndroid = { carConnected: () => true, carSend: (j) => { window.__car = j; return 'sent'; } }"

with Browser(412, 915, page=True) as b:
    bad = []
    def ok(name, c, more=''):
        print('ok    ' if c else 'FALSCH', name, more if not c else '')
        if not c: bad.append(name)
    click = lambda sel, wait=.4: (b.js("document.querySelector(arguments[0]).click()", sel), time.sleep(wait))
    text = lambda sel: b.js("return document.querySelector(arguments[0])?.textContent.replace(/\\s+/g, ' ').trim() ?? null", sel)
    b.d.script.add_preload_script('() => {' + MOCK + CAR + '}')
    b.open('wege.html', 3)
    call(b, MAKE)
    # ── 1. Übersicht ──
    b.open('wege.html?tour=a1', 4)
    b.wait("return document.querySelector('.ways-legend')", 10)
    ok('vier Zahlen', b.js("return [...document.querySelectorAll('.plan-tiles small')].map((x) => x.textContent)") == ['Strecke', 'Dauer ca.', 'Anstieg', 'Abstieg'] and '160 m' in text('.plan-tiles'), text('.plan-tiles'))
    ok('Wegtypen und Untergrund in Prozent', 'Feldweg 75 %' in text('.tour-ways') and 'Schotter 75 %' in text('.tour-ways'), text('.tour-ways'))
    grad = lambda: b.js("return JSON.stringify(window.__wmap.map.getPaintProperty('weg-sel', 'line-gradient') ?? null)")
    slope = grad()
    click('[data-plan-color=surface]')
    ok('Linie nach Untergrund gefärbt, Legende nennt ihn', '#e0a92e' in grad() and grad() != slope and 'Schotter' in text('.plan-color'), grad()[:200])
    click('[data-plan-color=plain]')
    ok('einfarbig', grad() == 'null')
    hike = text('.plan-tiles div:nth-child(2) strong')
    b.js("const s = document.querySelector('[data-plan-as]'); s.value = 'tour'; s.dispatchEvent(new Event('change', { bubbles: true }))")
    ok('Unterwegs als Tourenrad: kürzere Dauer, die Planung bleibt', text('.plan-tiles div:nth-child(2) strong') == '30 min' != hike and 'Wandern' in text('.plan-as') and b.js("return JSON.parse(localStorage.getItem('wmap.tours'))[0].profile") == 'hike', [hike, text('.plan-tiles')])
    ok('Knöpfe: vier und das Auto, der Rest unter „Mehr“', b.js("return [document.querySelectorAll('.weg-actions > .button').length, [...document.querySelectorAll('.weg-more [data-do]')].map((x) => x.dataset.do).join(' ')]") == [5, 'publish gpx copy text delete'])
    ok('fünf Knöpfe, keiner abgeschnitten', b.js("return [...document.querySelectorAll('.weg-actions > .button')].every((x) => x.scrollWidth <= x.clientWidth + 1)"))
    click('[data-do=car]', .6)
    ok('Ans Auto: der Startpunkt der Wanderung', '"type":"place"' in (b.js('return window.__car') or '') and 'Waldrunde' in b.js('return window.__car'), b.js('return window.__car'))
    # ── 2. Starten ──
    click('[data-do=start]', .6)
    ok('Start-Dialog kennt die gewählte Art, fragt nach der Strecke', b.js("return document.querySelector('.tour-go [data-as=tour]').getAttribute('aria-pressed') === 'true' && !document.querySelector('.go-way').hidden"))
    ok('Tageslicht steht beim Starten', not b.js("return document.querySelector('.tour-go .tour-light').hidden") and len(text('.tour-go .tour-light')) > 15, text('.tour-go .tour-light'))
    click('.tour-go [data-as=drive]')
    ok('im Auto kein Hinweis', b.js("return document.querySelector('.tour-go .tour-light').hidden"))
    click('.tour-go [data-as=walk]')
    ok('gleiche Wege: keine Frage nach der Strecke', b.js("return document.querySelector('.go-way').hidden"))
    ok('im Dialog kein Auto-Knopf', b.js("return !document.querySelector('.go-car')"))
    click('.tour-go [data-as=tour]')
    b.js("document.querySelector('.go-way [value=new]').click()")
    click('.tour-go .primary', 2)
    q = b.js('return location.search')
    ok('Los: Karte bekommt Art, Strecke und Aufzeichnung', all(x in q for x in ('tour=a1', 'as=tour', 'way=new', 'rec=1')), q)
    # ── 3. Planer ──
    b.open('tour.html', 4)
    ok('Planer ohne Tageslicht', b.js("return !document.querySelector('.tour-light')"))
    b.js("const s = document.querySelector('.tour-profiles'); s.value = 'mtb'; s.dispatchEvent(new Event('change', { bubbles: true }))")
    ok('Mountainbike: Fahrrad, im Auswahlfeld', b.js("const m = document.querySelector('.tour-profile-pick .msr'); return m.textContent === 'directions_bike' && m.dataset.mark === 'landscape' && getComputedStyle(m).position === 'absolute'"))
    b.js("const s = document.querySelector('.tour-profiles'); s.value = 'hike'; s.dispatchEvent(new Event('change', { bubbles: true }))")
    ok('leere Tour fragt, womit', b.js("return !document.querySelector('.tour-begin').hidden && getComputedStyle(document.querySelector('.tour-stats')).display === 'none'"))
    click('[data-begin=pick]', .8)
    rows = lambda: b.js("return [...document.querySelectorAll('.pick-row strong')].map((x) => x.textContent)")
    ok('Auswahl: eigene Touren', sorted(rows()) == ['Seerunde', 'Waldrunde'], rows())
    b.js("const q = document.querySelector('.tour-pick [name=q]'); q.value = 'see'; q.dispatchEvent(new Event('input', { bubbles: true }))")
    time.sleep(.4)
    ok('Suche', rows() == ['Seerunde'], rows())
    click('.pick-row')
    b.js("const q = document.querySelector('.tour-pick [name=q]'); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true }))")
    time.sleep(.3)
    b.js("[...document.querySelectorAll('.pick-row')].find((x) => /Waldrunde/.test(x.textContent)).querySelector('.edit').click()")
    click('[data-pick-tab=track]')
    chosen = lambda: b.js("return [...document.querySelectorAll('.pick-chosen .chip')].map((x) => (x.classList.contains('edit') ? 'edit ' : 'bg ') + x.childNodes[1].textContent.trim())")
    click('.pick-row .edit')
    ok('nur eine zum Bearbeiten, aus einem anderen Reiter ersetzt sie', chosen() == ['edit Gestern', 'bg Seerunde'], chosen())
    click('.pick-row .background')
    ok('dieselbe ist entweder Hintergrund oder Strecke', chosen() == ['bg Seerunde', 'bg Gestern'], chosen())
    click('[data-pick-tab=tour]')
    b.js("[...document.querySelectorAll('.pick-row')].find((x) => /Waldrunde/.test(x.textContent)).querySelector('.edit').click()")
    ok('drei Touren aus zwei Reitern zugleich', chosen() == ['edit Waldrunde', 'bg Seerunde', 'bg Gestern'], chosen())
    ok('Schalter ganz im Bild', b.js("return Math.max(...[...document.querySelectorAll('.pick-toggle')].map((x) => x.getBoundingClientRect().right)) <= innerWidth - 8"))
    b.shot('tour-auswahl')
    click('.tour-pick .dialog_submit', 2)
    shown = lambda: b.js("const d = window.__wmap.map.getSource('backgrounds').serialize().data; return new Set(d.features.map((f) => f.properties.g)).size")
    ok('eine ist die Strecke, zwei liegen im Hintergrund', 'km' in text('.st-length') and b.js("return document.querySelector('#tour-name').value") == 'Waldrunde' and text('#bg-open b') == '2' and shown() == 2, [text('.st-length'), text('#bg-open b'), shown()])
    ok('schmale Zeile im Blatt statt Kasten', b.js("return document.querySelector('.tour-original').offsetHeight") < 45 and b.js("return document.querySelectorAll('.tour-original [data-bg=menu]').length") == 2)
    click('.tour-original [data-bg=menu]')
    b.shot('tour-hintergrund-chip')
    click('#tour-bg-one [data-bg=eye]')
    ok('am Chip ausgeblendet', shown() == 1 and b.js("return document.querySelectorAll('.tour-original .off').length") == 1, shown())
    click('#bg-open')
    b.shot('tour-hintergrund-karte')
    ok('Liste am Knopf auf der Karte, ganz im Bild', b.js("const p = document.querySelector('#tour-bg'), r = p.getBoundingClientRect(); return p.matches(':popover-open') && r.right <= innerWidth && r.top >= document.querySelector('.tour-mapbar').getBoundingClientRect().bottom && p.scrollWidth <= p.clientWidth"))
    click('#tour-bg [data-bg=all]')
    ok('alle ausgeblendet', shown() == 0, shown())
    click('#tour-bg [data-bg=all]')
    ok('alle eingeblendet', shown() == 2, shown())
    click('#tour-bg [data-bg=remove]')
    ok('entfernt', text('#bg-open b') == '1' and b.js("return document.querySelectorAll('#tour-bg li').length") == 1)
    click('#tour-bg [data-bg=take]', 1.5)
    ok('als Strecke übernommen, mit Zahlen', 'km' in text('.st-length') and b.js("return document.querySelectorAll('.wp-marker').length") > 2, text('.st-length'))
    click('#more-open')
    ok('„Mehr“ auf der Karte', b.js("return document.querySelector('#tour-more').matches(':popover-open')"))
    click('#clear')
    ok('alle Punkte gelöscht, Hintergrund bleibt', text('.st-length') == '–' and text('#bg-open b') == '1')
    click('#undo', 1)
    ok('Rückgängig', 'km' in text('.st-length'), text('.st-length'))
    click('#redo', 1)
    ok('Wiederholen: wieder leer', text('.st-length') == '–' and b.js("return document.querySelector('#redo').disabled"))
    click('#undo', 1)
    ok('kein Dauertext, dafür (i)', b.js("return document.querySelector('.tour-status').hidden && !document.querySelector('.fixed-info').hidden"))
    click('.fixed-info')
    ok('(i) erklärt den Originalverlauf', b.js("const p = document.querySelector('#fixed-info'), r = p.getBoundingClientRect(); return p.matches(':popover-open') && r.right <= innerWidth && r.bottom <= innerHeight && p.innerText.length > 60"))
    click('.fixed-info')
    ok('✕ statt „Fertig“', b.js("return !document.querySelector('.tour-done') && /close/.test(document.querySelector('.uD-bar-right').textContent)"))
    click('[data-back]', 3)
    ok('←: gespeichert, Übersicht der neuen Tour', b.js("return location.pathname.endsWith('wege.html') && /[?]tour=/.test(location.search)"), b.js('return location.href'))
    call(b, "const { tracks } = await import('./js/data/tracks.js'); await tracks.removeQuiet('r1'); localStorage.removeItem('wmap.tours'); return 1;")
    sys.exit(b.report() or bool(bad))
