/**
 * Erweiterungen: kleine Programme anderer, die auf der Karte etwas zeigen oder „Meine Touren“ umbauen.
 *
 *   export function activate(wmap) {                         auf der Karte
 *     wmap.addLayer({ id: 'pegel', geojson, onClick: (p) => wmap.showInfo({ title: p.properties.name }) });
 *     wmap.addMenuItem('water', 'Pegel', () => wmap.toast('Hallo'));
 *   }
 *   export async function tab(wmap, main) { … }              eigener Reiter in „Meine Touren“
 *
 * Jede läuft in einem Kasten ohne Zugriff auf WMap (js/extensions/box.js); was sie darf, steht in ihrer
 * wmap-plugin.json (js/extensions/rights.js), was es gibt, in js/extensions/api.js. Anleitung für alle, die eine
 * bauen: plugin-anleitung.html. Die Liste samt Code liegt im Browser (IndexedDB „kv“, Eintrag „extensions“).
 */
import { store } from '../data/db.js';
import { APP_VERSION } from '../core/config.js';
import { locale, t } from '../core/i18n.js';
import { rightsOf } from '../extensions/rights.js';

const kv = store('kv');
const KEY = 'extensions';

export const extensions = {
  /** → [{ id, name, description, operator, attribution, version, url, code, hash, rights, active, pending, pluginId, folder, path }] */
  async all() { return (await kv.get(KEY).catch(() => null))?.list ?? []; },
  async get(id) { return (await this.all()).find((x) => x.id === id) ?? null; },
  async save(list) { await kv.put({ id: KEY, list }); },
  async set(ext) {
    const list = (await this.all()).filter((x) => x.id !== ext.id);
    list.push(ext);
    await this.save(list);
  },
  /** Nur diese Felder ändern – Platz in der Liste bleibt */
  async patch(id, more) { await this.save((await this.all()).map((x) => (x.id === id ? { ...x, ...more } : x))); },
  async remove(id) {
    await this.save((await this.all()).filter((x) => x.id !== id));
    await kv.remove(`extdata:${id}`).catch(() => {});
  },
};

/** Kasten öffnen und an WMap anschließen → { frame, event, close } */
export async function startExtension(ext, { map = null, page = 'map', parent = document.body, addMenu = null, openTour = null, onReady = null, onFail = null }) {
  const [{ openBox }, { createHost }] = await Promise.all([import('../extensions/box.js'), import('../extensions/api.js')]);
  const host = createHost({ ext, map, page, addMenu, openTour });
  const box = await openBox({
    code: ext.code, hosts: rightsOf(ext).internet, mode: page === 'tours' ? 'tab' : 'map', parent, title: ext.name,
    info: { version: APP_VERSION, language: locale }, words: { no_map: t('extensions.error.old_map'), no_tab: t('extensions.error.no_tab') },
    onCall: host.call, onReady,
    onFail: (why) => { host.close(); onFail?.(why === 'unsafe' ? t('extensions.error.unsafe') : why); },
  });
  host.use(box);
  return { frame: box.frame, event: box.event, close: host.close };
}

/** Beim Start der Karte: alle aktiven Erweiterungen (app.js). */
export async function runExtensions({ map, toast, appNav }) {
  const list = (await extensions.all()).filter((x) => x.active && !x.bad);
  if (!list.length) return;
  const { fetchExtension, dailyCheck, take, badText } = await import('../extensions/manage.js');
  // map.loaded() ist auch nach „load“ falsch, solange Kacheln kommen, und „load“ kommt nur einmal: eigene Quellen aus map.js da?
  if (map && !map.getSource('routes')) await new Promise((done) => { map.once('load', done); });
  for (let x of list) {
    const failed = (error) => toast(t('layers.extensions.failed', { name: x.name, error }));
    try {
      // Vor 3.4.0 per Adresse hinzugefügt: Der Code ist noch nicht hier
      if (!x.code) {
        const got = await fetchExtension(x.url);
        if (got.bad) throw new Error(badText(got.bad));
        await take(x, { ...got, rights: rightsOf(null) });
        x = await extensions.get(x.id);
      }
      await startExtension(x, { map, addMenu: (...a) => appNav?.addItem(...a), onFail: failed });
    } catch (err) { failed(err.message); }
  }
  setTimeout(() => import('../data/plugin-folders.js').then((m) => m.pluginFolders.refresh()).catch(() => {}).then(() => dailyCheck()).then((names) => { if (names.length) toast(t('extensions.asks_more', { name: names.join(', ') })); }).catch(() => {}), 8000);
}

/** Für „Meine Touren“: aktive Erweiterungen mit eigenem Reiter und was sie an der Reiterleiste ändern */
export async function tourTabs() {
  const list = (await extensions.all().catch(() => [])).filter((x) => x.active && x.code && !x.bad);
  const bar = { order: [], hide: [], names: {} };
  for (const { bar: b } of list.map(rightsOf)) if (b) { bar.order = bar.order.length ? bar.order : b.order; bar.hide.push(...b.hide); Object.assign(bar.names, b.names); }
  return { tabs: list.filter((x) => rightsOf(x).tab).map((x) => ({ id: `x:${x.id}`, ext: x, ...rightsOf(x).tab })), bar };
}
