/**
 * Lange Listen in Stücken: Erst die ersten `size` Einträge, darunter „Mehr anzeigen“ für die nächsten.
 *   pagedList(ul, items, row, size, head)   row(item, i) → HTML eines Eintrags; `head`: steht davor
 */
import { t } from '../core/i18n.js';

export function pagedList(el, items, row, size = 80, head = '') {
  const tag = el.matches('ul, ol') ? 'li' : 'div';
  let shown = 0;
  const next = () => {
    const html = items.slice(shown, shown + size).map((x, k) => row(x, shown + k)).join('');
    shown = Math.min(items.length, shown + size);
    const left = items.length - shown;
    return html + (left ? `<${tag} class="list-more"><button type="button" class="button"><span class="msr">expand_more</span> ${t('common.show_more', { n: left })}</button></${tag}>` : '');
  };
  const arm = () => {
    el.querySelector(':scope > .list-more button')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const line = e.currentTarget.parentElement;
      line.insertAdjacentHTML('beforebegin', next());
      const at = line.previousElementSibling;
      line.remove();
      (at?.matches('.list-more') ? at.previousElementSibling : at)?.querySelector('button')?.focus({ preventScroll: true });
      arm();
    });
  };
  el.innerHTML = head + next();
  arm();
}
