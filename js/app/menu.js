/**
 * Speisekarte: ein Chip im Ortsblatt neben „Website“; antippen öffnet sie als Seitenleiste (app/panel.js, wie Meine Touren) – gelesene
 * Gerichte als Liste mit Suche und Abschnitten, PDF und Bilder als Seiten. Aus PDFs mit richtigem Text liest WMap die Gerichte (menu-pdf.js)
 * und zeigt daneben das Original; steckt der Text nur im Bild, erkennt WMap ihn beim Öffnen (menu-ocr.js). Dazu, von wann die Karte ist.
 * Immer mit Verweis auf die Website des Lokals (services/menu.js, bEnd/menu.php).
 *   menuChip(data, name, place)  → Element oder null; `place`: Wörter zum Ort (Ortsteil, Stadt, Straße) – bei mehreren Filialen kommt
 *                                  deren Karte zuerst
 */
import { fileUrl } from '../services/menu.js';
import { esc } from '../core/geo.js';
import { readMenu, textItems } from './menu-pdf.js';
import { recognize } from './menu-ocr.js';
import { openPanel } from './panel.js';
import { locale, t } from '../core/i18n.js';

const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
const dish = (i) => `<li><div><strong>${esc(i.name)}</strong>${i.text ? `<small>${esc(i.text)}</small>` : ''}</div>${i.price ? `<span>${esc(i.price)}</span>` : ''}</li>`;
const source = (url) => `<p class="menu-source">${t('menu.source', { host: `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(host(url))}</a>` })}</p>`;

/* ── Alter, Größe, Filiale ──────────────────────────────────────────────── */

const BIG = 10e6;   // ab hier steht die Größe an der Auswahl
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

export function menuChip(data, name, place = []) {
  if (!data || data.kind === 'none') return null;
  if (data.files?.length > 1) data = { ...data, files: forPlace(data.files, place) };
  const page = data.kind === 'page', chip = document.createElement(page ? 'a' : 'button');
  chip.className = 'chip menu-chip';
  chip.innerHTML = `<span class="msr">menu_book</span>${t('menu.title')}`;
  if (page) Object.assign(chip, { href: data.url, target: '_blank', rel: 'noopener', title: t('menu.on_site', { host: host(data.url) }) });
  else { chip.type = 'button'; chip.addEventListener('click', () => openMenu(data, name)); }
  return chip;
}

/** Was zusammen eine Karte ist: jede PDF für sich, alle Bilder gemeinsam */
function cardsOf(files) {
  const images = files.filter((f) => f.type === 'image');
  return files.filter((f) => f.type !== 'image' || f === images[0]).map((f) => (f.type === 'image' ? { label: f.label, images } : { label: f.label, file: f, size: f.size }));
}

/** „Speisekarte Wöllmarshausen“ → „Wöllmarshausen“ */
const shortLabel = (s) => String(s ?? '').replace(/^\s*(?:speise|menü|getränke)?karte[\s:–-]+(?=\p{L}{3})/iu, (x) => (/getränke/i.test(x) ? x : '')).trim();

const trial = () => `<span class="menu-trial"><span class="msr">science</span>${t('menu.experimental')}</span>`;

/** Seitenleiste mit der Karte. Oben eine Zeile: Menü oder Original, welche Karte (bei mehreren), Stand; darunter die Gerichte bzw. das Original */
function openMenu(data, name, push = true) {
  const items = data.kind === 'items', cards = items ? [] : cardsOf(data.files);
  const button = (kind, icon, text) => `<button type="button" class="chip" data-kind="${kind}" aria-pressed="false"><span class="msr">${icon}</span>${text}</button>`;
  const root = Object.assign(document.createElement('div'), { className: 'menu-view' });
  root.innerHTML = `<div class="menu-bar"><div class="menu-kind" role="group">${button('list', 'restaurant_menu', t('menu.dishes'))}${items
    ? `<a class="chip" href="${esc(data.url)}" target="_blank" rel="noopener"><span class="msr">open_in_new</span>${t('menu.original')}</a>` : button('pages', cards[0].images ? 'image' : 'picture_as_pdf', t('menu.original'))}</div>
    ${cards.length > 1 ? `<select class="menu-pick" aria-label="${t('menu.title')}">${cards.map((c, i) => `<option value="${i}">${esc(shortLabel(c.label) || `${t('menu.title')} ${i + 1}`)}${i && c.size > BIG ? ` (${megabytes(c.size)})` : ''}</option>`).join('')}</select>` : ''}
    <span class="menu-meta">${items ? esc(dated(dayOf(data.date))) : ''}</span></div>
    <div class="menu-body">${items ? itemsHtml(data) : ''}</div>${source(data.url)}`;
  const { signal } = openPanel('menu', { root, title: t('menu.title'), sub: name, start: 0.9, restore: push && (() => openMenu(data, name, false)) });
  if (items) { root.querySelector('[data-kind=list]').setAttribute('aria-pressed', 'true'); mountList(root); } else mountCards(root, cards, signal);
}

/** Karten in der Leiste: je Karte Liste und Original; geladen wird eine Karte erst, wenn sie gewählt ist */
function mountCards(root, cards, signal) {
  const body = root.querySelector('.menu-body'), open = [];
  let now = 0;
  const paint = () => {
    open.forEach((c, i) => { if (c) c.el.hidden = i !== now; });
    const c = open[now];
    c.read.hidden = c.kind !== 'list';
    c.pages.hidden = c.kind !== 'pages';
    root.querySelectorAll('[data-kind]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.kind === c.kind)); b.disabled = b.dataset.kind === 'list' && c.listless; });
    root.querySelector('.menu-meta').innerHTML = `${esc(dated(c.date))}${c.trial ? trial() : ''}`;
    if (c.kind === 'pages') c.draw?.();
  };
  const show = (i) => {
    now = i;
    if (!open[i]) {
      const { images, file } = cards[i], el = document.createElement('section');
      el.dataset.pdf = i;
      el.innerHTML = `<div class="menu-read"><p class="muted"><span class="msr spin">progress_activity</span> ${t('menu.loading')}</p></div><div class="menu-pages" hidden></div>`;
      body.append(el);
      const c = { el, read: el.firstElementChild, pages: el.lastElementChild, kind: images ? 'pages' : 'list', listless: !!images, date: dayOf((file ?? images[0]).date), trial: false, draw: null, paint };
      open[i] = c;
      if (images) c.pages.innerHTML = images.map((f) => `<img src="${esc(f.url)}" alt="${esc(f.label)}" loading="lazy" referrerpolicy="no-referrer">`).join('');
      else showPdf(c, file, signal);
    }
    paint();
  };
  root.querySelector('.menu-kind').addEventListener('click', (e) => {
    const kind = e.target.closest('[data-kind]')?.dataset.kind;
    if (kind) { open[now].kind = kind; paint(); }
  });
  root.querySelector('.menu-pick')?.addEventListener('change', (e) => show(Number(e.target.value)));
  show(0);
}

/** Suche und Sprung zu den Abschnitten in einer Liste von Gerichten */
function mountList(root) {
  root.querySelector('.menu-search')?.addEventListener('input', (e) => search(root, e.target.value));
  root.querySelector('.menu-tabs')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-to]');
    if (b) root.querySelector(`[data-section="${b.dataset.to}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function itemsHtml({ sections }, note = t('menu.note')) {
  const named = sections.filter((s) => s.title);
  return `<div class="menu-find"><input type="search" class="menu-search" placeholder="${t('menu.search')}" aria-label="${t('menu.search')}">
      ${named.length > 1 ? `<div class="chip-row menu-tabs">${sections.map((s, i) => (s.title ? `<button type="button" class="chip" data-to="${i}">${esc(s.title)}</button>` : '')).join('')}</div>` : ''}</div>
    ${sections.map((s, i) => `<section class="menu-group" data-section="${i}">${s.title ? `<h3>${esc(s.title)}</h3>` : ''}<ul class="menu-list">${s.items.map(dish).join('')}</ul></section>`).join('')}
    <p class="menu-none muted" hidden>${t('menu.none')}</p><p class="menu-source">${esc(note)}</p>`;
}

function search(root, text) {
  const low = text.trim().toLowerCase();
  let any = false;
  root.querySelectorAll('[data-section]').forEach((s) => {
    let hit = false;
    s.querySelectorAll('li').forEach((li) => { li.hidden = !!low && !li.textContent.toLowerCase().includes(low); hit ||= !li.hidden; });
    s.hidden = !hit;
    any ||= hit;
  });
  root.querySelector('.menu-none').hidden = any;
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

/** So viele Seiten zeichnet WMap sofort, weitere erst, wenn man dorthin blättert */
const EAGER_PAGES = 30;
const fallback = (el, file) => { el.innerHTML = `<a class="button" href="${esc(file.url)}" target="_blank" rel="noopener"><span class="msr">open_in_new</span> ${t('menu.open_file')}</a>`; };

const scrollerOf = (el) => { let p = el.parentElement; while (p && !(p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement; return p; };
const ZOOM = 3, MAX_PIXELS = 14e6;
/** Seiten zeichnen, so breit wie `frame`; Antippen vergrößert die Stelle (scharf nachgezeichnet), noch einmal verkleinert */
async function drawPages(doc, el, frame) {
  const width = frame.clientWidth || 360, sharp = Math.min(2.5, Math.max(1.5, devicePixelRatio || 1));
  const later = new Map(), watch = doc.numPages > EAGER_PAGES ? new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      const paint = later.get(target);
      // Weit weg geblättert: Das Bild gibt seinen Speicher wieder frei
      if (isIntersecting) paint(); else if (target.width) { target.width = 0; target.dataset.drawn = ''; }
    }
  }, { rootMargin: '1500px' }) : null;
  for (let n = 1; n <= doc.numPages; n += 1) {
    if (!el.isConnected) { watch?.disconnect(); return; }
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
    if (n > EAGER_PAGES) {
      canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
      const { width: w, height: h } = canvas;
      canvas.width = 0;
      later.set(canvas, () => {
        if (canvas.dataset.drawn) return;
        canvas.dataset.drawn = '1';
        canvas.width = w;
        canvas.height = h;
        page.render({ canvas, viewport: view }).promise.catch(() => { canvas.dataset.drawn = ''; });
      });
      watch.observe(canvas);
    } else await page.render({ canvas, viewport: view }).promise;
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

/** PDF laden → { doc, pages: Text je Seite, date, list: gelesene Gerichte oder null }; was sich lesen ließ, wird gemerkt */
async function loadPdf(file, signal) {
  const [m, res] = await Promise.all([pdfjs(), fetch(fileUrl(file), { signal })]);
  if (!res.ok) throw new Error(String(res.status));
  const doc = await m.getDocument({ data: new Uint8Array(await res.arrayBuffer()), isEvalSupported: false, enableXfa: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
    pages.push({ width: view.width, height: view.height, items: textItems(await page.getTextContent(), view) });
  }
  const date = pdfDate((await doc.getMetadata().catch(() => null))?.info), list = readMenu(pages);
  if (list) keep(file, list, date, list.partial ? 'partial' : 'from_pdf');
  return { doc, pages, date, list };
}

/** Eine PDF zeigen; c: Karte (mountCards). Schon einmal Gelesenes steht sofort da, das Original lädt dann erst auf Wunsch */
async function showPdf(c, file, signal) {
  let doc = null;
  signal.addEventListener('abort', () => doc?.loadingTask?.destroy());
  const load = async () => {
    const got = await loadPdf(file, signal);
    doc = got.doc;
    if (!c.el.isConnected) { doc.loadingTask?.destroy(); return null; }
    return got;
  };
  const failed = () => {
    if (!c.el.isConnected) return;
    c.pages.replaceChildren();
    fallback(c.pages, file);
  };
  const draw = () => drawPages(doc, c.pages, c.el).catch(failed);
  const old = stored(file);
  if (old) {
    if (old.date) c.date = new Date(old.date);
    c.draw = async () => {
      c.draw = null;
      c.pages.innerHTML = `<p class="muted"><span class="msr spin">progress_activity</span> ${t('menu.loading')}</p>`;
      try { if (await load()) { c.pages.replaceChildren(); draw(); } } catch { failed(); }
    };
    showList(c, old.list, t(`menu.${old.note}`));
    offerRest(c, old.list, signal, file);
    return;
  }
  try {
    const got = await load();
    if (!got) return;
    c.date = got.date ?? c.date;
    c.draw = () => { c.draw = null; draw(); };
    if (got.list) showList(c, got.list, t(got.list.partial ? 'menu.partial' : 'menu.from_pdf')); else readImage(c, doc, got.pages, signal, file);
  } catch {
    failed();
    if (c.el.isConnected) onlyOriginal(c);
  }
}

/** Aus einer PDF Gelesenes ist als experimentell gekennzeichnet, Gerichte von der Website nicht */
function showList(c, list, note) {
  c.read.innerHTML = itemsHtml(list, note);
  mountList(c.read);
  c.trial = true;
  c.paint();
}

function onlyOriginal(c) {
  c.kind = 'pages';
  c.listless = true;
  c.paint();
}

/* Gelesene Karten merken: Laden und Erkennen dauert, die Karte ändert sich selten */
const KEEP = 'wmap.menu.read', KEEP_MAX = 8;
const kept = () => { try { return JSON.parse(localStorage.getItem(KEEP)) ?? []; } catch { return []; } };
const keyOf = (file) => [file.url, file.size ?? '', file.date ?? ''].join('|');
/** Gemerkte Karte → { list, date, note: Schlüssel des Hinweises unter menu.* } oder null */
function stored(file) {
  const x = kept().find((k) => k.key === keyOf(file));
  return x ? { note: 'recognized', ...x } : null;
}
function keep(file, list, date, note) {
  const rest = kept().filter((x) => x.key !== keyOf(file)).slice(0, KEEP_MAX - 1);
  try { localStorage.setItem(KEEP, JSON.stringify([{ key: keyOf(file), list, date: date ? +date : null, note }, ...rest])); } catch { /* Speicher voll: beim nächsten Mal neu lesen */ }
}

/** Von einer langen Karte sind erst die vorderen Seiten erkannt: Knopf für alle */
function offerRest(c, list, signal, file, got = null) {
  if (!list.unread) return;
  c.read.insertAdjacentHTML('beforeend', `<div class="menu-ocr"><button type="button" class="button" data-rest><span class="msr">document_scanner</span> ${t('menu.read_rest', { n: list.unread })}</button></div>`);
  c.read.querySelector('[data-rest]').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try {
      const { doc, pages } = got ?? await loadPdf(file, signal);
      await readImage(c, doc, pages, signal, file, true);
    } catch { if (c.el.isConnected) { showList(c, list, t('menu.recognized')); offerRest(c, list, signal, file, got); } }
  }, { once: true });
}

/** Kein lesbarer Text in der PDF: Texterkennung auf dem Gerät, gleich beim Öffnen – bei eingeschaltetem Datensparen erst auf Antippen */
async function readImage(c, doc, pages, signal, file, all = false) {
  c.trial = true;
  c.paint();
  if (navigator.connection?.saveData && !all) {
    c.read.innerHTML = `<div class="menu-ocr"><button type="button" class="button primary" data-read><span class="msr">document_scanner</span> ${t('menu.read')}</button><p class="menu-source">${t('menu.read_hint')}</p></div>`;
    await new Promise((go) => { c.read.querySelector('[data-read]').addEventListener('click', go); });
  }
  c.read.innerHTML = `<div class="menu-ocr"><p class="muted"><span class="msr spin">progress_activity</span> ${t('menu.reading')}</p><progress max="1"></progress><p class="menu-source">${t('menu.reading_hint')}</p></div>`;
  const bar = c.read.querySelector('progress');
  let list = null;
  try { list = await recognize(doc, pages, { all, signal, progress: (x) => { bar.value = x; } }); } catch (e) { console.warn('Speisekarte erkennen:', e); }
  if (!c.el.isConnected || signal.aborted) return;
  if (list) { keep(file, list, c.date, 'recognized'); showList(c, list, t('menu.recognized')); offerRest(c, list, signal, file, { doc, pages }); return; }
  // Alle Seiten zu lesen ging nicht: Die schon erkannten vorderen bleiben stehen
  const before = all ? stored(file) : null;
  if (before) { showList(c, before.list, t(`menu.${before.note}`)); offerRest(c, before.list, signal, file, { doc, pages }); return; }
  c.trial = false;
  onlyOriginal(c);
}
