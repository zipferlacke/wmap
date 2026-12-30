/**
 * Satellit: welche Bilder es gibt und wie sie auf die Karte kommen – für das Ebenen-Menü (ui/layer-menu.js) und die
 * Karte für fremde Webseiten (tools/embed/embed-src.js).
 */
import { firstRoadLayer } from './map.js';
import { aerialSources, state as stateLayer } from './aerial.js';
import { t } from '../core/i18n.js';

/** Jahresbilder von EOX (nicht gewerblich) – nur, wenn jemand ein Jahr wählt */
export const YEARS = [2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018, 2016];
const eox = (year) => ({
  id: `sat-s2-${year}`, tiles: `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless${year === 2016 ? '' : `-${year}`}_3857/default/g/{z}/{y}/{x}.jpg`, tileSize: 256, maxzoom: 14,
  attribution: year === 2016 ? t('layers_menu.attribution.satellite', { year }).replace('CC BY-NC-SA 4.0', 'CC BY 4.0') : t('layers_menu.attribution.satellite', { year }),
});
/** Mapterhorn: Sentinel-2 weltweit (10 m) – WebP, auch gewerblich frei */
const MAPTERHORN = 'https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp';

/*
 * Luftbilder (alle erst beim Heranzoomen), von unten nach oben:
 *   sat-world  weltweit Sentinel-2 von Mapterhorn (10 m, bis Zoom 13 – fehlt eine Kachel, springt die gröbere ein)
 *   sat-fine   was Mapterhorn schon scharf hat, fragt map/mapterhorn.js selbst ab
 *   der Rest   Dienste der Länder und Bundesländer (map/aerial.js) – nur, wo Mapterhorn noch nichts hat. Alle, die offen
 *              sind und Abrufe aus dem Browser erlauben (Sachsen-Anhalt sperrt sie, Hamburg hat keinen passenden Dienst).
 *              Außerhalb ihres Landes sind sie durchsichtig. Hessen zeigt sein 20-cm-Bild erst ab Zoom 15, darüber
 *              die gröberen Übersichten (3,2 m, 50 m) desselben Dienstes
 */
export const SAT = [
  { id: 'sat-world', tiles: MAPTERHORN, tileSize: 512, maxzoom: 13, attribution: t('layers_menu.attribution.sat_world') },
  // Mapterhorn, dann Österreich, Frankreich, Niederlande …: map/aerial.js. Unter den deutschen Ländern, die sind an der Grenze sauber
  ...aerialSources(),
  { id: 'sat-ni', ...stateLayer('de_ni'), bounds: [6.6, 51.29, 11.6, 53.9], attribution: t('layers_menu.attribution.sat_ni') },
  { id: 'sat-nw', ...stateLayer('de_nw'), bounds: [5.86, 50.32, 9.47, 52.53], attribution: t('layers_menu.attribution.sat_nw') },
  { id: 'sat-by', ...stateLayer('de_by'), bounds: [8.97, 47.27, 13.84, 50.56], attribution: t('layers_menu.attribution.sat_by') },
  { id: 'sat-he', ...stateLayer('de_he'), bounds: [7.77, 49.39, 10.24, 51.66], attribution: t('layers_menu.attribution.sat_he') },
  { id: 'sat-th', ...stateLayer('de_th'), bounds: [9.87, 50.2, 12.66, 51.65], attribution: t('layers_menu.attribution.sat_th') },
  { id: 'sat-sn', ...stateLayer('de_sn'), bounds: [11.87, 50.17, 15.04, 51.69], attribution: t('layers_menu.attribution.sat_sn') },
  { id: 'sat-bb', ...stateLayer('de_bb'), bounds: [11.26, 51.36, 14.77, 53.56], attribution: t('layers_menu.attribution.sat_bb') },
  { id: 'sat-be', ...stateLayer('de_be'), bounds: [13.08, 52.33, 13.77, 52.68], attribution: t('layers_menu.attribution.sat_be') },
  { id: 'sat-mv', ...stateLayer('de_mv'), bounds: [10.59, 53.11, 14.42, 54.69], attribution: t('layers_menu.attribution.sat_mv') },
  { id: 'sat-rp', ...stateLayer('de_rp'), bounds: [6.11, 48.96, 8.51, 50.95], attribution: t('layers_menu.attribution.sat_rp') },
  { id: 'sat-sl', ...stateLayer('de_sl'), bounds: [6.35, 49.1, 7.41, 49.64], attribution: t('layers_menu.attribution.sat_sl') },
  { id: 'sat-bw', ...stateLayer('de_bw'), bounds: [7.5, 47.53, 10.5, 49.8], attribution: t('layers_menu.attribution.sat_bw') },
];

/** Was „Satellit“ zeigt: das Schärfste, was es gibt – oder nur das Satellitenbild eines Jahres */
export const satOf = (year) => (YEARS.includes(Number(year)) ? [eox(Number(year))] : SAT);

/** Bilder ein- oder ausblenden; `list` aus satOf() */
export function showSatellite(map, on, list = SAT) {
  // Quellen eines anderen Jahres wieder weg
  for (const s of map.getStyle().layers.filter((l) => l.id.startsWith('sat-') && !list.some((x) => x.id === l.id))) { map.removeLayer(s.id); map.removeSource(s.id); }
  for (const s of list) {
    if (on && !map.getSource(s.id)) {
      map.addSource(s.id, { type: 'raster', tiles: [s.tiles], tileSize: s.tileSize, minzoom: s.minzoom ?? 0, maxzoom: s.maxzoom ?? 20, attribution: s.attribution, ...(s.bounds ? { bounds: s.bounds } : {}) });
      map.addLayer({ id: s.id, type: 'raster', source: s.id, ...(s.minzoom ? { minzoom: s.minzoom } : {}), paint: { 'raster-fade-duration': 200 } }, firstRoadLayer(map));
    }
    if (map.getLayer(s.id)) map.setLayoutProperty(s.id, 'visibility', on ? 'visible' : 'none');
  }
  // Flüsse und Bäche über das Luftbild (sonst liegen sie darunter), leicht
  // durchscheinend – Wasserflächen bleiben darunter, das Bild zeigt sie ja
  for (const l of map.getStyle().layers) {
    if (l['source-layer'] !== 'waterway' || l.type !== 'line') continue;
    if (on) map.moveLayer(l.id, firstRoadLayer(map)); else if (map.getLayer('water')) map.moveLayer(l.id, 'water');
    map.setPaintProperty(l.id, 'line-opacity', on ? 0.75 : 1);
  }
}
