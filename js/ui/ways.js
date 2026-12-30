/**
 * Wegtypen und Untergrund einer Strecke (services/routing.js wayInfo) – für Planer und Meine Touren:
 *   waysHtml(info)            zwei Balken mit Legende
 *   planColors(...)           Farbe der Linie auf der Karte: Steigung, Höhe, Untergrund, Wegtyp, einfarbig
 *   colorAt(mode, km, …)      Wert der Linienfarbe an einer Stelle – Zeile im Tooltip des Höhendiagramms
 *   colorBar(mode, c)         Auswahl und Legende dazu
 */
import { cumulative, esc, fmtDistance } from '../core/geo.js';
import { imperial, M_PER_FOOT } from '../core/units.js';
import { grades, GRADE_MAX } from '../data/track-color.js';
import { t } from '../core/i18n.js';

export function waysHtml(info) {
  const block = (title, rows) => {
    const total = rows.reduce((a, [, m]) => a + m, 0) || 1;
    const main = rows.filter(([, m]) => m / total >= 0.005);
    return `<div class="ways-block">
      <h3 class="section-title">${title}</h3>
      <div class="ways-bar">${main.map(([n, m, c]) => `<span style="flex:${m};background:${c}" title="${esc(n)}"></span>`).join('')}</div>
      <ul class="ways-legend">${main.map(([n, m, c]) => `
        <li><i style="background:${c}"></i>${esc(n)} <b title="${fmtDistance(m)}">${Math.max(1, Math.round((m / total) * 100))} %</b></li>`).join('')}</ul>
    </div>`;
  };
  return block(t('tour.ways.types'), info.ways) + block(t('tour.ways.surfaces'), info.surfaces);
}

export const PLAN_COLORS = { grade: 'trending_up', ele: 'landscape', surface: 'texture', way: 'route', plain: 'horizontal_rule' };
const height = (m) => (imperial() ? `${Math.round(m / M_PER_FOOT)} ft` : `${Math.round(m)} m`);
const hue = (k) => `hsl(${Math.round(135 - k * 135)} 80% ${Math.round(40 + k * 8)}%)`;

/**
 * Farbverlauf für die Karte (line-gradient, Quelle mit lineMetrics) und die Legende dazu.
 * @param o { coords, heights: { elevation: [[km, m]], … } | null, info: wayInfo | null }
 * → { gradient, ends: [Text, Text] } | { gradient, legend: [[Name, Farbe]] } | null (einfarbig oder noch keine Daten)
 */
export function planColors(mode, { coords, heights, info }) {
  if (mode === 'plain' || coords.length < 2) return null;
  const wrap = (stops) => ['interpolate', ['linear'], ['line-progress'], ...stops.filter(([p], i) => !i || p > stops[i - 1][0]).flat()];
  if (mode === 'surface' || mode === 'way') {
    if (!info?.parts?.length) return null;
    const stops = [], e = 1e-5;
    let from = 0;
    for (const p of info.parts) {
      const c = p[mode][1];
      if (stops.length && stops.at(-1)[1] === c) stops[stops.length - 1][0] = p.to;
      else stops.push([from ? from + e : 0, c], [p.to, c]);
      from = p.to;
    }
    // Sehr kurze Stücke können an derselben Stelle liegen – die Werte müssen steigen
    const rising = [];
    for (const [p, c] of stops) if (!rising.length || p > rising.at(-1)[0]) rising.push([Math.min(1, p), c]);
    return rising.length > 1 ? { gradient: wrap(rising), legend: info[mode === 'way' ? 'ways' : 'surfaces'].map(([n, , c]) => [n, c]).slice(0, 6) } : null;
  }
  const src = mode === 'grade' ? grades(heights) : heights?.elevation;
  if (!(src?.length > 2)) return null;
  const total = heights.elevation.at(-1)[0] || cumulative(coords).at(-1) / 1000;
  const vals = src.map(([, v]) => (mode === 'grade' ? Math.abs(v) : v));
  const [lo, hi] = mode === 'grade' ? [0, GRADE_MAX] : [Math.min(...vals), Math.max(...vals)];
  if (hi - lo < 1) return null;
  const step = Math.max(1, Math.floor(src.length / 200)), stops = [];
  for (let i = 0; i < src.length; i += step) stops.push([Math.min(1, Math.max(0, src[i][0] / total)), hue(Math.max(0, Math.min(1, (vals[i] - lo) / (hi - lo))))]);
  return stops.length > 1 ? { gradient: wrap(stops), ends: mode === 'grade' ? ['0 %', `≥ ${GRADE_MAX} %`] : [height(lo), height(hi)] } : null;
}

/** Wofür die Linie bei km steht: Untergrund, Wegtyp, Höhe oder Steigung → { name, text, color } | null (einfarbig, keine Daten) */
export function colorAt(mode, km, { heights, info }) {
  const ele = heights?.elevation, name = t(`tour.color.${mode}`);
  if (mode === 'plain' || !ele?.length) return null;
  if (mode === 'surface' || mode === 'way') {
    const at = km / (ele.at(-1)[0] || 1), p = info?.parts?.find((x) => x.to >= at) ?? info?.parts?.at(-1);
    return p ? { name, text: p[mode][0], color: p[mode][1] } : null;
  }
  const src = mode === 'grade' ? grades(heights) : ele;
  if (!src?.length) return null;
  const v = src.reduce((best, x) => (Math.abs(x[0] - km) < Math.abs(best[0] - km) ? x : best))[1];
  if (mode === 'grade') return { name, text: `${Math.round(v)} %`, color: hue(Math.min(1, Math.abs(v) / GRADE_MAX)) };
  const [lo, hi] = ele.reduce(([a, b], [, m]) => [Math.min(a, m), Math.max(b, m)], [Infinity, -Infinity]);
  return { name, text: height(v), color: hue(hi > lo ? (v - lo) / (hi - lo) : 0) };
}

/** Auswahl und Legende: `mode` gewählt, `c` aus planColors */
export const colorBar = (mode, c) => `<h3 class="track-color-title">${t('wege.color.on_map')}</h3>
  <div class="chip-row" role="group" aria-label="${t('wege.color.on_map')}">${Object.entries(PLAN_COLORS).map(([k, icon]) => `
    <button type="button" class="chip" data-plan-color="${k}" aria-pressed="${k === mode}" title="${esc(t(`tour.color.${k}`))}"><span class="msr">${icon}</span>${k === 'plain' ? '' : ` ${esc(t(`tour.color.${k}`))}`}</button>`).join('')}</div>
  ${c?.ends ? `<div class="track-legend"><i></i>${c.ends.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
  ${c?.legend ? `<ul class="ways-legend">${c.legend.map(([n, k]) => `<li><i style="background:${k}"></i>${esc(n)}</li>`).join('')}</ul>` : ''}`;
