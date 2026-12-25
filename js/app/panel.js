/**
 * Speisekarte und Linie öffnen in der Seitenleiste wie Meine Touren (ui/side-panel.js) statt im Blatt: Zurück oben links, am Rechner nach
 * rechts größer zu ziehen, am Handy von unten. Es gibt eine Leiste zugleich; öffnet sich eine Ansicht im Blatt oder geht alles zu, schließt sie.
 */
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';
import { sidePanel } from '../ui/side-panel.js';
import { sheet } from './core.js';
import { back, closeAll, remember } from './views.js';

let open = null;
export function closePanel() {
  const p = open;
  open = null;
  p?.off.abort();
  p?.side.dialog.uDFinish('close');
}
sheet.addEventListener('wmap:view', closePanel);

/**
 * @param view       Name, auch für die gemerkte Größe
 * @param o.root     Element mit dem Inhalt (scrollt)
 * @param o.start    Starthöhe am Handy als Anteil der Fensterhöhe
 * @param o.restore  stellt die Ansicht bei „Zurück“ wieder her; leer: kein neuer Eintrag im Verlauf
 * @returns {{ signal, title(text, sub) }}  signal: bricht ab, wenn die Leiste zugeht
 */
export function openPanel(view, { root, title, sub = '', start, restore = null }) {
  closePanel();
  const src = document.createElement('div'), off = new AbortController();
  root.classList.add('wege-content');
  src.append(root);
  const html = (text, small) => `${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}`;
  const side = sidePanel(src, {
    id: `${view}-panel`, className: `side-view ${view}-panel`, key: `wmap.${view}Panel`, start, label: title, title: html(title, sub),
    barLeft: { icon: '<span class="msr">arrow_back</span>', title: t('common.back'), onClick: back },
    barRight: { icon: '<span class="msr">close</span>', title: t('common.close'), onClick: closeAll },
    onEsc: back,
  });
  open = { side, off };
  if (restore) remember(view, restore);
  return { signal: off.signal, title: (text, small = '') => { side.title.innerHTML = html(text, small); } };
}
