/**
 * Befehle der App-Plugins (Tauri) – in der Seite wie gewohnt über `window.__TAURI__`. Der Service Worker (Abgleich,
 * js/sw/sync.js) kommt da nicht heran: Die Leitung von Android hängt nur am Fenster der Seite. Er bittet darum eine
 * offene Seite als Boten (js/core/sw-link.js): „tauri“ { cmd, args } → { ok, data | err }. Verschwindet der Bote
 * (Seitenwechsel), wartet er kurz auf die nächste Seite und fragt dort noch einmal.
 *
 *   tauri.here      gibt es die Plugins? (Service Worker: erst nach `await tauri.ready()`)
 *   tauri.invoke(cmd, args)   wie core.invoke('plugin:folder|list', { … })
 */
import { t } from './i18n-text.js';
const page = typeof window !== 'undefined';
const core = page ? window.__TAURI__?.core : null;
const GONE = Symbol('weg');
const WAIT_PAGE_MS = 30000;   // so lange auf eine (neue) Seite warten
const ACK_MS = 3000;          // so schnell bestätigt die Seite den Empfang
const GIVE_UP_MS = 150000;    // länger wartet kein Aufrufer (data/folder.js LIMIT)
// Schadet nicht, wenn es zweimal ausgeführt wird
const AGAIN = /^plugin:\w+\|(info|list|read|write|remove)$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Service Worker: eine offene Seite – die sichtbare zuerst */
async function messenger() {
  const end = Date.now() + WAIT_PAGE_MS;
  for (;;) {
    const list = await self.clients.matchAll({ type: 'window' });
    const c = list.find((x) => x.visibilityState === 'visible') ?? list[0];
    if (c) return c;
    if (Date.now() > end) return null;
    await sleep(300);
  }
}

/**
 * Service Worker: die Seite fragen; geht sie unterdessen (Seitenwechsel) → GONE. Solange sie noch lädt, kann die Nachricht
 * verloren gehen: Bestätigt sie den Empfang nicht ({ ack }), kommt sie noch einmal
 */
function ask(client, msg) {
  return new Promise((resolve) => {
    const ports = [];
    const start = Date.now();
    let sent = 0, got = false;
    const send = () => {
      const ch = new MessageChannel();
      ports.push(ch.port1);
      ch.port1.onmessage = (e) => { if (e.data?.ack) got = true; else done(e.data); };
      sent = Date.now();
      client.postMessage({ ...msg, ack: true }, [ch.port2]);
    };
    const watch = setInterval(() => {
      self.clients.get(client.id).then((c) => { if (!c) done(GONE); });
      if (Date.now() - start > GIVE_UP_MS) done({ ok: false, err: t('sync.error.command') });
      else if (!got && Date.now() - sent > ACK_MS && (!msg.cmd || AGAIN.test(msg.cmd))) send();
    }, 1000);
    const done = (v) => { clearInterval(watch); ports.forEach((x) => x.close()); resolve(v); };
    send();
  });
}

async function viaPage(msg) {
  for (;;) {
    const c = await messenger();
    if (!c) throw new Error(t('sync.error.no_page'));
    const r = await ask(c, msg);
    if (r !== GONE) return r;
  }
}

let checked = null;

export const tauri = {
  here: !!core,
  /** Service Worker: einmal bei einer Seite nachfragen, ob es die App ist */
  ready() {
    if (page) return Promise.resolve(this.here);
    if (this.here) return Promise.resolve(true);
    checked ??= viaPage({ type: 'tauri-here' }).then((ok) => { this.here = !!ok; checked = null; return this.here; }).catch(() => { checked = null; return false; });
    return checked;
  },
  async invoke(cmd, args = {}) {
    if (page) return core.invoke(cmd, args);
    const r = await viaPage({ type: 'tauri', cmd, args });
    // Wie in der Seite: abgelehnt mit dem Text des Plugins
    if (!r?.ok) throw new Error(r?.err ?? t('sync.error.command'));
    return r.data;
  },
};
