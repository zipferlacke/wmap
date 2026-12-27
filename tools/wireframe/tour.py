"""Vorlage: Seite einer aufgezeichneten Tour und Vergleich.

    python3 tools/wireframe/tour.py [Ordner] [Bild der App vom Vergleich]
"""
import math
import sys
from pathlib import Path
from wireframe import *

ziel = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
hoehe = lambda x: .5 + .3 * math.sin(x * 5 + .3) + .13 * math.sin(x * 13)
tempo = lambda x: .6 + .14 * math.sin(x * 17) + .1 * math.cos(x * 31)
puls = lambda x: .3 + .45 * (1 - math.exp(-x * 5)) + .07 * math.sin(x * 21)

datum = '''<div class=row style="align-items:flex-start"><div style="flex:1;line-height:1.35">So., 20.9.2026 · 18:02–19:21 Uhr<br><small>Laufen · aus Zepp</small></div>''' + chip('Feierabend', 'sell') + chip('', 'add') + '</div>'
farbe = ('<p class=mu style="margin-top:7px">Farbe der Linie</p>'
         + reihe(*(chip(b, a, an=not k) for k, (a, b) in enumerate((('speed', 'Tempo'), ('trending_up', 'Steigung'), ('favorite', 'Puls'), ('landscape', 'Höhe'), ('horizontal_rule', '')))), oben=2, unten=5)
         + '<div class=row style="gap:8px;font-size:11px;font-weight:600">6:58<div style="flex:1;height:6px;border-radius:6px;background:linear-gradient(90deg,#e03131,#fab005,#2b9348)"></div>4:48 /km</div>')
zeit = '''<div style="background:#ebf2fd;border-radius:9px;padding:5px 9px 7px;margin:9px 0 5px"><div class=row><b style="font-size:17px;color:#1a73e8">1:06 h</b><span style="font-size:13px;color:#666">/ 1:19 h</span><small style="margin-left:auto">in Bewegung / mit Pausen</small></div>
<div style="height:4px;border-radius:4px;background:#c5cbd6;margin-top:3px"><div style="width:84%;height:4px;border-radius:4px;background:#1a73e8"></div></div></div>'''
werte = kacheln([('11,9 km', '', 'Strecke'), ('5:33', '6:38', 'Ø min/km'), ('10,8', '9,0', 'Ø km/h'), ('14,2', '', 'max. km/h'),
                 ('134 m', '', 'Anstieg'), ('150', '', 'Ø Puls'), ('163', '', 'max. Puls'), ('10.820', '', 'Schritte')])
verlauf = (abschnitt('show_chart', 'Verlauf', symbol('fullscreen'))
           + reihe(chip('Höhe', 'landscape', True, GRUEN), chip('Tempo', 'speed', True, BLAU), chip('Puls', 'favorite', True, ROT), chip('Schritte', 'autorenew', False, LILA), unten=5)
           + diagramm([(GRUEN, hoehe, ('240', '200', '160', '120', '80'), True), (BLAU, tempo, ('4:30', '5:15', '6:00', '6:45', '7:30'), False), (ROT, puls, (), False)], [f'{2 * k} km' for k in range(7)]))
runden = (abschnitt('flag', 'Runden', f'<span class=wahl>je 1 km {symbol("expand_more")}</span>')
          + tabelle(('Runde', 'Zeit', 'min/km', 'km/h', 'Ø Puls'), (('1', '5:43', '5:43', '10,5', '124'), ('2', '5:32', '5:32', '10,8', '133'), ('3', '5:02', '5:02', '11,9', '139'), ('4', '5:48', '5:48', '10,3', '141'))))
knoepfe = leiste(('navigation', 'Navigieren'), ('share', 'Teilen'), ('content_cut', 'Zuschneiden'), ('more_horiz', 'Mehr'))
blass = ''.join(linie(a, '#9aa0a6', 2.5, rand=False, deckkraft=.5) for a in ANDERE)
weg = blass + verlaufslinie(WEG, tempo) + start(WEG)
bild(ziel / '1-tour.png', [
    schirm('1 · Tour angetippt', 'Alle anderen Touren blassgrau', karte(300, weg), kopf('Abendrunde') + datum + farbe + zeit + werte + verlauf + knoepfe),
    schirm('2 · Nach unten gewischt', 'Vergleichen ganz unten', karte(300, weg), verlauf.replace('margin-top:11px', 'margin-top:0', 1) + runden + zeile('compare_arrows', 'Mit 4 Touren vergleichen') + knoepfe),
])

if len(sys.argv) > 2:
    a, b = daneben(WEG, -7, 15, 2), daneben(WEG, 9, -13)
    grau = lambda p: linie(p, GRAU, 3.5)
    bild(ziel / '2-vergleich.png', [
        schirm('3 · Touren vergleichen', 'Nur noch die verglichenen auf der Karte', karte(300, grau(a) + grau(b) + linie(WEG) + start(WEG)), ausschnitt(sys.argv[2], 22, 530)),
        schirm('4 · Andere Tour angetippt', 'Auf der Karte orange statt dunkelgrau', karte(300, grau(a) + linie(b, ORANGE, 5.5) + linie(WEG) + start(WEG)), ausschnitt(sys.argv[2], 676, 530)),
    ])
