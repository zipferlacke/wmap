/**
 * Reicht das Tageslicht? Für Wege zu Fuß und mit dem Rad (Route, Navigation, Tourenplaner).
 *   daylight(coords, seconds, start) → null (alles hell) oder
 *     { kind: 'late', set, arrive }           Ankunft nach Sonnenuntergang
 *     { kind: 'long', set }                   länger, als der Tag hell ist
 *     { kind: 'night', rise }                 schon beim Start dunkel
 *   lastStart(coords, seconds, start)  → { latest, set }: bis wann man heute los muss; null, wenn es dafür zu spät oder zu lang ist
 *   daylightHtml(d)                    → Zeile mit Symbol, '' für null
 */
import { sunTimes } from './sun.js';
import { esc, fmtClock } from './geo.js';
import { t } from './i18n.js';

const MIN = 60000;
const SLACK = 10 * MIN;                 // so lange nach Sonnenuntergang ist es noch hell genug, um nichts zu sagen
const DAY = 86400000;

export function daylight(coords, seconds, start = Date.now()) {
  const end = coords?.at(-1);
  // Kurze Wege nicht; Touren über Nacht teilt man in Etappen
  if (!end || !(seconds >= 600) || seconds > 20 * 3600) return null;
  const { rise, set } = sunTimes(new Date(start), end);
  if (!rise || !set) return null;
  if (start < +rise - 20 * MIN) return { kind: 'night', rise };
  if (start > +set + SLACK) return { kind: 'night', rise: sunTimes(new Date(start + DAY), end).rise ?? rise };
  const arrive = start + seconds * 1000;
  if (arrive <= +set + SLACK) return null;
  if (seconds * 1000 > set - rise) return { kind: 'long', set };
  return { kind: 'late', set, arrive: new Date(arrive) };
}

export function lastStart(coords, seconds, start = Date.now()) {
  const end = coords?.at(-1);
  if (!end || !(seconds >= 600)) return null;
  const { rise, set } = sunTimes(new Date(start), end);
  if (!rise || !set || seconds * 1000 > set - rise) return null;
  const latest = +set - seconds * 1000;
  return latest > start ? { latest: new Date(latest), set } : null;
}

export function daylightHtml(d) {
  if (!d) return '';
  const text = d.kind === 'night' ? t('daylight.night', { rise: fmtClock(d.rise) })
    : d.kind === 'long' ? t('daylight.long', { set: fmtClock(d.set) })
      : t('daylight.late', { set: fmtClock(d.set), arrive: fmtClock(d.arrive) });
  return `<span class="msr">${d.kind === 'night' ? 'bedtime' : 'wb_twilight'}</span> <span>${esc(text)}</span>`;
}
