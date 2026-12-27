/**
 * Was appdata/messages.json der App zu sagen hat:
 *
 *   welcome     beim allerersten Start: Willkommen (Absätze, HTML erlaubt)
 *   changelog   was neu ist: im Hinweis auf die neue Version nur die wichtigsten Überschriften, nach dem Update die
 *               ganze Liste – nach mehreren Sprüngen alle Versionen dazwischen; oberster Eintrag = neueste Version. Kurz aus
 *               news/<Version>/short.json (alle Sprachen; fehlt eine: Englisch), oben der Verweis auf die
 *               ausführliche Seite mit Bildern: news/index.html?v=<Version>&lang=<Sprache>
 *   messages    Nachrichten an alle: { id, title, text, icon?, from?, until? }
 *               – `text` Absatz oder Liste von Absätzen (HTML erlaubt), jede
 *               Nachricht einmal, nur zwischen `from` und `until` (Datum)
 *
 * Updates (nur mit Netz – messages.json kommt dann frisch vom Server, sw-app.js):
 *
 *   neuere Version im changelog   Popup „Neue Version verfügbar“: Aktualisieren
 *                                 oder Später (fragt erst beim nächsten Start
 *                                 wieder). Während Navigation oder Aufzeichnung
 *                                 fragt es nicht. Ausgelassene Versionen: es geht
 *                                 gleich zur neuesten, danach die Hinweise aller
 *                                 Versionen seit der zuletzt gesehenen
 *   minVersion                    ist die Oberfläche älter: dasselbe zwingend –
 *                                 nur „Aktualisieren“, auch unterwegs
 *                                 (z. B. Server-API geändert)
 *   appVersion (je Eintrag im     die App (Tauri-Teil), die zu dieser Version
 *   changelog)                    gehört; es gilt die des neuesten Eintrags. Ist
 *                                 die installierte
 *                                 älter: Hinweis „App aktualisieren“ mit Link
 *                                 (Play Store bzw. wuefl.de), „Später“ geht. Die
 *                                 neue Oberfläche kommt so lange nicht: Der Service
 *                                 Worker lädt sie in einer älteren App nicht
 *                                 (sw-app.js appTooOld). Die neue App
 *                                 muss also vor der Oberfläche zu haben sein
 *   minAppVersion                 ist die App selbst älter (Tauri-Teil, native.js
 *                                 appVersion): gesperrt – sichern (Ordner bzw.
 *                                 ZIP), dann Play Store bzw. wuefl.de; der
 *                                 Service Worker hilft da nicht
 *
 * Aktualisieren: Die Knöpfe gehen weg, das Popup zeigt den Ladebalken. Der Service Worker lädt und prüft die neue
 * Fassung und meldet den Fortschritt (sw-app.js „update-progress“) – läuft das schon im Hintergrund, steht der Balken
 * gleich dort –, dann schaltet er um, die Seite lädt neu. Scheitert das Laden, bleibt alles, wie es ist, und die Knöpfe kommen wieder.
 *
 * In anderen Sprachen stehen die Texte unter „news“ in der Sprachdatei: `welcome.text` [Absätze],
 * `messages` { id: { title, text } }. Was dort fehlt, bleibt so, wie es in messages.json steht.
 *
 * In der Android-App folgt auf das Willkommen der Dialog zu den
 * Berechtigungen (ui/permissions.js).
 *
 * Gemerkt wird in localStorage „wmap.seen“: { version, messages: [ids] }.
 * Die Dialoge kommen nur auf der Karte beim normalen Start – öffnet ein Link
 * etwas (geteilter Ort, Route …), erst beim nächsten Mal. So bleiben auch
 * die Screenshots (takeshots, alle mit Link) frei davon. Sie kommen gleich
 * beim Start, nicht erst wenn die Karte fertig geladen ist, und nacheinander
 * (ui/dialogs.js `auto`).
 */
import { APP_VERSION } from '../core/config.js';
import { appVersion } from '../core/native.js';
import { local } from '../data/store.js';
import { ask, whenFree } from './dialogs.js';
import { esc } from '../core/geo.js';
import { theme } from '../core/theme.js';
import { CLOCK_KEY, UNITS_KEY, clockSystem, refreshUnits, unitSystem } from '../core/units.js';
import { statsSetting } from '../services/usage.js';
import { lang, languageAsked, languageOffer, languages, locale, setLanguage, t, textOf, ownValue } from '../core/i18n.js';

const SEEN = 'wmap.seen';
const DATE = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });

/** „1.2.10“ mit „1.10.0“ vergleichen → -1, 0, 1 */
export function compareVersions(a, b) {
  const pa = String(a ?? '0').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b ?? '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

let loaded = null;
/**
 * messages.json vom Server – ohne Netz die gespeicherte (dann `offline: true`, sw-app.js). Geholt über messages.php:
 * Es liefert dieselbe Datei und zählt dabei den Seitenaufruf (bEnd/stats.php „Zugriffe“). Ohne PHP (Kopie der
 * Dateien auf einem einfachen Server) oder wenn es scheitert: die Datei selbst.
 */
function load() {
  // Mit Sprache: messages.php weiß so, dass diese Fassung die Neuerungen selbst zeigt (ältere bekommen sie als Nachricht)
  const get = (file) => fetch(`./appdata/${file}`, { cache: 'no-store' })
    .then(async (r) => (r.ok ? { ...(await r.json()), offline: r.headers.get('X-WMap-Offline') === '1' } : null))
    .catch(() => null);
  loaded ??= get(`messages.php?lang=${lang.slice(0, 2)}`).then((m) => m ?? get('messages.json'));
  return loaded;
}

const LATER_APP = 'wmap.update.app.later'; // sessionStorage: Hinweis auf die neue App erst beim nächsten Start wieder
const LATER = 'wmap.update.later';     // sessionStorage: diese Version erst beim nächsten Start wieder anbieten
const UPDATED = 'wmap.update.done';    // sessionStorage: gerade aktualisiert → gleich zeigen, was neu ist
const session = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* gesperrt */ } },
};

/**
 * Beim Start einer Seite. `dialogs`: Willkommen, Neuigkeiten und Nachrichten
 * zeigen (nur die Karte beim normalen Start); das Banner kommt immer.
 */
/**
 * Laufende Version: vom Service Worker (sw-app.js version) – sie gehört zu den Dateien in seinem Speicher, auch wenn ein
 * Update halb kaputt ist. Ohne ihn (erster Besuch, localhost ohne SW): config.js.
 */
export async function runningVersion() {
  const r = await window.wmapUpdater?.version?.().catch(() => null);
  return r?.version ?? APP_VERSION;
}

let asked = null;                      // laufende oder beantwortete Frage nach dem Update auf dieser Seite

export async function appNews({ dialogs = false } = {}) {
  const m = await load();
  if (!m) return;
  const current = await runningVersion();
  // Karte, Leiste und Menü rufen das je einmal auf: Gefragt wird je Seite nur einmal, alle warten auf dieselbe Antwort
  if (!m.offline && navigator.onLine) await (asked ??= checkUpdates(m));
  // Gerade aktualisiert: Was neu ist, kommt auf jeder Seite, nicht nur beim normalen Start der Karte
  if (session.get(UPDATED)) {
    session.set(UPDATED, null);
    dialogs = true;
  }
  if (!dialogs) return;

  const seen = local.get(SEEN) ?? null;
  const save = (s) => local.set(SEEN, s);
  if (!seen) {
    save({ version: current, messages: [] });
    if (m.welcome?.length) await welcome(m);
    const { permissionsHere, showPermissions } = await import('./permissions.js');
    if (permissionsHere) await showPermissions();
  } else if (compareVersions(seen.version, current) < 0) {
    save({ ...seen, version: current });
    await showChangelog(m, { since: seen.version });
  }

  await offerLanguage();
  await askStats();
  import('../services/ping.js').then(({ ping }) => ping()).catch(() => {});

  const today = new Date().toISOString().slice(0, 10);
  const shown = new Set(local.get(SEEN)?.messages ?? []);
  for (const msg of m.messages ?? []) {
    if (!msg?.id || shown.has(msg.id)) continue;
    if ((msg.from && today < msg.from) || (msg.until && today > msg.until)) continue;
    await ask({
      auto: true, icon: msg.icon ?? 'campaign', title: msg.title ?? t('news.message_title'), className: 'news',
      html: paragraphs(ownValue(`news.messages.${msg.id}.text`) ?? msg.text),
      buttons: [{ value: 'ok', label: t('common.ok'), primary: true }],
    });
    shown.add(msg.id);
    // Nur Nachrichten merken, die es noch gibt – die Liste wächst sonst ewig
    const ids = new Set((m.messages ?? []).map((x) => x.id));
    save({ ...local.get(SEEN), messages: [...shown].filter((id) => ids.has(id)) });
  }
}

/** Gibt es die Sprache des Geräts: einmal anbieten, in dieser Sprache */
async function offerLanguage() {
  const offer = await languageOffer();
  if (!offer) return;
  const say = (key) => textOf(offer.texts, `common.language.${key}`, { name: offer.name });
  languageAsked();
  const pick = await ask({
    auto: true, icon: 'translate', title: say('offer_title'), className: 'news', text: say('offer_text'),
    buttons: [{ value: 'stay', label: say('stay') }, { value: 'switch', label: say('switch'), primary: true }],
  });
  if (pick === 'switch') { setLanguage(offer.code); location.reload(); }
}

/** Wer WMap schon vor der Nutzungsstatistik kannte: einmal fragen (Vorgabe: erlauben) */
async function askStats() {
  if (statsSetting.asked()) return;
  statsSetting.markAsked();
  const pick = await ask({
    auto: true, icon: 'bar_chart', title: t('settings.data.stats.title'), className: 'news',
    html: `<p>${t('news.stats.text')}</p>`,
    buttons: [{ value: 'no', label: t('news.stats.deny') }, { value: 'yes', label: t('news.stats.allow'), primary: true }],
  });
  statsSetting.set(pick !== 'no');
}

const paragraphs = (text) => [].concat(text ?? []).map((p) => `<p>${p}</p>`).join('');

async function welcome(m) {
  // Sprache, Farbschema, Maßeinheiten und Uhrzeit gleich hier einstellen (wie in den Einstellungen). Neue Sprache: neu laden, dann begrüßt
  // WMap noch einmal in ihr
  const langs = await languages();
  const select = (name, title, options, value) => `<label class="news-choice">
      <span>${title}</span>
      <select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    </label>`;
  const choices = `<div class="news-choices">
      ${langs.length > 1 ? select('language', t('settings.look.language.title'), langs.map((l) => [l.code, l.name]), lang) : ''}
      ${select('theme', t('settings.look.theme.title'), ['system', 'light', 'dark'].map((v) => [v, t(`settings.look.theme.options.${v}`)]), theme.get())}
      ${select('units', t('settings.look.units.title'), ['metric', 'imperial'].map((v) => [v, t(`settings.look.units.options.${v}`)]), unitSystem())}
      ${select('clock', t('settings.look.clock.title'), ['24', '12'].map((v) => [v, t(`settings.look.clock.options.${v}`)]), clockSystem())}
      <label class="news-stats">
        <input type="checkbox" name="stats" ${statsSetting.get() ? 'checked' : ''}>
        <span><strong>${t('settings.data.stats.title')}</strong><small>${t('settings.data.stats.hint')}</small></span>
      </label>
    </div>`;
  // Gefragt ist mit der Begrüßung – vorher zählt und schickt WMap nichts (services/usage.js)
  statsSetting.markAsked();
  return ask({
    auto: true, icon: 'waving_hand', title: t('news.welcome.title'), className: 'news',
    html: `${choices}${paragraphs(ownValue('news.welcome.text') ?? m.welcome)}<p class="news-version">${t('news.version', { version: esc(await runningVersion()) })}</p>`,
    buttons: [{ value: 'ok', label: t('news.welcome.go'), icon: 'map', primary: true }],
    setup: (dlg) => dlg.querySelector('.news-choices').addEventListener('change', (e) => {
      if (e.target.name === 'theme') theme.set(e.target.value);
      // Voreingestellt nach dem Land des Geräts (core/units.js) – gespeichert wird erst eine eigene Wahl
      if (e.target.name === 'units') { local.set(UNITS_KEY, e.target.value); refreshUnits(); dispatchEvent(new Event('wmap:units')); }
      if (e.target.name === 'clock') { local.set(CLOCK_KEY, e.target.value); refreshUnits(); }
      if (e.target.name === 'stats') statsSetting.set(e.target.checked);
      if (e.target.name !== 'language') return;
      setLanguage(e.target.value);
      local.set(SEEN, null);
      location.reload();
    }),
  });
}

/* ── Was neu ist ──────────────────────────────────────────────────────────── */

/** Text in der gewählten Sprache, sonst Englisch, sonst Deutsch: { de, en, … } */
const say = (o) => o?.[lang.slice(0, 2)] ?? o?.en ?? o?.de ?? '';
// So beginnen Fehlerbehebungen in den Listen ohne eigene Datei (bis 2.0.1)
const FIX = /^Fix\s*\d*\s*:\s*/;

const files = new Map();
/**
 * Neuerungen einer Version → { new: [{ title?, text }], fix: [Text] }. Aus news/<Version>/short.json
 * (alle Sprachen in einer Datei, vom Server – so auch schon vor dem Update zu lesen); sonst die einfache Liste
 */
async function newsOf(v) {
  if (v.news) {
    if (!files.has(v.version)) files.set(v.version, fetch(`./news/${v.version}/short.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    const d = await files.get(v.version);
    if (d) return { new: d.new.map((x) => ({ title: say(x.title), text: say(x.text) })), fix: d.fix.map(say) };
    files.delete(v.version);
  }
  const list = v.changes ?? [];
  return { new: list.filter((c) => !FIX.test(c)).map((text) => ({ text })), fix: list.filter((c) => FIX.test(c)).map((c) => c.replace(FIX, '').replace(/^\p{Ll}/u, (x) => x.toUpperCase())) };
}

/** Versionen als HTML: oben der Verweis auf die ausführliche Seite, dann die Neuerungen (das Wichtigste zuerst), dann die Fixes */
async function releases(list) {
  const parts = await Promise.all(list.map(newsOf));
  return list.map((v, i) => `<section class="news-release">
      <h3>${t('news.version', { version: esc(v.version) })}${v.date ? ` <small>${DATE.format(new Date(v.date))}</small>` : ''}</h3>
      ${v.news ? `<a class="news-more" href="./news/index.html?v=${esc(v.version)}&amp;lang=${lang.slice(0, 2)}"><span class="msr">article</span> ${t('news.changelog.page')}</a>` : ''}
      ${parts[i].new.length ? `<h4>${t('news.changelog.new')}</h4><ul>${parts[i].new.map((x) => `<li>${x.title ? `<strong>${x.title}</strong>` : ''}${x.title ? `<span>${x.text}</span>` : x.text}</li>`).join('')}</ul>` : ''}
      ${parts[i].fix.length ? `<h4>${t('news.changelog.fixed')}</h4><ul class="news-fixes">${parts[i].fix.map((x, n) => `<li><b>Fix ${n + 1}:</b> ${x}</li>`).join('')}</ul>` : ''}
    </section>`).join('');
}

const TOP = 3;                         // so viele Überschriften stehen im Hinweis auf eine neue Version

/** Kurz für den Hinweis: die wichtigsten Überschriften (reihum aus jeder Version die oberste, dann die nächste), der Rest – auch die Fixes – zum Aufklappen */
async function headlines(list) {
  const parts = await Promise.all(list.map(newsOf));
  const all = [];
  for (let i = 0; i < Math.max(0, ...parts.map((p) => p.new.length)); i++) all.push(...parts.filter((p) => p.new[i]).map((p) => p.new[i].title ?? p.new[i].text));
  all.push(...parts.flatMap((p) => p.fix));
  if (!all.length) return '';
  const more = all.length - TOP, items = (list) => list.map((x) => `<li>${x}</li>`).join('');
  return `<ul class="update-news">${items(all.slice(0, TOP))}</ul>
    ${more > 0 ? `<details class="update-more"><summary>${t('news.update.more', { n: more })}</summary><ul>${items(all.slice(TOP))}</ul></details>` : ''}
    <p class="update-details">${t('news.update.details')}</p>`;
}

/**
 * Was neu ist. `since`: nur Versionen danach bis zu dieser App (nach einem
 * Update), sonst alle (z. B. aus der Übersicht).
 */
export async function showChangelog(m = null, { since = null } = {}) {
  m ??= await load();
  const current = await runningVersion();
  const list = (m?.changelog ?? []).filter((v) => compareVersions(v.version, current) <= 0
    && (since === null || compareVersions(v.version, since) > 0));
  if (!list.length) return;
  const title = since === null ? t('news.changelog.all')
    : list.length === 1 ? t('news.changelog.one', { version: list[0].version }) : t('news.changelog.since', { version: since });
  await ask({
    auto: since !== null, icon: 'new_releases', title, className: 'news',
    html: await releases(list),
    buttons: [{ value: 'ok', label: t('common.ok'), primary: true }],
  });
}

/* ── Updates ──────────────────────────────────────────────────────────────── */

let offer = null;                      // offener Hinweis auf eine neue Version: Alle Aufrufe teilen sich denselben

/** Neue Version? Zwingend bei minVersion bzw. minAppVersion (die Popups gehen dann nicht zu). */
export async function checkUpdates(m) {
  const latest = m.changelog?.[0]?.version ?? null;
  const current = await runningVersion();
  const app = await appVersion();
  if (app && m.minAppVersion && compareVersions(app, m.minAppVersion) < 0) return appRequired(m.minAppVersion);
  // Die App ist nicht die aktuelle: erst sie, dann die Oberfläche – das Web-Update wird nicht angeboten
  // Die App, die zur neuesten Version gehört (steht an jedem Eintrag im changelog)
  const want = m.changelog?.find((e) => e.appVersion)?.appVersion;
  if (app && want && compareVersions(app, want) < 0) {
    // Geht die Oberfläche hier gar nicht mehr (minVersion), führt kein Weg an der neuen App vorbei
    if (m.minVersion && compareVersions(current, m.minVersion) < 0) return appRequired(want);
    return session.get(LATER_APP) === want ? null : appHint(app, want);
  }
  if (m.minVersion && compareVersions(current, m.minVersion) < 0) return uiUpdate(latest, { forced: true, current, log: m.changelog });
  if (latest && compareVersions(current, latest) < 0 && session.get(LATER) !== latest) return (offer ??= uiUpdate(latest, { forced: false, current, log: m.changelog }).finally(() => { offer = null; }));
  return null;
}

/**
 * Popup, das man nicht wegklicken kann (zwingend) bzw. mit „Später“.
 * `buttons`: [{ value, label, icon?, primary? }], `onPick(value, dlg)` – gibt
 * sie true zurück, schließt das Popup.
 */
async function updateDialog({ icon, title, html, buttons, closable, onPick }) {
  await whenFree();
  document.getElementById('update-dialog')?.uDFinish?.('close');
  return ask({
    id: 'update-dialog', className: 'news', icon, title, closable,
    html: `${html}<p class="update-status" hidden></p>`,
    // Jeder Knopf fragt erst onPick – das Popup schließt nur, wenn es true liefert
    buttons: buttons.map((b) => ({ ...b, run: async (dlg, done) => { if (await onPick(b.value, dlg)) done(b.value); } })),
  });
}

const status = (dlg, text) => { const p = dlg.querySelector('.update-status'); p.hidden = !text; p.textContent = text ?? ''; };
const busy = (dlg, on) => dlg.querySelectorAll('button').forEach((b) => { b.disabled = on; });

/* Neu laden unterbräche das – dann beim nächsten Start */
async function underway() {
  if (document.body.classList.contains('navigating')) return true;
  const { recorder } = await import('../data/tracks.js');
  return !!recorder.active;
}

/** Neue Oberfläche: „Neue Version verfügbar“ (mit Später) bzw. zwingend; nach „Aktualisieren“ nur noch der Ladebalken */
async function uiUpdate(latest, { forced, current = APP_VERSION, log = [] }) {
  // Alles seit der laufenden Version – vom Server, also schon vor dem Update zu lesen
  const fresh = log.filter((v) => compareVersions(v.version, current) > 0 && (v.news || v.changes?.length));
  const news = await headlines(fresh).catch(() => '');
  await whenFree();
  // Inzwischen beantwortet (anderer Aufruf) oder unterwegs: nicht (noch einmal) fragen
  if (!forced && (session.get(LATER) === latest || await underway())) return null;
  const buttons = forced ? [{ value: 'update', label: t('news.update.button'), icon: 'system_update', primary: true }]
    : [{ value: 'update', label: t('news.update.button'), icon: 'system_update', primary: true }, { value: 'later', label: t('common.later') }];
  return updateDialog({
    icon: 'system_update',
    title: forced ? t('news.update.forced_title') : t('news.update.title'),
    html: `<p class="update-text">${forced ? t('news.update.forced_text', { version: esc(current) })
      : t('news.update.text', { version: esc(latest ?? '') })}</p>
      <div class="update-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><i></i></div>
      ${news}`,
    buttons, closable: false,
    onPick: async (v, dlg) => {
      if (v === 'later') { session.set(LATER, latest); return true; }
      const actions = dlg.querySelector('.confirm-actions');
      const text = dlg.querySelector('.update-text');
      const before = text.textContent;
      const bar = dlg.querySelector('.update-bar');
      actions.style.display = 'none';
      text.textContent = t('news.update.loading', { version: latest ?? '' });
      bar.hidden = false;
      status(dlg, t('news.update.moment'));
      const onProgress = (e) => {
        if (e.data?.type !== 'update-progress' || !e.data.total) return;
        const pct = Math.round((e.data.done / e.data.total) * 100);
        bar.setAttribute('aria-valuenow', pct);
        bar.querySelector('i').style.width = `${pct}%`;
        status(dlg, t('news.update.percent', { pct }));
      };
      navigator.serviceWorker?.addEventListener('message', onProgress);
      const r = await applyUpdate();
      if (r) {
        navigator.serviceWorker?.removeEventListener('message', onProgress);
        actions.style.display = '';
        text.textContent = before;
        bar.hidden = true;
        // Passt auf dem Server nicht alles zusammen (Upload unvollständig), kommt die neue Fassung nicht (sw-app.js)
        status(dlg, r.state === 'unavailable' ? t('news.update.unavailable') : `${t('news.update.failed')}${r.why ? ` (${r.why})` : ''}`);
      }
      return false;
    },
  });
}

/**
 * Neueste Fassung laden, prüfen, umschalten und neu laden (core/updater.js, sw-app.js) → null, wenn neu geladen wird.
 * Klappt es nicht (kein Netz, Upload unvollständig …): { state, why? } – die gespeicherte Fassung bleibt.
 */
export async function applyUpdate() {
  session.set(UPDATED, '1');
  const up = window.wmapUpdater;
  const r = await up.update().catch((err) => ({ state: 'failed', why: err?.message }));
  if (r.state === 'ready') { await up.apply(); return null; }
  // Die Neuigkeiten nennen schon eine neue Nummer, die Dateiliste noch nicht: Der Upload läuft
  const latest = (await load())?.changelog?.[0]?.version;
  const own = r.state === 'none' ? await up.version() : null;
  if (own && latest && compareVersions(own.version, latest) < 0) { session.set(UPDATED, null); return { state: 'unavailable' }; }
  // Sonst läuft schon die neueste (oder es gibt keinen Service Worker): Dann ist nur die Seite von vorhin
  if (r.state === 'none') { location.reload(); return null; }
  session.set(UPDATED, null);
  return r;
}

const STORE = 'https://play.google.com/store/apps/details?id=de.wuefl.wmap';
const SITE = 'https://wuefl.de/wmap/#download';

const openStore = (android) => {
  const url = android ? STORE : SITE;
  const core = window.__TAURI__?.core;
  if (core) core.invoke('plugin:browser|open', { url, external: true }).catch(() => window.open(url, '_blank'));
  else window.open(url, '_blank');
};

/**
 * Es gibt eine neuere App (Tauri-Teil) als die installierte: Hinweis mit Link, „Später“ geht. Die neue
 * Oberfläche kommt erst nach dem Update der App (sw-app.js appTooOld).
 */
function appHint(app, want) {
  const android = /Android/i.test(navigator.userAgent);
  return updateDialog({
    icon: 'system_update',
    title: t('news.app.title'),
    html: `<p>${t('news.app.text', { want: esc(want), app: esc(app), where: t(android ? 'news.app.via_store' : 'news.app.via_site') })}</p>`,
    buttons: [
      { value: 'open', label: android ? t('news.app.to_store') : t('news.app.to_site'), icon: 'open_in_new', primary: true },
      { value: 'later', label: t('common.later') },
    ],
    closable: true,
    onPick: async (v) => {
      if (v === 'later') { session.set(LATER_APP, want); return true; }
      openStore(android);
      return false;
    },
  });
}

/**
 * Die App selbst ist zu alt (Tauri-Teil): gesperrt. Erst sichern (Ordner bzw.
 * ZIP), dann Play Store bzw. Download-Seite – das Popup bleibt, bis die neue
 * App installiert ist.
 */
async function appRequired(min) {
  const { folder, zipBackup, syncSummary } = await import('../data/folder.js');
  const { download } = await import('../data/store.js');
  const i = await folder.info().catch(() => null);
  const inFolder = !!(i?.connected && i.permission === 'granted');
  const android = /Android/i.test(navigator.userAgent);
  return updateDialog({
    icon: 'system_update',
    title: t('news.app.required_title'),
    html: `<p>${t('news.app.required_text', { min: esc(min), where: t(android ? 'news.app.via_store' : 'news.app.via_site') })}</p>`,
    buttons: [
      { value: 'backup', label: inFolder ? t('backup.to_folder', { name: i.name }) : t('backup.to_zip'), icon: 'save' },
      { value: 'open', label: android ? t('news.app.to_store') : t('news.app.to_site'), icon: 'open_in_new', primary: true },
    ],
    closable: false,
    onPick: async (v, dlg) => {
      if (v === 'backup') {
        busy(dlg, true);
        try {
          if (inFolder) status(dlg, t('backup.done', { summary: syncSummary(await folder.sync()) }));
          else {
            status(dlg, t('backup.creating'));
            const saved = await download(`wmap-sicherung-${new Date().toISOString().slice(0, 10)}.zip`, await zipBackup(), 'application/zip');
            status(dlg, saved ? t('backup.saved_as', { name: saved.name ?? 'wmap-sicherung.zip' }) : null);
          }
        } catch (err) { status(dlg, t('backup.failed', { reason: err.message })); }
        busy(dlg, false);
        return false;
      }
      openStore(android);
      return false;
    },
  });
}
