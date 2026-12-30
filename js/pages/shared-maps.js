/**
 * „Mit mir geteilt“ unter Erweiterungen › Eigene: Karten, die jemand geteilt hat und die WMap beim Öffnen auf diesem Gerät
 * gemerkt hat (pages/karte.js remember). Auf der Hauptkarte zeigen oder nicht, löschen, wie lange der Link noch gilt.
 * Was man selbst teilt, steht auf einer eigenen Seite (geteilt.html).
 * Was seit zwei Monaten niemand geöffnet hat, schlägt WMap zum Aufräumen vor – gelöscht wird nur hier.
 */
import { layers } from '../map/layers.js';
import { isShared } from '../data/own-map.js';
import { provider } from '../services/fetch.js';
import { ask, toast } from '../ui/dialogs.js';
import { esc } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const STALE_MS = 60 * 864e5;
const seen = (l) => l.opened ?? l.created ?? 0;
const over = (l) => !!l.source.gone || (l.source.expires ?? Infinity) * 1000 < Date.now();
const day = (ms) => new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
const where = (l) => (over(l) ? t('shared_maps.over') : l.source.kind === 'share' ? (l.source.expires ? t('shared_maps.until', { date: day(l.source.expires * 1000) }) : t('shared_maps.fresh'))
  : l.source.kind === 'url' ? t('shared_maps.from', { host: provider(l.source.url) ?? new URL(l.source.url).hostname }) : t('shared_maps.link'));
const opened = (l) => (new Date(seen(l)).toDateString() === new Date().toDateString() ? t('shared_maps.today') : t('shared_maps.opened', { date: day(seen(l)) }));
const dot = (l) => { const p = l.data?.features?.[0]?.properties; return `<span class="msr own-dot" style="--dot:${esc(p?.color ?? l.color)}">${esc(p?.icon ?? 'map')}</span>`; };

export { isShared };
/** Abschnitt in `box` zeichnen; `changed()` nach jeder Änderung */
export function paintSharedMaps(box, all, changed) {
  const list = all.filter(isShared).sort((a, b) => seen(b) - seen(a)), stale = list.filter((l) => Date.now() - seen(l) > STALE_MS);
  box.hidden = !list.length;
  box.innerHTML = !list.length ? '' : `<h2>${t('shared_maps.title')}</h2>${list.map((l) => { const on = l.onMain && l.visible; return `<div class="shared-row${over(l) ? ' over' : ''}" data-shared="${esc(l.id)}">${dot(l)}
      <a href="./karte.html?id=${encodeURIComponent(l.id)}&zurueck=eigene"><strong>${esc(l.name)}</strong><small>${esc(where(l))} · ${esc(opened(l))}</small></a>
      <button type="button" data-do="eye" aria-pressed="${!!on}" title="${t('shared_maps.eye')}" aria-label="${t('shared_maps.eye')}"><span class="msr">${on ? 'visibility' : 'visibility_off'}</span></button>
      <button type="button" data-do="drop" title="${t('common.delete')}" aria-label="${t('common.delete')}"><span class="msr">delete</span></button></div>`; }).join('')}
    ${stale.length ? `<button type="button" class="shared-ask" data-do="tidy"><span class="msr">cleaning_services</span><span><strong>${t('shared_maps.tidy.title')}</strong><small>${t('shared_maps.tidy.text', { n: stale.length })}</small></span><span class="msr">chevron_right</span></button>` : ''}`;
  box.onclick = async (e) => {
    const act = e.target.closest('[data-do]')?.dataset.do, l = list.find((x) => x.id === e.target.closest('[data-shared]')?.dataset.shared);
    if (act === 'eye') { const on = !(l.onMain && l.visible); await layers.put({ ...l, onMain: on, visible: on || l.visible }); changed(); }
    if (act === 'drop' && await ask({ icon: 'delete', title: t('own_map.remove.title', { name: l.name }), text: t('shared_maps.drop'), buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'yes', label: t('common.delete'), primary: true }] }) === 'yes') { await layers.remove(l.id); changed(); }
    if (act === 'tidy') tidy(stale, changed);
  };
}
async function tidy(stale, changed) {
  const picked = await ask({
    icon: 'cleaning_services', title: t('shared_maps.tidy.question'),
    html: `<p class="muted">${t('shared_maps.drop')}</p><div class="shared-tidy">${stale.map((l) => `<label class="shared-row"><input type="checkbox" value="${esc(l.id)}" ${over(l) ? 'checked' : ''}><span class="shared-text"><strong>${esc(l.name)}</strong><small>${esc(where(l))} · ${esc(opened(l))}</small></span></label>`).join('')}</div>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('shared_maps.tidy.go'), primary: true }],
    read: (dlg) => [...dlg.querySelectorAll('.shared-tidy input:checked')].map((x) => x.value),
  });
  if (!Array.isArray(picked) || !picked.length) return;
  for (const id of picked) await layers.remove(id);
  toast(t('shared_maps.tidy.done', { n: picked.length }));
  changed();
}
