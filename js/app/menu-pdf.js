/**
 * Gerichte aus einer PDF-Speisekarte lesen – aus dem Text der Seiten und wo er steht (Spalten, Schriftgröße, Preise am Rand).
 *   readMenu(pages)  pages: [{ width, height, items: [{ str, x, y, w, h, font }] }], y von oben
 *                    → { sections: [{ title, items: [{ name, text, price }] }], partial: es fehlt etwas } oder null, wenn sich die
 *                      Karte so nicht sicher lesen lässt (eingescannt, Namen als Zeichnung, zu wenig Preise mit Namen)
 *   textItems(content, viewport)  PDF.js-Text einer Seite → items
 */

const CURRENCY = '(?:€|EUR|Euro|CHF|kr\\.?|zł|£|\\$)';
const AMOUNT = new RegExp(`(?<![\\d.,:/])(?:${CURRENCY}\\s*\\d{1,3}(?:[.,]\\d{1,2})?|\\d{1,3}[.,]\\d{2}(?:\\s*${CURRENCY})?|\\d{1,4}(?:,-|\\s*${CURRENCY}))(?![\\d%]|[.,:]\\d|\\s*(?:Uhr|h\\b|l\\b|cl\\b|ml\\b|kg\\b|g\\b|%))`, 'gi');
const TIMES = /\d{1,2}[.:]\d{2}\s*(?:Uhr)?\s*(?:-|–|bis|to)\s*\d{1,2}[.:]\d{2}\s*(?:Uhr|h\b)|\b\d{1,2}[.:]\d{2}\s*Uhr/i;
/** Kennzeichnung, keine Überschrift */
const LABEL = /^\W*(?:vegan|vegetarisch|vegetarian|veggie|scharf|neu|new|tipp|empfehlung\b.*|unsere empfehlung)\W*$/i;
const NO_DISH = /änderungsw|storn|no.?show|allergen|zusatzstoff|mwst|mehrwertsteuer|telefon|\btel\b|impressum|www\.|@/i;
const LETTERS = /\p{L}{3}/u;
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
/** Gesperrt gesetzte Überschrift („S A L AT E“) zusammenziehen */
const unspace = (s) => { const w = s.split(' '); return w.length > 3 && w.filter((x) => x.length <= 2).length >= w.length * 0.7 && !/\d/.test(s) ? s.replace(/ (?=[&+])|(?<=[&+]) /g, '\u0001').replace(/ /g, '').replace(/\u0001/g, ' ') : s; };
const clean = (s) => s.replace(/[\u00ad\u200b]/g, '').replace(/[\ufffd\p{Cc}\p{Co}]+/gu, ' ').replace(/[\s\u00a0]+/g, ' ').replace(/(?:[.…_·•]\s?){3,}/g, ' ').trim();
/** Kennzeichen für Allergene und Zusatzstoffe am Ende: „(A, C, G)“, „1,3,a“ */
const noCodes = (s) => clean(s.replace(/\s*[([]\s*(?:[A-Za-z]{1,2}\d?|\d{1,2})(?:\s*[,/.;+ ]\s*(?:[A-Za-z]{1,2}\d?|\d{1,2}))*\s*[)\]]/g, ' ').replace(/(?:\s|^)(?:[a-zA-Z]|\d{1,2})(?:\s?,\s?(?:[a-zA-Z]|\d{1,2})){1,}\s*$/, '')).replace(/^[-–|*•·:\s]+|[-–|·+:[(\s]+$/g, '');

export function textItems(content, viewport) {
  const [a, b, c, d, e, f] = viewport.transform;
  return content.items.filter((i) => i.str?.trim()).map((i) => {
    const [ia, ib, , , ie, jf] = i.transform;
    const h = Math.hypot(i.transform[2], i.transform[3]) || Math.hypot(ia, ib);
    // Gedrehter Text (Seitenrand) stört nur
    return Math.abs(ib) > Math.abs(ia) * 0.2 ? null : { str: i.str, x: a * ie + c * jf + e, y: b * ie + d * jf + f, w: i.width, h, font: i.fontName };
  }).filter(Boolean);
}

/** Zeilen: Stücke auf einer Höhe, von links nach rechts; große Lücken trennen */
function cells(items) {
  const rows = [], seen = new Map();
  // Doppelt gedruckter Text (Schatten, Fettdruck) zählt einmal
  const once = items.filter((i) => { const old = seen.get(i.str) ?? []; if (old.some((o) => Math.abs(o.x - i.x) < i.h * 0.4 && Math.abs(o.y - i.y) < i.h * 0.4)) return false; seen.set(i.str, [...old, i]); return true; });
  // Kleine Ziffern und Buchstaben (Allergene „2,16“, „a,g“) weglassen
  const usual = median(once.flatMap((i) => new Array(Math.min(60, i.str.length)).fill(i.h)));
  const real = once.filter((i) => i.h > usual * 0.72 || !/^[\d\w,.()\s*]{1,14}$/.test(i.str) || /€|EUR|CHF/.test(i.str));
  for (const i of [...real].sort((p, q) => p.y - q.y || p.x - q.x)) {
    const row = rows.findLast((r) => Math.abs(r.y - i.y) < Math.min(r.h, i.h) * 0.45);
    if (row) row.list.push(i); else rows.push({ y: i.y, h: i.h, list: [i] });
  }
  const out = [];
  for (const row of rows) {
    let cur = null;
    for (const i of row.list.sort((p, q) => p.x - q.x)) {
      const gap = cur ? i.x - cur.x2 : 0;
      // Kleine hochgestellte Zeichen (Allergene) weglassen
      if (cur && i.h < cur.h * 0.75 && /^[\d\w,.()\s*]{1,14}$/.test(i.str) && !/€|EUR|CHF/.test(i.str) && LETTERS.test(cur.str)) { cur.x2 = Math.max(cur.x2, i.x + i.w); continue; }
      if (cur && gap < Math.max(i.h, cur.h)) {
        cur.str += (gap > i.h * 0.12 && !cur.str.endsWith(' ') ? ' ' : '') + i.str;
        cur.x2 = Math.max(cur.x2, i.x + i.w);
      } else {
        if (cur) out.push(cur);
        cur = { str: i.str, x: i.x, x2: i.x + i.w, y: row.y, h: i.h, font: i.font };
      }
    }
    if (cur) out.push(cur);
  }
  return out.map((x) => ({ ...x, str: unspace(clean(x.str)) })).filter((x) => x.str);
}

/** Nur Preise (auch mehrere: klein/groß)? */
const onlyPrice = (s) => !!s.match(AMOUNT) && !/[\p{L}\d]/u.test(s.replace(AMOUNT, ''));

/** Preisstücke an den Text links davon auf derselben Höhe hängen */
function withPrices(list) {
  const out = [];
  for (const c of list) {
    const left = out.at(-1);
    if (onlyPrice(c.str) && left && Math.abs(left.y - c.y) < 1 && left.x2 <= c.x + 1) { left.prices = [...(left.prices ?? []), ...c.str.match(AMOUNT)]; left.x2 = c.x2; continue; }
    out.push({ ...c, ...(onlyPrice(c.str) ? { str: '', prices: c.str.match(AMOUNT) } : {}) });
  }
  return out;
}

/** Spalten: senkrechte Streifen, durch die (fast) kein Text geht */
function columns(list, width) {
  const step = Math.max(2, width / 300), n = Math.ceil(width / step), use = new Array(n).fill(0);
  for (const c of list) for (let i = Math.max(0, Math.floor(c.x / step)); i <= Math.min(n - 1, Math.floor(c.x2 / step)); i += 1) use[i] += 1;
  const limit = Math.max(1, Math.floor(list.length * 0.07)), gap = median(list.map((c) => c.h)) * 0.8;
  const cuts = [];
  for (let i = 0; i < n;) {
    if (use[i] > limit) { i += 1; continue; }
    let j = i;
    while (j < n && use[j] <= limit) j += 1;
    if (i > 0 && j < n && (j - i) * step >= gap) {
      const at = ((i + j) / 2) * step;
      const l = list.filter((c) => c.x2 <= at + gap).length, r = list.filter((c) => c.x >= at - gap).length;
      if (Math.min(l, r) >= 4) cuts.push(at);
    }
    i = j;
  }
  const cols = Array.from({ length: cuts.length + 1 }, () => []);
  for (const c of list) { const k = cuts.findIndex((x) => (c.x + Math.min(c.x2, c.x + 40)) / 2 < x); cols[k < 0 ? cuts.length : k].push(c); }
  return cols.filter((x) => x.length);
}

const priceText = (list) => [...new Set(list.map((p) => p.replace(/\s*(EUR|Euro)\b/i, ' €').replace(/^(€)\s*/, '').replace(/(\d)\.(\d\d)/, '$1,$2').replace(/\s*€/, '').trim()))].join(' / ')
  + (list.some((p) => /CHF|kr|zł|£|\$/i.test(p)) ? '' : ' €');

export function readMenu(pages) {
  const list = read(pages, false);
  // Fast jeder „Abschnitt“ hat nur ein Gericht: Dann sind das die Namen, und der Preis steht am Ende der Beschreibung
  const single = list?.sections.filter((s) => s.items.length === 1).length ?? 0;
  const best = single >= 5 && single > list.sections.length * 0.6 ? read(pages, true) : list;
  return best?.ok ? { sections: best.sections, partial: best.partial } : null;
}

/** @param above  Überschriften direkt über einem Preis sind Namen von Gerichten */
function read(pages, above) {
  const sections = [{ title: '', items: [] }];
  let priced = 0, lost = 0;
  for (const [pageNo, page] of pages.entries()) {
    const all = withPrices(cells(page.items));
    // Preis am Ende des Textes: abtrennen
    for (const c of all) {
      if (c.prices || TIMES.test(c.str)) continue;
      const m = [...c.str.matchAll(AMOUNT)];
      if (!m.length) continue;
      const tail = c.str.slice(m[0].index).replace(AMOUNT, '');
      // Dahinter höchstens eine kurze Kennzeichnung („6 € · vegetarisch“)
      if (!LETTERS.test(tail) || /^\s*[·|(–-]\s*[\p{L}\s]{3,24}\)?$/u.test(tail)) { c.prices = m.map((x) => x[0]); c.str = clean(c.str.slice(0, m[0].index)); }
    }
    const named = all.filter((c) => c.prices && LETTERS.test(c.str));
    const body = median((named.length >= 3 ? named : all).map((c) => c.h));
    const shout = (s) => s === s.toUpperCase() && /\p{Lu}{3}/u.test(s);
    const loud = named.filter((c) => shout(c.str)).length > named.length / 2;
    for (const col of columns(all, page.width)) {
      col.sort((p, q) => p.y - q.y || p.x - q.x);
      let wait = [], lastY = -1e9;
      const here = () => sections.at(-1);
      for (const c of col) {
        const name = noCodes(c.str);
        if (!c.prices) {
          if (!LETTERS.test(name) || TIMES.test(name) || NO_DISH.test(name)) continue;
          if (LABEL.test(name)) continue;
          const head = name.length < 45 && (c.h > body * 1.15 || (!loud && shout(name)));
          const last = here().items.at(-1);
          if (head) wait.push({ ...c, name, head });
          else if (last && !wait.length && c.y - lastY < c.h * 2.1 && last.text.length < 240) { last.text = clean(`${last.text} ${name}`); lastY = c.y; } else wait.push({ ...c, name });
          continue;
        }
        const heads = wait.filter((w) => w.head), near = wait.filter((w) => !w.head && c.y - w.y < c.h * 7);
        // Überschrift davor: neuer Abschnitt. Eine direkt über einem Preis ohne Text ist der Name des Gerichts
        let title = heads.at(-1), dish = name, text = '';
        if (above && title && c.y - title.y < c.h * 9) {
          text = [...near.filter((w) => w.y > title.y).map((w) => w.name), dish].join(' ').trim();
          dish = title.name;
          title = heads.findLast((w) => w !== title && w.h > heads.at(-1).h * 1.1);
        } else if (!LETTERS.test(dish)) {
          if (near.length) { dish = near[0].name; text = near.slice(1).map((w) => w.name).join(' '); } else if (title && c.y - title.y < c.h * 5) { dish = title.name; title = heads.at(-2); } else { lost += 1; wait = []; continue; }
        } else if (title && !near.length && c.y - title.y < c.h * 2.6 && title.h < body * 1.6 && /,|^\p{Ll}/u.test(dish)) {
          // Name groß darüber, der Preis steht an der Beschreibung
          text = dish; dish = title.name; title = heads.at(-2);
        } else if (near.length && c.y - near.at(-1).y < c.h * 2.1 && (near.at(-1).font !== c.font || /^\p{Ll}/u.test(dish))) {
          // Name in der Zeile darüber, Preis an der Beschreibung
          text = [...near.slice(1).map((w) => w.name), dish].join(' ');
          dish = near[0].name;
        }
        if (NO_DISH.test(dish) || dish.length > 140) { wait = []; continue; }
        if (title && title.name !== here().title) {
          const old = sections.find((s) => s.title === title.name);
          if (old) { sections.splice(sections.indexOf(old), 1); sections.push(old); } else sections.push({ title: title.name, items: [] });
        }
        here().items.push({ name: dish, text, price: priceText(c.prices), page: pageNo });
        priced += 1;
        lastY = c.y;
        wait = [];
      }
    }
  }
  // Sieht auf einer Seite vieles nicht nach Namen aus (angefangene Sätze, Aufzählungen), ist die Aufteilung dort falsch erkannt – weglassen
  const all = sections.flatMap((s) => s.items), bad = new Set();
  pages.forEach((_, n) => { const list = all.filter((i) => i.page === n), odd = list.filter(isOdd).length; if (odd > 1 && odd > list.length * 0.25) bad.add(n); });
  const out = sections.map((s) => ({ title: s.title, items: s.items.filter((i) => !bad.has(i.page)).map(({ name, text, price }) => ({ name, text, price })) })).filter((s) => s.items.length);
  const n = out.reduce((a, s) => a + s.items.length, 0);
  return { sections: out, partial: n < (priced + lost) * 0.95, ok: n >= Math.max(5, pages.length * 3) && n >= (priced + lost) * 0.5 };
}

const isOdd = ({ name, text }) => (/^[\p{Ll}—–(]/u.test(name) && !/^(?:add|extra|plus|dazu|mit|auf)\b/.test(name)) || /[,&/]$|\b(?:und|mit|and|with|oder)$/u.test(name) || name.length > 70 || text.length > 200;
