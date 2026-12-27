/**
 * Navigation: Start, Bild in Bild, Offline-Karten, Suche unterwegs, Fortsetzen.
 */
import { PROFILES } from '../core/config.js';
import { showPois, dataSaver } from '../map/map.js';
import * as overpass from '../services/overpass.js';
import { byId, routeCategories } from '../core/categories.js';
import { Navigation } from '../nav/navigation.js';
import { recorder, historySetting } from '../data/tracks.js';
import { NavPip, pipSupported, autoPip } from '../nav/pip.js';
import { prefs } from '../ui/route-prefs.js';
import { share, placeUrl, clock } from '../ui/share.js';
import { ask, toast } from '../ui/dialogs.js';
import { recordingNotice } from '../ui/permissions.js';
import { carLink, sendToCar } from '../data/car-link.js';
import { trace, trips } from '../data/trace.js';
import { registerOffline, saveRouteOffline, offlineSetting, rememberNav, forgetNav, savedNav } from '../data/offline.js';
import { sunTimes } from '../core/sun.js';
import { nearestOnLine, pointAt, simplifyTo, fmtClock, fmtDistance, esc, cumulative } from '../core/geo.js';
import { filterHits, numberHits, renderResultList, tilePointsAlong } from './category.js';
import { $, $$, CAR, SIMULATING, chipHtml, current, map, state } from './core.js';
import { askAfterTrip, askContributeOnce } from './mitmachen.js';
import { alongStart, alongStop, alongFix, alongReroute } from './ask-along.js';
import { askParking, checkTrafficPassed, reportHere } from './report.js';
import { leaveRouteMode } from './route-plan.js';
import { clearRoutes } from './route-results.js';
import { suggest } from './search.js';
import { loadSharedReports } from './traffic-along.js';
import { closeSheet, openSheet, remember, stack } from './views.js';
import { t } from '../core/i18n.js';

/* ══════════════════════════════════════════════════════════════════════════
   Navigation
   ══════════════════════════════════════════════════════════════════════════ */

let darkSaid = false;
export const nav = new Navigation(map, $('#nav'), {
  onExit({ arrived }) {
    darkSaid = false;
    forgetNav();
    pip.close();
    alongStop();
    // Fahrt in „Meine Wege“ merken
    if (recorder.kind === 'nav') {
      recorder.stop().then((track) => {
        if (track) toast(t('nav.record.drive_saved', { distance: fmtDistance(track.length) }), { action: { label: t('common.view'), run: () => { location.href = `./wege.html?id=${encodeURIComponent(track.id)}`; } } });
      }).catch(() => {});
    }
    // Mitmachen: Fahrt abschließen und schauen, ob es Fragen gibt
    if (trips.end({ arrived })) askAfterTrip();
    // Fertig ist fertig: Route, Planung und Blatt weg – zurück zur Karte
    leaveRouteMode();
    clearRoutes();
    closeSheet();
  },
  onRoute(route, { again, ...opts }) {
    rememberNav({ route, ...opts, destination: navDestination });
    if (!again) loadSharedReports(route);
    // Kurze Fragen unterwegs (Neuer Weg?, Gesperrt?, Gibt es … noch?)
    if (!again && !SIMULATING) alongStart(route, opts.profile);
    // again: nur Spuren/Tempolimits nachgeladen – Karte ist schon gespeichert
    if (!again) keepOffline(route);
  },
  onSearch: () => openNavSearch(),
  // Simulierte Fahrten (?sim) nicht aufzeichnen – es fährt niemand
  onFix: (fix) => {
    if (!SIMULATING) trace.add(fix);
    if (!SIMULATING && recorder.kind === 'nav') recorder.add(fix);
    checkTrafficPassed(fix.point);
    if (!SIMULATING) alongFix(fix);
  },
  onArrive: (point, profile) => { if (profile === 'car') askParking(point); },
  onReport: (point) => reportHere(point),
  // Ankunft teilen: wohin, wann – und wo man gerade ist
  onShare: ({ point, to, eta }) => {
    const where = navDestination ? navDestination.split(',')[0] : t('nav.share.my_destination');
    share({
      title: t('nav.share.title'),
      text: t('nav.share.text', { where, time: clock(eta) }),
      url: () => placeUrl(point ?? to, t('nav.share.place'), { at: Date.now() }),
      geo: { point: point ?? to, name: t('nav.share.place') },
    }, toast);
  },
  // Abgewichen: „Gesperrt?“ erst, wenn man wirklich ≥ 100 m neben der alten Route ist (ask-along.js)
  onReroute: (ev) => alongReroute(ev),
  // Für den Autobildschirm (car/car.js)
  // Zu Fuß und mit dem Rad: einmal Bescheid geben, wenn es vor dem Ziel dunkel wird – 45 Minuten vorher
  onEta({ left, secs, to, profile }) {
    if (darkSaid || profile === 'car' || secs < 600) return;
    const { set } = sunTimes(new Date(), to);
    const until = set ? set - Date.now() : Infinity;
    if (until > 45 * 60000 || until < 0 || secs * 1000 < until) return;
    darkSaid = true;
    toast(t('daylight.nav', { set: fmtClock(set), left: fmtDistance(left) }));
  },
  onGuidance: (g) => dispatchEvent(new CustomEvent('wmap:guidance', { detail: g })),
});
window.__wmap.nav = nav;

/* Bild in Bild: Karte und nächste Anweisung über anderen Apps (Android-App, Chrome/Edge, Safari) */
const pip = new NavPip($('#nav'), { map });
autoPip();
if (pipSupported()) {
  $('.nav-pip').hidden = false;
  $('.nav-pip').addEventListener('click', () => pip.toggle().catch((err) => toast(t('nav.pip_failed', { error: err.message }))));
  // Wo der Browser es kann: beim Wechsel in eine andere App von selbst
  try { navigator.mediaSession?.setActionHandler('enterpictureinpicture', () => { if (nav.active) pip.toggle().catch(() => {}); }); } catch { /* nicht unterstützt */ }
}

let navDestination = '';
/** Gerade navigierte geplante Tour (app.js, „?tour=“) – wird immer aufgezeichnet */
let tourNavigated = null;
export const navTour = { set: (tour) => { tourNavigated = tour; } };
$('.start-nav').addEventListener('click', () => startNav());

// Ans Auto senden: die Route mit der gewählten Alternative – statt „Starten“ am Handy
const carButton = $('.send-car');
const paintCar = () => { carButton.hidden = CAR || !carLink.connected || PROFILES[state.profile]?.costing !== 'auto' || !current(); };
carLink.onChange(paintCar);
new MutationObserver(paintCar).observe($('[data-view="route"]'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
carButton.addEventListener('click', () => {
  const r = current();
  if (!r) return;
  sendToCar({
    type: 'route', profile: state.profile, length: r.length, time: r.time,
    tour: tourNavigated?.id ?? null,
    waypoints: state.waypoints.map((w) => ({ label: w.label, point: w.point ?? null, me: !!w.me, ...(w.poi ? { poi: true } : {}) })),
  }, toast);
});

/*
 * Aufzeichnen während der Navigation – Knopf rechts oben in der Knopfleiste:
 * grau = aus (antippen startet), rot = läuft, orange = Pause; läuft sie,
 * öffnet der Knopf Pause/Weiter, Beenden (speichern) und Verwerfen.
 */
const recButton = $('#nav .nav-rec');
function paintRec() {
  const on = recorder.kind === 'nav';
  recButton.classList.toggle('on', on && !recorder.paused);
  recButton.classList.toggle('paused', on && recorder.paused);
  recButton.querySelector('.msr').textContent = on && recorder.paused ? 'pause_circle' : 'radio_button_checked';
  recButton.title = !on ? t('nav.buttons.record') : recorder.paused ? t('nav.record.paused') : t('nav.record.running');
}
function startRecording() {
  if (recorder.active || SIMULATING) return false;
  recorder.start({
    kind: 'nav', profile: tourNavigated?.recordAs ?? state.profile,
    name: tourNavigated?.name ?? (navDestination ? t('nav.record.track_name', { place: navDestination.split(',')[0] }) : ''),
    from: state.waypoints[0]?.label ?? '', to: navDestination, keep: true,
  });
  paintRec();
  return true;
}
// „Beenden“ in der Benachrichtigung der Aufzeichnung: dieselbe Auswahl wie am Aufnahme-Knopf
recorder.stopHandlers.nav = () => { if (!document.querySelector('dialog.userDialog.confirm[open]')) recButton.click(); };
recButton.addEventListener('click', async () => {
  if (recorder.kind !== 'nav') {
    if (recorder.active) { toast(t('nav.record.already')); return; }
    if (!SIMULATING) await recordingNotice();
    if (startRecording()) toast(t('nav.record.running')); else toast(t('nav.record.simulation'));
    return;
  }
  const v = await ask({
    icon: 'radio_button_checked', title: recorder.paused ? t('nav.record.paused') : t('nav.record.running'), className: 'stacked',
    text: t('nav.record.dialog.text'),
    buttons: [
      { value: 'pause', label: recorder.paused ? t('nav.record.dialog.resume') : t('nav.record.dialog.pause'), icon: recorder.paused ? 'play_arrow' : 'pause', primary: true },
      { value: 'stop', label: t('nav.record.dialog.stop'), icon: 'stop' },
      { value: 'discard', label: t('nav.record.dialog.discard'), icon: 'delete' },
      { value: 'no', label: t('common.cancel') },
    ],
  });
  if (v === 'pause') { recorder.pause(!recorder.paused); toast(recorder.paused ? t('nav.record.paused') : t('nav.record.continues')); }
  if (v === 'stop') {
    const track = await recorder.stop().catch(() => null);
    toast(track ? t('nav.record.saved', { distance: fmtDistance(track.length) }) : t('nav.record.too_short'));
  }
  if (v === 'discard') { recorder.discard(); toast(t('nav.record.discarded')); }
  paintRec();
});
paintRec();

/** Navigation auf der gewählten Route starten (Knopf „Starten“, Autobildschirm) */
export async function startNav() {
  const r = current();
  if (!r) return;
  await askContributeOnce();
  navDestination = state.waypoints.at(-1)?.label ?? '';
  suggest.hide();
  closeSheet();
  if (!SIMULATING) trips.start({ profile: state.profile, destination: navDestination });
  // Aufzeichnen: jede Navigation, wenn so eingestellt („Jede Navigation merken“, Standard aus).
  // Eine Tour (geplant oder eine aufgezeichnete noch einmal): vorher fragen – im Auto geht
  // keine Rückfrage, dort wird sie aufgezeichnet. Unterwegs: Knopf rechts (paintRec)
  let record = historySetting.get();
  if (tourNavigated && !SIMULATING && !recorder.active) {
    // Im Start-Dialog der Tour schon gewählt (ui/start-tour.js)
    record = CAR || (tourNavigated.record ?? await ask({
      icon: 'radio_button_checked', title: t('nav.record.ask.title'),
      text: t('nav.record.ask.text'),
      buttons: [{ value: 'no', label: t('nav.record.ask.no') }, { value: 'yes', label: t('nav.buttons.record'), icon: 'radio_button_checked', primary: true }],
    }) === 'yes');
  }
  // Erst der Hinweis zur Benachrichtigung (und das Fenster von Android) – dann geht es los
  if (record && !CAR && !SIMULATING && !recorder.active) await recordingNotice();
  if (record) startRecording();
  paintRec();
  nav.start(r, { profile: state.profile, highways: prefs.highways, targets: (state.drive.length ? state.drive : state.points).slice(1), follow: !!tourNavigated });
}

/*
 * Offline: Karte entlang der Route vorladen, damit Funklöcher unterwegs
 * nicht auffallen. Nicht im Datensparmodus und nicht, wenn abgeschaltet.
 */
let offlineJob = null;
const offlineBadge = $('#nav .nav-offline');
function paintOffline(state, text = '') {
  const [icon, title] = {
    loading: ['download', t('nav.offline.loading')],
    ok: ['offline_pin', t('nav.offline.ok')],
    off: ['cloud_off', t('nav.offline.off')],
  }[state] ?? [];
  offlineBadge.hidden = !icon;
  offlineBadge.className = `nav-offline ${state ?? ''}`;
  offlineBadge.title = title ?? '';
  if (icon) offlineBadge.innerHTML = `<span class="msr">${icon}</span>${esc(text)}`;
}
async function keepOffline(route) {
  if (!offlineSetting.get() || dataSaver() || !navigator.onLine) return;
  const job = offlineJob = {};
  paintOffline('loading', '0 %');
  try {
    const res = await saveRouteOffline(map, route, {
      onProgress: (done, total) => { if (offlineJob === job) paintOffline('loading', `${Math.round((done / total) * 100)} %`); },
    });
    if (offlineJob !== job) return;
    paintOffline(res.failed ? null : 'ok');
  } catch { if (offlineJob === job) paintOffline(null); }
}
window.addEventListener('offline', () => { if (nav.active) paintOffline('off'); });
window.addEventListener('online', () => { if (nav.active) paintOffline(null); });


/* Unterwegs: was liegt vor mir an der Strecke? */
let navSearchCtl = null;
function openNavSearch() {
  if (!nav.active) return;
  stack.length = 0;
  remember('navsearch', () => openSheet('navsearch'));
  const view = $('[data-view="navsearch"]');
  $('.navsearch-cats', view).innerHTML = routeCategories(nav.profile).map((c) => chipHtml(c)).join('');
  $('.navsearch-list', view).innerHTML = '';
  openSheet('navsearch');
}
$('.navsearch-cats').addEventListener('click', async (e) => {
  const cat = byId(e.target.closest('[data-cat]')?.dataset.cat);
  const r = nav.route;
  if (!cat || !r) return;
  $$('.navsearch-cats .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.cat === cat.id)));
  const list = $('.navsearch-list');
  list.innerHTML = `<li class="muted">${t('nav.search_along.searching', { category: esc(cat.label) })}</li>`;
  navSearchCtl?.abort();
  navSearchCtl = new AbortController();
  // Nur, was noch vor einem liegt (höchstens 150 km)
  const from = nav.along;
  const startI = nearestOnLine(r.coords, r.cum, pointAt(r.coords, r.cum, from)).index;
  let endI = r.cum.findIndex((m) => m > from + 150000);
  if (endI < 0) endI = r.coords.length;
  const rest = r.coords.slice(startI, endI);
  const { signal } = navSearchCtl;
  const radius = PROFILES[nav.profile]?.radius ?? 400;
  const render = (points, final) => {
    // Private und gerade Geschlossene erst auf Wunsch (category.js filterHits)
    const f = filterHits(points.filter((p) => p.properties.along > 0).sort((a, b) => a.properties.along - b.properties.along));
    const ahead = f.points;
    numberHits(ahead, 60);
    showPois(map, ahead);
    renderResultList(list, ahead.slice(0, 60), cat, (p) => t('nav.search_along.distance', { along: fmtDistance(p.properties.along), offset: fmtDistance(p.properties.offset) }),
      { filter: f, redo: () => { if (!signal.aborted) render(points, final); } });
    if (!ahead.length) {
      list.insertAdjacentHTML('beforeend', `<li class="muted">${final ? t('nav.search_along.none', { category: esc(cat.label) }) : t('nav.search_along.searching', { category: esc(cat.label) })}</li>`);
    }
  };
  // Sofort aus den Kacheln (meist schon offline gespeichert), Overpass ergänzt
  let fromTiles = [];
  const instant = tilePointsAlong(cat, r, radius, signal, { from, to: from + 150000 }).then((pts) => {
    fromTiles = pts.map((p) => ({ ...p, properties: { ...p.properties, along: p.properties.along - from } }));
    if (!signal.aborted && fromTiles.length) render(fromTiles, false);
  }).catch(() => {});
  try {
    const { points } = await overpass.alongLine(cat, simplifyTo(rest, 150), radius, { signal });
    await instant;
    if (signal.aborted) return;
    const near = points.map((p) => {
      const s = nearestOnLine(r.coords, r.cum, p.geometry.coordinates, startI, endI);
      Object.assign(p.properties, { along: s.along - from, offset: s.offset });
      return p;
    }).filter((p) => p.properties.offset <= radius * 1.3);
    const ids = new Set(near.map((p) => p.properties.id));
    render([...near, ...fromTiles.filter((p) => p.properties.id && !ids.has(p.properties.id))], true);
  } catch (err) {
    if (err.name === 'AbortError') return;
    await instant;
    if (fromTiles.length) render(fromTiles, true);
    else list.innerHTML = `<li class="muted">${esc(err.message)}</li>`;
  }
});

/* Nach einem Neuladen mitten in der Fahrt (auch offline): weiter navigieren? */
export async function resumeNav() {
  const saved = savedNav();
  // Ein Link mit eigenem Ziel (auch die Screenshots) geht vor
  if (!saved || nav.active || /[?&](view|q|from|to|reach)=/.test(location.search)) return;
  const answer = await ask({
    auto: true, icon: 'navigation', title: t('nav.resume.title'),
    text: saved.destination ? t('nav.resume.to', { place: saved.destination }) : t('nav.resume.unfinished'),
    buttons: [{ value: 'no', label: t('nav.resume.stop') }, { value: 'yes', label: t('nav.resume.go'), icon: 'navigation', primary: true }],
  });
  if (answer !== 'yes') { forgetNav(); return; }
  const route = { ...saved.route, cum: cumulative(saved.route.coords) };
  navDestination = saved.destination ?? '';
  if (!SIMULATING) trips.start({ profile: saved.profile, destination: navDestination });
  nav.start(route, { profile: saved.profile, highways: saved.highways, targets: saved.targets });
}
registerOffline();
