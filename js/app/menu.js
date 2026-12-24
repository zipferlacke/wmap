/**
 * Speisekarte im Ortsblatt: ein paar Gerichte gleich zu sehen, „Ganze Speisekarte“ zeigt alles in der App – gelesene Gerichte als
 * Liste mit Suche, PDF und Bilder als Seiten. Immer mit Verweis auf die Website des Lokals (services/menu.js, bEnd/menu.php).
 *   menuCard(data, name)  → Element oder null
 */
import { fileUrl } from '../services/menu.js';
import { ask } from '../ui/dialogs.js';
import { esc } from '../core/geo.js';
import { t } from '../core/i18n.js';

const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const dish = (i) => `<li><div><strong>${esc(i.name)}</strong>${i.text ? `<small>${esc(i.text)}</small>` : ''}</div>${i.price ? `<span>${esc(i.price)}</span>` : ''}</li>`;
const source = (url) => `<p class="menu-source">${t('menu.source', { host: `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(host(url))}</a>` })}</p>`;

/** Drei Gerichte als Vorgeschmack: lieber mit Beschreibung und nicht nur Getränke */
function taste(sections) {
  const food = sections.filter((s) => !/getr|drink|wein|wine|bier|beer|kaffee|coffee|boisson|bevande|bebida/i.test(s.title));
  const pool = food.length ? food : sections;
  const main = pool.find((s) => /haupt|main|plats|secondi|principal|pizza|burger/i.test(s.title));
  return (main && main.items.length >= 3 ? main.items : pool.flatMap((s) => s.items)).slice(0, 3);
}

export function menuCard(data, name) {
  if (!data || data.kind === 'none') return null;
  const box = document.createElement('section');
  box.className = 'menu-card';
  const files = data.files ?? [], pdf = files.some((f) => f.type === 'pdf');
  box.innerHTML = `<h3><span class="msr">menu_book</span> ${t('menu.title')}</h3>
    ${data.kind === 'items' ? `<ul class="menu-list">${taste(data.sections).map(dish).join('')}</ul>` : ''}
    ${data.kind === 'files' && files[0].type === 'image' ? `<button type="button" class="menu-peek" data-menu><img src="${esc(files[0].url)}" alt="${t('menu.title')}" loading="lazy" referrerpolicy="no-referrer"></button>` : ''}
    ${data.kind === 'page' ? `<a class="button" href="${esc(data.url)}" target="_blank" rel="noopener"><span class="msr">open_in_new</span> ${t('menu.on_site', { host: esc(host(data.url)) })}</a>`
    : `<button type="button" class="button" data-menu><span class="msr">${pdf ? 'picture_as_pdf' : 'restaurant_menu'}</span> ${data.kind === 'items'
      ? t('menu.all', { n: data.sections.reduce((a, s) => a + s.items.length, 0) }) : t('menu.show')}</button>`}`;
  box.addEventListener('click', (e) => { if (e.target.closest('[data-menu]')) openMenu(data, name); });
  return box;
}

function openMenu(data, name) {
  ask({
    icon: 'menu_book', title: name || t('menu.title'), className: 'menu-view', buttons: [],
    html: data.kind === 'items' ? itemsHtml(data) : `<div class="menu-pages">${data.files.map((f, i) => (f.type === 'image'
      ? `<img src="${esc(f.url)}" alt="${esc(f.label)}" loading="lazy" referrerpolicy="no-referrer">`
      : `<section data-pdf="${i}">${data.files.length > 1 && f.label ? `<h3>${esc(f.label)}</h3>` : ''}<p class="muted"><span class="msr spin">progress_activity</span> ${t('menu.loading')}</p></section>`)).join('')}</div>${source(data.url)}`,
    setup(dlg) {
      dlg.querySelector('.menu-search')?.addEventListener('input', (e) => search(dlg, e.target.value));
      dlg.querySelector('.menu-tabs')?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-to]');
        if (b) dlg.querySelector(`[data-section="${b.dataset.to}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      // PDFs der Reihe nach, die erste sofort, weitere erst beim Hinscrollen
      const seen = new IntersectionObserver((list) => list.forEach((x) => {
        if (!x.isIntersecting) return;
        seen.unobserve(x.target);
        showPdf(x.target, data.files[Number(x.target.dataset.pdf)], dlg);
      }), { rootMargin: '300px' });
      dlg.querySelectorAll('[data-pdf]').forEach((el) => seen.observe(el));
    },
  });
}

function itemsHtml({ sections, url }) {
  const named = sections.filter((s) => s.title);
  return `<input type="search" class="menu-search" placeholder="${t('menu.search')}" aria-label="${t('menu.search')}">
    ${named.length > 1 ? `<div class="chip-row menu-tabs">${sections.map((s, i) => (s.title ? `<button type="button" class="chip" data-to="${i}">${esc(s.title)}</button>` : '')).join('')}</div>` : ''}
    ${sections.map((s, i) => `<section data-section="${i}">${s.title ? `<h3>${esc(s.title)}</h3>` : ''}<ul class="menu-list">${s.items.map(dish).join('')}</ul></section>`).join('')}
    <p class="menu-none muted" hidden>${t('menu.none')}</p>${source(url)}<p class="menu-source">${t('menu.note')}</p>`;
}

function search(dlg, text) {
  const low = text.trim().toLowerCase();
  let any = false;
  dlg.querySelectorAll('[data-section]').forEach((s) => {
    let hit = false;
    s.querySelectorAll('li').forEach((li) => { li.hidden = !!low && !li.textContent.toLowerCase().includes(low); hit ||= !li.hidden; });
    s.hidden = !hit;
    any ||= hit;
  });
  dlg.querySelector('.menu-none').hidden = any;
}

/* ── PDF ────────────────────────────────────────────────────────────────── */

// Erst laden, wenn eine PDF-Karte geöffnet wird (rund 1,8 MB) – die Adresse steht als Text da, damit sie nicht im Vorrat des Service Workers landet
const LIB = '../../libs/pdfjs/';
let lib = null;
async function pdfjs() {
  if (!lib) {
    const base = new URL(LIB, import.meta.url).href;
    lib = import(`${base}pdf.js`).then((m) => { m.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.js`; return m; });
    lib.catch(() => { lib = null; });
  }
  return lib;
}

const MAX_PAGES = 30;
async function showPdf(el, file, dlg) {
  let doc = null;
  dlg.addEventListener('close', () => doc?.loadingTask?.destroy());
  try {
    const [m, res] = await Promise.all([pdfjs(), fetch(fileUrl(file))]);
    if (!res.ok) throw new Error(String(res.status));
    const task = m.getDocument({ data: new Uint8Array(await res.arrayBuffer()), isEvalSupported: false, enableXfa: false });
    doc = await task.promise;
    el.querySelector('.muted')?.remove();
    const width = el.clientWidth || 360, sharp = Math.min(2.5, Math.max(1.5, devicePixelRatio || 1));
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
      if (!el.isConnected) return;
      const page = await doc.getPage(n);
      const one = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: (width / one.width) * sharp });
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(view.width), height: Math.round(view.height) });
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', t('menu.page', { n }));
      el.append(canvas);
      await page.render({ canvas, viewport: view }).promise;
    }
  } catch {
    if (el.isConnected) el.innerHTML = `<a class="button" href="${esc(file.url)}" target="_blank" rel="noopener"><span class="msr">open_in_new</span> ${t('menu.open_file')}</a>`;
  }
}
