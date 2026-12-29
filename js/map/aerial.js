/**
 * Amtliche Luftbilder der meisten Bundesländer und anderer Länder und Provinzen (Ebenen-Menü → Satellit, „Am schärfsten“).
 *
 * Vorrang hat Mapterhorn (map/mapterhorn.js): Deckt es eine Kachel ganz ab, wird der Dienst des Landes nicht gefragt.
 *
 * Eigene Adressen „wmap-luft://<Land>/{z}/{x}/{y}“ (MapLibre-Protokoll), weil die Dienste zwei Dinge nicht können:
 *   - Außerhalb des Landes fragt WMap gar nicht erst an (Umrisse in aerial-lands.js) – sonst gäbe es für halb
 *     Süddeutschland bei jeder Kachel eine vergebliche Anfrage nach Paris
 *   - Kacheln an der Grenze sind oft JPEG, jenseits davon einfarbig (weiß, schwarz, grau): Kann der Dienst dort kein
 *     durchsichtiges PNG, schneidet WMap diesen Rand weg, darunter liegt das Nachbarland oder das Satellitenbild
 *   - Manche Dienste füllen jenseits ihrer Grenze mit einem groben, grellen Satellitenbild (`clip`): Dort schneidet WMap
 *     am Umriss ab
 */
import { t, locale } from '../core/i18n.js';
import { LANDS } from './aerial-lands.js';
import { coverage, FINE_TILES } from './mapterhorn.js';
import { feature, served } from '../services/usage.js';

const HALF = 20037508.342789244;
const PNG = 'image/png&TRANSPARENT=TRUE';
const wms = (url, layer, format = 'image/jpeg') => (z, x, y) => {
  const s = (2 * HALF) / 2 ** z;
  const b = [x * s - HALF, HALF - (y + 1) * s, (x + 1) * s - HALF, HALF - y * s];
  return `${url}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${b.join(',')}&WIDTH=512&HEIGHT=512&FORMAT=${format}`;
};

/** Ein ArcGIS-Bilddienst ohne fertige Kacheln. jpgpng: JPEG, wo etwas fehlt durchsichtiges PNG */
const arcgis = (url, format = 'jpgpng') => (z, x, y) => {
  const s = (2 * HALF) / 2 ** z;
  return `${url}?bbox=${[x * s - HALF, HALF - (y + 1) * s, (x + 1) * s - HALF, HALF - y * s].join(',')}&bboxSR=3857&imageSR=3857&size=512,512&format=${format}&f=image`;
};

/** url(z, x, y), size: Kantenlänge der Kachel, max: feinste Zoomstufe, fill: mit diesem Grau (statt
 * Weiß) füllt der Dienst, wo er nichts hat, by und license für die Quellenangabe. region: Name der Provinz; clip: am
 * Umriss abschneiden; clear: ist außerhalb von selbst durchsichtig; under: nur, wo diese (neuere) Quelle nicht alles
 * abdeckt; rule: was die Lizenz erlaubt, wenn es nicht im Namen steht (data/area-export.js) */
const SERVICES = {
  au_nsw: { url: (z, x, y) => `https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/tile/${z}/${y}/${x}`, max: 19, clip: true, region: 'New South Wales', by: '© State of New South Wales (Spatial Services)', license: 'CC BY 4.0' },
  au_qld: { url: (z, x, y) => `https://spatial-img.information.qld.gov.au/arcgis/rest/services/Basemaps/LatestStateProgram_AllUsers/ImageServer/WMTS/tile/1.0.0/Basemaps_LatestStateProgram_AllUsers/default/GoogleMapsCompatible/${z}/${y}/${x}`, max: 19, clip: true, region: 'Queensland', by: '© State of Queensland (Department of Resources)', license: 'CC BY 4.0' },
  // Die Jahrgänge ab 2023 dürfen nicht gewerblich genutzt werden
  au_tas: { url: (z, x, y) => `https://services.thelist.tas.gov.au/arcgis/rest/services/Basemaps/AerialPhoto2022/MapServer/tile/${z}/${y}/${x}`, max: 19, clear: true, region: 'Tasmania', by: '© State of Tasmania', license: 'CC BY 3.0 AU' },
  ca_on_old: { url: arcgis('https://ws.geoservices.lrc.gov.on.ca/arcgis5/rest/services/AerialImagery/GEO_Imagery_Data_Service_2018to2022/ImageServer/exportImage'), size: 512, max: 18, clear: true, under: 'ca_on', region: 'Ontario', by: 'Government of Ontario', license: 'Open Government Licence – Ontario' },
  ca_on: { url: arcgis('https://ws.geoservices.lrc.gov.on.ca/arcgis5/rest/services/AerialImagery/GEO_Imagery_Data_Service_2023to2027/ImageServer/exportImage'), size: 512, max: 18, clear: true, region: 'Ontario', by: 'Government of Ontario', license: 'Open Government Licence – Ontario' },
  ca_qc: { url: (z, x, y) => `https://servicesmatriciels.mern.gouv.qc.ca/erdas-iws/ogc/wmts/Inventaire_Ecoforestier?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=Inventaire_Ecoforestier&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatibleExt2:epsg:3857&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`, max: 19, clip: true, region: 'Québec', by: '© Gouvernement du Québec', license: 'CC BY 4.0' },
  ca_nb: { url: arcgis('https://geonb.snb.ca/arcgis/rest/services/GeoNB_Basemap_Imagery/MapServer/export', 'jpg'), size: 512, max: 18, clip: true, region: 'New Brunswick', by: 'GeoNB, Service New Brunswick', license: 'Open Government Licence – New Brunswick' },
  ca_sk: { url: arcgis('https://gis.saskatchewan.ca/imagery/rest/services/SGIC_Public_Orthophotos/ImageServer/exportImage'), size: 512, max: 18, clear: true, region: 'Saskatchewan', by: 'Saskatchewan Geospatial Imagery Collaborative (SGIC)', license: 'For public use. Not for resale.', rule: 'resale' },
  za: { wms: ['https://bp-cdngiapollo.dlrrd.gov.za/erdas-iws/ogc/wms/CDNGI_IMAGERY_MOSAICS', 'CDNGI_Imagery_50cm_MOSAIC'], size: 512, max: 18, by: 'Chief Directorate: National Geo-spatial Information', license: 'State Copyright, no fees, no access constraints', rule: 'ask' },
  at: { url: (z, x, y) => `https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/${z}/${y}/${x}.jpeg`, max: 19, by: 'basemap.at', license: 'CC BY 4.0' },
  be: { wms: ['https://wms.ngi.be/inspire/ortho/service', 'orthoimage_coverage'], size: 512, max: 18, by: '© IGN/NGI', license: 'CC BY 4.0' },
  cz: { url: (z, x, y) => `https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO_WM/MapServer/tile/${z}/${y}/${x}`, max: 19, fill: [174, 159], by: '© ČÚZK', license: 'CC BY 4.0' },
  es: { url: (z, x, y) => `https://www.ign.es/wmts/pnoa-ma?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=OI.OrthoimageCoverage&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=GoogleMapsCompatible&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`, max: 19, by: 'PNOA, scne.es', license: 'CC BY 4.0' },
  fr: { url: (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&FORMAT=image/jpeg`, max: 19, by: 'IGN, BD ORTHO', license: 'Licence Ouverte 2.0' },
  lu: { url: (z, x, y) => `https://wmts1.geoportail.lu/opendata/wmts/ortho_latest/GLOBAL_WEBMERCATOR_4_V3/${z}/${x}/${y}.jpeg`, max: 19, by: 'ACT Luxembourg', license: 'CC0' },
  nl: { url: (z, x, y) => `https://service.pdok.nl/hwh/luchtfotorgb/wmts/v1_0/Actueel_orthoHR/EPSG:3857/${z}/${x}/${y}.jpeg`, max: 19, by: 'Beeldmateriaal.nl', license: 'CC BY 4.0' },
  pl: { wms: ['https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution', 'Raster'], size: 512, max: 18, by: '© GUGiK, geoportal.gov.pl', license: 'Open Government Data' },
  pt: { wms: ['https://geo.dgterritorio.gov.pt/wms/ortos2025', 'Ortos2025-RGB'], size: 512, max: 18, by: 'Direção-Geral do Território (DGT)', license: 'CC BY 4.0' },
  us: { url: (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`, max: 16, fill: [174, 159], by: 'USDA, USGS The National Map', license: 'Public Domain' },
};
SERVICES.fr_re = { ...SERVICES.fr, name: 'RE' };
SERVICES.fr_yt = { ...SERVICES.fr, name: 'YT' };

/**
 * Bundesländer, deren Dienst JPEG und durchsichtiges PNG kann: PNG ist ein Vielfaches größer, darum nur an der Grenze,
 * im Land JPEG. Hessen, Rheinland-Pfalz und das Saarland mischen beides selbst (JPNG)
 */
const JPNG = 'image/vnd.jpeg-png';
const STATES = {
  de_ni: ['https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms', 'ni_dop20'],
  de_nw: ['https://www.wms.nrw.de/geobasis/wms_nw_dop', 'nw_dop_rgb'],
  de_by: ['https://geoservices.bayern.de/od/wms/dop/v1/dop40', 'by_dop40c'],
  de_th: ['https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP', 'th_dop'],
  de_sn: ['https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest', 'sn_dop_020'],
  de_bb: ['https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms', 'bebb_dop20c'],
  de_be: ['https://gdi.berlin.de/services/wms/truedop_2024', 'truedop_2024'],
  de_mv: ['https://www.geodaten-mv.de/dienste/adv_dop', 'mv_dop'],
  de_bw: ['https://owsproxy.lgl-bw.de/owsproxy/ows/WMS_LGL-BW_ATKIS_DOP_20_C', 'IMAGES_DOP_20_RGB'],
  de_he: ['https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows', 'el_dop5000_rgb,el_dop320_rgb,he_dop20_rgb', JPNG],
  de_rp: ['https://geo4.service24.rlp.de/wms/rp_dop20.fcgi', 'rp_dop20', JPNG],
  de_sl: ['https://geoportal.saarland.de/freewms/dop2023', 'sl_dop20_rgb', JPNG],
};
for (const [land, from] of Object.entries(STATES)) SERVICES[land] = { wms: from };
// Jeder WMS: an der Grenze PNG
for (const [land, s] of Object.entries(SERVICES)) {
  if (!s.wms) continue;
  const jpeg = wms(...s.wms);
  s.url = (z, x, y) => {
    const u = jpeg(z, x, y);
    return onEdge(land, tileBox(z, x, y), 0.08) ? u.replace('image/jpeg', PNG) : u;
  };
}
/** Lücken mitten im Land: Bremen und Bremerhaven haben keinen Dienst für WMap */
const HOLES = { de_ni: [[8.4, 52.95, 9.05, 53.68]] };

/* ── Liegt das im Land? ───────────────────────────────────────────────────── */

const shapes = Object.fromEntries(Object.entries(LANDS).map(([k, parts]) => [k, parts.map((flat) => {
  const p = []; for (let i = 0; i < flat.length; i += 2) p.push([flat[i] / 100, flat[i + 1] / 100]);
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  return { p, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
})]));
const boxOf = (land) => shapes[land].reduce((a, { box: b }) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [180, 90, -180, -90]);
function inside([x, y], p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i, i += 1) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** Schneidet die Strecke a–b das Rechteck? (Liang-Barsky) */
function crosses([ax, ay], [bx, by], [w, s, e, n]) {
  let t0 = 0, t1 = 1;
  for (const [d, q] of [[ax - bx, ax - w], [bx - ax, e - ax], [ay - by, ay - s], [by - ay, n - ay]]) {
    if (!d) { if (q < 0) return false; continue; }
    const r = q / d;
    if (d < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}
/** Berührt das Rechteck [West, Süd, Ost, Nord] das Land? */
export function touches(land, b) {
  return shapes[land].some(({ p, box }) => box[0] <= b[2] && box[2] >= b[0] && box[1] <= b[3] && box[3] >= b[1]
    && (inside([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], p) || p.some((a, i) => crosses(a, p[(i + 1) % p.length], b))));
}
const lonOf = (x, z) => (x / 2 ** z) * 360 - 180;
const latOf = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
const tileBox = (z, x, y) => [lonOf(x, z), latOf(y + 1, z), lonOf(x + 1, z), latOf(y, z)];

/** Dicht an der Grenze oder an der Küste? `m`: Abstand in Grad */
function onEdge(land, b, m = 0.06) {
  const near = [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  return !!HOLES[land]?.some((h) => h[0] < b[2] && h[2] > b[0] && h[1] < b[3] && h[3] > b[1])
    || shapes[land].some(({ p }) => p.some((a, i) => crosses(a, p[(i + 1) % p.length], near)));
}

/** Adresse der Kachel beim Dienst – null: nicht im Land */
export function aerialUrl(land, z, x, y) {
  const b = tileBox(z, x, y), { under, url } = SERVICES[land];
  return touches(land, b) && !(under && touches(under, b) && !onEdge(under, b, 0.02)) ? url(z, x, y) : null;
}

/* ── Kacheln für MapLibre ─────────────────────────────────────────────────── */

/** Ein durchsichtiger Bildpunkt */
const EMPTY = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4XmNgYGBgAAAABQABGWkDzwAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
const empty = () => ({ data: EMPTY.slice().buffer, none: true });

/** Rein weißer oder schwarzer Rand (und das Grau aus `fill`), vom Kachelrand her: durchsichtig. → Bild oder null (nichts zu tun) */
export function cutEdge(img, fill = []) {
  const { data: d, width: w, height: h } = img;
  const light = (k) => d[k * 4] * 0.299 + d[k * 4 + 1] * 0.587 + d[k * 4 + 2] * 0.114;
  const tones = [255, 0, ...fill];
  // Die Helligkeit genau, die Farbe lockerer – die verrauscht JPEG
  const blank = (k) => {
    const v = light(k);
    return tones.some((g) => Math.abs(v - g) < 4 && Math.abs(d[k * 4] - g) < 13 && Math.abs(d[k * 4 + 2] - g) < 13);
  };
  const seen = new Uint8Array(w * h);        // 1: angesehen, 2: gehört weg
  let found = false;
  const start = (k0) => {
    if (seen[k0] || !blank(k0)) return;
    const area = [k0];
    let edge = 0;
    seen[k0] = 1;
    const look = (k) => { if (!seen[k] && blank(k)) { seen[k] = 1; area.push(k); } };
    for (let i = 0; i < area.length; i += 1) {
      const k = area[i], x = k % w;
      if (!x || x === w - 1 || k < w || k >= w * (h - 1)) edge += 1;
      if (x) look(k - 1);
      if (x < w - 1) look(k + 1);
      if (k >= w) look(k - w);
      if (k < w * (h - 1)) look(k + w);
    }
    // Kleine weiße Flecken am Rand sind Dächer oder Schnee. Weg kommt, was groß ist oder am Rand entlangläuft
    if (area.length < w * h * 0.02 && edge < w / 4) return;
    for (const k of area) seen[k] = 2;
    found = true;
  };
  for (let i = 0; i < w; i += 1) { start(i); start((h - 1) * w + i); }
  for (let i = 0; i < h; i += 1) { start(i * w); start(i * w + w - 1); }
  if (!found) return null;
  // JPEG verwischt an der Kante die Farbe über bis zu 16 Bildpunkte, die Helligkeit kaum: So weit gehört dazu, was
  // gleich hell ist wie die Füllung. Ein Bildpunkt kommt immer mit weg
  let rim = [];
  for (let k = 0; k < seen.length; k += 1) if (seen[k] === 2) rim.push(k);
  for (let step = 0; step < 16 && rim.length; step += 1) {
    const next = [];
    const take = (k) => { if (seen[k] !== 2 && (!step || tones.some((v) => Math.abs(light(k) - v) < 12))) { seen[k] = 2; next.push(k); } };
    for (const k of rim) {
      const x = k % w;
      if (x) take(k - 1);
      if (x < w - 1) take(k + 1);
      if (k >= w) take(k - w);
      if (k < w * (h - 1)) take(k + w);
    }
    rim = next;
  }
  for (let k = 0; k < seen.length; k += 1) if (seen[k] === 2) d[k * 4 + 3] = 0;
  return img;
}

/** Schneidet alles außerhalb des Landes weg */
function clip(ctx, land, z, x, y) {
  const { width: w, height: h } = ctx.canvas, n = 2 ** z;
  ctx.globalCompositeOperation = 'destination-in';
  ctx.beginPath();
  for (const { p } of shapes[land]) {
    p.forEach(([lon, lat], i) => ctx[i ? 'lineTo' : 'moveTo'](((lon + 180) / 360 * n - x) * w, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2 * n - y) * h));
    ctx.closePath();
  }
  ctx.fill();
}

/** Antwortet ein Dienst nicht, hält er sonst die Bilder der anderen auf: nach 15 s aufgeben, dann zwei Minuten Pause */
const paused = {};
async function get(land, url, signal) {
  if (Date.now() < (paused[land] ?? 0)) throw new Error(`${land}: Pause`);
  const own = new AbortController();
  const stop = () => own.abort();
  signal?.addEventListener('abort', stop);
  if (signal?.aborted) stop();
  const timer = setTimeout(() => { paused[land] = Date.now() + 120000; stop(); }, 15000);
  try { return await fetch(url, { signal: own.signal }); } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}

const isImage = (r) => /^image\//.test(r.headers.get('content-type') ?? '');

/** Zählen, wer die Bilder liefert (services/usage.js, src:aerial:<dienst>) – gesammelt, nicht bei jeder Kachel ins localStorage */
const tally = new Map();
let counting = null, first = true;
function count(who, ok, ms = 0) {
  const c = tally.get(`${who} ${ok}`) ?? [0, 0];
  tally.set(`${who} ${ok}`, [c[0] + 1, c[1] + ms]);
  counting ??= setTimeout(flush, 5000);
}
function flush() {
  clearTimeout(counting);
  counting = null;
  if (first && tally.size) { feature('aerial'); first = false; }
  for (const [k, [n, ms]] of tally) { const [who, ok] = k.split(' '); served('aerial', who, ok === 'true', ms, n); }
  tally.clear();
}
globalThis.addEventListener?.('pagehide', flush);

/** Die feinen Kacheln von Mapterhorn: fragen nur, wo es welche gibt */
async function fine(z, x, y, ctl) {
  const { state } = await coverage(tileBox(z, x, y));
  if (state === 'none') return empty();
  const r = await get('mapterhorn', FINE_TILES.replace('{z}', z).replace('{x}', x).replace('{y}', y), ctl.signal);
  // So fein gibt es sie hier nicht: MapLibre nimmt dann die gröbere
  if (r.status === 404 && state !== 'unknown') throw Object.assign(new Error('404'), { status: 404 });
  if (r.status === 404) return empty();
  if (!r.ok) throw new Error(`mapterhorn: ${r.status}`);
  return { data: await r.arrayBuffer() };
}

async function load(req, ctl) {
  const land = req.url.match(/^wmap-luft:\/\/(\w+)/)[1];
  const t0 = performance.now();
  try {
    const out = await fetchTile(req, ctl);
    if (!out.none) count(land, true, performance.now() - t0);
    return out;
  } catch (e) {
    if (!ctl.signal.aborted && e.status !== 404 && !/Pause$/.test(e.message)) count(land, false);
    throw e;
  }
}

async function fetchTile({ url }, ctl) {
  const [, land, z, x, y] = url.match(/^wmap-luft:\/\/(\w+)\/(\d+)\/(\d+)\/(\d+)/);
  const [Z, X, Y] = [Number(z), Number(x), Number(y)];
  if (land === 'mapterhorn') return fine(Z, X, Y, ctl);
  const from = aerialUrl(land, Z, X, Y);
  if (!from) return empty();
  const s = SERVICES[land];
  // Ab Zoom 13 (512er-Kacheln) hat Mapterhorn die Luftbilder schon fast ohne Überblendung
  if (Z >= ((s.size ?? (s.wms ? 512 : 256)) === 512 ? 13 : 14) && (await coverage(tileBox(Z, X, Y))).state === 'full') return empty();
  let r = await get(land, from, ctl.signal);
  // Kann ein Bundesland doch kein JPEG: als PNG
  if (s.wms && from.endsWith('image/jpeg') && (r.status === 400 || (r.ok && !isImage(r)))) r = await get(land, from.replace('image/jpeg', PNG), ctl.signal);
  // Hier gibt es kein Bild: Das Satellitenbild darunter bleibt zu sehen
  if ([204, 400, 404].includes(r.status) || !isImage(r)) return empty();
  if (!r.ok) throw new Error(`${land}: ${r.status}`);
  const blob = await r.blob();
  if (!s.wms && !s.clear && onEdge(land, tileBox(Z, X, Y), s.clip ? 0 : undefined)) {
    const bmp = await createImageBitmap(blob);
    const c = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    bmp.close();
    const cut = s.clip ? null : cutEdge(ctx.getImageData(0, 0, c.width, c.height), s.fill);
    if (cut) ctx.putImageData(cut, 0, 0);
    if (s.clip) clip(ctx, land, Z, X, Y);
    if (cut || s.clip) {
      return { data: await (await new Promise((ok) => { c.toBlob(ok, 'image/png'); })).arrayBuffer() };
    }
  }
  return { data: await blob.arrayBuffer() };
}

/** Kachel als Bild, für die Dächer (map/buildings.js) – null: hier keins */
export async function aerialImage(land, z, x, y) {
  if (land !== 'mapterhorn' && !aerialUrl(land, z, x, y)) return null;
  try { return await createImageBitmap(new Blob([(await load({ url: `wmap-luft://${land}/${z}/${x}/${y}` }, new AbortController())).data])); } catch { return null; }
}

/** Kacheln und Dienst eines Bundeslands fürs Ebenen-Menü. `probe`: für die Frage, ob er einen Ausschnitt abdeckt (data/area-export.js) */
export const state = (land) => ({
  land, tiles: `wmap-luft://${land}/{z}/{x}/{y}`, tileSize: 512, minzoom: 11, maxzoom: 20,
  probe: `${STATES[land][0]}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${STATES[land][1]}&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=${STATES[land][2] ?? PNG}`,
});

let ready = false;
/** Einmal, bevor eine Karte die Quellen bekommt */
export function aerialProtocol() {
  if (!ready) maplibregl.addProtocol('wmap-luft', load);
  ready = true;
}
/** Quellen fürs Ebenen-Menü – erst ab Zoom 12, weiter draußen reicht das Satellitenbild */
export function aerialSources() {
  const name = new Intl.DisplayNames([locale], { type: 'region' });
  // Zuunterst Mapterhorn, wo es das schon scharf hat. deep: fehlt eine feine Stufe, die gröbere (map/buildings.js)
  const mapterhorn = { id: 'sat-fine', land: 'mapterhorn', tiles: 'wmap-luft://mapterhorn/{z}/{x}/{y}', tileSize: 512, minzoom: 14, maxzoom: 18, deep: true,
    bounds: [-180, -85, 180, 85], attribution: t('layers_menu.attribution.sat_fine') };
  return [mapterhorn, ...Object.entries(SERVICES).filter(([land]) => !STATES[land]).map(([land, s]) => ({
    id: `sat-land-${land}`, land, tiles: `wmap-luft://${land}/{z}/{x}/{y}`, tileSize: s.size ?? 256, minzoom: 12, maxzoom: s.max, bounds: boxOf(land),
    by: s.by, license: s.license, rule: s.rule,
    attribution: `${t('layers_menu.attribution.aerial_in', { land: name.of(s.name ?? land.slice(0, 2).toUpperCase()) + (s.region ? ` (${s.region})` : '') })}: ${s.by} (${s.license})`,
  }))];
}
