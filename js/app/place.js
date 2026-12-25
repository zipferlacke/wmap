/**
 * Ort im Sheet: Details, Knöpfe, Bild und Preise; Punkt auf der Karte; Verkehrsmeldung.
 */
import { carLink, sendToCar } from '../data/car-link.js';
import { showHighlight } from '../map/map.js';
import { lookupRegion, regionOf } from '../core/region.js';
import { tileAddress } from '../map/tile-address.js';
import * as geocode from '../services/geocode.js';
import { byId } from '../core/categories.js';
import { addRow, describePoi, lacksHours, poiCard, categoryFor } from '../ui/poi-info.js';
import * as osm from '../osm/objects.js';
import { placeMedia, fuelPrices } from '../services/media.js';
import { fetchMenu, hasPhotos, isEatery, isFood, menuLink } from '../services/menu.js';
import { photosOf } from '../services/photos.js';
import { photoStrip, sitePhotos, siteSource } from '../ui/photos.js';
import { menuChip } from './menu.js';
import { whenText } from '../services/roads.js';
import { chargerAt } from '../services/charging.js';
import { chargerHtml } from './charging.js';
import { isStop } from '../services/transit.js';
import { places } from '../data/saved.js';
import { share, placeUrl } from '../ui/share.js';
import { toast } from '../ui/dialogs.js';
import { editPlace, addPlace } from '../osm/edit.js';
import { account } from '../osm/api.js';
import { bboxAround, clockFormat, distance, esc } from '../core/geo.js';
import { fmtDms, fmtLatLon, fmtMgrs, fmtPlus, fmtUtm } from '../core/coords.js';
import { local } from '../data/store.js';
import { clearCategory, runCategory } from './category.js';
import { $, afterLayout, chipHtml, current, extentToBounds, fitTo, lastHl, map, markerEl, parseTags, q, releaseLock, sheet, showHl, state, viewPadding } from './core.js';
import { isPoi } from './drive-target.js';
import { showLayerInfo } from './map-clicks.js';
import { nav } from './nav.js';
import { clearReach, openReach, reach } from './reach.js';
import { addVia, enterRoute, leaveRouteMode, setWaypoint } from './route-plan.js';
import { rememberPlace, togglePlace } from './search.js';
import { resetStop, showStop, transitLine } from './stops.js';
import { TRAFFIC_ICON, TRAFFIC_LABEL } from './traffic-along.js';
import { back, closeAll, openSheet, remember, replaceTop, stack } from './views.js';
import { t, locale } from '../core/i18n.js';

/* ── Ort ──────────────────────────────────────────────────────────────────── */

/**
 * Koordinaten jedes Orts, gleich unter dem Namen: Breite/Länge und MGRS (UTMREF – das Gitter von NATO, Bundeswehr,
 * Feuerwehr, THW) immer, aufgeklappt dazu UTM, Plus Code und Grad/Minuten/Sekunden. Ein Tipp kopiert. Ob
 * aufgeklappt, merkt sich WMap.
 */
const MORE_FORMATS = [[t('place.coords.formats.utm'), fmtUtm], [t('place.coords.formats.plus'), fmtPlus], [t('place.coords.formats.dms'), fmtDms]];
const COORDS_OPEN = 'wmap.coordsOpen';
function paintCoords(box, p) {
  const open = !!local.get(COORDS_OPEN, false);
  const btn = (text, icon = 'content_copy') => `<button type="button" class="coord" data-copy="${esc(text)}" title="${t('place.coords.copy')}"><span class="msr">${icon}</span>${esc(text)}</button>`;
  const mgrs = fmtMgrs(p);
  box.innerHTML = `<div class="coord-main">${btn(fmtLatLon(p), 'my_location')}${mgrs ? btn(mgrs, 'grid_4x4') : ''}
      <button type="button" class="coord-more" aria-expanded="${open}" title="${t('place.coords.more')}"><span class="msr">expand_more</span></button></div>
    <dl class="coord-list"${open ? '' : ' hidden'}>${MORE_FORMATS.map(([label, fmt]) => [label, fmt(p)]).filter(([, v]) => v)
      .map(([label, v]) => `<div><dt>${esc(label)}</dt><dd>${btn(v)}</dd></div>`).join('')}</dl>`;
}
{
  const box = $('[data-view="place"] .place-coords');
  box.addEventListener('click', (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) {
      const text = copy.dataset.copy;
      navigator.clipboard?.writeText(text).then(() => toast(t('place.coords.copied', { text })), () => toast(t('place.coords.copy_failed')));
      return;
    }
    const more = e.target.closest('.coord-more');
    if (!more) return;
    const open = more.getAttribute('aria-expanded') !== 'true';
    more.setAttribute('aria-expanded', String(open));
    box.querySelector('.coord-list').hidden = !open;
    local.set(COORDS_OPEN, open);
  });
}

let placeMarker = null;
let placeCtl = null;

const NEARBY = ['parking', 'fuel', 'charging', 'restaurant', 'cafe', 'bakery', 'supermarket', 'toilets', 'bus', 'hotel'];

/*
 * Liegt ein Ort über einer anderen Ansicht (Liste, Planung, Navigation),
 * merkt sich overState, was darunter hervorgehoben war.
 */
let overState = null;

/** Darübergelegten Ort vergessen (alles zu – closeAll) */
export function resetOver() { overState = null; }

/** Ortsmarker weg – z. B. wenn die Routenplanung übernimmt */
export function removePlaceMarker() {
  placeMarker?.remove();
  placeMarker = null;
}

/** Gibt es gerade etwas, über das sich ein Ort legen soll? */
export const overContext = () => nav.active || state.mode === 'route' || !!state.category || !!reach.features?.length
  || ['survey', 'navsearch', 'category', 'reach'].includes(sheet.dataset.current);

/** Darübergelegten Ort schließen, die Hervorhebung darunter zurückholen. */
export function closeOver() {
  if (!overState) return;
  transitLine.clear();
  placeMarker?.remove();
  placeMarker = null;
  placeCtl?.abort();
  state.place = null;
  showHl(overState.hl);
  overState = null;
}

// „Öffnungszeiten“ bzw. „Speisekarte“ hinzufügen, „Feiertage eintragen“ unter den Öffnungszeiten
$('[data-view="place"]').addEventListener('click', (e) => {
  const hours = e.target.closest('[data-edit-hours]');
  if (hours) editCurrentPlace(hours.dataset.editHours || 'hours');
  else if (e.target.closest('[data-edit-menu]')) editCurrentPlace('menu');
});

/** Lässt sich der Ort gerade in OpenStreetMap ergänzen? Unterwegs nicht. */
const canAdd = (f) => !nav.active && !!f.properties.osm_type && !!f.properties.osm_id && !!f.properties._tags;
/** Mit OSM-Konto „Hinzufügen“, ohne „Vorschlagen“ (geht als Hinweis) */
const addLabel = () => (account.loggedIn() ? t('place.add.add') : t('place.add.suggest'));

/**
 * Ort zeigen: Marker, Sheet mit Details, Hervorhebung der echten Form.
 * @param opts.over  über die aktuelle Ansicht legen (Liste, Planung, Navigation)
 *                   statt sie zu schließen – Zurück führt dorthin
 * @param opts.fly   Karte hinbewegen
 */
export async function showPlace(f, { push = true, fly = true, over = false } = {}) {
  if (!over) {
    leaveRouteMode();
    clearCategory();
    clearReach();
    overState = null;
  } else {
    overState ??= { hl: lastHl };
  }
  if (state.place !== f) expandPlaceActions(false);
  state.place = f;
  const d = f.properties._point ? { title: f.properties.name, type: '', subtitle: '' } : geocode.describe(f);
  const p = f.geometry.coordinates;
  if (!over) {
    q.value = d.title;
    $('#q-clear').hidden = false;
  }
  if (push) {
    const entry = () => showPlace(f, { push: false, fly: false, over });
    if (over && stack.at(-1)?.view === 'place') replaceTop('place', entry);
    else remember('place', entry);
    if (!over && !f.properties._point) rememberPlace(f);
  }

  const view = $('[data-view="place"]');
  $('.place-title', view).textContent = d.title;
  $('.place-sub', view).textContent = [d.type, d.subtitle].filter(Boolean).join(' · ');
  $('.nearby', view).innerHTML = NEARBY.map((id) => chipHtml(byId(id))).join('');
  $('.nearby-wrap', view).hidden = nav.active || state.mode === 'route';
  paintPlaceActions();
  const facts = $('.place-facts', view);
  facts.innerHTML = '';
  paintCoords($('.place-coords', view), p);
  $('.place-layers', view).innerHTML = '';
  resetStop();
  $('.place-transit', view).innerHTML = '';
  openSheet('place');

  placeMarker?.remove();
  placeMarker = new maplibregl.Marker({ element: markerEl('place', 'location_on'), anchor: 'bottom' })
    .setLngLat(p).addTo(map);

  const bounds = extentToBounds(f.properties.extent);
  if (fly) {
    if (bounds) afterLayout(() => fitTo(bounds));
    else afterLayout(() => { releaseLock(); map.flyTo({ center: p, zoom: Math.max(map.getZoom(), 16), padding: viewPadding(), duration: 1200 }); });
  }

  // Ohne Namen (Parkplatz, Bank, Toilette …) steht groß, was es ist – nicht „Ort“; die Art klein darunter bleibt
  const unnamed = !f.properties.name && !f.properties._point && !f.properties.street;
  let menu = null;
  /** Speisekarte zu den Links des Orts, statt eines eingetragenen Links zu ihr */
  const addMenu = () => {
    if (!menu) return;
    const card = $('.poi-card', facts);
    let links = $('.poi-links', facts);
    if (!links) {
      links = Object.assign(document.createElement('div'), { className: 'poi-links' });
      const after = card && ($('.poi-access', card) ?? $('.poi-status', card) ?? $('header', card));
      if (after) after.after(links); else facts.append(links);
    }
    [...links.children].find((a) => a !== menu && a.firstElementChild?.textContent === 'menu_book')?.remove();
    links.prepend(menu);
  };
  const show = (tags) => {
    const info = describePoi(tags, { name: unnamed ? '' : d.title, fallbackType: d.type, point: p });
    const addHours = canAdd(f) && lacksHours(tags) ? addRow('schedule', t('place.add.no_hours'), addLabel(), 'data-edit-hours') : '';
    facts.innerHTML = info.facts.length || info.status || info.website || addHours ? poiCard(info, { addHours, editHours: canAdd(f) ? (account.loggedIn() ? t('place.add.change') : t('place.add.suggest_change')) : '' }) : '';
    addMenu();
    const title = unnamed && (tags.name || tags.brand || info.type);
    if (title) {
      f.properties.name = title;
      $('.place-title', view).textContent = title;
      if (!over) q.value = title;
    }
    if (!d.type && info.type) $('.place-sub', view).textContent = [info.type, d.subtitle].filter(Boolean).join(' · ');
  };

  // Über einer Liste bleibt deren Hervorhebung; der Umriss kommt dazu
  const under = over ? overState.hl : {};
  showHl(under);
  const media = $('.place-media', view);
  media.replaceChildren();
  const { osm_type: type, osm_id: id } = f.properties;
  const huge = bounds && (bounds[2] - bounds[0] > 4 || bounds[3] - bounds[1] > 4);
  if (f.properties._tags) { show(f.properties._tags); }
  else if (!f.properties._point) {
    // Erst das, was wir schon wissen – die Details kommen nach
    show(f.properties.osm_key ? { [f.properties.osm_key]: f.properties.osm_value } : {});
  }
  // Ladesäule aus der Ladesäulen-Datenbank (ohne OSM-ID): Belegung steht schon fest
  if (f.properties._charger) media.insertAdjacentHTML('beforeend', chargerHtml(f.properties._charger));
  if (!type || !id) return;

  placeCtl?.abort();
  placeCtl = new AbortController();
  const { signal } = placeCtl;
  const still = () => state.place === f && !signal.aborted;

  // Umriss nebenher – bei Relationen (Fluss, Stadt) kann das dauern
  if (!huge) {
    osm.shape(type, id, { signal }).then(({ shapes }) => {
      if (!still()) return;
      const mine = shapes.map((x) => ({ ...x, properties: { ...x.properties, color: '#e8590c' } }));
      showHighlight(map, { shapes: [...(under.shapes ?? []), ...mine], points: under.points ?? [] });
    }).catch(() => {});
  }

  facts.classList.add('loading');
  try {
    const tags = f.properties._tags ?? await osm.tags(type, id, { signal });
    if (!still()) return;
    f.properties._tags = tags;
    show(tags);
    facts.classList.remove('loading');
    if (isStop(tags)) showStop(f, tags, d.title, signal);
    // Feiertage und Ortszeit richten sich nach Land und Bundesland – einmal je Gegend nachgeschlagen, dann neu gezeigt
    if (tags.opening_hours) {
      const before = JSON.stringify(regionOf(p));
      lookupRegion(p).then((r) => { if (still() && JSON.stringify(r) !== before) show(tags); });
    }
    await enrich(tags, p, media, signal, { editable: canAdd(f), address: f.properties, onMenu: (chip) => { menu = chip; addMenu(); } });
  } catch { /* Details sind Zugabe */ } finally {
    facts.classList.remove('loading');
  }
}

/** Ort aus OSM bearbeiten */
function editCurrentPlace(open = null) {
  const f = state.place;
  if (!f?.properties.osm_type || !f.properties.osm_id) return;
  editPlace({
    osm: { type: { N: 'node', W: 'way', R: 'relation' }[f.properties.osm_type] ?? f.properties.osm_type, id: Number(f.properties.osm_id) },
    tags: f.properties._tags ?? {}, point: f.geometry.coordinates, title: geocode.describe(f).title,
  }, { toast, open }).then(() => { if (state.place === f && f.properties._tags) showPlace(f, { push: false, fly: false, over: !!overState }); });
}

/** Es stehen nur die wichtigsten Knöpfe da; der Pfeil zeigt alle. */
export function expandPlaceActions(open = true) {
  const box = $('[data-view="place"] .actions');
  box.classList.toggle('open', open);
  const more = box.querySelector('.actions-more');
  if (!more) return;
  more.setAttribute('aria-expanded', String(open));
  more.title = open ? t('place.actions.less') : t('place.actions.more');
  more.setAttribute('aria-label', more.title);
}

/**
 * Knöpfe je nach Lage: normal Route/Start/Erreichbar, in der Planung
 * Ziel/Zwischenziel/Start, in der Navigation Zwischenstopp.
 */
export function paintPlaceActions() {
  const f = state.place;
  if (!f) return;
  const point = f.geometry.coordinates;
  // Freier Punkt: „Punkt auf der Karte“ (als Wegpunkt später nach der Adresse benannt) – ein geteilter Ort oder
  // geo:-Link behält seinen Namen
  const label = f.properties._point ? (f.properties.name || t('map.point_on_map')) : geocode.describe(f).title;
  const wp = { label, point, me: false, ...(isPoi(f) ? { poi: true } : {}) };
  const toRoute = (fn) => () => { if (stack.at(-1)?.view === 'place') back(); fn(); };
  let list;
  if (nav.active) {
    list = [['add_location_alt', t('place.actions.add_stop'), true, () => { nav.addStop(point); closeAll(); }]];
  } else if (state.mode === 'route') {
    list = [
      ['location_on', t('place.actions.as_destination'), true, toRoute(() => setWaypoint(state.waypoints.length - 1, wp))],
      current() && ['add_location_alt', t('route.form.add_via'), false, toRoute(() => addVia(point, label))],
      ['trip_origin', t('place.actions.as_start'), false, toRoute(() => setWaypoint(0, wp))],
    ];
  } else {
    list = [
      // Route, Teilen, Merken immer; der Rest (letzter Wert true) erst ausgeklappt. „Als Start“ gibt es in der Routenplanung
      ['directions', t('place.actions.route'), true, () => enterRoute({ to: wp })],
      // Mit Android Auto verbunden: der Ort geht ans Auto – dort Route, Parkplatz davor und „Los“
      carLink.connected && ['directions_car', t('place.actions.to_car'), false, () => sendToCar({ type: 'place', point, label, poi: !!wp.poi }, toast), true],
      ['share', t('place.actions.share'), false, () => share({ title: label, text: label, url: () => placeUrl(point, label), geo: { point, name: label } }, toast)],
      [places.find(point) ? 'bookmark_added' : 'bookmark_add', places.find(point) ? t('place.actions.saved') : t('place.actions.save'), false,
        () => togglePlace(f, point, label, f.properties._point ? '' : geocode.describe(f).subtitle)],
      ['radar', t('reach.title'), false, () => openReach({ origin: point, label }), true],
      ['streetview', t('place.actions.look_around'), false, () => { closeAll(); dispatchEvent(new CustomEvent('wmap:street', { detail: point })); }, true],
      // OpenStreetMap: Ort aus OSM bearbeiten, am freien Punkt einen neuen eintragen
      f.properties._point
        ? ['add_business', t('place.actions.add_here'), false, () => addPlace(point, { address: f.properties._address ?? {}, toast }), true]
        : f.properties.osm_type && f.properties.osm_id && ['edit_location_alt', t('place.actions.edit'), false, () => editCurrentPlace(), true],
    ];
  }
  const box = $('[data-view="place"] .actions');
  box.replaceChildren(...list.filter(Boolean).map(([icon, text, primary, fn, extra]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `button${primary ? ' primary' : ''}${extra ? ' extra' : ''}`;
    b.innerHTML = `<span class="msr">${icon}</span> ${esc(text)}`;
    b.addEventListener('click', fn);
    return b;
  }));
  const first = box.querySelector('.extra');
  if (first) {
    const more = Object.assign(document.createElement('button'), { type: 'button', className: 'button actions-more', innerHTML: '<span class="msr">expand_more</span>' });
    more.addEventListener('click', () => expandPlaceActions(!box.classList.contains('open')));
    first.before(more);
    expandPlaceActions(box.classList.contains('open'));
  }
}

const HOUSE_M = 40;

/** Langes Drücken / Rechtsklick (oder Koordinate in der Suche): der Punkt als Ort, Adresse per Rückwärtssuche. */
export function showPoint(point, { fly = false, name = '', zoom = null } = {}) {
  const f = { type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: { name: name || t('map.point_on_map'), _point: true } };
  showPlace(f, { over: overContext(), fly: fly && !zoom });
  if (fly && zoom) map.flyTo({ center: point, zoom, padding: viewPadding(), duration: 1200 });
  $('[data-view="place"] .place-sub').textContent = t('place.address_searching');
  showLayerInfo(point, $('[data-view="place"] .place-layers'));
  const sub = (text) => { if (state.place === f) $('[data-view="place"] .place-sub').textContent = text; };
  const title = (address) => {
    f.properties.name = address;
    $('[data-view="place"] .place-title').textContent = address;
    paintPlaceActions();
  };
  // Sofort aus der Kachel der Karte (map/tile-address.js); Postleitzahl und Ort kommen vom Suchdienst nach
  let local = null, answered = false;
  const kept = () => (local && !local.sure ? t('map.near_place', { place: `${local.street} ${local.housenumber}` }) : '');
  const fromTile = name ? Promise.resolve() : tileAddress(map, point).catch(() => null).then((a) => {
    local = a;
    if (!a || answered || state.place !== f) return;
    if (a.sure) { title(`${a.street} ${a.housenumber}`); sub('\u00a0'); } else sub(kept());
  });
  geocode.reverse(point).then(async (r) => {
    // Auf ein Haus gedrückt (Adresse mit Hausnummer höchstens 40 m entfernt)? Ohne zählt die Adresse der Karte – dann
    // kurz auf sie warten
    const house = !name && r?.properties.street && r.properties.housenumber && distance(point, r.geometry.coordinates) <= HOUSE_M;
    if (house) answered = true; else await fromTile;
    if (state.place !== f) return;
    if (!r) { sub(kept()); return; }
    // Adresse als Vorschlag, falls hier ein Ort eingetragen wird
    f.properties._address = r.properties;
    const d = geocode.describe(r);
    // Haus: Die Adresse ist der Titel, der Ort
    // darunter – auch als Name beim Teilen, Merken und als Wegpunkt. Sonst „Punkt auf der Karte“, „bei …“
    const p = r.properties;
    if (house) {
      // Nur die Adresse – ein Geschäft im Haus (Name des Treffers) ist nicht das, worauf gedrückt wurde
      const address = geocode.describe({ properties: { ...p, name: undefined } });
      title(address.title);
      sub(address.subtitle);
      return;
    }
    // Der Suchdienst kennt hier kein Haus, die Karte schon: ihre Adresse bleibt, dazu Postleitzahl und Ort
    if (local?.sure) { sub([p.postcode, p.city ?? p.town ?? p.village].filter(Boolean).join(' ')); return; }
    sub(t('map.near_place', { place: [d.title, d.subtitle].filter(Boolean).join(', ') }));
  }).catch(async () => { await fromTile; sub(kept()); });
}

/**
 * Bild, Kurzbeschreibung aus Wikipedia, bei Tankstellen aktuelle Preise,
 * bei Ladesäulen Stecker und Belegung. Alles optional; was es nicht gibt, bleibt weg.
 */
async function enrich(tags, point, box, signal, { editable = false, address = {}, onMenu }) {
  // Feste Plätze, damit nichts springt, wenn die Antworten in beliebiger Reihenfolge kommen
  const slot = (cls) => { const el = Object.assign(document.createElement('div'), { className: `media-slot ${cls}` }); box.append(el); return el; };
  const head = slot('slot-head'), food = slot('slot-menu'), strip = slot('slot-photos');
  const photo = (src) => {
    head.insertAdjacentHTML('afterbegin', `<figure class="place-photo"><img class="place-img" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer"></figure>`);
    // Kaputte Bildlinks still entfernen
    head.querySelector('.place-img').addEventListener('error', (e) => e.target.closest('figure').remove());
  };
  const media = placeMedia(tags, { signal }).then((m) => {
    if (signal.aborted) return;
    if (m.image) photo(m.image);
    if (m.extract) head.insertAdjacentHTML('beforeend', `<p class="place-extract">${esc(m.extract)}${m.link ? ` <a href="${esc(m.link)}" target="_blank" rel="noopener">${t('place.wikipedia')}</a>` : ''}</p>`);
  });
  const jobs = [media];
  const reach = photoReach(tags);
  if (reach) {
    jobs.push(photosOf(tags, point, { radius: reach, signal }).then(({ list, own }) => {
      if (!signal.aborted && list.length) strip.append(photoStrip(list, own ? t('photos.of_place') : t('photos.nearby')));
    }).catch(() => {}));
  }
  jobs.push(fetchMenu(tags, { signal }).then(async (m) => {
    if (signal.aborted) return;
    // Lokal ohne Karte: weder verlinkt noch auf der Website gefunden
    const site = tags.website ?? tags['contact:website'] ?? tags.url;
    if (editable && isEatery(tags) && !menuLink(tags) && (m ? m.kind === 'none' : !site)) food.innerHTML = addRow('menu_book', t('place.add.no_menu'), addLabel(), 'data-edit-menu');
    if (!m) return;
    // Mehrere Karten (Filialen): Ortsteil und Stadt entscheiden, welche zuerst kommt – notfalls nachgeschlagen
    const near = m.files?.length > 1 && !address.district ? (await geocode.reverse(point).catch(() => null))?.properties ?? {} : {};
    if (signal.aborted) return;
    const where = { ...near, ...address };
    const chip = menuChip(m, tags.name, [tags['addr:suburb'], where.district, where.locality, tags['addr:city'], where.city, tags['addr:street'], where.street].filter(Boolean));
    if (chip) onMenu(chip);
    let page = m.url ?? site;
    if (page && !/^https?:/i.test(page)) page = `https://${page}`;
    if (m.photos?.length && page && hasPhotos(tags)) strip.prepend(photoStrip(sitePhotos(m.photos, page), t('photos.website'), siteSource(page)));
  }).catch(() => {}));
  if (categoryFor(tags)?.id === 'fuel') {
    jobs.push(fuelPrices(point, { signal }).then((pr) => { if (!signal.aborted && pr) box.insertAdjacentHTML('beforeend', fuelHtml(pr)); }).catch(() => {}));
  }
  if (categoryFor(tags)?.id === 'charging') {
    jobs.push(chargerAt(point, { signal }).then((s) => {
      if (!signal.aborted && s) box.insertAdjacentHTML('beforeend', chargerHtml(s));
    }).catch(() => {}));
  }
  // Abfahrten an Bahnhöfen kommen mit allen anderen Haltestellen aus dem
  // Fahrplan (showStop, EFA) – eine eigene Zugliste wäre doppelt
  await Promise.all(jobs);
}

/** So weit um den Ort dürfen Fotos liegen (m); 0: hier keine suchen (Haltestellen, Parkplätze, Automaten, Häuser …) */
function photoReach(tags) {
  if (!tags.name || isStop(tags) || tags.highway || tags.boundary || tags.place || tags.shop) return 0;
  if (isFood(tags)) return 35;
  if (['viewpoint', 'attraction', 'theme_park', 'zoo'].includes(tags.tourism) || tags.natural || tags.waterway || tags.leisure === 'park' || tags.leisure === 'nature_reserve') return 250;
  if (tags.historic || tags.tourism || tags.leisure || ['place_of_worship', 'theatre', 'townhall', 'fountain', 'marketplace', 'university', 'library', 'arts_centre', 'cinema'].includes(tags.amenity) || tags.man_made) return 90;
  return 0;
}

function fuelHtml(pr) {
  const cur = pr.currency ?? 'EUR';
  // Euro mit drei Stellen wie an der Säule, andere Währungen, wie man sie dort schreibt
  const price = (v) => (typeof v !== 'number' || !(v > 0) ? '–' : cur === 'EUR'
    ? `${v.toLocaleString(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 }).replace(/(\d)$/, '<sup>$1</sup>')} ${t('place.fuel.euro')}`
    : esc(v.toLocaleString(locale, { style: 'currency', currency: cur, minimumFractionDigits: cur === 'ISK' ? 1 : 2, maximumFractionDigits: cur === 'ISK' ? 1 : 2 })));
  const kinds = ['p95', 'e5', 'e10', 'regular', 'premium', 'diesel'].filter((k) => k in pr && (pr[k] || (cur === 'EUR' && !('p95' in pr) && !pr.at)));
  const at = pr.at ? new Date(pr.at * 1000) : null;
  const when = at && t('place.fuel.at', { time: at.toLocaleString(locale, { day: 'numeric', month: 'numeric', ...clockFormat() }) });
  return `<div class="fuel-prices${pr.open === false ? ' closed' : ''}" style="--n:${kinds.length}">
    ${kinds.map((k) => `<div><small>${t(`place.fuel.${k}`)}</small><strong>${price(pr[k])}</strong></div>`).join('')}
    <p>${pr.open === false ? t('place.fuel.closed') : when || t('place.fuel.live')} · ${t('place.fuel.source', { source: esc(pr.source) })}</p></div>`;
}

export function clearPlace() {
  transitLine.clear();
  state.place = null;
  placeMarker?.remove();
  placeMarker = null;
  placeCtl?.abort();
  showHl({});
}

export const placeWaypoint = (f) => ({ label: geocode.describe(f).title, point: f.geometry.coordinates, me: false, ...(isPoi(f) ? { poi: true } : {}) });

/** Feature im Photon-Format aus einem Overpass-Punkt (Kategorie-Treffer). */
export function featureFromPoint(p) {
  const [type, id] = String(p.properties.id ?? '').split('/');
  const tags = parseTags(p.properties.tags);
  const cat = categoryFor(tags);
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: p.geometry.coordinates },
    properties: {
      name: p.properties.name || cat?.one, osm_type: { node: 'N', way: 'W', relation: 'R' }[type], osm_id: Number(id),
      // Sofort-Treffer aus den Kacheln kennen nur die Art – Details holt showPlace
      _tags: p.properties.prelim ? undefined : tags,
    },
  };
}

$('.nearby').addEventListener('click', (e) => {
  const cat = byId(e.target.closest('[data-cat]')?.dataset.cat);
  if (!cat || !state.place) return;
  const d = state.place.properties._point ? { title: t('place.nearby.this_point') } : geocode.describe(state.place);
  runCategory(cat, null, { bounds: bboxAround(state.place.geometry.coordinates, 1500), label: t('map.near_place', { place: d.title }), fit: true });
});


/** Meldung der Autobahn GmbH im Sheet: Art, Abschnitt, Beschreibung. */
export function showTrafficItem(item, at = null) {
  overState ??= { hl: lastHl };
  const [icon, color] = TRAFFIC_ICON[item.kind];
  const view = $('[data-view="place"]');
  state.place = null;
  const entry = () => showTrafficItem(item, at);
  if (stack.at(-1)?.view === 'place') replaceTop('place', entry); else remember('place', entry);
  $('.place-title', view).innerHTML = `<span class="msr" style="color:${color}">${icon}</span> ${esc(TRAFFIC_LABEL[item.kind])}${item.blocked ? ` · ${t('traffic.blocked')}` : ''}`;
  $('.place-sub', view).textContent = `${item.road} ${item.title}`.trim();
  $('.actions', view).replaceChildren();
  $('.place-media', view).replaceChildren();
  $('.nearby-wrap', view).hidden = true;
  const when = item.periods ? whenText(item) : '';
  $('.place-facts', view).innerHTML = `${when ? `<p class="traffic-when"><span class="msr">event</span> ${esc(when)}</p>` : ''}
    <p class="traffic-text">${item.lines.slice(0, 14).map(esc).join('<br>')}</p>
    <small class="muted">${!item.periods ? t('traffic.source') : item.source ? t('roads.source', { source: `<a href="${esc(item.source.url)}" target="_blank" rel="noopener">${esc(item.source.name)}</a>` }) : ''}</small>`;
  openSheet('place');
  placeMarker?.remove();
  placeMarker = new maplibregl.Marker({ element: markerEl('place', icon), anchor: 'bottom' }).setLngLat(at ?? item.point).addTo(map);
}
