/**
 * Wem WMap seine Daten und Dienste verdankt – für „Über WMap“ in den
 * Einstellungen und das Danke-Banner unten im Dashboard.
 */
import { t } from './i18n.js';
import { officialOn, OFFICIAL_CREDIT } from './config.js';
const CREDITS = [
  { what: t('credits.map_data.what'), name: t('credits.map_data.name'), url: 'https://www.openstreetmap.org/copyright', note: 'ODbL' },
  { what: t('credits.tiles.what'), name: 'OpenFreeMap', url: 'https://openfreemap.org' },
  { what: t('credits.schema.what'), name: 'OpenMapTiles', url: 'https://openmaptiles.org' },
  { what: t('credits.heights.what'), name: 'Mapterhorn', url: 'https://mapterhorn.com' },
  ...(officialOn ? [{ what: t('credits.buildings.what'), name: OFFICIAL_CREDIT, url: 'https://basemap.de' }] : []),
  { what: t('credits.search.what'), name: 'Photon (komoot)', url: 'https://photon.komoot.io' },
  { what: t('credits.routing.what'), name: t('credits.routing.name'), url: 'https://valhalla.github.io/valhalla/' },
  { what: t('credits.places.what'), list: [['private.coffee', 'https://overpass.private.coffee', ''], ['dresel.systems', 'https://ovp.dresel.systems', ''], ['VK Maps', 'https://maps.mail.ru/osm/tools/overpass/', ''], ['FOSSGIS', 'https://overpass-api.de', '']], note: 'Overpass API' },
  { what: t('credits.trails.what'), name: 'Waymarked Trails', url: 'https://waymarkedtrails.org', note: t('credits.trails.note') },
  { what: t('credits.satellite.what'), list: [['Mapterhorn', 'https://mapterhorn.com/attribution', 'Copernicus Sentinel, SWISSIMAGE © swisstopo'], [t('credits.satellite.name'), 'https://cloudless.eox.at', t('credits.satellite.note')]] },
  { what: t('credits.geology_de.what'), name: t('credits.geology_de.name'), url: 'https://www.bgr.bund.de', note: t('credits.geology_de.note') },
  { what: t('credits.geology_world.what'), name: 'Macrostrat', url: 'https://macrostrat.org', note: t('credits.geology_world.note') },
  { what: t('credits.images.what'), list: [['Wikipedia', 'https://www.wikipedia.org', 'CC BY-SA'], ['Wikimedia Commons', 'https://commons.wikimedia.org', '']], note: t('credits.images.note') },
  { what: t('credits.transit.what'), name: t('credits.transit.name'), url: 'https://www.nvbw.de/open-data', note: t('credits.transit.note') },
  { what: t('credits.motis.what'), name: t('credits.motis.name'), url: 'https://transitous.org/sources/', note: t('credits.motis.note') },
  { what: t('credits.aerial.what'), list: [
    [t('credits.aerial.name'), 'https://www.adv-online.de', t('credits.aerial.note')], ['basemap.at', 'https://basemap.at', 'CC BY 4.0'], ['IGN/NGI', 'https://www.ngi.be', 'CC BY 4.0'],
    ['ČÚZK', 'https://geoportal.cuzk.gov.cz', 'CC BY 4.0'], ['PNOA, scne.es', 'https://pnoa.ign.es', 'CC BY 4.0'], ['IGN, BD ORTHO', 'https://geoservices.ign.fr/bdortho', 'Licence Ouverte 2.0'],
    ['ACT Luxembourg', 'https://act.public.lu', 'CC0'], ['Beeldmateriaal.nl', 'https://www.beeldmateriaal.nl', 'CC BY 4.0'], ['GUGiK', 'https://www.geoportal.gov.pl', ''],
    ['Direção-Geral do Território', 'https://www.dgterritorio.gov.pt', 'CC BY 4.0'], ['USDA, USGS The National Map', 'https://www.usgs.gov/programs/national-geospatial-program/national-map', 'Public Domain'],
    ['Ontario GeoHub', 'https://geohub.lio.gov.on.ca', 'Open Government Licence – Ontario'], ['Données Québec', 'https://www.donneesquebec.ca', 'CC BY 4.0'], ['GeoNB', 'https://geonb.snb.ca', 'Open Government Licence – New Brunswick'],
    ['SGIC Saskatchewan', 'https://www.flysask.ca', 'Not for resale'], ['Spatial Services NSW', 'https://www.spatial.nsw.gov.au', 'CC BY 4.0'], ['State of Queensland', 'https://www.data.qld.gov.au', 'CC BY 4.0'],
    ['the LIST, State of Tasmania', 'https://www.thelist.tas.gov.au', 'CC BY 3.0 AU'], ['CD:NGI South Africa', 'https://ngigeoportal.dlrrd.gov.za', '']] },
  { what: t('credits.traffic.what'), name: t('credits.traffic.name'), url: 'https://verkehr.autobahn.de' },
  { what: t('credits.ocpdb.what'), name: 'OCPDB, MobiData BW', url: 'https://mobidata-bw.de', note: t('credits.ocpdb.note') },
  { what: t('credits.ocm.what'), name: 'Open Charge Map', url: 'https://openchargemap.org' },
  { what: t('credits.roads.what'), note: t('credits.roads.note'), list: [
    ['MobiData BW', 'https://mobidata-bw.de/dataset/baustelleninformationen-baden-wurttemberg', 'dl-de/by-2-0'], ['LBV.SH, Geokompetenz/LVermGeo SH', 'https://dienste.gdi-sh.de', 'CC BY 4.0'],
    ['VIZ Berlin', 'https://viz.berlin.de', 'dl-de/by-2-0'], ['Landesbetrieb Straßenwesen Brandenburg', 'https://www.ls.brandenburg.de', 'dl-de/by-2-0'],
    ['Baustelleninformationssystem Sachsen', 'https://www.baustellen.sachsen.de', 'CC BY 4.0'], ['Sperrinfo Sachsen-Anhalt', 'https://sperrinfo.sachsen-anhalt.de', ''],
    ['Landeshauptstadt München', 'https://opendata.muenchen.de', 'dl-de/by-2-0'], ['Stadt Köln', 'https://www.stadt-koeln.de/leben-in-koeln/verkehr/verkehrskalender/', 'dl-de/zero-2-0'],
    ['NDW', 'https://opendata.ndw.nu', ''], ['GIPOD, Digitaal Vlaanderen', 'https://www.vlaanderen.be/digitaal-vlaanderen/onze-oplossingen/gipod', ''], ['CITA Luxemburg', 'https://cita.lu', 'CC0'],
    ['Bison Futé', 'https://www.bison-fute.gouv.fr', 'Licence Ouverte 2.0'], ['Fintraffic / digitraffic.fi', 'https://www.digitraffic.fi', 'CC BY 4.0'], ['Via Lietuva', 'https://eismoinfo.lt', 'CC BY 4.0']] },
  { what: t('credits.fuel.what'), name: 'Tankerkönig', url: 'https://creativecommons.tankerkoenig.de', note: t('credits.fuel.note') },
  { what: t('credits.fuel_eu.what'), list: [
    ['prix-carburants.gouv.fr', 'https://www.prix-carburants.gouv.fr/rubrique/opendata/', 'Licence Ouverte 2.0'], ['E-Control', 'https://www.spritpreisrechner.at', ''], ['goriva.si', 'https://goriva.si', ''],
    ['MITECO', 'https://geoportalgasolineras.es', 'CC BY 4.0'], ['MIMIT', 'https://www.mimit.gov.it/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti', 'IODL 2.0'],
    ['CNE', 'https://historico.datos.gob.mx/busca/dataset/estaciones-de-servicio-gasolineras-y-precios-finales-de-gasolina-y-diesel', 'Libre Uso MX'], ['Gasvaktin', 'https://github.com/gasvaktin/gasvaktin', 'MIT']] },
  { what: t('credits.pdf.what'), name: 'PDF.js (Mozilla)', url: 'https://mozilla.github.io/pdf.js/', note: 'Apache-2.0' },
  { what: t('credits.ocr.what'), name: 'Tesseract.js', url: 'https://github.com/naptha/tesseract.js', note: 'Apache-2.0' },
  { what: t('credits.rendering.what'), name: 'MapLibre GL JS', url: 'https://maplibre.org', note: 'BSD-3-Clause' },
  { what: t('credits.charts.what'), name: 'Apache ECharts', url: 'https://echarts.apache.org', note: 'Apache-2.0' },
];

const link = (name, url, license) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>${license ? ` (${license})` : ''}`;
/** `list`: mehrere Quellen für dieselbe Sache, jede mit eigenem Verweis und eigener Lizenz */
export const creditList = () => CREDITS.map((c) =>
  `<li>${c.what}: ${c.list ? c.list.map((x) => link(...x)).join(', ') + (c.note ? ` – ${c.note}` : '') : link(c.name, c.url, c.note)}</li>`).join('');
