"""Vorschlag: Ausschnitt herunterladen als Dialog mit ziehbaren Ecken, Ebenen-Menü als Popup, viele Ebenen mit Suche.

    python3 tools/wireframe/ausschnitt.py [Ordner]
"""
import sys
from pathlib import Path
from wireframe import *

ziel = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
KH = 372                                    # Höhe der Vorschau
X0, Y0, X1, Y1 = 52, 62, 318, 300           # Rahmen
WANDERN = [(0, 250), (70, 215), (120, 240), (175, 170), (240, 150), (290, 95), (390, 70)]


def vorschau(wandern=False):
    felder = ((0, 0, 170, 130, '#5d7046'), (170, 0, 220, 110, '#7f8d57'), (0, 130, 120, 130, '#8d9560'), (120, 130, 150, 120, '#46603a'), (270, 110, 120, 150, '#98a06c'), (0, 260, 200, 120, '#566b42'), (200, 250, 190, 130, '#78895a'))
    s = f'<rect width={W} height={KH} fill="#6d7b4c"/>' + ''.join(f'<rect x={a} y={b} width={c} height={d} fill="{f}"/>' for a, b, c, d, f in felder)
    for p in ('0,130 170,122 390,108', '165,0 182,130 200,372', '268,110 280,372'):
        s += f'<polyline points="{p}" fill=none stroke="#e9e2cf" stroke-width=5 />'
    s += ''.join(f'<rect x={a} y={b} width=15 height=11 fill="#b5654a"/>' for a, b in ((190, 135), (212, 133), (234, 137), (196, 158), (222, 160), (140, 100), (152, 82)))
    if wandern:
        s += linie(WANDERN, ROT, 4)
    s += f'<path d="M0 0H{W}V{KH}H0ZM{X0} {Y0}V{Y1}H{X1}V{Y0}Z" fill="#0007" fill-rule=evenodd />'
    s += f'<rect x={X0} y={Y0} width={X1 - X0} height={Y1 - Y0} fill=none stroke="#fff" stroke-width=2 />'
    s += ''.join(f'<circle cx={x} cy={y} r=11 fill="#fff" stroke="{BLAU}" stroke-width=4 />' for x in (X0, X1) for y in (Y0, Y1))
    mitte = (X0 + X1) / 2
    ecke = lambda x, y, a, b, c: f'<g font-size=11 font-weight=600 fill="#fff" text-anchor="{c}"><text x={x} y={y}>{a}</text><text x={x} y={y + 13}>{b}</text></g>'
    s += ecke(12, 30, '51,5362° N', '9,9291° O', 'start') + ecke(330, 30, '51,5362° N', '9,9352° O', 'end') + ecke(12, 326, '51,5328° N', '9,9291° O', 'start') + ecke(378, 326, '51,5328° N', '9,9352° O', 'end')
    s += f'<rect x={mitte - 58} y=285 width=116 height=24 rx=12 fill="{BLAU}"/><text x={mitte} y=301.5 text-anchor=middle fill="#fff" font-size=12.5 font-weight=600>420 m × 380 m</text>'
    knoepfe = ''.join(f'<span>{symbol(x)}</span>' for x in ('add', 'remove'))
    return f'<div style="position:relative;height:{KH}px"><svg width={W} height={KH} style="display:block">{s}</svg><div class=karten-knoepfe style="top:130px">{knoepfe}</div></div>'


oben = lambda t: f'<div class=row style="height:46px;padding:0 14px;background:#fff;gap:8px"><h1 style="flex:1;font-size:16.5px">{t}</h1>{symbol("close")}</div>'
knopf = lambda t: f'<div style="position:absolute;inset:auto 0 0;background:#fff;border-top:1px solid #e8eaed;padding:9px 14px 12px"><div class=row style="justify-content:center;gap:6px;background:{BLAU};color:#fff;border-radius:99px;padding:9px;font-weight:600">{symbol("download")} {t}</div></div>'
schalter = lambda an: f'<span style="width:34px;height:20px;flex:none;border-radius:99px;background:{BLAU if an else "#c5c9ce"};padding:2px;display:flex;justify-content:{"flex-end" if an else "flex-start"}"><i style="width:16px;height:16px;border-radius:50%;background:#fff"></i></span>'
titel = lambda t, r='', o=12: f'<div class=row style="margin-top:{o}px"><b style="flex:1">{t}</b><small>{r}</small></div>'
OK, ACHTUNG = f'<span style="color:{GRUEN}">', f'<span style="color:{ORANGE}">'


def ebene(zeichen, name, recht, darf, an, gut=True):
    return f'<div class=row style="gap:10px;padding:6px 0;border-top:1px solid #eceef0">{symbol(zeichen)}<div style="flex:1;line-height:1.3"><b style="font-weight:600">{name}</b><br><small>{recht}<br>{OK if gut else ACHTUNG}{darf}</span></small></div>{schalter(an)}</div>'


def ebenen(wandern):
    return (titel('Ebenen im Bild', 'wie gerade auf der Karte' if not wandern else '', 10) + '<div style="height:5px"></div>'
            + ebene('satellite_alt', 'Satellit', '© LGLN · CC BY 4.0', 'Auch gewerblich, Quelle nennen', True)
            + ebene('signpost', 'Straßen und Namen', '© OpenStreetMap · ODbL', 'Auch gewerblich, Quelle nennen', True)
            + ebene('hiking', 'Wanderwege', '© waymarkedtrails.org · CC BY-SA', 'Quelle nennen, gleiche Lizenz beim Weitergeben', wandern)
            + ebene('terrain', 'Relief', '© LGLN (Mapterhorn) · CC BY 4.0', 'Auch gewerblich, Quelle nennen', False)
            + ebene('scatter_plot', 'Bohrpunkte', 'eigene Ebene', 'Lizenz bitte selbst klären', False, False))


def regler(pos, von, bis):
    return f'<div class=row style="gap:9px;margin:9px 0 6px"><small>{von}</small><div style="flex:1;height:4px;border-radius:9px;background:linear-gradient(90deg,{BLAU} {pos}%,#d5d9de {pos}%);position:relative"><i style="position:absolute;left:calc({pos}% - 9px);top:-7px;width:18px;height:18px;border-radius:50%;background:{BLAU};border:3px solid #fff;box-shadow:0 1px 4px #0005"></i></div><small>{bis}</small></div>'


art = reihe(chip('Bild', 'image', True), chip('Höhendaten', 'landscape', True), oben=0)
qualitaet = (titel('Bildqualität', 'Zoomstufe 18', 0) + regler(66, 'grob', 'fein')
             + '<small>0,37 m je Bildpunkt · 1.135 × 1.027 Pixel<br>aus 30 Kacheln zusammengesetzt · ≈ 0,9 MB</small>'
             + titel('Genauigkeit der Höhendaten') + reihe(chip('5 m'), chip('2 m', None, True), chip('1 m'), oben=6)
             + titel('Format') + reihe(chip('JPG', None, True), chip('WebP'), chip('PNG'), oben=6))
eck = lambda n, a, b: f'<div style="background:#f3f5f7;border-radius:9px;padding:6px 9px;line-height:1.35"><small>{n}</small><br><b style="font-weight:600">{a}</b><br><b style="font-weight:600">{b}</b></div>'
koordinaten = (titel('Ecken') + reihe(chip('Grad', None, True), chip('UTM'), chip('MGRS'), oben=6, unten=7)
               + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">' + eck('Oben links', '51,53620° N', '9,92910° O') + eck('Oben rechts', '51,53620° N', '9,93517° O')
               + eck('Unten links', '51,53279° N', '9,92910° O') + eck('Unten rechts', '51,53279° N', '9,93517° O') + '</div>'
               + '<p class=mu style="margin:6px 0 0">Antippen, um eine Ecke genau einzugeben. Alle vier stehen auch in der ZIP.</p>')
quelle = titel('Copyright', '') + f'<div class=row style="padding:6px 0;gap:10px"><div style="flex:1;line-height:1.35">Unten ins Bild schreiben<br><small>© LGLN (CC BY 4.0) · © OpenStreetMap · © waymarkedtrails.org</small></div>{schalter(True)}</div>'
koerper = lambda x: f'<div style="background:#fff;height:500px;padding:11px 14px">{x}</div>'


def ganz(ueber, unter, inhalt):
    return f'<div><div class=titel>{ueber}</div><div class=unter>{unter}</div><div class=schirm>{inhalt}</div></div>'


VOLL = knopf('Herunterladen (≈ 2,1 MB)')
bild(ziel / 'ausschnitt_dialog.png', [
    ganz('1 · Ausschnitt', 'Ecken ziehen, Koordinaten laufen mit', oben('Ausschnitt herunterladen') + vorschau() + koerper(art + ebenen(False)) + VOLL),
    ganz('2 · Wanderwege dazugenommen', 'sofort auch in der Vorschau', oben('Ausschnitt herunterladen') + vorschau(True) + koerper(art + ebenen(True)) + VOLL),
    ganz('3 · Weiter gescrollt', 'Vorschau rutscht mit weg', oben('Ausschnitt herunterladen') + f'<div style="background:#fff;height:760px;padding:12px 14px">{qualitaet}{koordinaten}{quelle}</div>' + VOLL)])

# ── Ebenen: Popup am Knopf, viele Ebenen hinter „Alle Ebenen“ mit Suche ──
BETA = '<i style="position:absolute;top:4px;right:4px;background:#fff;color:#0b57c2;border-radius:99px;padding:1px 6px;font:700 9.5px/1.4 system-ui">Beta</i>'
kachel = lambda t, f, an=False, z='', beta=False: f'<div style="border:2px solid {BLAU if an else "transparent"};background:#f3f5f7;border-radius:12px;padding:4px;text-align:center;font-weight:600;{"color:" + BLAU if an else ""}"><div style="position:relative;height:50px;border-radius:8px;background:{f};display:grid;place-items:center;color:#fff;margin-bottom:2px">{symbol(z) if z else ""}{BETA if beta else ""}</div>{t}</div>'
grund = '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">' + kachel('Karte', 'linear-gradient(135deg,#f2efe9 45%,#fff 45% 52%,#cfe3c1 52% 70%,#aad3df 70%)', True) + kachel('Satellit', 'linear-gradient(135deg,#4b5d3a 30%,#7a8a5a 30% 48%,#d9d4c4 48% 52%,#2f4d2a 52% 75%,#3c5f78 75%)') + kachel('Umsehen', 'linear-gradient(#a9cdf0 40%,#9b958c 40%)', False, 'streetview', True) + '</div>'
punkt = lambda z, n, an, u='': f'<div class=row style="gap:9px;padding:6px 0">{symbol(z)}<div style="flex:1;line-height:1.25;min-width:0"><span style="font-weight:600">{n}</span>{f"<br><small>{u}</small>" if u else ""}</div>{schalter(an)}</div>'
weg = lambda z, t, r='', rand=True: f'<div class=row style="gap:9px;padding:8px 0;{"border-top:1px solid #eceef0" if rand else ""}">{symbol(z)}<b style="flex:1;font-weight:600">{t}</b><small>{r}</small>{symbol("chevron_right")}</div>'
gruppe = lambda t, n: f'<div class=row style="margin-top:9px"><b style="flex:1;font-size:12px;color:#666">{t}</b><small>{n}</small></div>'
such = lambda t: f'<div style="background:#f0f2f4;border-radius:99px;padding:7px 11px;color:#777">{symbol("search")} {t}</div>'
fenster = lambda x, oben=130: f'<div style="position:absolute;right:52px;top:{oben}px;width:272px;background:#fff;border-radius:14px;padding:10px 12px 4px;box-shadow:0 3px 16px #0004">{x}</div>'
suche = f'<div style="position:absolute;left:8px;right:54px;top:10px;background:#fff;border-radius:12px;padding:10px 12px;color:#777;box-shadow:0 1px 4px #0003">{symbol("search")} Ort, Adresse, Koordinate</div>'
hinten = karte(H, linie(WANDERN, ROT, 4))[1] + suche
kurz = fenster(grund + '<div style="height:5px"></div>' + punkt('terrain', 'Relief', True) + punkt('apartment', '3D-Gebäude', True) + '<div style="border-top:1px solid #eceef0;margin:4px 0"></div>'
               + punkt('hiking', 'Wanderwege', True) + punkt('scatter_plot', 'Bohrpunkte', True) + punkt('train', 'Bahnstrecken', False)
               + weg('layers', 'Alle Ebenen', '23') + weg('download', 'Ausschnitt herunterladen'))
zurueck = lambda t: f'<div class=row style="gap:8px;margin-bottom:8px">{symbol("arrow_back")}<h1 style="flex:1;font-size:16px">{t}</h1></div>'
alle = (such('In 23 Ebenen suchen') + gruppe('AN', '2') + punkt('hiking', 'Wanderwege', True, 'WMap') + punkt('scatter_plot', 'Bohrpunkte', True, 'Eigene')
        + gruppe('EIGENE', '6') + punkt('storefront', 'Dorfflohmarkt', False) + punkt('grid_on', 'Luftbild Drohne', False) + punkt('scatter_plot', 'Messpunkte 2025', False) + f'<small style="color:{BLAU}">3 weitere anzeigen</small>'
        + gruppe('ERWEITERUNGEN', '15') + punkt('landscape', 'Geologie Deutschland', False, 'BGR') + punkt('water_drop', 'Pegelstände', False, 'von Max') + punkt('train', 'Bahnstrecken', False, 'WMap') + f'<small style="color:{BLAU}">12 weitere anzeigen</small><div style="height:6px"></div>')
voll = fenster(zurueck('Alle Ebenen') + alle + weg('add_location_alt', 'Eigene Karte anlegen') + weg('tune', 'Verwalten'), 66)
an_im_bild = (titel('Ebenen im Bild', 'wie gerade auf der Karte', 10) + '<div style="height:5px"></div>'
              + ebene('satellite_alt', 'Satellit', '© LGLN · CC BY 4.0', 'Auch gewerblich, Quelle nennen', True)
              + ebene('hiking', 'Wanderwege', '© waymarkedtrails.org · CC BY-SA', 'Quelle nennen, gleiche Lizenz beim Weitergeben', True)
              + ebene('scatter_plot', 'Bohrpunkte', 'Ohne Angabe', 'Lizenz bitte selbst klären', True, False)
              + f'<div class=row style="gap:10px;padding:10px 0;border-top:1px solid #eceef0;color:{BLAU}">{symbol("add")}<b style="flex:1;font-weight:600">Ebene hinzufügen</b><small>20 weitere</small>{symbol("chevron_right")}</div>')
bild(ziel / 'ebenen_viele.png', [
    ganz('1 · Popup', 'nur was an ist und zuletzt benutzt wurde', hinten + kurz),
    ganz('2 · Alle Ebenen', 'mit Suche, nach Herkunft sortiert', hinten + voll),
    ganz('3 · Im Download', 'nur die eingeschalteten, Rest über „hinzufügen“', oben('Ausschnitt herunterladen') + vorschau(True) + koerper(art + an_im_bild) + VOLL)])
