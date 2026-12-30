/**
 * Tour auswählen (Tourenplaner): geplante, aufgezeichnete, bekannte Wege samt Touren von anderen, oder eine Datei –
 * mit Suche. Je Zeile zwei Schalter: in den Hintergrund (beliebig viele) und zum Bearbeiten (genau eine). Die Auswahl
 * gilt über alle Reiter hinweg und steht unten als Chips.
 *
 *   pickTour({ map, kind, used: Set('typ:id'), self })  → { items: [def], edit: def | null } oder null
 *     used: liegt schon im Hintergrund · self: die Tour, die gerade offen ist – sie fehlt in der Liste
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
import { pagedList } from './paged-list.js';
import { locale, t } from '../core/i18n.js';

const TABS = { tour: 'route', track: 'timeline', find: 'explore', file: 'upload_file' };
const PAGE = 40;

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

export async function pickTour({ map, kind = 'hike', used = new Set(), self = null }) {
  let tab = tours.all().some((x) => x.shape) ? 'tour' : 'find', q = '', ctl = null, timer = null;
  const picked = new Map();                                 // 'typ:id' → def, in den Hintergrund
  let edit = null;                                          // def, zum Bearbeiten
  let rows = [], files = [];
  const all = await tracks.all().catch(() => []);
  const center = () => map.getCenter().toArray();
  const near = (shape) => { const c = shape ? coordsOf(shape) : []; return c.length ? distance(center(), c[0]) : Infinity; };
  const away = (d) => (Number.isFinite(d) ? t('tour.pick.away', { d: fmtDistance(d) }) : '');
  const DAY = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const match = (name) => (name ?? '').toLocaleLowerCase(locale).includes(q.toLocaleLowerCase(locale));

  const own = () => (tab === 'tour'
    ? tours.all().filter((x) => x.shape && `tour:${x.id}` !== self && match(x.name)).map((x) => ({ def: { type: 'tour', id: x.id, name: x.name }, icon: PROFILES[x.profile]?.icon ?? 'route', color: '#1a73e8', shape: x.shape, d: near(x.shape), sub: x.stats?.length ? fmtDistance(x.stats.length) : '' }))
      .sort((a, b) => a.d - b.d)
    : all.filter((x) => x.shape && match(x.name)).sort((a, b) => b.start - a.start).map((x) => ({ def: { type: 'track', id: x.id, name: x.name || t('wege.default_way') }, icon: sportIcon(sportOf(x)), color: colorOf(x), shape: x.shape, d: near(x.shape), sub: `${fmtDistance(x.length)} · ${DAY.format(x.start)}` }))
  );

  async function find(signal) {
    const way = (w) => ({ def: { type: 'way', id: w.id, kind, name: w.name }, icon: KINDS[kind].icon, color: '#e8590c', symbol: w.symbol, d: w.dist ?? NaN, sub: [w.network, w.length && fmtDistance(w.length)].filter(Boolean).join(' · ') });
    const others = (x) => ({ def: { type: 'shape', id: `s${x.id}`, name: x.name, shape: x.shape, server: x.id }, icon: 'groups', color: '#9c36b5', shape: x.shape, d: near(x.shape), sub: [t('entdecken.others.by', { author: x.author }), fmtDistance(x.length)].join(' · ') });
    const b = map.getBounds(), box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
    const [ways, shared] = await Promise.allSettled([
      q.length >= 3 ? searchTours(q, kind, { center: center(), signal }) : toursInBox(box, kind, { center: center(), signal }).then((r) => [...r.parents, ...r.routes]),
      import('../services/api.js').then(({ api }) => api(['tours', 'list'], { bbox: box, outline: true })),
    ]);
    if (ways.status === 'rejected' && (shared.status === 'rejected' || !shared.value.length)) throw ways.reason;
    return [...(ways.value ?? []).map(way), ...(shared.value ?? []).filter((x) => match(x.name)).map(others)];
  }

  const v = await ask({
    icon: 'conversion_path', title: t('tour.pick.title'), className: 'tour-pick',
    html: `<div class="edit-tabs" role="tablist">${Object.keys(TABS).map((k) => `<button type="button" role="tab" data-pick-tab="${k}"><span class="msr">${TABS[k]}</span> ${t(`tour.pick.tabs.${k}`)}</button>`).join('')}</div>
      <div class="tour-search"><span class="msr">search</span><input type="search" name="q" placeholder="${t('tour.pick.search')}" aria-label="${t('tour.pick.search')}" autocomplete="off"></div>
      <div class="chip-row pick-kinds" role="group">${Object.entries(KINDS).map(([k, x]) => `<button type="button" class="chip" data-pick-kind="${k}"><span class="msr">${x.icon}</span> ${esc(x.label)}</button>`).join('')}</div>
      <div class="pick-list"></div>
      <div class="pick-chosen chip-row" hidden></div>
      <p class="muted pick-how">${t('tour.pick.how', { bg: '<span class="msr bg-tour">conversion_path</span>', edit: '<span class="msr">edit_road</span>' })}</p>`,
    buttons: [{ value: 'no', label: t('common.cancel') }, { value: 'ok', label: t('tour.pick.apply'), primary: true }],
    setup: (dlg) => {
      const $ = (s) => dlg.querySelector(s), list = $('.pick-list');
      const key = (d) => `${d.type}:${d.id}`;
      const isEdit = (k) => !!edit && key(edit) === k;
      /** Unten: was gewählt ist, aus allen Reitern – antippen nimmt es wieder heraus */
      const foot = () => {
        const chip = (def, icon, what) => `<button type="button" class="chip ${what}" data-drop="${esc(key(def))}" title="${t(`tour.pick.${what}`)}"><span class="msr ${what === 'background' ? 'bg-tour' : ''}">${icon}</span> ${esc(def.name)} <span class="msr">close</span></button>`;
        const box = $('.pick-chosen');
        box.innerHTML = (edit ? chip(edit, 'edit_road', 'edit') : '') + [...picked.values()].map((d) => chip(d, 'conversion_path', 'background')).join('');
        box.hidden = !edit && !picked.size;
        dlg.querySelector('.dialog_submit').disabled = box.hidden;
      };
      const row = (x) => {
        const k = key(x.def), there = used.has(k);
        const toggle = (act, icon, on, off = false) => `<button type="button" class="pick-toggle ${act}" data-pick="${act}" aria-pressed="${on}" title="${t(`tour.pick.${act}`)}" ${off ? 'disabled' : ''}><span class="msr ${act === 'background' ? 'bg-tour' : ''}">${icon}</span></button>`;
        return `<div class="pick-row" data-key="${esc(k)}"><span class="msr" style="color:${x.color}">${x.icon}</span>${x.symbol ? `<img class="wmt-symbol" src="${esc(x.symbol)}" alt="" loading="lazy">` : sketch(x.shape, x.color)}
          <span><strong>${esc(x.def.name)}</strong><small>${esc([x.sub, there ? t('tour.pick.used') : away(x.d)].filter(Boolean).join(' · '))}</small></span>
          ${toggle('background', 'conversion_path', picked.has(k) || there, there)}${toggle('edit', 'edit_road', isEdit(k))}</div>`;
      };
      /** Schalter der sichtbaren Zeilen nachziehen, ohne die Liste neu zu bauen */
      const sync = () => {
        for (const el of list.querySelectorAll('.pick-row')) {
          const k = el.dataset.key;
          el.querySelector('.background').setAttribute('aria-pressed', String(picked.has(k) || used.has(k)));
          el.querySelector('.edit').setAttribute('aria-pressed', String(isEdit(k)));
        }
        foot();
      };
      /** Eine Tour ist entweder Hintergrund oder Strecke */
      const choose = (k, act) => {
        const def = rows.find((x) => key(x.def) === k)?.def;
        if (!def) return;
        if (act === 'edit') { edit = isEdit(k) ? null : def; picked.delete(k); }
        else if (!used.has(k)) { if (picked.has(k)) picked.delete(k); else { picked.set(k, def); if (isEdit(k)) edit = null; } }
        sync();
      };
      const show = (note = '') => { if (rows.length) pagedList(list, rows, row, PAGE); else list.innerHTML = `<p class="muted">${note || t('tour.pick.empty')}</p>`; };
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
        const drop = e.target.closest('[data-drop]')?.dataset.drop, line = e.target.closest('.pick-row');
        if (drop) { if (isEdit(drop)) edit = null; picked.delete(drop); sync(); }
        // Auf die Zeile selbst getippt: in den Hintergrund
        if (line) choose(line.dataset.key, e.target.closest('[data-pick]')?.dataset.pick ?? 'background');
      });
      dlg.addEventListener('input', (e) => {
        if (e.target.name !== 'q') return;
        q = e.target.value.trim();
        clearTimeout(timer);
        timer = setTimeout(paint, tab === 'find' ? 400 : 80);
      });
      dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.name === 'q') e.preventDefault(); });
      dlg.addEventListener('change', async (e) => {
        if (e.target.type !== 'file') return;
        for (const f of e.target.files) {
          try {
            const { name, coords } = readGpx(await f.text(), f.name.replace(/\.gpx$/i, ''));
            const shape = shapeOf(coords), def = { type: 'shape', id: `f${Date.now().toString(36)}${files.length}`, name, shape };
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
  if (v !== 'ok' || (!edit && !picked.size)) return null;
  // Touren anderer stehen in der Liste nur mit grobem Verlauf: den ganzen jetzt holen
  const whole = async ({ server, ...def }) => {
    if (!server) return def;
    const { api } = await import('../services/api.js');
    return { ...def, shape: (await api(['tours', 'get'], { id: server }).catch(() => null))?.shape ?? def.shape };
  };
  return { items: await Promise.all([...picked.values()].map(whole)), edit: edit && await whole(edit) };
}
