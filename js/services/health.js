/**
 * Health Connect (nur in der Android-App): Trainings anderer Apps – Fitbit,
 * Samsung Health, Strava, Google Fit … – mit ihren Routen als Wege
 * übernehmen. Die Arbeit macht das eigene Tauri-Plugin
 * (src-tauri/plugins/health, Kotlin); im Browser gibt es das nicht.
 *
 *   healthStatus()     { available, reason, read, routes } – was freigegeben ist
 *   healthRequest()    Freigabe-Dialog von Health Connect
 *   healthSettings(t)  Einstellungen öffnen: 'health' (Freigaben von WMap in
 *                      Health Connect), 'app' (App-Info), 'location'
 *   healthSessions()   Freigabe prüfen bzw. erfragen, dann alle Trainings
 *   importHealth(list) Routen holen und als Wege speichern – schon
 *                      übernommene (gleiche ID oder gleicher Weg) nicht doppelt,
 *                      gelöschte nicht wieder (tracks.js healthGone);
 *                      dazu die Messwerte (Puls, Frequenz, Leistung) je Punkt
 *   fillHealthValues() Messwerte für früher übernommene Wege nachladen
 *   syncHealth()       Neues holen – von Hand oder automatisch beim Öffnen
 *                      (healthSync.auto, Seite „Sicherung & Synchronisation“)
 *
 * Routen fremder Apps gibt Health Connect nur mit „Immer erlauben“ ohne
 * Rückfrage heraus; sonst fragt es je Training nach. Lehnt man einmal ab,
 * fragt der Import für den Rest nicht mehr und zählt sie nur.
 */
import { tracks, buildTrack, guessProfile, sameTrack, defaultName, healthGone, healthTrackId, bulk } from '../data/tracks.js';
import { incoming } from '../data/incoming.js';
import { local, inSw } from '../data/store.js';
import { tauri } from '../core/tauri.js';
import { t } from '../core/i18n-text.js';

// Im Service Worker über die Brücke der App (core/tauri.js) – dort erst nach tauri.ready() bekannt
const available = () => tauri.here && /Android/i.test(navigator.userAgent);
export const healthAvailable = available();

const call = (cmd, args = {}) => tauri.invoke(`plugin:health|${cmd}`, args);
const READ = 'android.permission.health.READ_EXERCISE';
const ROUTES = 'android.permission.health.READ_EXERCISE_ROUTES';
const VALUES = 'android.permission.health.READ_HEART_RATE';
// Einmal von selbst nach den neuen Rechten (Messwerte) fragen – danach nur noch über den Dialog
const ASKED = 'wmap.health.asked';

/** Art des Trainings (Health Connect) → Profil in WMap; sonst am Tempo erkennen */
const PROFILE = { biking: 'bike', hiking: 'hike', walking: 'walk', running: 'foot' };

/** Art des Trainings (Namen wie in Health Connect): Symbol (Material Symbols); der Name steht unter services.health.types */
const TYPES = {
  walking: 'directions_walk', hiking: 'hiking', snowshoeing: 'snowshoeing',
  running: 'directions_run', running_treadmill: 'directions_run',
  biking: 'directions_bike', biking_stationary: 'pedal_bike',
  wheelchair: 'accessible', skating: 'roller_skating', ice_skating: 'ice_skating',
  skiing: 'downhill_skiing', snowboarding: 'snowboarding',
  rowing: 'rowing', rowing_machine: 'rowing', paddling: 'kayaking',
  sailing: 'sailing', surfing: 'surfing', scuba_diving: 'scuba_diving',
  swimming_open_water: 'pool', swimming_pool: 'pool', water_polo: 'pool',
  paragliding: 'paragliding', rock_climbing: 'landscape', golf: 'golf_course',
  frisbee_disc: 'sports', soccer: 'sports_soccer', football_american: 'sports_football',
  football_australian: 'sports_football', rugby: 'sports_rugby',
  basketball: 'sports_basketball', volleyball: 'sports_volleyball', handball: 'sports_handball',
  baseball: 'sports_baseball', softball: 'sports_baseball', cricket: 'sports_cricket',
  tennis: 'sports_tennis', table_tennis: 'sports_tennis', badminton: 'sports_tennis',
  squash: 'sports_tennis', racquetball: 'sports_tennis',
  ice_hockey: 'sports_hockey', roller_hockey: 'sports_hockey',
  martial_arts: 'sports_martial_arts', boxing: 'sports_mma', fencing: 'sports_kabaddi',
  dancing: 'music_note', gymnastics: 'sports_gymnastics', yoga: 'self_improvement',
  pilates: 'self_improvement', stretching: 'accessibility_new', meditation: 'self_improvement',
  guided_breathing: 'air', elliptical: 'fitness_center',
  stair_climbing: 'stairs', stair_climbing_machine: 'stairs',
  weightlifting: 'fitness_center', strength_training: 'fitness_center',
  calisthenics: 'fitness_center', high_intensity_interval_training: 'fitness_center',
  boot_camp: 'fitness_center', exercise_class: 'groups',
  workout: 'fitness_center', other_workout: 'fitness_center',
};
/**
 * Trainings ohne Strecke (Geräte, Halle). Manche Apps (Zepp) hängen trotzdem
 * eine leere Route mit Rückfrage an – die wird nicht erfragt und nicht als
 * „nicht freigegeben“ gezählt.
 */
const INDOOR = new Set(['running_treadmill', 'biking_stationary', 'rowing_machine', 'elliptical', 'stair_climbing_machine',
  'workout', 'other_workout', 'weightlifting', 'strength_training', 'calisthenics', 'high_intensity_interval_training',
  'boot_camp', 'exercise_class', 'yoga', 'pilates', 'stretching', 'meditation', 'guided_breathing', 'swimming_pool',
  'gymnastics', 'dancing', 'martial_arts', 'boxing', 'fencing', 'table_tennis', 'badminton', 'squash', 'racquetball']);
const noRoute = (s) => s.route === 'none' || (s.route === 'consent' && INDOOR.has(s.type));

export const typeName = (type) => (TYPES[type] ? t(`services.health.types.${type}`) : (type ? type.replace(/_/g, ' ') : t('services.health.types.other_workout')));
export const typeIcon = (type) => TYPES[type] ?? 'fitness_center';

const APP_NAME = {
  'com.google.android.apps.fitness': 'Google Fit', 'com.fitbit.FitbitMobile': 'Fitbit',
  'com.sec.android.app.shealth': 'Samsung Health', 'com.strava': 'Strava', 'de.komoot.android': 'Komoot',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect', 'com.huawei.health': 'Huawei Health',
  'com.withings.wiscale2': 'Withings', 'com.polar.polarflow': 'Polar Flow', 'com.suunto.android': 'Suunto',
  'com.huami.watch.hmwatchmanager': 'Zepp', 'com.xiaomi.wearable': 'Mi Fitness', 'com.mi.health': 'Mi Fitness',
  'nodomain.freeyourgadget.gadgetbridge': 'Gadgetbridge', 'com.coros.coros': 'COROS', 'com.wahoofitness.fitness': 'Wahoo',
  'com.runtastic.android': 'adidas Running', 'com.nike.plusgps': 'Nike Run Club', 'cc.pacer.androidapp': 'Pacer',
  'com.google.android.apps.healthdata': 'Health Connect', 'com.oneplus.health': 'OHealth', 'com.heytap.health': 'HeyTap Health',
};
export const appName = (pkg) => APP_NAME[pkg] ?? pkg?.split('.').slice(-2).join('.') ?? '?';

/** Was freigegeben ist: read (Trainings), routes (Routen immer erlaubt) */
export async function healthStatus() {
  if (!available()) return { available: false, reason: t('services.health.error.android_only') };
  const st = await call('status');
  if (!st.available) {
    return { available: false, reason: st.sdkStatus === 2 ? t('services.health.error.update_needed') : t('services.health.error.not_on_device') };
  }
  const has = (p) => !!st.granted?.includes(p);
  return { available: true, read: has(READ), routes: has(ROUTES), values: has(VALUES) };
}

/** Freigabe-Dialog von Health Connect → wie healthStatus() */
export async function healthRequest() {
  await call('request_access');
  return healthStatus();
}

/** Beim ersten Aufruf true (gemerkt in localStorage) */
function once(key) {
  if (local.raw(key) === '2') return false;
  return local.setRaw(key, '2');
}

export const healthSettings = (target = 'health') => call('open_settings', { target });

/**
 * Alle Trainings (neueste zuerst). Ohne Freigabe erst der Dialog zu den
 * Berechtigungen (ui/permissions.js) – dort geht es zu Health Connect.
 */
export async function healthSessions({ days = 3650 } = {}) {
  let st = await healthStatus();
  if (!st.available) throw new Error(st.reason);
  if (!st.read) {
    const { showPermissions } = await import('../ui/permissions.js');
    await showPermissions({ reason: 'health' });
    st = await healthStatus();
    if (!st.read) throw new Error(t('services.health.error.no_access'));
  } else if (!st.values && once(ASKED)) {
    // Neu: Puls & Co. – einmal nachfragen, ablehnen ist in Ordnung
    await call('request_access').catch(() => {});
  }
  const { sessions } = await call('sessions', { days });
  return sessions.sort((a, b) => b.start - a.start);
}

/** „Rudern am Dienstagabend“ – das Wort aus der Art, der Rest wie bei eigenen Wegen */
const WORD = { running: 'run', running_treadmill: 'run', hiking: 'hike', biking: 'ride', walking: 'walk' };
const nameFor = (type, track) => defaultName(track.profile, track.start, WORD[type] ? t(`tracks.names.words.${WORD[type]}`) : typeName(type));

/** Schon übernommen (gleiche ID) oder übernommen und wieder gelöscht? – für den Überblick vor dem Import */
export async function knownHealthIds() {
  return new Set([...(await tracks.all()).map((t) => t.source?.health).filter(Boolean), ...healthGone.all()]);
}

/**
 * Trainings mit Route als Wege speichern. Eine abgelehnte Nachfrage bricht
 * nicht ab: die übrigen Routen mit Nachfrage werden nur gezählt (denied),
 * die ohne Nachfrage weiter übernommen.
 * → { added, known, dup, empty, denied }; onProgress(i, n)
 * `ask: false`: nie nachfragen (automatisch) – Routen mit Rückfrage zählen als denied
 */
export async function importHealth(sessions, { onProgress, ask: askFirst = true } = {}) {
  const have = await tracks.all();
  const seen = new Set([...have.map((t) => t.source?.health).filter(Boolean), ...healthGone.all()]);
  const out = { added: 0, known: 0, dup: 0, empty: 0, denied: 0 };
  let ask = askFirst;
  for (const [i, s] of sessions.entries()) {
    onProgress?.(i, sessions.length);
    if (i) incoming.note(`health:${sessions[i - 1].id}`, null);
    if (noRoute(s)) continue;
    if (seen.has(s.id)) { out.known += 1; continue; }
    if (s.route === 'consent' && !ask) { out.denied += 1; continue; }
    let points;
    try {
      ({ points } = await call('route', { id: s.id }));
    } catch (err) {
      // Das Plugin lehnt mit { message, code } ab – nicht nur mit Text
      if (!/nicht freigegeben|denied/i.test(`${err?.message ?? err} ${err?.code ?? ''}`)) throw err;
      out.denied += 1;
      ask = false;
      continue;
    }
    const profile = PROFILE[s.type] ?? null;
    let t = buildTrack(points.map(([lon, lat, , ms]) => [lon, lat, ms]), { kind: 'health', profile: profile ?? 'foot', name: '' });
    if (!t) { out.empty += 1; continue; }
    if (!profile) t = guessProfile(t);
    // Kennung aus dem Training, nicht gewürfelt: überall dieselbe (tracks.js healthTrackId)
    t = { ...t, id: healthTrackId(t.start, s.id), name: s.title || nameFor(s.type, t), source: { health: s.id, app: s.app, type: s.type } };
    // Puls & Co. kommen danach (fillHealthValues): Der Weg soll zuerst da sein
    // Derselbe Weg ist schon da (z. B. aus dem Ordner, von der alten App): nicht
    // doppelt – aber merken, dass er aus Health Connect kommt, damit er beim
    // nächsten Abruf als bekannt gilt und nicht wieder geholt wird. Auch einer,
    // der inzwischen (während des Holens) aus dem Ordner dazukam
    const twin = have.find((x) => sameTrack(x, t)) ?? await tracks.get(t.id).catch(() => null);
    if (twin) {
      if (!twin.source?.health) await tracks.put({ ...twin, source: { ...twin.source, ...t.source }, updated: Date.now() });
      out.dup += 1;
      continue;
    }
    await tracks.put(t);
    have.push(t);
    out.added += 1;
  }
  return out;
}

/**
 * Bei schon übernommenen Wegen die Art nachtragen (ältere Importe hatten sie
 * nicht) – und den erfundenen Namen („Spaziergang am …“ fürs Rudern)
 * passend machen, solange er nicht von Hand geändert ist.
 */
export async function fillHealthTypes(sessions) {
  const byId = new Map(sessions.map((s) => [s.id, s.type]));
  let n = 0;
  for (const t of await tracks.all()) {
    const type = byId.get(t.source?.health);
    if (!type) continue;
    const name = t.name === defaultName(t.profile, t.start) ? nameFor(type, t) : t.name;
    if (t.source.type === type && name === t.name) continue;
    await tracks.put({ ...t, name, source: { ...t.source, type } });
    n += 1;
  }
  return n;
}

/** Ein Training ansehen, bevor es übernommen ist (Zeile aus data/incoming.js) → Weg; wirft, wenn es keine Strecke gibt */
export async function peekHealth(s) {
  const { points } = await call('route', { id: s.id });
  const profile = PROFILE[s.type] ?? null;
  let t = buildTrack(points.map(([lon, lat, , ms]) => [lon, lat, ms]), { kind: 'health', profile: profile ?? 'foot', name: '' });
  if (!t) throw new Error('leer');
  if (!profile) t = guessProfile(t);
  return withValues({ ...t, id: healthTrackId(t.start, s.id), name: s.title || nameFor(s.type, t), source: { health: s.id, app: s.app, type: s.type } }, s.end);
}

/* ── Messwerte: Puls, Frequenz, Leistung je Punkt des Wegs ────────────────── */

/**
 * Messreihe [[ms, wert], …] → Wert zu jeder Zeit in `times` (ms): der
 * nächste Messwert höchstens `gap` entfernt, sonst null. Ohne Werte null.
 */
function sampleAt(series, times, gap = 60000) {
  if (!series?.length) return null;
  const s = [...series].sort((a, b) => a[0] - b[0]);
  let j = 0;
  const out = times.map((ms) => {
    while (j + 1 < s.length && Math.abs(s[j + 1][0] - ms) <= Math.abs(s[j][0] - ms)) j += 1;
    return Math.abs(s[j][0] - ms) <= gap && s[j][1] > 0 ? Math.round(s[j][1]) : null;
  });
  return out.some((v) => v !== null) ? out : null;
}

/**
 * Messwerte aus Health Connect an den Weg hängen (hr, cad, pow). Gibt es für
 * eine Art nichts, bleibt, was der Weg schon hatte. `end`: Ende des Trainings.
 */
async function withValues(t, end = t.end) {
  let v;
  try { v = await call('samples', { start: t.start - 60000, end: Math.max(end, t.end) + 60000 }); } catch { return t; }
  const times = (t.times ?? []).map((x) => t.start + x * 1000);
  const hr = sampleAt(v.hr, times);
  // Schritte (Laufen, Gehen) oder Tritte (Rad) – was die App liefert
  const cad = sampleAt(v.steps?.length ? v.steps : v.pedal, times);
  const pow = sampleAt(v.power, times);
  return {
    ...t, ...(hr ? { hr } : {}), ...(cad ? { cad } : {}), ...(pow ? { pow } : {}),
    source: { ...t.source, values: Date.now() },
  };
}

/**
 * Messwerte für einen früher übernommenen Weg nachladen und speichern (der
 * verbundene Ordner bekommt die neue GPX-Datei). → Weg mit neuen Werten, sonst null
 */
export async function refreshHealthValues(t) {
  const next = await withValues(t);
  if (next === t) return null;
  const found = ['hr', 'cad', 'pow'].some((k) => next[k] && JSON.stringify(next[k]) !== JSON.stringify(t[k] ?? null));
  // Nur mit neuen Werten als geändert melden – sonst nur merken, dass nachgesehen wurde
  if (!found) { await tracks.putQuiet(next); return null; }
  const saved = { ...next, updated: Date.now() };
  await tracks.put(saved);
  return saved;
}

/** Alle früher übernommenen Wege ohne Messwerte → Anzahl mit neuen Werten */
export async function fillHealthValues({ onProgress } = {}) {
  // Karteikarten (Weg liegt nur im Ordner) bleiben, wie sie sind
  const todo = (await tracks.all()).filter((t) => t.source?.health && !t.source.values && !t.stub);
  let n = 0;
  for (const [i, t] of todo.entries()) {
    onProgress?.(i, todo.length);
    if (await refreshHealthValues(t)) n += 1;
  }
  return n;
}

/* ── Abgleich: von Hand oder automatisch ──────────────────────────────────── */

const LAST = 'wmap.health.sync';     // { at, added, denied, error }
const AUTO = 'wmap.health.auto';     // 'off' | 'start' | 'every30'

export const healthSync = {
  /** Automatisch: aus, beim Öffnen von WMap, beim Öffnen und alle 30 Minuten */
  get auto() { const v = local.get(AUTO, 'start'); return v === true ? 'start' : v === false ? 'off' : v; },
  set auto(v) { local.set(AUTO, v); },
  /** Letzter Abgleich: { at, added, denied, error } oder null */
  last: () => local.get(LAST, null),
};

let running = null;
/**
 * Neue Trainings mit Route übernehmen und Messwerte nachladen – läuft nur
 * einmal gleichzeitig. `quiet`: ohne Rückfragen (Routen mit Rückfrage
 * bleiben liegen). onProgress(i, n). → { added, denied, values }
 */
export function syncHealth(opts = {}) {
  running ??= (inSw ? runSync(opts) : hostSync(opts)).finally(() => { running = null; });
  return running;
}
// Seite: läuft es im Service Worker? (aus seinen Meldungen)
let remoteBusy = false;
export const healthSyncing = () => !!running || remoteBusy;
if (!inSw) {
  addEventListener('wmap:health-progress', (e) => { if (e.detail?.remote) remoteBusy = true; });
  addEventListener('wmap:health', (e) => { if (e.detail?.remote && !e.detail.partial) remoteBusy = false; });
}

/** Seite: den Abgleich dem Service Worker geben (js/sw/sync.js) – ohne ihn hier */
async function hostSync(opts) {
  const { swSync, swCall } = await import('../core/sw-link.js');
  if (!(await swSync())?.health) return runSync(opts);
  const step = (e) => { if (e.detail?.remote) opts.onProgress?.(e.detail.i, e.detail.n); };
  addEventListener('wmap:health-progress', step);
  try { return await swCall('sync:health', { quiet: !!opts.quiet }); } finally { removeEventListener('wmap:health-progress', step); }
}

async function runSync({ quiet = false, onProgress } = {}) {
  bulk.active += 1;
  try {
    const st = await healthStatus();
    if (!st.available) throw new Error(st.reason);
    if (!st.read) throw new Error(t('services.health.error.not_granted'));
    const { sessions } = await call('sessions', { days: 3650 });
    const known = await knownHealthIds();
    const fresh = sessions.filter((s) => !noRoute(s) && !known.has(s.id)).sort((a, b) => b.start - a.start);
    // Alle sofort zeigen, die Strecken folgen eine nach der anderen. Was erst eine Freigabe braucht, nur auf Knopfdruck
    const rows = fresh.filter((s) => !quiet || s.route !== 'consent');
    await incoming.set('health', rows.map((s) => ({ key: `health:${s.id}`, name: s.title || typeName(s.type), start: s.start, end: s.end, sport: s.type, session: { id: s.id, type: s.type, title: s.title ?? null, app: s.app, start: s.start, end: s.end } })));
    const r = await importHealth(fresh, { onProgress, ask: !quiet }).finally(() => incoming.set('health', []));
    await fillHealthTypes(sessions);
    if (r.added) dispatchEvent(new CustomEvent('wmap:health', { detail: { ...r, partial: true } }));
    const values = await fillHealthValues();
    local.set(LAST, { at: Date.now(), added: r.added, denied: r.denied, error: null });
    dispatchEvent(new CustomEvent('wmap:health', { detail: r }));
    return { ...r, values };
  } catch (err) {
    local.set(LAST, { ...(healthSync.last() ?? {}), at: Date.now(), error: String(err?.message ?? err) });
    dispatchEvent(new CustomEvent('wmap:health', { detail: { error: true } }));
    throw err;
  } finally {
    bulk.active -= 1;
  }
}

/**
 * Automatisch: beim Öffnen (nicht öfter als alle 5 Minuten – man wechselt
 * ja die Seiten) bzw. `periodic` alle 30 Minuten, je nach Einstellung.
 */
export async function autoHealthSync({ periodic = false } = {}) {
  const mode = healthSync.auto;
  if (!available() || mode === 'off' || (periodic && mode !== 'every30')) return null;
  if (!periodic && Date.now() - (healthSync.last()?.at ?? 0) < 5 * 60000) return null;
  // Noch nicht freigegeben: still bleiben (kein Fehler bei jedem Öffnen)
  const st = await healthStatus().catch(() => null);
  if (!st?.available || !st.read) return null;
  return syncHealth({ quiet: true }).catch(() => null);
}
