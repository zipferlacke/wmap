/**
 * Meine Touren › Aufgezeichnet: „Sortieren und filtern“ (Knopf neben der Suche). Jede Wahl gilt sofort, die Liste
 * dahinter zieht mit. Nur was von der Voreinstellung abweicht, steht danach als Chip über der Liste (chips).
 *
 *   openFilter({ view, sorts, sports, tags, since, count, onChange })
 *     view      { sort, dir, sport, tag, since } – wird geändert
 *     sorts …   [[Wert, Beschriftung, Symbol?]] zur Auswahl
 *     count()   so viele Touren sind es gerade
 *     onChange(feld)
 */
import { ask } from '../ui/dialogs.js';
import { trackShow, SHOW_OPTIONS } from '../data/track-look.js';
import { local } from '../data/store.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

/** Was auf der Karte liegt – wie in den Einstellungen; von Hand umgestellte Jahre gelten dann nicht mehr */
export function setShow(v) { trackShow.set(v); local.set('wmap.tracks.years', {}); }

export function openFilter({ view, sorts, sports, tags, since, count, onChange }) {
  const chip = (field, cur) => ([v, label, icon]) => {
    const on = String(cur) === String(v);
    const mark = field === 'sort' && on ? (view.dir < 0 ? 'arrow_downward' : 'arrow_upward') : icon;
    return `<button type="button" class="chip" data-pick="${field}" data-v="${esc(v)}" aria-pressed="${on}"${field === 'sort' && on ? ` title="${view.dir < 0 ? t('wege.view.dir.down') : t('wege.view.dir.up')}"` : ''}>${mark ? `<span class="msr">${mark}</span>` : ''}${esc(label)}</button>`;
  };
  const row = (title, field, list, cur) => `<h4>${title}</h4><div class="chip-row" role="group" aria-label="${title}">${list.map(chip(field, cur)).join('')}</div>`;
  const body = () => row(t('wege.view.sort.label'), 'sort', sorts, view.sort)
    + row(t('wege.view.sport.label'), 'sport', [['', t('wege.view.sport.all')], ...sports], view.sport)
    + (tags.length ? row(t('wege.view.tag.label'), 'tag', [['', t('wege.view.tag.all')], ...tags.map((x) => [x, x, 'sell'])], view.tag) : '')
    + row(t('wege.view.since.label'), 'since', since, view.since)
    + row(t('wege.look.on_map'), 'show', SHOW_OPTIONS, trackShow.get());
  return ask({
    icon: 'tune', title: t('wege.view.toolbar'), className: 'wege-filter', html: `<div class="wege-filter-body">${body()}</div>`,
    buttons: [
      { value: 'reset', label: t('wege.view.reset'), run: (dlg) => {
        Object.assign(view, { sort: 'date', dir: -1, sport: '', tag: '', since: '' });
        setShow('all');
        onChange('reset');
        dlg.paintFilter();
      } },
      { value: 'ok', label: t('wege.view.done', { n: count() }), primary: true }],
    setup: (dlg) => {
      const box = dlg.querySelector('.wege-filter-body');
      dlg.paintFilter = () => {
        const { field, v } = document.activeElement?.closest?.('[data-pick]')?.dataset.pick ? { field: document.activeElement.dataset.pick, v: document.activeElement.dataset.v } : {};
        box.innerHTML = body();
        if (field) box.querySelector(`[data-pick="${field}"][data-v="${CSS.escape(v)}"]`)?.focus();
        dlg.querySelector('.confirm-actions [value="ok"]').textContent = t('wege.view.done', { n: count() });
      };
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pick]');
        if (!b) return;
        const { pick: field, v } = b.dataset;
        if (field === 'show') setShow(v);
        // Dieselbe Sortierung noch einmal: umgedreht. Sonst Name von A bis Z, Zahlen und Datum absteigend
        else if (field === 'sort') { if (view.sort === v) view.dir = -view.dir; else Object.assign(view, { sort: v, dir: v === 'name' ? 1 : -1 }); }
        else view[field] = v;
        onChange(field);
        dlg.paintFilter();
      });
    },
  });
}
