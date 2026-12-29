/**
 * „Von mir geteilt“ (geteilt.html): alles, was andere über einen Link oder den Katalog von mir sehen – Karten, Touren,
 * Aufzeichnungen. Je Eintrag Name, wo es liegt, wie lange der Link gilt, Aufrufe der letzten drei Monate und Platz bei WMap.
 *
 *   Karten                    Ebenen mit `share` oder `address` (data/map-share.js)
 *   Touren, Aufzeichnungen    kurze Links und gemeinsames Planen (data/short-link.js myShares)
 *   Katalog                   Touren und Erweiterungen des WMap-Kontos (nur angemeldet)
 *
 * Namen, Adressen und das Recht, einen Link zu beenden, kennt nur dieses Gerät. Links, in denen alles selbst steckt, belegen
 * nirgends Platz und lassen sich nicht zurückholen – sie stehen darum nicht hier.
 */
import { mountAppBar } from '../ui/appbar.js';
import { layers } from '../map/layers.js';
import { isShared } from '../data/own-map.js';
import { shareInfo, setShare, endShare, shareUrl, isGone } from '../data/map-share.js';
import { myShares } from '../data/short-link.js';
import { tours } from '../data/store.js';
import { tracks } from '../data/tracks.js';
import { api } from '../services/api.js';
import { konto } from '../services/konto.js';
import { provider } from '../services/fetch.js';
import { pageUrl } from '../ui/share.js';
import { ask, toast } from '../ui/dialogs.js';
import { esc } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const $ = (s) => document.querySelector(s);
mountAppBar();

const KIND = { karte: ['map', '#e8590c'], tour: ['route', '#1a73e8'], plan: ['group', '#1a73e8'], weg: ['timeline', '#2f9e44'], katalog: ['public', '#7048e8'] };
const day = (sec) => { const d = new Date(sec * 1000); return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); };
const size = (n) => (n < 1e6 ? t('geteilt.kb', { n: Math.max(1, Math.round(n / 1000)).toLocaleString(locale) }) : t('geteilt.mb', { n: (n / 1e6).toLocaleString(locale, { maximumFractionDigits: 1 }) }));
const sum = (views) => Object.values(views ?? {}).reduce((a, b) => a + b, 0);
const now = () => Date.now() / 1000;

let items = [], catalogError = false;

/** Was dieses Gerät weiß; Aufrufe und Platz kommen danach vom Server (ask) */
async function collect() {
  const [ls, ws] = await Promise.all([layers.all().catch(() => []), tracks.all().catch(() => [])]);
  const maps = ls.filter((l) => l.styled && !isShared(l) && (l.share || l.address)).map((l) => {
    const s = l.share, url = s?.url ?? (s ? '' : l.address);
    return { id: `k${l.id}`, kind: 'karte', name: l.name, open: `./karte.html?id=${encodeURIComponent(l.id)}&zurueck=geteilt`, link: s ? shareUrl(s) : `${pageUrl('karte.html')}?von=${encodeURIComponent(l.address)}`,
      where: url ? url.replace(/^https:\/\//, '') : t('geteilt.at_wmap'), hidden: s?.kind === 'ziel', known: url && provider(url), expires: s?.expires ?? null, renew: !!s?.renew, gone: !!s?.gone, size: null, layer: l,
      info: s && (() => shareInfo(s)), end: async () => { if (s && !s.gone) await endShare(s).catch((err) => { if (!isGone(err)) throw err; }); const cur = await layers.get(l.id); delete cur.share; delete cur.address; await layers.put(cur); },
      longer: s && (async () => { const { expires } = await setShare(s, { prolong: true }); const cur = await layers.get(l.id); cur.share.expires = expires; await layers.put(cur); return expires; }) };
  });
  const all = tours.all();
  const links = myShares.all().map((s) => {
    // Beim gemeinsamen Planen steht an der Tour, wie lange noch und ob es sie noch gibt
    const tk = s.kind === 'weg' ? ws.find((w) => w.id === s.from) : all.find((x) => x.collab?.id === s.id) ?? all.find((x) => x.id === s.from);
    const live = s.kind === 'plan' ? tk?.collab : null;
    return { id: `l${s.id}`, kind: s.kind, name: tk?.name || s.name, open: tk ? (s.kind === 'weg' ? `./wege.html?id=${encodeURIComponent(tk.id)}` : `./wege.html?tour=${encodeURIComponent(tk.id)}`) : null, link: myShares.url(s),
      where: t('geteilt.at_wmap'), expires: live?.expires ?? s.expires, gone: !!s.gone || !!live?.gone, size: s.size, info: () => myShares.info(s), save: (more) => myShares.patch(s.id, more),
      end: async () => { if (!s.gone) await myShares.end(s).catch((err) => { if (!isGone(err)) throw err; }); myShares.forget(s.id); } };
  });
  let mine = [];
  catalogError = false;
  if (konto.loggedIn()) {
    try {
      const [ts, ps] = await Promise.all([api(['tours', 'mine']), api(['plugins', 'mine'])]);
      const entry = (x, base, open) => ({ id: `${base}${x.id}`, kind: 'katalog', name: x.name, open, link: null, where: t(x.status === 'public' ? 'geteilt.public' : 'geteilt.private'), size: x.size, forever: true,
        end: () => api([base, 'delete'], { id: x.id }) });
      mine = [...ts.map((x) => entry(x, 'tours', './entdecken.html')), ...ps.map((x) => entry(x, 'plugins', `./plugins.html?id=p${x.id}`))];
    } catch { catalogError = true; }
  }
  items = [...maps, ...links, ...mine];
}

function until(x) {
  if (x.gone || (x.expires && x.expires < now())) return t('geteilt.over');
  if (!x.expires) return x.forever ? '' : t('geteilt.stays');
  return t(x.renew ? 'geteilt.renews' : 'geteilt.until', { date: day(x.expires) });
}
const isOver = (x) => x.gone || (x.expires && x.expires < now());

function paint() {
  const live = items.filter((x) => !isOver(x)), used = live.reduce((n, x) => n + (x.size ?? 0), 0), seen = live.reduce((n, x) => n + (x.views ?? 0), 0);
  $('.geteilt-sum').hidden = !items.length;
  $('.geteilt-sum').innerHTML = `<div><strong>${live.length}</strong><small>${t('geteilt.sum.shared', { n: live.length })}</small></div><div><strong>${seen.toLocaleString(locale)}</strong><small>${t('geteilt.sum.views')}</small></div><div><strong>${used ? size(used) : '0'}</strong><small>${t('geteilt.sum.space')}</small></div>`;
  const group = (title, kinds) => {
    const list = items.filter((x) => kinds.includes(x.kind)).sort((a, b) => Number(isOver(a)) - Number(isOver(b)));
    return list.length ? `<section><h2>${title}</h2>${list.map(row).join('')}</section>` : '';
  };
  $('.geteilt-list').innerHTML = items.length ? group(t('geteilt.groups.maps'), ['karte']) + group(t('geteilt.groups.tours'), ['tour', 'plan']) + group(t('geteilt.groups.tracks'), ['weg']) + group(t('geteilt.groups.catalogue'), ['katalog'])
    + (catalogError ? `<p class="muted">${t('geteilt.catalogue_error')}</p>` : '') : `<p class="muted geteilt-empty"><span class="msr">share</span> ${t('geteilt.empty')}</p>`;
}
function row(x) {
  const [icon, color] = KIND[x.kind], head = `<strong>${esc(x.name || t('geteilt.unnamed'))}</strong>`;
  const facts = [x.kind === 'plan' ? t('geteilt.together') : '', x.where, x.hidden ? t('shared_maps.mine.protected') : ''].filter(Boolean).join(' · ');
  const more = isOver(x) ? '' : [x.views != null ? t('geteilt.views', { n: x.views }) : '', x.size ? size(x.size) : ''].filter(Boolean).join(' · ');
  const text = [head, `<small class="shared-at">${esc(facts)}</small>`, ...[until(x), more].filter(Boolean).map((y) => `<small>${esc(y)}</small>`)].join('');
  return `<div class="shared-row${isOver(x) ? ' over' : ''}" data-id="${esc(x.id)}"><span class="msr own-dot" style="--dot:${color}">${icon}</span>${x.open ? `<a href="${esc(x.open)}">${text}</a>` : `<span class="shared-text">${text}</span>`}
    <button type="button" data-more title="${t('geteilt.more')}" aria-label="${t('geteilt.more')}"><span class="msr">more_vert</span></button></div>`;
}

/** Zahlen vom Server, je Link einzeln: Jeder hat sein eigenes Recht */
async function numbers() {
  await Promise.all(items.filter((x) => x.info && !isOver(x)).slice(0, 60).map(async (x) => {
    try {
      const i = await x.info();
      Object.assign(x, { views: sum(i.views), expires: i.expires, size: i.size, ...(i.renew === undefined ? {} : { renew: i.renew }) });
      x.save?.({ expires: i.expires, size: i.size });
    } catch (err) { if (isGone(err)) { x.gone = true; x.save?.({ gone: true }); } }
  }));
  paint();
}

$('.geteilt-list').addEventListener('click', async (e) => {
  const x = e.target.closest('[data-more]') && items.find((y) => y.id === e.target.closest('[data-id]').dataset.id);
  if (!x) return;
  const over = isOver(x), row1 = (v, icon, label) => `<button type="button" data-pick="${v}"><span class="msr">${icon}</span><span><strong>${label}</strong></span></button>`;
  const v = await ask({
    icon: KIND[x.kind][0], title: x.name || t('geteilt.unnamed'),
    html: `<div class="own-ways">${x.open ? row1('open', 'open_in_full', t('geteilt.act.open')) : ''}${x.link && !over ? row1('copy', 'content_copy', t('own_map.share.link.copy')) + row1('link', 'open_in_new', t('shared_maps.mine.open')) : ''}
      ${x.longer && !over ? row1('longer', 'update', t('own_map.mine.longer')) : ''}${row1('end', over ? 'playlist_remove' : 'link_off', t(over ? 'geteilt.act.forget' : x.kind === 'katalog' ? 'geteilt.act.unpublish' : 'geteilt.act.end'))}</div>`,
    buttons: [{ value: 'no', label: t('common.close') }],
    setup: (dlg, done) => dlg.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pick]'); if (b) done(b.dataset.pick); }),
  });
  if (v === 'open') location.href = x.open;
  if (v === 'link') window.open(x.link, '_blank', 'noopener');
  if (v === 'copy') { try { await navigator.clipboard.writeText(x.link); toast(t('own_map.share.link.copied')); } catch { toast(t('own_map.copy_failed')); } }
  if (v === 'longer') { try { x.expires = await x.longer(); toast(t('geteilt.until', { date: day(x.expires) })); paint(); } catch (err) { toast(err.message); } }
  if (v === 'end') {
    if (!over && await ask({ icon: 'link_off', title: t('own_map.mine.end_title'), text: t(x.kind === 'katalog' ? 'geteilt.end_catalogue' : 'geteilt.end_text'), buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('own_map.mine.end'), primary: true }] }) !== 'yes') return;
    try { await x.end(); items = items.filter((y) => y !== x); paint(); } catch (err) { toast(err.message); }
  }
});

await collect();
paint();
numbers();
