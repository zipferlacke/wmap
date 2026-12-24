/**
 * Speisekarte im Ortsblatt: ein paar Gerichte gleich zu sehen, „Ganze Speisekarte“ zeigt alles in der App – gelesene Gerichte als
 * Liste mit Suche und Abschnitten, PDF und Bilder als Seiten. Aus PDFs mit richtigem Text liest WMap die Gerichte (menu-pdf.js) und zeigt
 * daneben das Original; steckt der Text nur im Bild, gibt es „Gerichte erkennen“ (menu-ocr.js). Dazu, von wann die Karte ist. Immer mit Verweis auf die Website des Lokals (services/menu.js, bEnd/menu.php).
 *   menuCard(data, name, place)  → Element oder null; `place`: Wörter zum Ort (Ortsteil, Stadt, Straße) – bei mehreren Filialen kommt
 *                                  deren Karte zuerst
 */
import { fileUrl } from '../services/menu.js';
import { ask } from '../ui/dialogs.js';
import { esc } from '../core/geo.js';
import { readMenu, textItems } from './menu-pdf.js';
import { recognize } from './menu-ocr.js';
import { locale, t } from '../core/i18n.js';

const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const dish = (i) => `<li><div><strong>${esc(i.name)}</strong>${i.text ? `<small>${esc(i.text)}</small>` : ''}</div>${i.price ? `<span>${esc(i.price)}</span>` : ''}</li>`;
const source = (url) => `<p class="menu-source">${t('menu.source', { host: `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(host(url))}</a>` })}</p>`;

/* ── Alter, Größe, Filiale ──────────────────────────────────────────────── */

const BIG = 10e6;   // ab hier lädt eine weitere Karte erst auf Antippen
const OLD_MS = 2 * 365 * 86400000;
const megabytes = (n) => `${(n / 1e6).toLocaleString(locale, { maximumFractionDigits: n < 1e7 ? 1 : 0 })} MB`;
/** „Stand 9. November 2026“, bei über zwei Jahren mit Hinweis */
function dated(date) {
  if (!date || Number.isNaN(+date)) return '';
  const text = t('menu.date', { date: date.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) });
  return Date.now() - date > OLD_MS ? `${text} · ${t('menu.old')}` : text;
}
const dayOf = (iso) => (iso ? new Date(`${iso}T12:00`) : null);
/** Datum aus dem PDF selbst („D:20261109141811+01'00'“), geändert oder erstellt */
function pdfDate(info = {}) {
  const m = String(info.ModDate ?? info.CreationDate ?? '').match(/^D:(\d{4})(\d\d)(\d\d)/);
  const d = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  return d && d.getFullYear() > 1995 && d <= Date.now() + 86400000 ? d : null;
}

const plain = (s) => String(s ?? '').toLowerCase().replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').replaceAll('ß', 'ss').normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim();
/** Mehrere Karten: die mit dem Namen des Orts zuerst (erstes Wort zählt am meisten) */
function forPlace(files, place) {
  const words = place.map(plain).filter((w) => w.length > 3);
  const score = (f) => { const text = plain(`${f.label} ${decodeURIComponent(f.url.replace(/%(?![\da-f]{2})/gi, '%25'))}`), i = words.findIndex((w) => text.includes(w)); return i < 0 ? 99 : i; };
  return files.map((f, i) => [score(f), i, f]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

/** Drei Gerichte als Vorgeschmack: lieber mit Beschreibung und nicht nur Getränke */
function taste(sections) {
  const food = sections.filter((s) => !/getr|drink|wein|wine|bier|beer|kaffee|coffee|boisson|bevande|bebida/i.test(s.title));
  const pool = food.length ? food : sections;
  const main = pool.find((s) => /haupt|main|plats|secondi|principal|pizza|burger/i.test(s.title));
  return (main && main.items.length >= 3 ? main.items : pool.flatMap((s) => s.items)).slice(0, 3);
}

export function menuCard(data, name, place = []) {
  if (!data || data.kind === 'none') return null;
  if (data.files?.length > 1) data = { ...data, files: forPlace(data.files, place) };
  const box = document.createElement('section');
  box.className = 'menu-card';
  const files = data.files ?? [], pdf = files.some((f) => f.type === 'pdf');
  const about = [dated(dayOf(data.date ?? files[0]?.date)), files[0]?.size > 1e6 ? megabytes(files[0].size) : ''].filter(Boolean).join(' · ');
  box.innerHTML = `<h3><span class="msr">menu_book</span> ${t('menu.title')}</h3>
    ${data.kind === 'items' ? `<ul class="menu-list">${taste(data.sections).map(dish).join('')}</ul>` : ''}
    ${data.kind === 'files' && files[0].type === 'image' ? `<button type="button" class="menu-peek" data-menu><img src="${esc(files[0].url)}" alt="${t('menu.title')}" loading="lazy" referrerpolicy="no-referrer"></button>` : ''}
    ${data.kind === 'page' ? `<a class="button" href="${esc(data.url)}" target="_blank" rel="noopener"><span class="msr">open_in_new</span> ${t('menu.on_site', { host: esc(host(data.url)) })}</a>`
    : `<button type="button" class="button" data-menu><span class="msr">${pdf ? 'picture_as_pdf' : 'restaurant_menu'}</span> ${data.kind === 'items'
      ? t('menu.all', { n: data.sections.reduce((a, s) => a + s.items.length, 0) }) : t('menu.show')}</button>`}
    ${about ? `<p class="menu-source">${esc(about)}</p>` : ''}`;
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
      mountList(dlg);
      // PDFs der Reihe nach, die erste sofort, weitere erst beim Hinscrollen
      const seen = new IntersectionObserver((list) => list.forEach((x) => {
        if (!x.isIntersecting) return;
        seen.unobserve(x.target);
        const i = Number(x.target.dataset.pdf), file = data.files[i];
        if (i === 0 || !(file.size > BIG)) { showPdf(x.target, file, dlg); return; }
        // Große weitere Karten nicht ungefragt laden
        x.target.querySelector('.muted').outerHTML = `<button type="button" class="button" data-load><span class="msr">download</span> ${t('menu.load', { size: megabytes(file.size) })}</button>`;
        x.target.querySelector('[data-load]').addEventListener('click', (e) => { e.currentTarget.outerHTML = `<p class="muted"><span class="msr spin">progress_activity</span> ${t('menu.loading')}</p>`; showPdf(x.target, file, dlg); });
      }), { rootMargin: '300px' });
      dlg.querySelectorAll('[data-pdf]').forEach((el) => seen.observe(el));
    },
  });
}

/** Suche und Sprung zu den Abschnitten in einer Liste von Gerichten */
function mountList(root) {
  root.querySelector('.menu-search')?.addEventListener('input', (e) => search(root, e.target.value));
  root.querySelector('.menu-tabs')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-to]');
    if (b) root.querySelector(`[data-section="${b.dataset.to}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function itemsHtml({ sections, url = null, date = null }, note = t('menu.note')) {
  const named = sections.filter((s) => s.title);
  return `<input type="search" class="menu-search" placeholder="${t('menu.search')}" aria-label="${t('menu.search')}">
    ${named.length > 1 ? `<div class="chip-row menu-tabs">${sections.map((s, i) => (s.title ? `<button type="button" class="chip" data-to="${i}">${esc(s.title)}</button>` : '')).join('')}</div>` : ''}
    ${sections.map((s, i) => `<section data-section="${i}">${s.title ? `<h3>${esc(s.title)}</h3>` : ''}<ul class="menu-list">${s.items.map(dish).join('')}</ul></section>`).join('')}
    <p class="menu-none muted" hidden>${t('menu.none')}</p>${url ? source(url) : ''}<p class="menu-source">${[dated(dayOf(date)), note].filter(Boolean).map(esc).join(' · ')}</p>`;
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
const fallback = (el, file) => { el.innerHTML = `<a class="button" href="${esc(file.url)}" target="_blank" rel="noopener"><span class="msr">open_in_new</span> ${t('menu.open_file')}</a>`; };

const scrollerOf = (el) => { let p = el.parentElement; while (p && !(p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; return p; };
const ZOOM = 3, MAX_PIXELS = 14e6;
/** Seiten zeichnen, so breit wie `frame`; Antippen vergrößert die Stelle (scharf nachgezeichnet), noch einmal verkleinert */
async function drawPages(doc, el, frame) {
  const width = frame.clientWidth || 360, sharp = Math.min(2.5, Math.max(1.5, devicePixelRatio || 1));
  for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
    if (!el.isConnected) return;
    const page = await doc.getPage(n);
    const one = page.getViewport({ scale: 1 }), view = page.getViewport({ scale: (width / one.width) * sharp });
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(view.width), height: Math.round(view.height) });
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', t('menu.page', { n }));
    canvas.title = t('menu.zoom');
    const sheet = Object.assign(document.createElement('div'), { className: 'menu-sheet' });
    sheet.append(canvas);
    if (n === 1) el.insertAdjacentHTML('beforeend', `<p class="menu-source">${t('menu.zoom')}</p>`);
    el.append(sheet);
    await page.render({ canvas, viewport: view }).promise;
    let sharpened = false;
    canvas.addEventListener('click', async (e) => {
      const box = canvas.getBoundingClientRect(), fx = (e.clientX - box.left) / box.width, fy = (e.clientY - box.top) / box.height;
      const big = sheet.classList.toggle('zoomed');
      canvas.style.width = big ? `${ZOOM * 100}%` : '';
      // Die angetippte Stelle bleibt unter dem Finger
      const now = canvas.getBoundingClientRect(), scroller = scrollerOf(sheet);
      sheet.scrollLeft = fx * now.width - (e.clientX - sheet.getBoundingClientRect().left);
      scroller?.scrollBy(0, now.top + fy * now.height - e.clientY);
      if (!big || sharpened) return;
      sharpened = true;
      const scale = Math.min((width * ZOOM * sharp) / one.width, Math.sqrt(MAX_PIXELS / (one.width * one.height))), fine = page.getViewport({ scale });
      if (fine.width <= canvas.width) return;
      const next = Object.assign(document.createElement('canvas'), { width: Math.round(fine.width), height: Math.round(fine.height) });
      try { await page.render({ canvas: next, viewport: fine }).promise; } catch { return; }
      canvas.width = next.width;
      canvas.height = next.height;
      canvas.getContext('2d').drawImage(next, 0, 0);
      next.width = 0;
    });
  }
}

async function showPdf(el, file, dlg) {
  let doc = null;
  dlg.addEventListener('close', () => doc?.loadingTask?.destroy());
  try {
    const [m, res] = await Promise.all([pdfjs(), fetch(fileUrl(file))]);
    if (!res.ok) throw new Error(String(res.status));
    const task = m.getDocument({ data: new Uint8Array(await res.arrayBuffer()), isEvalSupported: false, enableXfa: false });
    doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n += 1) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
      pages.push({ width: view.width, height: view.height, items: textItems(await page.getTextContent(), view) });
    }
    const list = readMenu(pages), date = pdfDate((await doc.getMetadata().catch(() => null))?.info) ?? dayOf(file.date);
    if (!el.isConnected) return;
    el.querySelector('.muted')?.remove();
    if (date) el.insertAdjacentHTML('beforeend', `<p class="menu-source">${esc(dated(date))}</p>`);
    if (!list) { offerReading(el, doc, pages, file, dlg); return; }
    showList(el, doc, list, file);
  } catch {
    if (el.isConnected) fallback(el, file);
  }
}

/* Erkannte Karten merken: Die Erkennung dauert, die Karte ändert sich selten */
const KEEP = 'wmap.menu.read', KEEP_MAX = 6;
const kept = () => { try { return JSON.parse(localStorage.getItem(KEEP)) ?? []; } catch { return []; } };
const keyOf = (file) => [file.url, file.size ?? '', file.date ?? ''].join('|');
function keep(file, list) {
  const rest = kept().filter((x) => x.key !== keyOf(file)).slice(0, KEEP_MAX - 1);
  try { localStorage.setItem(KEEP, JSON.stringify([{ key: keyOf(file), list }, ...rest])); } catch { /* Speicher voll: beim nächsten Mal neu erkennen */ }
}

/** Aus einer PDF Gelesenes ist als experimentell gekennzeichnet, Gerichte von der Website nicht */
const trial = () => `<span class="menu-trial"><span class="msr">science</span>${t('menu.experimental')}</span>`;

/** Kein lesbarer Text in der PDF: das Original und darüber „Gerichte erkennen“ (Texterkennung auf dem Gerät) */
function offerReading(el, doc, pages, file, dlg) {
  const old = kept().find((x) => x.key === keyOf(file));
  if (old) { showList(el, doc, old.list, file, t('menu.recognized')); return; }
  el.insertAdjacentHTML('beforeend', `<div class="menu-ocr"><button type="button" class="button primary" data-read><span class="msr">document_scanner</span> ${t('menu.read')}</button>${trial()}<p class="menu-source">${t('menu.read_hint')}</p></div><div class="menu-pages"></div>`);
  const box = el.querySelector('.menu-ocr'), sheets = el.querySelector('.menu-pages');
  drawPages(doc, sheets, el).catch(() => fallback(sheets, file));
  box.querySelector('[data-read]').addEventListener('click', async () => {
    box.innerHTML = `<p class="muted"><span class="msr spin">progress_activity</span> ${t('menu.reading')}</p><progress max="1"></progress>`;
    const bar = box.querySelector('progress'), off = new AbortController();
    dlg.addEventListener('close', () => off.abort());
    let list = null;
    try { list = await recognize(doc, pages, { signal: off.signal, progress: (x) => { bar.value = x; } }); } catch (e) { console.warn('Speisekarte erkennen:', e); }
    if (!el.isConnected || off.signal.aborted) return;
    if (!list) { box.innerHTML = `<p class="menu-source">${t('menu.read_failed')}</p>`; return; }
    keep(file, list);
    box.remove();
    sheets.remove();
    showList(el, doc, list, file, t('menu.recognized'));
  });
}

/** Gelesen: Gerichte als Liste, das Original auf Antippen */
function showList(el, doc, list, file, note = list.partial ? t('menu.partial') : t('menu.from_pdf')) {
  el.insertAdjacentHTML('beforeend', `<div class="menu-kind" role="group"><button type="button" class="chip" data-kind="list" aria-pressed="true"><span class="msr">restaurant_menu</span>${t('menu.dishes')}</button>
      <button type="button" class="chip" data-kind="pages" aria-pressed="false"><span class="msr">picture_as_pdf</span>${t('menu.original')}</button>${trial()}</div>
    <div class="menu-read">${itemsHtml(list, note)}</div><div class="menu-pages" hidden></div>`);
  const read = el.querySelector('.menu-read'), sheets = el.querySelector('.menu-pages');
  mountList(read);
  let drawn = false;
  el.querySelector('.menu-kind').addEventListener('click', (e) => {
    const kind = e.target.closest('[data-kind]')?.dataset.kind;
    if (!kind) return;
    el.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
    read.hidden = kind !== 'list';
    sheets.hidden = kind !== 'pages';
    if (kind === 'pages' && !drawn) { drawn = true; drawPages(doc, sheets, el).catch(() => fallback(sheets, file)); }
  });
}
