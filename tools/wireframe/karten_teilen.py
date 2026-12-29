"""Vorschlag: eigene Karte anlegen, ohne Server teilen; Erweiterungen im abgeschotteten Kasten.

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
weg = lambda z, t, u: f'<div class=row style="gap:11px;padding:11px 0;border-top:1px solid #eceef0;align-items:flex-start"><span style="color:{BLAU}">{symbol(z)}</span><div style="flex:1;line-height:1.4"><b>{t}</b><br><small>{u}</small></div>{symbol("chevron_right")}</div>'
darf = lambda z, f, t: f'<div class=row style="gap:9px;padding:6px 0"><span style="color:{f}">{symbol(z)}</span><span style="flex:1;line-height:1.35">{t}</span></div>'

bild(ziel / 'karten_teilen.png', [
    schirm('1 · Eigene Karte anlegen', 'Dorfflohmarkt: Karte antippen, Stand benennen', grund, kopf('Dorfflohmarkt') + reihe(chip('Punkt', 'add_location_alt', True), chip('Linie', 'timeline'), chip('Fläche', 'pentagon'), chip('Importieren', 'upload_file'), oben=4, unten=6) + STAENDE + leiste(('share', 'Teilen'), ('done', 'Fertig'))),
    schirm('2 · Teilen', 'Drei Wege, keiner legt Daten auf den WMap-Server', karte(0), kopf2('Karte teilen', 'close') + '<div style="height:4px"></div>'
           + weg('link', 'Link oder QR-Code', 'Alle Punkte stecken im Link. Reicht für etwa 100 Stände, als QR-Code für etwa 50. Spätere Änderungen brauchen einen neuen Link.')
           + weg('public', 'Eigene Adresse', 'Datei bei GitHub oder auf deiner Webseite. Änderst du sie, sehen es alle beim nächsten Öffnen.')
           + weg('description', 'Datei', 'GeoJSON oder KML, z. B. für QGIS oder Google My Maps.')),
    schirm('3 · Wer den Link öffnet', 'Sieht die Karte sofort, ohne Konto', grund, f'<div class=kopf><h1>Dorfflohmarkt</h1>{symbol("close")}</div><p class=mu style="margin:2px 0 8px">Geteilte Karte · 24 Orte · Sa., 9 bis 14 Uhr</p>' + reihe(chip('Behalten', 'bookmark_add', True), chip('Weiterteilen', 'share'), chip('Suchen', 'search'), unten=6) + STAENDE),
    schirm('4 · Erweiterung aktivieren', 'Sieht nur, was hier steht', karte(0), kopf2('Messnetz Harz') + f'<p class=mu style="margin:2px 0 10px">von geologie-harz · github.com</p><b>Darf</b>'
           + darf('check', GRUEN, 'Punkte, Linien und Kacheln auf die Karte legen') + darf('check', GRUEN, 'Einen eigenen Reiter „Messwerte“ anzeigen') + darf('check', GRUEN, 'Daten von geologie-harz.example laden')
           + '<div style="height:8px"></div><b>Fragt vorher</b>' + darf('help', ORANGE, 'Deinen Standort')
           + '<div style="height:8px"></div><b>Kann nie</b>' + darf('block', ROT, 'Touren, Aufzeichnungen und gespeicherte Orte sehen') + darf('block', ROT, 'Dein Konto oder deine Cloud benutzen') + darf('block', ROT, 'Andere Adressen aufrufen')
           + leiste(('toggle_on', 'Aktivieren'), ('close', 'Abbrechen'))),
])
