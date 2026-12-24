/**
 * Fotos als Leiste zum Wischen; Antippen zeigt sie groß mit Name, Lizenz und Quelle (services/photos.js).
 *   photoStrip(list, title)  → Element
 */
import { ask } from './dialogs.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

export function photoStrip(list, title) {
  const box = document.createElement('section');
  box.className = 'photo-strip';
  box.innerHTML = `<h3>${esc(title)}</h3><div class="photo-row">${list.map((p, i) => `
    <button type="button" data-photo="${i}" aria-label="${esc(p.title)}"><img src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer"></button>`).join('')}</div>
    <p class="photo-source">${t('photos.source')}</p>`;
  box.querySelectorAll('img').forEach((img) => img.addEventListener('error', () => {
    img.closest('button').remove();
    if (!box.querySelector('[data-photo]')) box.remove();
  }));
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-photo]'); if (b) openPhotos(list, Number(b.dataset.photo), title); });
  return box;
}

function openPhotos(list, start, title) {
  ask({
    icon: 'photo_library', title, className: 'photo-view',
    html: `<div class="photo-pages">${list.map((p) => `<figure><img src="${esc(p.full)}" alt="${esc(p.title)}" loading="lazy" referrerpolicy="no-referrer">
      <figcaption><strong>${esc(p.title)}</strong><span>${[
    p.artist && `© ${esc(p.artist)}`,
    p.license && (p.licenseUrl ? `<a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener">${esc(p.license)}</a>` : esc(p.license)),
    `<a href="${esc(p.page)}" target="_blank" rel="noopener">Wikimedia Commons</a>`].filter(Boolean).join(' · ')}</span></figcaption></figure>`).join('')}</div>`,
    buttons: [],
    setup(dlg) {
      const pages = dlg.querySelector('.photo-pages');
      pages.scrollLeft = pages.children[start].offsetLeft - pages.offsetLeft;
      dlg.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (d) pages.scrollBy({ left: d * pages.clientWidth, behavior: 'smooth' });
      });
    },
  });
}
