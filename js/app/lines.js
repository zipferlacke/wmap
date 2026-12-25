/**
 * Linie aus der Suche: „Bus 11“, „Göttingen Linie 9“, „Darmstadt Bus H“. Der Vorschlag kommt sofort und ohne Anfrage.
 * Das Antippen sucht die Linien dieses Namens (services/transit.js findLines: im Fahrplan, sonst in OpenStreetMap):
 * Alles steht in der Seitenleiste (app/panel.js):
 *   oben       Umschalter der Richtung, darunter ihre Varianten (Ziele, bei nur einem Ziel die Wege; app/line-variants.js)
 *   darunter   nächste Abfahrten dieser Linie am Halt in der Nähe (wählbar), auch der folgenden Tage; antippen zeigt die Fahrt
 *   unten      alle Halte; auf der Karte der Verlauf der nächsten Fahrt (services/timetable lineCourse)
 */
import * as geocode from '../services/geocode.js';
import { colorOf, findLines, osmLines, lineStopsHtml, parseLineQuery } from '../services/transit.js';
import { departures, lineCourse, lineDepartures, lineSamples, tripCourse } from '../services/timetable/index.js';
import { toast } from '../ui/dialogs.js';
import { distance, esc } from '../core/geo.js';
import { $, afterLayout, fitTo, map, state } from './core.js';
import { feature } from '../services/usage.js';
import { clearCategory } from './category.js';
import { clearPlace } from './place.js';
import { clearReach } from './reach.js';
import { leaveRouteMode } from './route-plan.js';
import { openPanel } from './panel.js';
import { variantsOf } from './line-variants.js';
import { depRow, sourceHtml, transitLine, tripDetailHtml, tripKey } from './stops.js';
import { remember } from './views.js';
import { locale, t } from '../core/i18n.js';

const FIRST = 6;                  // so viele Abfahrten gleich, der Rest über „Weitere Abfahrten“

/*
 * { title, query, where, at, list: Richtungen, active, line: Verlauf, stops: [{ id, name, point }], stop: gewählter Halt,
 *   picked: sein Name, wenn selbst gewählt, all: Abfahrten der Richtung, deps: davon die gezeigten (null: lädt), depError, more,
 *   samples: Beispielfahrten, ways: Varianten { list, keyOf, viaOf }, variant: gewählte (Schlüssel) oder null, example: gezeigt sind
 *   Beispielfahrten, base: Verlauf der ganzen Richtung, trip: { key, line } }
 */
let shown = null;

/** Umschalter der Richtung: zwei nebeneinander, mehr (Varianten, andere Betreiber) untereinander */
function directionsHtml(s) {
  const same = new Set(s.list.map((r) => r.to)).size < s.list.length;
  return `<div class="line-dirs${s.list.length > 2 ? ' many' : ''}" role="group" aria-label="${t('lines.directions')}">${s.list.map((r) => `
    <button type="button" data-line="${esc(r.id)}" aria-pressed="${r.id === s.active}" style="--c:${esc(colorOf(r))}">
      <span class="msr${r.id === s.busy ? ' spin' : ''}">${r.id === s.busy ? 'progress_activity' : 'arrow_forward'}</span>
      <span>${esc(same && r.from ? `${r.from} → ${r.to ?? '…'}` : r.to ?? r.name ?? '…')}</span></button>`).join('')}</div>`;
}

/** Varianten der Richtung: „Alle“ und je Ziel bzw. Weg ein Chip; keine, wenn es nur eine gibt */
function variantsHtml(s) {
  const list = s.ways?.list ?? [];
  if (!list.length) return '';
  const chip = (key, label) => `<button type="button" class="chip" data-variant="${esc(key ?? '')}"${key === null ? ' data-all' : ''} aria-pressed="${key === s.variant}">${esc(label)}</button>`;
  return `<div class="chip-row line-ways" role="group" aria-label="${t('lines.variants')}">${chip(null, t('lines.all'))}${list.map((x) => chip(x.key, x.label)).join('')}</div>`;
}

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** Überschrift für Abfahrten, die nicht heute sind: „Morgen, 25. Dezember“, „Montag, 28. Dezember“ */
function dayTitle(d) {
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const date = d.toLocaleDateString(locale, { day: 'numeric', month: 'long' });
  const name = dayKey(d) === dayKey(next) ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(1, 'day') : d.toLocaleDateString(locale, { weekday: 'long' });
  return `${name[0].toLocaleUpperCase(locale)}${name.slice(1)}, ${date}`;
}

function departuresHtml(s) {
  if (!s.stops.length) return '';
  const head = `<label class="line-stop"><span>${t('lines.departures_from')}</span>
    <select>${s.stops.slice(0, -1).map((x, i) => `<option value="${i}"${x === s.stop ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>`;
  if (s.depError) return `${head}<p class="muted">${t('stops.departures.unavailable', { error: esc(s.depError) })}</p>`;
  if (!s.deps) return `${head}<p class="muted"><span class="msr spin">progress_activity</span> ${t('stops.departures.loading')}</p>`;
  if (!s.deps.length) return `${head}<p class="muted line-none">${t('lines.no_departures')}</p>`;
  let day = dayKey(new Date());
  const note = s.example ? `<p class="muted line-example">${t('lines.example')}</p>` : '';
  const rows = s.deps.slice(0, s.more ? undefined : FIRST).map((x, index) => {
    const own = dayKey(x.time), title = own !== day ? `<li class="dep-day">${esc(dayTitle(x.time))}</li>` : '';
    day = own;
    const open = s.trip?.key === tripKey(x);
    return `${title}${depRow(x, { index, pressed: open, via: s.ways?.viaOf?.(x) })}${open ? `<li>${tripDetailHtml(s.trip.line)}</li>` : ''}`;
  }).join('');
  return `${head}${note}<ul class="dep-list">${rows}</ul>
    ${s.deps.length > FIRST && !s.more ? `<button type="button" class="button transit-more" data-more><span class="msr">expand_more</span> ${t('stops.departures.more')}</button>` : ''}
    <p class="muted dep-source">${sourceHtml(s.deps[0].src, s.deps)}</p>`;
}

let panel = null, box = null;       // offene Leiste und ihr Inhalt
function paint() {
  const s = shown, rel = s.list?.find((r) => r.id === s.active);
  if (!box?.isConnected) return;
  panel.title(s.title, rel?.operator ?? rel?.network ?? s.where);
  $('.lines-list', box).innerHTML = s.list
    ? `${s.list.length ? directionsHtml(s) : ''}${variantsHtml(s)}${departuresHtml(s)}${s.line ? lineStopsHtml(s.line) : ''}`
    : `<p class="muted"><span class="msr spin">progress_activity</span> ${t('lines.searching')}</p>`;
}

/** Leiste öffnen; `restore`: neuer Eintrag im Verlauf */
function openLines(s, restore = null) {
  shown = s;
  box = document.createElement('div');
  box.dataset.view = 'lines';
  box.innerHTML = '<div class="place-transit lines-list"></div>';
  box.addEventListener('click', onClick);
  box.addEventListener('change', onChange);
  panel = openPanel('lines', { root: box, title: s.title, sub: s.where, start: 0.5, restore });
  paint();
}


const plain = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '');

/** Abfahrt dieser Linie in Richtung der Relation: gleiche Nummer, Ziel passt (sonst die erste mit der Nummer) */
function matching(list, rel) {
  const same = list.filter((d) => plain(d.line) === plain(rel.ref) && d.course);
  const to = plain(rel.to);
  return same.find((d) => to && (plain(d.to).includes(to) || to.includes(plain(d.to)))) ?? same[0] ?? null;
}

/** Verlauf auf die Karte → wie transitLine.showCourse, dazu `again()`: noch einmal zeigen */
function drawCourse(key, course, rel) {
  const again = () => transitLine.showCourse(key, { ...course, color: colorOf(rel) });
  return { ...again(), again };
}
/** Dasselbe für eine Relation aus OpenStreetMap */
async function drawRelation(id) {
  const again = () => transitLine.show(id, { feature: 'lines' });
  return { ...await again(), again };
}

/** Verlauf aus dem Fahrplan: nächste Fahrt der Linie ab ihrem ersten Halt (rel.stop) → wie transitLine.show, oder null */
async function fromTimetable(rel) {
  const { stop } = rel;
  if (!stop) return null;
  const { list } = await departures(stop.point, { name: stop.name, limit: 60, feature: 'lines' });
  const dep = matching(list, rel);
  if (!dep) return null;
  const course = await tripCourse(dep, { feature: 'lines' });
  if (course.coords.length < 2 && course.stops.filter((x) => x.point).length < 2) return null;
  return drawCourse(`line:${rel.id}`, course, rel);
}

/** Verlauf einer Linie aus dem Fahrplan; klappt der nicht, die Linie aus OpenStreetMap nehmen (null, wenn sie auch dort fehlt) */
async function timetableLine(rel, s) {
  try {
    const course = await lineCourse(rel.line, { feature: 'lines' });
    return { rel, line: drawCourse(`line:${rel.id}`, course, rel) };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    const list = await osmLines(s.query, s.at, { feature: 'lines' }).catch(() => []);
    if (!list.length) throw err;
    if (shown === s) s.list = list;
    const r = list.find((x) => plain(x.to) && plain(rel.to).includes(plain(x.to))) ?? list[0];
    return { rel: r, line: await drawRelation(r.id) };
  }
}

/** Kennung einer Haltestelle ohne Steig („de:03152:33853::G“ → „de:03152:33853“); andere Anbieter unverändert */
const stationOf = (id) => (/^de:/.test(id) ? id.split(':').slice(0, 3).join(':') : id);

/** Halte der Richtung: alle der Linie, Lage aus dem Verlauf (die nächste Fahrt lässt manche aus) */
function stopsOf(rel, line) {
  const seen = (line?.points ?? line?.stops ?? []).filter((x) => x.name);
  if (!rel?.line?.stops?.length) return seen;
  const at = new Map(seen.map((x) => [stationOf(x.id ?? ''), x.point])), once = new Set();
  const last = rel.line.stops.length - 1;
  // Wendeschleifen nennen Halte zweimal: jeder steht einmal da, der Endhalt am Schluss
  return rel.line.stops.filter((x, i) => i === last || (!once.has(x.id) && x.id !== rel.line.stops[last].id && once.add(x.id)))
    .map((x) => ({ id: x.id, name: x.name, point: at.get(stationOf(x.id)) ?? x.point ?? null }));
}

/** Der Halt für die Abfahrten: selbst gewählt, sonst der nächste zum Standort (bis 3 km), sonst zum gesuchten Ort */
function nearestStop(s) {
  const list = s.stops.slice(0, -1);
  const own = s.picked && list.find((x) => plain(x.name) === plain(s.picked));
  if (own) return own;
  const near = (p) => list.filter((x) => x.point).map((x) => [distance(p, x.point), x]).sort((a, b) => a[0] - b[0])[0];
  const here = state.position && near(state.position);
  return (here && here[0] < 3000 ? here : s.at && near(s.at))?.[1] ?? list[0] ?? null;
}

/** Varianten einer Richtung aus OpenStreetMap: je Relation eine, benannt nach dem Ziel, bei gleichem Ziel nach dem Start */
function relationVariants(rel) {
  const count = new Set(rel.ways.map((w) => w.to)).size, same = count < rel.ways.length;
  const nameOf = (w) => (!same || !w.from ? w.to ?? w.name ?? '…' : count === 1 ? t('lines.from', { place: w.from }) : `${w.from} → ${w.to ?? '…'}`);
  const list = rel.ways.map((w) => ({ key: String(w.id), to: w.to, label: nameOf(w) + (w.via ? ` (${t('lines.via', { places: w.via })})` : '') }));
  return { list: list.length > 1 ? list : [] };
}

/** Eine Variante wählen (null: alle): Liste und Karte zeigen nur noch sie */
async function showVariant(key, s = shown) {
  // Der Verlauf der Richtung lud noch, als eine Variante gewählt wurde
  if (key === null && !s.base) { showDirection(s.active, s); return; }
  const turn = s.turn = {}, rel = s.list.find((r) => r.id === s.active);
  Object.assign(s, { variant: key, busy: null, trip: null, more: false, example: false });
  try {
    if (rel.ways) {
      s.line = key === null ? s.base : s.line;
      loadDepartures(s);
      const line = key === null ? { ...await s.base.again(), again: s.base.again } : await drawRelation(rel.ways.find((w) => String(w.id) === key).id);
      if (shown !== s || s.turn !== turn) return;
      s.line = line;
    } else {
      const fits = (x) => key === null || s.ways.keyOf(x) === key;
      s.deps = (s.all ?? []).filter(fits);
      if (key === null) {
        s.line = s.base;
        s.base.again();
      } else {
        const few = s.deps;
        if (!few.length) s.deps = null;       // lädt
        paint();
        // In den geladenen Abfahrten kommt sie selten vor: gezielt weitersuchen, sonst Beispielfahrten
        if (few.length < FIRST) {
          const more = await lineDepartures(rel.line, s.stop, { fits, feature: 'lines' }).catch((err) => { if (err.name === 'AbortError') throw err; return []; });
          if (shown !== s || s.turn !== turn) return;
          s.deps = more.length > few.length ? more : few;
          if (!s.deps.length) {
            const list = (s.samples ?? []).filter(fits), day = list[0] && dayKey(list[0].time);
            Object.assign(s, { deps: list.filter((x) => dayKey(x.time) === day), example: true });
          }
          paint();
        }
        const dep = s.deps.find((x) => !x.cancelled) ?? s.deps[0];
        const course = dep && await tripCourse(dep, { feature: 'lines' });
        if (!course || shown !== s || s.turn !== turn) return;
        s.line = drawCourse(`line:${rel.id}|${key}`, { ...course, index: -1 }, rel);
      }
    }
    paint();
    if (s.line?.bounds) afterLayout(() => { if (shown === s && s.turn === turn) fitTo(s.line.bounds.flat(), 16); });
  } catch (err) {
    if (err.name !== 'AbortError' && shown === s && s.turn === turn) toast(t('lines.toast.unavailable', { error: err.message }));
  }
}

/** Abfahrten der gewählten Richtung am gewählten Halt laden */
async function loadDepartures(s) {
  const turn = s.depTurn = {}, rel = s.list.find((r) => r.id === s.active), { stop } = s;
  Object.assign(s, { all: null, deps: null, samples: null, depError: null, more: false, trip: null, example: false });
  if (rel?.ways) s.ways = relationVariants(rel);
  if (shown === s) paint();
  if (!stop) return;
  let deps = [], error = null;
  const samples = rel?.line ? lineSamples(rel.line, stop, { feature: 'lines' }).catch(() => []) : null;
  try {
    if (rel?.line) deps = await lineDepartures(rel.line, stop, { feature: 'lines' });
    else if (stop.point) {
      // Aus OpenStreetMap: Abfahrten der Haltestelle, davon diese Linie in diese Richtung
      const { list } = await departures(stop.point, { name: stop.name, limit: 100, feature: 'lines' });
      const ends = (rel?.ways ?? [rel]).filter((w) => w?.to && (!s.variant || String(w.id) === s.variant)).map((w) => plain(w.to));
      deps = list.filter((d) => plain(d.line) === plain(rel?.ref) && d.to && ends.some((to) => plain(d.to).includes(to) || to.includes(plain(d.to))));
    }
  } catch (err) { error = err.message; }
  if (s.depTurn !== turn) return;
  Object.assign(s, { all: deps, deps, depError: error });
  if (!samples) { if (shown === s) paint(); return; }
  s.ways = variantsOf(deps);
  if (shown === s && !s.variant) paint();
  s.samples = await samples;
  if (s.depTurn !== turn) return;
  s.ways = variantsOf([...deps, ...s.samples]);
  // Nach dem Wechsel des Halts bleibt die Variante, wenn sie auch dort abfährt
  if (s.variant !== null && !s.ways.list.some((x) => x.key === s.variant)) { showVariant(null, s); return; }
  if (s.variant !== null) { showVariant(s.variant, s); return; }
  if (shown === s) paint();
}

/** Eine Richtung zeigen: Verlauf und Abfahrten laden zugleich, wenn ein Halt in der Nähe schon bekannt ist */
async function showDirection(id, s = shown) {
  const turn = s.turn = {};
  let rel = s.list?.find((r) => r.id === id);
  Object.assign(s, { active: id, busy: id, line: null, stops: stopsOf(rel, null), trip: null, base: null, ways: null, variant: null, example: false });
  s.stop = s.stops.some((x) => x.point) ? nearestStop(s) : null;
  if (s.stop) {
    loadDepartures(s);
    // Die Karte ist schon in der Gegend der Linie, bevor ihr Verlauf da ist
    const pts = s.stops.map((x) => x.point).filter(Boolean);
    if (!s.line && pts.length > 1) afterLayout(() => { if (shown === s && s.turn === turn && !s.line) fitTo(boundsOf(pts), 15); });
  } else {
    s.deps = null;
    paint();
  }
  try {
    let line = null;
    if (rel?.line) ({ rel, line } = await timetableLine(rel, s));
    line ??= (rel && await fromTimetable(rel).catch((err) => { if (err.name === 'AbortError') throw err; return null; }))
      ?? await drawRelation(id);
    if (shown !== s || s.turn !== turn) return;
    const before = s.stop;
    Object.assign(s, { active: rel?.id ?? id, line, base: line, busy: null });
    s.stops = stopsOf(rel, line);
    s.stop = nearestStop(s);
    if (line.bounds) afterLayout(() => fitTo(line.bounds.flat(), 16));
    if (before && s.active === id && s.stop?.id === before.id) paint(); else await loadDepartures(s);
  } catch (err) {
    if (s.turn !== turn) return;
    s.busy = null;
    if (shown === s) paint();
    if (err.name !== 'AbortError') toast(t('lines.toast.unavailable', { error: err.message }));
  }
}

const boundsOf = (pts) => { const x = pts.map((p) => p[0]), y = pts.map((p) => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };

/** Ort zur Linie: Eine Stadt dieses Namens geht vor, sonst der gleichnamige Ort in der Nähe, sonst der erste Treffer */
async function placeOf(name, center) {
  // Mit Standort nennt Photon zu „Wien“ nur Ähnliches aus der Nähe – darum auch ohne fragen
  const got = await Promise.allSettled([geocode.search(name, { center, limit: 6 }), geocode.search(name, { limit: 3 })]);
  const list = got.flatMap((x) => x.value ?? []);
  if (!list.length && got[0].reason) throw got[0].reason;
  const same = list.filter((f) => plain(f.properties.name) === plain(name));
  return ['city', 'town'].map((kind) => same.find((f) => f.properties.osm_key === 'place' && f.properties.osm_value === kind)).find(Boolean) ?? same[0] ?? list[0];
}

/** Liegt der gesuchte Ort nicht im Bild, springt die Karte gleich dorthin – die Linie kommt danach */
function goNear([lon, lat]) {
  if (map.getBounds().contains([lon, lat])) return;
  const dy = 0.045, dx = dy / Math.cos(lat * Math.PI / 180);
  afterLayout(() => fitTo([lon - dx, lat - dy, lon + dx, lat + dy], 13));
}

/** Eine Abfahrt antippen: diese Fahrt auf der Karte, darunter wann sie wo ist; noch einmal: zurück zur Linie */
async function showTrip(x, row) {
  const s = shown, key = tripKey(x);
  if (s.trip?.key === key) { s.trip = null; paint(); s.line?.again(); return; }
  row.classList.add('loading');
  try {
    const course = await tripCourse(x, { feature: 'lines' });
    if (shown !== s || !s.deps?.includes(x)) return;
    const line = transitLine.showCourse(key, { ...course, color: colorOf(s.list.find((r) => r.id === s.active) ?? {}) });
    s.trip = { key, line };
    paint();
    if (line.bounds) afterLayout(() => fitTo(line.bounds.flat(), 16));
  } catch (err) {
    row.classList.remove('loading');
    if (err.name !== 'AbortError') toast(t('stops.departures.trip_unavailable', { line: x.line }));
  }
}

async function showLines(query, center) {
  leaveRouteMode();
  clearPlace();
  clearCategory();
  clearReach();
  const s = { title: query.label, query, at: null, where: query.place ? t('map.in_place', { place: query.place }) : t('map.around_here'), list: null, active: null, busy: null, line: null, stops: [], stop: null, picked: null, deps: null, all: null, samples: null, ways: null, variant: null, example: false, base: null, depError: null, more: false, trip: null };
  feature('lines');
  openLines(s, () => { openLines(s); if (s.active) showDirection(s.active, s); });
  try {
    let at = center();
    if (query.place) {
      const f = await placeOf(query.place, at);
      if (!f) { s.list = []; toast(t('search.toast.not_found', { text: query.place })); paint(); return; }
      at = f.geometry.coordinates;
      if (shown !== s) return;
      goNear(at);
    }
    s.at = at;
    const list = await findLines(query, at, { feature: 'lines' });
    if (shown !== s) return;
    s.list = list;
    paint();
    if (!list.length) {
      $('.lines-list', box).innerHTML = `<p class="muted">${t('lines.none', { ref: query.ref, where: query.place ? t('map.in_place', { place: query.place }) : t('map.around_here') })}</p>`;
      return;
    }
    await showDirection(list[0].id, s);
  } catch (err) {
    if (err.name === 'AbortError' || shown !== s) return;
    s.list = [];
    paint();
    $('.lines-list', box).innerHTML = `<p class="muted">${t('lines.unavailable', { error: err.message })}</p>`;
  }
}

function onClick(e) {
  if (!shown) return;
  if (e.target.closest('[data-more]')) { shown.more = true; paint(); return; }
  const dep = e.target.closest('[data-dep]');
  if (dep) { showTrip(shown.deps[Number(dep.dataset.dep)], dep); return; }
  const way = e.target.closest('[data-variant]');
  if (way) {
    const key = 'all' in way.dataset ? null : way.dataset.variant;
    if (key !== shown.variant) showVariant(key);
    return;
  }
  const b = e.target.closest('[data-line]');
  const id = b && shown.list?.find((r) => String(r.id) === b.dataset.line)?.id;
  if (!b || (shown.active === id && !shown.busy) || shown.busy === id) return;
  showDirection(id);
}

function onChange(e) {
  if (!shown || !e.target.closest('.line-stop')) return;
  shown.stop = shown.stops[Number(e.target.value)];
  shown.picked = shown.stop.name;
  loadDepartures(shown);
}

/** Vorschlag für die Suche – oder null, wenn der Text keine Linie meint */
export function lineItem(text, center) {
  const query = parseLineQuery(text);
  if (!query) return null;
  return {
    icon: 'directions_bus', color: '#e03131', title: query.label, type: t('lines.item.type'),
    subtitle: query.place ? t('lines.item.in_place', { place: query.place }) : t('lines.item.around_here'),
    run: () => showLines(query, center),
  };
}
