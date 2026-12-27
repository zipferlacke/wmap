/**
 * Tour auswählen (Tourenplaner): geplante, aufgezeichnete, bekannte Wege samt Touren von anderen, oder eine Datei –
 * mit Suche. Danach: in den Hintergrund legen oder als Strecke zum Bearbeiten laden.
 *
 *   pickTour({ map, kind, exclude: Set('typ:id') })  → { items: [def], edit } oder null
 *     def: { type: 'tour' | 'track' | 'way' | 'shape', id, name, kind? (way), shape? (shape) } – wie tour.backgrounds
 */
import { ask, toast } from './dialogs.js';
import { tours, coordsOf, shapeOf } from '../data/store.js';
import { tracks } from '../data/tracks.js';
import { sportIcon, sportOf, colorOf } from '../data/track-look.js';
import { PROFILES } from '../core/config.js';
import { KINDS, searchTours, toursInBox } from '../services/known-tours.js';
import { parseXml } from '../core/xml.js';
import { bbox, distance, esc, fmtDistance, simplifyTo } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const TABS = { tour: 'route', track: 'timeline', find: 'explore', file: 'upload_file' };
const MAX = 40;

/** Kleine Linie als Vorschau */
function sketch(shape, color) {
  const c = shape ? simplifyTo(coordsOf(shape), 24) : [];
  if (c.length < 2) return '<span class="pick-sketch"></span>';
  const [w, s, e, n] = bbox(c), k = Math.cos(((s + n) / 2) * Math.PI / 180);
  const size = Math.max((e - w) * k, n - s) || 1, x0 = (44 - ((e - w) * k / size) * 38) / 2, y0 = (30 - ((n - s) / size) * 24) / 2;
  const scale = Math.min(38 / ((e - w) * k || 1e-9), 24 / (n - s || 1e-9));
  return `<svg class="pick-sketch" viewBox="0 0 44 30" aria-hidden="true"><polyline points="${c.map(([x, y]) => `${(3 + (x - w) * k * scale).toFixed(1)},${(27 - (y - s) * scale).toFixed(1)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

/** GPX-Datei → { name, coords } */
function readGpx(text, fallback) {
  const doc = parseXml(text);
  const pts = [...doc.querySelectorAll('trkpt')].length ? [...doc.querySelectorAll('trkpt')] : [...doc.querySelectorAll('rtept')];
  const coords = pts.map((p) => [Number(p.getAttribute('lon')), Number(p.getAttribute('lat'))]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (coords.length < 2) throw new Error(t('import.error.no_gpx'));
  return { name: doc.querySelector('trk > name, rte > name, metadata > name')?.textContent?.trim() || fallback, coords };
}

export async function pickTour({ map, kind = 'hike', exclude = new Set() }) {
  let tab = tours.all().some((x) => x.shape) ? 'tour' : 'find', q = '', ctl = null, timer = null;
  const picked = new Map();                                 // 'typ:id' → def
  let rows = [], files = [];
  const all = await tracks.all().catch(() => []);
  const center = () => map.getCenter().toArray();
  const near = (shape) => { const c = shape ? coordsOf(shape) : []; return c.length ? distance(center(), c[0]) : Infinity; };
  const away = (d) => (Number.isFinite(d) ? t('tour.pick.away', { d: fmtDistance(d) }) : '');
  const DAY = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const match = (name) => (name ?? '').toLocaleLowerCase(locale).includes(q.toLocaleLowerCase(locale));

  const own = () => (tab === 'tour'
    ? tours.all().filter((x) => x.shape && match(x.name)).map((x) => ({ def: { type: 'tour', id: x.id, name: x.name }, icon: PROFILES[x.profile]?.icon ?? 'route', color: '#1a73e8', shape: x.shape, d: near(x.shape), sub: x.stats?.length ? fmtDistance(x.stats.length) : '' }))
      .sort((a, b) => a.d - b.d)
    : all.filter((x) => x.shape && match(x.name)).sort((a, b) => b.start - a.start).map((x) => ({ def: { type: 'track', id: x.id, name: x.name || t('wege.default_way') }, icon: sportIcon(sportOf(x)), color: colorOf(x), shape: x.shape, d: near(x.shape), sub: `${fmtDistance(x.length)} · ${DAY.format(x.start)}` }))
  ).slice(0, MAX);

  async function find(signal) {
    const way = (w) => ({ def: { type: 'way', id: w.id, kind, name: w.name }, icon: KINDS[kind].icon, color: '#e8590c', symbol: w.symbol, d: w.dist ?? NaN, sub: [w.network, w.length && fmtDistance(w.length)].filter(Boolean).join(' · ') });
    const others = (x) => ({ def: { type: 'shape', id: `s${x.id}`, name: x.name, shape: x.shape }, icon: 'groups', color: '#9c36b5', shape: x.shape, d: near(x.shape), sub: [t('entdecken.others.by', { author: x.author }), fmtDistance(x.length)].join(' · ') });
    const b = map.getBounds(), box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    const [ways, shared] = await Promise.allSettled([
      q.length >= 3 ? searchTours(q, kind, { center: center(), signal }) : toursInBox(box, kind, { center: center(), signal }).then((r) => [...r.parents, ...r.routes]),
      import('../services/api.js').then(({ api }) => api(['tours', 'list'], { bbox: box })),
    ]);
    if (ways.status === 'rejected' && (shared.status === 'rejected' || !shared.value.length)) throw ways.reason;
    return [...(ways.value ?? []).map(way), ...(shared.value ?? []).filter((x) => match(x.name)).map(others)].slice(0, MAX);
  }

  const v = await ask({
    icon: 'layers', title: t('tour.pick.title'), className: 'tour-pick',
    html: `<div class="edit-tabs" role="tablist">${Object.keys(TABS).map((k) => `<button type="button" role="tab" data-pick-tab="${k}"><span class="msr">${TABS[k]}</span> ${t(`tour.pick.tabs.${k}`)}</button>`).join('')}</div>
      <div class="tour-search"><span class="msr">search</span><input type="search" name="q" placeholder="${t('tour.pick.search')}" aria-label="${t('tour.pick.search')}" autocomplete="off"></div>
      <div class="chip-row pick-kinds" role="group">${Object.entries(KINDS).map(([k, x]) => `<button type="button" class="chip" data-pick-kind="${k}"><span class="msr">${x.icon}</span> ${esc(x.label)}</button>`).join('')}</div>
      <div class="pick-list"></div>
      <p class="muted pick-how"></p>`,
    buttons: [{ value: 'edit', label: t('tour.pick.edit'), icon: 'edit_road' }, { value: 'bg', label: t('tour.pick.background'), icon: 'layers', primary: true }],
    read: () => 'bg',
    setup: (dlg) => {
      const $ = (s) => dlg.querySelector(s), list = $('.pick-list');
      const key = (d) => `${d.type}:${d.id}`;
      const foot = () => {
        const n = picked.size;
        $('.pick-how').textContent = n ? t('tour.pick.chosen', { n }) : t('tour.pick.none');
        dlg.querySelector('.dialog_submit').disabled = !n;
        // Bearbeiten lässt sich nur eine
        dlg.querySelector('.dialog_close').disabled = n !== 1;
      };
      const row = (x) => {
        const k = key(x.def), used = exclude.has(k);
        return `<label class="pick-row"><span class="msr" style="color:${x.color}">${x.icon}</span>${x.symbol ? `<img class="wmt-symbol" src="${esc(x.symbol)}" alt="" loading="lazy">` : sketch(x.shape, x.color)}
          <span><strong>${esc(x.def.name)}</strong><small>${esc([x.sub, used ? t('tour.pick.used') : away(x.d)].filter(Boolean).join(' · '))}</small></span>
          <input type="checkbox" data-pick="${esc(k)}" ${picked.has(k) ? 'checked' : ''} ${used ? 'disabled' : ''}></label>`;
      };
      const show = (note = '') => { list.innerHTML = rows.map(row).join('') || `<p class="muted">${note || t('tour.pick.empty')}</p>`; };
      const paint = () => {
        ctl?.abort();
        dlg.querySelectorAll('[data-pick-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.pickTab === tab)));
        dlg.querySelectorAll('[data-pick-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pickKind === kind)));
        $('.pick-kinds').hidden = tab !== 'find';
        $('.tour-search').hidden = tab === 'file';
        if (tab === 'file') {
          rows = files;
          list.innerHTML = `<label class="button pick-file"><span class="msr">upload_file</span> ${t('tour.pick.file')}<input type="file" accept=".gpx,application/gpx+xml" multiple hidden></label>${rows.map(row).join('')}`;
        } else if (tab === 'find') {
          rows = [];
          list.innerHTML = `<p class="muted"><span class="msr spin">progress_activity</span> ${t('tour.bg.search.busy')}</p>`;
          const mine = ctl = new AbortController();
          find(mine.signal).then((r) => { if (ctl === mine && tab === 'find') { rows = r; show(); } })
            .catch((err) => { if (err.name !== 'AbortError' && ctl === mine) show(esc(t('tour.bg.search.failed', { error: err.message }))); });
        } else { rows = own(); show(); }
        foot();
      };
      dlg.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pick-tab]'), k = e.target.closest('[data-pick-kind]');
        if (b) { tab = b.dataset.pickTab; paint(); }
        if (k) { kind = k.dataset.pickKind; paint(); }
      });
      dlg.addEventListener('input', (e) => {
        if (e.target.name !== 'q') return;
        q = e.target.value.trim();
        clearTimeout(timer);
        timer = setTimeout(paint, tab === 'find' ? 400 : 80);
      });
      dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.name === 'q') e.preventDefault(); });
      dlg.addEventListener('change', async (e) => {
        const k = e.target.dataset?.pick;
        if (k) {
          if (e.target.checked) picked.set(k, rows.find((x) => key(x.def) === k).def); else picked.delete(k);
          foot();
          return;
        }
        if (e.target.type !== 'file') return;
        for (const f of e.target.files) {
          try {
            const { name, coords } = readGpx(await f.text(), f.name.replace(/\.gpx$/i, ''));
            const shape = shapeOf(coords.length > 1500 ? simplifyTo(coords, 1500) : coords), def = { type: 'shape', id: `f${Date.now().toString(36)}${files.length}`, name, shape };
            files.push({ def, icon: 'draft', color: '#1098ad', shape, d: near(shape), sub: f.name });
            picked.set(key(def), def);
          } catch (err) { toast(err.message); }
        }
        paint();
      });
      paint();
    },
  });
  ctl?.abort();
  return (v === 'bg' || v === 'edit') && picked.size ? { items: [...picked.values()], edit: v === 'edit' } : null;
}
