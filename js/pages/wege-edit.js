/**
 * Aufgezeichneten Weg nachbearbeiten (Meine Touren → Weg → „Bearbeiten“): zwei Griffe unter dem Verlauf, dazu Teilen, Mit Weg
 * verbinden und Sprünge glätten. Alles bleibt eine Vorschau bis „Übernehmen“; gerechnet wird in data/track-edit.js.
 *
 *   openEdit({ tk, all, heights, map, box, padding, onDone(result), onCancel() })  → { close() }
 *     result: { track, extra: [Weg], joined: [Weg] }
 */
import { pointsOf, smooth, joinPoints, applyEdit, lineBetween, MIN_M } from '../data/track-edit.js';
import { tracks, trackEnd } from '../data/tracks.js';
import { colorOf } from '../data/track-look.js';
import { ask, toast } from '../ui/dialogs.js';
import { bbox, clockFormat, cumulative, distance, esc, fmtDistance, fmtDuration, fmtSpeed } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const W = 600, H = 120;
const NEAR_MS = 24 * 3600e3;
const GONE = '#868e96';

export function openEdit({ tk, all, heights, map, box, padding, onDone, onCancel }) {
  const raw = pointsOf(tk);
  if (!raw) { toast(t('wege.edit.no_times')); onCancel(); return null; }
  const time = (ms) => new Date(ms).toLocaleTimeString(locale, clockFormat());
  let joined = [], smoothed = 0, split = false, busy = false;
  let pts = raw;
  let from = raw[0][2], to = raw.at(-1)[2];
  const first = () => pts[0][2], last = () => pts.at(-1)[2];

  /* ── Verlauf ─────────────────────────────────────────────────────────── */

  /** Höhe (für den ursprünglichen Weg bekannt), sonst Tempo – über die Zeit, 0 … 1 */
  function curve() {
    const e = !joined.length && !smoothed && heights?.elevation?.length > 2 ? heights.elevation : null;
    let vals;
    if (e) {
      const cum = cumulative(pts.map((p) => [p[0], p[1]]));
      const k = (e.at(-1)[0] * 1000) / (cum.at(-1) || 1);
      let j = 0;
      vals = pts.map((p, i) => { while (j < e.length - 1 && e[j][0] * 1000 < cum[i] * k) j += 1; return [p[2], e[j][1]]; });
    } else {
      vals = pts.slice(1).map((p, i) => [p[2], Math.min(60, distance(pts[i], p) / Math.max(1, (p[2] - pts[i][2]) / 1000))]);
    }
    const lo = Math.min(...vals.map((v) => v[1])), hi = Math.max(...vals.map((v) => v[1]));
    const span = Math.max(1, last() - first());
    return vals.map(([ms, v]) => [((ms - first()) / span) * W, H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 22)]);
  }

  function paint() {
    box.innerHTML = `<div class="weg-edit">
      <div class="edit-chart">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
          <defs><clipPath id="edit-keep"><rect y="0" height="${H}"></rect></clipPath></defs>
          <path class="cut"></path><path class="keep" clip-path="url(#edit-keep)"></path>
        </svg>
        <input type="range" class="edit-from" min="0" max="1000" step="1" value="0" aria-label="${t('wege.edit.from')}">
        <input type="range" class="edit-to" min="0" max="1000" step="1" value="1000" aria-label="${t('wege.edit.to')}">
      </div>
      <div class="edit-times"><span class="edit-t0"></span><span class="edit-t1"></span></div>
      <div class="edit-stats"></div>
      <div class="chip-row edit-tools">
        <button type="button" class="chip" data-edit="split" aria-pressed="false"><span class="msr">content_cut</span> ${t('wege.edit.split')}</button>
        <button type="button" class="chip" data-edit="join"><span class="msr">add_link</span> ${t('wege.edit.join')}</button>
        <button type="button" class="chip" data-edit="smooth"><span class="msr">auto_fix_high</span> ${t('wege.edit.smooth')}</button>
      </div>
      <p class="muted edit-note"></p>
      <div class="edit-go">
        <button type="button" class="button" data-edit="cancel">${t('common.cancel')}</button>
        <button type="button" class="button primary" data-edit="apply">${t('wege.edit.apply')}</button>
      </div></div>`;
    draw();
  }
  function draw() {
    const c = curve();
    const d = `M0 ${H}${c.map(([x, y]) => `L${x.toFixed(1)} ${y.toFixed(1)}`).join('')}L${W} ${H}Z`;
    box.querySelectorAll('path').forEach((p) => p.setAttribute('d', d));
    update();
  }

  /* ── Griffe, Zahlen, Karte ───────────────────────────────────────────── */

  const $ = (s) => box.querySelector(s);
  function update() {
    const span = Math.max(1, last() - first());
    const a = (from - first()) / span, b = (to - first()) / span;
    $('.edit-from').value = Math.round(a * 1000);
    $('.edit-to').value = Math.round(b * 1000);
    const r = $('#edit-keep rect');
    r.setAttribute('x', a * W);
    r.setAttribute('width', Math.max(0, (b - a) * W));
    $('.edit-chart').style.cssText = `--a:${a * 100}%; --b:${b * 100}%`;
    $('.edit-t0').textContent = time(from);
    $('.edit-t1').textContent = time(to);
    const keep = pts.filter((p) => p[2] >= from && p[2] <= to);
    const len = keep.length > 1 ? cumulative(keep).at(-1) : 0, all_ = cumulative(pts).at(-1);
    let moving = 0;
    for (let i = 1; i < keep.length; i += 1) { const dt = (keep[i][2] - keep[i - 1][2]) / 1000; if (dt > 0 && dt < 120 && distance(keep[i - 1], keep[i]) / dt > 0.5) moving += dt; }
    const full = from === first() && to === last();
    const was = (text) => (full ? '' : t('wege.edit.instead', { v: text }));
    $('.edit-stats').innerHTML = [
      [fmtDistance(len), was(fmtDistance(all_)) || t('wege.stats.length')],
      [fmtDuration((to - from) / 1000), was(fmtDuration(span / 1000)) || t('wege.edit.duration')],
      [moving ? fmtSpeed(len / moving) : '–', t('wege.edit.mean')],
    ].map(([v, l]) => `<div><strong>${esc(v)}</strong><small>${esc(l)}</small></div>`).join('');
    const s = $('[data-edit="split"]');
    s.disabled = full;
    if (full) split = false;
    s.setAttribute('aria-pressed', String(split));
    const n = [smoothed ? t('wege.edit.smoothed', { n: smoothed }) : '', joined.length ? t('wege.edit.joined', { names: joined.map((x) => x.name || t('wege.default_way')).join(', ') }) : '',
      split ? t('wege.edit.split_note') : full ? '' : t('wege.edit.cut_note')].filter(Boolean).join(' · ');
    $('.edit-note').textContent = n || t('wege.edit.hint');
    $('[data-edit="apply"]').disabled = busy || len < MIN_M || (full && !smoothed && !joined.length);
    paintMap();
  }

  const SRC = 'weg-edit';
  function paintMap() {
    const f = (coords, cut) => (coords.length > 1 ? [{ type: 'Feature', properties: { cut }, geometry: { type: 'LineString', coordinates: coords } }] : []);
    const data = { type: 'FeatureCollection', features: [
      ...f(lineBetween(pts, first(), from), true), ...f(lineBetween(pts, to, last()), true), ...f(lineBetween(pts, from, to), false),
      ...[from, to].map((ms, i) => { const p = pts.reduce((x, y) => (Math.abs(y[2] - ms) < Math.abs(x[2] - ms) ? y : x)); return { type: 'Feature', properties: { end: i }, geometry: { type: 'Point', coordinates: [p[0], p[1]] } }; }),
    ] };
    if (!map.getSource(SRC)) {
      map.addSource(SRC, { type: 'geojson', data });
      const line = { 'line-cap': 'round', 'line-join': 'round' };
      const isLine = ['==', ['geometry-type'], 'LineString'];
      map.addLayer({ id: `${SRC}-casing`, type: 'line', source: SRC, filter: isLine, layout: line, paint: { 'line-color': '#fff', 'line-width': 9 } });
      map.addLayer({ id: `${SRC}-cut`, type: 'line', source: SRC, filter: ['all', isLine, ['get', 'cut']], layout: line, paint: { 'line-color': GONE, 'line-width': 4, 'line-dasharray': [0.2, 1.8] } });
      map.addLayer({ id: `${SRC}-keep`, type: 'line', source: SRC, filter: ['all', isLine, ['!', ['get', 'cut']]], layout: line, paint: { 'line-color': colorOf(tk), 'line-width': 5 } });
      map.addLayer({ id: `${SRC}-end`, type: 'circle', source: SRC, filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 7, 'circle-color': '#fff', 'circle-stroke-width': 4, 'circle-stroke-color': ['case', ['==', ['get', 'end'], 0], '#2f9e44', '#e03131'] } });
    } else map.getSource(SRC).setData(data);
    // Geteilt: die Stücke bleiben – dann nicht wie weggeschnitten zeigen
    map.setPaintProperty(`${SRC}-cut`, 'line-dasharray', split ? [1, 0] : [0.2, 1.8]);
    map.setPaintProperty(`${SRC}-cut`, 'line-color', split ? '#1a73e8' : GONE);
  }
  function clean() {
    for (const id of ['casing', 'cut', 'keep', 'end']) if (map.getLayer(`${SRC}-${id}`)) map.removeLayer(`${SRC}-${id}`);
    if (map.getSource(SRC)) map.removeSource(SRC);
    box.removeEventListener('input', onInput);
    box.removeEventListener('click', onClick);
  }

  /* ── Bedienen ────────────────────────────────────────────────────────── */

  function onInput(e) {
    const isFrom = e.target.matches('.edit-from');
    if (!isFrom && !e.target.matches('.edit-to')) return;
    const span = last() - first(), v = Number(e.target.value);
    const ms = v <= 0 ? first() : v >= 1000 ? last() : first() + (span * v) / 1000;
    const gap = Math.max(span / 100, 10000);
    if (isFrom) from = Math.min(ms, to - gap); else to = Math.max(ms, from + gap);
    from = Math.max(first(), from);
    to = Math.min(last(), to);
    update();
  }

  async function join() {
    // Was zeitlich am nächsten liegt und sich nicht überschneidet
    const used = new Set([tk.id, ...joined.map((x) => x.id)]);
    const near = all.filter((x) => !used.has(x.id)).map((x) => ({ x, gap: x.start >= last() ? x.start - last() : first() - trackEnd(x) }))
      .filter((c) => c.gap >= 0 && c.gap <= NEAR_MS).sort((a, b) => a.gap - b.gap).slice(0, 5);
    if (!near.length) { toast(t('wege.edit.join_none')); return; }
    const id = await ask({
      icon: 'add_link', title: t('wege.edit.join_title'), text: t('wege.edit.join_text'), className: 'stacked',
      buttons: [...near.map(({ x }) => ({ value: x.id, label: `${x.name || t('wege.default_way')} · ${time(x.start)}–${time(trackEnd(x))} · ${fmtDistance(x.length)}` })), { value: 'no', label: t('common.cancel') }],
    });
    const other = near.find((c) => c.x.id === id)?.x;
    if (!other) return;
    let whole;
    try { whole = await tracks.full(other); } catch { whole = null; }
    const add = whole && pointsOf(whole);
    const next = add && joinPoints(pts, add);
    if (!next) { toast(t('wege.edit.join_failed')); return; }
    const atStart = from === first(), atEnd = to === last();
    pts = next;
    joined = [...joined, whole];
    if (atStart) from = first();
    if (atEnd) to = last();
    draw();
    const b = bbox(pts);
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), maxZoom: 15, duration: 600 });
  }

  async function onClick(e) {
    const act = e.target.closest('[data-edit]')?.dataset.edit;
    if (!act || busy) return;
    if (act === 'cancel') { clean(); onCancel(); return; }
    if (act === 'split') { split = !split; update(); return; }
    if (act === 'join') { await join(); return; }
    if (act === 'smooth') {
      const r = smooth(pts, tk.profile);
      if (!r.removed) { toast(t('wege.edit.smooth_none')); return; }
      pts = r.pts;
      smoothed += r.removed;
      from = Math.max(from, first());
      to = Math.min(to, last());
      draw();
      return;
    }
    if (act === 'apply') {
      const r = applyEdit(tk, pts, { cuts: [from, to], split, joined, nameOf: (name, n) => t('wege.edit.part_name', { name: name || t('wege.default_way'), n }) });
      if (!r) { toast(t('wege.edit.too_short')); return; }
      busy = true;
      clean();
      await onDone({ ...r, joined });
    }
  }

  box.addEventListener('input', onInput);
  box.addEventListener('click', onClick);
  paint();
  return { close: clean };
}
