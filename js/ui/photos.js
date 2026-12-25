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
const SMALL = 280, DOTS = 12;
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

/** Bilder groß als Slideshow (wuefl-libs): Pfeile, Punkte, Wischen und Pfeiltasten */
async function openPhotos(all, picked, title) {
  const { initSlideshow } = await import('../../libs/wuefl-libs/slideshow/slideshow.js');
  const list = all.filter((p) => !p.gone), start = Math.max(0, list.indexOf(all[picked])), one = list.length < 2;
  ask({
    icon: 'photo_library', title, className: 'photo-view',
    html: `<div class="slideshow" data-images data-arrows="${!one}" data-dots="${!one && list.length <= DOTS}">${list.map((p) => `<figure class="slide"><img class="slide_img" data-src="${esc(p.full)}" alt="${esc(p.title)}" referrerpolicy="${p.referrer ?? 'no-referrer'}">
      <figcaption>${p.title ? `<strong>${esc(p.title)}</strong>` : ''}<span>${p.host ? siteLink(p) : [
    p.artist && `© ${esc(p.artist)}`,
    p.license && (p.licenseUrl ? `<a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener">${esc(p.license)}</a>` : esc(p.license)),
    `<a href="${esc(p.page)}" target="_blank" rel="noopener">Wikimedia Commons</a>`].filter(Boolean).join(' · ')}</span></figcaption></figure>`).join('')}</div>`,
    buttons: [],
    setup(dlg) {
      const box = dlg.querySelector('.slideshow'), slides = [...box.querySelectorAll('.slide')];
      // Geladen werden nur das gezeigte Bild und seine Nachbarn
      const load = () => {
        const now = slides.findIndex((s) => !s.hasAttribute('close'));
        for (const d of [0, 1, -1]) {
          const img = slides.at((now + d) % slides.length).querySelector('img');
          if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
        }
      };
      const show = initSlideshow(box, { start });
      load();
      new MutationObserver(load).observe(box, { subtree: true, attributeFilter: ['close'] });
      dlg.addEventListener('keydown', (e) => {
        if (one) return;
        if (e.key === 'ArrowLeft') show.prev();
        if (e.key === 'ArrowRight') show.next();
      });
    },
  });
}
