/**
 * Erweiterungen: Was in der wmap-plugin.json steht und was die Erweiterung damit darf.
 *
 *   { "name": "Pegelstände", "description": "…", "operator": "…", "version": "1.2",
 *     "script": "main.js",
 *     "internet": ["pegel.example.de"],                       nur diese Adressen (https)
 *     "touren": true,                                         eigene Touren lesen, umbenennen, ausblenden
 *     "reiter": { "name": "Jahre", "symbol": "timeline", "ersetzt": "aufgezeichnet" },
 *     "leiste": { "reihenfolge": ["aufgezeichnet", "geplant"], "ausblenden": ["bahn"], "namen": { "orte": "Merkliste" } } }
 *
 * `touren` und `internet` zusammen gibt es nicht: Wer Touren sieht, kommt nicht ins Internet – darum muss
 * niemand den Code einer Erweiterung prüfen. Englisch geht auch (tours, tab, bar, …).
 */
export const TABS = ['geplant', 'wege', 'bahn', 'orte'];
const TAB_WORDS = { geplant: 'geplant', planned: 'geplant', wege: 'wege', aufgezeichnet: 'wege', recorded: 'wege', bahn: 'bahn', transit: 'bahn', orte: 'orte', places: 'orte' };
const tabId = (v) => (typeof v === 'string' && Object.hasOwn(TAB_WORDS, v) ? TAB_WORDS[v] : null);

const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Name eines Symbols aus der Schrift „Material Symbols“ – alles andere wird zum Puzzleteil */
export const symbol = (v, or = 'extension') => (typeof v === 'string' && /^[a-z0-9_]{1,40}$/.test(v) ? v : or);
/** „pegel.example.de“ – keine IP-Adresse, kein Platzhalter, nicht WMap selbst → null, wenn es keine ist */
export function host(v) {
  const h = String(v ?? '').trim().toLowerCase().replace(/^https:\/\//, '').replace(/\/$/, '');
  return h.length < 200 && /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(h) && !/(^|\.)(localhost|local|internal|lan|home\.arpa)$/.test(h)
    && h !== globalThis.location?.hostname && h !== 'app.wuefl.de' ? h : null;
}

/**
 * Beschreibungsdatei → { name, description, operator, version, script, rights } bzw. `bad`: „both“ (Touren und
 * Internet), „hosts“ (Adresse unbrauchbar). `rights` = { tours, internet, tab, bar }
 */
export function readManifest(conf) {
  const o = conf && typeof conf === 'object' && !Array.isArray(conf) ? conf : {};
  const wanted = [o.internet ?? []].flat();
  const internet = [...new Set(wanted.map(host).filter(Boolean))].slice(0, 10);
  const tours = (o.touren ?? o.tours) === true;
  const tb = o.reiter ?? o.tab;
  const br = o.leiste ?? o.bar;
  const list = (v) => [...new Set([v ?? []].flat().map(tabId).filter(Boolean))];
  const names = {};
  for (const [k, v] of Object.entries(br?.namen ?? br?.names ?? {})) if (tabId(k) && text(v, 30)) names[tabId(k)] = text(v, 30);
  const bar = br && typeof br === 'object' ? { order: list(br.reihenfolge ?? br.order), hide: list(br.ausblenden ?? br.hide), names } : null;
  return {
    name: text(o.name, 80), description: text(o.description ?? o.beschreibung, 500), operator: text(o.operator ?? o.von, 80), attribution: text(o.attribution ?? o.quelle, 200), version: text(String(o.version ?? ''), 20),
    script: typeof o.script === 'string' && o.script ? o.script : 'main.js',
    rights: { tours, internet, tab: tb && typeof tb === 'object' ? { name: text(tb.name, 30) || text(o.name, 30), icon: symbol(tb.symbol ?? tb.icon), replaces: tabId(tb.ersetzt ?? tb.replaces) } : null, bar },
    bad: tours && wanted.length ? 'both' : wanted.length > 10 || wanted.some((h) => !host(h)) ? 'hosts' : null,
  };
}

const NONE = { tours: false, internet: [], tab: null, bar: null };
export const rightsOf = (x) => ({ ...NONE, ...x?.rights });

/** Will die neue Fassung mehr als die erlaubte? Dann muss der Nutzer noch einmal zustimmen */
export function wantsMore(before, after) {
  const a = { ...NONE, ...before }, b = { ...NONE, ...after };
  return (b.tours && !a.tours) || b.internet.some((h) => !a.internet.includes(h)) || (!!b.tab?.replaces && b.tab.replaces !== a.tab?.replaces)
    || !!b.bar?.hide.some((h) => !a.bar?.hide.includes(h));
}
/** Bisher Touren, jetzt Internet: Was sie sich gemerkt hat, könnte aus den Touren stammen – es muss weg */
export const mustForget = (before, after) => !!before?.tours && !!after?.internet?.length;
