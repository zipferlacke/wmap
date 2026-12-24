/**
 * opening_hours von OpenStreetMap für ein bestimmtes Datum auswerten – mit Feiertagen (core/holidays.js), festen Tagen
 * („Dec 24 08:00-13:00“), Zeiträumen, Saison, Wochen, „erster Donnerstag im Monat“, Zeiten nach Sonnenstand und
 * Zeiten über Mitternacht.
 *
 *   parseHours(oh)               → Regeln oder null (nicht lesbar, z. B. „by appointment“)
 *   planOf(rules, day, ctx)      → { spans: [[von, bis]] in Minuten, holiday, known, own }
 *   stateAt(oh, now, ctx)        → { open, always, until, next, nextDay, holiday, eve, guess } oder null
 *   daysFrom(oh, now, ctx, n)    → [{ date, spans, holiday, eve, guess, own }] ab heute
 *   ctx: { region, point, tags }
 *
 * `own`: Eine Regel gilt nur für diesen Tag oder wenige Tage darum („Dec 24“, „2026 Jul 10-24“, „easter“).
 * `known`: Die Angabe sagt etwas zu Feiertagen (PH), nennt den Tag selbst oder ist ohnehin geschlossen. Sonst ist an einem
 * Feiertag offen, was gilt – `guess`: 'closed' (Läden, Ämter, Praxen in Ländern mit Feiertagsruhe) oder 'maybe'.
 */
import { easterSunday, holidayOn } from './holidays.js';
import { sunTimes } from './sun.js';

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON = `(?:${MONTHS.join('|')})`;
const ONE = `(?:(\\d{4}) )?(?:(${MON})(?: (\\d{1,2})(?![\\d:]))?|(easter))(?: ?([+-]\\d+) days?)?`;
const RANGE = new RegExp(`^${ONE}(?:-(?:${ONE}|(\\d{1,2})(?!\\d|:)))?(\\+)?`);
const DAY = `(?:${DAYS.join('|')})`;
const WD = new RegExp(`^(PH|SH|${DAY})(?:-(${DAY}))?(?:\\[(-?\\d(?:[-,]-?\\d)*)\\])?(?![a-z])`);
const EVENT = '(?:\\((?:sunrise|sunset|dawn|dusk)[+-]\\d{1,2}:\\d\\d\\)|sunrise|sunset|dawn|dusk|\\d{1,2}:\\d\\d)';
const TIME = new RegExp(`^(${EVENT})(?:-(${EVENT})(\\+)?|(\\+))`);

/** Übliche Schreibweisen vereinheitlichen */
const tidy = (oh) => oh.replace(/[–—]/g, '-').replace(/\s+/g, ' ').replace(/ ?- ?(?=[A-Z\d(s])/g, (m, i, all) => (/[\d)a-zA-Z\]]/.test(all[i - 1] ?? '') && !/days?$/.test(all.slice(0, i)) && !/easter$/.test(all.slice(0, i)) ? '-' : m))
  .replace(/\b(mon|tue|wed|thu|fri|sat|sun)\b/gi, (m) => DAYS[['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(m.toLowerCase())]).replace(/(\d)\.(\d\d)(?=[-,; ]|$)/g, '$1:$2').trim();

/** An Trennzeichen teilen, aber nicht in Anführungszeichen */
function split(s) {
  const out = [''];
  let quoted = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '"') quoted = !quoted;
    if (!quoted && c === ';') { out.push(''); continue; }
    out[out.length - 1] += c;
  }
  return out.map((x) => x.trim()).filter(Boolean);
}

function readTimes(text) {
  const spans = [];
  let rest = text;
  while (rest) {
    const m = rest.match(TIME);
    if (!m) return null;
    spans.push({ a: m[1], b: m[2] ?? null, open: !!(m[3] || m[4]) });
    rest = rest.slice(m[0].length).trim();
    if (!rest) break;
    if (rest[0] !== ',') return { spans, rest };
    const next = rest.slice(1).trim();
    if (!TIME.test(next)) return { spans, rest };
    rest = next;
  }
  return { spans, rest: '' };
}

/** Eine Regel → { years, dates, weeks, days, ph, sh, spans | off } */
function readRule(text) {
  const r = { dates: null, weeks: null, days: null, ph: false, spans: null, off: false };
  let s = text;
  const eat = (n) => { s = s.slice(n).trim(); };
  if (/^24\/7(?= |$)/.test(s)) { r.spans = [{ a: '00:00', b: '24:00' }]; r.always = true; eat(4); }
  let m = s.match(/^(\d{4})(?:-(\d{4}))?(\+)?(?= |:|$)(?! (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|easter))/);
  if (m) { r.years = [Number(m[1]), m[3] ? 9999 : Number(m[2] ?? m[1])]; eat(m[0].length); }
  while ((m = s.match(RANGE)) && !/^:\d/.test(s.slice(m[0].length))) {
    const one = (i) => (m[i + 1] || m[i + 3] ? { y: m[i] ? Number(m[i]) : null, mon: m[i + 1] ? MONTHS.indexOf(m[i + 1]) : null, day: m[i + 2] ? Number(m[i + 2]) : null, easter: !!m[i + 3], off: Number(m[i + 4] ?? 0) } : null);
    const from = one(1);
    const to = one(6) ?? (m[11] ? { ...from, day: Number(m[11]) } : null);
    if (m[11] && from.day === null) return null;
    (r.dates ??= []).push({ from, to, on: !!m[12] });
    eat(m[0].length);
    if (s[0] === ',' && RANGE.test(s.slice(1).trim())) { eat(1); continue; }
    // „Jan 1,8,15“: weitere Tage desselben Monats
    while (from.day !== null && (m = s.match(/^,(\d{1,2})(?:-(\d{1,2}))?(?![\d:])/))) { r.dates.push({ from: { ...from, day: Number(m[1]) }, to: m[2] ? { ...from, day: Number(m[2]) } : null }); eat(m[0].length); }
    break;
  }
  m = s.match(/^week ?(\d{1,2}(?:-\d{1,2})?(?:\/\d)?(?:, ?\d{1,2}(?:-\d{1,2})?(?:\/\d)?)*)(?= |:|$)/);
  if (m) { r.weeks = m[1].split(',').map((x) => { const w = x.trim().match(/^(\d+)(?:-(\d+))?(?:\/(\d))?$/); return { a: Number(w[1]), b: Number(w[2] ?? w[1]), n: Number(w[3] ?? 1) }; }); eat(m[0].length); }
  if (s[0] === ':') eat(1);
  while ((m = s.match(WD))) {
    if (m[1] === 'PH') r.ph = true;
    else if (m[1] === 'SH') r.sh = true;
    else {
      const a = DAYS.indexOf(m[1]), b = m[2] ? DAYS.indexOf(m[2]) : a;
      const nth = m[3] ? m[3].split(',').flatMap((x) => { const n = x.match(/^(-?\d)(?:-(\d))?$/); return n?.[2] ? Array.from({ length: n[2] - n[1] + 1 }, (_, i) => Number(n[1]) + i) : [Number(x)]; }) : null;
      for (let i = a; ; i = (i + 1) % 7) { (r.days ??= []).push({ d: i, nth }); if (i === b) break; }
    }
    eat(m[0].length);
    if (/^[+-]\d+ days?/.test(s)) return null;
    if (s[0] === ',' && WD.test(s.slice(1).trim())) { eat(1); continue; }
    // „PH Mo-Fr“ schränkt ein – zu selten, um es zu raten
    if (WD.test(s)) return null;
    break;
  }
  if (s[0] === ':') eat(1);
  if (s && TIME.test(s)) {
    const t = readTimes(s);
    if (!t || r.always) return null;
    r.spans = t.spans;
    s = t.rest;
  }
  s = s.replace(/"[^"]*"/g, '').trim();
  if (/^(off|closed)\b/i.test(s)) { r.off = true; r.spans = []; s = s.replace(/^(off|closed)\b/i, '').trim(); }
  else if (/^open\b/i.test(s)) s = s.slice(4).trim();
  if (s) return s[0] === ',' ? { rule: r, rest: s.slice(1).trim() } : null;
  if (!r.spans) {
    if (!r.days && !r.ph && !r.sh && !r.dates && !r.weeks && !r.years) return null;
    r.spans = [{ a: '00:00', b: '24:00' }];
  }
  return { rule: r, rest: '' };
}

const memo = new Map();
export function parseHours(oh) {
  if (!oh) return null;
  if (memo.has(oh)) return memo.get(oh);
  const read = () => {
    // „||“: was danach kommt, gilt nur als Ersatz (meist „nach Vereinbarung“) – dann zählt der erste Teil
    const rules = [];
    for (const part of split(tidy(oh).split('||')[0])) {
      let rest = part, more = false;
      // Ein reiner Kommentar („"nach Vereinbarung"“) sagt keine Zeiten
      if (/^"[^"]*"$/.test(part)) break;
      while (rest) {
        const got = readRule(rest);
        if (!got) return null;
        rules.push({ ...got.rule, more });
        rest = got.rest;
        more = true;
      }
    }
    return rules.length ? rules : null;
  };
  let out = null;
  try { out = read(); } catch { out = null; }
  memo.set(oh, out);
  if (memo.size > 400) memo.delete(memo.keys().next().value);
  return out;
}

const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const num = (d) => d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate();
const DAY_MS = 86400000;
const daysBetween = (a, b) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY_MS);

function week(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / DAY_MS + 1) / 7);
}

/** Liegt der Tag im Zeitraum? → Länge des Zeitraums in Tagen (für „nennt den Tag selbst“) oder 0 */
function inDates({ from, to, on }, d) {
  const at = (x, y, end) => (x.easter ? plus(easterSunday(y), x.off) : plus(new Date(y, x.mon + (x.day === null && end ? 1 : 0), x.day ?? (end ? 0 : 1)), x.off));
  const last = to ?? from;
  for (const y of [d.getFullYear() - 1, d.getFullYear()]) {
    if (from.y && from.y !== y) continue;
    const a = at(from, y, false);
    let b = on ? new Date(9999, 0, 1) : at(last, to?.y ?? y, true);
    if (b < a && !to?.y) b = at(last, y + 1, true);
    if (num(d) >= num(a) && num(d) <= num(b)) return daysBetween(a, b) + 1;
  }
  return 0;
}

function onDay(r, d, holiday) {
  if (r.years && (d.getFullYear() < r.years[0] || d.getFullYear() > r.years[1])) return 0;
  let len = 999;
  if (r.dates) { len = Math.max(...r.dates.map((x) => inDates(x, d))); if (!len) return 0; }
  if (r.weeks) { const w = week(d); if (!r.weeks.some((x) => w >= x.a && w <= x.b && (w - x.a) % x.n === 0)) return 0; }
  if (r.days || r.ph || r.sh) {
    const wd = (d.getDay() + 6) % 7;
    const nth = Math.ceil(d.getDate() / 7), back = -Math.ceil((new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1) / 7);
    const day = r.days?.some((x) => x.d === wd && (!x.nth || x.nth.includes(nth) || x.nth.includes(back)));
    // Schulferien kennt WMap nicht: Eine Regel nur dafür gilt nie
    if (!day && !(r.ph && holiday)) return 0;
  }
  return len;
}

function minutes(x, d, point) {
  const m = x.match(/^(\d{1,2}):(\d\d)$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const e = x.match(/(sunrise|sunset|dawn|dusk)(?:([+-])(\d{1,2}):(\d\d))?/);
  const rise = e[1] === 'sunrise' || e[1] === 'dawn';
  const sun = point ? sunTimes(d, point)[rise ? 'rise' : 'set'] : null;
  // Uhrzeit nach dem Gerät; ohne Ort oder im Polartag 6 und 18 Uhr
  let v = sun ? sun.getHours() * 60 + sun.getMinutes() : rise ? 360 : 1080;
  if (e[1] === 'dawn') v -= 30; if (e[1] === 'dusk') v += 30;
  return v + (e[2] ? (e[2] === '-' ? -1 : 1) * (Number(e[3]) * 60 + Number(e[4])) : 0);
}

export function planOf(rules, day, { region = null, point = null } = {}) {
  const holiday = holidayOn(day, region);
  let spans = [], known = false, own = false, openEnd = false;
  const mentionsPh = rules.some((r) => r.ph || r.always);
  for (const r of rules) {
    const len = onDay(r, day, holiday);
    if (!len) continue;
    const times = r.spans.map((x) => {
      const a = minutes(x.a, day, point);
      let b = x.b === null ? 1440 : minutes(x.b, day, point);
      if (b <= a) b += 1440;
      return [a, b, x.open];
    });
    if (!r.more) { spans = []; known = false; own = false; }
    // Eine Regel für genau diese Tage („Dec 24-26“) meint den Feiertag mit
    if (r.dates && len <= 14) known = true;
    if (r.dates && len <= 21) own = true;
    spans = r.off ? [] : [...spans, ...times];
  }
  spans.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [a, b, o] of spans) {
    if (out.length && a <= out.at(-1)[1]) out.at(-1)[1] = Math.max(out.at(-1)[1], b); else out.push([a, b]);
    if (o) openEnd = true;
  }
  return { spans: out, holiday, known: known || mentionsPh || !out.length, own, openEnd };
}

/* ── Feiertag ohne Angabe ─────────────────────────────────────────────────── */

/** Länder, in denen Läden an Feiertagen in der Regel schließen müssen */
const REST = new Set(['de', 'at', 'ch', 'li', 'lu', 'no', 'pl']);
const QUIET = new Set(['bank', 'post_office', 'library', 'doctors', 'dentist', 'clinic', 'veterinary', 'pharmacy', 'townhall', 'kindergarten', 'school', 'driving_school', 'childcare', 'courthouse', 'recycling']);
const guessFor = (tags = {}, region) => (REST.has(region?.country) && !['kiosk', 'gas'].includes(tags.shop) && (tags.shop || tags.office || tags.craft || tags.healthcare || QUIET.has(tags.amenity)) ? 'closed' : 'maybe');
const shopLike = (tags = {}) => !!(tags.shop || tags.craft || tags.office || tags.amenity === 'bank');

function dayInfo(rules, date, ctx) {
  const p = planOf(rules, date, ctx);
  const guess = p.holiday && !p.known ? guessFor(ctx.tags, ctx.region) : null;
  // Heiligabend und Silvester: Läden schließen früher, auch wo es kein Feiertag ist
  const md = (date.getMonth() + 1) * 100 + date.getDate();
  const eve = !p.holiday && ctx.region && (md === 1224 || md === 1231) ? (md === 1224 ? 'christmas_eve' : 'new_years_eve') : null;
  return { date, ...p, guess, eve, early: !!eve && !p.known && p.spans.length > 0 && shopLike(ctx.tags) };
}

export function daysFrom(oh, now, ctx = {}, n = 7) {
  const rules = parseHours(oh);
  return rules ? Array.from({ length: n }, (_, i) => dayInfo(rules, plus(now, i), ctx)) : null;
}

export function stateAt(oh, now, ctx = {}) {
  const rules = parseHours(oh);
  if (!rules) return null;
  if (rules.length === 1 && rules[0].always && !rules[0].dates && !rules[0].days) return { open: true, always: true };
  const at = now.getHours() * 60 + now.getMinutes();
  const today = dayInfo(rules, plus(now, 0), ctx), before = dayInfo(rules, plus(now, -1), ctx);
  const base = { holiday: today.holiday, eve: today.eve, early: today.early, guess: today.guess };
  const late = before.guess === 'closed' ? null : before.spans.find(([a, b]) => at + 1440 >= a && at + 1440 < b);
  const cur = late ? [late[0] - 1440, late[1] - 1440] : today.spans.find(([a, b]) => at >= a && at < b);
  if (cur && !(today.guess === 'closed' && !late)) {
    // Bis Mitternacht und am nächsten Tag gleich weiter: die echte Schließzeit
    let end = cur[1];
    for (let i = 1; i < 8 && end === 1440 * i; i += 1) {
      const next = dayInfo(rules, plus(now, i), ctx).spans.find(([a]) => a === 0);
      if (next) end = 1440 * i + next[1];
    }
    return { open: true, until: end, openEnd: today.openEnd, ...base };
  }
  // Nächste Öffnung: heute, sonst bis zu einem Jahr voraus (Saison)
  const later = today.guess === 'closed' ? null : today.spans.find(([a]) => a > at);
  if (later) return { open: false, next: later[0], nextIn: 0, ...base };
  for (let i = 1; i <= 366; i += 1) {
    const d = dayInfo(rules, plus(now, i), ctx);
    if (d.spans.length && d.guess !== 'closed') return { open: false, next: d.spans[0][0], nextIn: i, nextDay: d.date, ...base };
  }
  return { open: false, next: null, ...base };
}
