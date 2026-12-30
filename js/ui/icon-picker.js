/**
 * Symbol aussuchen: häufige nach Themen, darüber eine Suche über die ganze Symbolschrift (über 3000).
 *   const name = await pickIcon('storefront', { color: '#2f9e44' });   → Name oder null
 */
import { ask } from './dialogs.js';
import { iconGroups } from '../data/icon-words.js';
import { local } from '../data/store.js';
import { locale, t } from '../core/i18n.js';

const LAST = 'wmap.icons.last';
const MAX = 240;
let every = null;
const all = () => { every ??= fetch('./appdata/icons.json').then((r) => r.json()).catch(() => { every = null; return []; }); return every; };
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const usedIcon = (name) => local.set(LAST, [name, ...(local.get(LAST, []) ?? []).filter((x) => x !== name)].slice(0, 6));

export async function pickIcon(current = null, { color = '' } = {}) {
  const groups = iconGroups(locale), known = new Map(groups.flatMap((g) => g.icons.map((i) => [i.name, i])));
  const cell = (n) => `<button type="button" data-icon="${n}" aria-pressed="${n === current}" title="${known.get(n)?.label ?? n.replaceAll('_', ' ')}"><span class="msr">${n}</span></button>`;
  const block = (title, names) => (names.length ? `<h3>${title}</h3><div class="icon-grid">${names.map(cell).join('')}</div>` : '');
  const start = () => block(t('own_map.icon.last'), (local.get(LAST, []) ?? []).filter((x) => /^[a-z0-9_]+$/.test(x))) + groups.map((g) => block(g.title, g.icons.map((i) => i.name))).join('');
  const v = await ask({
    icon: 'category', title: t('own_map.icon.title'), className: 'icon-picker',
    html: `<label class="icon-search"><span class="msr">search</span><input type="search" placeholder="${t('own_map.icon.search')}" aria-label="${t('own_map.icon.search')}"></label><div class="icon-list">${start()}</div>`,
    buttons: [{ value: 'no', label: t('common.cancel') }],
    setup(dlg, done) {
      if (color) dlg.style.setProperty('--icon-color', color);
      const list = dlg.querySelector('.icon-list'), input = dlg.querySelector('input');
      dlg.addEventListener('click', (e) => { const b = e.target.closest('[data-icon]'); if (b) done(b.dataset.icon); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
      input.addEventListener('input', async () => {
        const q = norm(input.value.trim());
        if (!q) { list.innerHTML = start(); return; }
        const names = await all();
        if (norm(input.value.trim()) !== q) return;
        const own = [...known.values()].filter((i) => norm(i.words).split(' ').some((w) => w.startsWith(q))).map((i) => i.name);
        const words = q.split(/[\s_]+/);
        const rest = names.filter((n) => !own.includes(n) && words.every((w) => n.includes(w))).sort((a, b) => b.startsWith(q) - a.startsWith(q) || a.length - b.length);
        const hits = [...own, ...rest];
        list.innerHTML = hits.length ? `<div class="icon-grid">${hits.slice(0, MAX).map(cell).join('')}</div>${hits.length > MAX ? `<p class="muted">${t('own_map.icon.more')}</p>` : ''}` : `<p class="muted">${t('own_map.icon.none')}</p>`;
      });
    },
  });
  if (!v || v === 'no') return null;
  usedIcon(v);
  return v;
}
