"""Ordner-Abgleich (data/folder.js): Geht mit einer einzelnen Datei etwas nicht, läuft er ohne sie weiter.

1. Eine Datei ist beim Lesen weg, eine lässt sich nicht schreiben: alle anderen kommen an, die beiden werden genannt
2. Geht es wieder, holt der nächste Abgleich alles nach, ohne Doppelte
3. Eine geänderte Datei ist gerade nicht zu lesen: die Tour bleibt
4. Der ganze Ordner ist weg (Cloud nicht erreichbar): der Abgleich bricht ab
"""
import sys
from common import Browser

TEST = r"""
const { folder } = await import('./js/data/folder.js');
localStorage.setItem('wmap.tracks.keep', '"all"');
const { tracks, buildTrack, trackGpx } = await import('./js/data/tracks.js');
const files = new Map(), bad = { read: null, write: null, all: false };
let clock = Date.now();
const missing = (p) => { if (bad.all) throw Object.assign(new Error('offline'), { code: 'offline' }); throw Object.assign(new Error('fehlt ' + p), { code: 'missing' }); };
const hit = (what, p) => bad.all || (bad[what] && p.includes(bad[what]));
const be = {
  strict: true,
  permission: async () => 'granted',
  list: async () => [...files].map(([path, f]) => ({ path, lastModified: f.modified })),
  read: async (p) => { if (hit('read', p) || !files.has(p)) missing(p); return files.get(p).text; },
  write: async (p, text) => { if (hit('write', p)) missing(p); clock += 1000; files.set(p, { text, modified: clock }); return clock; },
  remove: async (p) => { if (bad.all) missing(p); files.delete(p); },
  move: async (p, to) => { if (bad.all || !files.has(p)) missing(p); clock += 1000; files.set(to, { ...files.get(p), modified: clock }); files.delete(p); return clock; },
};
folder._useBackend(be, 'Nextcloud');
const make = (k) => { const pts = []; for (let i = 0; i < 60; i += 1) pts.push([9.9 + i * 0.0005 + k * 0.01, 51.53, Date.UTC(2026, 8, 1 + k, 9, 0, i * 10)]);
  return { ...buildTrack(pts, { kind: 'rec', profile: 'foot', name: 'Weg ' + k }), id: 'weg' + k }; };
for (let k = 1; k <= 6; k += 1) files.set(`Falsch/Weg ${k}.gpx`, { text: trackGpx(make(k)), modified: 1000 });
const count = async () => (await tracks.all()).length;
const gpx = () => [...files.keys()].filter((p) => /Weg \d.*\.gpx$/.test(p)).length;
const out = {};

bad.read = 'Weg 2'; bad.write = 'Weg 4';
await folder.sync();
let i = await folder.info();
out.one = { n: await count(), files: gpx(), skipped: i.skipped.map((p) => p.split('/').pop()).sort(), error: i.error, last: !!i.last };

bad.read = bad.write = null;
await folder.sync();
i = await folder.info();
out.two = { n: await count(), files: gpx(), skipped: i.skipped.length, wrong: [...files.keys()].filter((p) => p.startsWith('Falsch/')).length };

const p3 = [...files.keys()].find((p) => p.includes('Weg 3'));
files.set(p3, { ...files.get(p3), modified: clock += 5000 });
bad.read = 'Weg 3';
await folder.sync(); await folder.sync();
out.three = { n: await count(), files: gpx(), gone: files.get('Gelöscht.json')?.text ?? '' };
bad.read = null;

await tracks.put({ ...(await tracks.get('weg5')), name: 'Neu', updated: Date.now() + 1e4 });
bad.all = true;
out.four = await folder.sync().then(() => 'lief durch', (e) => e.code);
out.fourN = await count();
return out;
"""

with Browser(width=420, height=900) as b:
    b.open('offline.html', wait=2)
    r = b.d.execute_async_script(f"const done = arguments[0]; (async () => {{ {TEST} }})().then(done, (e) => done({{ fehler: String(e?.stack ?? e) }}))")
    print(r)
    checks = {}
    if 'fehler' not in r:
        one, two, three = r['one'], r['two'], r['three']
        checks['1. die anderen kommen an'] = one['n'] == 5 and one['last'] and not one['error']
        checks['1. genannt, was übersprungen wurde'] = len(one['skipped']) == 2
        checks['2. nachgeholt, nichts doppelt'] = two == {'n': 6, 'files': 6, 'skipped': 0, 'wrong': 0}
        checks['3. nicht lesbar heißt nicht gelöscht'] = three['n'] == 6 and three['files'] == 6 and 'weg3' not in three['gone']
        checks['4. ganzer Ordner weg: Abbruch, Touren bleiben'] = r['four'] == 'offline' and r['fourN'] == 6
    for k, v in checks.items():
        print('ok    ' if v else 'FALSCH', k)
    if not checks or not all(checks.values()):
        b.errors.append(('folder_skip', 'Prüfung fehlgeschlagen'))
    sys.exit(b.report())
