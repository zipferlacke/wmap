/**
 * Tour starten (Meine Touren, geplant wie aufgezeichnet): vorher wählen, womit man unterwegs ist, ob es genau die
 * geplante Strecke sein soll oder eine passend neu berechnete, und ob aufgezeichnet wird. So lässt sich eine
 * Wanderung auch mit dem Rad fahren und als Radtour speichern.
 *
 *   startTour({ id, kind: 'tour' | 'track', name, profile, as, length, ascent, descent, start: [lon, lat] })
 *   tourToCar(…)     Mit Android Auto verbunden: eine Autotour geht als Tour ans Auto, sonst ihr Startpunkt
 *
 * Weiter geht es auf der Karte: index.html?tour=ID&start&as=…&way=plan|new&rec=1|0 (app.js, app/nav.js).
 */
import { PROFILES } from '../core/config.js';
import { local } from '../data/store.js';
import { carLink, sendToCar } from '../data/car-link.js';
import { tourTime } from '../services/routing.js';
import { ask, toast } from './dialogs.js';
import { esc, fmtDistance, fmtDuration } from '../core/geo.js';
import { settled } from '../core/back.js';
import { t } from '../core/i18n.js';

export const TOUR_PROFILES = Object.entries(PROFILES).filter(([, p]) => p.tour).map(([id]) => id);
const RECORD = 'wmap.startRecord';

export function tourToCar(o) {
  if (o.kind === 'tour' && PROFILES[o.profile]?.costing === 'auto') return sendToCar({ type: 'tour', id: o.id }, toast);
  return sendToCar({ type: 'place', point: o.start, label: t('tour.start.car_label', { name: o.name }), poi: false }, toast);
}

export async function startTour(o) {
  let as = TOUR_PROFILES.includes(o.as) ? o.as : o.profile;
  const time = (p) => fmtDuration(tourTime(p, o.length, o.ascent ?? 0, o.descent ?? 0));
  const other = () => PROFILES[as].costing !== PROFILES[o.profile]?.costing;
  const v = await ask({
    icon: 'navigation', title: t('tour.start.title'), className: 'tour-go',
    text: `${o.name} · ${fmtDistance(o.length)}`,
    html: `<h4>${t('tour.profile.title')}</h4>
      <div class="chip-row" role="group">${TOUR_PROFILES.map((p) => `<button type="button" class="chip" data-as="${p}" aria-pressed="${p === as}"><span class="msr">${PROFILES[p].icon}</span> ${esc(PROFILES[p].label)}</button>`).join('')}</div>
      <fieldset class="go-way"><legend>${t('tour.start.way')}</legend>
        <label><input type="radio" name="way" value="plan" checked><span><strong>${t('tour.start.plan')}</strong><small data-go="plan"></small></span></label>
        <label><input type="radio" name="way" value="new"><span><strong data-go="new-title"></strong><small>${t('tour.start.new_text')}</small></span></label></fieldset>
      <label class="go-rec"><span class="msr">radio_button_checked</span><span><strong>${t('tour.start.record')}</strong><small data-go="rec"></small></span>
        <input type="checkbox" name="rec" ${local.get(RECORD, true) ? 'checked' : ''}></label>
      ${carLink.connected ? `<button type="button" class="button go-car"><span class="msr">directions_car</span> ${t('tour.start.car')} <span class="msr">send</span></button>` : ''}`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'go', label: t('tour.start.go'), icon: 'navigation', primary: true }],
    read: (dlg) => ({ way: dlg.querySelector('[name="way"]:checked').value, rec: dlg.querySelector('[name="rec"]').checked }),
    setup: (dlg, done) => {
      const paint = () => {
        dlg.querySelectorAll('[data-as]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.as === as)));
        const set = (k, text) => { dlg.querySelector(`[data-go="${k}"]`).textContent = text; };
        set('plan', t('tour.start.plan_text', { length: fmtDistance(o.length), time: time(as) }));
        set('new-title', t('tour.start.new', { profile: PROFILES[as].label }));
        set('rec', t('tour.start.record_text', { profile: PROFILES[as].label }));
        // Neu berechnen lohnt nur, wenn die Art andere Wege nimmt
        dlg.querySelector('.go-way').hidden = !other();
        if (!other()) dlg.querySelector('[value="plan"]').checked = true;
      };
      dlg.addEventListener('click', (e) => {
        const p = e.target.closest('[data-as]')?.dataset.as;
        if (p) { as = p; paint(); }
        if (e.target.closest('.go-car')) done('car');
      });
      paint();
    },
  });
  if (v === 'car') { tourToCar({ ...o, profile: o.profile }); return; }
  if (!v || typeof v !== 'object') return;
  local.set(RECORD, v.rec);
  // Erst den Verlaufseintrag des Dialogs weg – sein stilles Zurück bräche den Seitenwechsel ab
  await settled();
  location.href = `./index.html?${o.kind}=${encodeURIComponent(o.id)}&start&as=${as}&way=${v.way}&rec=${v.rec ? 1 : 0}`;
}
