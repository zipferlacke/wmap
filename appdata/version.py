#!/usr/bin/env python3
"""
Versionsnummer überall eintragen – aus dem obersten Eintrag im Changelog
von appdata/messages.json:

    python3 appdata/version.py           eintragen, zeigt was sich ändert
    python3 appdata/version.py --pruefen nur prüfen (Rückgabe 1, wenn etwas abweicht;
                                         ohne libs/wuefl-libs, etwa im Export von
                                         git-release, ohne deren Dateien)

Ziele:
    js/core/config.js           APP_VERSION (Anzeige, Neuigkeiten, minVersion)
    appdata/sw-files.json       Version, Hashwert (`build`: Prüfsumme über alle Dateien) und je Datei ein Prüfwert.
                                Danach richtet sich das Update: Steht auf dem Server ein anderer Hashwert als
                                der installierte, lädt und prüft der Service Worker die neue Fassung. Drin steht
                                alles, was die Seiten über import/@import/url()/src/href erreichen – aus
                                wuefl-libs nur das Genutzte
    sw-app.js                   Stand – Prüfsumme über den Service Worker und was er einbindet. Ändert sich nur
                                eine eingebundene Datei, startet Chromium den neuen Service Worker sonst nicht
    news/<Version>/short.json   Kurzfassung für die App, aus news/<Version>/<Sprache>.md (Titel, erster Absatz, Fixes); geprüft wird, ob
                                alle Sprachen da sind und zusammenpassen
    appdata/messages.json       `changes` je Version, daraus auf Deutsch
    appdata/lang/languages.json welche Sprachen es gibt (eine Datei je Sprache im selben Ordner)
    src-tauri/tauri.conf.json   Version der App (Android: versionCode daraus)
    src-tauri/Cargo.toml        Version des Rust-Pakets
    src-tauri/Cargo.lock        dieselbe, damit Cargo nichts nachträgt

git-release ruft das Skript vor dem Tag auf, wenn es da ist.

--pruefen vergleicht außerdem die genutzten Dateien aus wuefl-libs (Prüfwerte in appdata/sw-files.json) mit dem neuesten
Tag auf GitHub (den nehmen die gebauten Apps) und mit dem Server. Abweichungen sind nur eine Warnung, die Rückgabe bleibt.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def target_version():
    log = json.loads((ROOT / 'appdata/messages.json').read_text(encoding='utf-8')).get('changelog') or []
    if not log or not re.fullmatch(r'\d+\.\d+\.\d+', str(log[0].get('version', ''))):
        sys.exit('messages.json: oberster Changelog-Eintrag ohne gültige Version (x.y.z)')
    return log[0]['version']


NEWS = 'news'


def read_page(path):
    """news/<Version>/<Sprache>.md → Neuerungen [(Titel, erster Absatz)], Fixes [Text], Nummern der Fixes, Bilder"""
    md = path.read_text(encoding='utf-8')
    new = [(m[1].strip(), ' '.join(m[2].split())) for m in re.finditer(r'^### (.+)\n+((?:(?![#!]|- ).+\n?)*)', md, re.M)]
    fixes = re.findall(r'^- \*\*Fix (\d+):\*\* (.+)$', md, re.M)
    return new, [x[1].strip() for x in fixes], [int(x[0]) for x in fixes], re.findall(r'!\[[^\]]*\]\(([^):]+)\)', md)


def write_news(check):
    """Neuerungen je Version: news/<Version>/<Sprache>.md, ausführlich mit Bildern. Daraus entsteht news/<Version>/short.json, die
    Kurzfassung in allen Sprachen: je Neuerung der Titel und der erste Absatz, dazu die Fixes. Fehlt etwas oder passen die Sprachen
    nicht zusammen, bricht es ab. Die deutsche Kurzfassung kommt nach messages.json (`changes`, `news: true`) – für GitHub-Release,
    offline und Versionen, die die Dateien nicht kennen"""
    path = ROOT / 'appdata/messages.json'
    text = path.read_text(encoding='utf-8')
    data = json.loads(text)
    langs = sorted({f.stem[:2] for f in (ROOT / 'appdata/lang').glob('*_*.json')})
    langs = ['de'] + [x for x in langs if x != 'de']
    wrong, short, changed = [], {}, []
    for entry in data['changelog']:
        v = entry['version']
        folder = ROOT / NEWS / v
        if not folder.is_dir():
            continue
        missing = [f'{NEWS}/{v}/{code}.md fehlt' for code in langs if not (folder / f'{code}.md').is_file()]
        if missing:
            wrong += missing
            continue
        pages = {code: read_page(folder / f'{code}.md') for code in langs}
        de = pages['de']
        for code, (new, fixes, numbers, images) in pages.items():
            name = f'{NEWS}/{v}/{code}.md'
            wrong += [f'{name}: „{title}“ ohne Text' for title, first in new if not first]
            if not new and not fixes:
                wrong.append(f'{name}: weder Neuerungen (###) noch Fixes')
            if len(new) != len(de[0]) or len(fixes) != len(de[1]) or images != de[3]:
                wrong.append(f'{name}: andere Zahl an Neuerungen oder Fixes oder andere Bilder als in de.md')
            if numbers != list(range(1, len(fixes) + 1)):
                wrong.append(f'{name}: Fixes sind nicht ab 1 durchnummeriert: {numbers}')
            wrong += [f'{NEWS}/{v}/{img} fehlt ({code}.md)' for img in images if not (folder / img).is_file()]
        if wrong:
            continue
        short[folder / 'short.json'] = {
            'new': [{'title': {c: pages[c][0][i][0] for c in langs}, 'text': {c: pages[c][0][i][1] for c in langs}} for i in range(len(de[0]))],
            'fix': [{c: pages[c][1][i] for c in langs} for i in range(len(de[1]))],
        }
        entry['news'] = True
        entry['changes'] = [f'{title}: {first}' for title, first in de[0]] + [f'Fix {i}: {x}' for i, x in enumerate(de[1], 1)]
    if wrong:
        sys.exit('\n'.join(wrong))
    out = {file: json.dumps(x, ensure_ascii=False, indent=2) + '\n' for file, x in short.items()}
    out[path] = json.dumps(data, ensure_ascii=False, indent=4) + ('\n' if text.endswith('\n') else '')
    for file, new in out.items():
        if file.is_file() and file.read_text(encoding='utf-8') == new:
            continue
        changed.append(str(file.relative_to(ROOT)))
        if not check:
            file.write_text(new, encoding='utf-8')
    return f"{', '.join(changed)}: Neuerungen aus {NEWS}/ übernommen" if changed else None


# Datei, Muster (Gruppe 1 = davor, Gruppe 2 = Version, Gruppe 3 = danach)
TARGETS = [
    ('js/core/config.js', r"(export const APP_VERSION = ')([^']+)(')"),
    ('src-tauri/tauri.conf.json', r'(\n  "version": ")([^"]+)(")'),
    ('src-tauri/Cargo.toml', r'(\[package\][^\[]*?\nversion = ")([^"]+)(")'),
    ('src-tauri/Cargo.lock', r'(\nname = "wmap"\nversion = ")([^"]+)(")'),
]


SW = 'sw-app.js'
STAND = r'(\n// Stand: )(\S+)(\n)'


# Seiten und was sonst ohne Verweis gebraucht wird (Manifest, Symbole, Neuigkeiten)
EXTRA = ['./', 'appdata/manifest.json', 'appdata/messages.json', 'appdata/logo.svg', 'appdata/logo.png',
         'appdata/wmap-192.png', 'appdata/wmap-512.png', 'appdata/wmap-maskable-192.png']
REF = [
    re.compile(r'''(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"]+)['"]'''),       # import … from '…', import('…')
    re.compile(r'''@import\s+(?:url\()?\s*['"]?([^'")\s;]+)'''),           # @import
    re.compile(r'''url\(\s*['"]?([^'")]+)['"]?\s*\)'''),                    # url(…)
    re.compile(r'''(?:src|href)\s*=\s*["']([^"'#]+)["']'''),                # src=, href=
    re.compile(r'''new URL\(\s*['"]([^'"]+)['"]\s*,\s*import\.meta\.url'''),  # new URL('…', import.meta.url)
]


def reach(todo):
    """Alle Dateien, die von `todo` aus erreichbar sind"""
    seen = set()
    while todo:
        f = todo.pop()
        if f in seen or not f.is_file():
            continue
        seen.add(f)
        if f.suffix not in ('.html', '.js', '.mjs', '.css'):
            continue
        text = f.read_text(encoding='utf-8', errors='ignore')
        for rx in REF:
            for ref in rx.findall(text):
                ref = ref.split('?')[0].split('#')[0]
                if not ref or re.match(r'^([a-z]+:|//|/|\$\{)', ref, re.I):
                    continue
                # Verweise in wuefl-libs gehen über den Symlink – Pfad über libs/ behalten
                target = Path(os.path.normpath(f.parent / ref))
                # os.path.isfile: Path.is_file() bricht vor Python 3.14 bei zu langen Namen ab („File name too long“)
                if os.path.isfile(target) and ROOT in target.parents:
                    todo.append(target)
    return seen


def app_files():
    """Alle Dateien, die von den Seiten und vom Service Worker aus erreichbar sind – relativ zum Hauptordner"""
    seen = reach(sorted(ROOT.glob('*.html')) + [ROOT / SW])
    files = sorted(str(p.relative_to(ROOT)) for p in seen)
    # Den Service Worker selbst nicht: Den holt und tauscht der Browser (sw.js: nur noch zum Abmelden)
    files = [x for x in files if not x.startswith(('test/', 'src-tauri/', 'bEnd/')) and x not in ('sw.js', SW)]
    lang = sorted(str(p.relative_to(ROOT)) for p in (ROOT / 'appdata/lang').glob('*.json'))
    return EXTRA + lang + [x for x in files if x not in EXTRA and x not in lang]


def write_languages(check):
    """appdata/lang/languages.json: was im Ordner liegt, mit dem Namen aus der Datei"""
    folder = ROOT / 'appdata/lang'
    path = folder / 'languages.json'
    found = [{'code': f.stem, 'name': json.loads(f.read_text(encoding='utf-8'))['_meta']['name']}
             for f in sorted(folder.glob('*.json')) if f != path]
    text = json.dumps(found, ensure_ascii=False, indent=1) + '\n'
    if path.exists() and path.read_text(encoding='utf-8') == text:
        return None
    if not check:
        path.write_text(text, encoding='utf-8')
    return 'appdata/lang/languages.json: Sprachen neu'


LIBS = 'libs/wuefl-libs/'


LIST = 'appdata/sw-files.json'


def file_hashes():
    """Je Datei der Anfang ihres SHA-256 – der Service Worker vergleicht beim Laden (sw-app.js download). Die Liste
    selbst ohne Prüfwert (null): Sie trägt den Hashwert und hinge sonst von sich selbst ab."""
    out = {}
    for rel in app_files():
        f = ROOT / ('index.html' if rel == './' else rel)
        if rel == LIST:
            out[rel] = None
        elif f.is_file():
            out[rel] = hashlib.sha256(f.read_bytes()).hexdigest()[:12]
    return out


def build_of(hashes):
    """Hashwert der Fassung: Prüfsumme über alle Prüfwerte"""
    h = hashlib.sha256()
    for rel, sha in hashes.items():
        if sha:
            h.update(f'{rel}\0{sha}\0'.encode())
    return h.hexdigest()[:10]


def write_files(check, hashes, version, build):
    """appdata/sw-files.json: { version, build, files: { Pfad: Prüfwert } }. Passt beim Laden eine Datei nicht (Upload
    noch nicht fertig), bleibt es bei der alten Fassung."""
    path = ROOT / LIST
    text = json.dumps({'version': version, 'build': build, 'files': hashes}, ensure_ascii=False, indent=0) + '\n'
    old = path.read_text(encoding='utf-8') if path.exists() else ''
    if old == text:
        return None
    # git-release prüft einen Export (git archive) – dort fehlt libs/wuefl-libs
    # (Verweis aufs Nachbarprojekt, in .gitignore). Dann nur den Rest vergleichen.
    if check and not (ROOT / LIBS).is_dir():
        try:
            was = json.loads(old)
            before = {k: v for k, v in was['files'].items() if not k.startswith(LIBS)} if was['version'] == version else None
        except (ValueError, KeyError, TypeError, AttributeError):
            before = None
        if before == {k: v for k, v in hashes.items() if not k.startswith(LIBS)}:
            return None
    if not check:
        path.write_text(text, encoding='utf-8')
    return f'{LIST}: Version {version}, Hashwert {build}'


def write_stand(check):
    """Stand in sw-app.js: Prüfsumme über den Service Worker (ohne den Stand selbst) und alles, was er einbindet"""
    # Im Export von git-release fehlt libs/wuefl-libs – dort lässt sich nichts prüfen
    if check and not (ROOT / LIBS).is_dir():
        return None
    path = ROOT / SW
    text = path.read_text(encoding='utf-8')
    m = re.search(STAND, text)
    if not m:
        sys.exit(f'{SW}: Stand nicht gefunden')
    h = hashlib.sha256((text[:m.start(2)] + text[m.end(2):]).encode())
    for f in sorted(reach([path]) - {path}):
        if f.suffix == '.js':
            h.update(f'{f.relative_to(ROOT)}\0'.encode() + f.read_bytes())
    stand = h.hexdigest()[:10]
    if m.group(2) == stand:
        return None
    if not check:
        path.write_text(text[:m.start(2)] + stand + text[m.end(2):], encoding='utf-8')
    return f'{SW}: Stand {m.group(2)} → {stand}'


SERVER = 'https://app.wuefl.de/wmap/'


def libs_repo():
    """Ordner von wuefl-libs mit Git – im Export von git-release der des Projekts, aus dem es läuft; sonst None"""
    for base in (ROOT, Path.cwd()):
        if (base / LIBS / '.git').exists():
            return base / LIBS
    return None


def libs_warnings():
    """Genutzte Dateien aus wuefl-libs mit dem neuesten Tag und dem Server vergleichen → Zeilen für die Ausgabe"""
    try:
        files = json.loads((ROOT / LIST).read_text(encoding='utf-8'))['files']
    except (OSError, ValueError, KeyError):
        return []
    want = {k[len(LIBS):]: v for k, v in files.items() if k.startswith(LIBS)}
    repo = libs_repo()
    if not want:
        return []

    def git(*args):
        env = {**os.environ, 'GIT_TERMINAL_PROMPT': '0'}
        return subprocess.run(['git', '-C', str(repo), *args], capture_output=True, timeout=10, check=True, env=env).stdout

    def differing(load):
        """Dateien, die beim Laden etwas anderes ergeben; None fehlt dort. Verbindungsfehler gehen an den Aufrufer"""
        with ThreadPoolExecutor(8) as pool:
            got = dict(zip(want, pool.map(load, want)))
        return [k for k, v in got.items() if v is None or hashlib.sha256(v).hexdigest()[:12] != want[k]]

    def names(list_):
        return ', '.join(list_[:4]) + (f' und {len(list_) - 4} weitere' if len(list_) > 4 else '')

    out, tag = [], None
    if repo and repo.parent.parent != ROOT:
        # Im Export vergleicht main() die Bibliothek nicht
        off = differing(lambda k: (repo / k).read_bytes() if (repo / k).is_file() else None)
        if off:
            out.append(f'  ACHTUNG: Hier ist wuefl-libs inzwischen anders als eingetragen ({names(off)}). Auf main: python3 appdata/version.py')
    try:
        if repo:
            refs = git('ls-remote', '--tags', '--refs', '--sort=v:refname', 'https://github.com/zipferlacke/wuefl-libs.git').decode().split()
            tag = refs[-1].rsplit('/', 1)[1] if refs else None
            if tag:
                commit = refs[-2]
                if subprocess.run(['git', '-C', str(repo), 'cat-file', '-e', commit], capture_output=True).returncode:
                    out.append(f'  ACHTUNG: {tag} auf GitHub fehlt hier. In wuefl-libs: git fetch --tags')
                else:
                    def from_tag(k):
                        x = subprocess.run(['git', '-C', str(repo), 'show', f'{commit}:{k}'], capture_output=True)
                        return x.stdout if x.returncode == 0 else None
                    off = differing(from_tag)
                    out.append(f'  ACHTUNG: {tag} auf GitHub ist nicht der Stand von hier ({names(off)}). In wuefl-libs erst git-release machen'
                               if off else f'  {tag} auf GitHub: gleich')
    except (subprocess.SubprocessError, OSError):
        out.append('  GitHub nicht erreichbar, Tag nicht geprüft')

    def from_server(k):
        req = urllib.request.Request(f'{SERVER}{LIBS}{k}', headers={'User-Agent': 'wmap-check/1.0', 'Cache-Control': 'no-cache'})
        try:
            with urllib.request.urlopen(req, timeout=8) as res:
                return res.read()
        except urllib.error.HTTPError as err:
            if err.code == 404:
                return None
            raise
    try:
        off = differing(from_server)
        out.append(f'  ACHTUNG: Auf dem Server liegt ein anderer Stand ({names(off)}). wuefl-libs nach wmap/libs/wuefl-libs hochladen,\n'
                   '           sonst lässt sich die neue Fassung nicht installieren'
                   if off else '  Server: gleich')
    except OSError:
        out.append('  Server nicht erreichbar, nicht geprüft')
    return ['wuefl-libs (die Dateien, die WMap nutzt):'] + out


def main():
    check = '--pruefen' in sys.argv[1:]
    version = target_version()
    off = []
    for rel, pattern in TARGETS:
        path = ROOT / rel
        if not path.exists():
            continue
        text = path.read_text(encoding='utf-8')
        m = re.search(pattern, text)
        if not m:
            sys.exit(f'{rel}: Versionsstelle nicht gefunden')
        if m.group(2) == version:
            continue
        off.append(f'{rel}: {m.group(2)} → {version}')
        if not check:
            path.write_text(text[:m.start(2)] + version + text[m.end(2):], encoding='utf-8')
    news = write_news(check)
    if news:
        off.append(news)
    langs = write_languages(check)
    if langs:
        off.append(langs)
    hashes = file_hashes()
    files = write_files(check, hashes, version, build_of(hashes))
    if files:
        off.append(files)
    stand = write_stand(check)
    if stand:
        off.append(stand)
    if not off:
        print(f'Version {version} steht überall.')
    else:
        print(('Weicht ab:' if check else f'Version {version} eingetragen:') + '\n  ' + '\n  '.join(off))
    if check:
        print('\n'.join(libs_warnings()))
    if not off:
        return 0
    return 1 if check else 0


if __name__ == '__main__':
    sys.exit(main())
