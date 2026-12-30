/**
 * „Aufzeichnen“ auf der Karte – wie bei Komoot: Art wählen, los, unten Zeit,
 * Strecke und Tempo, Pause und Stopp. Die Linie wächst live mit. Beim Stopp
 * einen Namen geben (oder verwerfen); gespeichert wird nur auf dem Gerät.
 *
 * Läuft nur, solange die Seite offen ist – Browser zeichnen im Hintergrund
 * nicht auf. Darum bleibt der Bildschirm an (Wake Lock).
 *
 * Android-App (ab 2.2.0): Der Recorder lässt einen Dienst mitlaufen, der bei ausgeschaltetem Bildschirm
 * weiter sammelt (data/tracks.js) – dann muss der Bildschirm nicht an bleiben.
 *
 * Karte: Sie folgt dem Standort – er steht im unteren Drittel, vorn ist mehr zu sehen. Wer die Karte selbst
 * schiebt oder zoomt, schaut frei herum: Dann wandert nur der Punkt, „Mitführen“ holt ihn zurück. Suchen und
 * Navigieren gehen nebenher; „Zurück zum Start“ plant die Route zum Anfang der Aufzeichnung (`onRouteTo`).
 */
import { recorder, defaultName } from '../data/tracks.js';
import { geo } from '../core/native.js';
import { PROFILES } from '../core/config.js';
import { distance, fmtDistance, speedUnit, esc } from '../core/geo.js';
import { speedOf } from '../core/units.js';
import { ask } from './dialogs.js';
import { recordingNotice } from './permissions.js';
import { locale, t } from '../core/i18n.js';
import { firstLabelLayer } from '../map/map.js';

const KINDS = ['foot', 'hike', 'bike', 'car'];

let ui = null;

/**
 * @param ctx.map    MapLibre-Karte
 * @param ctx.toast  (text, { action }) → Hinweis
 */
export function setupRecording(ctx) {
  // ctx.onRouteTo([lon, lat], Name): Route dorthin planen (app.js)
  ui ??= new RecordUi(ctx);
  // Nach Neuladen weiter aufzeichnen
  if (recorder.active && recorder.kind === 'rec') ui.show();
  return ui;
}

class RecordUi {
  #map; #toast; #el; #watch = null; #lock = null; #timer = null; #me = null; #follow = true; #onRouteTo;

  constructor({ map, toast, onRouteTo = null }) {
    this.#map = map;
    this.#toast = toast;
    this.#onRouteTo = onRouteTo;
    // Selbst geschoben, gezoomt oder gedreht (nicht die Karte, die nachzieht): frei herumschauen
    for (const ev of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart']) {
      map.on(ev, (e) => { if (e.originalEvent && this.#follow && recorder.active && recorder.kind === 'rec') this.#setFollow(false); });
    }
    this.#el = document.createElement('section');
    this.#el.className = 'rec';
    this.#el.hidden = true;
    document.body.append(this.#el);
    this.#el.addEventListener('click', (e) => this.#click(e));
    recorder.onChange = () => this.#paint();
    recorder.onBackground = () => { this.#lock?.release?.().catch(() => {}); this.#lock = null; };
    // „Beenden“ in der Benachrichtigung: wie der Stopp-Knopf
    recorder.stopHandlers.rec = () => { if (!document.querySelector('dialog.rec-save[open]')) this.#finish(); };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && recorder.active) this.#keepAwake();
    });
  }

  /** Auswahl der Art, dann geht es los. */
  choose() {
    if (recorder.active) { this.show(); return; }
    this.#el.hidden = false;
    this.#el.classList.remove('running');
    this.#el.innerHTML = `
      <header><h2><span class="msr rec-dot">radio_button_checked</span> ${t('record.title')}</h2>
        <button type="button" class="button" data-shape="round no-background" data-act="close" title="${t('common.close')}"><span class="msr">close</span></button></header>
      <p class="muted">${t('record.choose_hint')}</p>
      <div class="rec-kinds">${KINDS.map((k) => `<button type="button" class="chip" data-kind="${k}"><span class="msr">${PROFILES[k].icon}</span>${esc(PROFILES[k].label)}</button>`).join('')}</div>`;
  }

  show() {
    this.#el.hidden = false;
    this.#el.classList.add('running');
    this.#el.innerHTML = `
      <div class="rec-stats">
        <div><strong class="rec-time">0:00</strong><small>${t('record.stats.time')}</small></div>
        <div><strong class="rec-dist">${fmtDistance(0)}</strong><small>${t('record.stats.distance')}</small></div>
        <div><strong class="rec-speed">–</strong><small>${speedUnit()}</small></div>
      </div>
      <div class="rec-buttons">
        <button type="button" class="button rec-pause" data-shape="round" data-act="pause" title="${t('record.pause')}"><span class="msr">pause</span></button>
        <button type="button" class="button rec-stop" data-shape="round" data-act="stop" title="${t('record.stop')}"><span class="msr">stop</span></button>
      </div>
      <div class="rec-extra">
        <button type="button" class="button rec-follow" data-act="follow" hidden title="${t('record.follow.title')}"><span class="msr">my_location</span> ${t('record.follow.label')}</button>
        <button type="button" class="button rec-home" data-act="home" title="${t('record.home.title')}"><span class="msr">u_turn_left</span> ${t('record.home.label')}</button>
      </div>`;
    this.#follow = true;
    document.body.classList.add('recording');
    this.#startGps();
    this.#keepAwake();
    clearInterval(this.#timer);
    this.#timer = setInterval(() => this.#paint(), 1000);
    this.#paint();
  }

  async #click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'close') { this.#el.hidden = true; return; }
    if (b.dataset.kind) {
      // Erst der Hinweis zur Benachrichtigung (und das Fenster von Android) – dann geht es los
      await recordingNotice();
      if (recorder.active) return;
      recorder.start({ kind: 'rec', profile: b.dataset.kind });
      this.show();
      this.#toast(t('record.toast.running'));
      return;
    }
    if (b.dataset.act === 'pause') {
      recorder.pause(!recorder.paused);
      this.#paint();
      return;
    }
    if (b.dataset.act === 'stop') this.#finish();
    if (b.dataset.act === 'follow') { this.#setFollow(true); this.#center(true); }
    if (b.dataset.act === 'home') {
      const start = recorder.points[0];
      if (!start) { this.#toast(t('record.toast.no_point')); return; }
      this.#onRouteTo?.([start[0], start[1]], t('record.home.target'));
    }
  }

  #setFollow(on) {
    this.#follow = on;
    const b = this.#el.querySelector('.rec-follow');
    if (b) b.hidden = on;
  }

  /** Standort ins untere Drittel (über der Leiste unten) – `now`: sofort hin, sonst weich nachziehen */
  #center(now = false) {
    const last = recorder.points.at(-1);
    if (!last) return;
    const h = this.#map.getContainer().clientHeight;
    const panel = this.#el.hidden ? 0 : this.#el.offsetHeight;
    this.#map.easeTo({ center: [last[0], last[1]], padding: { top: Math.round(h * 0.35), bottom: panel, left: 0, right: 0 },
      ...(now ? { zoom: Math.max(this.#map.getZoom(), 15) } : {}), duration: now ? 600 : 900 });
  }

  async #finish() {
    const info = recorder.info;
    const name = await askName(defaultName(info?.profile, info?.started));
    if (name === undefined) return;             // weiter aufzeichnen
    this.#stopGps();
    this.#el.hidden = true;
    document.body.classList.remove('recording');
    this.#map.easeTo({ padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 0 });
    clearInterval(this.#timer);
    this.#line([]);
    if (name === null) { recorder.discard(); this.#toast(t('record.toast.discarded')); return; }
    try {
      const saved = await recorder.stop({ name });
      if (!saved) { this.#toast(t('record.toast.too_short')); return; }
      this.#toast(t('record.toast.saved', { name: saved.name }), { action: { label: t('record.toast.view'), run: () => { location.href = `./wege.html?id=${encodeURIComponent(saved.id)}`; } } });
    } catch (err) {
      this.#toast(t('record.toast.save_failed', { reason: err.message }));
      if (recorder.active && recorder.kind === 'rec') this.show();
    }
  }

  #paint() {
    if (!recorder.active || recorder.kind !== 'rec' || !this.#el.classList.contains('running')) return;
    const pts = recorder.points;
    const info = recorder.info;
    const len = recorder.length;
    const secs = Math.round(recorder.elapsed / 1000);
    const $ = (s) => this.#el.querySelector(s);
    $('.rec-time').textContent = clock(secs);
    $('.rec-dist').textContent = fmtDistance(len);
    // Tempo über die letzten ~15 s
    const last = pts.at(-1);
    let k = pts.length - 1;
    while (k > 0 && last[2] - pts[k - 1][2] < 15000) k -= 1;
    let d = 0;
    for (let i = k + 1; i < pts.length; i += 1) d += distance(pts[i - 1], pts[i]);
    const dt = last ? (last[2] - pts[k][2]) / 1000 : 0;
    $('.rec-speed').textContent = dt > 3 && Date.now() - last[2] < 20000 ? speedOf(d / dt).toLocaleString(locale, { minimumFractionDigits: speedOf(d / dt) < 10 ? 1 : 0, maximumFractionDigits: speedOf(d / dt) < 10 ? 1 : 0 }) : '–';
    const pause = $('.rec-pause');
    pause.querySelector('.msr').textContent = info.paused ? 'play_arrow' : 'pause';
    pause.title = info.paused ? t('common.next') : t('record.pause');
    this.#el.classList.toggle('paused', !!info.paused);
    this.#line(pts);
  }

  #line(pts) {
    const map = this.#map;
    const data = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map(([x, y]) => [x, y]) } };
    // Linie erst, wenn der Stil steht – Punkt und Karte ziehen trotzdem nach
    if (!map.getSource('rec-line')) {
      if (pts.length && map.isStyleLoaded()) {
      map.addSource('rec-line', { type: 'geojson', data });
      map.addLayer({ id: 'rec-casing', type: 'line', source: 'rec-line', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 8 } }, firstLabelLayer(map));
      map.addLayer({ id: 'rec-main', type: 'line', source: 'rec-line', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#e8590c', 'line-width': 4.5 } }, firstLabelLayer(map));
      }
    } else {
      map.getSource('rec-line').setData(data);
    }
    const last = pts.at(-1);
    if (last) {
      if (!this.#me) {
        const el = document.createElement('div');
        el.className = 'rec-me';
        this.#me = new maplibregl.Marker({ element: el }).setLngLat(last).addTo(map);
        if (this.#follow) this.#center(true);
      } else {
        const moved = this.#me.getLngLat().toArray().join() !== [last[0], last[1]].join();
        this.#me.setLngLat(last);
        // Mitführen: nur bei einem neuen Punkt nachziehen, ohne Zoom – frei herumschauen: nur der Punkt wandert
        if (moved && this.#follow && !map.isMoving()) this.#center();
      }
    } else { this.#me?.remove(); this.#me = null; }
  }

  #startGps() {
    if (this.#watch !== null || !geo.available()) return;
    this.#watch = geo.watch(
      (p) => recorder.add({ point: [p.coords.longitude, p.coords.latitude], accuracy: p.coords.accuracy }),
      (err) => { if (err.code === 1) this.#toast(t('record.toast.location_blocked')); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  #stopGps() {
    if (this.#watch !== null) geo.clear(this.#watch);
    this.#watch = null;
    this.#lock?.release?.().catch(() => {});
    this.#lock = null;
  }

  async #keepAwake() {
    if (recorder.background) return;
    try { this.#lock = await navigator.wakeLock?.request('screen'); } catch { /* nicht schlimm */ }
  }
}

function clock(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** → Name, null (verwerfen) oder undefined (weiter aufzeichnen). */
async function askName(suggestion) {
  const v = await ask({
    icon: 'stop_circle', title: t('record.finish.title'), className: 'rec-save',
    html: `<label>${t('record.finish.name')}<input type="text" name="name" value="${esc(suggestion)}" maxlength="80"></label>`,
    buttons: [
      { value: 'discard', label: t('record.finish.discard'), icon: 'delete', run: (dlg, done) => { if (confirm(t('record.finish.confirm_discard'))) done('discard'); } },
      { value: 'back', label: t('common.next') },
      { value: 'save', label: t('record.finish.save'), icon: 'check', primary: true },
    ],
    read: (dlg) => ({ name: dlg.querySelector('input').value.trim() || suggestion }),
    setup: (dlg) => dlg.querySelector('input').select(),
  });
  if (v === 'discard') return null;
  return v?.name;                    // ✕, Esc und „Weiter“: weiter aufzeichnen
}
