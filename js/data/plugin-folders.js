/**
 * Plugin-Ordner: lokale Ordner, aus denen WMap Kartenebenen und
 * Erweiterungen liest – mehrere, gemerkt, jederzeit neu einlesbar. Wie ein
 * Ordner aufgebaut ist, steht in plugin-anleitung.html:
 *
 *   irgendwas.geojson            einfache Ebene (Name = Dateiname)
 *   Unterordner/wmap-plugin.json Plugin mit Name, Beschreibung, Farbe –
 *                                als GeoJSON-Ebene („data“), Kartenkacheln
 *                                („tiles“) oder Erweiterung („script“)
 *   irgendwas.js                 Erweiterung (ES-Modul mit activate(wmap))
 *
 * Wo das geht:
 *   App (Tauri)     Plugin „folder“, je Ordner ein eigener Platz (slot
 *                   „layers“, „layers2“ …) – das WebView kann keine Ordner
 *   Chrome/Edge     File System Access API, der Ordner-Zugriff liegt in IndexedDB
 *   Firefox/Safari  <input webkitdirectory>: nur einmal einlesen, nicht merken
 *                   (die Browser bieten die Ordner-Schnittstelle nicht an)
 *
 * Dazu ein Ordner in der Cloud ({ cloud }, data/cloud.js) – geht überall, auch in Firefox und Safari: Wer denselben Ordner
 * verbindet, hat dieselben Erweiterungen, ohne dass sie irgendwo veröffentlicht sind. Entweder mit Anmeldung oder über
 * den Link zu einem geteilten Ordner (Nextcloud, ohne Konto, nur lesen).
 *
 * Alle paar Stunden sieht WMap von selbst nach, ob sich etwas geändert hat (refresh). Will eine Funktion dann mehr als
 * vorher, ist sie aus, bis der Nutzer zustimmt.
 *
 * Neu einlesen ersetzt, was vorher aus dem Ordner kam; ob eine Ebene auf der
 * Karte lag bzw. eine Erweiterung an war, bleibt.
 */
import { store } from './db.js';
import { layers, newLayer, rasterLayer } from '../map/layers.js';
import { extensions } from '../map/extensions.js';
import { readManifest, wantsMore, mustForget } from '../extensions/rights.js';
import { hashOf } from '../extensions/box.js';
import { forget } from '../extensions/api.js';
import { cloudBackend, checkCloud } from './cloud.js';
import { t } from '../core/i18n.js';

const kv = store('kv');
const KEY = 'plugin-folders';               // { id, list: [{ id, name, slot? , handle? }] }
export const MANIFEST = 'wmap-plugin.json';
const MAX_DEPTH = 5;

const core = typeof window !== 'undefined' ? window.__TAURI__?.core : null;
const fsa = typeof window !== 'undefined' && 'showDirectoryPicker' in window;
/** 'app' | 'browser' (gemerkt) | 'once' (nur einmal einlesen) */
export const folderMode = core ? 'app' : fsa ? 'browser' : 'once';

const call = (cmd, args) => core.invoke(`plugin:folder|${cmd}`, args);
const abort = () => Object.assign(new Error('abgebrochen'), { name: 'AbortError' });
const base = (p) => p.split('/').pop();
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const wanted = (p) => /\.(geo)?json$|\.m?js$/i.test(p);

async function saved() {
  const list = (await kv.get(KEY).catch(() => null))?.list ?? [];
  // In der App gab es kurz einen einzelnen Ebenen-Ordner (slot „layers“) – übernehmen
  if (!list.length && core) {
    const i = await call('info', { slot: 'layers' }).catch(() => null);
    if (i?.connected) {
      list.push({ id: 'layers', slot: 'layers', name: i.name ?? t('plugins.folder.fallback_name') });
      await kv.put({ id: KEY, list });
    }
  }
  return list;
}
const save = (list) => kv.put({ id: KEY, list });

/* ── Dateien lesen: App, Browser-Ordner, einmalige Auswahl ────────────────── */

/** → [{ path, text() }] – Pfade relativ zum Ordner */
async function filesOf(folder) {
  if (folder.cloud) {
    const be = cloudBackend(folder.cloud);
    return (await be.list()).filter((f) => wanted(f.path) && !f.path.split('/').some((p) => p.startsWith('.'))).map((f) => ({ path: f.path, at: f.lastModified, text: () => be.read(f.path) }));
  }
  if (folder.slot) {
    const { files } = await call('list', { slot: folder.slot });
    return files.filter((f) => wanted(f.path))
      .map((f) => ({ path: f.path, at: f.lastModified ?? f.modified, text: async () => (await call('read', { slot: folder.slot, path: f.path })).text }));
  }
  const out = [];
  const walk = async (dir, prefix, depth) => {
    for await (const [name, h] of dir.entries()) {
      if (name.startsWith('.')) continue;
      if (h.kind === 'directory') { if (depth < MAX_DEPTH) await walk(h, `${prefix}${name}/`, depth + 1); } else if (wanted(name)) out.push({ path: prefix + name, text: async () => (await h.getFile()).text() });
    }
  };
  await walk(folder.handle, '', 0);
  return out;
}

/** Browser-Ordner: Lesezugriff gilt nach einem Neustart erst nach Rückfrage (braucht einen Klick) */
async function allowed(handle) {
  const opts = { mode: 'read' };
  if (!handle.queryPermission) return true;
  let p = await handle.queryPermission(opts);
  if (p === 'prompt') p = await handle.requestPermission(opts);
  return p === 'granted';
}

/* ── Einlesen ─────────────────────────────────────────────────────────────── */

/**
 * Dateien eines Ordners zu Ebenen und Erweiterungen machen und das, was
 * vorher aus diesem Ordner kam, ersetzen.
 * → { layers: n, extensions: n, failed: [Pfad] }
 */
async function importFiles(folderId, files, { index = 0 } = {}) {
  const byPath = new Map(files.map((f) => [f.path, f]));
  const manifests = files.filter((f) => base(f.path).toLowerCase() === MANIFEST);
  const pluginDirs = manifests.map((m) => dirOf(m.path));
  // Welcher Plugin-Unterordner eine Datei enthält (der tiefste) – oder keiner
  const ownerOf = (p) => pluginDirs.filter((d) => d === '' || p.startsWith(`${d}/`)).sort((a, b) => b.length - a.length)[0];
  const newLayers = [], newExts = [], failed = [];
  const source = (path, extra = {}) => ({ kind: 'file', path, folder: folderId, ...extra });
  const ext = async (path, code, conf = {}) => {
    const m = readManifest(conf);
    newExts.push({
      id: `f-${folderId}-${path}`, name: m.name || base(path).replace(/\.m?js$/i, ''), operator: m.operator || t('plugins.folder.operator'),
      description: m.description, version: m.version, rights: m.rights, bad: m.bad, code, hash: await hashOf(code), folder: folderId, path, active: false,
    });
  };

  for (const m of manifests) {
    const dir = dirOf(m.path);
    const inDir = (p) => (dir ? `${dir}/${p}` : p);
    let conf;
    try { conf = JSON.parse(await m.text()); } catch { failed.push(m.path); continue; }
    const meta = { name: conf.name || base(dir) || t('plugins.folder.default_name'), description: conf.description ?? '', operator: conf.operator ?? '', attribution: conf.attribution ?? '' };
    try {
      if (conf.type === 'extension' || conf.script) {
        const f = byPath.get(inDir(conf.script ?? 'main.js'));
        if (!f) throw new Error(t('plugins.folder.error.no_script'));
        await ext(f.path, await f.text(), { ...conf, name: meta.name });
      } else if (conf.tiles) {
        const l = rasterLayer({ name: meta.name, tiles: conf.tiles, attribution: meta.attribution, minzoom: conf.minzoom ?? null, maxzoom: conf.maxzoom ?? null, source: source(m.path, { plugin: dir }) });
        newLayers.push({ ...l, description: meta.description, operator: meta.operator, ...(conf.opacity != null ? { opacity: +conf.opacity } : {}) });
      } else {
        // Daten: angegeben, sonst alle GeoJSON-Dateien im Plugin-Ordner
        const data = [conf.data ?? []].flat().map(inDir);
        const list = data.length ? data.map((p) => byPath.get(p)).filter(Boolean)
          : files.filter((f) => ownerOf(f.path) === dir && /\.(geo)?json$/i.test(f.path) && base(f.path).toLowerCase() !== MANIFEST);
        if (!list.length) throw new Error(t('plugins.folder.error.no_data'));
        for (const f of list) {
          const name = list.length > 1 ? `${meta.name} – ${base(f.path).replace(/\.(geo)?json$/i, '')}` : meta.name;
          const l = newLayer(await f.text(), { name, source: source(f.path, { plugin: dir }), index: index + newLayers.length });
          newLayers.push({ ...l, description: meta.description, operator: meta.operator, attribution: meta.attribution,
            ...(conf.color ? { color: conf.color } : {}), ...(conf.colorBy ? { colorBy: conf.colorBy } : {}) });
        }
      }
    } catch { failed.push(m.path); }
  }

  // Lose Dateien: GeoJSON → Ebene, JavaScript → Erweiterung
  for (const f of files) {
    if (ownerOf(f.path) !== undefined) continue;
    try {
      if (/\.m?js$/i.test(f.path)) { await ext(f.path, await f.text()); continue; }
      const l = newLayer(await f.text(), { name: base(f.path).replace(/\.(geo)?json$/i, ''), source: source(f.path), index: index + newLayers.length });
      newLayers.push(l);
    } catch { failed.push(f.path); }
  }

  // Ersetzen, was vorher aus dem Ordner kam – Schalter bleiben
  const oldLayers = (await layers.all()).filter((l) => l.source?.folder === folderId);
  const oldExts = (await extensions.all()).filter((x) => x.folder === folderId);
  for (const l of newLayers) {
    const was = oldLayers.find((o) => o.source?.path === l.source.path);
    await layers.put({ ...l, onMain: was ? !!was.onMain : true, ...(was ? { visible: was.visible, color: l.color ?? was.color } : {}) });
  }
  for (const l of oldLayers) await layers.remove(l.id);
  const keep = (await extensions.all()).filter((x) => x.folder !== folderId);
  for (const x of newExts) {
    const was = oldExts.find((o) => o.path === x.path);
    if (!was) continue;
    // Will sie jetzt mehr als erlaubt: aus, bis der Nutzer wieder zustimmt
    x.active = !!was.active && !x.bad && !wantsMore(was.rights, x.rights);
    x.position = x.active && !!was.position;
    if (mustForget(was.rights, x.rights)) await forget(x.id);
  }
  await extensions.save([...keep, ...newExts]);
  return { layers: newLayers.length, extensions: newExts.length, failed };
}

const REFRESH_MS = 3 * 3600e3;
/** Fingerabdruck eines Ordners: Namen und Änderungszeiten; ohne Zeit (Ordner im Browser) der Inhalt */
async function printOf(files) {
  const parts = await Promise.all(files.map(async (f) => `${f.path}\n${f.at || await hashOf(await f.text())}`));
  return hashOf(parts.sort().join('\n'));
}

/* ── Ordner verwalten ─────────────────────────────────────────────────────── */

export const pluginFolders = {
  /** → [{ id, name }] */
  async list() { return (await saved()).map(({ id, name, cloud }) => ({ id, name, cloud: !!cloud })); },

  /** Ordner in der Cloud verbinden (Zugang aus data/cloud.js) und einlesen → wie add */
  async addCloud(cloud, { index = 0 } = {}) {
    const ok = { ...await checkCloud(cloud), readonly: true }, list = await saved();
    const same = list.find((f) => f.cloud && f.cloud.root === ok.root && f.cloud.user === ok.user && f.cloud.path === ok.path);
    const folder = same ?? { id: `c${Date.now().toString(36)}`, name: ok.path?.split('/').pop() || ok.name };
    folder.cloud = ok;
    const files = await filesOf(folder);
    if (!same) list.push(folder);
    folder.seen = await printOf(files);
    folder.checked = Date.now();
    await save(list);
    return { folder: { id: folder.id, name: folder.name }, ...(await importFiles(folder.id, files, { index })) };
  },

  /** Von selbst: nachsehen, ob sich in den gemerkten Ordnern etwas geändert hat → true, wenn neu eingelesen wurde */
  async refresh() {
    let news = false;
    for (const f of await saved()) {
      if (Date.now() - (f.checked ?? 0) < REFRESH_MS) continue;
      if (f.handle && await f.handle.queryPermission?.({ mode: 'read' }) !== 'granted') continue;
      try {
        const files = await filesOf(f), seen = await printOf(files);
        if (seen !== f.seen) { await importFiles(f.id, files); news = true; }
        // Inzwischen entfernt oder dazugekommen? Vom jetzigen Stand ausgehen
        const list = await saved(), cur = list.find((x) => x.id === f.id);
        if (cur) { Object.assign(cur, { seen, checked: Date.now() }); await save(list); }
      } catch { /* gerade nicht erreichbar: das Eingelesene bleibt */ }
    }
    return news;
  },

  /** Ordner wählen, merken und einlesen. → { folder, ...Ergebnis }; Abbruch: AbortError */
  async add({ index = 0 } = {}) {
    const list = await saved();
    let folder;
    if (core) {
      let n = 1;
      while (list.some((f) => f.slot === `layers${n > 1 ? n : ''}`)) n += 1;
      const slot = `layers${n > 1 ? n : ''}`;
      try {
        const i = await call('pick', { slot });
        folder = { id: slot, slot, name: i.name ?? t('plugins.folder.fallback_name') };
      } catch (err) {
        const msg = String(err?.message ?? err);
        throw /abgebrochen|cancel/i.test(msg) ? abort() : new Error(msg);
      }
    } else if (fsa) {
      let handle;
      try { handle = await window.showDirectoryPicker({ id: 'wmap-plugins', mode: 'read' }); } catch (err) {
        throw err.name === 'AbortError' ? abort() : err;
      }
      // Denselben Ordner nicht doppelt
      for (const f of list) if (f.handle && await f.handle.isSameEntry?.(handle)) return { folder: f, ...(await this.reload(f.id, { index })) };
      folder = { id: `b${Date.now().toString(36)}`, handle, name: handle.name };
    } else {
      throw new Error(t('plugins.folder.error.once'));
    }
    list.push(folder);
    await save(list);
    return { folder: { id: folder.id, name: folder.name }, ...(await importFiles(folder.id, await filesOf(folder), { index })) };
  },

  /** Gemerkten Ordner neu einlesen (braucht im Browser einen Klick). */
  async reload(id, { index = 0 } = {}) {
    const folder = (await saved()).find((f) => f.id === id);
    if (!folder) throw new Error(t('plugins.folder.error.unknown'));
    if (folder.handle && !await allowed(folder.handle)) throw new Error(t('plugins.folder.error.no_access'));
    return importFiles(id, await filesOf(folder), { index });
  },

  /** Ordner vergessen – mit allem, was daraus geladen wurde. */
  async remove(id) {
    const list = await saved();
    const folder = list.find((f) => f.id === id);
    if (folder?.slot) await call('disconnect', { slot: folder.slot }).catch(() => {});
    await save(list.filter((f) => f.id !== id));
    for (const l of (await layers.all()).filter((x) => x.source?.folder === id)) await layers.remove(l.id);
    await extensions.save((await extensions.all()).filter((x) => x.folder !== id));
  },

  /** Firefox/Safari: Auswahl aus <input webkitdirectory> einmal einlesen (nicht gemerkt). */
  async readOnce(fileList, { index = 0 } = {}) {
    const files = [...fileList].map((f) => ({ path: f.webkitRelativePath.split('/').slice(1).join('/') || f.name, text: () => f.text() }))
      .filter((f) => wanted(f.path) && !f.path.split('/').some((p) => p.startsWith('.')));
    const name = fileList[0]?.webkitRelativePath?.split('/')[0] || t('plugins.folder.fallback_name');
    // Je Ordnername eine Kennung – erneutes Einlesen ersetzt statt verdoppelt
    return { name, ...(await importFiles(`once-${name}`, files, { index })) };
  },
};

/** Für Tests: Dateien wie aus einem Ordner einlesen. */
export const _importFiles = importFiles;
