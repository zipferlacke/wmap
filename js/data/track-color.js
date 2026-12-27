/**
 * Farbe entlang eines aufgezeichneten Wegs (pages/wege.js): Tempo, Steigung, Puls, Höhe oder einfarbig.
 *   lineColor(tk, mode, heights)   → { gradient, stops: [Text, Text] } für die Karte und die Legende (niedrig, hoch); null ohne Werte
 *   gradeParts(heights, meters)    → { flat, up, upMean, steep, down } in Metern
 *   colorModes(tk, heights)        → was es für den Weg gibt
 * Tempo und Puls ordnen sich zwischen dem niedrigsten und höchsten Zehntel ein, die Steigung immer zwischen 0 und 16 %.
 */
import { fmtTempo } from '../core/geo.js';
import { imperial } from '../core/units.js';
import { lineOf, metrics } from './track-stats.js';
import { paceOf } from './track-look.js';
import { t } from '../core/i18n.js';

export const COLOR_MODES = { speed: 'speed', grade: 'trending_up', hr: 'favorite', ele: 'landscape', plain: 'horizontal_rule' };
export const STEEP = 12, FLAT = 3, GRADE_MAX = 16;

/** Steigung in % alle ~50 m, gemessen über ±60 m – einzelne Höhensprünge sind kein Hang → [[km, %], …] */
export function grades(heights) {
  const e = heights?.elevation;
  if (!(e?.length > 2)) return null;
  const out = [];
  let j = 0, k = 0;
  for (let i = 0; i < e.length; i += 1) {
    while (e[i][0] - e[j][0] > 0.06) j += 1;
    while (k < e.length - 1 && e[k][0] - e[i][0] < 0.06) k += 1;
    const d = (e[k][0] - e[j][0]) * 1000;
    if (d > 20) out.push([e[i][0], ((e[k][1] - e[j][1]) / d) * 100]);
  }
  return out.length > 2 ? out : null;
}

export function gradeParts(heights, meters) {
  const g = grades(heights);
  if (!g) return null;
  const k = meters / ((heights.elevation.at(-1)[0] - heights.elevation[0][0]) * 1000 || meters);
  const r = { flat: 0, up: 0, steep: 0, down: 0 };
  let sum = 0;
  for (let i = 1; i < g.length; i += 1) {
    const d = (g[i][0] - g[i - 1][0]) * 1000 * k, v = g[i][1];
    if (Math.abs(v) >= STEEP) r.steep += d; else if (v >= FLAT) { r.up += d; sum += v * d; } else if (v <= -FLAT) r.down += d; else r.flat += d;
  }
  return { ...r, upMean: r.up ? sum / r.up : 0 };
}

export function colorModes(tk, heights) {
  const m = metrics(tk);
  return Object.keys(COLOR_MODES).filter((k) => (k === 'plain' ? true : k === 'ele' || k === 'grade' ? heights?.elevation?.length > 2 : m[k]?.length > 2));
}

const hue = (k) => `hsl(${Math.round(135 - k * 135)} 80% ${Math.round(40 + k * 8)}%)`;

export function lineColor(tk, mode, heights) {
  if (mode === 'plain') return null;
  const line = lineOf(tk);
  if (!line) return null;
  const total = line.cum.at(-1) / 1000, whole = line.geo.at(-1) || 1;
  let pts, lo, hi, label;
  if (mode === 'grade' || mode === 'ele') {
    const src = mode === 'grade' ? grades(heights) : heights?.elevation;
    if (!src) return null;
    // Das Höhenprofil misst selbst: auf die Strecke der Karte umrechnen
    const k = total / (heights.elevation.at(-1)[0] || total);
    pts = src.map(([km, v]) => [km * k, mode === 'grade' ? Math.abs(v) : v]);
    if (mode === 'grade') { [lo, hi] = [0, GRADE_MAX]; label = (v) => `${v >= hi ? '≥ ' : ''}${Math.round(v)} %`; } else {
      [lo, hi] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
      label = (v) => (imperial() ? `${Math.round(v * 3.28084)} ft` : t('wege.unit.m', { v: Math.round(v) }));
    }
  } else {
    pts = metrics(tk)[mode];
    if (!(pts?.length > 2)) return null;
    const v = pts.map((p) => p[1]).sort((a, b) => a - b);
    [lo, hi] = [v[Math.floor(v.length * 0.1)], v[Math.floor(v.length * 0.9)]];
    label = mode === 'hr' ? (x) => t('wege.color.bpm', { v: Math.round(x) }) : (x) => fmtTempo(paceOf(tk), x / 3.6);
  }
  if (!(hi - lo > (mode === 'ele' ? 5 : mode === 'hr' ? 4 : 1))) return null;
  // Die Karte misst ihre Linie samt Lücken – Strecke der Tour in Anteil der Linie umrechnen
  let at = 1;
  const along = (m) => {
    while (at < line.cum.length - 1 && line.cum[at] < m) at += 1;
    const d = line.cum[at] - line.cum[at - 1];
    return (line.geo[at - 1] + (d > 0 ? Math.max(0, Math.min(1, (m - line.cum[at - 1]) / d)) * (line.geo[at] - line.geo[at - 1]) : 0)) / whole;
  };
  const stops = [];
  let last = -1;
  const step = Math.max(1, Math.floor(pts.length / 200));
  for (let i = 0; i < pts.length; i += step) {
    const win = pts.slice(Math.max(0, i - 1), i + step + 1), v = win.reduce((a, p) => a + p[1], 0) / win.length;
    const p = Math.min(1, along(pts[i][0] * 1000));
    if (p <= last + 1e-6) continue;
    stops.push(p, hue(Math.max(0, Math.min(1, (v - lo) / (hi - lo)))));
    last = p;
  }
  return stops.length >= 4 ? { gradient: ['interpolate', ['linear'], ['line-progress'], ...stops], stops: [lo, hi].map(label) } : null;
}
