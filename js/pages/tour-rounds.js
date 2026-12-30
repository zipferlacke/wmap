/**
 * Tourenplaner → „Runde vorschlagen“: Länge wählen, drei Runden in verschiedene Richtungen vergleichen, eine übernehmen.
 * Gerechnet wird in services/roundtrips.js; Start ist der erste gesetzte Punkt, sonst die Kartenmitte – oder der Standort.
 */
import { roundTrips } from '../services/roundtrips.js';
import { unpavedShare } from '../services/tour-preview.js';
import { bbox, cumulative, nearestOnLine, fmtDistance, fmtDuration } from '../core/geo.js';
import { PROFILES } from '../core/config.js';
import { local } from '../data/store.js';
import { t } from '../core/i18n.js';
import { firstLabelLayer } from '../map/map.js';

const KM = { pedestrian: [5, 10, 15, 25], bicycle: [20, 40, 60, 100], auto: [50, 100, 150, 200] };
const COLORS = ['#e8590c', '#7048e8', '#0c8599'];
const WINDS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];
const SRC = 'rounds';

/**
 * @param o.box       Feld für Auswahl und Liste
 * @param o.button    Knopf in den Werkzeugen
 * @param o.getTour   → Tour (points, profile)
 * @param o.timeFor   (Meter, hoch, runter) → Sekunden, wie in der Tour selbst
 * @param o.padding   → freier Kartenausschnitt
 * @param o.onTake    (Runde) übernehmen
 * @param o.onChange  Vorschläge auf der Karte erschienen oder weg
 */
export function setupRounds({ map, box, button, getTour, timeFor, padding, toast, onTake, onChange = () => {} }) {
  let open = false, list = [], chosen = 0, turn = 0, busy = false, error = '', ctl = null, here = null, marker = null, used = null;

  const costing = () => PROFILES[getTour().profile]?.costing ?? 'pedestrian';
  const lengths = () => KM[costing()] ?? KM.pedestrian;
  const km = () => { const v = local.get('wmap.roundKm', {})[costing()]; return lengths().includes(v) ? v : lengths()[1]; };
  const origin = () => getTour().points[0]?.slice() ?? here ?? map.getCenter().toArray();

  function draw() {
    const features = open ? list.map((r, i) => ({ type: 'Feature', properties: { i, color: COLORS[i], on: i === chosen ? 1 : 0 }, geometry: { type: 'LineString', coordinates: r.coords } }))
      .sort((a, b) => a.properties.on - b.properties.on) : [];
    const data = { type: 'FeatureCollection', features };
    if (map.getSource(SRC)) map.getSource(SRC).setData(data);
    else if (features.length) {
      map.addSource(SRC, { type: 'geojson', data });
      const layout = { 'line-join': 'round', 'line-cap': 'round' };
      map.addLayer({ id: `${SRC}-case`, type: 'line', source: SRC, layout, paint: { 'line-color': '#fff', 'line-width': ['case', ['==', ['get', 'on'], 1], 8, 5], 'line-opacity': 0.9 } }, firstLabelLayer(map));
      map.addLayer({ id: SRC, type: 'line', source: SRC, layout, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['==', ['get', 'on'], 1], 5, 3], 'line-opacity': ['case', ['==', ['get', 'on'], 1], 1, 0.55] } }, firstLabelLayer(map));
    }
    onChange();
    marker?.remove();
    marker = open && used ? new maplibregl.Marker({ color: '#2f9e44', scale: 0.7 }).setLngLat(used).addTo(map) : null;
  }

  function fit() {
    if (!list.length) return;
    const b = bbox(list.flatMap((r) => r.coords));
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: padding(), maxZoom: 15, duration: 700 });
  }

  function paint() {
    button.setAttribute('aria-pressed', open);
    box.hidden = !open;
    if (!open) { box.innerHTML = ''; return; }
    const first = getTour().points.length > 0;
    box.innerHTML = `
      <h2><span class="msr">all_inclusive</span> ${t('tour.rounds.title')}</h2>
      <p class="muted">${first ? t('tour.rounds.from_point') : here ? t('tour.rounds.from_here') : t('tour.rounds.from_center')}</p>
      <div class="chip-row" role="group" aria-label="${t('tour.rounds.length')}">
        ${lengths().map((v) => `<button type="button" class="chip" data-km="${v}" aria-pressed="${v === km()}">${v} km</button>`).join('')}
        ${first ? '' : `<button type="button" class="chip" data-here aria-pressed="${!!here}"><span class="msr">my_location</span> ${t('tour.rounds.here')}</button>`}
      </div>
      <ul class="round-list">${list.map((r, i) => `<li><button type="button" class="button" data-round="${i}" aria-pressed="${i === chosen}" style="--c:${COLORS[i]}">
        <span class="round-dot"></span>
        <span><strong>${t(`tour.rounds.dir.${WINDS[Math.round(r.dir / 45) % 8]}`)} · ${fmtDistance(r.length)}</strong>
        <small>${[fmtDuration(timeFor(r.length, r.ascent, r.descent)), `↑ ${t('tour.unit.m', { v: r.ascent })}`, r.unpaved != null && t('tour.rounds.unpaved', { v: Math.round(r.unpaved * 100) })].filter(Boolean).join(' · ')}</small></span></button></li>`).join('')}</ul>
      ${busy ? `<p class="muted"><span class="msr spin">progress_activity</span> ${t('tour.rounds.busy')}</p>` : ''}
      ${error ? `<p class="tour-status error">${error}</p>` : ''}
      <div class="round-actions">
        ${list.length ? `<button type="button" class="button primary" data-act="take"><span class="msr">check</span> ${t('tour.rounds.take')}</button>
          <button type="button" class="button" data-act="more" ${busy ? 'disabled' : ''}><span class="msr">refresh</span> ${t('tour.rounds.more')}</button>`
    : busy ? '' : `<button type="button" class="button primary" data-act="find"><span class="msr">search</span> ${t('tour.rounds.find')}</button>`}
      </div>`;
  }

  async function find() {
    ctl?.abort();
    const my = ctl = new AbortController();
    list = []; chosen = 0; error = ''; busy = true; used = origin();
    const profile = getTour().profile;
    paint(); draw();
    try {
      const out = await roundTrips(used, km() * 1000, profile, {
        turn, signal: my.signal,
        onFound: (r) => {
          if (my.signal.aborted) return;
          list.push(r);
          paint(); draw(); fit();
          // Beläge kommen nach, ohne sie steht die Zeile einfach kürzer da
          unpavedShare(r.coords, profile, { signal: my.signal }).then((v) => { r.unpaved = v; if (ctl === my && list.includes(r)) paint(); }).catch(() => {});
        },
      });
      if (!out.length) error = t('tour.rounds.none');
    } catch (err) {
      if (err.name === 'AbortError') return;
      error = t('tour.rounds.failed');
    }
    if (ctl !== my) return;
    busy = false;
    paint();
  }

  const reset = () => { ctl?.abort(); ctl = null; list = []; busy = false; error = ''; used = null; };
  function toggle(on = !open) {
    open = on;
    reset();
    paint(); draw();
    if (open) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  button.addEventListener('click', () => toggle());
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.km) {
      local.set('wmap.roundKm', { ...local.get('wmap.roundKm', {}), [costing()]: +b.dataset.km });
      if (list.length || busy) find(); else paint();
    } else if ('here' in b.dataset) {
      if (here) { here = null; reset(); paint(); draw(); return; }
      navigator.geolocation?.getCurrentPosition((p) => {
        here = [p.coords.longitude, p.coords.latitude];
        reset(); paint(); draw();
        map.easeTo({ center: here, zoom: Math.max(map.getZoom(), 12), padding: padding() });
      }, () => toast(t('tour.rounds.no_location')), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
    } else if (b.dataset.round) { chosen = +b.dataset.round; paint(); draw(); }
    else if (b.dataset.act === 'find') find();
    else if (b.dataset.act === 'more') { turn = (turn + 40) % 120; find(); }
    else if (b.dataset.act === 'take' && list[chosen]) { const r = list[chosen]; toggle(false); onTake(r); }
  });

  return {
    /** Tippen auf die Karte: eine Runde auswählen; solange die Vorschläge offen sind, setzt Tippen keinen Punkt */
    click(e) {
      if (!open || !(list.length || busy)) return false;
      const reach = 16 * 156543 * Math.cos((e.lngLat.lat * Math.PI) / 180) / 2 ** (map.getZoom() + 1);
      const near = list.map((r, i) => ({ i, d: nearestOnLine(r.coords, cumulative(r.coords), e.lngLat.toArray()).offset })).sort((a, b) => a.d - b.d)[0];
      if (near && near.d < reach) { chosen = near.i; paint(); draw(); }
      return true;
    },
    /** Punkte oder Art der Tour geändert */
    refresh() { if (open && !list.length && !busy) paint(); },
    profileChanged() { if (open) { reset(); paint(); draw(); } },
    /** Stehen Vorschläge auf der Karte (oder werden gesucht)? Dann setzt Tippen keinen Punkt */
    get busy() { return open && (busy || list.length > 0); },
  };
}
