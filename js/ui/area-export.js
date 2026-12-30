/**
 * „Ausschnitt herunterladen“ (Ebenen-Menü) als Dialog: Vorschau mit einem Rahmen zum Ziehen und den Koordinaten an
 * allen vier Ecken, darunter (breit: daneben) was in die ZIP kommt – Grundkarte, Ebenen samt Copyright, Zoomstufe des
 * Bildes, Höhendaten, Ecken zum genauen Eingeben. Gebaut wird die ZIP in data/area-export.js.
 *
 * Die Vorschau ist eine zweite Karte mit genau dem Stil, aus dem auch das Bild entsteht.
 */
import { local, download } from '../data/store.js';
import { toMerc, fromMerc, groundSize, steps, zooms, zoomStep, imageSize, estimate, corners, sourcesOf, creditLine, exportArea, previewMap, dress, canWebp } from '../data/area-export.js';
import { parseCoords } from '../core/coords.js';
import { esc } from '../core/geo.js';
import { locale, t } from '../core/i18n.js';

const KEY = 'wmap.export';
const MIN = 12;                                    // kleinster Rahmen in Bildschirmpunkten
const SHORT = 6;                                   // ab so vielen Ebenen gibt es ein Suchfeld
const num = (v, digits = 1) => v.toLocaleString(locale, { maximumFractionDigits: digits });
const size = (b) => t('offline.unit.mb', { v: num(b / 1048576, b < 1e7 ? 1 : 0) });
const length = (m) => (m >= 1000 ? `${num(m / 1000, m < 1e5 ? 1 : 0)} km` : `${num(m, 0)} m`);
const icon = (name) => `<span class="msr">${name}</span>`;
/* Von „darf man frei nutzen“ bis „muss man prüfen“ – bei mehreren Quellen zählt die strengste */
const STRICT = ['free', 'name', 'share', 'resale', 'ask', 'nc', 'nd', 'unknown'];
const FINE = ['free', 'name', 'share'];
/* Ecken im Rahmen: [West oder Ost, Süd oder Nord] als Stelle in [w, s, e, n] */
const CORNER = { top_left: [0, 3], top_right: [2, 3], bottom_left: [0, 1], bottom_right: [2, 1] };

/** Koordinaten einer Ecke in zwei Zeilen */
function coords(c, kind) {
  if (kind === 'utm' && c.utm) return [`${c.utm.zone}${c.utm.hemisphere} ${Math.round(c.utm.easting)}`, String(Math.round(c.utm.northing))];
  if (kind === 'mgrs' && c.mgrs) { const [, a, d] = c.mgrs.match(/^(\d+[A-Z]{3})(\d*)$/); return [a, `${d.slice(0, 5)} ${d.slice(5)}`]; }
  const deg = (v) => Math.abs(v).toLocaleString(locale, { minimumFractionDigits: 5, maximumFractionDigits: 5 });
  return [`${deg(c.wgs84.lat)}° ${t(c.wgs84.lat < 0 ? 'area_export.south' : 'area_export.north')}`, `${deg(c.wgs84.lon)}° ${t(c.wgs84.lon < 0 ? 'area_export.west' : 'area_export.east')}`];
}

/**
 * @param o.state   { base: 'map'|'sat', relief } – wie die Karte gerade aussieht
 * @param o.sat     Quellen für „Satellit“, unterste zuerst
 * @param o.layers  [{ key, kind: 'trail'|'rails'|'own'|'ext', label, from, icon, on, … }] – `on`: liegt gerade auf der Karte;
 *                  trail: id, tiles · own: layer · ext: ext (extensions/on-map.js)
 */
export function openAreaExport(map, { state, sat, layers, toast = () => {} }) {
  document.querySelector('dialog.area-export')?.remove();
  const saved = local.get(KEY, {});
  const st = {
    image: saved.what !== 'heights', heights: saved.what !== 'image', stamp: saved.stamp !== false,
    base: state.base, on: new Set([...(state.relief ? ['relief'] : []), 'names', ...layers.filter((l) => l.on).map((l) => l.key)]),
    format: ['jpg', 'png'].includes(saved.format) || (saved.format === 'webp' && canWebp()) ? saved.format : 'jpg',
    coords: ['deg', 'utm', 'mgrs'].includes(saved.coords) ? saved.coords : 'deg',
    zoom: null, level: 1,                          // zoom null: noch nicht selbst gewählt
  };
  const all = () => [
    ...(st.base === 'sat' ? [{ key: 'names', label: t('area_export.names'), icon: 'signpost' }] : []),
    { key: 'relief', label: t('layers_menu.relief.title'), icon: 'terrain' }, ...layers,
  ];
  let frame = null;                                // [w, s, e, n] in EPSG:3857
  let busy = null, note = '', sources = null, asked = 0, adding = false, query = '';

  const dlg = Object.assign(document.createElement('dialog'), { className: 'area-export' });
  dlg.setAttribute('aria-label', t('area_export.title'));
  dlg.innerHTML = `
    <header><strong>${t('area_export.title')}</strong><button type="button" class="button" data-shape="round no-background" data-x="close" title="${t('common.close')}">${icon('close')}</button></header>
    <div class="export-view"><div class="export-map"></div>
      <div class="export-frame"><b></b>${Object.keys(CORNER).map((k) => `<i class="${k}" data-corner="${k}"><small></small></i>`).join('')}</div>
      <div class="export-tools"><button type="button" data-x="in" title="${t('area_export.zoom_in')}">${icon('add')}</button><button type="button" data-x="out" title="${t('area_export.zoom_out')}">${icon('remove')}</button>
        <button type="button" data-x="fit" title="${t('area_export.fit')}">${icon('crop_free')}</button></div></div>
    <div class="export-body"></div>
    <footer><p class="export-note" role="status"></p><button type="button" class="button primary" data-x="go"></button></footer>`;
  document.body.append(dlg);
  dlg.showModal();
  const $ = (s) => dlg.querySelector(s);
  const body = $('.export-body'), view = $('.export-view'), rim = $('.export-frame');

  /** Auswahl → Auftrag für data/area-export.js */
  function want() {
    const pick = (kind) => layers.filter((l) => l.kind === kind && st.on.has(l.key));
    const names = st.base === 'sat' && st.on.has('names'), relief = st.on.has('relief');
    const b = frame ?? [0, 0, 1, 1];
    const range = zooms(b, { text: st.base === 'map' || names }), z = Math.min(range.max, Math.max(range.min, st.zoom ?? range.start));
    const m = steps(b);
    const base = st.base === 'none' ? null : t(`layers_menu.base.${st.base}`);
    return {
      z, range, image: st.image ? zoomStep(b, z) : 0, heights: st.heights ? m[Math.min(st.level, m.length - 1)] ?? 0 : 0,
      format: st.format, stamp: st.stamp, base: st.base, names, relief, sat, trails: pick('trail'), rails: pick('rails').length > 0,
      own: pick('own').map((l) => l.layer), ext: pick('ext').map((l) => l.ext),
      labels: [base, ...all().filter((l) => st.on.has(l.key)).map((l) => l.label)].filter(Boolean),
    };
  }

  /* ── Vorschau und Rahmen ──────────────────────────────────────────────── */

  const c = map.getCenter();
  const small = previewMap(map, want(), { container: $('.export-map'), center: c, zoom: Math.max(1, map.getZoom()), minZoom: 1, dragRotate: false, pitchWithRotate: false, touchPitch: false });
  small.touchZoomRotate.disableRotation();
  small.keyboard.disableRotation();
  // Bahnstrecken und eigene Ebenen kommen dazu, sobald der Stil geladen ist
  dress(map, small, want());

  /** Rahmen in die Mitte der Vorschau */
  function fit() {
    const { clientWidth: w, clientHeight: h } = view, x = w * 0.17, y = Math.max(52, h * 0.17);
    const [a, b] = [small.unproject([x, h - y]), small.unproject([w - x, y])].map((p) => toMerc([p.lng, p.lat]));
    frame = [a[0], a[1], b[0], b[1]];
  }
  const px = (x, y) => { const p = small.project(fromMerc([x, y])); return [p.x, p.y]; };
  function place() {
    const [x0, y0] = px(frame[0], frame[3]), [x1, y1] = px(frame[2], frame[1]);
    Object.assign(rim.style, { left: `${x0}px`, top: `${y0}px`, width: `${x1 - x0}px`, height: `${y1 - y0}px` });
    const [w, h] = groundSize(frame);
    rim.querySelector('b').textContent = `${length(w)} × ${length(h)}`;
    const at = corners(frame);
    for (const k of Object.keys(CORNER)) {
      const two = coords(at[k], st.coords);
      rim.querySelector(`.${k} small`).innerHTML = two.map(esc).join('<br>');
      const el = body.querySelector(`[data-edit="${k}"] b`);
      if (el) el.innerHTML = two.map(esc).join('<br>');
    }
    numbers();
  }
  rim.addEventListener('pointerdown', (e) => {
    const k = e.target.closest('[data-corner]')?.dataset.corner;
    if (!k || busy) return;
    e.preventDefault(); e.stopPropagation();
    const el = e.target.closest('[data-corner]'), [cx, cy] = CORNER[k], rect = view.getBoundingClientRect();
    const [sx, sy] = px(frame[cx], frame[cy]), dx = sx - (e.clientX - rect.left), dy = sy - (e.clientY - rect.top);
    // Die Ecke gegenüber bleibt stehen, der Rahmen klappt nicht um
    const [ox, oy] = px(frame[2 - cx], frame[4 - cy]);
    el.setPointerCapture(e.pointerId);
    const drag = (ev) => {
      let x = ev.clientX - rect.left + dx, y = ev.clientY - rect.top + dy;
      x = cx ? Math.max(x, ox + MIN) : Math.min(x, ox - MIN);
      y = cy === 1 ? Math.max(y, oy + MIN) : Math.min(y, oy - MIN);
      const p = small.unproject([x, y]);
      [frame[cx], frame[cy]] = toMerc([p.lng, p.lat]);
      place();
    };
    el.addEventListener('pointermove', drag);
    el.addEventListener('lostpointercapture', () => { el.removeEventListener('pointermove', drag); askSources(); }, { once: true });
  });
  small.on('move', () => { if (frame) place(); });
  small.on('resize', () => { if (frame) place(); });

  /* ── Auswahl ──────────────────────────────────────────────────────────── */

  const chips = (name, list, value) => `<div class="export-chips" role="radiogroup">${list.map(([v, label, sym]) => `
    <label class="export-chip"><input type="radio" name="${name}" value="${v}" ${String(v) === String(value) ? 'checked' : ''}>${sym ? icon(sym) : ''}${label}</label>`).join('')}</div>`;
  const toggle = (name, value, on) => `<input type="checkbox" data-shape="toggle" name="${name}" value="${esc(value)}" ${on ? 'checked' : ''}>`;
  /** Von wem es ist und was man damit darf – je Teil des Bildes */
  function rights(of) {
    const list = sources?.filter((s) => s.of.has(of));
    if (!list) return `<small>${t('area_export.checking')}</small>`;
    if (!list.length) return '';
    const rule = STRICT[Math.max(...list.map((s) => STRICT.indexOf(s.rule)))];
    const by = [...new Set(list.map((s) => [s.by, s.license].filter(Boolean).join(' · ')).filter(Boolean))];
    return `<small>${esc(by.join(', ') || t('area_export.no_credit'))}</small><small class="rule ${FINE.includes(rule) ? 'fine' : 'check'}">${t(`area_export.rule.${rule}`)}</small>`;
  }
  const row = (l) => `<label class="layer-row">${icon(l.icon)}<span><strong>${esc(l.label)}</strong><span data-of="${esc(l.key)}">${rights(l.key)}</span></span>${toggle('layer', l.key, true)}</label>`;
  function addList() {
    const q = query.trim().toLowerCase();
    const rest = all().filter((l) => !st.on.has(l.key));
    return rest.filter((l) => !q || `${l.label} ${l.from ?? ''}`.toLowerCase().includes(q)).map((l) => `<button type="button" class="layer-row" data-add="${esc(l.key)}">${icon(l.icon)}<span><strong>${esc(l.label)}</strong>${l.from ? `<small>${esc(l.from)}</small>` : ''}</span>${icon('add')}</button>`).join('')
      || `<p class="layer-note">${t('layers_menu.no_match')}</p>`;
  }

  function paint() {
    const y = body.scrollTop, rest = all().filter((l) => !st.on.has(l.key)).length;
    body.innerHTML = `
      <fieldset ${busy ? 'disabled' : ''}>
        <div class="export-chips">${[['image', t('area_export.image'), 'image'], ['heights', t('area_export.heights'), 'landscape']].map(([k, label, sym]) => `
          <label class="export-chip"><input type="checkbox" name="${k}" ${st[k] ? 'checked' : ''}>${icon(sym)}${label}</label>`).join('')}</div>
        ${st.image ? `<h4>${t('area_export.base')}</h4>
        ${chips('base', [['map', t('layers_menu.base.map'), 'map'], ['sat', t('layers_menu.base.sat'), 'satellite_alt'], ['none', t('area_export.none'), 'block']], st.base)}
        ${st.base === 'none' ? '' : `<p class="export-rights" data-of="base">${rights('base')}</p>`}
        <h4>${t('area_export.layers')}</h4>
        <div class="export-layers">${all().filter((l) => st.on.has(l.key)).map(row).join('')}</div>
        ${rest ? `<button type="button" class="layer-row export-add" data-x="add" aria-expanded="${adding}">${icon('add')}<span><strong>${t('area_export.add')}</strong></span><small>${rest}</small>${icon(adding ? 'expand_less' : 'expand_more')}</button>
        ${adding ? `<div class="export-rest">${rest >= SHORT || query ? `<input type="search" name="q" value="${esc(query)}" placeholder="${t('layers_menu.search', { n: rest })}">` : ''}<div data-part="rest">${addList()}</div></div>` : ''}` : ''}
        <h4>${t('area_export.quality')}<span data-part="zoom"></span></h4>
        <label class="export-zoom"><small>${t('area_export.coarse')}</small><input type="range" name="zoom" step="1" aria-label="${t('area_export.quality')}"><small>${t('area_export.fine')}</small></label>
        <p class="layer-note" data-part="pixels"></p>
        <h4>${t('area_export.format')}</h4>
        ${chips('format', [['jpg', 'JPG'], ...(canWebp() ? [['webp', 'WebP']] : []), ['png', 'PNG']], st.format)}` : ''}
        ${st.heights ? `<h4>${t('area_export.heights_detail')}</h4><div data-part="heights"></div><p class="export-rights" data-of="heights">${rights('heights')}</p>` : ''}
        <h4>${t('area_export.corners')}</h4>
        ${chips('coords', [['deg', t('area_export.degrees')], ['utm', 'UTM'], ['mgrs', 'MGRS']], st.coords)}
        <div class="export-corners">${Object.keys(CORNER).map((k) => `<button type="button" data-edit="${k}"><small>${t(`area_export.corner.${k}`)}</small><b></b></button>`).join('')}</div>
        <p class="layer-note">${t('area_export.corners_hint')}</p>
        <h4>Copyright</h4>
        ${st.image ? `<label class="layer-row">${icon('copyright')}<span><strong>${t('area_export.stamp')}</strong><small>${t('area_export.stamp_hint')}</small></span>${toggle('stamp', '1', st.stamp)}</label>` : ''}
        <button type="button" class="link-button" data-x="copy">${icon('content_copy')} ${t('area_export.copy')}</button>
      </fieldset>`;
    body.scrollTop = y;
    if (frame) place();
  }

  function numbers() {
    const w = want(), set = (sel, html) => { const el = dlg.querySelector(sel); if (el && el.innerHTML !== html) el.innerHTML = html; };
    const range = body.querySelector('[name=zoom]');
    if (range) {
      Object.assign(range, { min: w.range.min, max: w.range.max, value: w.z });
      const i = imageSize(frame, w.z);
      set('[data-part=zoom]', t('area_export.zoom_level', { z: w.z }));
      set('[data-part=pixels]', [t('area_export.pixels', { m: num(w.image, w.image < 10 ? 2 : 0), w: num(i.w), h: num(i.h) }), st.base === 'sat' ? t('area_export.tiles', { n: num(i.tiles) }) : '',
        w.z === w.range.max && w.range.max < 19 ? t(w.names ? 'area_export.limit_names' : 'area_export.limit') : ''].filter(Boolean).join(' · '));
    }
    const m = steps(frame);
    set('[data-part=heights]', chips('level', m.map((v, i) => [i, `${num(v, 2)} m`]), Math.min(st.level, m.length - 1)));
    const go = $('[data-x=go]');
    go.disabled = !busy && ((!w.image && !w.heights) || (st.image && !w.labels.length));
    go.innerHTML = busy ? `${icon('close')} ${t('common.cancel')}` : `${icon('download')} ${t('area_export.go')} (≈ ${size(estimate(frame, w))})`;
    $('.export-note').textContent = note;
  }
  const showRights = () => { for (const el of body.querySelectorAll('[data-of]')) el.innerHTML = rights(el.dataset.of); };

  /** Quellen für den Rahmen nachsehen – erst, wenn er einen Moment steht */
  let later = null;
  function askSources() {
    clearTimeout(later);
    asked += 1;
    const mine = asked;
    sources = null;
    showRights();
    later = setTimeout(async () => {
      const list = await sourcesOf([...frame], want()).catch(() => []);
      if (mine !== asked || !dlg.isConnected) return;
      sources = list;
      showRights();
    }, 600);
  }
  const redraw = () => { note = ''; paint(); dress(map, small, want()); askSources(); };

  /** Ecke genau eingeben: Grad, UTM, MGRS oder Plus Code */
  function edit(btn) {
    const k = btn.dataset.edit, [cx, cy] = CORNER[k];
    const input = Object.assign(document.createElement('input'), { type: 'text', autocomplete: 'off', value: coords(corners(frame)[k], st.coords).join(' ') });
    input.setAttribute('aria-label', t(`area_export.corner.${k}`));
    let over = false;
    const end = (take) => {
      if (over) return;
      over = true;
      const typed = input.value.trim() !== input.defaultValue ? input.value : '';
      // Himmelsrichtungen der gerade gewählten Sprache in N, S, E, W
      const p = take && typed ? parseCoords(st.coords === 'deg' ? typed.replace(new RegExp(`(\\d)°?\\s*${t('area_export.east')}\\b`), '$1° E').replace(new RegExp(`(\\d)°?\\s*${t('area_export.west')}\\b`), '$1° W') : typed)?.point : null;
      if (p) {
        const [x, y] = toMerc(p), next = [...frame];
        next[cx] = x; next[cy] = y;
        if (next[0] < next[2] && next[1] < next[3]) {
          frame = next;
          small.fitBounds([fromMerc([frame[0], frame[1]]), fromMerc([frame[2], frame[3]])], { padding: { top: 60, bottom: 60, left: 60, right: 60 }, animate: false });
          askSources();
        } else toast(t('area_export.error.corner'));
      } else if (take && typed) toast(t('area_export.error.coords'));
      paint();
    };
    input.defaultValue = input.value;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); end(true); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } });
    input.addEventListener('blur', () => end(true));
    btn.replaceWith(input);
    input.focus(); input.select();
  }

  async function go() {
    if (busy) { busy.abort(new DOMException('', 'AbortError')); return; }
    const w = want();
    busy = new AbortController();
    note = t('area_export.progress.image');
    dlg.classList.add('busy');
    paint();
    try {
      const r = await exportArea(map, [...frame], w, { signal: busy.signal, onProgress: (what, p, piece) => {
        note = what === 'heights' ? t('area_export.progress.heights', { pct: Math.round((p ?? 0) * 100) }) : `${t(`area_export.progress.${what}`)}${piece ? ` ${piece}` : ''}`;
        $('.export-note').textContent = note;
      } });
      await download(`wmap-ausschnitt-${new Date().toISOString().slice(0, 10)}.zip`, r.blob, 'application/zip');
      note = r.missing.length ? t('area_export.gaps') : t('area_export.done', { size: size(r.blob.size) });
    } catch (err) {
      note = err?.name === 'AbortError' ? '' : t('area_export.error.failed', { error: err?.message ?? err });
    }
    busy = null;
    dlg.classList.remove('busy');
    if (dlg.open) paint(); else if (note) toast(note);
  }

  dlg.addEventListener('close', () => {
    busy?.abort(new DOMException('', 'AbortError'));
    clearTimeout(later);
    asked += 1;
    small.remove();
    dlg.remove();
  }, { once: true });
  dlg.addEventListener('click', (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'close') dlg.close();
    if (x === 'go') go();
    if (x === 'copy') navigator.clipboard.writeText(creditLine(sources ?? [])).then(() => toast(t('area_export.copied'))).catch(() => {});
    if (x === 'in') small.zoomIn();
    if (x === 'out') small.zoomOut();
    if (x === 'fit' && !busy) { fit(); place(); askSources(); }
    if (x === 'add') { adding = !adding; query = ''; paint(); }
    const key = e.target.closest('[data-add]')?.dataset.add;
    if (key) { st.on.add(key); redraw(); }
    const corner = e.target.closest('[data-edit]');
    if (corner) edit(corner);
  });
  dlg.addEventListener('input', (e) => {
    if (e.target.name === 'q') { query = e.target.value; body.querySelector('[data-part=rest]').innerHTML = addList(); }
    if (e.target.name === 'zoom') { st.zoom = Number(e.target.value); numbers(); }
  });
  dlg.addEventListener('change', (e) => {
    const el = e.target;
    if (!el.name || ['q', 'zoom'].includes(el.name)) return;
    if (el.name === 'level') { st.level = Number(el.value); numbers(); return; }
    if (el.name === 'layer') { if (el.checked) st.on.add(el.value); else st.on.delete(el.value); }
    else if (el.type === 'checkbox') st[el.name] = el.checked;
    else st[el.name] = el.value;
    local.set(KEY, { what: st.image === st.heights ? 'both' : st.image ? 'image' : 'heights', format: st.format, coords: st.coords, stamp: st.stamp });
    if (['layer', 'base', 'image', 'heights'].includes(el.name)) redraw(); else paint();
  });
  fit(); paint(); askSources();
  return { close: () => dlg.close(), bounds: () => [...frame], state: st, map: small, setFrame: (b) => { frame = [...b]; place(); askSources(); } };
}
