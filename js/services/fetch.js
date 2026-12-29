/**
 * Datei von einer beliebigen Adresse holen – GitHub, Google Drive, Dropbox, Nextcloud, eigene Webseite …
 *
 *   getFile(url)     → { bytes, url }   Reihenfolge: selbst laden · in der App über das Gerät (src-tauri/src/fetch.rs) ·
 *                      sonst über den WMap-Server (bEnd/fetch.php). Ein Browser darf eine fremde Datei nur lesen, wenn
 *                      ihr Server es erlaubt, und viele Clouds tun das nicht
 *   fileUrl(url)     Freigabeseite → Adresse der Datei selbst
 *   provider(url)    bekannter Anbieter → sein Name, sonst null: Dann könnte der Server bei jemandem zu Hause stehen
 *   native(…)        eine Anfrage direkt vom Gerät; null, wenn es die App (noch) nicht kann
 */
import { PUBLIC_URL } from '../core/public-url.js';
import { tauri } from '../core/tauri.js';
import { t } from '../core/i18n-text.js';

const web = /^https?:$/.test(location.protocol) && location.hostname !== 'tauri.localhost';
const SERVER = web ? new URL('bEnd/fetch.php', location.href.replace(/[^/]*$/, '')).href : `${PUBLIC_URL}bEnd/fetch.php`;
const MAX_BYTES = 12e6;

/** Große Anbieter: Endung des Servernamens → Name. Hier steht niemandes eigener Rechner dahinter */
const PROVIDERS = {
  'github.com': 'GitHub', 'githubusercontent.com': 'GitHub', 'github.io': 'GitHub', 'gitlab.com': 'GitLab', 'codeberg.org': 'Codeberg', 'codeberg.page': 'Codeberg', 'bitbucket.org': 'Bitbucket',
  'drive.google.com': 'Google Drive', 'docs.google.com': 'Google Drive', 'drive.usercontent.google.com': 'Google Drive', 'storage.googleapis.com': 'Google Cloud',
  'dropbox.com': 'Dropbox', 'dropboxusercontent.com': 'Dropbox', 'box.com': 'Box', 'pcloud.link': 'pCloud', 'pcloud.com': 'pCloud', 'magentacloud.de': 'MagentaCLOUD', 'my.hidrive.com': 'HiDrive',
  'amazonaws.com': 'Amazon S3', 'jsdelivr.net': 'jsDelivr', 'netlify.app': 'Netlify', 'pages.dev': 'Cloudflare Pages', 'vercel.app': 'Vercel', 'wuefl.de': 'wuefl.de',
};
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } };
export function provider(url) {
  const h = hostOf(url);
  return Object.entries(PROVIDERS).find(([k]) => h === k || h.endsWith(`.${k}`))?.[1] ?? null;
}

export function fileUrl(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error(t('fetch.error.address')); }
  if (u.protocol !== 'https:') throw new Error(t('fetch.error.https'));
  if (u.username || u.password) throw new Error(t('fetch.error.address'));
  const h = u.hostname, path = u.pathname;
  const gh = h === 'github.com' && path.match(/^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/);
  if (gh) return `https://raw.githubusercontent.com/${gh[1]}/${gh[2]}/${gh[3]}`;
  if (h === 'gist.github.com' && !path.includes('/raw')) return `https://gist.githubusercontent.com${path.replace(/\/$/, '')}/raw`;
  if (/^(gitlab\.com|codeberg\.org)$/.test(h)) { u.pathname = path.replace('/-/blob/', '/-/raw/').replace(/^(\/[^/]+\/[^/]+)\/src\//, '$1/raw/'); return u.href; }
  if (h === 'drive.google.com') {
    const id = path.match(/\/d\/([\w-]{10,})/)?.[1] ?? u.searchParams.get('id');
    if (id) return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`;
  }
  if (/(^|\.)dropbox\.com$/.test(h)) { u.hostname = 'dl.dropboxusercontent.com'; u.searchParams.delete('raw'); u.searchParams.set('dl', '1'); return u.href; }
  // Freigabe bei Nextcloud und ownCloud: /s/Kennung, auch hinter /index.php
  const nc = path.match(/^(.*?)(\/index\.php)?\/s\/([A-Za-z0-9]{8,})\/?$/);
  if (nc) return `${u.origin}${nc[1]}${nc[2] ?? ''}/s/${nc[3]}/download`;
  return u.href;
}
/** Damit geht es nicht: Die Datei ist dort verschlüsselt bzw. nur nach einer Anmeldung zu haben */
const blocked = (url) => { const h = hostOf(url); return /(^|\.)proton\.me$/.test(h) ? 'Proton Drive' : /(^|\.)(onedrive\.live\.com|1drv\.ms|sharepoint\.com)$/.test(h) ? 'OneDrive' : /(^|\.)(mega\.nz|icloud\.com)$/.test(h) ? h : null; };

/* ── Direkt vom Gerät ─────────────────────────────────────────────────────── */

let known = null;       // kann die App das? Ältere kennen den Befehl nicht
/**
 * → { status, headers, url, bytes } oder null (keine App oder zu alt). Wirft { code } – offline, large, address …
 * `open`: auch Server im eigenen Netz, nur für die eigene Cloud
 */
export async function native(url, { method = 'GET', headers = {}, body = null, open = false } = {}) {
  if (known === false) return null;
  // Service Worker ohne offene Seite: `ready` wartete sonst eine halbe Minute auf eine
  if (typeof window === 'undefined' && !(await self.clients.matchAll({ type: 'window' })).length) return null;
  if (!await tauri.ready()) return null;
  let raw;
  try {
    raw = await tauri.invoke('fetch_url', { url, method, headers: Object.entries(headers), body: body === null ? null : [...(typeof body === 'string' ? new TextEncoder().encode(body) : body)], open });
    known = true;
  } catch (err) {
    const s = String(err?.message ?? err);
    if (known === null && /not found|not allowed|unknown command/i.test(s) && !s.startsWith('offline')) { known = false; return null; }
    known = true;
    throw Object.assign(new Error(s), { code: s.split(':')[0] });
  }
  const all = raw instanceof ArrayBuffer ? new Uint8Array(raw) : Uint8Array.from(raw);
  const n = new DataView(all.buffer, all.byteOffset).getUint32(0, true);
  return { ...JSON.parse(new TextDecoder().decode(all.subarray(4, 4 + n))), bytes: all.slice(4 + n) };
}

/* ── Holen ────────────────────────────────────────────────────────────────── */

const problem = (code, more = {}) => Object.assign(new Error(t(`fetch.error.${code}`, more)), { code });
/** Anmelde- oder Hinweisseite statt der Datei (KML ist auch XML, darum nur HTML) */
const isPage = (bytes) => { const s = new TextDecoder().decode(bytes.subarray(0, 3000)); return /<(!doctype html|html|head|body)\b/i.test(s) && !/<([\w-]+:)?kml\b/i.test(s) && !/^\s*[{[]/.test(s); };
/** Karte aus einer Webseite (karte-einbetten.js): <script type="application/geo+json" data-wmap="Kennung">; die Kennung steht in der Adresse hinter # */
function fromPage(bytes, url) {
  const all = [...new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'text/html').querySelectorAll('script[type="application/geo+json"][data-wmap]')];
  let id = ''; try { id = decodeURIComponent(new URL(url).hash.slice(1)); } catch { /* ohne */ }
  const s = all.find((x) => x.dataset.wmap === id) ?? all[0];
  return s ? new TextEncoder().encode(s.textContent) : null;
}
const sized = (bytes) => { if (bytes.length > MAX_BYTES) throw problem('too_big'); return bytes; };

/** Anfrage an bEnd/fetch.php → Bytes */
export async function viaServer(fields, { signal, host = '' } = {}) {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  let res;
  try { res = await fetch(SERVER, { method: 'POST', body, signal, cache: 'no-store' }); } catch (err) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError') throw err;
    throw problem('no_net');
  }
  if (res.ok) return Object.assign(sized(new Uint8Array(await res.arrayBuffer())), { expires: Number(res.headers.get('x-wmap-expires')) || null });
  const e = await res.json().catch(() => ({}));
  const names = ['https', 'address', 'not_found_server', 'private', 'offline', 'gone', 'status', 'too_big', 'not_map', 'too_many', 'expired', 'hidden'];
  throw problem(names.includes(e.error) ? e.error : 'offline', { host, status: e.status ?? res.status });
}

/** `what`: 'map' oder 'ext' (Erweiterung) – der Server reicht nur das durch */
export async function getFile(url, { signal, what = 'map' } = {}) {
  const from = fileUrl(url), host = hostOf(from), never = blocked(url);
  if (never) throw problem('locked_in', { host: never });
  // 1. Selbst
  try {
    const res = await fetch(from, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache' });
    if (res.status === 404 || res.status === 410) throw problem('gone');
    if (Number(res.headers.get('content-length')) > MAX_BYTES) throw problem('too_big');
    if (res.ok) { const bytes = sized(new Uint8Array(await res.arrayBuffer())); const map = isPage(bytes) ? what === 'map' && fromPage(bytes, from) : bytes; if (map) return { bytes: map, url: from }; }
  } catch (err) {
    if (err.name === 'AbortError' || err.name === 'TimeoutError' || err.code) throw err;
    if (navigator.onLine === false) throw problem('no_net');
  }
  // 2. Über das Gerät
  if (tauri.here) {
    try {
      const r = await native(from);
      if (r) {
        if (r.status === 404 || r.status === 410) throw problem('gone');
        if (r.status >= 200 && r.status < 300) {
          const map = isPage(r.bytes) ? what === 'map' && fromPage(r.bytes, from) : r.bytes;
          if (!map) throw problem('not_map');
          return { bytes: sized(map), url: from };
        }
        throw problem('status', { status: r.status });
      }
    } catch (err) {
      if (err.code === 'large') throw problem('too_big');
      if (['gone', 'not_map', 'status', 'too_big'].includes(err.code)) throw err;
      throw problem('offline', { host });
    }
  }
  // 3. Über den WMap-Server
  return { bytes: await viaServer({ url: from, what }, { signal, host }), url: from };
}
