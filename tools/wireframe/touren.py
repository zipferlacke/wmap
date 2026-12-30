"""Meine Touren › Aufgezeichnet: Übersicht nach Jahren, ohne Erklärtext, Filter hinter einem Knopf.

    python3 tools/wireframe/touren.py [Ordner]
"""
import sys
from pathlib import Path
from wireframe import *

ziel = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
rund = lambda z, an=False: f'<span style="width:34px;height:34px;flex:none;border-radius:50%;display:grid;place-items:center;background:{"#d8e6fc" if an else "#f0f2f4"};color:{"#0b57c2" if an else "inherit"}">{symbol(z)}</span>'
reiter = '<div class=row style="gap:16px;border-bottom:1px solid #e0e3e7;margin:7px 0 9px;font-size:13px;white-space:nowrap;color:#666">' + ''.join(
    f'<span style="padding:5px 0;{f"color:{BLAU};font-weight:600;border-bottom:2.5px solid {BLAU}" if k == 1 else ""}">{symbol(z)} {a} <small>{n}</small></span>'
    for k, (z, a, n) in enumerate((('route', 'Geplant', 6), ('timeline', 'Aufgezeichnet', 48), ('directions_transit', 'Bus &amp; Bahn', 2)))) + '</div>'
suche = lambda an=False: '<div class=row style="gap:7px"><span style="flex:1;background:#f0f2f4;border-radius:99px;padding:8px 12px;color:#777">' + symbol('search') + ' Suchen</span>' + rund('tune', an) + rund('add') + '</div>'
jahr = lambda y, km, zeit, n, auf=True, auge=True: f'''<div class=row style="margin-top:13px;gap:8px"><b style="font-size:17px">{y}</b><small style="flex:1">{n} Touren · {km} · {zeit}</small>
  <span style="color:{BLAU if auge else GRAU}">{symbol("visibility" if auge else "visibility_off")}</span>{symbol("expand_less" if auf else "expand_more")}</div>'''
monat = lambda m, km: f'<div class=row style="margin-top:7px;padding-bottom:2px;color:#666;font-size:11.5px;font-weight:600"><span style="flex:1">{m}</span><span>{km}</span></div>'


def tour(zeichen, farbe, name, tag, km, zeit, auge=True):
    return f'''<div class=row style="gap:9px;padding:6px 0;border-top:1px solid #eceef0{"" if auge else ";opacity:.55"}">
  <span style="width:30px;height:30px;flex:none;border-radius:50%;display:grid;place-items:center;color:{farbe};background:{farbe}1c">{symbol(zeichen)}</span>
  <div style="flex:1;min-width:0;line-height:1.3"><b style="font-weight:600">{name}</b><br><small>{tag}</small></div>
  <div style="text-align:right;line-height:1.3">{km}<br><small>{zeit}</small></div></div>'''


dez = monat('Dezember', '38,1 km') + tour('directions_bike', GRUEN, 'Zur Uni', 'Fr., 18. · Radfahren', '7,8 km', '39 min') + tour('hiking', ORANGE, 'Wanderung Brocken', 'So., 13. · Wandern', '16,5 km', '4:12 h') + tour('rowing', BLAU, 'Rudern auf dem Main', 'Di., 8. · Rudern', '13,8 km', '1:21 h')
nov = monat('November', '21,4 km') + tour('directions_run', ROT, 'Abendrunde', 'Mo., 30. · Laufen', '11,9 km', '1:06 h') + tour('directions_bike', GRUEN, 'Leinekanal', 'Sa., 21. · Radfahren', '9,5 km', '34 min')
grund = karte(300, linie(WEG, GRUEN, 4) + linie(daneben(WEG, 30, 40, 1), ORANGE, 3, deckkraft=.7) + linie(daneben(WEG, -30, 60, 2), BLAU, 3, deckkraft=.6))
oben = kopf('Meine Touren') + reiter
wahl = lambda titel, *w: f'<p class=mu style="margin:10px 0 4px;font-weight:600">{titel}</p><div class=row style="flex-wrap:wrap">' + ''.join(chip(t, z, an=k == 0) for k, (t, z) in enumerate(w)) + '</div>'
filterblatt = ('<div class=kopf><h1 style="font-size:16px">Sortieren und filtern</h1>' + symbol('close') + '</div>'
               + wahl('Sortieren', ('Datum', 'arrow_downward'), ('Länge', None), ('Dauer', None), ('Tempo', None), ('Name', None))
               + wahl('Art', ('Alle', None), ('Laufen', 'directions_run'), ('Radfahren', 'directions_bike'), ('Wandern', 'hiking'), ('Rudern', 'rowing'))
               + wahl('Tag', ('Alle', None), ('Feierabend', 'sell'), ('Urlaub', 'sell'))
               + wahl('Zeitraum', ('Jederzeit', None), ('30 Tage', None), ('90 Tage', None), ('Dieses Jahr', None))
               + wahl('Auf der Karte', ('Alle', 'visibility'), ('Dieses Jahr', None), ('Letzte 30 Tage', None))
               + f'<div class=row style="margin-top:16px"><span class=chip style="flex:1;justify-content:center;padding:9px">Zurücksetzen</span><span class=chip style="flex:1;justify-content:center;padding:9px;background:{BLAU};color:#fff">48 Touren zeigen</span></div>')
bild(ziel / 'touren.png', [
    schirm('1 · Übersicht', 'Kein Erklärtext, eine Zeile statt vier', grund, oben + suche() + jahr(2026, '312 km', '28 h', 48) + dez + nov),
    schirm('2 · Knopf „Filter“', 'Sortieren, Filtern, was auf der Karte liegt', karte(370, linie(WEG, GRUEN, 4)), filterblatt),
    schirm('3 · Mit Filter, Jahre zugeklappt', 'Nur was gewählt ist, steht als Chip da', grund,
           oben + suche(True) + reihe(chip('Radfahren ✕', 'directions_bike', True), chip('Feierabend ✕', 'sell', True), oben=9)
           + jahr(2026, '98 km', '6 h', 14) + monat('Dezember', '7,8 km') + tour('directions_bike', GRUEN, 'Zur Uni', 'Fr., 18. · Radfahren', '7,8 km', '39 min')
           + monat('November', '17,3 km') + tour('directions_bike', GRUEN, 'Leinekanal', 'Sa., 21. · Radfahren', '9,5 km', '34 min') + tour('directions_bike', GRUEN, 'Zur Uni', 'Do., 12. · Radfahren', '7,8 km', '37 min')
           + jahr(2025, '241 km', '15 h', 31, False, False) + jahr(2024, '180 km', '12 h', 22, False, False)),
])
