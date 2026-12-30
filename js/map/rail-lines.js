/**
 * Kartenebene „Bahnstrecken“ (Ebenen-Menü): hebt die Gleise der Grundkarte hervor, je Art eine Farbe. Kommt aus den
 * Kacheln, die ohnehin geladen sind (OpenMapTiles, transportation: class rail/transit) – kein weiterer Dienst, geht
 * auch offline. OpenRailwayMap wäre genauer (Strom, Tempo, Signale), erlaubt aber nur kleine Anwendungen.
 */
export const RAIL_KINDS = [
  { key: 'train', color: '#d9480f', of: ['rail', 'preserved'] },
  { key: 'narrow', color: '#a61e4d', of: ['narrow_gauge', 'funicular', 'monorail'] },
  { key: 'metro', color: '#1c7ed6', of: ['subway', 'light_rail'] },
  { key: 'tram', color: '#9c36b5', of: ['tram'] },
];
const COLOR = ['match', ['get', 'subclass'], ...RAIL_KINDS.flatMap((k) => [k.of, k.color]), '#d9480f'];
const IS_RAIL = ['match', ['get', 'class'], ['rail', 'transit'], true, false];
const TUNNEL = ['==', ['get', 'brunnel'], 'tunnel'];
// Abstell- und Nebengleise: dünner und blasser
const SIDE = ['has', 'service'];
const IDS = ['rails-tunnel', 'rails-line'];

export function showRails(map, on, before) {
  if (on && !map.getLayer(IDS[1])) {
    if (!map.getSource('openmaptiles')) return;
    const base = { type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 5 };
    const width = ['interpolate', ['linear'], ['zoom'], 6, ['case', SIDE, 0, 1], 11, ['case', SIDE, 0.6, 2.4], 16, ['case', SIDE, 2, 5]];
    map.addLayer({ ...base, id: IDS[0], filter: ['all', IS_RAIL, TUNNEL], paint: { 'line-color': COLOR, 'line-width': width, 'line-opacity': 0.55, 'line-dasharray': [2, 1.5] } }, before);
    map.addLayer({ ...base, id: IDS[1], filter: ['all', IS_RAIL, ['!', TUNNEL]], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': COLOR, 'line-width': width, 'line-opacity': ['case', SIDE, 0.6, 0.9] } }, before);
  }
  for (const id of IDS) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
}
