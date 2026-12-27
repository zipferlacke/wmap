"""Viele Touren auf einmal (data/incoming.js): sofort in der Liste, eingelesen wird im Hintergrund
1. Ordner mit 40 neuen Dateien: Alle stehen mit Name und Datum da, bevor eine gelesen ist; gefragt wird gleich.
2. „Alle übernehmen“ während des Lesens: ein Durchgang, danach keine Vorab-Zeile mehr und alle Touren da.
3. Eine angetippt, bevor sie eingelesen ist: öffnet sich und wechselt danach auf die fertige Tour.
4. Health Connect: Trainings stehen sofort da, die Strecken folgen, die Messwerte zuletzt.
5. Der schnelle Punktleser liefert dasselbe wie der XML-Leser; Dateien ohne Namen lassen sich einlesen."""
import sys
from common import Browser

FOLDER = r"""
const { folder } = await import('./js/data/folder.js');
const { tracks, buildTrack, trackGpx, parseGpx } = await import('./js/data/tracks.js');
const { incoming } = await import('./js/data/incoming.js');
for (const t of await tracks.all()) await tracks.removeQuiet(t.id);
const files = new Map(); let clock = Date.now(), reads = 0, slow = 120;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const be = {
  permission: async () => 'granted', list: async () => [...files].map(([path, f]) => ({ path, lastModified: f.m })),
  read: async (p) => { if (/gpx$/.test(p)) reads += 1; await wait(slow); if (!files.has(p)) throw new Error('fehlt'); return files.get(p).t; },
  write: async (p, t) => { clock += 1000; files.set(p, { t, m: clock }); return clock; }, remove: async (p) => { files.delete(p); },
};
const N = 40;
for (let k = 0; k < N; k += 1) {
  const p = []; for (let i = 0; i < 300; i += 1) p.push([9.9 + i * 0.0002, 51.5 + k * 0.01, Date.UTC(2025, 0, 1 + k, 7, 0, i * 5), 120, 0, 0]);
  const x = trackGpx({ ...buildTrack(p, { kind: 'gpx', profile: 'foot', name: `Lauf ${k}`, keepAll: true }), id: 'x' }).replace(/<keywords>[^<]*<\/keywords>/, '').replace(/<wmap:track[^>]*\/>/, '');
  files.set(`Uhr/${new Date(Date.UTC(2025, 0, 1 + k)).toISOString().slice(0, 10)} Lauf ${k}.gpx`, { t: x, m: clock += 1000 });
}
folder._useBackend(be, 'Test');
const out = {};
let asked = 0;
addEventListener('wmap:folder-many', (e) => { asked = e.detail.n; });
const job = folder.sync();
await wait(150);
const rows = await incoming.all();
out.first = [rows.length, (await tracks.all()).length, asked, rows.find((x) => x.name === 'Lauf 3')?.start === new Date(2025, 0, 4, 12).getTime(), reads < 10];
const peek = await folder.peek(rows.at(-1).path);
out.peek = [peek.name, peek.length > 1000];
await wait(500);
const before = reads;
await folder.decideNow({ fresh: 'take' });
await job; await wait(600);
out.end = [(await incoming.all()).length, (await tracks.all()).length, reads <= N + 2, before];
reads = 0; const again = await folder.sync();
out.again = [again.imported, again.written, reads];
// Punktleser
const strip = (l) => JSON.stringify(l.map(({ id, updated, ...x }) => x));
const same = (t) => strip(parseGpx(t)) === strip(parseGpx(t, null, false));
const own = [...files.entries()].find(([p]) => /Aufgezeichnete/.test(p))[1].t;
const bare = '<gpx><trk><trkseg><trkpt lat="51" lon="9"><time>2025-01-01T10:00:00Z</time></trkpt><trkpt lat="51.01" lon="9"><time>2025-01-01T10:05:00Z</time></trkpt></trkseg></trk></gpx>';
out.parse = [same(own), same(bare), parseGpx(bare).length];
for (const t of await tracks.all()) await tracks.removeQuiet(t.id);
return out;
"""

# Health Connect der App, vor dem Laden der Seite nachgestellt
PLUGIN = r"""() => { const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.UTC(2025, 5, 1, 7), log = [];
const sessions = Array.from({ length: 12 }, (_, k) => ({ id: `h${k}`, type: 'running', title: k ? null : 'Morgenlauf', start: t0 + k * 864e5, end: t0 + k * 864e5 + 1500e3, app: 'com.strava', route: k === 5 ? 'consent' : 'data' }));
window.__TAURI__ = { core: { invoke: async (cmd, a) => {
  const c = cmd.split('|')[1]; log.push(c);
  if (c === 'status') return { available: true, granted: ['android.permission.health.READ_EXERCISE'] };
  if (c === 'sessions') return { sessions };
  const s = sessions.find((x) => x.id === a?.id);
  if (c === 'route') { await wait(80); return { points: Array.from({ length: 300 }, (_, i) => [9.9 + i * 0.0002, 51.5 + s.start % 97 / 1e4, null, s.start + i * 5000]) }; }
  if (c === 'samples') { await wait(80); return { hr: Array.from({ length: 50 }, (_, i) => [a.start + 60000 + i * 30000, 130]) }; }
  return {};
} } };
Object.assign(window, { log, sessions });
Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => 'Android', configurable: true }); }"""

HEALTH = r"""
const { tracks } = await import('./js/data/tracks.js');
const { incoming } = await import('./js/data/incoming.js');
const { syncHealth, peekHealth } = await import('./js/services/health.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { log, sessions } = window;
const job = syncHealth({ quiet: true });
await wait(350);
const rows = await incoming.all();
const out = { first: [rows.length, rows.some((x) => x.name === 'Morgenlauf'), log.includes('samples')] };
const one = await peekHealth(rows.at(-1).session);
out.peek = [one.name, one.hr?.length > 0];
const r = await job; await wait(500);
const all = await tracks.all();
out.end = [(await incoming.all()).length, all.length, r.added, all.every((t) => t.hr?.some((v) => v === 130))];
for (const t of all) await tracks.removeQuiet(t.id);
delete window.__TAURI__;
return out;
"""

bad = []


def ok(name, good, info=''):
    print('ok    ' if good else 'FALSCH', name, info if not good else '')
    if not good:
        bad.append(name)


def call(b, code):
    return b.d.execute_async_script('const done = arguments[arguments.length - 1]; (async () => {' + code + '})().then(done, (e) => done("FEHLER " + e + e.stack))')


with Browser(412, 915, page=True) as b:
    b.open('settings.html', 2)
    r = call(b, FOLDER)
    print(r)
    if isinstance(r, dict):
        ok('40 Dateien sofort mit Name und Datum da, keine Tour gelesen, Frage kommt gleich', r['first'] == [40, 0, 40, True, True], r['first'])
        ok('eine einzelne vorab geöffnet', r['peek'][1], r['peek'])
        ok('ein Durchgang, alle da, keine Vorab-Zeile übrig', r['end'][:3] == [0, 40, True], r['end'])
        ok('danach nichts zu tun', r['again'] == [0, 0, 0], r['again'])
        ok('Punktleser wie der XML-Leser, auch ohne Namen', r['parse'] == [True, True, 1], r['parse'])
    else:
        bad.append('Ordner')
    b.d.script.add_preload_script(PLUGIN)
    b.open('settings.html', 2)
    r = call(b, HEALTH)
    print(r)
    if isinstance(r, dict):
        ok('Trainings sofort da (ohne das, was eine Freigabe braucht), noch keine Messwerte geholt', r['first'] == [11, True, False], r['first'])
        ok('eines vorab geöffnet, mit Puls', r['peek'][1], r['peek'])
        ok('alle übernommen, mit Puls, keine Vorab-Zeile übrig', r['end'] == [0, 11, 11, True], r['end'])
    else:
        bad.append('Health Connect')
    sys.exit(b.report() or bool(bad))
