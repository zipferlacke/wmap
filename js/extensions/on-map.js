/**
 * Was Erweiterungen mit eigenem Code (js/extensions/api.js) auf die Karte legen – für das Ebenen-Menü und das
 * Herunterladen. Geschaltet wird je Erweiterung, die Wahl bleibt gespeichert.
 */
import { local } from '../data/store.js';

const KEY = 'wmap.extOff';
const all = new Map();                 // Erweiterung → { ext, map, layers: Map(ID auf der Karte → { source, layers }) }
const off = new Set(local.get(KEY, []));
const visibility = (id) => (off.has(id) ? 'none' : 'visible');

/** Ebene gezeichnet; `spec`: { source, layers } für MapLibre, `credit`: Quellenangabe */
export function added(ext, map, mapId, spec) {
  if (!all.has(ext.id)) all.set(ext.id, { ext, map, layers: new Map() });
  all.get(ext.id).layers.set(mapId, spec);
  if (off.has(ext.id)) for (const l of spec.layers) map.setLayoutProperty(l.id, 'visibility', 'none');
}
export function removed(ext, mapId) {
  const x = all.get(ext.id);
  x?.layers.delete(mapId);
  if (x && !x.layers.size) all.delete(ext.id);
}
/** → [{ id, name, operator, on, credits: [Quellenangaben], layers: [{ id, source, layers }] }] */
export const extLayers = () => [...all.values()].map(({ ext, layers }) => ({
  id: ext.id, name: ext.name, operator: ext.operator ?? '', on: !off.has(ext.id), credits: [...new Set([...layers.values()].map((l) => l.credit ?? ''))],
  layers: [...layers].map(([id, { source, layers: list }]) => ({ id, source, layers: list })),
}));
export function showExt(id, on) {
  if (on) off.delete(id); else off.add(id);
  local.set(KEY, [...off]);
  const x = all.get(id);
  for (const spec of x?.layers.values() ?? []) for (const l of spec.layers) if (x.map.getLayer(l.id)) x.map.setLayoutProperty(l.id, 'visibility', visibility(id));
}
