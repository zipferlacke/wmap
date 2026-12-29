/**
 * Cloud statt Ordner auf dem Gerät: derselbe Abgleich (data/folder.js), nur liegt der Ordner in der Cloud. Geht damit
 * auch dort, wo der Browser keine Ordner öffnen kann (Firefox, Safari).
 *
 * Nextcloud, HiDrive und andere sprechen WebDAV. Die App spricht direkt mit der Cloud (services/fetch.js native) – die
 * darf dann auch nur im eigenen Netz erreichbar sein. Der Browser lässt das nicht zu (CORS), dort geht jede Anfrage
 * über bEnd/webdav.php, und der Server reicht nur durch.
 *
 * Zugang (in der Datenbank dieses Geräts, conf.cloud): { type, server, root, user, password, path, name } – `server`: wie
 * eingegeben, `root`: Adresse ganz oben in der Cloud, `path`: der gewählte Ordner darin.
 *
 *   makeCloud(eingaben)           Eingaben aus dem Dialog → Zugang (wirft bei einer unbrauchbaren Adresse)
 *   cloudBackend(zugang)          { permission, list, read, bytes, write, remove, move } wie die Ordner in folder.js
 *   sharedFolder(link)            geteilter Ordner (Nextcloud) → Zugang ohne Konto, nur lesen
 *   checkCloud(zugang)            geht er? → Zugang
 *   browse(zugang, pfad)          Unterordner [Name] – für die Auswahl (ui/cloud-connect.js), von ganz oben
 *   createFolder(zugang, pfad)    Ordner anlegen, von ganz oben
 *   shareFile(zugang, pfad)       Freigabelink für eine Datei (nur Nextcloud, nur lesen), Pfad ab dem gewählten Ordner
 *
 * Damit nichts verloren geht:
 *   - Fehlt beim Auflisten auch nur ein Unterordner, scheitert das Ganze: Eine unvollständige Liste hielte der Abgleich
 *     für gelöschte Dateien
 *   - Überschrieben wird nur die Fassung, die aufgelistet wurde (ETag). Kam ein anderes Gerät dazwischen, meldet
 *     schreiben „changed“, und der Abgleich fängt noch einmal an
 *   - Gelöschtes kommt nach „.wmap/Papierkorb/“ und bleibt dort 30 Tage
 */
import { parseXml } from '../core/xml.js';
import { store } from './db.js';
import { PUBLIC_URL } from '../core/public-url.js';
import { native } from '../services/fetch.js';
import { t } from '../core/i18n-text.js';

const kv = store('kv');
const web = /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost';
const PROXY = web ? new URL('bEnd/webdav.php', location.href.replace(/[^/]*$/, '')).href : `${PUBLIC_URL}bEnd/webdav.php`;
const TIMEOUT_MS = 60000;
const PARALLEL = 5;
const MAX_DEPTH = 6;               // wie beim Ordner auf dem Gerät: tiefer sucht WMap nicht
const MAX_FOLDERS = 400;
const TRASH = '.wmap/Papierkorb';
const TRASH_MS = 30 * 24 * 3600 * 1000;
const FULL_MS = 60 * 60 * 1000;    // so oft wenigstens jeden Ordner wirklich ansehen

/** Anbieter in der Reihenfolge der Auswahl: Name (null: übersetzt) und Eingabefelder */
export const CLOUDS = {
  nextcloud: { label: 'Nextcloud', needs: ['server', 'user', 'password'] },
  hidrive: { label: 'IONOS HiDrive', needs: ['user', 'password'] },
  webdav: { label: null, needs: ['server', 'user', 'password'] },
};
export const cloudLabel = (type) => CLOUDS[type]?.label ?? t('sync.cloud.other');

/** `code`: siehe bEnd/webdav.php, Texte unter sync.cloud.error */
export class CloudError extends Error {
  constructor(code, more = {}) { super(t(`sync.cloud.error.${code}`, more)); this.code = code; }
}

const clean = (path) => String(path ?? '').split('/').map((x) => x.trim()).filter((x) => x && x !== '.' && x !== '..').join('/');
const enc = (path) => path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
const join = (...p) => p.filter(Boolean).join('/');
const dirOf = (path) => path.split('/').slice(0, -1).join('/');

export function makeCloud({ type, server, user, password, path }) {
  const name = String(user ?? '').trim();
  const cloud = { type, path: clean(path), name: cloudLabel(type) };
  Object.assign(cloud, { server: String(server ?? '').trim(), user: name, password: String(password ?? '') });
  if (type === 'hidrive') return { ...cloud, root: 'https://webdav.hidrive.ionos.com/' };
  const text = String(server ?? '').trim();
  let url;
  try { url = new URL(/^\w+:\/\//.test(text) ? text : `https://${text}`); } catch { throw new CloudError('address'); }
  if (url.protocol !== 'https:') throw new CloudError('https');
  if (!text || !url.hostname.includes('.')) throw new CloudError('address');
  // Aus dem Browser kopiert steht oft noch /apps/files … dahinter
  let root = `${url.origin}${url.pathname}`.replace(/\/+$/, '');
  if (type === 'nextcloud') {
    root = root.replace(/\/(index\.php\/)?(apps|login|settings|f|s)(\/.*)?$/, '').replace(/\/index\.php$/, '');
    if (!root.includes('/remote.php/')) root += `/remote.php/dav/files/${encodeURIComponent(name)}`;
  }
  return { ...cloud, name: type === 'webdav' ? url.hostname : cloud.name, root: `${root}/` };
}

/** Link zu einem geteilten Ordner in Nextcloud (…/s/Kennung) → Zugang ohne Konto, nur zum Lesen; null: kein solcher Link */
export function sharedFolder(link, password = '') {
  let u; try { u = new URL(String(link).trim()); } catch { return null; }
  const s = u.protocol === 'https:' && u.pathname.match(/^(.*?)(?:\/index\.php)?\/s\/([A-Za-z0-9]{8,})(?:\/.*)?$/);
  return s ? { type: 'webdav', name: u.hostname, server: `${u.origin}${s[1]}`, root: `${u.origin}${s[1]}/public.php/webdav/`, user: s[2], password, path: '', readonly: true } : null;
}

/* ── WebDAV ───────────────────────────────────────────────────────────────── */

const b64 = (text) => { let s = ''; for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b); return btoa(s); };

const PROPS = '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getetag/><d:getlastmodified/><d:getcontentlength/></d:prop></d:propfind>';
const FORM = 'application/x-www-form-urlencoded', SHARES = '/ocs/v2.php/apps/files_sharing/api/v1/shares';
const CODES = { 401: 'denied', 403: 'readonly', 404: 'missing', 409: 'no_parent', 412: 'changed', 423: 'locked', 507: 'full' };

/** Dasselbe wie bEnd/webdav.php, nur direkt vom Gerät → Bytes; null: kann diese App nicht */
async function direct(cloud, method, url, { body, etag, target }) {
  // Endgültig löschen: nur ein einzelner Eintrag direkt im Papierkorb
  if (method === 'DELETE' && !/\/\.wmap\/Papierkorb\/[^/?]+$/.test(url)) throw new CloudError('status', { status: 400 });
  const base = { 'X-Requested-With': 'XMLHttpRequest', Authorization: `Basic ${b64(`${cloud.user}:${cloud.password}`)}` };
  const ask = async (m, more, content = null) => {
    try { return await native(url, { method: m, headers: { ...base, ...more }, body: content, open: true }); } catch (err) {
      throw new CloudError(err.code === 'large' ? 'large' : err.code === 'address' ? 'address' : 'offline');
    }
  };
  const list = (depth) => ask('PROPFIND', { Depth: depth, 'Content-Type': 'application/xml; charset=utf-8' }, PROPS);
  const r = method === 'PROPFIND' ? await list('1')
    : method === 'PUT' ? await ask('PUT', { 'Content-Type': 'application/octet-stream', ...(etag === '*new' ? { 'If-None-Match': '*' } : etag ? { 'If-Match': `"${etag}"` } : {}) }, typeof body === 'string' ? body : new Uint8Array(body))
      : method === 'MOVE' ? await ask('MOVE', { Destination: cloud.root + enc(target), Overwrite: 'F' }) : await ask(method, {});
  if (!r) return null;
  const { status, headers: h } = r;
  if (status === 403 && ['PROPFIND', 'GET'].includes(method)) throw new CloudError('denied');
  if (status === 503 && (h['x-nextcloud-maintenance-mode'] === '1' || /maintenance mode/i.test(new TextDecoder().decode(r.bytes)))) throw new CloudError('maintenance');
  if (status === 405 && method === 'MKCOL') throw new CloudError('exists');
  if (CODES[status]) throw new CloudError(status === 412 && method === 'MOVE' ? 'exists' : CODES[status]);
  if (status < 200 || status >= 300) throw new CloudError('status', { status });
  if (method !== 'PUT') return r.bytes;
  // Neue Fassung und Zeit gleich mitgeben – der Abgleich erkennt daran seine eigene Datei wieder
  const p = await list('0').catch(() => null);
  let etagNow = '', modified = 0;
  if (p?.status >= 200 && p.status < 300) {
    const every = [...parseXml(new TextDecoder().decode(p.bytes)).getElementsByTagName('*')], text = (n) => every.find((x) => x.localName === n)?.textContent.trim() ?? '';
    etagNow = text('getetag'); modified = Date.parse(text('getlastmodified')) || 0;
  }
  const clean = (e) => e.trim().replace(/^W\//, '').replaceAll('"', '').trim().replace(/-gzip$/, '');
  return new TextEncoder().encode(JSON.stringify({ etag: clean(etagNow || h['oc-etag'] || h.etag || ''), modified }));
}

async function dav(cloud, method, path, { body, etag, target, folder = false, last = false } = {}) {
  const url = cloud.root + enc(path) + (folder && path ? '/' : '');
  if (!last) { const got = await direct(cloud, method, url, { body, etag, target }); if (got) return got; }
  const res = await fetch(PROXY, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS), body,
    keepalive: last,   // auch fertig werden, wenn die Seite gerade zugeht
    headers: {
      'Content-Type': 'application/octet-stream', 'X-Dav-Method': method, 'X-Dav-Url': url, 'X-Dav-Auth': b64(`${cloud.user}:${cloud.password}`),
      ...(etag ? { 'X-Dav-Etag': etag } : {}), ...(target !== undefined ? { 'X-Dav-Target': cloud.root + enc(target) } : {}),
    },
  }).catch(() => { throw new CloudError('offline'); });
  if (res.ok) return new Uint8Array(await res.arrayBuffer());
  const e = await res.json().catch(() => ({}));
  throw new CloudError(typeof e.error === 'string' ? e.error : 'status', { status: e.status ?? res.status });
}

/** Antwort auf PROPFIND → { etag (des Ordners selbst), entries: [{ name, dir, etag, modified }] } */
export function parseListing(xml) {
  const doc = parseXml(xml);
  const every = [...doc.getElementsByTagName('*')];
  if (!every.some((x) => x.localName === 'multistatus')) throw new CloudError('answer');
  const all = every.filter((x) => x.localName === 'response').map((r) => {
    const inner = [...r.getElementsByTagName('*')];
    const text = (n) => inner.find((x) => x.localName === n)?.textContent.trim() ?? '';
    // Manche Server schreiben „@“ als %40, andere nicht: Verglichen werden darum die einzelnen Namen
    const parts = new URL(text('href'), 'https://cloud/').pathname.split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    return { depth: parts.length, name: parts.at(-1) ?? '', dir: inner.some((x) => x.localName === 'collection'),
      etag: text('getetag').replace(/^W\//, '').replaceAll('"', '').replace(/-gzip$/, ''), modified: Date.parse(text('getlastmodified')) || 0 };
  });
  if (!all.length) throw new CloudError('answer');
  // Der Ordner selbst steht mit in der Liste, eine Ebene höher als sein Inhalt
  const top = Math.min(...all.map((x) => x.depth));
  return { etag: all.find((x) => x.depth === top)?.etag ?? '', entries: all.filter((x) => x.depth === top + 1 && x.name && x.name !== '.' && x.name !== '..').map(({ depth, ...x }) => x) };
}

const webdav = (cloud) => ({
  dir: async (path) => parseListing(new TextDecoder().decode(await dav(cloud, 'PROPFIND', path, { folder: true }))),
  get: (path) => dav(cloud, 'GET', path),
  /** `etag`: Fassung, die ersetzt werden darf; '*new': darf es noch nicht geben; '': egal → { etag, modified } */
  put: async (path, body, etag, last) => JSON.parse(new TextDecoder().decode(await dav(cloud, 'PUT', path, { body, etag, last }))),
  mkdir: (path) => dav(cloud, 'MKCOL', path, { folder: true }),
  move: (from, to) => dav(cloud, 'MOVE', from, { target: to }),
  erase: (path) => dav(cloud, 'DELETE', path),
  // Nextcloud ändert mit einer Datei auch das ETag aller Ordner darüber: Unverändertes muss man nicht noch einmal ansehen
  deepEtag: cloud.type === 'nextcloud',
});

/** Freigabelink bei Nextcloud: jeder mit dem Link, nur lesen, nur diese Datei → Adresse */
export async function shareFile(cloud, path) {
  if (cloud.type !== 'nextcloud') throw new CloudError('share');
  const server = cloud.root.replace(/\/remote\.php\/.*$/, ''), full = `/${join(cloud.path, path)}`;
  const body = String(new URLSearchParams({ path: full, shareType: '3', permissions: '1' }));
  const head = { 'OCS-APIRequest': 'true', Accept: 'application/json', Authorization: `Basic ${b64(`${cloud.user}:${cloud.password}`)}` };
  let r = await native(`${server}${SHARES}?format=json`, { method: 'POST', headers: { ...head, 'Content-Type': FORM }, body, open: true }).catch(() => { throw new CloudError('offline'); });
  if (!r) {
    const res = await fetch(PROXY, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'X-Dav-Method': 'SHARE', 'X-Dav-Url': `${server}${SHARES}`, 'X-Dav-Target': encodeURIComponent(full), 'X-Dav-Auth': b64(`${cloud.user}:${cloud.password}`) } }).catch(() => { throw new CloudError('offline'); });
    r = { status: res.status, bytes: new Uint8Array(await res.arrayBuffer()) };
  }
  let url = '';
  try { url = JSON.parse(new TextDecoder().decode(r.bytes)).ocs.data.url; } catch { /* keine brauchbare Antwort */ }
  if (typeof url !== 'string' || !url.startsWith('https://')) throw new CloudError(r.status === 401 ? 'denied' : 'share');
  return url;
}

const driverOf = (cloud) => webdav(cloud);

/* ── Gemeinsames ──────────────────────────────────────────────────────────── */

/** Ordner samt den fehlenden darüber anlegen; gibt es ihn schon, ist das auch gut */
async function ensure(drv, path) {
  if (!path) return;
  try { await drv.mkdir(path); } catch (err) {
    if (err.code === 'exists') return;
    if (!['no_parent', 'missing'].includes(err.code) || !dirOf(path)) throw err;
    await ensure(drv, dirOf(path));
    await drv.mkdir(path).catch((e) => { if (e.code !== 'exists') throw e; });
  }
}
const withParent = async (drv, path, fn) => {
  try { return await fn(); } catch (err) {
    if (!['no_parent', 'missing'].includes(err.code) || !dirOf(path)) throw err;
    await ensure(drv, dirOf(path));
    return fn();
  }
};

/**
 * Geht der Zugang? Wirft sonst. Nextcloud mit E-Mail-Adresse angemeldet: Unter dem Namen gibt es dort keinen Ordner,
 * die ältere Adresse kommt ohne ihn aus. → Zugang, mit dem es geht
 */
export async function checkCloud(cloud) {
  try { await webdav(cloud).dir(''); return cloud; } catch (err) {
    if (cloud.type !== 'nextcloud' || err.code !== 'missing' || !cloud.root.includes('/dav/files/')) throw err;
    const old = { ...cloud, root: cloud.root.replace(/\/dav\/files\/.*$/, '/webdav/') };
    await webdav(old).dir('');
    return old;
  }
}

export async function browse(cloud, path = '') {
  return (await driverOf(cloud).dir(path)).entries.filter((x) => x.dir && !x.name.startsWith('.')).map((x) => x.name).sort((a, b) => a.localeCompare(b));
}
export const createFolder = (cloud, path) => ensure(driverOf(cloud), clean(path));

const backends = new Map();
/** Zugang zum gewählten Ordner – je Ordner nur einer, er merkt sich die Fassungen der Dateien */
export function cloudBackend(cloud) {
  const key = [cloud.type, cloud.root, cloud.user, cloud.password, cloud.path].join('\n');
  if (!backends.has(key)) backends.set(key, makeBackend(cloud));
  return backends.get(key);
}

function makeBackend(cloud) {
  const drv = driverOf(cloud);
  const at = (path) => join(cloud.path, path);
  const seen = new Map();          // Pfad → { etag, modified } wie zuletzt aufgelistet bzw. geschrieben
  let listed = false;
  const DIRS = 'cloud-dirs', id = [cloud.type, cloud.root, cloud.user, cloud.path].join('\n');
  let dirs = null, full = 0;       // Ordner → { etag, entries }: spart Anfragen (deepEtag)

  async function list() {
    if (drv.deepEtag && !dirs) {
      const kept = await kv.get(DIRS).catch(() => null);
      dirs = new Map(kept?.for === id ? kept.dirs : []);
      full = kept?.for === id ? kept.full : 0;
    }
    const trust = drv.deepEtag && Date.now() - full < FULL_MS;
    const files = [], next = new Map();
    let count = 0;
    const take = async (path, etag, depth) => {
      const old = trust && etag ? dirs.get(path) : null;
      let d = old?.etag === etag ? old : null;
      if (!d) {
        count += 1;
        if (count > MAX_FOLDERS) throw new CloudError('too_many_folders');
        d = await drv.dir(at(path));
      }
      next.set(path, d);
      const below = [];
      for (const x of d.entries) {
        if (x.name.startsWith('.')) continue;
        const p = join(path, x.name);
        if (x.dir) { if (depth < MAX_DEPTH) below.push([p, x.etag, depth + 1]); } else files.push({ path: p, lastModified: x.modified, etag: x.etag });
      }
      return below;
    };
    // Mehrere Ordner zugleich; der erste Fehler bricht alles ab
    let queue = await take('', null, 1);
    while (queue.length) {
      const now = queue.splice(0, PARALLEL);
      queue.push(...(await Promise.all(now.map((x) => take(...x)))).flat());
    }
    seen.clear();
    for (const f of files) seen.set(f.path, { etag: f.etag, modified: f.lastModified });
    listed = true;
    if (drv.deepEtag) {
      if (!trust) full = Date.now();
      dirs = next;
      if (!cloud.readonly && (count > 1 || !trust)) kv.put({ id: DIRS, for: id, full, dirs: [...dirs] }).catch(() => {});
    }
    emptyTrash().catch(() => {});
    return files.map(({ path, lastModified }) => ({ path, lastModified }));
  }

  /** Papierkorb: was länger als 30 Tage darin liegt, geht endgültig – höchstens einmal am Tag nachgesehen */
  async function emptyTrash() {
    if (cloud.readonly) return;
    const last = await kv.get('cloud-trash').catch(() => null);
    if (last?.for === id && Date.now() - last.at < 24 * 3600 * 1000) return;
    await kv.put({ id: 'cloud-trash', for: id, at: Date.now() });
    const { entries } = await drv.dir(at(TRASH));
    for (const x of entries) {
      const when = Number(/^(\d{13}) /.exec(x.name)?.[1]);
      if (when && !x.dir && Date.now() - when > TRASH_MS) await drv.erase(at(join(TRASH, x.name)));
    }
  }

  const bytes = (path) => drv.get(at(path));
  return {
    strict: true,   // nicht erreichbar heißt nicht „kaputt“: dann nichts darüberschreiben (folder.js)
    permission: async () => 'granted',
    list,
    read: async (path) => new TextDecoder().decode(await bytes(path)),
    bytes: async (path) => { const b = await bytes(path); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
    async write(path, text) {
      const known = seen.get(path);
      // Nie aufgelistet (nur der Kartenausschnitt): einfach ersetzen
      const etag = known ? known.etag : listed ? '*new' : '';
      const r = await withParent(drv, at(path), () => drv.put(at(path), new TextEncoder().encode(text), etag, !listed && text.length < 20000))
        .catch((err) => { if (err.code === 'changed') { seen.delete(path); full = 0; } throw err; });
      if (listed) seen.set(path, r);
      return r.modified || Date.now();
    },
    async remove(path) {
      try {
        const to = at(join(TRASH, `${Date.now()} ${path.split('/').pop()}`));
        await withParent(drv, to, () => drv.move(at(path), to));
      } catch (err) { if (err.code !== 'missing') throw err; }
      seen.delete(path);
    },
    async move(path, to) {
      await withParent(drv, at(to), () => drv.move(at(path), at(to)));
      const known = seen.get(path) ?? { etag: '', modified: 0 };
      seen.delete(path);
      seen.set(to, known);
      return known.modified;
    },
  };
}

/** Getrennt: was sich dieses Gerät über den Ordner gemerkt hat, wird nicht mehr gebraucht */
export async function forgetCloud() {
  backends.clear();
  await Promise.all([kv.remove('cloud-dirs'), kv.remove('cloud-trash')]).catch(() => {});
}
