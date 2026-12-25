/**
 * Öffnungszeiten zum Ausfüllen – statt der OSM-Schreibweise
 * („Mo-Fr 08:00-18:00; Sa 08:00-13:00“) ein aufklappbarer Block
 * „Öffnungszeiten“: Montag bis Sonntag und Feiertage untereinander, rechts
 * die Zeiten (mehrere je Tag, z. B. mit Mittagspause). Ein Tag ohne Zeiten
 * ist geschlossen; Feiertage ohne Angabe bleiben offen gelassen.
 * Darunter die Ausnahmen: jeder Feiertag der nächsten zwölf Monate mit Name
 * und Datum, dazu eigene Tage oder Zeiträume – jedes Jahr („Dec 24 …“,
 * „easter +1 day …“) oder einmalig („2026 Dec 30 …“). Einmalige, die vorbei
 * sind, fallen beim Ändern weg.
 * Unten: „Rund um die Uhr“, „Dauerhaft geschlossen“ und „Als Text“.
 *
 *   hoursField(value, { gone })  HTML – ein verstecktes Feld name="opening_hours"
 *                                hält den Wert; mit `gone` auch der Knopf
 *                                „Dauerhaft geschlossen“ (name="gone" = "1")
 *                                `solo`: immer offen, ohne Titelzeile
 *   mountHours(root, opts)       verdrahtet den Block; `point`: Ort (für die
 *                                Feiertage dort), `holidays`: Ausnahmen aufgeklappt
 *
 * Solange niemand etwas ändert, bleibt der Wert genau wie er war – auch
 * wenn WMap ihn anders schreiben würde. Zu Verschachteltes (Monate,
 * Schulferien …) zeigt der Block als Text.
 */
import { parseWeek, buildHours, formatHours } from '../ui/poi-info.js';
import { esc } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';
import { comingHolidays } from '../core/holidays.js';
import { localNow, lookupRegion, regionOf } from '../core/region.js';

const DAYS = [t('osm.hours.days.mo'), t('osm.hours.days.tu'), t('osm.hours.days.we'), t('osm.hours.days.th'), t('osm.hours.days.fr'), t('osm.hours.days.sa'), t('osm.hours.days.su')];
const PH = 7;   // Zeile „Feiertage“

const toMin = (v) => { const [h, m] = String(v || '0:0').split(':').map(Number); return h * 60 + m; };
const toTime = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ONE = `(?:(\\d{4}) )?(${MONTHS.join('|')}) (\\d{1,2})`;
const DATE = new RegExp(`^${ONE}(?:-(?:${ONE}|(\\d{1,2})))?$`);
const MAX_LENGTH = 255;   // länger darf ein Wert in OpenStreetMap nicht sein

/** „Dec 24,31“, „2026 Jul 10-24“, „easter +1 day“ → [{ y, m, d, to: null | { y, m, d }, easter }] oder null */
function readDates(text) {
  const out = [];
  for (const part of text.split(',').map((x) => x.trim())) {
    const e = part.match(/^easter(?: ?([+-]\d+) days?)?$/);
    if (e) { out.push({ y: null, m: 0, d: 0, to: null, easter: Number(e[1] ?? 0) }); continue; }
    const last = out.at(-1);
    const x = part.match(DATE) ?? (last && last.easter === null && !last.to && /^\d{1,2}$/.test(part) ? [null, last.y, MONTHS[last.m], part] : null);
    if (!x) return null;
    const y = x[1] ? Number(x[1]) : null, m = MONTHS.indexOf(x[2]);
    const to = x[5] ? { y: y && Number(x[4] ?? y), m: MONTHS.indexOf(x[5]), d: Number(x[6]) } : x[7] ? { y, m, d: Number(x[7]) } : null;
    out.push({ y, m, d: Number(x[3]), to, easter: null });
  }
  return out;
}

/** Regel nur für bestimmte Tage → Ausnahmen, null: ist keine oder nicht lesbar */
function readSpecial(rule) {
  const m = rule.match(/^((?:\d{4} )?(?:[A-Z][a-z]{2} \d|easter).*?):? (off|closed|\d{1,2}:\d\d-.*)$/);
  const dates = m && readDates(m[1]);
  if (!dates) return null;
  const spans = /^(off|closed)$/.test(m[2]) ? [] : parseWeek(`Mo ${m[2]}`)?.[0];
  return spans ? dates.map((x) => ({ ...x, spans: spans.map((s) => [...s]) })) : null;
}

const spansText = (spans) => (spans.length ? buildHours([spans.map(([a, b]) => [a, b === 0 ? 1440 : b <= a ? b + 1440 : b]), [], [], [], [], [], []], '').replace(/^Mo\s*/, '') : 'off');
function specialText(s) {
  if (s.easter !== null) return `easter${s.easter ? ` ${s.easter > 0 ? '+' : ''}${s.easter} day${Math.abs(s.easter) === 1 ? '' : 's'}` : ''} ${spansText(s.spans)}`;
  const to = s.to && `-${s.to.y && s.to.y !== s.y ? `${s.to.y} ` : ''}${s.to.m !== s.m || s.to.y !== s.y ? `${MONTHS[s.to.m]} ` : ''}${s.to.d}`;
  return `${s.y ? `${s.y} ` : ''}${MONTHS[s.m]} ${s.d}${to ?? ''} ${spansText(s.spans)}`;
}

/** „Su,PH 10:00-12:00“ gilt für beides → zwei Regeln */
const splitHolidays = (rule) => {
  const m = rule.match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?, ?)*)PH((?:, ?[A-Z][a-z](?:-[A-Z][a-z])?)*):? (.+)$/);
  const days = m && [...m[1].split(','), ...m[2].split(',')].map((x) => x.trim()).filter(Boolean).join(',');
  return days ? [`${days} ${m[3]}`, `PH ${m[3]}`] : [rule];
};

/** Wert → { mode: 'week' | '24/7' | 'raw' | 'empty', days: [[[von, bis]]] ×7, ph: null | 'off' | [[von, bis]], special: Ausnahmen } */
function read(value) {
  const v = (value ?? '').trim();
  const days = Array.from({ length: 7 }, () => []);
  const special = [];
  if (!v) return { mode: 'empty', days, ph: null, special };
  if (v === '24/7') return { mode: '24/7', days, ph: null, special };
  const rules = v.split(';').map((r) => r.trim()).filter(Boolean).flatMap(splitHolidays).filter((r) => { const s = readSpecial(r); if (s) special.push(...s); return !s; });
  const weekly = rules.filter((r) => !/^PH\b/.test(r));
  const week = weekly.length ? parseWeek(weekly.join('; ')) : [];
  // Nur Tage und Feiertage: Monate, Wochen, Kommentare scheitern schon in
  // parseWeek; Schulferien überginge es – die fielen beim Speichern weg
  if (!week || rules.some((r) => /^SH\b/.test(r))) return { mode: 'raw', days, ph: null, special: [] };
  let ph = null;
  const phRule = rules.find((r) => /^PH\b/.test(r));
  if (phRule) {
    const rest = phRule.replace(/^PH\s*/, '');
    if (/^(off|closed)$/i.test(rest)) ph = 'off';
    else {
      const w = parseWeek(`Mo ${rest}`);
      if (!w) return { mode: 'raw', days, ph: null, special: [] };
      ph = w[0];
    }
  }
  return { mode: 'week', days: days.map((_, i) => week[i] ?? []), ph, special };
}

const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dateOf = (x) => new Date(x.y, x.m, x.d);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Zustand → Wert (ohne Angaben: leer) */
function write(state) {
  if (state.mode === '24/7') return '24/7';
  if (state.mode === 'gone' || state.mode === 'empty') return '';
  const fix = (spans) => spans.map(([a, b]) => [a, b === 0 ? 1440 : b <= a ? b + 1440 : b]);
  let out = buildHours(state.days.map(fix), '');
  if (state.ph === 'off') out = [out, 'PH off'].filter(Boolean).join('; ');
  else if (state.ph?.length) {
    const ph = buildHours([fix(state.ph), [], [], [], [], [], []], '').replace(/^Mo\s*/, '');
    out = [out, `PH ${ph}`].filter(Boolean).join('; ');
  }
  // Ausnahmen zuletzt: Spätere Regeln gehen vor, einmalige also vor jährlichen
  const today = dayStart(new Date());
  const kept = state.special.filter((s) => !s.y || dateOf(s.to ?? s) >= today).sort((a, b) => (a.y ? 1 : 0) - (b.y ? 1 : 0));
  return [out, ...new Set(kept.map(specialText))].filter(Boolean).join('; ');
}

function spanHtml(name, [a, b], i) {
  return `<span class="oh-span" data-i="${i}">
      <input type="time" class="oh-a" value="${toTime(a)}" aria-label="${t('osm.hours.from', { name })}">
      <i>–</i>
      <input type="time" class="oh-b" value="${toTime(b % 1440)}" aria-label="${t('osm.hours.to', { name })}">
      <button type="button" class="oh-del" data-oh="del" title="${t('osm.hours.remove.title')}" aria-label="${t('osm.hours.remove.label')}"><span class="msr">close</span></button>
    </span>`;
}

function rowHtml(day, spans, ph) {
  const isPh = day === PH;
  const empty = !spans?.length;
  const none = isPh && ph === null;
  const state = empty ? (isPh ? (ph === 'off' ? t('osm.hours.closed') : t('osm.hours.ph_none')) : t('osm.hours.closed')) : '';
  return `<div class="oh-day${empty ? ' closed' : ''}${isPh ? ' oh-ph' : ''}" data-day="${day}">
      <span class="oh-name">${isPh ? t('osm.hours.days.holidays') : DAYS[day]}
        <span class="oh-row-actions">
          <button type="button" class="oh-add" data-oh="add" title="${t('osm.hours.add.title')}"><span class="msr">add</span> ${empty ? t('osm.hours.add.times') : t('osm.hours.add.time')}</button>
          ${isPh ? `<button type="button" class="oh-add" data-oh="ph-sunday">${t('osm.hours.like_sunday')}</button>` : ''}
          ${isPh && empty ? `<button type="button" class="oh-add" data-oh="ph-off">${none ? t('osm.hours.closed') : t('osm.hours.none')}</button>` : ''}
        </span>
      </span>
      <span class="oh-times">
        ${(spans ?? []).map((s, i) => spanHtml(isPh ? t('osm.hours.days.holidays') : DAYS[day], s, i)).join('')}
        ${empty ? `<span class="oh-closed">${state}</span>` : ''}
      </span>
    </div>`;
}

/* ── Ausnahmen: einzelne Feiertage, eigene Tage und Zeiträume ─────────────── */

const button = (act, label, icon = '') => `<button type="button" class="oh-add" data-oh="${act}">${icon ? `<span class="msr">${icon}</span> ` : ''}${label}</button>`;
// `own`: gerade von Hand hinzugefügt – bleibt in der eigenen Zeile, auch wenn der Tag ein Feiertag ist
const isOn = (s, h) => !s.own && !s.to && (s.easter !== null ? s.easter === h.easter : s.m === h.date.getMonth() && s.d === h.date.getDate() && (!s.y || s.y === h.date.getFullYear()));
const holidayDate = (h) => h.date.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });

/** Eine Ausnahme: Name und Datum bzw. Datumsfelder, jährlich oder einmalig, Zeiten */
function specialRow(s, i, h = null, hi = -1) {
  const next = (x, min) => { if (x.y) return dateOf(x); const d = new Date(min.getFullYear(), x.m, x.d); return d < min ? new Date(min.getFullYear() + 1, x.m, x.d) : d; };
  const from = h ? h.date : s.easter === null ? next(s, dayStart(new Date())) : null;
  const name = h ? h.name : s.easter !== null ? formatHours(specialText({ ...s, spans: [] })).replace(/ \S+$/, '') : t('osm.hours.special.day');
  const dates = !h && from ? `<span class="oh-dates"><input type="date" class="oh-from" value="${iso(from)}" aria-label="${t('osm.hours.special.from')}"><i>–</i>
      <input type="date" class="oh-until" value="${s.to ? iso(next(s.to, from)) : ''}" aria-label="${t('osm.hours.special.until')}"></span>` : '';
  const repeat = (h ? h.fixed || h.easter !== null : s.easter === null)
    ? `<select class="oh-repeat" aria-label="${t('osm.hours.special.repeat')}"><option value="once"${s.y ? ' selected' : ''}>${t('osm.hours.special.once')}</option><option value="yearly"${s.y ? '' : ' selected'}>${t('osm.hours.special.yearly')}</option></select>` : '';
  return `<div class="oh-day oh-exception${s.spans.length ? '' : ' closed'}" data-s="${i}" data-h="${hi}">
      <span class="oh-name"><span>${esc(name)}${h ? ` <small>${esc(holidayDate(h))}</small>` : ''}</span>${dates}
        <span class="oh-row-actions">${button('add', s.spans.length ? t('osm.hours.add.time') : t('osm.hours.add.times'), 'add')}${repeat}${button('special-del', h ? t('osm.hours.special.reset') : t('common.delete'), 'undo')}</span></span>
      <span class="oh-times">${s.spans.map((x, n) => spanHtml(name, x, n)).join('')}${s.spans.length ? '' : `<span class="oh-closed">${t('osm.hours.closed')}</span>`}</span>
    </div>`;
}

function specialHtml(state, holidays, open) {
  const used = new Set();
  const rows = holidays.map((h, hi) => {
    // Einmaliges geht vor Jährlichem
    const fit = state.special.map((s, i) => [s, i]).filter(([s, i]) => !used.has(i) && isOn(s, h)).sort((a, b) => (b[0].y ? 1 : 0) - (a[0].y ? 1 : 0))[0];
    if (fit) { used.add(fit[1]); return specialRow(fit[0], fit[1], h, hi); }
    return `<div class="oh-day oh-exception" data-h="${hi}"><span class="oh-name"><span>${esc(h.name)} <small>${esc(holidayDate(h))}</small></span>
        <span class="oh-row-actions">${button('h-times', t('osm.hours.add.times'), 'add')}${button('h-off', t('osm.hours.closed'))}</span></span>
      <span class="oh-times"><span class="oh-closed">${h.eve ? t('osm.hours.special.usual') : t('osm.hours.special.like_all')}</span></span></div>`;
  });
  const own = state.special.map((s, i) => (used.has(i) ? '' : specialRow(s, i)));
  return `<details class="oh-special"${open ? ' open' : ''}><summary><span class="msr">event</span> ${t('osm.hours.special.title')}${state.special.length ? ` <small>${state.special.length}</small>` : ''}</summary>
      <p class="muted">${t('osm.hours.special.hint')}</p>
      ${own.join('')}<button type="button" class="button oh-new" data-oh="special-add"><span class="msr">add</span> ${t('osm.hours.special.add')}</button>
      ${rows.join('')}</details>`;
}

function summary(value, mode) {
  if (mode === 'gone') return t('osm.hours.gone_summary');
  if (!value) return t('osm.hours.none');
  return formatHours(value).replace(/\n/g, ' · ');
}

function bodyHtml(state, raw, holidays = [], open = state.special.length > 0) {
  if (state.mode === '24/7') {
    return `<p class="oh-note"><span class="msr">all_inclusive</span> ${t('osm.hours.always.text')}</p>
      <button type="button" class="link-button" data-oh="week">${t('osm.hours.always.back')}</button>`;
  }
  if (state.mode === 'gone') {
    return `<p class="oh-note"><span class="msr">block</span> ${t('osm.hours.gone.text')}</p>
      <button type="button" class="link-button" data-oh="week">${t('osm.hours.gone.back')}</button>`;
  }
  if (state.mode === 'raw') {
    return `<p class="muted">${t('osm.hours.raw.text')}</p>
      <input type="text" class="oh-raw" value="${esc(raw)}" placeholder="Mo-Fr 08:00-18:00; Sa 08:00-13:00" autocomplete="off">
      <button type="button" class="link-button" data-oh="week">${t('osm.hours.raw.back')}</button>`;
  }
  return `<div class="oh-week">${state.days.map((d, i) => rowHtml(i, d, null)).join('')}${rowHtml(PH, state.ph === 'off' ? [] : state.ph, state.ph)}</div>${specialHtml(state, holidays, open)}`;
}

/** @param gone  Knopf „Dauerhaft geschlossen“ zeigen (nur beim Bearbeiten) */
export function hoursField(value = '', { gone = true, solo = false } = {}) {
  const state = read(value);
  return `<details class="oh-block${solo ? ' solo' : ''}"${solo ? ' open' : ''} data-gone="${gone ? 1 : 0}">
      <summary><span class="msr">schedule</span> ${t('osm.hours.title')} <small class="oh-summary">${esc(summary(value, state.mode))}</small></summary>
      <input type="hidden" name="opening_hours" value="${esc(value ?? '')}">
      <input type="hidden" name="gone" value="">
      <div class="oh-body">${bodyHtml(state, value)}</div>
      <p class="oh-long" hidden><span class="msr">warning</span> ${t('osm.hours.too_long')}</p>
      <div class="oh-quick">
        <button type="button" class="button" data-oh="copy-mo"><span class="msr">content_copy</span> ${t('osm.hours.quick.copy')}</button>
        <button type="button" class="button" data-oh="24/7"><span class="msr">all_inclusive</span> ${t('osm.hours.quick.always')}</button>
        ${gone ? `<button type="button" class="button" data-oh="gone"><span class="msr">block</span> ${t('osm.hours.quick.gone')}</button>` : ''}
        <button type="button" class="link-button" data-oh="raw">${t('osm.hours.quick.raw')}</button>
      </div>
    </details>`;
}

/** Block im Formular verdrahten – hält name="opening_hours" (und name="gone") aktuell */
export function mountHours(root, { point = null, holidays: atHolidays = false } = {}) {
  const el = root.querySelector('.oh-block');
  if (!el) return;
  const field = el.querySelector('input[name="opening_hours"]');
  const goneField = el.querySelector('input[name="gone"]');
  const body = el.querySelector('.oh-body');
  let state = read(field.value);
  if (state.mode === 'empty') state.mode = 'week';
  let holidays = comingHolidays(regionOf(point), localNow(point));

  const setHoliday = (s, h, yearly) => Object.assign(s, { y: yearly ? null : h.date.getFullYear(), m: h.date.getMonth(), d: h.date.getDate(), to: null, easter: yearly && !h.fixed ? h.easter : null });
  // Aus den Feldern lesen, was gerade dasteht
  const collect = () => {
    if (state.mode !== 'week') return;
    const rows = [...body.querySelectorAll('.oh-day')];
    const spansOf = (row) => [...row.querySelectorAll('.oh-span')].map((s) => [toMin(s.querySelector('.oh-a').value), toMin(s.querySelector('.oh-b').value)]);
    state.days = rows.filter((r) => Number(r.dataset.day) < PH).map(spansOf);
    const ph = spansOf(rows.find((r) => Number(r.dataset.day) === PH));
    state.ph = ph.length ? ph : state.ph === 'off' ? 'off' : null;
    for (const row of rows.filter((r) => r.dataset.s !== undefined)) {
      const s = state.special[Number(row.dataset.s)], h = holidays[Number(row.dataset.h)], repeat = row.querySelector('.oh-repeat')?.value;
      s.spans = spansOf(row);
      if (h) { if (repeat) setHoliday(s, h, repeat === 'yearly'); continue; }
      const date = (sel) => { const v = row.querySelector(sel)?.value.match(/^(\d{4})-(\d\d)-(\d\d)$/); return v && Number(v[1]) > 2000 ? { y: Number(v[1]), m: Number(v[2]) - 1, d: Number(v[3]) } : null; };
      const from = date('.oh-from'), to = date('.oh-until'), yearly = repeat === 'yearly';
      if (!from) continue;
      Object.assign(s, from, { y: yearly ? null : from.y, to: to && dateOf(to) > dateOf(from) ? { ...to, y: yearly ? null : to.y } : null });
    }
  };
  const update = () => {
    const value = state.mode === 'raw' ? body.querySelector('.oh-raw')?.value.trim() ?? '' : write(state);
    field.value = value;
    goneField.value = state.mode === 'gone' ? '1' : '';
    el.querySelector('.oh-summary').textContent = summary(value, state.mode);
    el.querySelector('.oh-long').hidden = value.length <= MAX_LENGTH;
  };
  const paint = (open = body.querySelector('.oh-special')?.open) => { body.innerHTML = bodyHtml(state, field.value, holidays, open); };
  if (state.mode === 'week') paint(atHolidays || state.special.length > 0);
  // Feiertage der Gegend, falls sie noch nicht bekannt war
  if (point) {
    lookupRegion(point).then((r) => {
      if (!el.isConnected || state.mode !== 'week') return;
      collect();
      const before = JSON.stringify(holidays);
      holidays = comingHolidays(r, localNow(point));
      if (JSON.stringify(holidays) !== before) paint();
    }).catch(() => {});
  }

  el.addEventListener('input', (e) => {
    if (e.target.matches('.oh-raw')) { update(); return; }
    if (e.target.matches('input[type="time"], input[type="date"], .oh-repeat')) { collect(); update(); }
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-oh]');
    if (!b) return;
    e.preventDefault();
    const act = b.dataset.oh;
    collect();
    const row = b.closest('.oh-day'), day = Number(row?.dataset.day), h = holidays[Number(row?.dataset.h)];
    const exception = row?.dataset.s === undefined ? null : state.special[Number(row.dataset.s)];
    const list = exception ? exception.spans : day === PH ? (Array.isArray(state.ph) ? state.ph : []) : state.days[day];
    if (act === 'add') {
      // Nächste Zeit nach der letzten, sonst 08:00–18:00 (Feiertage 10–14)
      const last = list.at(-1);
      list.push(last ? [Math.min(last[1] + 60, 1380), Math.min(last[1] + 240, 1439)] : day === PH || exception ? [600, 840] : [480, 1080]);
      if (day === PH) state.ph = list; else if (!exception) state.days[day] = list;
    } else if (act === 'del') {
      list.splice(Number(b.closest('.oh-span').dataset.i), 1);
      if (day === PH && !list.length) state.ph = null;
    } else if (act === 'h-times' || act === 'h-off') {
      state.special.push(setHoliday({ spans: act === 'h-off' ? [] : [[600, 840]] }, h, h.fixed || h.easter !== null));
    } else if (act === 'special-del') {
      state.special.splice(state.special.indexOf(exception), 1);
    } else if (act === 'special-add') {
      const d = localNow(point);
      d.setDate(d.getDate() + 1);
      state.special.push({ y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), to: null, easter: null, spans: [], own: true });
    } else if (act === 'ph-off') {
      state.ph = state.ph === 'off' ? null : 'off';
    } else if (act === 'ph-sunday') {
      state.ph = state.days[6].length ? state.days[6].map((x) => [...x]) : 'off';
    } else if (act === 'copy-mo') {
      if (state.mode !== 'week') return;
      for (let d = 1; d <= 4; d += 1) state.days[d] = state.days[0].map((s) => [...s]);
    } else if (act === '24/7' || act === 'gone') {
      state.mode = act;
    } else if (act === 'week') {
      // Aus dem Text: was sich lesen lässt, sonst leer – nie erfundene Zeiten
      if (state.mode === 'raw') {
        const parsed = read(body.querySelector('.oh-raw')?.value ?? '');
        state = parsed.mode === 'week' ? parsed : { mode: 'week', days: Array.from({ length: 7 }, () => []), ph: null, special: [] };
      }
      state.mode = 'week';
    } else if (act === 'raw') {
      const text = write(state);
      state.mode = 'raw';
      body.innerHTML = bodyHtml(state, text);
      update();
      body.querySelector('.oh-raw')?.focus();
      return;
    }
    paint();
    update();
  });
}
