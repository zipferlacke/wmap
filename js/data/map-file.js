/** Eigene Karte (data/own-map.js) als GeoJSON-Datei – ohne Karte und Seite, damit es auch der Abgleich im Service Worker lädt */
import { provider } from '../services/fetch.js';
import { withoutPrivate } from './private-links.js';

export function toGeoJson(l) {
  return `${JSON.stringify({ type: 'FeatureCollection', name: l.name, ...(l.note ? { description: l.note } : {}), ...(l.overlay ? { overlay: l.overlay } : {}), ...(l.colorBy ? { colorBy: l.colorBy } : {}), features: l.data.features.map(({ geometry, properties: { name, text: d, url, url_text: label, icon: i, color, ...rest } }) => ({
    type: 'Feature', geometry, properties: { name, ...(d ? { description: d } : {}), ...(url ? { url } : {}), ...(label ? { url_text: label } : {}), ...(geometry.type === 'Point' ? { 'marker-color': color, 'marker-symbol': i } : { stroke: color, ...(geometry.type === 'Polygon' ? { fill: color } : {}) }), ...rest } })) }, null, 1)}\n`;
}

/** Was andere sehen dürfen: Hintergrundbilder von einem unbekannten Server und Links auf private Adressen nur, wenn der Nutzer das erlaubt hat (`overlayOk`, `linksOk`) */
export function shareable(map) {
  const l = withoutPrivate(map);
  if (!l.overlay || l.overlayOk === l.overlay.tiles || provider(l.overlay.tiles.replace(/\{[^}]*\}/g, '0'))) return l;
  const { overlay, ...rest } = l;
  return rest;
}
