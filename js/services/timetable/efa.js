/**
 * Fahrplan-Anbieter EFA der NVBW (EFA-BW, offen, ohne Schlüssel, direkt aus dem Browser): Abfahrten an einer
 * Haltestelle, Verlauf einer Fahrt und Verbindungen von A nach B. Fahrpläne in ganz Deutschland (DELFI), mit Echtzeit,
 * wo die Verkehrsbetriebe sie liefern. Schnittstelle wie hafas.js und trias.js, ausgewählt in timetable/index.js.
 *
 *   Haltestelle   aus dem IFOPT-Schlüssel des OSM-Steigs („de:03152:33853::B“
 *                 → Haltestelle „de:03152:33853“), sonst die nächste in
 *                 300 m um den Punkt, gleicher Name bevorzugt
 *   Steig         die EFA nennt ihre Steige mit demselben Schlüssel – so
 *                 lassen sich die Abfahrten dieser Seite herausfiltern
 *
 * Verbindungen kommen ohne Verlauf und Fußweg-Texte (genC/genP = 0: rund 3 s statt 9 s, ein Drittel der Daten) –
 * von Halt zu Halt. Den echten Verlauf lädt timetable/index.js refineJourney() nur für die gewählte Verbindung nach.
 */
import { askServer } from '../servers.js';
import { cum, samePlatform } from './common.js';
import { t, lang, FALLBACK } from '../../core/i18n.js';

export const id = 'efa';
const COORD = 'WGS84[dd.ddddd]';

async function efa(path, params, signal, feature = null, lines = null) {
  const res = await askServer('efa', `${path}?${new URLSearchParams({ outputFormat: 'rapidJSON', ...(lang === FALLBACK ? {} : { language: lang.split('_')[0] }), ...params })}${(lines ?? []).map((l) => `&line=${encodeURIComponent(l)}`).join('')}`, { signal }, { timeout: 20000, feature });
  if (!res.ok) throw new Error(t('services.departures.error.status', { status: res.status }));
  return res.json();
}

/** Date → Datum und Uhrzeit für die EFA (Ortszeit) */
function efaTime(when) {
  const pad = (n) => String(n).padStart(2, '0');
  return {
    itdDate: `${when.getFullYear()}${pad(when.getMonth() + 1)}${pad(when.getDate())}`,
    itdTime: `${pad(when.getHours())}${pad(when.getMinutes())}`,
  };
}

/** Haltestelle der EFA zum Punkt → Kennung oder null */
async function stopNear([lon, lat], name, signal, feature) {
  const d = await efa('XML_COORD_REQUEST', {
    coord: `${lon.toFixed(5)}:${lat.toFixed(5)}:${COORD}`, coordOutputFormat: COORD,
    inclFilter: '1', type_1: 'STOP', radius_1: '300', max: '8',
  }, signal, feature);
  const list = d.locations ?? [];
  const low = (name ?? '').toLowerCase();
  return (low && list.find((l) => l.name?.toLowerCase().includes(low)))?.id ?? list[0]?.id ?? null;
}

/** Halt der EFA → { name, place: Ort ohne Zusatz in Klammern } */
const wayStop = (x) => ({ name: x.parent?.name ?? x.name ?? '', place: (x.parent?.parent?.name ?? '').replace(/\s*\(.*/, '') });

/** Abfahrt der EFA → gemeinsames Format; `way`: Halte ab hier, wenn mit angefragt */
function departure(e) {
  const t = e.transportation ?? {};
  const planned = new Date(e.departureTimePlanned);
  const est = e.departureTimeEstimated ? new Date(e.departureTimeEstimated) : null;
  const train = t.properties?.trainType;
  const cls = t.product?.class ?? null;
  return {
    time: planned,
    delay: est ? Math.round((est - planned) / 60000) : null,
    line: t.disassembledName ?? (train ? `${train} ${t.properties?.trainNumber ?? ''}`.trim() : null) ?? t.number ?? t.name ?? '',
    product: t.product?.name ?? '',
    cls,
    to: t.destination?.name ?? '',
    platform: e.location?.properties?.platformName ?? e.location?.properties?.platform ?? e.location?.disassembledName ?? '',
    platformId: e.location?.id ?? '',
    // Lage des Steigs – daran erkennt WMap die Seite, die angetippt wurde
    platformPoint: e.location?.coord ? [e.location.coord[1], e.location.coord[0]] : null,
    cancelled: !!e.isCancelled,
    ...(e.onwardLocations?.length ? { way: [e.location ?? {}, ...e.onwardLocations].map(wayStop) } : {}),
    course: t.id && t.properties?.tripCode != null
      ? { lineId: t.id, tripCode: t.properties.tripCode, platformId: e.location?.id ?? '', time: planned } : null,
  };
}

/**
 * Abfahrten → { stop, stopId, list: [{ time, delay, line, product, cls, to, platform, platformId, platformPoint, cancelled, course }] }
 * @param o.ifopt   IFOPT des angetippten Steigs (OSM „ref:IFOPT“), wenn bekannt
 * @param o.stopId  Kennung aus einer früheren Antwort – spart das Suchen der Haltestelle
 * @param o.when    ab dieser Zeit (Date), sonst ab jetzt
 */
export async function departures(point, { name = '', ifopt = '', stopId = null, when = null, limit = 40, signal, feature = null } = {}) {
  const parts = ifopt.split(':');
  const fromIfopt = parts.length >= 3 && parts[0] === 'de' ? parts.slice(0, 3).join(':') : null;
  const ask = (stop) => efa('XML_DM_REQUEST', {
    name_dm: stop, type_dm: 'any', mode: 'direct', useRealtime: '1', limit: String(limit), depType: 'stopEvents',
    coordOutputFormat: COORD, ...(when ? { ...efaTime(when), itdDateTimeDepArr: 'dep' } : {}),
  }, signal, feature);
  let stop = stopId ?? fromIfopt ?? await stopNear(point, name, signal, feature);
  if (!stop) return { stop: null, stopId: null, list: [] };
  let d = await ask(stop);
  // Der IFOPT aus OSM passt nicht immer zur EFA (anderer Kreis) – dann über die Lage
  if (!d.stopEvents?.length && fromIfopt) {
    stop = await stopNear(point, name, signal, feature);
    if (stop) d = await ask(stop);
  }
  const list = (d.stopEvents ?? []).map(departure).filter((x) => !Number.isNaN(+x.time));
  return { stop: d.locations?.[0]?.name ?? stop, stopId: stop, list };
}

/**
 * Verlauf einer Fahrt (dep.course aus departures() oder einem Abschnitt von trips()): Linie auf der Karte und alle Halte
 * mit Zeiten – eine Anfrage, rund ⅕ s, ohne OpenStreetMap.
 * → { coords: [[lon, lat]], stops: [{ name, point, time, platform, id }], index }
 *   index: dieser Halt in der Folge (−1, wenn nicht gefunden)
 */
export async function tripCourse(dep, { signal, feature = null } = {}) {
  const c = dep.course;
  if (!c) throw new Error(t('services.departures.error.no_course'));
  const pad = (n) => String(n).padStart(2, '0');
  const when = c.time;
  const d = await efa('XML_STOPSEQCOORD_REQUEST', {
    coordOutputFormat: COORD, line: c.lineId, stop: c.platformId, tripCode: String(c.tripCode),
    date: `${when.getFullYear()}${pad(when.getMonth() + 1)}${pad(when.getDate())}`, time: `${pad(when.getHours())}${pad(when.getMinutes())}`,
    tStOTType: 'all', useRealtime: '1',
  }, signal, feature);
  const leg = d.leg;
  if (!leg?.stopSequence?.length) throw new Error(t('services.departures.error.no_course'));
  const stops = leg.stopSequence.map((x) => {
    const tm = x.departureTimeEstimated ?? x.departureTimePlanned ?? x.arrivalTimeEstimated ?? x.arrivalTimePlanned;
    return {
      id: x.id ?? '', name: x.parent?.name ?? x.name ?? '', time: tm ? new Date(tm) : null,
      platform: x.properties?.platform ?? '', point: x.coord ? [x.coord[1], x.coord[0]] : null,
    };
  });
  const index = stops.findIndex((x) => samePlatform(x.id, c.platformId) || samePlatform(x.id.split('::')[0], c.platformId.split('::')[0]));
  return { coords: (leg.coords ?? []).map(([lat, lon]) => [lon, lat]), stops, index };
}

/* ── Linie nach Nummer ────────────────────────────────────────────────────── */

const plain = (x) => String(x ?? '').toLowerCase().replace(/[\s-]+/g, '');
const fold = (x) => ` ${String(x ?? '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9äöüßà-ÿ]+/g, ' ').trim()} `;
const NEAR = ['8000', '60'], WIDE = ['30000', '400'];   // Umkreis in m und Zahl der Haltestellen
const CHECK = 8;                 // so viele Linien höchstens auf ihre Halte prüfen

/**
 * Linien mit dieser Nummer in der Gegend → [{ id, ref, cls, from, to, operator, lines, stops }], je Richtung eine.
 *
 * Die EFA nennt alle Linien „154“ in Deutschland (rund 70 KB). Welche davon hier fährt: Ihr Ziel oder ihre Beschreibung
 * nennt einen Ort der 60 nächsten Haltestellen, und ihre Halte liegen dort. Der Ort muss kein Halt sein,
 * an dem gerade etwas fährt – so gibt es die Linie auch nachts. Fährt in der Nähe keine, gilt die nächste im weiten Umkreis.
 */
export async function findLines({ ref, classes }, [lon, lat], { signal, feature = null } = {}) {
  const around = ([radius, max]) => efa('XML_COORD_REQUEST', { coord: `${lon.toFixed(5)}:${lat.toFixed(5)}:${COORD}`, coordOutputFormat: COORD, inclFilter: '1', type_1: 'STOP', radius_1: radius, max }, signal, feature);
  const [all, near] = await Promise.all([
    efa('XML_SERVINGLINES_REQUEST', { mode: 'line', lineName: ref, mergeDir: '0', lineReqType: '1' }, signal, feature),
    around(NEAR),
  ]);
  let stops, towns;
  const reach = (d) => {
    stops = new Map((d.locations ?? []).map((l) => [l.id, l.coord ? [l.coord[1], l.coord[0]] : null]));
    towns = [...new Set((d.locations ?? []).map((l) => fold(l.parent?.name)).filter((x) => x.trim().length > 2))];
  };
  reach(near);
  // „rbb:49A00:L:H:j27“: Netz, Linie, Ergänzung, Richtung, Fahrplanjahr – Ergänzungen und die Fahrpläne zweier Jahre gehören zusammen
  const groups = new Map();
  for (const l of all.lines ?? []) {
    if (!l.name || ![l.number, l.disassembledName].some((x) => plain(x) === plain(ref))) continue;
    if (classes && !classes.includes(l.product?.class)) continue;
    const parts = l.id.split(':');
    const key = parts.slice(0, -1).join(':');
    if (!groups.has(key)) groups.set(key, { key, line: parts.slice(0, 2).join(':'), ids: [], l });
    const g = groups.get(key);
    g.ids.push(l.id);
    g.l = l;
    g.text = fold(`${l.description ?? ''} ${l.destination?.name ?? ''}`);
  }
  const list = [...groups.values()];
  if (!list.length) return [];
  const named = () => list.filter((g) => towns.some((x) => g.text.includes(x)));
  const courses = new Map();     // Halte je Linie, einmal geholt
  // Halte der Linien holen, beide Richtungen und Varianten zusammen: zuerst die, die einen Ort von hier nennen
  const check = (from) => {
    const wanted = [...new Set(from.map((g) => g.line))].slice(0, CHECK);
    return Promise.all(wanted.flatMap((line) => list.filter((g) => g.line === line).slice(0, 4)).map(async (g) => {
      if (!courses.has(g.key)) courses.set(g.key, efa('XML_LINESTOP_REQUEST', { line: g.ids.at(-1), allStopInfo: '0' }, signal, feature).catch((err) => { if (signal?.aborted) throw err; return null; }));
      const d = await courses.get(g.key);
      const seq = (d?.locationSequence ?? []).map((x) => ({ id: x.id, name: x.name, town: fold(x.parent?.name), point: stops.get(x.id) ?? null }));
      // In Großstädten sind die 60 nächsten Halte nur ein Viertel: Der Ort zählt auch, aber weniger
      return { ...g, seq, hits: seq.reduce((n, x) => n + (stops.has(x.id) ? 5 : towns.includes(x.town) ? 1 : 0), 0) };
    }));
  };
  const lookup = async () => {
    const first = named(), got = await check(first);
    return got.some((g) => g.hits) ? got : check(list.filter((g) => !first.includes(g)));
  };
  let checked = stops.size ? await lookup() : [];
  const wide = !checked.some((g) => g.hits);
  if (wide) {
    reach(await around(WIDE));
    if (!stops.size) return [];
    checked = await lookup();
  }
  const order = [...stops.keys()];
  if (wide) {
    // Im weiten Umkreis gibt es mehrere Linien dieser Nummer: Es bleibt die, deren Halt am nächsten liegt
    const nearest = (g) => { const i = order.findIndex((id) => g.seq.some((x) => x.id === id)); return i < 0 ? Infinity : i; };
    const first = checked.map((g) => [nearest(g), g]).sort((a, b) => a[0] - b[0])[0];
    checked = first && first[0] < Infinity ? checked.filter((g) => g.line === first[1].line) : [];
  }
  const best = Math.max(0, ...checked.map((g) => g.hits));
  if (!best) return [];
  const seen = new Map();
  const found = checked.filter((g) => g.hits && g.hits >= best / 3 && g.seq.length > 1).sort((a, b) => b.hits - a.hits).filter((g) => {
    const dir = g.key.split(':').at(-1);
    const had = seen.get(`${g.line}|${dir}`) ?? seen.get(`${dir}|${g.seq[0].name}|${g.seq.at(-1).name}`);
    if (had) { if (had.line === g.line) had.ids.push(...g.ids); return false; }
    seen.set(`${g.line}|${dir}`, g).set(`${dir}|${g.seq[0].name}|${g.seq.at(-1).name}`, g);
    return true;
  }).slice(0, 6).map((g) => ({
    id: `efa|${g.key}`, ref: g.l.number ?? ref, cls: g.l.product?.class ?? null, from: g.seq[0].name, to: g.seq.at(-1).name,
    operator: g.l.operator?.name ?? '', lines: g.ids, stops: g.seq, near: order.find((id) => g.seq.some((x) => x.id === id)) ?? null,
  }));
  // Linien mit Wendeschleife nennen für beide Richtungen dieselben Halte: dann gilt das häufigste Ziel der nächsten Fahrten
  await Promise.all(found.filter((x) => x.near && found.some((y) => y !== x && y.to === x.to)).map(async (x) => {
    const count = new Map();
    for (const dep of await board(x, x.near, null, signal, feature).catch(() => [])) count.set(dep.to, (count.get(dep.to) ?? 0) + 1);
    const top = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (top) Object.assign(x, { to: top, from: '' });
  }));
  return found;
}

/** Fahrten der Linie (nur ihre Richtung) an einer Haltestelle, ab `when` oder jetzt; `way`: mit den folgenden Halten */
async function board(item, stopId, when, signal, feature, { limit = 20, way = false } = {}) {
  const d = await efa('XML_DM_REQUEST', {
    name_dm: stopId.split(':').slice(0, 3).join(':'), type_dm: 'any', mode: 'direct', useRealtime: '1', limit: String(limit), depType: 'stopEvents',
    coordOutputFormat: COORD, ...(when ? { ...efaTime(when), itdDateTimeDepArr: 'dep' } : {}), ...(way ? { includeCompleteStopSeq: '1' } : {}),
  }, signal, feature, item.lines);
  return (d.stopEvents ?? []).map(departure).filter((x) => x.course && item.lines.includes(x.course.lineId));
}

/** Verlauf einer Linie aus findLines: der ihrer nächsten Fahrt, fährt sie gerade nicht, der eines Werktags → wie tripCourse */
export async function lineCourse(item, { signal, feature = null } = {}) {
  const at = (part) => item.stops[Math.floor((item.stops.length - 1) * part)].id;
  const near = item.near ?? at(0);
  // Zuerst der nächste Tag am Halt in der Gegend, dann gewöhnliche Werktage dort (Feiertage, Wochenende), dann entlang der Linie
  for (const load of [() => [board(item, near, null, signal, feature)], () => [lineSamples(item, { id: near }, { signal, feature })],
    () => [0, 0.25, 0.5, 0.75].map((part) => lineSamples(item, { id: at(part) }, { signal, feature }))]) {
    const lists = await Promise.all(load());
    const list = (lists.find((l) => l.some((x) => !x.cancelled)) ?? []).filter((x) => !x.cancelled);
    const dep = list.find((x) => plain(x.to).endsWith(plain(item.to))) ?? list[0];
    if (dep) return { ...await tripCourse(dep, { signal, feature }), index: -1 };      // -1: ganze Linie zeigen, nicht ab hier
  }
  throw new Error(t('services.departures.error.no_course'));
}

const DAYS = 5;

/**
 * Nächste Abfahrten einer Linie aus findLines an einem ihrer Halte { id }, nur in ihre Richtung. Die EFA schaut etwa einen Tag voraus:
 * Kommt da zu wenig (Wochenende, Feiertage), fragt WMap die folgenden Tage dazu.
 * @param o.fits  nur Fahrten, für die das gilt (Ziel oder Weg)
 */
export async function lineDepartures(item, stop, { want = 8, fits = () => true, signal, feature = null } = {}) {
  const found = new Map(), now = Date.now();
  const add = (list) => { for (const x of list) if (+x.time + (x.delay ?? 0) * 60000 >= now - 30000 && fits(x)) found.set(`${x.course.tripCode}|${+x.time}`, x); };
  add(await board(item, stop.id, null, signal, feature, { way: true }));
  if (found.size < want) {
    const days = Array.from({ length: DAYS - 1 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i + 1); d.setHours(3, 0, 0, 0); return d; });
    const lists = await Promise.all(days.map((d) => board(item, stop.id, d, signal, feature, { way: true })));
    for (const list of lists) if (found.size < want) add(list);
  }
  return [...found.values()].sort((a, b) => a.time - b.time);
}

/**
 * Fahrten zweier gewöhnlicher Dienstage (in gut zwei und gut sieben Wochen, damit einer außerhalb der Ferien liegt) → wie lineDepartures.
 * Sie zeigen alle Ziele und Wege einer Linie, auch wenn heute nur ein Teil davon fährt.
 */
export async function lineSamples(item, stop, { signal, feature = null } = {}) {
  const days = [14, 49].map((n) => { const d = new Date(); d.setDate(d.getDate() + n + ((9 - d.getDay()) % 7)); d.setHours(5, 0, 0, 0); return d; });
  const lists = await Promise.all(days.map((d) => board(item, stop.id, d, signal, feature, { limit: 40, way: true }).catch((err) => { if (signal?.aborted) throw err; return []; })));
  return lists.flat();
}

/* ── Verbindungen von A nach B ──────────────────────────────────────────── */

const TURN = {
  LEFT: 'left', RIGHT: 'right', SLIGHT_LEFT: 'slight_left', SLIGHT_RIGHT: 'slight_right',
  SHARP_LEFT: 'sharp_left', SHARP_RIGHT: 'sharp_right', STRAIGHT: 'straight', UTURN: 'uturn',
};

/** Fußweg-Beschreibung der EFA → [{ text, distance }] (gleiche Richtung ohne Namen zusammengefasst) */
function walkSteps(l) {
  const out = [];
  const straight = t('services.departures.walk.straight_on');
  for (const p of l.pathDescriptions ?? []) {
    if (/ORIGIN|DESTINATION/.test(p.manoeuvre ?? '')) continue;
    const turn = p.manoeuvre === 'TURN' || /LEFT|RIGHT|UTURN/.test(p.turnDirection ?? '') ? TURN[p.turnDirection] : null;
    const name = (p.name ?? '').trim();
    const text = turn && name ? t(`services.departures.walk.${turn}.into`, { name }) : turn ? t(`services.departures.walk.${turn}.turn`) : name || straight;
    const last = out.at(-1);
    if (last && !name && !turn && last.text === straight) { last.distance += p.distance ?? 0; continue; }
    out.push({ text, distance: p.distance ?? 0 });
  }
  return out;
}

/** Halte einer Fahrt → [{ name, time, platform }] */
function stopList(l) {
  return (l.stopSequence ?? []).map((x, i, all) => {
    const t = i === all.length - 1 ? (x.arrivalTimeEstimated ?? x.arrivalTimePlanned) : (x.departureTimeEstimated ?? x.departureTimePlanned ?? x.arrivalTimePlanned);
    return {
      name: x.parent?.name ?? x.name ?? '', time: t ? new Date(t) : null, platform: x.properties?.platform ?? x.disassembledName ?? '',
      point: x.coord ? [x.coord[1], x.coord[0]] : null,
    };
  });
}

/**
 * Verlauf eines Abschnitts. Manche Fahrten liefert die EFA nur mit Start und
 * Ziel – eine Luftlinie. Dann von Halt zu Halt.
 */
function legCoords(l, stops) {
  const line = (l.coords ?? []).map(([lat, lon]) => [lon, lat]);
  const pts = stops.map((s) => s.point).filter(Boolean);
  if (line.length < 3 && pts.length > line.length) return pts;
  // Ohne Verlauf und ohne Halte (Fußweg): Anfang und Ende des Abschnitts
  if (line.length < 2) {
    const p = (x) => (x?.coord ? [x.coord[1], x.coord[0]] : null);
    const ends = [p(l.origin), p(l.destination)].filter(Boolean);
    return ends.length === 2 ? ends : line;
  }
  // Kaputter Verlauf (bei FlixBus z. B. 870 km für 56 km Fahrt): viel länger
  // als die Fahrt selbst → dann von Halt zu Halt
  const len = cum(line).at(-1) ?? 0;
  const direct = pts.length > 1 ? cum(pts).at(-1) : line.length > 1 ? cum([line[0], line.at(-1)]).at(-1) : 0;
  const expect = Math.max(l.distance || 0, direct, 2000);
  if (len > 2.5 * expect) return pts.length > 1 ? pts : [line[0], line.at(-1)];
  return line;
}

const WALK = /footpath|fußweg|walk/i;

/** Abschnitte einer Verbindung der EFA → legs im gemeinsamen Format (timetable/common.js buildRoute) */
function parseLegs(j) {
  return (j.legs ?? []).map((l) => {
    const tr = l.transportation ?? {};
    const cls = tr.product?.class ?? null;
    const walk = !tr.product || WALK.test(tr.product?.name ?? '') || cls === 99 || cls === 100;
    const time = (x, k) => new Date(x?.[`${k}TimeEstimated`] ?? x?.[`${k}TimePlanned`]);
    const train = tr.properties?.trainType;
    const stops = walk ? [] : stopList(l);
    const planned = new Date(l.origin?.departureTimePlanned);
    return {
      walk, cls,
      // Fernzüge heißen „ICE 783“, die EFA hat dafür keine Kurzform
      line: walk ? '' : (tr.disassembledName ?? (train ? `${train} ${tr.properties?.trainNumber ?? ''}`.trim() : null) ?? tr.number ?? tr.name ?? ''),
      product: walk ? '' : (tr.product?.name ?? ''),
      to_: tr.destination?.name ?? '',
      from: l.origin?.parent?.name && l.origin.type === 'platform' ? l.origin.parent.name : (l.origin?.name ?? ''),
      to: l.destination?.parent?.name && l.destination.type === 'platform' ? l.destination.parent.name : (l.destination?.name ?? ''),
      dep: time(l.origin, 'departure'), arr: time(l.destination, 'arrival'),
      planned, plannedArr: new Date(l.destination?.arrivalTimePlanned),
      delay: l.origin?.departureTimeEstimated ? Math.round((new Date(l.origin.departureTimeEstimated) - planned) / 60000) : null,
      platform: l.origin?.properties?.platformName ?? l.origin?.properties?.platform ?? '',
      platformTo: l.destination?.properties?.platformName ?? l.destination?.properties?.platform ?? '',
      stops: Math.max(0, (l.stopSequence?.length ?? 1) - 1),
      stopList: stops,
      steps: walk ? walkSteps(l) : [],
      distance: l.distance ?? 0,
      duration: l.duration ?? 0,
      coords: legCoords(l, stops),
      course: !walk && tr.id && tr.properties?.tripCode != null
        ? { lineId: tr.id, tripCode: tr.properties.tripCode, platformId: l.origin?.id ?? '', time: planned } : null,
    };
  });
}

/**
 * Verbindungen → [[leg, …], …] (Rohdaten, Auswahl und Route in timetable/index.js)
 * @param o.classes  erlaubte Produktklassen, null: alle
 * @param o.slow     mehr Zeit zum Umsteigen
 */
export async function trips(from, to, { when = new Date(), arrive = false, classes = null, slow = false, signal, feature = null } = {}) {
  const modes = classes ? { ptOptionsActive: '1', includedMeans: 'checkbox', ...Object.fromEntries(classes.map((c) => [`inclMOT_${c}`, '1'])) } : {};
  const d = await efa('XML_TRIP_REQUEST2', {
    coordOutputFormat: COORD,
    type_origin: 'coord', name_origin: `${from[0].toFixed(5)}:${from[1].toFixed(5)}:${COORD}`,
    type_destination: 'coord', name_destination: `${to[0].toFixed(5)}:${to[1].toFixed(5)}:${COORD}`,
    ...efaTime(when),
    itdTripDateTimeDepArr: arrive ? 'arr' : 'dep', calcNumberOfTrips: '5', useRealtime: '1',
    // Ohne Verläufe und Fußweg-Texte – die kommen per refineJourney()
    genC: '0', genP: '0',
    ...modes, ...(slow ? { changeSpeed: 'slow' } : {}),
  }, signal, feature);
  return (d.journeys ?? []).map(parseLegs);
}
