"""Vorschlag: Erweiterungen mit einem Knopf zum Hinzufügen; Übersicht der geteilten Karten für den Betreiber.

    python3 tools/wireframe/hinzufuegen.py [Ordner]
"""
import sys
from pathlib import Path
from wireframe import *

ziel = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
kopf2 = lambda t, z='arrow_back': f'<div class=kopf>{symbol(z)}<h1>{t}</h1></div>'
suche = f'<div style="background:#f0f2f4;border-radius:99px;padding:8px 13px;color:#777;margin:8px 0">{symbol("search")} Erweiterungen durchsuchen</div>'
plus = f'<span style="background:{BLAU};color:#fff;border-radius:99px;padding:6px 14px 6px 10px;font-weight:600;white-space:nowrap">{symbol("add")} Hinzufügen</span>'
rund = lambda z, f, r='50%': f'<span style="width:30px;height:30px;flex:none;border-radius:{r};display:grid;place-items:center;color:#fff;background:{f}">{symbol(z)}</span>'
eintrag = lambda z, f, n, u, rechts='': f'<div class=row style="gap:10px;padding:8px 0;border-top:1px solid #eceef0">{rund(z, f, "9px")}<div style="flex:1;line-height:1.35"><b style="font-weight:600">{n}</b><br><small>{u}</small></div>{rechts}</div>'
wahl = lambda z, n, u: f'<div class=row style="gap:12px;padding:8px 0;border-top:1px solid #eceef0"><span style="color:{BLAU};font-size:21px">{symbol(z)}</span><div style="flex:1;line-height:1.35"><b style="font-weight:600">{n}</b><br><small>{u}</small></div>{symbol("chevron_right")}</div>'
teil = lambda t: f'<p class=mu style="margin:13px 0 4px">{t}</p>'
an = f'<span style="color:{BLAU}">{symbol("visibility")}</span>'
kachel = lambda w, t: f'<div style="flex:1;background:#f0f2f4;border-radius:11px;padding:8px 10px;line-height:1.3"><b style="font-size:17px">{w}</b><br><small>{t}</small></div>'
werte = [3, 4, 2, 6, 5, 9, 7, 8, 12, 10, 14, 11, 16]
balken = '<div style="display:flex;align-items:flex-end;gap:5px;height:80px;margin:4px 0">' + ''.join(f'<i style="flex:1;height:{w * 6}%;background:{BLAU};border-radius:3px 3px 0 0"></i>' for w in werte) + '</div><div class=row style="justify-content:space-between"><small>Oktober</small><small>November</small><small>Dezember</small></div>'
karte_z = lambda art, z, u, warn='': f'<div class=row style="gap:10px;padding:9px 0;border-top:1px solid #eceef0;align-items:flex-start">{rund(art, BLAU if art == "map" else GRAU)}<div style="flex:1;line-height:1.45"><b style="font-weight:600">{z}</b><br><small>{u}</small>{f"<br><small style=color:#a65d00>{warn}</small>" if warn else ""}</div>{symbol("delete")}</div>'

bild(ziel / 'hinzufuegen.png', [
    schirm('1 · Erweiterungen › Eigene', 'Ein Knopf statt zehn', karte(0), f'<div class=row style="justify-content:space-between;margin-top:4px"><h1 style="margin:0">Erweiterungen</h1>{plus}</div>' + suche
           + reihe(chip('Alle', 'apps'), chip('Ebenen', 'layers'), chip('Themes', 'palette'), chip('Funktionen', 'bolt'), chip('Eigene', 'folder', True), chip('Aktiv', 'check_circle'), oben=2, unten=8)
           + eintrag('scatter_plot', GRUEN, 'Dorfflohmarkt', 'Eigene Karte · 24 Punkte', an) + eintrag('cloud', GRUEN, 'Vereinsordner', 'Cloud-Ordner · 2 Ebenen, 1 Funktion', symbol('more_vert'))
           + teil('Mit mir geteilt') + eintrag('science', BLAU, 'Messpunkte Harz', 'Google Drive, immer aktuell', an)
           + f'<p class=mu style="margin-top:16px;line-height:1.9">{symbol("menu_book")} So baust du eine Erweiterung<br>{symbol("web")} WMap auf deiner Webseite</p>'),
    schirm('2 · Hinzufügen', 'Öffnet sich über den Knopf', karte(0), kopf2('Hinzufügen', 'close')
           + teil('Selbst machen') + wahl('add_location_alt', 'Eigene Karte', 'Punkte setzen, beschreiben, teilen') + wahl('palette', 'Eigenes Theme', 'Farben, Ecken und Schrift')
           + teil('Laden') + wahl('upload_file', 'Datei', 'Karte oder Theme, WMap erkennt es selbst') + wahl('link', 'Adresse', 'Kacheln, WMS, Karte oder Funktion') + wahl('folder', 'Ordner auf dem Gerät', 'Mehrere Erweiterungen auf einmal') + wahl('cloud', 'Ordner aus der Cloud', 'Für eine Gruppe, ohne zu veröffentlichen')
           + teil('Veröffentlichen') + wahl('publish', 'Im Katalog anbieten', 'Privat oder für alle, mit WMap-Konto')),
    schirm('3 · Geteilte Karten', 'Nur für dich als Betreiber, nicht in der App', karte(0), kopf2('Geteilte Karten')
           + '<div class=row style="gap:7px;margin:4px 0 7px">' + kachel('12', 'bei WMap') + kachel('5', 'geschützte Adressen') + '</div><div class=row style="gap:7px">' + kachel('107', 'Aufrufe in 3 Monaten') + kachel('3,4 MB', 'von 500 MB') + '</div>'
           + teil('Aufrufe je Woche') + balken
           + f'<div class=row style="justify-content:space-between;margin-top:12px"><span class=mu>Einträge</span>{chip("Zuletzt geöffnet", "sort")}</div><div style="height:5px"></div>'
           + karte_z('map', '38 Aufrufe · 0,4 KB', 'Zuletzt heute, gültig bis 27. Januar') + karte_z('shield', '12 Aufrufe · geschützte Adresse', 'Zuletzt am 20. Dezember, gültig bis 28. März') + karte_z('map', '0 Aufrufe · 310 KB', 'Angelegt am 2. Dezember', 'Wird am 1. Januar gelöscht')),
])
