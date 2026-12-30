/**
 * Karte: Klicks, langes Drücken, Ebenen-Menü und Tastatur.
 */
import { showHover, BASE_POI_LAYERS, osmRef } from '../map/map.js';
import { keyboardControl } from '../map/keys.js';
import { streetView } from '../map/street.js';
import { mountPoiHide } from '../map/poi-hide.js';
import { mountSignals } from '../map/signals.js';
import { MY_PLACES_LAYER, mountMyPlaces } from '../map/my-places.js';
import { places } from '../data/saved.js';
import { mountPoiAccess } from '../map/poi-access.js';
import { mapLayerIds, propertyTable, styledInfo } from '../map/layers.js';
import { mountLayerMenu } from '../ui/layer-menu.js';
import { presetOf, layerInfoAt, layerInfoHtml } from '../map/presets.js';
import { ask, toast } from '../ui/dialogs.js';
import { share, streetUrl } from '../ui/share.js';
import { nearestOnLine, esc } from '../core/geo.js';
import { current, map, sheet, state } from './core.js';
import { nav } from './nav.js';
import { roadItem, ROAD_LAYERS } from './roads-layer.js';
import { featureFromPoint, overContext, showPlace, showPoint, showTrafficItem } from './place.js';
import { reach } from './reach.js';
import { isSet, setWaypoint } from './route-plan.js';
import { elevation, focusTransitLeg, selectRoute } from './route-results.js';
import { trafficItems } from './traffic-along.js';
import { closeAll } from './views.js';
import { extensionClick } from '../extensions/api.js';
import { t } from '../core/i18n.js';

/* ══════════════════════════════════════════════════════════════════════════
   Karte: Klicks und langes Drücken – alles erscheint unten im Sheet,
   auf der Karte bleibt nur die Markierung
   ══════════════════════════════════════════════════════════════════════════ */

/** Klick auf ein Symbol der Karte selbst (Parkplatz, Laden, Haltestelle …). */
function openBasePoi(feat) {
  const ref = osmRef(feat);
  const pr = feat.properties;
  const point = feat.geometry.coordinates;
  const name = pr['name:de'] ?? pr.name_de ?? pr.name;
  const f = {
    type: 'Feature', geometry: { type: 'Point', coordinates: point },
    properties: {
      name, osm_type: ref?.type, osm_id: ref?.id,
      osm_key: pr.class === 'shop' ? 'shop' : 'amenity', osm_value: pr.subclass,
    },
  };
  showPlace(f, { over: overContext(), fly: false });
}

map.on('contextmenu', (e) => { if (!street.active) showPoint(e.lngLat.toArray()); });

/* Langes Drücken auf dem Handy entspricht dem Rechtsklick */
{
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; };
  map.on('touchstart', (e) => {
    cancel();
    if (e.points.length !== 1 || street.active) return;
    timer = setTimeout(() => showPoint(e.lngLat.toArray()), 550);
  });
  map.on('touchend', cancel);
  map.on('touchmove', cancel);
  map.on('movestart', cancel);
}

const CLICKABLE = [MY_PLACES_LAYER, 'traffic-icon', 'roads-icon', 'roads-line', 'poi-nr', 'poi-dot', 'hl-nr', 'hl-dot', 'route-alt', 'hl-fill', ...BASE_POI_LAYERS];

/* Ebenen-Menü: Satellit, Umsehen, Wanderwege, eigene Ebenen und Plugins */
const layerMenu = mountLayerMenu(map, { toast, street: true });
/* Street View (map/street.js): auf Augenhöhe durch die Straßen – aus dem Ebenen-Menü, dem Menü, „Umsehen“ an einem
   Ort (Ereignis 'wmap:street', detail: Punkt) oder ?action=street */
export const street = streetView(map, {
  base: layerMenu.base, setBase: layerMenu.setBase,
  onShare: (where) => share({ title: t('map.menu.street_view'), text: t('street.share_text'), url: () => streetUrl(where) }, toast),
  // Geschäft angeschaut oder angetippt: sein Dialog unten (wie ein Klick auf den Ort in der Karte)
  poi: {
    open: (f) => openBasePoi(f),
    close: () => { if (sheet.dataset.current === 'place') closeAll(); },
    isOpen: () => sheet.open && sheet.dataset.current === 'place',
  },
});
map.wmapStreet = street;
addEventListener('wmap:street', (e) => { if (fly.active) fly.stop(); street.start(e.detail ?? null); });
// Ampeln ab Zoom 15 – nur wo eine steht (map/signals.js)
mountSignals(map);
// Geneigt: Orte hinter einem Haus nicht durch die Wand zeigen (map/poi-hide.js)
mountPoiHide(map);
// Zuhause und Arbeit aus den Lesezeichen (map/my-places.js)
mountMyPlaces(map);
// Private Parkplätze u. Ä. blass (map/poi-access.js)
mountPoiAccess(map);

map.on('click', (e) => {
  // Beim Fliegen sperrt ein Klick nur die Maus (map/keys.js) – nichts öffnen
  if (fly.active) return;
  // Street View mit gefangener Maus: der Klick fängt nur die Maus
  if (street.active && document.pointerLockElement) return;
  // Bus & Bahn: Abschnitt der Verbindung angetippt → hervorheben, Beschreibung zeigen
  if (current()?.transit && !nav.active && sheet.dataset.current === 'route') {
    const legs = ['route-main', 'route-walk'].filter((id) => map.getLayer(id));
    const leg = map.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: legs })
      .find((f) => f.properties.leg !== undefined);
    if (leg) { focusTransitLeg(Number(leg.properties.leg)); return; }
  }
  // Ebene einer Erweiterung getroffen? Dann bekommt sie den Klick
  if (!nav.active && extensionClick(map, e)) return;
  // Eigene Ebene getroffen? Dann ihre Werte zeigen
  const mainLayers = layerMenu.shown();
  const own = mainLayers.flatMap((l) => mapLayerIds(l.id)).filter((id) => map.getLayer(id));
  const ownHit = own.length && !nav.active ? map.queryRenderedFeatures([[e.point.x - 5, e.point.y - 5], [e.point.x + 5, e.point.y + 5]], { layers: own })[0] : null;
  if (ownHit) {
    const l = mainLayers.find((x) => ownHit.layer.id.startsWith(`own-${x.id}-`));
    const p = ownHit.properties;
    ask({ icon: 'layers', title: String(p.name ?? p.Name ?? p.title ?? l?.name ?? t('layers.object.default_name')), html: `<p class="muted">${t('layers.object.layer', { name: esc(l?.name ?? '') })}</p>${l?.styled ? styledInfo(p) : propertyTable(p)}`,
      buttons: [...(l?.styled ? [{ value: 'open', label: t('own_map.open') }] : []), { value: 'ok', label: t('common.close'), primary: true }] });
    return;
  }
  // In der Navigation: Orte antippen ja, Routen wechseln nein
  const layers = CLICKABLE.filter((id) => map.getLayer(id) && !(nav.active && id === 'route-alt'));
  // Verdeckte Orte (map/poi-hide.js) lassen sich nicht antippen – sie sind ja nicht zu sehen
  const hit = layers.length ? map.queryRenderedFeatures(e.point, { layers }).find((f) => !f.state?.behind) ?? null : null;
  const id = hit?.layer.id;
  if (id === MY_PLACES_LAYER) {
    // Der gespeicherte Punkt, nicht der gezeichnete (auf die Kachel gerundet) – dann gilt der Ort als gemerkt
    const p = hit.properties;
    const point = places.byKind(p.kind)[0]?.point ?? hit.geometry.coordinates;
    showPlace({ type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: { name: p.name, _poi: !!p.poi } }, { over: overContext(), fly: false });
    return;
  }
  if (ROAD_LAYERS.includes(id)) { const item = roadItem(hit.properties.i); if (item) showTrafficItem(item, hit.layer.type === 'line' ? [e.lngLat.lng, e.lngLat.lat] : null); return; }
  if (id === 'traffic-icon') { const item = trafficItems[hit.properties.i]; if (item) showTrafficItem(item); return; }
  if (id === 'poi-dot' || id === 'poi-nr' || ((id === 'hl-dot' || id === 'hl-nr') && (state.category || reach.cat))) {
    showPlace(featureFromPoint(hit), { over: true, fly: false });
    return;
  }
  if (id === 'route-alt') { selectRoute(Number(hit.properties.id)); return; }
  if (id === 'hl-fill' && state.category) {
    // Fläche angeklickt: den zugehörigen Punkt nehmen (gleiche OSM-ID)
    const pt = map.querySourceFeatures('highlight-points').find((x) => x.properties.id === hit.properties.id);
    if (pt) showPlace(featureFromPoint(pt), { over: true, fly: false });
    return;
  }
  if (BASE_POI_LAYERS.includes(id)) { openBasePoi(hit); return; }
  // Planung: ein Klick in die Karte füllt das erste leere Feld
  if (state.mode === 'route' && !nav.active) {
    const i = state.waypoints.findIndex((w) => !isSet(w));
    if (i >= 0) setWaypoint(i, { label: t('map.point_on_map'), point: e.lngLat.toArray(), me: false }, { reverse: true });
  }
});

/**
 * Ebenen mit Auskunft (Gestein, Erdzeitalter …): bei langem Drücken stehen
 * sie in „Punkt auf der Karte“ – ein einfacher Klick bleibt frei für Orte.
 */
let infoCtl = null;
export function showLayerInfo(point, box) {
  const zoom = map.getZoom();
  const withInfo = layerMenu.shown().filter((l) => presetOf(l)?.info && zoom >= (l.raster?.minzoom ?? 0));
  infoCtl?.abort();
  if (!withInfo.length) return;
  infoCtl = new AbortController();
  box.innerHTML = `<p class="muted"><span class="msr spin">progress_activity</span> ${t('layers.info.loading')}</p>`;
  layerInfoAt(withInfo, point, zoom, { signal: infoCtl.signal }).then((res) => {
    box.innerHTML = res.length ? layerInfoHtml(res) : '';
  }).catch((err) => { if (err.name !== 'AbortError') box.innerHTML = `<p class="muted">${t('layers.info.all_unavailable', { error: esc(err.message) })}</p>`; });
}

/* Maus über der Route → Stelle im Höhenprofil */
map.on('mousemove', 'route-main', (e) => {
  const r = current();
  if (!r || nav.active) return;
  const s = nearestOnLine(r.coords, r.cum, e.lngLat.toArray());
  showHover(map, s.point);
  elevation.showAt((s.along / 1000) * ((r.length || 1) / r.cum[r.cum.length - 1]));
});
map.on('mouseleave', 'route-main', () => {
  showHover(map, null);
  elevation.showAt(null);
});

export const { fly } = keyboardControl(map, {
  onManual: () => nav.pauseFollow(),
  onEscape: () => { if (!nav.active) return false; nav.resumeFollow(); return true; },
});
