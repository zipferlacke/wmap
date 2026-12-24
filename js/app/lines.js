/**
 * Linie aus der Suche: „Bus 11“, „Göttingen Linie 9“, „Darmstadt Bus H“. Der Vorschlag kommt sofort und ohne Anfrage.
 * Das Antippen sucht die Linien dieses Namens (services/transit.js findLines: im Fahrplan, sonst in OpenStreetMap):
 * Alles steht in der Seitenleiste (app/panel.js):
 *   oben       Umschalter der Richtung
 *   darunter   nächste Abfahrten dieser Linie am Halt in der Nähe (wählbar), auch der folgenden Tage; antippen zeigt die Fahrt
 *   unten      alle Halte; auf der Karte der Verlauf der nächsten Fahrt (services/timetable lineCourse)
 */
import * as geocode from '../services/geocode.js';
import { colorOf, findLines, osmLines, lineStopsHtml, parseLineQuery } from '../services/transit.js';
import { departures, lineCourse, lineDepartures, tripCourse } from '../services/timetable/index.js';
import { toast } from '../ui/dialogs.js';
import { distance, esc } from '../core/geo.js';
import { $, afterLayout, fitTo, map, state } from './core.js';
import { feature } from '../services/usage.js';
import { clearCategory } from './category.js';
import { clearPlace } from './place.js';
import { clearReach } from './reach.js';
import { leaveRouteMode } from './route-plan.js';
import { openPanel } from './panel.js';
import { depRow, sourceHtml, transitLine, tripDetailHtml, tripKey } from './stops.js';
import { remember } from './views.js';
import { locale, t } from '../core/i18n.js';

const FIRST = 6;                  // so viele Abfahrten gleich, der Rest über „Weitere Abfahrten“

/*
 * { title, query, where, at, list: Richtungen, active, line: Verlauf, stops: [{ id, name, point }], stop: gewählter Halt,
 *   picked: sein Name, wenn selbst gewählt, deps: Abfahrten (null: lädt), depError, more, trip: { key, line } }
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
  const rows = s.deps.slice(0, s.more ? undefined : FIRST).map((x, index) => {
    const own = dayKey(x.time), title = own !== day ? `<li class="dep-day">${esc(dayTitle(x.time))}</li>` : '';
    day = own;
    const open = s.trip?.key === tripKey(x);
    return `${title}${depRow(x, { index, pressed: open })}${open ? `<li>${tripDetailHtml(s.trip.line)}</li>` : ''}`;
  }).join('');
  return `${head}<ul class="dep-list">${rows}</ul>
    ${s.deps.length > FIRST && !s.more ? `<button type="button" class="button transit-more" data-more><span class="msr">expand_more</span> ${t('stops.departures.more')}</button>` : ''}
    <p class="muted dep-source">${sourceHtml(s.deps[0].src, s.deps)}</p>`;
}

let panel = null, box = null;       // offene Leiste und ihr Inhalt
function paint() {
  const s = shown, rel = s.list?.find((r) => r.id === s.active);
  if (!box?.isConnected) return;
  panel.title(s.title, rel?.operator ?? rel?.network ?? s.where);
  $('.lines-list', box).innerHTML = s.list
    ? `${s.list.length ? directionsHtml(s) : ''}${departuresHtml(s)}${s.line ? lineStopsHtml(s.line) : ''}`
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

/** Verlauf aus dem Fahrplan: nächste Fahrt der Linie ab ihrem ersten Halt (rel.stop) → wie transitLine.show, oder null */
async function fromTimetable(rel) {
  const { stop } = rel;
  if (!stop) return null;
  const { list } = await departures(stop.point, { name: stop.name, limit: 60, feature: 'lines' });
  const dep = matching(list, rel);
  if (!dep) return null;
  const course = await tripCourse(dep, { feature: 'lines' });
  if (course.coords.length < 2 && course.stops.filter((x) => x.point).length < 2) return null;
  return transitLine.showCourse(`line:${rel.id}`, { ...course, color: colorOf(rel) });
}

/** Verlauf einer Linie aus dem Fahrplan; klappt der nicht, die Linie aus OpenStreetMap nehmen (null, wenn sie auch dort fehlt) */
async function timetableLine(rel, s) {
  try {
    const course = await lineCourse(rel.line, { feature: 'lines' });
    return { rel, line: transitLine.showCourse(`line:${rel.id}`, { ...course, color: colorOf(rel) }) };
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    const list = await osmLines(s.query, s.at, { feature: 'lines' }).catch(() => []);
    if (!list.length) throw err;
    if (shown === s) s.list = list;
    const r = list.find((x) => plain(x.to) && plain(rel.to).includes(plain(x.to))) ?? list[0];
    return { rel: r, line: await transitLine.show(r.id, { feature: 'lines' }) };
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

/** Abfahrten der gewählten Richtung am gewählten Halt laden */
async function loadDepartures(s) {
  const turn = s.depTurn = {}, rel = s.list.find((r) => r.id === s.active), { stop } = s;
  Object.assign(s, { deps: null, depError: null, more: false, trip: null });
  if (shown === s) paint();
  if (!stop) return;
  let deps = [], error = null;
  try {
    if (rel?.line) deps = await lineDepartures(rel.line, stop, { feature: 'lines' });
    else if (stop.point) {
      // Aus OpenStreetMap: Abfahrten der Haltestelle, davon diese Linie in diese Richtung
      const { list } = await departures(stop.point, { name: stop.name, limit: 100, feature: 'lines' });
      const to = plain(rel?.to);
      deps = list.filter((d) => plain(d.line) === plain(rel?.ref) && to && d.to && (plain(d.to).includes(to) || to.includes(plain(d.to))));
    }
  } catch (err) { error = err.message; }
  if (s.depTurn !== turn) return;
  Object.assign(s, { deps, depError: error });
  if (shown === s) paint();
}

/** Eine Richtung zeigen: Verlauf und Abfahrten laden zugleich, wenn ein Halt in der Nähe schon bekannt ist */
async function showDirection(id, s = shown) {
  const turn = s.turn = {};
  let rel = s.list?.find((r) => r.id === id);
  Object.assign(s, { active: id, busy: id, line: null, stops: stopsOf(rel, null), trip: null });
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
      ?? await transitLine.show(id, { feature: 'lines' });
    if (shown !== s || s.turn !== turn) return;
    const before = s.stop;
    Object.assign(s, { active: rel?.id ?? id, line, busy: null });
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
  if (s.trip?.key === key) { s.trip = null; paint(); return; }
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
  const s = { title: query.label, query, at: null, where: query.place ? t('map.in_place', { place: query.place }) : t('map.around_here'), list: null, active: null, busy: null, line: null, stops: [], stop: null, picked: null, deps: null, depError: null, more: false, trip: null };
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
