"""Vorschlag: Themes gestalten und anbieten, Reiter anordnen.

    python3 tools/wireframe/themes.py [Ordner]
"""
import sys
from pathlib import Path
from wireframe import *

ziel = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
WALD, WALD2 = '#2f7d4f', '#eef5ee'
voll = lambda titel, unter, inhalt: schirm(titel, unter, karte(0), inhalt)
kopf2 = lambda t: f'<div class=kopf>{symbol("arrow_back")}<h1>{t}</h1></div>'
punkt = lambda f: f'<i style="display:inline-block;width:18px;height:18px;border-radius:50%;background:{f};border:1px solid #0002"></i>'


def theme(name, von, farben, an=False):
    a, b, c = farben
    mini = f'<div style="width:54px;height:62px;flex:none;border-radius:9px;background:{b};padding:6px;border:1px solid #0001"><div style="height:7px;border-radius:9px;background:{c}"></div><div style="height:22px;border-radius:5px;background:{c};margin:5px 0"></div><div style="height:9px;width:28px;border-radius:9px;background:{a}"></div></div>'
    knopf = f'<span class=chip style="{f"background:{BLAU};color:#fff" if not an else "background:#d8e6fc;color:#0b57c2"}">{"Aktiv" if an else "Nutzen"}</span>'
    return f'<div class=row style="gap:11px;padding:9px 0;border-top:1px solid #eceef0">{mini}<div style="flex:1;line-height:1.35"><b>{name}</b><br><small>{von}</small></div>{knopf}</div>'


farbe = lambda n, *f: f'<div class=row style="padding:8px 0;border-top:1px solid #eceef0"><span style="flex:1">{n}</span>{"".join(punkt(x) for x in f)}</div>'
regler = lambda n, *w: f'<div class=row style="padding:7px 0;border-top:1px solid #eceef0"><span style="flex:1">{n}</span>' + ''.join(chip(t, None, k == 0) for k, t in enumerate(w)) + '</div>'
vorschau = f'''<div style="background:{WALD2};border-radius:14px;padding:12px;margin:8px 0 10px;color:#1d3326"><div class=row style="justify-content:space-between"><b style="font-size:15px">Meine Touren</b><span style="background:{WALD};color:#fff;border-radius:99px;padding:4px 12px;font-size:12px">Route</span></div>
<div style="background:#fff;border-radius:10px;padding:8px 10px;margin-top:8px"><b>Abendrunde</b><br><small>11,9 km · 1:06 h</small></div></div>'''
reiter = lambda z, n, an=True, von='': f'<div class=row style="gap:10px;padding:10px 0;border-top:1px solid #eceef0;{"" if an else "opacity:.5"}">{symbol("drag_indicator")}{symbol(z)}<div style="flex:1;line-height:1.3">{n}{f"<br><small>{von}</small>" if von else ""}</div>{symbol("visibility" if an else "visibility_off")}</div>'

bild(ziel / 'themes.png', [
    voll('1 · Plugins › Themes', 'Fertige nutzen oder ein eigenes machen', kopf2('Plugins') + reihe(chip('Ebenen', 'layers'), chip('Themes', 'palette', True), chip('Erweiterungen', 'bolt'), oben=6, unten=10)
         + theme('WMap', 'Standard', (BLAU, '#eef0f3', '#fff'), True) + theme('Wald', 'von dir · nur auf diesem Gerät', (WALD, WALD2, '#fff')) + theme('Hoher Kontrast', 'mitgeliefert', ('#000', '#fff', '#ddd')) + theme('Nachtzug', 'von einem anderen Nutzer', ('#f2a33a', '#1c2030', '#2b3147'))
         + zeile('add', 'Eigenes Theme')),
    voll('2 · Eigenes Theme', 'Vorschau ändert sich sofort mit', kopf2('Wald') + vorschau + reihe(chip('Hell', 'light_mode', True), chip('Dunkel', 'dark_mode'), unten=6)
         + farbe('Hauptfarbe', WALD) + farbe('Hintergrund', WALD2) + farbe('Karten und Felder', '#fff') + farbe('Schriftfarbe', '#1d3326') + farbe('Route auf der Karte', '#e8590c')
         + regler('Ecken', 'rund', 'mittel', 'eckig') + regler('Abstände', 'normal', 'kompakt') + regler('Schriftart', 'Inter', 'System') + leiste(('check', 'Speichern'), ('share', 'Als Datei'), ('publish', 'Anbieten'))),
    voll('3 · Reiter anordnen', 'Langer Druck auf die Reiter oder in den Einstellungen', kopf2('Reiter in „Meine Touren“') + '<div style="height:6px"></div>'
         + reiter('timeline', 'Aufgezeichnet') + reiter('route', 'Geplant') + reiter('bookmarks', 'Orte') + reiter('directions_transit', 'Bus &amp; Bahn', False) + reiter('emoji_events', 'Jahresziele', True, 'aus der Erweiterung „Jahresziele“')
         + zeile('restart_alt', 'Wie am Anfang')),
])
