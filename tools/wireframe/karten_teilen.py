"""Vorschlag: eigene Karte anlegen, teilen und auf Webseiten einbinden.

    python3 tools/wireframe/karten_teilen.py [Ordner]
"""
import sys
from pathlib import Path
from wireframe import *

ziel = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
LILA = '#7048e8'
kopf2 = lambda t, z='arrow_back': f'<div class=kopf>{symbol(z)}<h1>{t}</h1></div>'
WO = [(70, 95, 'checkroom', ORANGE), (150, 70, 'toys', GRUEN), (215, 120, 'menu_book', BLAU), (110, 165, 'restaurant', ROT), (260, 185, 'wc', GRAU), (185, 205, 'local_parking', BLAU)]
punkte = ''.join(f'<g transform="translate({x},{y})"><circle r="12" fill="{f}" stroke="#fff" stroke-width="2.5"/><text y="5" text-anchor="middle" font-size="14" fill="#fff" font-family="MS">{z}</text></g>' for x, y, z, f in WO)
grund = karte(290, punkte)
eintrag = lambda z, f, n, u: f'<div class=row style="gap:9px;padding:7px 0;border-top:1px solid #eceef0"><span style="width:28px;height:28px;flex:none;border-radius:50%;display:grid;place-items:center;color:#fff;background:{f}">{symbol(z)}</span><div style="flex:1;line-height:1.3"><b style="font-weight:600">{n}</b><br><small>{u}</small></div>{symbol("chevron_right")}</div>'
STAENDE = eintrag('checkroom', ORANGE, 'Stand 1 · Familie Becker', 'Kleidung, Schuhe') + eintrag('toys', GRUEN, 'Stand 2 · Kita', 'Spielzeug, Kuchen') + eintrag('menu_book', BLAU, 'Stand 3 · Bücherei', 'Bücher ab 50 Cent')
weg = lambda z, t, u: f'<div class=row style="gap:11px;padding:10px 0;border-top:1px solid #eceef0;align-items:flex-start"><span style="color:{BLAU}">{symbol(z)}</span><div style="flex:1;line-height:1.4"><b>{t}</b><br><small>{u}</small></div>{symbol("chevron_right")}</div>'
feld = lambda n, w, h=0: f'<p class=mu style="margin:8px 0 3px">{n}</p><div style="background:#f0f2f4;border-radius:10px;padding:8px 11px;line-height:1.45;min-height:{h}px">{w}</div>'
verweis = lambda x: f'<span style="color:{BLAU};text-decoration:underline">{x}</span>'
schalter = lambda n, an=True: f'<div class=row style="padding:7px 0;border-top:1px solid #eceef0"><span style="flex:1">{n}</span><span style="width:34px;height:20px;border-radius:99px;background:{BLAU if an else "#c5c9ce"};padding:2px;display:flex;justify-content:{"flex-end" if an else "flex-start"}"><i style="width:16px;height:16px;border-radius:50%;background:#fff"></i></span></div>'
rund = lambda f, an=False: f'<i style="width:22px;height:22px;border-radius:50%;background:{f};{"outline:2px solid #1a73e8;outline-offset:2px" if an else ""}"></i>'
knopf = lambda z, t: f'<div class=row style="justify-content:center;gap:6px;background:{BLAU};color:#fff;border-radius:99px;padding:9px;margin:10px 0 4px;font-weight:600">{symbol(z)} {t}</div>'
webseite = lambda titel, inhalt: f'<div class=row style="margin:-4px 0 10px;justify-content:space-between"><b style="font-family:Georgia,serif;font-size:19px">{titel}</b>{symbol("menu")}</div>{inhalt}'


def einbau(unten):
    """Karte mitten in einer fremden Webseite"""
    return f'''<div style="position:relative;height:330px;border-radius:12px;overflow:hidden;border:1px solid #d5d9de;margin:0 0 10px"><div style="position:absolute;inset:0;background:#e9f0e4">{karte(330, punkt_da)[1].split('<div class=karten')[0]}</div>
  <div style="position:absolute;inset:8px 8px auto 8px;display:flex;gap:6px"><span style="flex:1;background:#fff;border-radius:99px;padding:8px 12px;color:#777;box-shadow:0 1px 5px #0003">{symbol("search")} Ort oder Adresse suchen</span></div>{unten}</div>'''


punkt_da = f'<g transform="translate(150,175)"><circle r="15" fill="{ROT}" stroke="#fff" stroke-width="3"/><text y="6" text-anchor="middle" font-size="17" fill="#fff" font-family="MS">restaurant</text></g>'
ort = f'''<div style="position:absolute;inset:auto 8px 8px 8px;background:#fff;border-radius:12px;padding:9px 11px;box-shadow:0 1px 6px #0003"><div class=row><div style="flex:1;line-height:1.3"><b>Gasthaus Linde</b><br><small>Dorfstraße 4</small></div><span style="background:{BLAU};color:#fff;border-radius:99px;padding:6px 13px;font-weight:600">{symbol("directions")} Route</span></div><small style="display:block;margin-top:5px">© OpenStreetMap · {verweis("In WMap öffnen")}</small></div>'''
code = lambda x: f'<pre style="background:#1c1f24;color:#dfe6ee;border-radius:10px;padding:10px;font:10.5px/1.55 ui-monospace,monospace;white-space:pre-wrap;margin:8px 0">{x}</pre>'

def mini(knoepfe):
    leisten = ''.join(f'<span style="width:32px;height:32px;border-radius:9px;background:{"#d7e5fc" if z == "landscape" else "#fff"};display:grid;place-items:center;box-shadow:0 1px 5px #0003">{symbol(z)}</span>' for z in ('satellite_alt', 'apartment', 'landscape')) if knoepfe else ''
    pkt = ''.join(f'<circle cx="{x}" cy="{y}" r="8" fill="{f}" stroke="#fff" stroke-width="2"/>' for x, y, f in ((80, 70, BLAU), (150, 130, ROT), (230, 90, BLAU), (120, 190, ORANGE)))
    return f'<div style="position:relative;height:225px;border-radius:12px;overflow:hidden;border:1px solid #d5d9de;margin:0 0 14px"><div style="position:absolute;inset:0;background:#e9f0e4">{karte(230, pkt)[1].split("<div class=karten")[0]}</div><div style="position:absolute;right:8px;top:8px;display:grid;gap:6px">{leisten}</div></div>'


ALLE = {'Zuletzt': ('toys', 'storefront', 'checkroom', 'menu_book', 'restaurant', 'wc'),
        'Essen und Trinken': ('bakery_dining', 'local_cafe', 'local_bar', 'icecream', 'local_pizza', 'cake', 'liquor', 'ramen_dining', 'lunch_dining', 'egg', 'set_meal', 'brunch_dining'),
        'Natur': ('forest', 'park', 'water_drop', 'landscape', 'pets', 'local_florist', 'grass', 'waves', 'hive', 'agriculture', 'terrain', 'volcano'),
        'Unterwegs': ('directions_bike', 'directions_car', 'train', 'local_parking', 'ev_station', 'hiking', 'tram', 'sailing', 'airport_shuttle', 'kayaking', 'downhill_skiing', 'flight'),
        'Freizeit': ('music_note', 'sports_soccer', 'theater_comedy', 'museum', 'pool', 'casino', 'celebration', 'palette', 'camera_alt', 'fitness_center', 'attractions', 'chess')}
gitter = lambda namen, an='': '<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin:6px 0 12px">' + ''.join(f'<span style="aspect-ratio:1;display:grid;place-items:center;border-radius:11px;font-size:23px;background:{"#d7e5fc" if z == an else "#f0f2f4"}">{symbol(z)}</span>' for z in namen) + '</div>'
schritt = lambda n, t, u, x='': f'<div class=row style="gap:11px;padding:11px 0;border-top:1px solid #eceef0;align-items:flex-start"><span style="width:24px;height:24px;flex:none;border-radius:50%;background:{BLAU};color:#fff;display:grid;place-items:center;font-weight:600;font-size:13px">{n}</span><div style="flex:1;line-height:1.4"><b>{t}</b><br><small>{u}</small>{x}</div></div>'
fadenkreuz = f'<g transform="translate(185,150)"><path d="M0 0L-60 -45" stroke="{GRUEN}" stroke-width="2.5" stroke-dasharray="5 5"/><g transform="translate(-60,-45)" opacity=".35"><circle r="12" fill="{GRUEN}"/></g><circle r="17" fill="{GRUEN}" stroke="#fff" stroke-width="3"/><text y="7" text-anchor="middle" font-size="19" fill="#fff" font-family="MS">toys</text></g>'

bild(ziel / 'karten_teilen.png', [
    schirm('1 · Punkt bearbeiten', 'Links gehen in der Beschreibung und als eigener Knopf', karte(120, punkte), kopf2('Stand 2', 'close') + feld('Titel', 'Stand 2 · Kita') + feld('Beschreibung', f'Spielzeug und Kuchen. Alle Preise unter {verweis("kita-linde.de/preise")}', 56)
           + '<div class=row style="gap:8px;align-items:flex-end"><div style="flex:1">' + feld('Knopf', 'Kuchenliste') + '</div><div style="flex:1.5">' + feld('Link dazu', 'https://kita-linde.de/kuchen') + '</div></div>'
           + '<p class=mu style="margin:10px 0 5px">Symbol</p>' + reihe(*[chip('', z, k == 1) for k, z in enumerate(('storefront', 'toys', 'checkroom', 'menu_book', 'restaurant'))], chip('Alle', 'search')) + '<p class=mu style="margin:10px 0 6px">Farbe</p><div class=row style="gap:11px;padding:2px">' + rund(ORANGE) + rund(GRUEN, True) + rund(BLAU) + rund(ROT) + rund(LILA) + '</div>' + leiste(('check', 'Speichern'), ('open_with', 'Verschieben'), ('delete', 'Löschen'))),
    schirm('2 · Alle Symbole', 'Suche über die ganze Symbolschrift', karte(0), kopf2('Symbol') + feld('', f'{symbol("search")} <span style="color:#777">Suchen, z. B. Kuchen</span>') + ''.join(f'<p class=mu style="margin:10px 0 0">{n}</p>' + gitter(z, 'toys' if n == 'Zuletzt' else '') for n, z in ALLE.items())),
    schirm('3 · Verschieben', 'Punkt an eine andere Stelle setzen', karte(480, fadenkreuz), kopf2('Stand 2 · Kita', 'close') + '<p style="margin:4px 0;line-height:1.5">Zieh die Karte, bis der Punkt richtig sitzt.</p>' + leiste(('check', 'Hier hin'), ('undo', 'Zurück'))),
    schirm('4 · Angetippt', 'So sehen es die anderen', grund, kopf('Stand 2 · Kita') + '<p class=mu style="margin:2px 0 8px">Dorfflohmarkt</p>' + f'<p style="line-height:1.5">Spielzeug und Kuchen. Alle Preise unter {verweis("kita-linde.de/preise")}</p>' + knopf('open_in_new', 'Kuchenliste') + reihe(chip('Route', 'directions'), chip('Teilen', 'share'), chip('Merken', 'bookmark_add'), oben=6)),
    schirm('5 · Teilen', 'Direkt aus der eigenen Karte', karte(0), kopf2('Dorfflohmarkt teilen', 'close') + '<div style="height:4px"></div>'
           + weg('link', 'Link oder QR-Code', 'Alles steckt im Link, für etwa 100 Punkte. Nach Änderungen neu teilen.')
           + weg('public', 'Von einer Adresse', 'Datei bei GitHub oder auf deiner Webseite. Alle sehen immer die neueste Fassung.')
           + weg('web', 'Auf Webseite zeigen', 'Fertige Karte mit Suche und Route, z. B. für die Anfahrt.')
           + weg('code', 'Für Entwickler', 'Eigene MapLibre-Karte mit den Karten von WMap.')
           + weg('description', 'Datei', 'GeoJSON oder KML.')),
])
bild(ziel / 'karten_einbinden.png', [
    schirm('6 · Von einer Adresse', 'Öffnet sich beim Antippen in Bild 5', karte(0), kopf2('Von einer Adresse')
           + schritt(1, 'Datei herunterladen', 'Darin steckt die ganze Karte.', '<div style="margin-top:7px">' + reihe(chip('dorfflohmarkt.geojson', 'download', True)) + '</div>')
           + schritt(2, 'Datei hochladen', 'Zu GitHub (Projekt muss öffentlich sein) oder auf deine Webseite.', f'<div style="margin-top:4px">{verweis("So geht es bei GitHub")}</div>')
           + schritt(3, 'Adresse einfügen', 'WMap prüft, ob die Karte dort zu lesen ist.', feld('', 'https://github.com/kita-linde/markt/blob/main/dorfflohmarkt.geojson') + f'<div class=row style="gap:6px;color:{GRUEN};margin-top:7px">{symbol("check_circle")} Gefunden, 24 Punkte</div>')
           + '<p class=mu style="line-height:1.5;margin:8px 0">Nach einer Änderung lädst du die Datei neu hoch. Link und QR-Code bleiben gleich.</p>'
           + leiste(('link', 'Link kopieren'), ('qr_code_2', 'QR-Code'))),
    schirm('7 · Anfahrt auf der Webseite', 'iframe: WMap ohne die Leiste unten', karte(0), webseite('Gasthaus Linde', '<b>So findest du uns</b><div style="height:7px"></div>' + einbau(f'<div style="position:absolute;right:8px;top:52px;display:grid;gap:6px">' + ''.join(f'<span style="width:32px;height:32px;border-radius:9px;background:#fff;display:grid;place-items:center;box-shadow:0 1px 5px #0003">{symbol(z)}</span>' for z in ('satellite_alt', 'add', 'remove')) + '</div>' + ort) + '<p class=mu style="line-height:1.5">Parkplätze gibt es hinter dem Haus. Der Bus hält 200 m entfernt.</p>')),
    schirm('8 · Für Entwickler', 'Einstellen, was am Anfang an ist und wer es umschaltet', karte(0), kopf2('Karte für MapLibre') + reihe(chip('Karte', 'map', True), chip('Satellit', 'satellite_alt'), oben=4, unten=4)
           + '<div class=row style="padding:4px 0"><small style="flex:1"></small><small style="width:52px;text-align:center">an</small><small style="width:52px;text-align:center">Knopf</small></div>'
           + ''.join(f'<div class=row style="padding:7px 0;border-top:1px solid #eceef0"><span style="flex:1">{n}</span>' + ''.join(f'<span style="width:52px;text-align:center;font-size:21px;color:{BLAU if v else "#9aa0a6"}">{symbol("check_box" if v else "check_box_outline_blank")}</span>' for v in w) + '</div>' for n, w in (('Satellit', (0, 1)), ('Gebäude in 3D', (1, 1)), ('Relief', (1, 1)), ('Wanderwege', (0, 0))))
           + code("import { wmapStyle, wmapLayers }\n  from 'https://app.wuefl.de/wmap/embed.js'\n\nconst map = new maplibregl.Map({\n  container: 'map',\n  style: await wmapStyle({\n    buildings: true, relief: true })\n})\n\nconst wmap = wmapLayers(map, {\n  buttons: ['satellite', 'buildings',\n            'relief'] })\n\n// oder selbst im Skript umschalten\nwmap.relief = false\nwmap.buildings = !wmap.buildings")
           + leiste(('content_copy', 'Code kopieren'))),
    schirm('9 · Karte auf der Webseite', 'Mit Knöpfen aus dem Code oder ganz ohne', karte(0), webseite('Messnetz Harz', '<b>Mit Knöpfen</b><div style="height:7px"></div>' + mini(True) + '<b>Ohne, die Seite schaltet selbst</b><div style="height:7px"></div>' + mini(False) + reihe(chip('Relief', 'check_box', True), chip('Gebäude', 'check_box_outline_blank')))),
])

# Teilen auf Zeit (verschlüsselte Kopie, wie die kurzen Tourlinks) und was andere mit mir geteilt haben
geteilt = lambda z, f, n, u, an=True: f'<div class=row style="gap:9px;padding:8px 0;border-top:1px solid #eceef0"><span style="width:28px;height:28px;flex:none;border-radius:50%;display:grid;place-items:center;color:#fff;background:{f};opacity:{1 if an else .45}">{symbol(z)}</span><div style="flex:1;line-height:1.35"><b style="font-weight:600">{n}</b><br><small>{u}</small></div><span style="color:{BLAU if an else "#9aa0a6"}">{symbol("visibility" if an else "visibility_off")}</span>{symbol("more_vert")}</div>'
raum = lambda n, u, an: f'<div class=row style="gap:10px;padding:9px 0;border-top:1px solid #eceef0"><span style="font-size:21px;color:{BLAU if an else "#9aa0a6"}">{symbol("check_box" if an else "check_box_outline_blank")}</span><div style="flex:1;line-height:1.35"><b style="font-weight:600">{n}</b><br><small>{u}</small></div></div>'
bild(ziel / 'karten_geteilt.png', [
    schirm('1 · Kurzer Link', 'Beim Teilen: wie lange er gilt', karte(0), kopf2('Kurzer Link') + '<p style="line-height:1.5;margin:4px 0 10px">Alle sehen deine neueste Fassung. Die Karte liegt verschlüsselt bei WMap, lesen kann sie nur, wer den Link hat.</p>'
           + '<p class=mu style="margin:6px 0 5px">Gültig</p>' + reihe(chip('7 Tage'), chip('30 Tage', None, True), chip('1 Jahr')) + '<div style="height:8px"></div>' + schalter('Verlängern, solange ich WMap nutze', False)
           + '<p class=mu style="line-height:1.5;margin:8px 0">Danach haben sie nur noch die, die sie schon geöffnet hatten.</p>' + leiste(('link', 'Link erstellen'))),
    schirm('2 · Von mir geteilt', 'Steht oben in der eigenen Karte', karte(300, punkte), kopf('Dorfflohmarkt') + f'<div class=row style="gap:10px;padding:8px 0"><span style="color:{GRUEN}">{symbol("share")}</span><div style="flex:1;line-height:1.4"><b>Geteilt bis 27. Januar</b><br><small>Änderungen kommen bei allen an</small></div></div>'
           + reihe(chip('Link', 'link'), chip('Verlängern', 'update'), chip('Beenden', 'link_off'), oben=4, unten=6) + STAENDE),
    schirm('3 · Mit mir geteilt', 'Unter Erweiterungen › Eigene', karte(0), kopf2('Mit mir geteilt') + '<div style="height:4px"></div>' + geteilt('storefront', ORANGE, 'Dorfflohmarkt', 'Bis 27. Januar · heute geöffnet') + geteilt('science', BLAU, 'Messpunkte Harz', 'Google Drive · immer aktuell') + geteilt('celebration', LILA, 'Vereinsfest', 'Abgelaufen, bleibt auf diesem Gerät', False)
           + f'<div class=row style="gap:10px;margin-top:14px;padding:11px 12px;border-radius:12px;background:#eef3fc"><span style="color:{BLAU}">{symbol("cleaning_services")}</span><div style="flex:1;line-height:1.4"><b>Aufräumen?</b><br><small>3 Karten hast du seit 2 Monaten nicht geöffnet.</small></div>{symbol("chevron_right")}</div>'),
    schirm('4 · Aufräumen', 'Löscht nur hier, nicht bei anderen', karte(0), kopf2('Brauchst du die noch?') + '<div style="height:4px"></div>' + raum('Vereinsfest', 'Abgelaufen · zuletzt im Oktober geöffnet', True) + raum('Weihnachtsmarkt 2025', 'Abgelaufen · nie wieder geöffnet', True) + raum('Baustellen Radweg', 'Google Drive · zuletzt im September', False) + leiste(('delete', '2 löschen'))),
])

# Teilen, neu sortiert: Link für jetzt oder dauerhaft, einbinden, herunterladen. Adresse und WMap-Kopie stecken im dauerhaften Link
klein = lambda x: f'<p class=mu style="line-height:1.5;margin:7px 0">{x}</p>'
gut = lambda x: f'<div class=row style="gap:6px;color:{GRUEN};margin:8px 0">{symbol("check_circle")} {x}</div>'
warnung = lambda x: f'<div class=row style="gap:8px;align-items:flex-start;background:#fff4e0;color:#7a4b00;border-radius:10px;padding:9px 11px;margin:8px 0;line-height:1.45">{symbol("schedule")}<span style="flex:1">{x}</span></div>'
wahl = lambda z, t, u, an: f'<div class=row style="gap:10px;padding:10px 0;border-top:1px solid #eceef0;align-items:flex-start"><span style="font-size:21px;color:{BLAU if an else "#9aa0a6"}">{symbol("radio_button_checked" if an else "radio_button_unchecked")}</span><div style="flex:1;line-height:1.4"><b>{t}</b><br><small>{u}</small></div><span style="color:{BLAU}">{symbol(z)}</span></div>'
bild(ziel / 'karten_teilen_neu_1.png', [
    schirm('1 · Teilen', 'Vier Wege statt sechs', karte(0), kopf2('Dorfflohmarkt teilen', 'close') + '<div style="height:4px"></div>'
           + weg('link', 'Link / QR-Code', 'Zeigt die Karte, wie sie jetzt ist. Spätere Änderungen kommen nicht an.')
           + weg('sync', 'Dauerhafter Link / QR-Code', 'Zeigt immer deine neueste Fassung.')
           + weg('web', 'Auf Webseite einbinden', 'Die Karte als Teil deiner Webseite.')
           + weg('download', 'Datei herunterladen', 'GeoJSON oder KML.')),
    schirm('2 · Dauerhaft, eigene Cloud', 'Adresse ist schon eingetragen und geprüft', karte(0), kopf2('Dauerhafter Link') + feld('Hier liegt die Karte', 'https://cloud.familie-becker.de/s/x7Kq2…') + gut('Erreichbar, 24 Punkte') + klein('Aus deiner Nextcloud, Ordner „Karten“. Änderungen legt WMap dort selbst ab.')
           + '<div style="height:6px"></div>' + schalter('<b>NAS schützen</b><br><small>Adresse verstecken</small>', True) + klein('Ob dieser Server bei dir zu Hause steht, kann WMap nicht erkennen. Ohne Schutz sieht jeder mit dem Link die Adresse.')
           + '<p class=mu style="margin:8px 0 5px">Link gilt</p>' + reihe(chip('30 Tage', None, True), chip('90 Tage'), chip('1 Jahr'), oben=0, unten=2) + warnung('Der Link läuft am 27. Januar ab. Verlängern geht jederzeit in der Karte.')
           + '<div style="height:70px"></div><p class=mu style="margin:8px 0 2px">Kein eigener Speicherplatz?</p>' + wahl('enhanced_encryption', 'Bei WMap ablegen', 'Nur wenn es anders nicht geht: 30 Tage, der Platz ist knapp.', False)
           + leiste(('qr_code_2', 'Link / QR-Code zeigen'))),
    schirm('3 · Dauerhaft, bekannter Anbieter', 'GitHub, Google Drive, Dropbox: kein Schutz nötig', karte(0), kopf2('Dauerhafter Link') + feld('Hier liegt die Karte', 'https://drive.google.com/file/d/1aB…') + gut('Erreichbar, 24 Punkte') + klein('Läuft nicht ab. Nach einer Änderung ersetzt du dort die Datei.')
           + '<div style="height:120px"></div>' + '<p class=mu style="margin:8px 0 2px">Kein eigener Speicherplatz?</p>' + wahl('enhanced_encryption', 'Bei WMap ablegen', 'Nur wenn es anders nicht geht: 30 Tage, der Platz ist knapp.', False)
           + leiste(('qr_code_2', 'Link / QR-Code zeigen'))),
])
bild(ziel / 'karten_teilen_neu_2.png', [
    schirm('4 · Bei WMap ablegen', 'Ganz unten in Bild 2 und 3 angehakt', karte(0), kopf2('Dauerhafter Link') + feld('Hier liegt die Karte', '<span style="color:#9aa0a6">https://…</span>') + klein('Noch nicht abgelegt? ' + verweis('Datei herunterladen') + ' und in deine Cloud, zu GitHub oder auf deine Webseite legen.')
           + '<div style="height:60px"></div>' + '<p class=mu style="margin:8px 0 2px">Kein eigener Speicherplatz?</p>' + wahl('enhanced_encryption', 'Bei WMap ablegen', 'Verschlüsselt, lesen kann sie nur, wer den Link hat.', True)
           + warnung('Der Platz bei WMap ist begrenzt. Nimm lieber deine eigene Cloud, wenn es geht. Der Link gilt 30 Tage.') + schalter('Bei jedem Aufruf verlängern', False) + leiste(('qr_code_2', 'Link / QR-Code zeigen'))),
    schirm('5 · Datei herunterladen', 'Erst hier das Format wählen', karte(0), kopf2('Datei herunterladen') + '<div style="height:4px"></div>' + wahl('data_object', 'GeoJSON', 'Für QGIS, geojson.io, GitHub und zum Ablegen in der Cloud.', True) + wahl('public', 'KML', 'Für Google My Maps und Google Earth.', False) + leiste(('download', 'Herunterladen'))),
    schirm('6 · In der Karte', 'Nur wenn der Link ablaufen kann', karte(300, punkte), kopf('Dorfflohmarkt') + warnung('<b>Link läuft am 27. Januar ab</b><br>38 Aufrufe in drei Monaten') + reihe(chip('Link', 'link'), chip('Verlängern', 'update'), chip('Beenden', 'link_off'), oben=4, unten=6) + STAENDE),
    schirm('7 · Unter „Ebenen“', 'Derselbe Hinweis bei der Ebene', karte(0), kopf2('Ebenen', 'close') + '<p class=mu style="margin:8px 0 2px">Eigene Ebenen</p>' + geteilt('storefront', ORANGE, 'Dorfflohmarkt', f'<span style="color:#a65d00">Link läuft am 27. Januar ab</span>') + geteilt('science', BLAU, 'Messpunkte Harz', 'Google Drive, immer aktuell') + geteilt('celebration', LILA, 'Vereinsfest', 'Link abgelaufen, bleibt auf diesem Gerät', False)),
])
