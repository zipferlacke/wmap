/**
 * Speisekarten lesen, deren Text nur als Bild oder Zeichnung in der PDF steckt: Seiten zeichnen, Text im Browser erkennen
 * (Tesseract, libs/tesseract/ – erst hier geladen, nichts verlässt das Gerät), Preise genau aus dem PDF-Text, soweit es ihn gibt.
 *   recognize(doc, pages, { progress(0…1), signal, all })  doc: PDF.js, pages wie bei readMenu (menu-pdf.js)
 *     → { sections, partial, unread: so viele Seiten fehlen noch (ohne `all` liest es nur FIRST_PAGES) } oder null
 */
import { layout } from './menu-layout.js';

// Als Text, damit die Dateien (rund 5 MB) nicht im Vorrat des Service Workers landen
const LIB = '../../libs/tesseract/';
const FIRST_PAGES = 8;
const LINE = 34;            // Höhe der Preise in Bildpunkten, bei der die Erkennung am besten liest
const PAGE_PIXELS = 28e6, TILE_PIXELS = 9e6;
const AMOUNT = /\d{1,3}[.,]\d{2}(?!\d)/g;

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;

/** Preise aus dem Text der PDF mit Lage; die Schriftlinie steht unten */
export function pricesOf(items) {
  return items.flatMap((i) => {
    const each = i.w / i.str.length;
    return [...i.str.matchAll(AMOUNT)].map((m) => ({ str: m[0], x: i.x + m.index * each, x2: i.x + (m.index + m[0].length) * each, y: i.y - i.h * 0.72, y2: i.y }));
  });
}

/** Schwarz auf Weiß: auf dunklen Seiten zählt der hellste Farbkanal (rote Schrift), umgekehrt; auf hellen der dunkelste */
function toGray(ctx, w, h, dark) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = dark ? 255 - Math.max(d[i], d[i + 1], d[i + 2]) : Math.min(d[i], d[i + 1], d[i + 2]);
    d[i] = v; d[i + 1] = v; d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
}

function isDark(ctx, w, h) {
  const d = ctx.getImageData(0, 0, w, h).data, all = [];
  for (let i = 0; i < d.length; i += 4 * 97) all.push((d[i] + d[i + 1] + d[i + 2]) / 3);
  return median(all) < 110;
}

export async function recognize(doc, pages, { progress = () => {}, signal, all = false } = {}) {
  const base = new URL(LIB, import.meta.url).href;
  const { createWorker, default: T } = await import(`${base}tesseract.js`);
  const workers = [];
  const stop = () => workers.splice(0).forEach((w) => w.then((x) => x.terminate()).catch(() => {}));
  signal?.addEventListener('abort', stop);
  // Zwei zugleich, wenn das Gerät genug Kerne hat
  const count = (navigator.hardwareConcurrency ?? 2) >= 6 ? 2 : 1;
  let done = 0, total = 1;
  try {
    for (let i = 0; i < count; i += 1) {
      workers.push((createWorker ?? T.createWorker)('deu', 1, { workerPath: `${base}worker.js`, corePath: `${base}core.js`, langPath: base.replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' })
        .then(async (w) => { await w.setParameters({ tessedit_pageseg_mode: '11', user_defined_dpi: '150' }); return w; }));
    }
    const jobs = [], results = [];
    const n = all ? doc.numPages : Math.min(doc.numPages, FIRST_PAGES);
    for (let p = 1; p <= n; p += 1) {
      const page = await doc.getPage(p), one = page.getViewport({ scale: 1 }), prices = pricesOf(pages[p - 1].items);
      const best = prices.length >= 5 ? LINE / median(prices.map((x) => (x.y2 - x.y) / 0.72)) : 2200 / one.width;
      const scale = Math.min(best, Math.sqrt(PAGE_PIXELS / (one.width * one.height)));
      const width = Math.round(one.width * scale), height = Math.round(one.height * scale);
      const result = { lines: [], heads: [], prices, dark: null };
      results.push(result);
      // Verkleinert für die großen Überschriften (zwei Größen, eine allein übersieht manche), dann in Streifen, die sich überlappen
      for (const k of [3, 2.2]) jobs.push({ page, result, scale: scale / k, top: 0, w: Math.round(width / k), h: Math.round(height / k), into: 'heads', from: -Infinity, to: Infinity });
      const rows = Math.max(1, Math.ceil((width * height) / TILE_PIXELS)), part = height / rows, over = LINE * 4;
      for (let r = 0; r < rows; r += 1) {
        const top = Math.max(0, Math.round(r * part - over)), end = Math.min(height, Math.round((r + 1) * part + over));
        jobs.push({ page, result, scale, top, w: width, h: end - top, into: 'lines', from: r ? r * part : -Infinity, to: r < rows - 1 ? (r + 1) * part : Infinity });
      }
    }
    total = jobs.length;
    let drawing = Promise.resolve();
    const draw = (job) => {
      // Eins nach dem anderen zeichnen: je Streifen nur ein großes Bild im Speicher
      const own = drawing.then(async () => {
        const canvas = Object.assign(document.createElement('canvas'), { width: job.w, height: job.h });
        await job.page.render({ canvas, viewport: job.page.getViewport({ scale: job.scale, offsetY: -job.top }) }).promise;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        job.result.dark ??= isDark(ctx, job.w, job.h);
        toGray(ctx, job.w, job.h, job.result.dark);
        return canvas;
      });
      drawing = own.catch(() => {});
      return own;
    };
    const work = async (ready) => {
      const w = await ready;
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        if (signal?.aborted) return;
        const canvas = await draw(job);
        if (signal?.aborted) return;
        const { data } = await w.recognize(canvas, {}, { blocks: true, text: false });
        canvas.width = 0;
        for (const l of (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((x) => x.lines))) {
          const mid = (l.bbox.y0 + l.bbox.y1) / 2 + job.top;
          if (mid < job.from || mid >= job.to) continue;
          job.result[job.into].push({ words: l.words.map((x) => ({ str: x.text, conf: x.confidence, x: x.bbox.x0 / job.scale, x2: x.bbox.x1 / job.scale, y: (x.bbox.y0 + job.top) / job.scale, y2: (x.bbox.y1 + job.top) / job.scale })) });
        }
        done += 1;
        progress(done / total);
      }
    };
    await Promise.all(workers.map(work));
    if (signal?.aborted) return null;
    const list = merge(results.map((r) => layout(r.lines, r.heads, r.prices)), doc.numPages > n);
    return list && { ...list, unread: doc.numPages - n };
  } finally {
    stop();
  }
}

/** Seiten zusammenlegen; zu wenig Erkanntes zählt nicht */
export function merge(list, cut = false) {
  const sections = [];
  let found = 0, prices = 0, lost = 0, odd = 0;
  for (const page of list) {
    if (!page) continue;
    prices += page.prices;
    lost += page.lost;
    odd += page.odd;
    for (const s of page.sections) {
      found += s.items.length;
      const same = sections.find((x) => x.title === s.title);
      if (same && s.title) same.items.push(...s.items); else sections.push(s);
    }
  }
  // Fast jede Überschrift mit nur einem Gericht: Das sind die Namen, die Zuordnung stimmt nicht
  const single = sections.filter((s) => s.items.length === 1).length;
  if (odd > found * 0.12 || (single > 5 && single > sections.length * 0.5)) return null;
  return found >= 5 && prices - lost >= prices * 0.6 ? { sections, partial: cut || lost > 0 } : null;
}
