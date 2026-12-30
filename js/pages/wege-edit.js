/**
 * Aufgezeichneten Weg nachbearbeiten (Meine Touren → Weg → „Zuschneiden“). Drei Reiter, die am selben Arbeitsstand
 * arbeiten:
 *
 *   Enden       Anfang und Ende abschneiden
 *   Mitte       ein Stück (oder mehrere) herausschneiden
 *   Ausreißer   Punkte, die das GPS daneben gesetzt hat – WMap schlägt welche vor, eigene tippt man auf der Karte an
 *
 * Eine Stelle ist immer ein GPS-Punkt: am Griff ziehen, mit ‹ › genau einen Punkt weiter, oder den Wert antippen und
 * Strecke, Zeit, Uhrzeit oder Punkt eintragen. Kilometer und Zeiten meinen dabei die Tour, wie sie ist, nicht das
 * Ergebnis. „Deine Änderungen“ zählt alles auf; gespeichert wird erst mit „Übernehmen“ (data/track-edit.js).
 *
 *   openEdit({ tk, all, heights, map, box, padding, onDone(result), onCancel() })  → { close(), leave() }
 *     result: { track, extra: [Weg], joined: [Weg] } · leave(): zurück – fragt nach, wenn etwas geändert ist
 */
import { pointsOf, findOutliers, joinPoints, partsOf, sum, applyEdit, MIN_M } from '../data/track-edit.js';
import { tracks, trackEnd } from '../data/tracks.js';
import { ask, toast } from '../ui/dialogs.js';
import { bbox, clockFormat, distance, esc, fmtDistance, fmtDuration, fmtSpan } from '../core/geo.js';
import { imperial, M_PER_FOOT, M_PER_MILE } from '../core/units.js';
import { locale, t } from '../core/i18n.js';
import { firstLabelLayer } from '../map/map.js';

const W = 600, H = 120;
const NEAR_MS = 24 * 3600e3;
const GONE = '#868e96', START = '#2f9e44', END = '#e03131', HOLE = '#e8590c', KEEP = '#1a73e8';   // nicht die Farbe der Tour: Rot heißt hier „fällt weg“
const TABS = ['ends', 'mid', 'out'];
const SRC = 'weg-edit', PTS = 'weg-edit-points';
const POINT_ZOOM = 17;

export function openEdit({ tk, all, heights, map, box, padding, onDone, onCancel }) {
  let pts = pointsOf(tk);
  if (!pts) { toast(t('wege.edit.no_times')); onCancel(); return null; }

  /* ── Arbeitsstand: alles Nummern in `pts` ────────────────────────────── */

  let from = 0, to = pts.length - 1;
  let holes = [], hole = -1;                 // [{ a, b }], das gerade bearbeitete
  let found = findOutliers(pts, tk.profile).map((o) => ({ ...o, on: o.sure }));
  let hand = [];                             // selbst entfernte Punkte, der letzte hinten
  let joined = [];                           // [{ track, points }]
  let tab = 'ends', active = null, touched = false, busy = false;
  let km, sec;                               // je Punkt: Strecke (m) und Zeit (s) ab Start, ohne schon vorhandene Lücken
  const lastI = () => pts.length - 1;

  function measure() {
    km = new Float64Array(pts.length);
    sec = new Float64Array(pts.length);
    for (let i = 1; i < pts.length; i += 1) {
      const gap = pts[i][6];
      km[i] = km[i - 1] + (gap ? 0 : distance(pts[i - 1], pts[i]));
      sec[i] = sec[i - 1] + (gap ? 0 : (pts[i][2] - pts[i - 1][2]) / 1000);
    }
  }
  measure();

  const outliers = () => found.filter((o) => o.on);
  const removed = () => new Set([...hand, ...outliers().flatMap((o) => Array.from({ length: o.to - o.from + 1 }, (_, k) => o.from + k))]);
  const plan = () => ({ from, to, holes: holes.map(({ a, b }) => [a, b]), removed: removed() });
  const changed = () => from > 0 || to < lastI() || holes.length > 0 || removed().size > 0 || joined.length > 0;

  /** Punkte ausgetauscht (angehängt, wieder abgehängt): alle Nummern mitnehmen */
  function swap(next) {
    const place = new Map(next.map((p, i) => [p, i])), old = pts;
    const wasStart = from === 0, wasEnd = to === lastI();
    const at = (i) => { for (let k = 0; k < old.length; k += 1) { const n = place.get(old[i + k]) ?? place.get(old[i - k]); if (n !== undefined) return n; } return 0; };
    from = at(from);
    to = at(to);
    holes = holes.map(({ a, b }) => ({ a: at(a), b: at(b) })).filter(({ a, b }) => b > a);
    const run = (o) => place.has(old[o.from]) && place.has(old[o.to]);
    found = found.filter(run).map((o) => ({ ...o, from: at(o.from), to: at(o.to) }));
    hand = hand.filter((i) => place.has(old[i])).map(at);
    pts = next;
    if (wasStart) from = 0;
    if (wasEnd) to = lastI();
    hole = holes.length - 1;
    active = null;
    measure();
  }

  /* ── Zahlen und Stellen ──────────────────────────────────────────────── */

  const UNIT = () => (imperial() ? M_PER_MILE : 1000);
  const unit = () => t(`common.units.${imperial() ? 'mi' : 'km'}`);
  const num2 = (v) => v.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dist = (m) => `${num2(m / UNIT())} ${unit()}`;
  const span = (s) => `${fmtSpan(s)} ${t(`common.units.${s >= 3600 ? 'h' : 'min'}`)}`;
  const nr = (i) => (i + 1).toLocaleString(locale);
  const time = (ms, opts = {}) => new Date(ms).toLocaleTimeString(locale, { ...clockFormat(), ...opts });
  /** Punkt, dessen Wert in der steigenden Reihe am nächsten liegt */
  function nearest(list, v) {
    let lo = 0, hi = list.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (list[mid] < v) lo = mid; else hi = mid; }
    return Math.abs(list[hi] - v) < Math.abs(list[lo] - v) ? hi : lo;
  }

  const SPOTS = {
    from: { name: 'from', color: START, get: () => from, set: (i) => { from = Math.min(Math.max(0, i), to - 1); } },
    to: { name: 'to', color: END, get: () => to, set: (i) => { to = Math.max(Math.min(lastI(), i), from + 1); } },
    a: { name: 'hole_from', color: HOLE, get: () => holes[hole].a, set: (i) => { holes[hole].a = Math.min(Math.max(0, i), holes[hole].b - 1); } },
    b: { name: 'hole_to', color: HOLE, get: () => holes[hole].b, set: (i) => { holes[hole].b = Math.max(Math.min(lastI(), i), holes[hole].a + 1); } },
  };
  const spots = () => (tab === 'ends' ? ['from', 'to'] : tab === 'mid' && holes[hole] ? ['a', 'b'] : []);

  /* ── Verlauf ─────────────────────────────────────────────────────────── */

  const x = (i) => (sec[i] / Math.max(1, sec[lastI()])) * 100;
  /** Höhe (für den ursprünglichen Weg bekannt), sonst Tempo – über die Zeit */
  function curve() {
    const e = !joined.length && heights?.elevation?.length > 2 ? heights.elevation : null;
    let vals;
    if (e) {
      const k = (e.at(-1)[0] * 1000) / (km[lastI()] || 1);
      let j = 0;
      vals = pts.map((_, i) => { while (j < e.length - 1 && e[j][0] * 1000 < km[i] * k) j += 1; return e[j][1]; });
    } else {
      const v = pts.map((_, i) => (i ? Math.min(60, (km[i] - km[i - 1]) / Math.max(1, sec[i] - sec[i - 1])) : 0));
      vals = v.map((_, i) => { const w = v.slice(Math.max(0, i - 2), i + 3); return w.reduce((a, b) => a + b, 0) / w.length; });
    }
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const step = Math.max(1, Math.floor(pts.length / 800));
    return vals.map((v, i) => [x(i) / 100 * W, H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 26)]).filter((_, i) => i % step === 0 || i === lastI());
  }

  /* ── Aufbau ──────────────────────────────────────────────────────────── */

  const $ = (s) => box.querySelector(s);
  function paint() {
    box.innerHTML = `<div class="weg-edit">
      <div class="edit-tabs" role="tablist">${TABS.map((k) => `
        <button type="button" role="tab" data-edit-tab="${k}">${t(`wege.edit.tabs.${k}`)} <b hidden></b></button>`).join('')}</div>
      <div class="edit-chart">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          <defs><clipPath id="edit-keep"></clipPath></defs>
          <path class="cut"></path><path class="keep" clip-path="url(#edit-keep)"></path>
        </svg>
        <div class="edit-grips"></div>
      </div>
      <div class="edit-tab"></div>
      <section class="edit-changes" hidden></section>
      <div class="edit-join">
        <button type="button" class="chip" data-edit="join"><span class="msr">add_link</span> ${t('wege.edit.join')}</button>
        <small>${t('wege.edit.join_hint')}</small>
      </div>
      <div class="edit-go">
        <p><strong></strong><small></small></p>
        <button type="button" class="button" data-edit="cancel">${t('common.cancel')}</button>
        <button type="button" class="button primary" data-edit="apply">${t('wege.edit.apply')}</button>
      </div></div>`;
    drawCurve();
    paintTab();
  }
  function drawCurve() {
    const d = `M0 ${H}${curve().map(([px, y]) => `L${px.toFixed(1)} ${y.toFixed(1)}`).join('')}L${W} ${H}Z`;
    box.querySelectorAll('.edit-chart path').forEach((p) => p.setAttribute('d', d));
  }

  function paintTab() {
    box.querySelectorAll('[data-edit-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.editTab === tab)));
    closePopup();
    const row = (k) => `<div class="edit-row" data-spot="${k}" style="--c:${SPOTS[k].color}">
        <span class="edit-name">${t(`wege.edit.${SPOTS[k].name}`)}</span>
        <button type="button" class="edit-step" data-step="-1" aria-label="${t('wege.edit.step_back')}"><span class="msr">chevron_left</span></button>
        <button type="button" class="edit-value" data-edit="value"><strong></strong><small></small></button>
        <button type="button" class="edit-step" data-step="1" aria-label="${t('wege.edit.step_on')}"><span class="msr">chevron_right</span></button>
      </div>`;
    const hint = `<p class="muted edit-hint">${t('wege.edit.step_hint')}</p>`;
    $('.edit-tab').innerHTML = tab === 'ends' ? `${spots().map(row).join('')}${hint}`
      : tab === 'mid' ? `${holes[hole] ? `${spots().map(row).join('')}${hint}` : `<p class="muted edit-hint">${t('wege.edit.mid_hint')}</p>`}
        <button type="button" class="edit-link" data-edit="hole"><span class="msr">add</span> ${holes.length ? t('wege.edit.hole_more') : t('wege.edit.hole_first')}</button>`
        : outHtml();
    $('.edit-grips').innerHTML = spots().map((k) => `<button type="button" class="edit-grip" data-grip="${k}" role="slider" style="--c:${SPOTS[k].color}"
      aria-label="${t(`wege.edit.${SPOTS[k].name}`)}" aria-valuemin="1"></button>`).join('')
      + ['from', 'to', ...holes.flatMap((_, i) => [`a${i}`, `b${i}`])].map((k) => `<i data-line="${k}"></i>`).join('') + '<span class="edit-dots"></span>';
    update();
  }

  function outHtml() {
    const row = (o, i) => `<div class="edit-out ${o.on ? 'on' : ''}">
        <label><input type="checkbox" data-out="${i}" ${o.on ? 'checked' : ''}>
          <span><strong>${t('wege.edit.out.at', { v: dist(km[o.from]) })}</strong>
          <small>${o.sure ? t('wege.edit.out.sure', { m: fmtDistance(o.off), s: Math.round(o.dt) }) : t('wege.edit.out.unsure', { m: fmtDistance(o.off) })}</small></span></label>
        <button type="button" class="edit-show" data-show="${i}" title="${t('wege.edit.out.show')}"><span class="msr">my_location</span></button></div>`;
    return `<h3>${found.length ? t('wege.edit.out.found', { n: found.length }) : t('wege.edit.out.none')}</h3>
      ${found.length ? `<p class="muted edit-hint">${t('wege.edit.out.hint')}</p>${found.map(row).join('')}
        <p class="edit-key"><i style="--c:${END}"></i> ${t('wege.edit.out.gone')} <i style="--c:${START}"></i> ${t('wege.edit.out.after')}</p>` : ''}
      <h3>${t('wege.edit.out.own')}</h3>
      <p class="muted edit-hint">${t('wege.edit.out.own_hint')}</p>
      ${hand.length ? `<button type="button" class="edit-link" data-edit="unhand"><span class="msr">undo</span> ${t('wege.edit.out.own_undo', { n: hand.length })}</button>` : ''}`;
  }

  /* ── Nach jeder Änderung ─────────────────────────────────────────────── */

  function update() {
    // Zeilen und Griffe
    for (const k of spots()) {
      const i = SPOTS[k].get(), r = $(`[data-spot="${k}"]`), g = $(`[data-grip="${k}"]`);
      r.classList.toggle('active', active === k);
      r.querySelector('.edit-value').innerHTML = `<strong>${dist(km[i])} <span class="msr">edit</span></strong><small>${span(sec[i])} · ${t('wege.edit.point', { n: nr(i) })}</small>`;
      r.querySelector('[data-step="-1"]').disabled = i <= (k === 'to' ? from + 1 : k === 'b' ? holes[hole].a + 1 : 0);
      r.querySelector('[data-step="1"]').disabled = i >= (k === 'from' ? to - 1 : k === 'a' ? holes[hole].b - 1 : lastI());
      g.style.left = `${x(i)}%`;
      g.setAttribute('aria-valuemax', String(pts.length));
      g.setAttribute('aria-valuenow', String(i + 1));
      g.setAttribute('aria-valuetext', `${dist(km[i])}, ${span(sec[i])}`);
    }
    const line = (k, i, c, on) => { const el = $(`[data-line="${k}"]`); if (el) { el.style.cssText = `left:${x(i)}%; --c:${c}`; el.hidden = !on; } };
    line('from', from, START, from > 0 && tab !== 'ends');
    line('to', to, END, to < lastI() && tab !== 'ends');
    holes.forEach(({ a, b }, n) => { const on = !(tab === 'mid' && n === hole); line(`a${n}`, a, HOLE, on); line(`b${n}`, b, HOLE, on); });
    const gone = removed();
    $('.edit-dots').innerHTML = [...gone].slice(0, 200).map((i) => `<i style="left:${x(i)}%"></i>`).join('');
    // Was bleibt, farbig
    const keep = [];
    let a = from;
    for (const h of holes.slice().sort((p, q) => p.a - q.a)) { if (h.b <= a || h.a >= to) continue; if (h.a > a) keep.push([a, h.a]); a = Math.max(a, h.b); }
    if (a < to) keep.push([a, to]);
    $('#edit-keep').innerHTML = keep.map(([p, q]) => `<rect y="0" height="${H}" x="${x(p) / 100 * W}" width="${Math.max(0, (x(q) - x(p)) / 100 * W)}"></rect>`).join('');
    // Zahl an den Reitern
    const n = { ends: (from > 0) + (to < lastI()), mid: holes.length, out: outliers().length + hand.length };
    for (const k of TABS) { const b = $(`[data-edit-tab="${k}"] b`); b.textContent = n[k]; b.hidden = !n[k]; }
    paintChanges();
    // Fußzeile
    const now = sum(partsOf(pts, plan())), was = sum(partsOf(pts, {}));
    const some = changed();
    $('.edit-go strong').textContent = `${fmtDistance(now.length)} · ${fmtDuration(now.time)}`;
    $('.edit-go small').textContent = some ? t('wege.edit.instead', { v: `${fmtDistance(was.length)} · ${fmtDuration(was.time)}` }) : t('wege.edit.unchanged');
    $('[data-edit="apply"]').disabled = busy || !some || now.length < MIN_M;
    paintMap(gone);
  }

  function paintChanges() {
    const rows = [];
    if (from > 0) rows.push(['from', START, t('wege.edit.changes.from', { v: dist(km[from]) }), '']);
    holes.forEach((h, i) => rows.push([`hole:${i}`, HOLE, t('wege.edit.changes.hole', { a: num2(km[h.a] / UNIT()), b: dist(km[h.b]) }), `−${fmtDistance(km[h.b] - km[h.a])}`]));
    const on = outliers();
    if (on.length > 4) rows.push(['outs', END, t('wege.edit.changes.outs', { n: on.length }), '']);
    else for (const o of on) rows.push([`out:${found.indexOf(o)}`, END, t('wege.edit.changes.out', { v: dist(km[o.from]) }), '']);
    if (hand.length > 4) rows.push(['hands', END, t('wege.edit.changes.hands', { n: hand.length }), '']);
    else for (const i of hand) rows.push([`hand:${i}`, END, t('wege.edit.changes.hand', { v: dist(km[i]) }), '']);
    if (to < lastI()) rows.push(['to', END, t('wege.edit.changes.to', { v: dist(km[to]) }), '']);
    joined.forEach((j, i) => rows.push([`join:${i}`, '#1a73e8', t('wege.edit.changes.join', { name: j.track.name || t('wege.default_way') }), `+${fmtDistance(j.track.length)}`]));
    const s = $('.edit-changes');
    s.hidden = !rows.length;
    s.innerHTML = `<h3>${t('wege.edit.changes.title')} <small>(${rows.length})</small></h3>${rows.map(([k, c, text, more]) => `
      <div class="edit-change" style="--c:${c}"><button type="button" class="edit-goto" data-goto="${k}"><i></i>${esc(text)} <small>${esc(more)}</small></button>
        <button type="button" class="edit-undo" data-undo="${k}" title="${t('wege.edit.undo')}"><span class="msr">undo</span></button></div>`).join('')}`;
  }

  /* ── Karte ───────────────────────────────────────────────────────────── */

  let label = null, popup = null;
  const at = (i) => [pts[i][0], pts[i][1]];
  function paintMap(gone = removed()) {
    const f = (coordinates, kind) => (coordinates.length > 1 ? [{ type: 'Feature', properties: { kind }, geometry: { type: 'LineString', coordinates } }] : []);
    const slice = (a, b) => pts.slice(a, b + 1).map((p) => [p[0], p[1]]);
    // Was bleibt – je Stück bis zur nächsten Lücke
    const keep = partsOf(pts, plan()).flatMap((part) => {
      const runs = [[]];
      for (const p of part) { if (p[6]) runs.push([]); runs.at(-1).push([p[0], p[1]]); }
      return runs.flatMap((run) => f(run, 'keep'));
    });
    const jumps = [...outliers().map((o) => [o.from, o.to]), ...hand.map((i) => [i, i])].filter(([a, b]) => a > 0 && b < lastI());
    const spot = (i, kind, color) => ({ type: 'Feature', properties: { kind, color }, geometry: { type: 'Point', coordinates: at(i) } });
    const data = { type: 'FeatureCollection', features: [
      ...f(slice(0, from), 'cut'), ...f(slice(to, lastI()), 'cut'), ...holes.flatMap(({ a, b }) => f(slice(a, b), 'cut')), ...keep,
      ...jumps.flatMap(([a, b]) => [...f(slice(a - 1, b + 1), 'gone'), ...f([at(a - 1), at(b + 1)], 'link')]),
      ...[...gone].map((i) => spot(i, 'out', END)), ...(tab === 'out' ? found.filter((o) => !o.on).map((o) => spot(o.from, 'maybe', END)) : []),
      ...holes.flatMap(({ a, b }) => [spot(a, 'end', HOLE), spot(b, 'end', HOLE)]), spot(from, 'end', START), spot(to, 'end', END),
    ] };
    if (map.getSource(SRC)) { map.getSource(SRC).setData(data); return; }
    map.addSource(SRC, { type: 'geojson', data });
    map.addSource(PTS, { type: 'geojson', data: pointData() });
    const layout = { 'line-cap': 'round', 'line-join': 'round' }, is = (...k) => ['in', ['get', 'kind'], ['literal', k]];
    const line = (id, filter, paint) => map.addLayer({ id: `${SRC}-${id}`, type: 'line', source: SRC, filter, layout, paint }, firstLabelLayer(map));
    const circle = (id, filter, paint) => map.addLayer({ id: `${SRC}-${id}`, type: 'circle', source: SRC, filter, paint });
    line('casing', is('keep', 'cut'), { 'line-color': '#fff', 'line-width': 9 });
    line('cut', is('cut'), { 'line-color': GONE, 'line-width': 4, 'line-dasharray': [0.2, 1.8] });
    line('keep', is('keep'), { 'line-color': KEEP, 'line-width': 5 });
    line('gone', is('gone'), { 'line-color': END, 'line-width': 3, 'line-dasharray': [0.2, 1.8] });
    line('link', is('link'), { 'line-color': START, 'line-width': 4, 'line-dasharray': [1, 1.6] });
    // Einzelne GPS-Punkte erst, wenn sie auseinanderliegen
    map.addLayer({ id: `${SRC}-points`, type: 'circle', source: PTS, minzoom: 15, paint: { 'circle-radius': 4, 'circle-color': '#fff', 'circle-stroke-width': 2, 'circle-stroke-color': KEEP } });
    circle('out', is('out'), { 'circle-radius': 6, 'circle-color': END, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' });
    circle('maybe', is('maybe'), { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-width': 3, 'circle-stroke-color': END });
    circle('end', is('end'), { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-width': 4, 'circle-stroke-color': ['get', 'color'] });
  }
  const pointData = () => ({ type: 'FeatureCollection', features: pts.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [p[0], p[1]] } })) });

  /** Die ganze Tour (beim Ziehen) … */
  let whole = true;
  function showWhole() {
    label?.remove();
    label = null;
    if (whole) return;
    whole = true;
    fit();
  }
  function fit() {
    const b = bbox(pts);
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), maxZoom: 15, duration: 500 });
  }
  /** … oder ein einzelner Punkt, beschriftet */
  function showPoint(i, a = i, b = i) {
    whole = false;
    label?.remove();
    const el = Object.assign(document.createElement('div'), { className: 'edit-label', textContent: `${t('wege.edit.point', { n: nr(i) })} · ${dist(km[i])}` });
    label = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -14] }).setLngLat(at(i)).addTo(map);
    // Ausreißer: mit den Punkten davor und danach, damit man den Sprung ganz sieht. Immer fitBounds – easeTo mit
    // `padding` würde den Rand der Karte dauerhaft verstellen
    const [w, s, e, n] = a === i && b === i ? [...at(i), ...at(i)] : bbox(pts.slice(Math.max(0, a), b + 1));
    map.fitBounds([[w, s], [e, n]], { padding: padding(), maxZoom: Math.max(a === i && b === i ? map.getZoom() : 0, POINT_ZOOM), duration: 400 });
  }
  const showOutlier = (o) => showPoint(o.from, o.from - 1, o.to + 1);
  function closePopup() { popup?.remove(); popup = null; }
  /** Ausreißer: ein Tipp auf die Karte nimmt den nächsten Punkt (bis 24 px) */
  function onMap(e) {
    if (tab !== 'out' || busy) return;
    const gone = removed();
    let best = -1, near = 24;
    for (let i = from; i <= to; i += 1) {
      if (gone.has(i)) continue;
      const p = map.project(at(i)), d = Math.hypot(p.x - e.point.x, p.y - e.point.y);
      if (d < near) { near = d; best = i; }
    }
    closePopup();
    if (best < 0) return;
    const el = document.createElement('div');
    el.className = 'edit-popup';
    el.innerHTML = `<p><strong>${t('wege.edit.point', { n: nr(best) })}</strong> <small>${esc(time(pts[best][2], { second: '2-digit' }))}</small></p>
      <button type="button" class="button primary">${t('wege.edit.out.remove')}</button>`;
    el.querySelector('button').addEventListener('click', () => { hand.push(best); touched = true; closePopup(); paintTab(); });
    popup = new maplibregl.Popup({ closeButton: false, offset: 12 }).setLngLat(at(best)).setDOMContent(el).addTo(map);
  }

  function clean() {
    label?.remove();
    closePopup();
    for (const id of ['casing', 'cut', 'keep', 'gone', 'link', 'points', 'out', 'maybe', 'end']) if (map.getLayer(`${SRC}-${id}`)) map.removeLayer(`${SRC}-${id}`);
    for (const id of [SRC, PTS]) if (map.getSource(id)) map.removeSource(id);
    map.off('click', onMap);
    box.removeEventListener('click', onClick);
    box.removeEventListener('change', onChange);
    box.removeEventListener('pointerdown', onDown);
    box.removeEventListener('keydown', onKey);
  }

  /* ── Bedienen ────────────────────────────────────────────────────────── */

  function move(k, i, show = true) {
    active = k;
    touched = true;
    SPOTS[k].set(i);
    update();
    if (show) showPoint(SPOTS[k].get());
  }

  function onDown(e) {
    const grip = e.target.closest('[data-grip]');
    if (!grip || busy) return;
    e.preventDefault();
    grip.focus({ preventScroll: true });
    grip.setPointerCapture(e.pointerId);
    showWhole();
    const k = grip.dataset.grip, r = $('.edit-chart').getBoundingClientRect(), dx = e.clientX - (r.left + (x(SPOTS[k].get()) / 100) * r.width);
    let frame = 0, last = null;
    const drag = (ev) => {
      last = ev.clientX;
      frame ||= requestAnimationFrame(() => { frame = 0; move(k, nearest(sec, (Math.min(1, Math.max(0, (last - dx - r.left) / r.width))) * sec[lastI()]), false); });
    };
    const done = () => { grip.removeEventListener('pointermove', drag); grip.removeEventListener('pointerup', done); grip.removeEventListener('pointercancel', done); };
    grip.addEventListener('pointermove', drag);
    grip.addEventListener('pointerup', done);
    grip.addEventListener('pointercancel', done);
  }
  function onKey(e) {
    const k = e.target.closest?.('[data-grip]')?.dataset.grip;
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -20, PageUp: 20 }[e.key];
    if (!k || !step) return;
    e.preventDefault();
    move(k, SPOTS[k].get() + step);
  }
  function onChange(e) {
    const i = e.target.dataset?.out;
    if (i === undefined) return;
    found[i].on = e.target.checked;
    touched = true;
    e.target.closest('.edit-out').classList.toggle('on', found[i].on);
    update();
  }

  /** Stelle eintragen: ein Feld ausfüllen, die anderen rechnen mit; es gilt der nächste GPS-Punkt */
  async function enter(k) {
    let i = SPOTS[k].get();
    const clock = (ms) => { const d = new Date(ms); return [d.getHours(), d.getMinutes(), d.getSeconds()].map((v) => String(v).padStart(2, '0')).join(':'); };
    const FIELDS = {
      dist: { icon: 'straighten', unit: unit(), show: () => num2(km[i] / UNIT()), parse: (v) => {
        const m = /^\s*(\d+(?:[.,]\d+)?)\s*(km|mi|ft|m)?\s*$/i.exec(v);
        return m ? nearest(km, Number(m[1].replace(',', '.')) * ({ km: 1000, mi: M_PER_MILE, m: 1, ft: M_PER_FOOT }[m[2]?.toLowerCase()] ?? UNIT())) : null;
      } },
      time: { icon: 'timer', unit: () => t(`common.units.${sec[i] >= 3600 ? 'h' : 'min'}`), show: () => fmtSpan(sec[i]), parse: (v) => {
        const p = v.trim().split(/[:.]/).map(Number);
        if (!v.trim() || p.length > 3 || p.some((n) => !Number.isFinite(n))) return null;
        return nearest(sec, p.length === 1 ? p[0] * 60 : p.reduce((a, n) => a * 60 + n, 0));
      } },
      clock: { icon: 'schedule', unit: '', show: () => clock(pts[i][2]), parse: (v) => {
        const p = v.trim().split(/[:.]/).map(Number);
        if (p.length < 2 || p.length > 3 || p.some((n) => !Number.isFinite(n))) return null;
        // Uhrzeit am Tag des Starts – oder am nächsten, wenn die Tour über Mitternacht ging
        const day = new Date(pts[0][2]);
        let ms = day.setHours(p[0], p[1], p[2] ?? 0, 0);
        if (ms < pts[0][2] && ms + 864e5 <= pts.at(-1)[2] + 6e4) ms += 864e5;
        return nearest(pts.map((q) => q[2]), ms);
      } },
      point: { icon: 'my_location', unit: t('wege.edit.enter.of', { n: pts.length.toLocaleString(locale) }), show: () => String(i + 1), parse: (v) => {
        const n = Number(v.replace(/\D/g, ''));
        return n ? Math.min(lastI(), n - 1) : null;
      } },
    };
    const v = await ask({
      icon: 'edit_location', title: t('wege.edit.enter.title', { name: t(`wege.edit.${SPOTS[k].name}`) }), text: t('wege.edit.enter.text'), className: 'edit-enter',
      html: Object.entries(FIELDS).map(([f, o]) => `<label><span class="msr">${o.icon}</span><span>${t(`wege.edit.enter.${f}`)}</span>
        <input name="${f}" type="text" autocomplete="off" inputmode="${f === 'point' ? 'numeric' : f === 'dist' ? 'decimal' : 'text'}" value="${esc(o.show())}"><small>${esc(typeof o.unit === 'function' ? o.unit() : o.unit)}</small></label>`).join(''),
      buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('wege.edit.enter.done'), primary: true }],
      read: () => ({ i }),
      setup: (dlg) => {
        dlg.querySelector('input').select();
        dlg.addEventListener('focusin', (e) => { if (e.target.matches('input[type="text"]')) e.target.select(); });
        const others = (own) => { dlg.querySelector('[name="time"] + small').textContent = FIELDS.time.unit(); for (const [f, o] of Object.entries(FIELDS)) if (f !== own) dlg.querySelector(`[name="${f}"]`).value = o.show(); };
        dlg.addEventListener('input', (e) => {
          const n = FIELDS[e.target.name]?.parse(e.target.value);
          e.target.classList.toggle('bad', n === null);
          if (n == null) return;
          i = n;
          others(e.target.name);
        });
      },
    });
    if (v && typeof v === 'object') move(k, v.i);
  }

  function addHole() {
    // In die Mitte des längsten Stücks, das noch da ist
    const edges = [from, ...holes.flatMap((h) => [h.a, h.b]).sort((p, q) => p - q), to];
    let best = [from, to], len = -1;
    for (let i = 0; i < edges.length - 1; i += 2) if (sec[edges[i + 1]] - sec[edges[i]] > len) { len = sec[edges[i + 1]] - sec[edges[i]]; best = [edges[i], edges[i + 1]]; }
    const [p, q] = best, a = nearest(sec, sec[p] + len * 0.4), b = nearest(sec, sec[p] + len * 0.6);
    if (q - p < 3) { toast(t('wege.edit.too_short')); return; }
    holes.push({ a: Math.max(p, Math.min(a, q - 2)), b: Math.min(q, Math.max(b, a + 1)) });
    hole = holes.length - 1;
    active = 'a';
    touched = true;
    showWhole();
    paintTab();
  }

  async function join() {
    // Was zeitlich am nächsten liegt und sich nicht überschneidet
    const used = new Set([tk.id, ...joined.map((j) => j.track.id)]);
    const near = all.filter((o) => !used.has(o.id)).map((o) => ({ o, gap: o.start >= pts.at(-1)[2] ? o.start - pts.at(-1)[2] : pts[0][2] - trackEnd(o) }))
      .filter((c) => c.gap >= 0 && c.gap <= NEAR_MS).sort((a, b) => a.gap - b.gap).slice(0, 5);
    if (!near.length) { toast(t('wege.edit.join_none')); return; }
    const id = await ask({
      icon: 'add_link', title: t('wege.edit.join_title'), text: t('wege.edit.join_text'), className: 'stacked',
      buttons: [...near.map(({ o }) => ({ value: o.id, label: `${o.name || t('wege.default_way')} · ${time(o.start)}–${time(trackEnd(o))} · ${fmtDistance(o.length)}` })), { value: 'no', label: t('common.cancel') }],
    });
    const other = near.find((c) => c.o.id === id)?.o;
    if (!other) return;
    let track;
    try { track = await tracks.full(other); } catch { track = null; }
    const points = track && pointsOf(track);
    const next = points && joinPoints(pts, points);
    if (!next) { toast(t('wege.edit.join_failed')); return; }
    swap(next);
    const shift = pts.indexOf(points[0]);
    found.push(...findOutliers(points, tk.profile).map((o) => ({ ...o, from: o.from + shift, to: o.to + shift, on: o.sure })));
    found.sort((a, b) => a.from - b.from);
    joined.push({ track, points });
    afterSwap();
  }
  function afterSwap() {
    touched = true;
    map.getSource(PTS)?.setData(pointData());
    drawCurve();
    paintTab();
    whole = false;
    showWhole();
  }

  const go = (k) => { tab = k; };
  function goTo(key) {
    const [k, n] = key.split(':'), i = Number(n);
    if (k === 'from' || k === 'to') { go('ends'); active = k; paintTab(); showPoint(SPOTS[k].get()); }
    else if (k === 'hole') { go('mid'); hole = i; active = 'a'; paintTab(); showWhole(); }
    else if (k !== 'join') { go('out'); paintTab(); if (k === 'out') showOutlier(found[i]); else if (k === 'hand') showPoint(i); }
  }
  function undo(key) {
    const [k, n] = key.split(':'), i = Number(n);
    if (k === 'from') from = 0;
    else if (k === 'to') to = lastI();
    else if (k === 'hole') { holes.splice(i, 1); hole = holes.length - 1; }
    else if (k === 'out') found[i].on = false;
    else if (k === 'outs') for (const o of found) o.on = false;
    else if (k === 'hand') hand = hand.filter((x_) => x_ !== i);
    else if (k === 'hands') hand = [];
    else if (k === 'join') {
      const gone = new Set(joined[i].points);
      joined.splice(i, 1);
      swap(pts.filter((p) => !gone.has(p)));
      afterSwap();
      return;
    }
    touched = true;
    active = null;
    paintTab();
  }

  async function leave() {
    if (touched && changed()) {
      const v = await ask({ icon: 'undo', title: t('wege.edit.discard.title'), text: t('wege.edit.discard.text'),
        buttons: [{ value: 'no', label: t('wege.edit.discard.stay') }, { value: 'yes', label: t('wege.edit.discard.yes'), primary: true }] });
      if (v !== 'yes') return;
    }
    clean();
    onCancel();
  }

  /** Vor dem Speichern: was mit dem Abgeschnittenen werden soll und ob ein Schnitt in der Mitte zwei Touren gibt */
  async function choose() {
    const p = plan();
    // Zu kurze Reste werden nie eine eigene Tour – dann gibt es nichts zu fragen
    const rest = [[0, from], ...p.holes, [to, lastI()]].some(([a, b]) => km[b] - km[a] >= MIN_M);
    const parts = holes.length ? partsOf(pts, { ...p, split: true }).filter((q) => sum([q]).length >= MIN_M).length : 1;
    if (!rest && parts < 2) return { keepRest: false, split: false };
    const group = (name, title, opts) => `<fieldset><legend>${title}</legend>${opts.map(([v, text], i) => `<label><input type="radio" name="${name}" value="${v}" ${i ? '' : 'checked'}> ${text}</label>`).join('')}</fieldset>`;
    return ask({
      icon: 'content_cut', title: t('wege.edit.ask.title'), className: 'edit-ask',
      html: (rest ? group('rest', t('wege.edit.ask.rest'), [['drop', t('wege.edit.ask.drop')], ['keep', t('wege.edit.ask.keep')]]) : '')
        + (parts > 1 ? group('mid', t('wege.edit.ask.mid'), [['one', t('wege.edit.ask.one')], ['two', t('wege.edit.ask.two', { n: parts })]]) : ''),
      buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('wege.edit.ask.save'), primary: true }],
      read: (dlg) => ({ keepRest: dlg.querySelector('[name="rest"]:checked')?.value === 'keep', split: dlg.querySelector('[name="mid"]:checked')?.value === 'two' }),
    });
  }

  async function onClick(e) {
    if (busy) return;
    const hit = (s) => e.target.closest(s);
    const tabTo = hit('[data-edit-tab]')?.dataset.editTab;
    if (tabTo) { tab = tabTo; active = null; paintTab(); return; }
    const step = hit('[data-step]');
    if (step) { const k = step.closest('[data-spot]').dataset.spot; move(k, SPOTS[k].get() + Number(step.dataset.step)); return; }
    if (hit('[data-undo]')) { undo(hit('[data-undo]').dataset.undo); return; }
    if (hit('[data-goto]')) { goTo(hit('[data-goto]').dataset.goto); return; }
    if (hit('[data-show]')) { showOutlier(found[Number(hit('[data-show]').dataset.show)]); return; }
    const act = hit('[data-edit]')?.dataset.edit;
    if (act === 'value') await enter(hit('[data-spot]').dataset.spot);
    else if (act === 'hole') addHole();
    else if (act === 'unhand') { hand.pop(); paintTab(); }
    else if (act === 'join') await join();
    else if (act === 'cancel') await leave();
    else if (act === 'apply') {
      const v = await choose();
      if (!v || typeof v !== 'object') return;
      const r = applyEdit(tk, pts, { plan: { ...plan(), split: v.split }, keepRest: v.keepRest, joined: joined.map((j) => j.track),
        nameOf: (name, n) => t('wege.edit.part_name', { name: name || t('wege.default_way'), n }) });
      if (!r) { toast(t('wege.edit.too_short')); return; }
      busy = true;
      clean();
      await onDone({ ...r, joined: joined.map((j) => j.track) });
    }
  }

  box.addEventListener('click', onClick);
  box.addEventListener('change', onChange);
  box.addEventListener('pointerdown', onDown);
  box.addEventListener('keydown', onKey);
  map.on('click', onMap);
  paint();
  return { close: clean, leave };
}
