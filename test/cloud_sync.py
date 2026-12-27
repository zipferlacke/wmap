"""Cloud statt Ordner (data/cloud.js, ui/cloud-connect.js), die Cloud hier im Speicher der Seite: Was sonst bEnd/webdav.php
beantwortet, kommt aus einem nachgestellten Nextcloud (Ordner haben ein ETag, das sich mit jeder Datei darin ändert).
1. Adressen: aus dem Browser kopiert, mit und ohne https, HiDrive, http wird abgelehnt.
2. Dialog: falsches Passwort steht als Fehler darin, Eingaben bleiben; Ordner aussuchen und anlegen, ganz oben geht nicht.
3. Verbinden: die Touren liegen danach im gewählten Ordner, sonst nirgends.
4. Nichts Neues: nur der oberste Ordner wird angesehen (ETag).
5. Gelöscht: kommt in den Papierkorb; nach 30 Tagen wird er geleert, vorher nicht.
6. Ein Unterordner antwortet nicht: Abgleich bricht ab, keine Tour verschwindet.
7. Lesezeichen gerade nicht lesbar: Abgleich bricht ab, die Datei in der Cloud bleibt, wie sie ist.
8. Ein anderes Gerät schreibt dazwischen: noch einmal mit dessen Stand, nichts geht verloren.
9. Neues Passwort für denselben Ordner: keine Datei wird noch einmal gelesen."""
import json
import sys
from common import Browser

TEST = r"""
const { makeCloud } = await import('./js/data/cloud.js');
const { folder } = await import('./js/data/folder.js');
const { tracks, buildTrack } = await import('./js/data/tracks.js');
localStorage.setItem('wmap.tracks.keep', '"all"');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 15000) => { for (let i = 0; i < ms / 100; i += 1) { const v = await fn(); if (v) return v; await wait(100); } throw new Error('wartet vergeblich: ' + fn); };
const out = {};

// ── Nachgestelltes Nextcloud ──
const ROOT = 'https://cloud.example.org/remote.php/dav/files/anna/';
const nodes = new Map([['', { dir: true, etag: 'e0' }], ['Dokumente', { dir: true, etag: 'e1' }]]);
let clock = Date.UTC(2026, 11, 1), count = 1, log = [], fault = null, password = 'richtig ü';
const up = (p) => p.split('/').slice(0, -1).join('/');
const touch = (p) => { for (let x = p; ; x = up(x)) { if (nodes.has(x)) nodes.get(x).etag = `e${count += 1}`; if (!x) break; } };
const put = (p, text) => { clock += 1000; nodes.set(p, { text, modified: clock }); touch(p); };
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
const one = (p) => { const n = nodes.get(p); return `<d:response><d:href>/remote.php/dav/files/anna/${enc(p)}${n.dir && p ? '/' : ''}</d:href><d:propstat><d:prop><d:resourcetype>${n.dir ? '<d:collection/>' : ''}</d:resourcetype><d:getetag>&quot;${n.etag}&quot;</d:getetag><d:getlastmodified>${new Date(n.modified ?? clock).toUTCString()}</d:getlastmodified></d:prop></d:propstat></d:response>`; };
const no = (status, error) => new Response(JSON.stringify({ error }), { status });
const real = window.fetch;
window.fetch = async (url, init) => {
  if (!String(url?.url ?? url).includes('bEnd/webdav.php')) return real(url, init);
  const h = init.headers, m = h['X-Dav-Method'], at = (u) => decodeURIComponent(u.slice(ROOT.length)).replace(/\/$/, '');
  if (!h['X-Dav-Url'].startsWith(ROOT)) return no(404, 'missing');
  if (new TextDecoder().decode(Uint8Array.from(atob(h['X-Dav-Auth']), (c) => c.charCodeAt(0))) !== `anna:${password}`) return no(401, 'denied');
  const p = at(h['X-Dav-Url']);
  log.push(`${m} ${p}`);
  const f = fault?.(m, p); if (f) return no(...f);
  const n = nodes.get(p);
  if (m === 'PROPFIND') return n?.dir ? new Response(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${one(p)}${[...nodes.keys()].filter((x) => x && up(x) === p).map(one).join('')}</d:multistatus>`) : no(404, 'missing');
  if (m === 'GET') return n && !n.dir ? new Response(n.text) : no(404, 'missing');
  if (m !== 'DELETE' && !nodes.has(up(m === 'MOVE' ? at(h['X-Dav-Target']) : p))) return no(409, 'no_parent');
  if (m === 'PUT') {
    const e = h['X-Dav-Etag'];
    if ((e === '*new' && n) || (e && e !== '*new' && n?.etag !== e)) return no(412, 'changed');
    put(p, new TextDecoder().decode(init.body));
    return new Response(JSON.stringify({ etag: nodes.get(p).etag, modified: clock }));
  }
  if (m === 'MKCOL') { if (n) return no(405, 'exists'); nodes.set(p, { dir: true }); touch(p); return new Response(''); }
  if (!n) return no(404, 'missing');
  nodes.delete(p); touch(up(p));
  if (m === 'MOVE') { const to = at(h['X-Dav-Target']); nodes.set(to, n); touch(to); }
  return new Response('');
};
const files = () => [...nodes].filter(([, n]) => !n.dir).map(([p]) => p).sort();
const names = async () => (await tracks.all()).map((x) => x.name).sort();
const make = (id, name, day) => tracks.put({ ...buildTrack(Array.from({ length: 60 }, (_, i) => [9.9 + i * 0.0006 + day * 0.01, 51.5, Date.UTC(2026, 10, day, 8, 0, i * 10)]), { kind: 'rec', profile: 'foot', name, keepAll: true }), id });
const fails = async () => { try { await folder.sync(); return null; } catch (e) { return e.message; } };

// ── 1. ──
const root = (o) => { try { return makeCloud({ user: 'anna', password: 'x', type: 'nextcloud', ...o }).root; } catch (e) { return e.code; } };
out.one = [root({ server: 'cloud.example.org' }), root({ server: 'https://cloud.example.org/index.php/apps/files/files/12?dir=/' }), root({ server: 'https://example.org/nc/login' }),
  root({ server: `${ROOT}` }), root({ type: 'hidrive' }), root({ type: 'webdav', server: 'https://dav.example.org/anna' }), root({ server: 'http://cloud.example.org' }), root({ server: '' })];

// ── 2. ──
for (const x of await tracks.all()) await tracks.removeQuiet(x.id);
await make('ta', 'Harzrunde', 3); await make('tb', 'Leinerunde', 6);
const box = (c) => document.querySelector(`dialog.${c}[open]`);
await until(() => document.querySelector('[data-act=cloud]'));
document.querySelector('[data-act=cloud]').click();
const dlg = await until(() => box('cloud-connect'));
const set = (n, v) => { dlg.querySelector(`[name=${n}]`).value = v; };
set('server', 'cloud.example.org'); set('user', 'anna'); set('password', 'falsch');
dlg.querySelector('.primary').click();
out.twoWrong = await until(() => dlg.querySelector('.cloud-problem').textContent);
await until(() => !dlg.querySelector('.primary').disabled);
out.twoKept = dlg.querySelector('[name=server]').value;
set('password', password);
dlg.querySelector('[data-pick]').click();
const pick = await until(() => box('cloud-pick'));
await until(() => pick.querySelector('.cloud-entries [data-open=Dokumente]'));
out.twoTop = pick.querySelector('.primary').disabled;
pick.querySelector('.cloud-entries [data-open=Dokumente]').click();
await until(() => !pick.querySelector('.primary').disabled);
pick.querySelector('[data-new]').click();
const make2 = await until(() => [...document.querySelectorAll('dialog.confirm[open]')].find((d) => d !== dlg && d !== pick));
await wait(400);
(make2.querySelector('.dialog_submit') ?? make2.querySelector('.primary')).click();
await until(() => nodes.has('Dokumente/WMap') && pick.querySelector('[data-open="Dokumente/WMap"][aria-current]') && !pick.querySelector('.primary').disabled);
pick.querySelector('.primary').click();
await until(() => !box('cloud-pick'));
await until(() => !dlg.querySelector('.primary').disabled);
out.twoPath = dlg.querySelector('[name=path]').value;
dlg.querySelector('.primary').click();

// ── 3. ──
await until(async () => (await folder.info()).last);
out.three = files();
out.threeName = (await folder.info()).name;

// ── 4. ──
await folder.sync();
log = [];
out.four = await folder.sync();
out.fourLog = [...log];

// ── 5. ──
const trash = () => files().filter((p) => p.includes('/.wmap/Papierkorb/'));
await tracks.remove('tb');
await folder.sync();
out.five = [trash().map((p) => p.replace(/\d{13}/, 'Zeit')), files().filter((p) => /\/\d{4}-.*gpx$/.test(p) && !p.includes('.wmap')).length];
const { store } = await import('./js/data/db.js');
nodes.set(`Dokumente/WMap/.wmap/Papierkorb/${Date.now() - 31 * 86400000} alt.gpx`, { text: 'x', modified: 1, etag: 'alt' });
await store('kv').remove('cloud-trash');
await folder.sync();
await wait(500);
out.fiveAfter = trash().length;

// ── 6. ──
await make('tc', 'Werrarunde', 9); await folder.sync();
await store('kv').remove('cloud-dirs');
const c1 = (await folder.info()).cloud;
fault = (m, p) => (m === 'PROPFIND' && p.endsWith('November') ? [502, 'offline'] : null);
touch('Dokumente/WMap/Aufgezeichnete Touren/2026/11 November');
out.six = await fails();
fault = null;
out.sixNames = await names();
await folder.sync();
out.sixAfter = await names();

// ── 7. ──
const marks = 'Dokumente/WMap/Lesezeichen.json';
put(marks, JSON.stringify({ ...JSON.parse(nodes.get(marks)?.text ?? '{}'), vomAnderenGeraet: true }));
const before = nodes.get(marks).text;
fault = (m, p) => (m === 'GET' && p === marks ? [502, 'offline'] : null);
out.seven = await fails();
fault = null;
out.sevenSame = nodes.get(marks).text === before;

// ── 8. ──
await folder.sync();
const list = 'Dokumente/WMap/Inhalt.json';
await make('td', 'Fuldarunde', 12);
let once = true;
fault = (m, p) => {
  if (once && m === 'PUT' && p === list) { once = false; const d = JSON.parse(nodes.get(list).text); d.files['Geplante Touren/Fremd.gpx'] = { id: 'fremd', kind: 'tour', hash: 'h', rev: 1 }; put(list, JSON.stringify(d)); }
  return null;
};
out.eight = await fails();
fault = null;
out.eightFiles = Object.values(JSON.parse(nodes.get(list).text).files).map((x) => x.id).sort();
out.eightCount = files().filter((p) => p.includes('Fuldarunde')).length;

// ── 9. ──
password = 'neu';
out.nineDenied = await fails();
log = [];
await folder.connect({ cloud: { ...c1, password } });
out.nineRead = log.filter((x) => x.startsWith('GET') && x.endsWith('.gpx'));
out.nineNames = await names();
await folder.disconnect();
for (const x of await tracks.all()) await tracks.removeQuiet(x.id);
localStorage.removeItem('wmap.tracks.keep');
window.fetch = real;
return out;
"""

with Browser(page=True) as b:
    b.open('sync.html', wait=3)
    r = b.d.execute_async_script("const done = arguments[arguments.length - 1]; (async () => {" + TEST + "})().then(done, (e) => done('FEHLER ' + e + ' ' + e.stack));")
    if not isinstance(r, dict):
        print(r)
        sys.exit(1)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    nc = 'https://cloud.example.org/remote.php/dav/files/anna/'
    checks = {
        '1. Adressen': r['one'] == [nc, nc, 'https://example.org/nc/remote.php/dav/files/anna/', nc, 'https://webdav.hidrive.ionos.com/', 'https://dav.example.org/anna/', 'https', 'address'],
        '2. falsches Passwort: Fehler im Dialog, Eingaben bleiben': 'Passwort' in r['twoWrong'] and r['twoKept'] == 'cloud.example.org',
        '2. Ordner aussuchen und anlegen, ganz oben geht nicht': r['twoTop'] and r['twoPath'] == 'Dokumente/WMap',
        '3. alles liegt im gewählten Ordner': sum(p.endswith('.gpx') for p in r['three']) == 2 and all(p.startswith('Dokumente/WMap/') for p in r['three']) and r['threeName'] == 'Nextcloud › Dokumente/WMap',
        '4. nichts Neues: ein Ordner angesehen, keine Tour gelesen': [x for x in r['fourLog'] if x.startswith('PROPFIND')] == ['PROPFIND Dokumente/WMap'] and not any('.gpx' in x for x in r['fourLog']),
        '5. gelöscht → Papierkorb': len(r['five'][0]) == 1 and r['five'][0][0].startswith('Dokumente/WMap/.wmap/Papierkorb/Zeit ') and r['five'][1] == 1,
        '5. nach 30 Tagen weg, jüngere bleiben': r['fiveAfter'] == 1,
        '6. Unterordner antwortet nicht → abgebrochen, nichts verschwindet': bool(r['six']) and r['sixNames'] == r['sixAfter'] == ['Harzrunde', 'Werrarunde'],
        '7. Lesezeichen nicht lesbar → abgebrochen, Datei bleibt': bool(r['seven']) and r['sevenSame'],
        '8. dazwischengeschrieben → noch einmal, beides da': r['eight'] is None and 'fremd' in r['eightFiles'] and 'td' in r['eightFiles'] and r['eightCount'] == 1,
        '9. neues Passwort, gleicher Ordner → keine Tour neu gelesen': bool(r['nineDenied']) and r['nineRead'] == [] and r['nineNames'] == ['Fuldarunde', 'Harzrunde', 'Werrarunde'],
    }
    for k, v in checks.items():
        print(('ok    ' if v else 'FALSCH') + ' ' + k)
    if not all(checks.values()):
        sys.exit(1)
    sys.exit(b.report())
