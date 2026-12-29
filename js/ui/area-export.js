/**
 * „Ausschnitt herunterladen“ (Ebenen-Menü): Rahmen auf der Karte, darunter (breit: daneben) was in die ZIP kommt –
 * Bild, Höhen oder beides, Grundkarte, Ebenen, Genauigkeit, dazu die Lizenzen für genau diesen Ausschnitt. Gebaut
 * wird sie in data/area-export.js.
 */
import { local, download } from '../data/store.js';
import { mercBounds, groundSize, steps, estimate, corners, sourcesOf, creditLine, exportArea, canWebp } from '../data/area-export.js';
import { esc } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const KEY = 'wmap.export';
const MIN_ZOOM = 6;             // weiter draußen ist die Karte eine Kugel – der Rahmen wäre kein Rechteck mehr
const num = (v, digits = 1) => v.toLocaleString(locale, { maximumFractionDigits: digits });
const size = (b) => t('offline.unit.mb', { v: num(b / 1048576, b < 1e7 ? 1 : 0) });
const length = (m) => (m >= 1000 ? `${num(m / 1000, m < 1e5 ? 1 : 0)} km` : `${num(m, 0)} m`);
const RULE = { free: 'check_circle', name: 'check_circle', share: 'check_circle', resale: 'warning', ask: 'warning', unknown: 'warning' };

/**
 * @param o.state    { base: 'map'|'sat', trails: [Schlüssel an], relief } – wie die Karte gerade aussieht
 * @param o.sat      Quellen für „Satellit“, unterste zuerst
 * @param o.trails   [{ key, id, tiles, label, icon }]
 * @param o.own      eigene Ebenen
 */
export function openAreaExport(map, { state, sat, trails, own, toast = () => {} }) {
  document.querySelector('.area-export')?.close?.();
  const saved = local.get(KEY, {});
  const st = {
    what: ['both', 'image', 'heights'].includes(saved.what) ? saved.what : 'both',
    base: state.base, names: state.base !== 'sat', relief: state.relief && state.base !== 'sat',
    format: ['jpg', 'png'].includes(saved.format) || (saved.format === 'webp' && canWebp()) ? saved.format : 'jpg',
    trails: new Set(state.trails), own: new Set(own.filter((l) => l.onMain && l.visible).map((l) => l.id)),
    level: { image: 1, heights: 1 },     // 0 grob, 1 mittel, 2 fein
  };
  let busy = null, note = '', sources = null, asked = 0;

  const frame = Object.assign(document.createElement('div'), { className: 'area-frame', innerHTML: '<span></span>' });
  const box = Object.assign(document.createElement('section'), { className: 'layer-menu area-export' });
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', t('area_export.title'));
  document.body.append(frame, box);
  document.body.classList.add('exporting');
  if (map.getPitch() || map.getBearing()) map.easeTo({ pitch: 0, bearing: 0, duration: 400 });

  /** Rahmen in den freien Teil der Karte */
  function place() {
    const m = map.getContainer().getBoundingClientRect(), p = box.getBoundingClientRect();
    const beside = p.top < innerHeight * 0.2;
    const right = beside ? p.left : m.right, bottom = beside ? m.bottom : p.top;
    const css = { left: m.left + 14, top: m.top + 14 + safe(), width: right - m.left - 28 - (beside ? 0 : 46), height: bottom - m.top - 28 - safe() };
    for (const [k, v] of Object.entries(css)) frame.style[k] = `${Math.max(k === 'width' || k === 'height' ? 60 : 0, v)}px`;
  }
  const safe = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) || 0;
  function bounds() {
    const m = map.getContainer().getBoundingClientRect(), f = frame.getBoundingClientRect();
    const a = map.unproject([f.left - m.left, f.bottom - m.top]), c = map.unproject([f.right - m.left, f.top - m.top]);
    return mercBounds([a.lng, a.lat, c.lng, c.lat]);
  }

  /** Auswahl → Auftrag für data/area-export.js */
  function want(b) {
    const pick = (kind) => { const s = steps(b, kind); return s[Math.min(st.level[kind], s.length - 1)] ?? 0; };
    const image = st.what !== 'heights', heights = st.what !== 'image';
    const tr = trails.filter((x) => st.trails.has(x.key)), ow = own.filter((l) => st.own.has(l.id));
    return {
      image: image ? pick('image') : 0, heights: heights ? pick('heights') : 0, format: st.format, base: st.base, names: st.names, relief: st.relief, sat, trails: tr, own: ow,
      labels: [st.base === 'map' ? t('layers_menu.base.map') : st.base === 'sat' ? t('layers_menu.base.sat') : null, st.base === 'sat' && st.names ? t('area_export.names') : null,
        st.relief ? t('layers_menu.relief.title') : null, ...tr.map((x) => x.label), ...ow.map((l) => l.name)].filter(Boolean),
    };
  }

  const chips = (name, list, value) => `<div class="export-chips" role="radiogroup">${list.map(([v, label, icon, off]) => `
    <label class="export-chip"><input type="radio" name="${name}" value="${v}" ${String(v) === String(value) ? 'checked' : ''} ${off ? 'disabled' : ''}>${icon ? `<span class="msr">${icon}</span>` : ''}${label}</label>`).join('')}</div>`;
  const check = (name, value, on, icon, label, hint = '') => `<label class="layer-row"><span class="msr">${icon}</span><span><strong>${label}</strong>${hint ? `<small>${hint}</small>` : ''}</span>
    <input type="checkbox" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''}></label>`;

  function sourcesHtml() {
    if (!sources) return `<p class="muted">${t('area_export.checking')}</p>`;
    return `<ul class="export-sources">${sources.map((s) => `<li class="${s.rule}"><span class="msr">${RULE[s.rule]}</span><span>${esc(s.what)}
      <small>${esc([s.by, s.license].filter(Boolean).join(' · '))}${s.by || s.license ? '<br>' : ''}${t(`area_export.rule.${s.rule}`)}</small></span></li>`).join('')}</ul>
      <button type="button" class="link-button" data-x="copy"><span class="msr">content_copy</span> ${t('area_export.copy')}</button>`;
  }
  function numbers() {
    const b = bounds(), w = want(b), far = map.getZoom() < MIN_ZOOM;
    const [gw, gh] = groundSize(b);
    frame.firstChild.textContent = far ? t('area_export.closer') : `${length(gw)} × ${length(gh)}`;
    const none = far || (!w.image && !w.heights) || (st.what !== 'heights' && !w.labels.length);
    const levels = (kind) => steps(b, kind).map((m, i) => [i, `${num(m, 2)} m`]);
    const set = (sel, html) => { const el = box.querySelector(sel); if (el && el.innerHTML !== html) el.innerHTML = html; };
    set('[data-part=image]', chips('image', levels('image'), Math.min(st.level.image, levels('image').length - 1)));
    set('[data-part=heights]', chips('heights', levels('heights'), Math.min(st.level.heights, levels('heights').length - 1)));
    const c = corners(b);
    set('.export-corners', ['top_right', 'bottom_left'].map((k) => `<b>${t(`area_export.corner.${k}`)}</b> ${c[k].mgrs ?? `${c[k].wgs84.lat}, ${c[k].wgs84.lon}`}`).join('<br>'));
    const go = box.querySelector('[data-x=go]');
    go.disabled = none && !busy;
    go.innerHTML = busy ? `<span class="msr">close</span> ${t('common.cancel')}` : `<span class="msr">download</span> ${t('area_export.go')} (≈ ${size(estimate(b, w))})`;
    set('.export-note', esc(note));
  }
  /** Quellen für den Ausschnitt nachsehen – erst, wenn die Karte einen Moment steht */
  let later = null;
  function askSources() {
    clearTimeout(later);
    asked += 1;
    const mine = asked;
    sources = null;
    box.querySelector('.export-license').innerHTML = sourcesHtml();
    if (map.getZoom() < MIN_ZOOM) return;
    later = setTimeout(async () => {
      const b = bounds();
      const list = await sourcesOf(b, want(b)).catch(() => []);
      if (mine !== asked || !box.isConnected) return;
      sources = list;
      box.querySelector('.export-license').innerHTML = sourcesHtml();
    }, 700);
  }

  function paint() {
    const y = box.scrollTop;
    const img = st.what !== 'heights', hts = st.what !== 'image';
    box.innerHTML = `
      <header><strong>${t('area_export.title')}</strong><button type="button" class="button" data-shape="round no-background" data-x="close" title="${t('common.close')}"><span class="msr">close</span></button></header>
      <fieldset ${busy ? 'disabled' : ''}>
        ${chips('what', [['both', t('area_export.what.both'), 'layers'], ['image', t('area_export.what.image'), 'image'], ['heights', t('area_export.what.heights'), 'landscape']], st.what)}
        ${img ? `<h4>${t('area_export.base')}</h4>
        ${chips('base', [['map', t('layers_menu.base.map'), 'map'], ['sat', t('layers_menu.base.sat'), 'satellite_alt'], ['none', t('area_export.none'), 'block']], st.base)}
        <h4>${t('area_export.layers')}</h4>
        ${st.base === 'sat' ? check('names', '1', st.names, 'signpost', t('area_export.names')) : ''}
        ${check('relief', '1', st.relief, 'terrain', t('layers_menu.relief.title'))}
        ${trails.map((x) => check('trail', x.key, st.trails.has(x.key), x.icon, x.label)).join('')}
        ${own.map((l) => check('own', l.id, st.own.has(l.id), l.raster ? 'grid_on' : 'scatter_plot', esc(l.name), l.source?.kind === 'plugin' ? t('area_export.plugin') : t('area_export.own'))).join('')}` : ''}
        <h4>${t('area_export.detail')}</h4>
        ${img ? `<div class="export-detail"><span>${t('area_export.image')}</span><div data-part="image"></div></div>
        <div class="export-detail"><span>${t('area_export.format')}</span>${chips('format', [['jpg', 'JPG'], ...(canWebp() ? [['webp', 'WebP']] : []), ['png', 'PNG']], st.format)}</div>` : ''}
        ${hts ? `<div class="export-detail"><span>${t('area_export.heights')}</span><div data-part="heights"></div></div>` : ''}
      </fieldset>
      <h4>${t('area_export.rules')}</h4>
      <div class="export-license">${sourcesHtml()}</div>
      <h4>${t('area_export.corners')}</h4>
      <p class="export-corners"></p>
      <footer><p class="export-note" role="status"></p><button type="button" class="button primary" data-x="go"></button></footer>`;
    box.scrollTop = y;
    numbers();
  }

  async function go() {
    if (busy) { busy.abort(new DOMException('', 'AbortError')); return; }
    const b = bounds(), w = want(b);
    busy = new AbortController();
    note = t('area_export.progress.image');
    paint();
    try {
      const r = await exportArea(map, b, w, { signal: busy.signal, onProgress: (what, p) => {
        note = what === 'heights' ? t('area_export.progress.heights', { pct: Math.round((p ?? 0) * 100) }) : t(`area_export.progress.${what}`);
        box.querySelector('.export-note').textContent = note;
      } });
      await download(`wmap-ausschnitt-${new Date().toISOString().slice(0, 10)}.zip`, r.blob, 'application/zip');
      note = r.missing.length ? t('area_export.gaps') : t('area_export.done', { size: size(r.blob.size) });
    } catch (err) {
      note = err?.name === 'AbortError' ? '' : t('area_export.error.failed', { error: err?.message ?? err });
    }
    busy = null;
    if (box.isConnected) paint(); else if (note) toast(note);
  }

  const onMove = () => { if (!busy) numbers(); };
  const onStop = () => { if (!busy) askSources(); };
  const onSize = () => { place(); numbers(); };
  function close() {
    busy?.abort(new DOMException('', 'AbortError'));
    clearTimeout(later);
    asked += 1;
    map.off('move', onMove); map.off('moveend', onStop);
    removeEventListener('resize', onSize); removeEventListener('keydown', onKey);
    document.body.classList.remove('exporting');
    frame.remove(); box.remove();
  }
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  box.close = close;
  box.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'close') close();
    if (x === 'go') go();
    if (x === 'copy') navigator.clipboard.writeText(creditLine(sources ?? [])).then(() => toast(t('area_export.copied'))).catch(() => {});
  });
  box.addEventListener('change', (e) => {
    const el = e.target;
    if (el.name === 'image' || el.name === 'heights') { st.level[el.name] = Number(el.value); numbers(); return; }
    if (el.name === 'trail' || el.name === 'own') { const set = st[el.name === 'own' ? 'own' : 'trails']; if (el.checked) set.add(el.value); else set.delete(el.value); }
    else if (el.type === 'checkbox') st[el.name] = el.checked;
    else st[el.name] = el.value;
    note = '';
    local.set(KEY, { what: st.what, format: st.format });
    paint();
    askSources();
  });
  map.on('move', onMove); map.on('moveend', onStop);
  addEventListener('resize', onSize); addEventListener('keydown', onKey);
  paint(); place(); numbers(); askSources();
  return { close, bounds, state: st };
}
