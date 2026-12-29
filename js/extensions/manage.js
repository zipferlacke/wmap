/**
 * Erweiterungen holen, zustimmen lassen, aktuell halten.
 *
 * WMap führt immer die gespeicherte Fassung aus, nie die im Netz: Beim Hinzufügen kommt der Code einmal von der
 * Adresse und bleibt samt Kennung (hash) hier. Einmal am Tag sieht WMap nach einer neuen. Will die nicht mehr als
 * die alte, wird sie übernommen; will sie mehr, wartet sie (`pending`), bis der Nutzer zustimmt.
 *
 * Adressen: eine wmap-plugin.json, eine .js-Datei (ohne Rechte) oder ein GitHub-Projekt – alles direkt vom
 * Anbieter, nichts läuft über den WMap-Server.
 */
import { ask } from '../ui/dialogs.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { extensions } from '../map/extensions.js';
import { readManifest, rightsOf, wantsMore, mustForget } from './rights.js';
import { hashOf } from './box.js';
import { forget } from './api.js';

const DAY = 24 * 3600e3;
const MAX_CODE = 2e6;

/** Eingetippte Adresse → Adresse der Beschreibungsdatei oder des Codes; null: keine brauchbare */
export function sourceUrl(typed) {
  let u;
  try { u = new URL(String(typed).trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (/^(www\.)?github\.com$/.test(u.hostname)) {
    const [user, repo, kind, branch, ...path] = u.pathname.split('/').filter(Boolean);
    if (!user || !repo) return null;
    const base = `https://raw.githubusercontent.com/${user}/${repo.replace(/\.git$/, '')}`;
    if (kind === 'blob' && path.length) return `${base}/${branch}/${path.join('/')}`;
    return `${base}/${kind === 'tree' && branch ? [branch, ...path].join('/') : 'HEAD'}/wmap-plugin.json`;
  }
  return /\.(m?js|json)$/i.test(u.pathname) ? u.href : null;
}

async function get(url) {
  let r;
  try { r = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache' }); } catch { throw new Error(t('plugins.error.unreachable')); }
  if (!r.ok) throw new Error(t('plugins.error.status', { status: r.status }));
  const text = await r.text();
  if (text.length > MAX_CODE) throw new Error(t('extensions.error.too_big'));
  return text;
}
/** → { name, description, operator, version, rights, bad, code, hash } */
export async function fetchExtension(url) {
  if (/\.m?js$/i.test(new URL(url).pathname)) {
    const code = await get(url);
    return { ...readManifest({ name: '' }), code, hash: await hashOf(code) };
  }
  let conf;
  try { conf = JSON.parse(await get(url)); } catch (err) { throw err instanceof SyntaxError ? new Error(t('extensions.error.manifest')) : err; }
  const m = readManifest(conf);
  const script = new URL(m.script, url);
  if (script.protocol !== 'https:') throw new Error(t('extensions.error.manifest'));
  const code = await get(script.href);
  return { ...m, code, hash: await hashOf(code) };
}

/* ── Rechte zeigen und zustimmen ──────────────────────────────────────────── */

const TAB_NAME = { geplant: 'wege.tabs.planned', wege: 'wege.tabs.recorded', bahn: 'wege.tabs.transit', orte: 'wege.tabs.places' };
/** Rechte in Worten → [[Symbol, Text]] */
export function rightsText(x) {
  const r = rightsOf(x);
  return [
    ...(r.tours ? [['route', t('extensions.rights.tours')], ['wifi_off', t('extensions.rights.no_way_out')]] : []),
    ...(r.internet.length ? [['language', t('extensions.rights.internet', { hosts: r.internet.join(', ') })], ['lock', t('extensions.rights.no_tours')]] : []),
    ...(!r.tours && !r.internet.length ? [['lock', t('extensions.rights.none')]] : []),
    ...(r.tab ? [['tab', r.tab.replaces ? t('extensions.rights.tab_replaces', { name: r.tab.name, old: t(TAB_NAME[r.tab.replaces]) }) : t('extensions.rights.tab', { name: r.tab.name })]] : []),
    ...(r.bar ? [['reorder', t('extensions.rights.bar')]] : []),
  ];
}
export const rightsHtml = (x) => `<ul class="ext-rights">${rightsText(x).map(([icon, s]) => `<li><span class="msr">${icon}</span><span>${esc(s)}</span></li>`).join('')}</ul>`;
export const badText = (bad) => (bad ? t(`extensions.error.${bad}`) : '');

/** Nachfragen: Was sie darf. → true, wenn der Nutzer einverstanden ist */
export async function approve(x, { update = false } = {}) {
  return await ask({
    icon: 'extension', title: t(update ? 'extensions.approve.update' : 'extensions.approve.title', { name: x.name }),
    html: `${x.operator ? `<p class="muted">${esc(t('plugins.detail.operator', { operator: x.operator }))}</p>` : ''}${rightsHtml(x)}`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t(update ? 'extensions.approve.take' : 'plugins.detail.activate'), primary: true }],
  }) === 'yes';
}

/* ── Neue Fassungen ───────────────────────────────────────────────────────── */

/** Fassung übernehmen; hatte die alte Touren und die neue Internet, vergisst WMap, was sie sich gemerkt hat */
export async function take(x, next) {
  if (mustForget(rightsOf(x), next.rights)) await forget(x.id);
  const { name, description, operator, version, rights, code, hash } = next;
  const changed = wantsMore(rightsOf(x), rights);
  await extensions.patch(x.id, { ...(name ? { name } : {}), ...(description ? { description } : {}), ...(operator && !x.pluginId ? { operator } : {}), version, rights, code, hash, pending: null, bad: null, checked: Date.now(),
    ...(changed ? { position: false } : {}) });
}
/** Nachsehen, ob es etwas Neues gibt → 'same' | 'taken' | 'asks' */
export async function checkUpdate(x) {
  const next = await fetchExtension(x.source ?? x.url);
  if (next.bad) throw new Error(badText(next.bad));
  if (next.hash === x.hash && JSON.stringify(next.rights) === JSON.stringify(rightsOf(x))) { await extensions.patch(x.id, { checked: Date.now(), version: next.version, pending: null }); return 'same'; }
  if (wantsMore(rightsOf(x), next.rights)) { await extensions.patch(x.id, { checked: Date.now(), pending: next }); return 'asks'; }
  await take(x, next);
  return 'taken';
}
/** Einmal am Tag, im Hintergrund: → Namen der Erweiterungen, die auf eine Zustimmung warten */
export async function dailyCheck() {
  const waiting = [];
  for (const x of await extensions.all()) {
    if (!x.active || !x.url || !x.code || Date.now() - (x.checked ?? 0) < DAY) continue;
    const known = x.pending?.hash;
    try { if (await checkUpdate(x) === 'asks' && (await extensions.get(x.id))?.pending?.hash !== known) waiting.push(x.name); } catch { await extensions.patch(x.id, { checked: Date.now() }); }
  }
  return waiting;
}
