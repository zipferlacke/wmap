/**
 * Gerichte aus erkanntem Text (menu-ocr.js): Zeilen mit Lage und Preise mit Lage → Abschnitte wie bei readMenu (menu-pdf.js).
 *   layout(lines, heads, prices)
 *     lines   [{ words: [{ str, conf, x, y, x2, y2 }] }]  alle Zeilen, y nach unten
 *     heads   wie lines, aus der verkleinerten Seite: große Überschriften
 *     prices  [{ str, x, y, x2, y2 }]  Preise aus dem Text des PDFs (genau); ohne sie zählen sicher erkannte Preise im Bild
 *   → { sections: [{ title, items: [{ name, text, price }] }], prices: Zahl der Preise, lost: davon ohne Namen, odd: zweifelhafte Namen }
 * Preis rechts neben einem Text: gehört zu dieser Zeile. Steht links davon nichts, gehört er zum Textblock darüber (Raster).
 */

const PRICE = /^(?:€\s*)?(\d{1,3})[.,](\d{2})(?:\s*€)?$/;
const NUMBER = /^\D{0,2}(\d{1,3})\s?[a-z]?\s*[.,:)]\s*(?=\p{L}{2})/u;
const LETTERS = /\p{L}{3}/u;
const SIZES = /^(?:(?:klein|gro(?:ß|ss)|mittel|normal|small|medium|large|classic|family|stück|sauce|saucen|neu|\d+er|\d+|ø|cm)\W*)+$/iu;
const NO_DISH = /www\.|https?:|\w@\w+\.\w|\btel\b|telefon|find us|allergen|zusatzstoff|mwst|öffnungszeit|\d{1,2}[.:]\d{2}\s*uhr/i;
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
/** Höhe ohne Unterlänge, damit „Crispy“ und „Burger“ gleich groß zählen */
const tallness = (w) => (w.y2 - w.y) * (/[gjpqyQ,;]/.test(w.str) ? 0.8 : 1);
const letterWidth = (s) => [...s].reduce((a, c) => a + (/[iljtfrI1.,:;'’‘!|-]/.test(c) ? 0.5 : /[mwMW@]/.test(c) ? 1.5 : 1), 0);
/** Dahinter hochgestellte Zeichen: Die Höhe des Worts stimmt dann nicht, die Breite je Buchstabe schon */
const small = (w, h, wide) => (/\p{L}[^\p{L}\d,.&()-]/u.test(w.str) && /^\p{Ll}/u.test(w.str) ? Math.min(tallness(w) / h, (w.x2 - w.x) / letterWidth(w.str) / wide) : tallness(w) / h) < 0.8;
const high = (w) => /[\p{Lu}\dbdfhkltßäöü]/u.test(w.str);

/** Doppelt gelesene Buchstaben („HÄähnchen“, „TonnoO“) und Q als @ */
const same = (s) => s.replace(/(?<=\p{L})0|0(?=\p{Ll}{2})/gu, 'o').replace(/@Q?(?=\W|$)|@Q/g, 'Q').replace(/(?<=\p{L})(\p{L})\1/giu, (x, a) => (x[0] === x[1] ? x : a.toLowerCase()));

/** Hochgestellte Allergen-Zeichen werden als Zeichensalat am Wortende gelesen („Käse®“, „Salami?*,“) */
function tidy(list) {
  const out = [], words = list.flatMap((w) => w.str.replace(/(\p{L})[^\p{L}\d\s.,()&/'’-]{2,}(?=\p{L})/gu, '$1 ').replace(/,(?=\p{L})/gu, ', ').split(' ').map((str) => ({ str })));
  for (const [i, w] of words.entries()) {
    let s = same(w.str).replace(/[|\\_=~<>{}[\]]/g, '').replace(/^[‚,'’‘"“”*?°.:;-]+(?=\p{L})/u, ', ');
    // Nach dem letzten Buchstaben zählen nur Satzzeichen
    if (/\p{L}{2}/u.test(s)) s = s.replace(/(\p{L}{2,})[^\p{L}\s,()&/-]+[^\p{L}\s]*(?:[A-Z](?=\W|$)[^\p{L}\s]*)*(,|\))?$/u, (_, a, b) => a + (b ?? (/,\W*$/.test(s) ? ',' : '')));
    else if (/^\d{1,3}$/.test(s)) { if (!/^(?:Stück|cm|er|g|ml|cl|l)\b/i.test(words[i + 1]?.str ?? '')) s = ''; } else if (!/^(?:&|\+|\d{1,3}[.)]|\d+(?:g|x|er|cm|ml|cl|l)|[()]|I{1,3}|IV|V)$/i.test(s)) s = '';
    // Das Komma ging mit den Zeichen verloren: Das nächste Hauptwort beginnt eine neue Zutat
    if (s && !s.endsWith(',') && /\p{L}[^\p{L}\s,()&/.-]+$/u.test(w.str) && /^\p{Lu}\p{Ll}/u.test(words[i + 1]?.str ?? '')) s += ',';
    if (s) out.push(s);
  }
  return out.join(' ').replace(/\s+,/g, ',').replace(/,(?=\p{L})/gu, ', ').replace(/,(?:\s*,)+/g, ',').replace(/\(\s*(\d+)?\s*\)?$/, '').replace(/\s+/g, ' ').replace(/^[,\s&+)]+|[\s&+(]+$/g, '').replace(/^(\p{Lu}\p{Ll}+)\p{Lu}(?=\s|$)/u, (x) => x[0] + x.slice(1).toLowerCase()).trim();
}

/** Eine Zeile an großen Lücken und an Preisen trennen (Spalten laufen sonst zusammen) */
function apart(words) {
  const out = [[]];
  for (const w of words) {
    const last = out.at(-1).at(-1);
    if (last && (w.x - last.x2 > Math.max(w.y2 - w.y, last.y2 - last.y) * 1.1 || PRICE.test(last.str))) out.push([]);
    out.at(-1).push(w);
  }
  return out;
}

/** Zeilen in Stücke mit Maßen; Preise und Reste ohne Buchstaben fallen heraus */
function pieces(lines, least) {
  // Wörter, die anderswo auf der Karte sicher gelesen wurden, gelten auch in unsicheren Zeilen
  const bare = (w) => w.str.match(/\p{L}{4,}/gu) ?? [];
  const known = new Set(lines.flatMap((l) => l.words).filter((w) => w.conf >= 80).flatMap(bare));
  const out = [];
  for (const words of lines.flatMap((l) => apart(l.words))) {
    const kept = words.filter((w) => !PRICE.test(w.str) && (w.conf >= 20 || LETTERS.test(w.str) || /^\d{1,3}[.,)]$/.test(w.str)));
    while (kept.length && !/[\p{L}\d]/u.test(kept[0].str)) kept.shift();
    if (!kept.length) continue;
    const raw = kept.map((w) => w.str).join(' '), letters = kept.filter((w) => /\p{L}{2}/u.test(w.str));
    if (!LETTERS.test(raw) || !letters.length) continue;
    const conf = letters.reduce((a, w) => a + w.conf * w.str.length, 0) / letters.reduce((a, w) => a + w.str.length, 0);
    if (conf < least && !/^\d{1,3}\s?[.,]\s?\p{Lu}\p{Ll}{2}|^\d{1,3}\. mit /u.test(raw) && !(letters.flatMap(bare).length && letters.flatMap(bare).every((x) => known.has(x)))) continue;
    const tall = letters.filter(high), h = median((tall.length ? tall : letters).slice(0, 3).map(tallness));
    out.push({ words: kept, raw, conf, h, x: kept[0].x, x2: Math.max(...kept.map((w) => w.x2)), y: median(letters.map((w) => w.y)), y2: median(letters.map((w) => w.y2)) });
  }
  return out.sort((a, b) => a.y2 - b.y2 || a.x - b.x);
}

/** Name groß, Zutaten klein in derselben Zeile: am Größensprung trennen */
function split(line) {
  const first = line.words.find((w) => /\p{L}{2}/u.test(w.str) && high(w)), h = first ? tallness(first) : line.h, wide = first ? (first.x2 - first.x) / letterWidth(first.str) : h;
  const at = line.words.findIndex((w, i) => i > 0 && w.x > (first?.x ?? 0) && LETTERS.test(w.str) && high(w) && small(w, h, wide)
    && line.words.slice(i).filter((o) => LETTERS.test(o.str) && high(o)).every((o, n, list) => n > 0 || list.filter((q) => small(q, h, wide)).length > list.length / 2));
  return at < 1 ? [line.words, []] : [line.words.slice(0, at), line.words.slice(at)];
}

const nameOf = (words) => {
  const raw = words.map((w) => w.str).join(' ').replace(NUMBER, '');
  return tidy(raw.split(' ').map((str) => ({ str }))).replace(/\s(?:\p{Lu}|\p{L}{1,2}[^\p{L}\s])$/u, '');
};

/** Preis auf der Höhe einer Zeile */
const beside = (p, l) => Math.abs((l.y + l.y2) - (p.y + p.y2)) / 2 < Math.max(l.h, p.h) * 0.7;

export function layout(lines, heads, prices) {
  const sure = lines.flatMap((l) => l.words).filter((w) => w.conf >= 80 && PRICE.test(w.str) && !prices.some((p) => p.x < w.x2 && p.x2 > w.x && p.y < w.y2 && p.y2 > w.y));
  const amount = (p) => { const v = Number(p.str.replace(PRICE, '$1.$2')); return v >= 0.5 && v !== 0.7 && v !== 0.75; };   // sonst Liter
  const all = [...prices, ...sure.map((w) => ({ ...w, seen: true }))].filter(amount).map((p) => ({ ...p, h: p.y2 - p.y })).sort((a, b) => a.y2 - b.y2 || a.x - b.x);
  if (!all.length) return { sections: [], prices: 0, lost: 0, odd: 0 };
  const size = median(all.map((p) => p.h)), text = pieces(lines, 45).filter((l) => l.h < size * 4);

  /* Preise einer Höhe, nebeneinander und ohne Text dazwischen, bilden eine Gruppe */
  const rows = [];
  for (const p of all) {
    const row = rows.find((r) => Math.abs(r.y2 - p.y2) < Math.min(r.h, p.h) * 0.6);
    if (row) row.list.push(p); else rows.push({ y2: p.y2, h: p.h, list: [p] });
  }
  /* Überschriften: deutlich größer als die Zeilen neben den Preisen */
  const numbered = text.filter((l) => NUMBER.test(l.raw));
  const usual = median((numbered.length >= 5 ? numbered : text.filter((l) => all.some((p) => Math.abs(p.y2 - l.y2) < p.h * 0.5))).map((l) => l.h)) || size;
  let titles = [];
  for (const l of [...joined(pieces(heads, 45)), ...text.filter((l) => l.conf >= 80 && l.h > usual * 1.5)]) {
    const title = tidy(split(l)[0].filter((w) => w.conf >= 50)).replace(/\s\S*\/.*$/, '');
    if (l.h < usual * 1.3 || !/\p{L}{4}/u.test(title) || !/^[\p{Lu}\d]/u.test(title) || /[,(]|\)$/.test(title) || title.length > 40 || NO_DISH.test(l.raw) || SIZES.test(l.raw) || NUMBER.test(l.raw)) continue;
    const at = l.words.find((w) => LETTERS.test(w.str)).x, start = title.match(/\p{L}{4}/u)[0];
    // Keine Überschrift: in voller Auflösung klein gelesen, mit eigenem Preis oder Fortsetzung der Zeile darüber
    if (text.some((o) => o.y < l.y2 && o.y2 > l.y && o.words.some((w) => w.x < l.x2 && w.x2 > l.x && w.str.includes(start) && tallness(w) < l.h * 0.8))) continue;
    if (all.some((p) => p.x > l.x2 && p.x < l.x2 + size * 30 && beside(p, l))) continue;
    if (text.some((o) => Math.abs(o.x - at) < size && o.h > l.h * 0.7 && l.y > o.y2 - l.h * 0.3 && l.y - o.y2 < l.h * 0.5)) continue;
    if (!titles.some((o) => Math.abs(o.y - l.y) < l.h && o.x < l.x2 && o.x2 > l.x)) titles.push({ title, x: at, x2: l.x2, y: l.y, y2: l.y2, h: l.h });
  }

  const names = new Map();   // Zeile → Gericht
  let lost = 0;
  const give = (line, p) => {
    const d = names.get(line);
    // Ein zweiter Preis auf anderer Höhe gehört zu einem Gericht, dessen Name nicht erkannt wurde
    if (d && Math.abs(d.prices[0].y2 - p.y2) > p.h * 0.8) { lost += 1; return; }
    if (d) d.prices.push(p); else names.set(line, { line, prices: [p], more: [] });
  };
  for (const row of rows) {
    row.list.sort((a, b) => a.x - b.x);
    let name = null, grid = null, any = false;
    for (const p of row.list) {
      const middle = (p.y + p.y2) / 2;
      const before = Math.max(-Infinity, ...all.filter((q) => q.x < p.x && Math.abs(q.y2 - p.y2) < Math.max(q.h, p.h)).map((q) => q.x2));
      const between = text.filter((l) => beside(p, l) && !SIZES.test(l.raw) && l.x >= before - p.h && l.x < p.x - p.h);
      if (between.length) {
        // Mit Nummer zuerst, dann die nächste auf gleicher Höhe
        const near = Math.max(...between.map((l) => l.x2));
        const left = between.findLast((l) => NUMBER.test(l.raw) && !between.some((o) => o.x > l.x2 + size * 8 && NUMBER.test(o.raw))) ?? between.filter((l) => near - l.x2 < p.h * 4).sort((a, b) => Math.abs((a.y + a.y2) / 2 - middle) - Math.abs((b.y + b.y2) / 2 - middle))[0];
        name = nameAt(left, text, titles, usual, size, all);
        any = true;
      } else if (name && p.x - before > p.h * 4) name = null;   // weit weg vom Preis davor: Der Name dazu fehlt
      if (!name && (grid || !any)) grid ??= gridAbove(text, row);
      if (name) { give(name, p); continue; }
      const cell = grid?.findLast((g) => g.x <= p.x + p.h * 1.5);
      if (cell) cell.prices.push(p); else lost += 1;
    }
    // Viel mehr Preise als die Nachbarn: Daneben fehlt ein Name, die Zuordnung wäre geraten
    const usually = median((grid ?? []).filter((c) => c.prices.length).map((c) => c.prices.length));
    for (const c of grid ?? []) {
      if (c.prices.length > usually + 1) { lost += c.prices.length; continue; }
      c.prices.forEach((p) => give(c.name, p));
      // Aus dem Bild gelesen und weniger als bei den Nachbarn: Einer fehlt, dann lieber keiner
      if (c.prices.length < usually && c.prices.some((p) => p.seen) && names.has(c.name)) names.get(c.name).unsure = true;
      c.name.below = c.rest;
    }
  }
  titles = titles.filter((x) => !x.used).sort((a, b) => a.y - b.y || a.x - b.x);

  /* Übrige Zeilen: Beschreibung zum Gericht direkt darüber */
  const used = new Set(names.keys());
  names.forEach((d) => d.line.below?.forEach((l) => used.add(l)));
  const dishes = [...names.values()];
  dishes.forEach((d) => { d.end = d.line.y2; d.right = Math.min(...d.prices.map((p) => (p.y2 > d.line.y ? p.x : Infinity)), Infinity); });
  for (const l of text) {
    if (used.has(l) || NUMBER.test(l.raw) || SIZES.test(l.raw) || NO_DISH.test(l.raw)) continue;
    const near = dishes.filter((d) => !d.line.below && l.y2 > d.line.y2 && l.y - d.end < l.h * 1.3 && l.x > d.line.x - size && l.x < Math.min(d.right, d.line.x + size * 6) && l.h < d.line.h * 1.05).sort((a, b) => b.end - a.end)[0];
    if (near) { near.more.push(l); near.end = l.y2; used.add(l); }
  }

  const sections = [{ title: '', items: [] }, ...titles.map((x) => ({ title: x.title, items: [] }))];
  for (const d of dishes.sort((a, b) => a.line.y2 - b.line.y2 || a.line.x - b.line.x)) {
    const [head, tail] = split(d.line);
    const name = nameOf(head), said = tidy([...tail, ...(d.line.below ?? d.more).flatMap((l) => l.words)]).replace(/[,\s]+$/, '').replace(/(\p{Ll})- (?=\p{Ll})/gu, '$1').replace(/^\p{Ll}(?!it\b|uf\b|n\b|nd\b|om\b|us\b)/u, (x) => x.toUpperCase());
    if (!LETTERS.test(name) || /\b\p{L}+-$/u.test(name) && !d.line.titled || NO_DISH.test(d.line.raw) || name.length > 140 || (!d.line.titled && !NUMBER.test(d.line.raw) && ((d.line.h < usual * 0.85 && dishes.length > 20) || name.split(',').length > 2))) { lost += d.prices.length; continue; }
    // Die Überschrift derselben Spalte: am weitesten rechts, aber nicht rechts vom Gericht; darunter die nächste
    const over = titles.filter((x) => x.y2 < d.line.y2 && x.x < d.line.x + size * 2);
    const right = Math.max(...over.map((x) => x.x)), mine = over.filter((x) => x.x > right - size * 4).at(-1);
    const price = [...new Set(d.prices.sort((a, b) => a.x - b.x).map((p) => p.str.replace(PRICE, '$1,$2')))].join(' / ');
    sections[mine ? titles.indexOf(mine) + 1 : 0].items.push({ name, text: said, price: d.unsure ? '' : `${price} €`, no: Number(d.line.raw.match(NUMBER)?.[1]) || 0 });
  }
  const out = sections.filter((s) => s.items.length);
  // Namen, die keine sind: angefangene Sätze, Varianten, die Überschrift selbst, doppelte. Mit Nummer gilt ein Name immer
  const odd = out.reduce((a, s) => a + s.items.filter((i, k) => !i.no && (/^(?:\p{Ll}|(?:M[iI][tT]|G(?:efüllt|EFÜLLT)|K(?:lein|LEIN)|M(?:ittel|ITTEL)|G(?:roß|ROSS)|D(?:azu|AZU))\b)/u.test(i.name)
    || /[,&/]$|\s(?:und|mit|oder|and|with)$/iu.test(i.name) || i.name.length > 60 || (s.title && i.name.toLowerCase().startsWith(s.title.toLowerCase())) || s.items.findIndex((o) => o.name === i.name) < k)).length, 0);
  // Nummerierte Karten in ihrer Reihenfolge
  out.forEach((s) => { if (s.items.filter((i) => i.no).length > s.items.length * 0.7) s.items.sort((a, b) => (a.no || 999) - (b.no || 999)); s.items = s.items.map(({ name, text: x, price }) => ({ name, text: x, price })); });
  return { sections: out, prices: all.length, lost, odd };
}

/** Stücke einer großen Überschrift auf gleicher Höhe zusammensetzen */
function joined(list) {
  const out = [];
  for (const l of [...list].sort((a, b) => a.x - b.x)) {
    const left = out.find((o) => Math.abs(o.y2 - l.y2) < l.h * 0.4 && Math.abs(o.h - l.h) < Math.max(o.h, l.h) * 0.5 && l.x - o.x2 < l.h * 1.2 && l.x > o.x2 - l.h * 0.3);
    if (left) { left.words = [...left.words, ...l.words]; left.raw += ` ${l.raw}`; left.x2 = l.x2; } else out.push({ ...l });
  }
  return out;
}

/** Name zu einer Zeile neben dem Preis: sie selbst oder, wenn der Preis an der Beschreibung steht, die größere Zeile darüber */
function nameAt(left, text, titles, usual, size, all) {
  if (NUMBER.test(left.raw)) return left;
  const over = (l, list, gap) => list.findLast((o) => o !== l && Math.abs(o.x - l.x) < size * 1.2 && o.y2 < l.y2 - l.h * 0.5 && l.y - o.y2 < l.h * gap);
  let line = left;
  for (let n = 0; n < 3; n += 1) {
    const up = over(line, text, 1.3);
    // Die Zeile darüber hat ihren eigenen Preis: Der Name zu diesem wurde nicht erkannt
    if (up && all.some((p) => p.x > up.x + size && p.x < left.x2 + size * 40 && beside(p, up))) break;
    if (up && up.h > line.h * 1.12) return up;
    if (left.h < usual * 0.95) {
      const title = titles.find((o) => Math.abs(o.x - line.x) < size * 1.2 && o.y2 < line.y2 - line.h * 0.5 && line.y - o.y2 < line.h * 1.3);
      if (title) { title.used = true; return { ...title, words: title.title.split(' ').map((str) => ({ str, conf: 90, x: title.x, x2: title.x2, y: title.y, y2: title.y2 })), raw: title.title, titled: true }; }
    }
    if (!up || up.h < line.h * 0.85) break;
    line = up;
  }
  return left;
}

/** Textblöcke über einer Preiszeile: je Spalte Name (oben) und Beschreibung */
function gridAbove(text, row) {
  const area = text.filter((l) => l.y2 < row.y2 - row.h * 0.5 && l.y2 > row.y2 - row.h * 8 && !SIZES.test(l.raw) && !NO_DISH.test(l.raw));
  // Nummern sagen, wo die Spalten beginnen
  const starts = area.filter((l) => NUMBER.test(l.raw));
  const cells = starts.length > 1 ? starts.map((l) => ({ x: l.x, lines: [] })).sort((a, b) => a.x - b.x) : [];
  // Rechts der letzten Spalte steht anderes
  const wide = median(cells.slice(1).map((c, i) => c.x - cells[i].x));
  for (const l of area) {
    if (starts.length > 1) {
      const cell = cells.findLast((c) => c.x <= l.x + row.h * 1.5);
      if (cell && l.x - cell.x < wide * 0.9) cell.lines.push(l);
      continue;
    }
    const cell = cells.find((c) => Math.abs(c.x - l.x) < row.h * 1.5);
    if (cell) cell.lines.push(l); else cells.push({ x: l.x, lines: [l] });
  }
  return cells.filter((c) => c.lines.length).map((c) => {
    const at = Math.max(0, c.lines.findLastIndex((l) => NUMBER.test(l.raw)));
    return { x: c.x, name: c.lines[at], rest: c.lines.slice(at + 1), prices: [] };
  }).sort((a, b) => a.x - b.x);
}
