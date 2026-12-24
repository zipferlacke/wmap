/**
 * Fahrplan über Transitous (MOTIS 2, https://transitous.org): weltweit, was es als offene Fahrpläne gibt, mit Echtzeit, wo sie
 * offen ist. Ohne Schlüssel, direkt aus dem Browser; betrieben von Ehrenamtlichen für freie, nicht kommerzielle Projekte
 * (Nutzungsregeln: https://transitous.org/api/) – in Deutschland fragt WMap ihn darum erst, wenn die anderen ausfallen.
 *
 * Schnittstelle wie efa.js: departures(), tripCourse(), trips(), dazu findLines() und lineCourse().
 */
import { askServer } from '../servers.js';
import { decodePolyline } from '../../core/geo.js';
import { t, locale } from '../../core/i18n.js';

export const id = 'motis';

/** Verkehrsmittel → Produktklasse der EFA (timetable/common.js) */
const CLS = {
  HIGHSPEED_RAIL: 15, LONG_DISTANCE: 15, NIGHT_RAIL: 15, REGIONAL_FAST_RAIL: 0, REGIONAL_RAIL: 0, RAIL: 0, SUBURBAN: 1, METRO: 1, SUBWAY: 2,
  TRAM: 4, CABLE_CAR: 4, BUS: 5, COACH: 17, FERRY: 9, FUNICULAR: 8, AERIAL_LIFT: 8, AREAL_LIFT: 8, ODM: 10, FLEX: 10,
};
const MODES = { 0: ['REGIONAL_RAIL', 'REGIONAL_FAST_RAIL'], 1: ['SUBURBAN'], 2: ['SUBWAY'], 3: ['TRAM'], 4: ['TRAM'], 5: ['BUS'], 6: ['BUS'], 8: ['FUNICULAR', 'AERIAL_LIFT'], 9: ['FERRY'], 14: ['HIGHSPEED_RAIL'], 15: ['LONG_DISTANCE', 'NIGHT_RAIL'], 16: ['HIGHSPEED_RAIL', 'LONG_DISTANCE'], 17: ['COACH'] };
export const modesOf = (classes) => [...new Set(classes.flatMap((c) => MODES[c] ?? []))];
const KIND = { 0: 'train', 1: 'train', 2: 'subway', 4: 'tram', 8: 'monorail', 9: 'ferry', 10: 'share_taxi', 15: 'train' };
const product = (cls) => t(`services.transit.kinds.${KIND[cls] ?? 'bus'}`);

async function motis(path, params, signal, feature, timeout = 20000) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ language: locale.split('-')[0], ...params })) if (v !== null && v !== undefined) q.set(k, Array.isArray(v) ? v.join(',') : String(v));
  const res = await askServer('motis', `${path}?${q}`, { signal }, { timeout, feature });
  if (!res.ok) throw new Error(t('services.departures.error.status', { status: res.status }));
  return res.json();
}

const at = ([lon, lat]) => `${lat.toFixed(5)},${lon.toFixed(5)}`;
const spot = (p) => (Number.isFinite(p?.lat) ? [p.lon, p.lat] : null);
const lineOf = (x) => x.displayName || x.routeShortName || x.routeLongName || x.tripShortName || '';

function departure(e) {
  const p = e.place ?? {};
  const planned = new Date(p.scheduledDeparture ?? p.departure ?? p.scheduledArrival);
  const cls = CLS[e.mode] ?? 5;
  return {
    time: planned,
    delay: e.realTime && p.departure ? Math.round((new Date(p.departure) - planned) / 60000) : null,
    line: lineOf(e), product: product(cls), cls, to: e.headsign || e.tripTo?.name || '',
    platform: p.track ?? p.scheduledTrack ?? '', platformId: p.stopId ?? '', platformPoint: spot(p),
    cancelled: !!(e.cancelled || e.tripCancelled),
    course: e.tripId ? { tripId: e.tripId, platformId: p.stopId ?? '', time: planned } : null,
  };
}

/** Abfahrten – Haltestelle in 300 m um den Punkt bzw. die Kennung aus einer früheren Antwort */
export async function departures(point, { stopId = null, when = null, limit = 40, signal, feature = null } = {}) {
  const d = await motis('api/v6/stoptimes', {
    ...(stopId ? { stopId } : { radius: 300, exactRadius: true }), center: at(point), n: limit, time: when?.toISOString(), withAlerts: false,
  }, signal, feature);
  const list = (d.stopTimes ?? []).map(departure).filter((x) => !Number.isNaN(+x.time));
  const first = d.stopTimes?.[0]?.place;
  if (!first && !stopId) return { stop: null, stopId: null, list: [] };
  return { stop: first?.name ?? null, stopId: stopId ?? first.parentId ?? first.stopId, list };
}

const lineString = (g) => (g?.points ? decodePolyline(g.points, g.precision ?? 6) : []);

/** Verlauf einer Fahrt → { coords, stops, index } wie efa.js */
export async function tripCourse(dep, { signal, feature = null } = {}) {
  const c = dep.course;
  if (!c?.tripId) throw new Error(t('services.departures.error.no_course'));
  const d = await motis('api/v6/trip', { tripId: c.tripId, joinInterlinedLegs: false }, signal, feature);
  const legs = (d.legs ?? []).filter((l) => l.mode !== 'WALK');
  if (!legs.length) throw new Error(t('services.departures.error.no_course'));
  const places = legs.flatMap((l, i) => [...(i ? [] : [l.from]), ...(l.intermediateStops ?? []), l.to]);
  const stops = places.map((p) => {
    const time = p.departure ?? p.arrival ?? p.scheduledDeparture ?? p.scheduledArrival;
    return { id: p.stopId ?? '', name: p.name ?? '', time: time ? new Date(time) : null, platform: p.track ?? p.scheduledTrack ?? '', point: spot(p) };
  });
  return { coords: legs.flatMap((l) => lineString(l.legGeometry)), stops, index: stops.findIndex((x) => x.id && x.id === c.platformId) };
}

/** Verbindungen → [[leg, …], …] im gemeinsamen Format (timetable/common.js buildRoute) */
export async function trips(from, to, { when = new Date(), arrive = false, classes = null, slow = false, signal, feature = null } = {}) {
  const modes = classes ? modesOf(classes) : [];
  const d = await motis('api/v6/plan', {
    fromPlace: at(from), toPlace: at(to), time: when.toISOString(), arriveBy: arrive, numItineraries: 5,
    transitModes: modes.length ? modes : null, additionalTransferTime: slow ? 5 : null, detailedTransfers: false,
  }, signal, feature, 30000);
  return (d.itineraries ?? []).filter((x) => x.legs?.some((l) => l.mode !== 'WALK')).map((x) => x.legs.map((l) => {
    const walk = l.mode === 'WALK', cls = walk ? null : CLS[l.mode] ?? 5;
    const all = walk ? [] : [l.from, ...(l.intermediateStops ?? []), l.to];
    const stops = all.map((p, i) => {
      const time = i === all.length - 1 ? p.arrival ?? p.scheduledArrival : p.departure ?? p.scheduledDeparture ?? p.arrival;
      return { name: p.name ?? '', time: time ? new Date(time) : null, platform: p.track ?? p.scheduledTrack ?? '', point: spot(p) };
    });
    const planned = new Date(l.scheduledStartTime ?? l.startTime), start = new Date(l.startTime);
    const line = lineString(l.legGeometry);
    const name = (p, end) => (/^(START|END)$/.test(p?.name ?? '') ? '' : p?.name ?? end);
    return {
      walk, cls, line: walk ? '' : lineOf(l), product: walk ? '' : product(cls), to_: l.headsign ?? '',
      from: name(l.from, ''), to: name(l.to, ''), dep: start, arr: new Date(l.endTime), planned, plannedArr: new Date(l.scheduledEndTime ?? l.endTime),
      delay: l.realTime ? Math.round((start - planned) / 60000) : null,
      platform: l.from?.track ?? l.from?.scheduledTrack ?? '', platformTo: l.to?.track ?? l.to?.scheduledTrack ?? '',
      stops: Math.max(0, all.length - 1), stopList: stops, steps: [], distance: Math.round(l.distance ?? 0), duration: l.duration ?? 0,
      coords: line.length > 1 ? line : [spot(l.from), ...stops.map((s) => s.point), spot(l.to)].filter(Boolean),
      course: !walk && l.tripId ? { tripId: l.tripId, platformId: l.from?.stopId ?? '', time: planned } : null,
    };
  }));
}

const plain = (s) => String(s ?? '').toLowerCase().replace(/[\s-]+/g, '');

/**
 * Linien mit dieser Nummer, die in der Gegend abfahren: Abfahrten im Umkreis zu einer Tageszeit, zu der sie fahren
 * (nachts die des nächsten Vormittags) → [{ id, ref, cls, from, to, operator, dir, dep }], je Richtung eine mit ihrem häufigsten Ziel.
 */
export async function findLines({ ref, classes }, point, { signal, feature = null } = {}) {
  // Ortszeit grob aus der Länge (15° je Stunde): die Uhr des Geräts kann in einer anderen Zeitzone stehen
  const when = new Date(), shift = Math.round(point[0] / 15);
  const hour = (when.getUTCHours() + shift + 24) % 24;
  if (hour < 7 || hour >= 20) when.setTime(+when + ((9 - hour + 24) % 24) * 3600e3);
  const modes = classes ? modesOf(classes) : [];
  const found = new Map();
  for (const [radius, n] of [[1200, 150], [4000, 300]]) {
    const d = await motis('api/v6/stoptimes', { center: at(point), radius, exactRadius: true, n, time: when.toISOString(), mode: modes.length ? modes : null, withAlerts: false }, signal, feature, 30000);
    for (const e of d.stopTimes ?? []) {
      if (![e.displayName, e.routeShortName].some((x) => plain(x) === plain(ref))) continue;
      const to = e.tripTo?.name ?? e.headsign ?? '', dir = e.directionId ?? null;
      // Varianten mit anderem Ende gehören zur selben Richtung; ohne Angabe der Richtung zählen Anfang und Ende
      const key = `${e.agencyName}|${dir ?? `${plain(e.tripFrom?.name)}|${plain(to)}`}`;
      const dep = departure(e), had = found.get(key);
      if (had) {
        had.n += 1;
        const way = had.ways.get(to) ?? { n: 0, to, from: e.tripFrom?.name ?? '', dep };
        way.n += 1;
        had.ways.set(to, way);
        continue;
      }
      if (dep.course) found.set(key, { id: `motis|${e.tripId}`, ref: lineOf(e), cls: dep.cls, operator: e.agencyName ?? '', dir, n: 1, ways: new Map([[to, { n: 1, to, from: e.tripFrom?.name ?? '', dep }]]) });
    }
    if (found.size) break;
  }
  const list = [...found.values()].sort((a, b) => b.n - a.n);
  return list.filter((x) => x.operator === list[0].operator).slice(0, 6).map(({ n, ways, ...x }) => {
    const { to, from, dep } = [...ways.values()].filter((w) => w.dep.course).sort((a, b) => b.n - a.n)[0];
    return { ...x, from, to, dep, samples: [...ways.values()].map((w) => w.dep).filter((d) => d.course) };
  });
}

export const lineCourse = async (item, opts) => ({ ...await tripCourse(item.dep, opts), index: -1 });

/** Je Ziel der Richtung eine Fahrt, aus der Suche → wie lineDepartures */
export const lineSamples = async (item) => item.samples ?? [];

/** Nächste Abfahrten einer Linie aus findLines an einem ihrer Halte { id }, nur in ihre Richtung (o.fits: nur passende) */
export async function lineDepartures(item, stop, { fits = () => true, signal, feature = null } = {}) {
  const d = await motis('api/v6/stoptimes', { stopId: stop.id, n: 100, withAlerts: false }, signal, feature);
  return (d.stopTimes ?? []).filter((e) => plain(lineOf(e)) === plain(item.ref)
    && (item.dir !== null && e.directionId !== undefined ? e.directionId === item.dir : plain(e.tripTo?.name ?? e.headsign) === plain(item.to)))
    .map(departure).filter((x) => x.course && !Number.isNaN(+x.time) && fits(x));
}
