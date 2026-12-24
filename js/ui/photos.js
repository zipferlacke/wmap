/**
 * Fotos als Leiste zum Wischen; Antippen zeigt sie groß mit Name, Lizenz und Quelle (services/photos.js).
 *   photoStrip(list, title, source)  → Element; `source`: Zeile darunter, sonst Wikimedia Commons
 *   sitePhotos(urls, host)            → Fotos der Website eines Lokals im selben Format
 */
import { ask } from './dialogs.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

/**
 * Bilder einer Website: geladen von dort, mit Herkunft (referrerpolicy „origin“) – eine Website, die das Einbinden sperrt, soll das
 * auch hier können. Darum hier nie „no-referrer“ und kein Umweg über den Server.
 */
export const siteSource = (page) => siteLink(sitePhotos([''], page)[0]);
export const sitePhotos = (urls, page) => {
  const host = new URL(page).hostname.replace(/^www\./, '');
  return urls.map((u) => ({ thumb: u, full: u, title: '', page, host, referrer: 'origin' }));
};

const siteLink = (p) => t('photos.website_source', { host: `<a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.host)}</a>` });
const SMALL = 280;
export function photoStrip(list, title, source = t('photos.source')) {
  const box = document.createElement('section');
  box.className = 'photo-strip';
  box.innerHTML = `<h3>${esc(title)}</h3><div class="photo-row">${list.map((p, i) => `
    <button type="button" data-photo="${i}" aria-label="${esc(p.title || title)}"><img src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="${p.referrer ?? 'no-referrer'}"></button>`).join('')}</div>
    <p class="photo-source">${source}</p>`;
  box.querySelectorAll('img').forEach((img) => {
    const drop = () => {
      const b = img.closest('button');
      if (b) { list[Number(b.dataset.photo)].gone = true; b.remove(); }
      if (!box.querySelector('[data-photo]')) box.remove();
    };
    img.addEventListener('error', drop);
    // Von Websites kommen auch Symbole, Trenner und Banner mit
    img.addEventListener('load', () => { if (list[Number(img.closest('button')?.dataset.photo)]?.host && (Math.min(img.naturalWidth, img.naturalHeight) < SMALL || img.naturalWidth / img.naturalHeight > 3)) drop(); });
  });
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-photo]'); if (b) openPhotos(list, Number(b.dataset.photo), title); });
  return box;
}

function openPhotos(all, picked, title) {
  const list = all.filter((p) => !p.gone), start = list.indexOf(all[picked]);
  ask({
    icon: 'photo_library', title, className: 'photo-view',
    html: `<div class="photo-pages">${list.map((p) => `<figure><img src="${esc(p.full)}" alt="${esc(p.title)}" loading="lazy" referrerpolicy="${p.referrer ?? 'no-referrer'}">
      <figcaption>${p.title ? `<strong>${esc(p.title)}</strong>` : ''}<span>${p.host ? siteLink(p) : [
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
