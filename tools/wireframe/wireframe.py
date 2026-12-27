"""
Wireframes für WMap: ganze Handybildschirme (390 × 844) mit angedeuteter Karte und dem Blatt darunter, nebeneinander in
einem Bild. Zum Abnehmen einer Oberfläche, bevor sie gebaut wird.

    from wireframe import *
    bild('tour.png', [schirm('1 · Tour angetippt', 'Unterzeile', karte(300, linie(WEG)), kopf('Abendrunde') + …)])

Bausteine geben HTML zurück und lassen sich mit + aneinanderhängen. Vorlage: tour.py im selben Ordner.
Diagramme zeigen echte Achsen und je Kurve eine Farbe. Gibt es den Bereich in der App schon, statt eines erfundenen
Diagramms einen Ausschnitt aus der App nehmen (`ausschnitt`).

Braucht playwright (pip install playwright) und Chrome oder Chromium; ein anderer Pfad über $CHROME.
Symbole kommen aus libs/wuefl-libs.
"""
import base64
import io
import math
import os
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FONT = ROOT / 'libs/wuefl-libs/css/fonts/google-icons-rounded.woff2'
W, H = 390, 844
BLAU, ORANGE, GRAU, GRUEN, ROT, LILA = '#1a73e8', '#f08c00', '#80868b', '#2b9348', '#e03131', '#ae3ec9'

CSS = f'''@font-face{{font-family:MS;src:url({FONT.as_uri()})}}
* {{ box-sizing: border-box; margin: 0 }}
body {{ font: 13px/1.35 Inter, system-ui, sans-serif; color: #1c1f24; background: #dfe3e8 }}
.ms {{ font: normal 17px/1 MS; vertical-align: -3px; font-feature-settings: "liga" }}
small, .mu {{ color: #666; font-size: 11.5px }}
h1 {{ font-size: 18px }} h3 {{ font-size: 14px; display: flex; align-items: center; gap: 5px }}
.reihe {{ display: flex; gap: 22px; padding: 14px 16px 16px; width: max-content }}
.titel {{ font-size: 16px; font-weight: 700 }} .unter {{ font-size: 12.5px; padding-bottom: 8px; color: #666 }}
.schirm {{ width: {W}px; height: {H}px; position: relative; overflow: hidden; background: #e9f1e6; border-radius: 10px }}
.blatt {{ position: absolute; inset: auto 0 0; background: #fff; border-radius: 16px 16px 0 0; box-shadow: 0 -4px 18px #0003; padding: 16px 14px 0; overflow: hidden;
  &:before {{ content: ''; position: absolute; top: 6px; left: 175px; width: 40px; height: 4px; border-radius: 4px; background: #bcc }} }}
.karten-knoepfe {{ position: absolute; right: 8px; top: 12px; display: grid; gap: 7px;
  span {{ background: #fff; border-radius: 10px; width: 36px; height: 36px; display: grid; place-items: center; box-shadow: 0 1px 4px #0003 }} }}
.kopf {{ display: flex; align-items: center; gap: 8px; margin-bottom: 3px; h1, h3 {{ flex: 1 }} }}
.row {{ display: flex; align-items: center; gap: 5px }}
.chip {{ display: inline-flex; align-items: center; gap: 4px; border-radius: 99px; padding: 3px 9px; background: #f0f2f4; font-size: 12px; white-space: nowrap; .ms {{ font-size: 15px }}
  &.an {{ background: #d8e6fc; color: #0b57c2 }}
  &.kurve {{ border: 1.5px solid #ccd; background: #fff; color: #777; &.an {{ border-color: var(--c); color: var(--c); background: color-mix(in srgb, var(--c) 10%, #fff); font-weight: 600 }} }} }}
.kacheln {{ display: grid; gap: 5px;
  div {{ background: #f3f5f7; border-radius: 9px; padding: 5px 7px; min-width: 0; line-height: 1.25 }}
  b {{ display: block; font-size: 14.5px; white-space: nowrap; small {{ font-size: 11px; font-weight: 400 }} }} small {{ font-size: 11px }} }}
.zeile {{ display: flex; align-items: center; gap: 8px; background: #f3f5f7; border-radius: 10px; padding: 9px 11px; margin-top: 9px; b {{ flex: 1; font-weight: 600 }} }}
.wahl {{ border: 1px solid #ccd; border-radius: 8px; padding: 3px 8px; font-size: 12.5px; white-space: nowrap }}
table {{ width: 100%; border-collapse: collapse; font-size: 12.5px }}
th {{ font-size: 11px; color: #666; text-align: right; font-weight: 600; padding: 4px 3px }} td {{ text-align: right; padding: 5px 3px; border-top: 1px solid #e8eaed }}
:is(th, td):first-child {{ text-align: left }}
.leiste {{ position: absolute; inset: auto 0 0; background: #fff; border-top: 1px solid #e8eaed; padding: 7px 14px 9px; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px;
  > span {{ background: #f0f2f4; border-radius: 12px; text-align: center; padding: 7px 2px; font-size: 12px; .ms {{ display: block; font-size: 20px; margin-bottom: 2px }} &.haupt {{ background: {BLAU}; color: #fff }} }} }}
'''


def symbol(name):
    return f'<span class=ms>{name}</span>'


# ── Karte ────────────────────────────────────────────────────────────────────

WEG = [((60 + 270 * q / 120 + 26 * math.sin(q / 9)) * .86 + 22, (190 + 95 * math.sin(q / 21 + .4) + 22 * math.cos(q / 7)) * .62 + 78) for q in range(121)]
ANDERE = [[(15, 50), (70, 85), (95, 160), (60, 220), (20, 205)], [(150, 12), (215, 65), (320, 50), (345, 20)],
          [(250, 290), (300, 240), (375, 255)], [(20, 290), (90, 275), (150, 300), (210, 270)]]


def daneben(weg, dx, dy, art=0):
    """Fast derselbe Weg, ein Stück versetzt – für den Vergleich"""
    return [(x + dx + 6 * math.sin(k / 11 + art), y + dy + 6 * math.cos(k / 8 + art)) for k, (x, y) in enumerate(weg)]


def linie(punkte, farbe=BLAU, breite=6, rand=True, deckkraft=1):
    p = ' '.join(f'{x:.1f},{y:.1f}' for x, y in punkte)
    eine = lambda f, b, d=1: f'<polyline points="{p}" fill=none stroke="{f}" stroke-width={b} opacity={d} stroke-linejoin=round stroke-linecap=round />'
    return (eine('#fff', breite + 4) if rand else '') + eine(farbe, breite, deckkraft)


def verlaufslinie(punkte, wert):
    """Linie nach einem Wert gefärbt; wert(0…1) → 0 (rot) bis 1 (grün)"""
    n = len(punkte) - 1
    return linie(punkte, '#fff', 5) + ''.join(
        f'<line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="hsl({max(0, min(1, wert(k / n))) * 130:.0f} 75% 42%)" stroke-width=5.5 stroke-linecap=round />'
        for k, (a, b) in enumerate(zip(punkte, punkte[1:])))


def start(punkte):
    return f'<circle cx={punkte[0][0]} cy={punkte[0][1]} r=7 fill=#fff stroke=#2f9e44 stroke-width=4 />'


def karte(hoehe, inhalt=''):
    """`hoehe`: so viel ist über dem Blatt zu sehen"""
    grund = f'<rect x=250 y=20 width=170 height=120 rx=30 fill=#cfe5c6 /><path d="M-10 {hoehe - 60}C90 {hoehe - 120} 180 {hoehe - 10} 400 {hoehe - 90}" fill=none stroke=#a9d3ee stroke-width=16 />'
    for a, b, c, d in ((0, 70, 390, 120), (120, 0, 90, 350), (300, 0, 330, 350), (0, 240, 390, 210), (200, 0, 240, 350)):
        grund += f'<line x1={a} y1={b} x2={c} y2={d} stroke=#fff stroke-width=7 />'
    knoepfe = ''.join(f'<span>{symbol(x)}</span>' for x in ('add', 'remove', 'my_location', 'layers'))
    return hoehe, f'<svg width={W} height={hoehe + 20} style="display:block">{grund}{inhalt}</svg><div class=karten-knoepfe>{knoepfe}</div>'


# ── Blatt ────────────────────────────────────────────────────────────────────

def kopf(titel):
    return f'<div class=kopf>{symbol("arrow_back")}<h1>{titel}</h1>{symbol("close")}</div>'


def abschnitt(zeichen, titel, rechts='', oben=11):
    return f'<div class=kopf style="margin-top:{oben}px"><h3>{symbol(zeichen)}{titel}</h3>{rechts}</div>'


def chip(text, zeichen=None, an=False, farbe=None):
    klasse = 'chip' + (' an' if an else '') + (' kurve' if farbe else '')
    return f'<span class="{klasse}" style="--c:{farbe}">{symbol(zeichen) if zeichen else ""}{text}</span>'


def reihe(*teile, oben=0, unten=0):
    return f'<div class=row style="margin:{oben}px 0 {unten}px">{"".join(teile)}</div>'


def kacheln(werte, spalten=4):
    """[(Wert, kleiner Wert dahinter oder '', Beschriftung)]"""
    return f'<div class=kacheln style="grid-template-columns:repeat({spalten},minmax(0,1fr))">' + ''.join(
        f'<div><b>{a}{f"<small> / {b}</small>" if b else ""}</b><small>{c}</small></div>' for a, b, c in werte) + '</div>'


def zeile(zeichen, text, rechts='chevron_right'):
    return f'<div class=zeile>{symbol(zeichen)}<b>{text}</b>{symbol(rechts)}</div>'


def tabelle(spalten, zeilen):
    return '<table><tr>' + ''.join(f'<th>{x}' for x in spalten) + ''.join('<tr>' + ''.join(f'<td>{x}' for x in z) for z in zeilen) + '</table>'


def leiste(*knoepfe):
    """Knöpfe unten [(Symbol, Text)], der erste ist der Hauptknopf"""
    return '<div class=leiste>' + ''.join(f'<span{" class=haupt" if k == 0 else ""}>{symbol(a)}{b}</span>' for k, (a, b) in enumerate(knoepfe)) + '</div>'


def diagramm(kurven, unten, hoehe=140, breite=362):
    """kurven: [(Farbe, wert(0…1) → 0…1, Beschriftung der Achse von oben nach unten, Fläche?)] – die erste links, die zweite rechts, weitere ohne"""
    li, re, bo = 30, breite - 32, hoehe - 18
    s = f'<svg width={breite} height={hoehe} style="display:block;font-size:10px">' + ''.join(
        f'<line x1={li} x2={re} y1={8 + (bo - 8) * k / 4} y2={8 + (bo - 8) * k / 4} stroke=#8883 />' for k in range(5))
    for n, (farbe, wert, achse, flaeche) in enumerate(kurven):
        p = 'M' + 'L'.join(f'{li + (re - li) * x / 160:.1f} {bo - (bo - 8) * wert(x / 160):.1f}' for x in range(161))
        if flaeche:
            s += f'<path d="{p}L{re} {bo}L{li} {bo}Z" fill="{farbe}22"/>'
        s += f'<path d="{p}" fill=none stroke="{farbe}" stroke-width=1.8 />'
        for k, text in enumerate(achse if n < 2 else ()):
            s += f'<text x={re + 4 if n else li - 4} y={11.5 + (bo - 8) * k / (len(achse) - 1)} text-anchor={"start" if n else "end"} fill="{farbe}">{text}</text>'
    for k, text in enumerate(unten):
        s += f'<text x={li + (re - li) * k / (len(unten) - 1)} y={hoehe - 4} text-anchor=middle fill=#777>{text}</text>'
    return s + '</svg>'


def ausschnitt(datei, oben, hoehe):
    """Stück aus einem Bild der App (Breite 390, zweifache Auflösung) statt nachgezeichneter Bereiche; füllt das Blatt"""
    from PIL import Image
    b = io.BytesIO()
    Image.open(datei).convert('RGB').crop((0, oben * 2, W * 2, (oben + hoehe) * 2)).save(b, 'PNG')
    return f'<img src="data:image/png;base64,{base64.b64encode(b.getvalue()).decode()}" width={W} style="display:block;margin:0 -14px">'


# ── Bild ─────────────────────────────────────────────────────────────────────

def schirm(titel, unterzeile, karte_, blatt):
    hoehe, svg = karte_
    return f'<div><p class=titel>{titel}</p><p class=unter>{unterzeile}</p><div class=schirm>{svg}<div class=blatt style="height:{H - hoehe}px">{blatt}</div></div></div>'


def bild(datei, schirme):
    from playwright.sync_api import sync_playwright
    seite = Path(datei).resolve().with_suffix('.html')
    seite.write_text(f'<!doctype html><meta charset=utf-8><style>{CSS}</style><div class=reihe>{"".join(schirme)}</div>', encoding='utf-8')
    chrome = os.environ.get('CHROME') or next(filter(None, map(shutil.which, ('google-chrome', 'chromium', 'chromium-browser'))), None)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=chrome, args=['--no-sandbox'])
        g = b.new_page(viewport={'width': 900, 'height': 900}, device_scale_factor=2)
        g.goto(seite.as_uri())
        g.evaluate('document.fonts.ready')
        g.locator('.reihe').screenshot(path=str(datei))
        b.close()
    seite.unlink()
    print(datei)
