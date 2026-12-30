/**
 * 3D-Häuser – eine eigene WebGL-Ebene statt MapLibres „building-3d“, in der normalen Karte wie auf dem Luftbild.
 *
 * Warum selbst: MapLibre stellt jedes Objekt der Kacheln auf die Bodenhöhe an seiner Mitte. Die Kacheln fassen
 * aber kleine Häuser gleicher Höhe zu einem Objekt zusammen (am Birkenweg in Rittmarshausen über 60 Häuser in
 * einem) – alle standen dann auf der Höhe eines Punkts mitten im Ort, mit feinem Gelände in der Luft oder im
 * Boden. Häuser aus Teilen (building:part) bekamen je Teil eine andere Höhe, und wo zwei Körper ineinander
 * stecken (dasselbe Haus einmal mit 12 m, einmal als 5-m-Stück), flackerten die Wände.
 *
 * Hier steht jedes Haus für sich, mit einer Bodenhöhe für alles, was dazugehört:
 *   Teile eines Hauses        die Höhe seines Umrisses (das Objekt mit `hide_3d`, selbst nicht gezeichnet)
 *   Stücke aus Nachbarkacheln  ein Haus über einer Kachelgrenze kommt zerschnitten – dieselbe Kennung, eine Höhe
 *   Körper in einem größeren  steckt die Mitte eines Hauses in einem anderen, die Höhe des größeren
 * Das Haus steht auf der tiefsten Stelle seines Grundrisses (gemessen an der Mitte und an den vier Ecken seines
 * Rechtecks, etwas nach innen gerückt) – so schwebt am Hang nichts. Die Wände reichen nur 0,5 m in den Boden:
 * MapLibre verdeckt eigene Ebenen nicht mit dem Gelände, jeder Meter darunter wäre zu sehen und läge je nach
 * Blickrichtung über der Straße davor (bis 2.3.2 waren es 10 m). Stecken Körper ineinander, liegen ihre Wände oft
 * in derselben Ebene – dann kämpfen sie ums Pixel (Streifen). Darum rückt in einer Gruppe jeder niedrigere Körper
 * 10 cm je Rang nach innen, die Wand des höheren liegt vorn. Teile, die erst in der Höhe beginnen
 * (render_min_height), schweben wie gewollt darüber.
 *
 *   Karte     Wände in warmen Tönen (hohe Häuser kühler), Dächer rot, braun oder grau – je Haus leicht anders;
 *             im Dunkeln fast grau. Licht fest aus Südwest, unten etwas dunkler
 *   Luftbild  graue Wände, auf dem Dach das Luftbild des Ausschnitts (dieselben Quellen wie die
 *             Satellitenkarte: amtliche Luftbilder der Länder, sonst Sentinel-2)
 *
 * Pro Bild wird nichts gerechnet: Häuser und Luftbild liegen fertig auf der Grafikkarte, jedes Bild ist ein
 * Zeichenaufruf. Neu gebaut wird nur, wenn sich Ort oder Zoom merklich ändern, Kacheln nachkommen, das Gelände
 * an- oder ausgeht oder das Design wechselt – Drehen und Neigen nicht. Das Luftbild ist ein fester Block aus
 * 8×8 Kacheln um die Mitte; es wird erst ersetzt, wenn die Mitte ihn verlässt.
 */
import { aerialImage } from './aerial.js';
import earcut from '../../libs/earcut/earcut.js';
import { scanStops, placeStops } from './tile-stops.js';
import { officialBuildings, toMerc, toLngLat, WALL, ROOF, fromLngLat } from './official.js';

const ID = 'wmap-buildings';
const MIN_ZOOM = 14;
const STOP_ZOOM = 17;                      // 3D-Karte: ab hier Haltestellen mit Schild und Häuschen wie in Street View
const STOP_R = 600;                        // … im Umkreis der Bildmitte (m)
const TILE = 256;
const MAX_TEX = 2048;                     // höchstens 8×8 Kacheln – Speicher und Abrufe klein
const SAT_WALL = [0.66, 0.67, 0.69];     // Grau der Wände auf dem Luftbild
const SINK = 0.5;                         // so tief reichen die Wände in den Boden (m) – sichtbar, MapLibre verdeckt nicht
const EAVE = 0.8;                         // Dachkante: oberster Streifen der Wand in Dachfarbe (m)
const INSET = 0.1;                        // ineinander steckende Körper: so weit rückt der niedrigere je Rang ein (m)
const OFFICIAL_ZOOM = 16;                  // ab hier amtliche Gebäude (map/official.js), im Umkreis von …
const OFFICIAL_R = 300;                    // … so vielen Metern um die Bildmitte
const SHOP_FLOOR = 3.6;                   // Street View: Erdgeschoss eines Geschäfts in seiner Farbe (m)

// Licht aus Südwest (Azimut 225°, wie map.setLight in map/map.js) – Richtung zum Licht in Ost/Nord
const LIGHT = (() => { const a = (225 * Math.PI) / 180; return [Math.sin(a), Math.cos(a)]; })();

// Wo auf dem Luftbild ein Dach liegt, rechnet die Grafikkarte aus der Lage der Ecke: u_texOff = Ursprung − Ecke der
// Textur, u_texScale = 1 / Größe (Mercator). So bleiben die Häuser stehen, wenn das Bild wechselt oder nachkommt
const VERT = `
attribute vec3 a_pos; attribute vec2 a_uv; attribute vec4 a_color;
uniform mat4 u_matrix; uniform vec2 u_texOff; uniform vec2 u_texScale;
varying vec2 v_uv; varying vec2 v_wall; varying vec4 v_color;
void main() { v_uv = (a_pos.xy + u_texOff) * u_texScale; v_wall = a_uv; v_color = a_color; gl_Position = u_matrix * vec4(a_pos, 1.0); }`;
/*
 * Gezeichnete Fassaden (nur Umsehen): Welche Wand Fenster bekommt, steht in der Deckkraft ihrer Farbe – WINDOWS, WITH_DOOR
 * (Tür in Spalte 0 des Erdgeschosses) oder DISPLAY (Schaufenster). a_uv zählt dann Fensterachsen und Stockwerke; in v steckt
 * dazu die Zahl der Stockwerke (wallV), darüber – im Giebel – bleibt die Wand leer. Weit weg gehen die Fenster in einen
 * dunkleren Ton über, sonst flimmern sie. Vorhänge, Rollläden und Spiegelung würfelt der Shader je Fenster.
 */
const WINDOWS = 0.9, WITH_DOOR = 0.8, DISPLAY = 0.7;
const wallV = (floor, rows) => floor + 8 + rows * 64;
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_tex; uniform float u_hasTex; uniform float u_alpha;
varying vec2 v_uv; varying vec2 v_wall; varying vec4 v_color;
float box(vec2 p, vec2 a, vec2 b, vec2 w) {
  vec2 q = smoothstep(a - w, a + w, p) * (1.0 - smoothstep(b - w, b + w, p));
  return q.x * q.y;
}
vec3 facade(vec3 wall, float kind) {
  float rows = floor(v_wall.y / 64.0), v = v_wall.y - rows * 64.0 - 8.0;
  vec2 at = vec2(v_wall.x, v), w = max(fwidth(vec2(v_wall.x, v_wall.y)), vec2(0.001));
  if (v < 0.0 || v > rows) return wall;
  vec2 cell = floor(at), f = at - cell;
  float light = clamp(dot(wall, vec3(0.45)) * 1.25, 0.3, 1.0);
  float r = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 glass = mix(vec3(0.20, 0.25, 0.30), vec3(0.47, 0.56, 0.63), f.y * 0.6 + r * 0.3) * light;
  vec3 frame = min(vec3(0.93, 0.92, 0.89) * light * 1.05, vec3(1.0));
  float far = smoothstep(0.18, 0.5, max(w.x, w.y));
  vec3 c = wall;
  if (kind < 0.75) {
    // Oben die Blende in der Farbe des Geschäfts, darunter Schaufenster in neutralem Stein
    vec3 band = wall;
    wall = vec3(0.80, 0.77, 0.72) * clamp(light * 1.1, 0.5, 1.0);
    c = mix(wall, band, smoothstep(0.79 - w.y, 0.79 + w.y, v));
    f.y *= 1.06;
    c = mix(c, frame, box(f, vec2(0.04, 0.10), vec2(0.96, 0.80), w));
    c = mix(c, glass, box(f, vec2(0.07, 0.14), vec2(0.93, 0.77), w));
    return mix(c, mix(wall, glass, 0.55), far);
  }
  bool door = kind < 0.85 && cell.x == 0.0 && cell.y == 0.0;
  if (door) {
    c = mix(c, frame, box(f, vec2(0.28, -0.1), vec2(0.72, 0.76), w));
    c = mix(c, vec3(0.36, 0.26, 0.20) * light, box(f, vec2(0.32, -0.1), vec2(0.68, 0.72), w));
    c = mix(c, glass, box(f, vec2(0.39, 0.42), vec2(0.61, 0.66), w));
    return mix(c, wall, far);
  }
  // Putz leicht gekörnt, Sockel dunkler, dünne Fuge je Stockwerk
  vec2 grain = floor(at * vec2(95.0, 110.0));
  c *= 1.0 + (fract(sin(dot(grain, vec2(41.3, 289.1))) * 9573.21) - 0.5) * 0.05 * (1.0 - smoothstep(0.004, 0.012, max(w.x, w.y)));
  if (cell.y == 0.0) c *= mix(0.8, 1.0, smoothstep(0.13 - w.y, 0.13 + w.y, f.y));
  else c *= 1.0 - 0.1 * (1.0 - smoothstep(0.012, 0.012 + w.y * 2.0, f.y));
  // Schatten der Laibung um das Fenster, Fensterbank mit Schatten darunter
  c = mix(c, wall * 0.72, box(f, vec2(0.265, 0.265), vec2(0.735, 0.82), w + 0.012));
  c = mix(c, wall * 0.62, box(f, vec2(0.25, 0.20), vec2(0.75, 0.245), w + 0.01));
  c = mix(c, frame * 0.96, box(f, vec2(0.24, 0.24), vec2(0.76, 0.275), w));
  c = mix(c, frame, box(f, vec2(0.28, 0.275), vec2(0.72, 0.80), w));
  // Scheiben: oben Schatten vom Sturz, schräge Spiegelung des Himmels, dahinter manchmal Vorhänge oder ein halber Rollladen
  float r2 = fract(r * 17.31), r3 = fract(r * 61.7), side = abs(f.x - 0.5);
  vec3 pane = mix(glass, vec3(0.66, 0.76, 0.84) * light, 0.35 * smoothstep(0.0, 0.05, sin((f.x * 0.8 + f.y + r) * 7.0)));
  if (r2 > 0.45) pane = mix(pane, vec3(0.86, 0.84, 0.79) * light * (0.82 + 0.12 * sin(f.x * 190.0)), smoothstep(0.115, 0.13, side) * 0.8);
  if (r3 > 0.78) pane = mix(pane, vec3(0.74, 0.73, 0.70) * light * (0.9 + 0.1 * sin(f.y * 210.0)), smoothstep(0.0, 0.01, f.y - 0.77 + (r3 - 0.7)));
  pane *= 1.0 - 0.45 * smoothstep(0.68, 0.77, f.y);
  // Zwei Flügel, darüber ein Oberlicht
  c = mix(c, pane, box(f, vec2(0.305, 0.305), vec2(0.488, 0.615), w) + box(f, vec2(0.512, 0.305), vec2(0.695, 0.615), w) + box(f, vec2(0.305, 0.64), vec2(0.695, 0.775), w));
  return mix(c, mix(wall, glass, 0.2), far);
}
void main() {
  // a < 0.5: Dach mit Luftbild – außerhalb der Textur und wo die Kachel noch fehlt (durchsichtig) die Farbe selbst
  if (v_color.a < 0.5) {
    bool inside = u_hasTex > 0.5 && v_uv.x >= 0.0 && v_uv.x <= 1.0 && v_uv.y >= 0.0 && v_uv.y <= 1.0;
    vec4 img = inside ? texture2D(u_tex, v_uv) : vec4(0.0);
    gl_FragColor = img.a > 0.5 ? vec4(img.rgb, 1.0) : vec4(v_color.rgb, 1.0);
  } else {
    gl_FragColor = vec4(v_color.a < 0.95 ? facade(v_color.rgb, v_color.a) : v_color.rgb, u_alpha);
  }
}`;
// Geschrieben in GLSL 1; WebGL 2 bekommt sie als GLSL 3 – dort gibt es fwidth, in WebGL 1 nur als Erweiterung
const glsl = (gl, src, frag) => (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
  ? `#version 300 es\n${(frag ? src.replace(/precision (highp|mediump) float;/g, 'precision $1 float; out $1 vec4 outColor;') : src).replace(/attribute /g, 'in ').replace(/varying /g, frag ? 'in ' : 'out ').replace(/texture2D/g, 'texture').replace(/gl_FragColor/g, 'outColor')}`
  : frag ? `#extension GL_OES_standard_derivatives : enable\n${src}` : src);
/* ── Farben ─────────────────────────────────────────────────────────────── */

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// Farbnamen, wie sie in building:colour vorkommen (die Kacheln geben sie so weiter)
const NAMED = { white: '#f2f0ea', beige: '#e3d6b8', brown: '#8a5a3c', grey: '#9a9a9a', gray: '#9a9a9a', silver: '#c0c0c0',
  red: '#b5483a', yellow: '#e6cf6a', orange: '#d98a3e', pink: '#e3a5a0', green: '#7c9a63', blue: '#6f8fb3', black: '#3a3a3a',
  cream: '#f1e6c8', tan: '#d2b48c', maroon: '#7a3a32', darkgrey: '#6a6a6a', darkgray: '#6a6a6a', lightgrey: '#d3d3d3', lightgray: '#d3d3d3' };
/** Farbe aus OSM → [r, g, b] oder null */
function colourOf(v) {
  const c = String(v ?? '').trim().toLowerCase();
  const h = NAMED[c] ?? (/^#[0-9a-f]{6}$/.test(c) ? c : /^#[0-9a-f]{3}$/.test(c) ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : null);
  return h ? hex(h) : null;
}
const WALLS = ['#d6c7b1', '#cbbba5', '#dbd0c0', '#c7b8a4'].map(hex);
const WALLS_HIGH = ['#aab1bd', '#9ea7b5', '#b3b6be'].map(hex);
const ROOFS = ['#a8624d', '#8e5a4a', '#7d7f86', '#b07a5c'].map(hex);
const ROOF_HIGH = hex('#8d939c');

/** Wie map/map.js darken für Häuser: hell → dunkel, Farbe fast weg */
function dark([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  let h = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const nl = 0.08 + (1 - l) * 0.45, ns = s * 0.3;
  const c = (1 - Math.abs(2 * nl - 1)) * ns, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = nl - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r1 + m, g1 + m, b1 + m];
}

/* ── Luftbild als eine Textur für den Ausschnitt ────────────────────────── */

const merc = (lng, lat) => maplibregl.MercatorCoordinate.fromLngLat([lng, lat]);
const tileBounds = (x, y, z) => {
  const n = 2 ** z, R = 20037508.342789244;
  return [x / n * 2 * R - R, R - (y + 1) / n * 2 * R, (x + 1) / n * 2 * R - R, R - y / n * 2 * R];
};
const lngOf = (x, z) => (x / 2 ** z) * 360 - 180;
const latOf = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

function loadImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Kacheln z/x0..x1/y0..y1 einzeln – von der Mitte nach außen, jede, sobald sie da ist: `onTile(Leinwand, x, y)`
 * (x, y: Kachel). Je Kachel erst Sentinel-2 (nur bis Zoom 14, darüber vergrößert), darüber die amtlichen
 * Luftbilder, in deren Gebiet die Kachel liegt. Außerhalb ihres Landes sind die durchsichtig, so bleibt an
 * Landesgrenzen nichts schwarz.
 */
async function paintTiles(sources, z, x0, x1, y0, y1, signal, onTile) {
  const base = sources.find((s) => !s.bounds);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const all = [];
  for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) all.push([x, y]);
  all.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
  await Promise.all(all.map(async ([x, y]) => {
    const lng = lngOf(x + 0.5, z), lat = latOf(y + 0.5, z);
    // Erst Sentinel-2 (nur bis Zoom 14, das passende Stück der Elternkachel) …
    const xyz = (s) => {
      const tile = { k: 1, part: 0 };
      // Fehlt eine Kachel, die nächstgröbere (höchstens drei Stufen)
      const from = Math.min(z, s.maxzoom ?? 14);
      const load = async (pz) => {
        tile.k = 2 ** (z - pz);
        tile.part = s.tileSize / tile.k;
        const tx = Math.floor(x / tile.k), ty = Math.floor(y / tile.k);
        const im = s.land ? await aerialImage(s.land, pz, tx, ty) : await loadImage(s.tiles.replace('{z}', pz).replace('{x}', tx).replace('{y}', ty));
        return im || signal.aborted || pz <= from - 3 || pz < 1 || (s.bounds && !s.deep) ? im : load(pz - 1);
      };
      tile.load = load(from);
      return tile;
    };
    const low = xyz(base), under = low.load;
    // … darüber die amtlichen Luftbilder, deren Gebiet die Kachel berührt – außerhalb ihres Landes durchsichtig
    const regions = sources.filter((s) => s.bounds && z >= (s.minzoom ?? 0)
      && lng >= s.bounds[0] && lng <= s.bounds[2] && lat >= s.bounds[1] && lat <= s.bounds[3]);
    // (andere Länder kommen als gewöhnliche Kachel, die Bundesländer als WMS)
    const grid = regions.map((r) => (r.tiles.includes('{z}') ? xyz(r) : null));
    const tops = regions.map((r, i) => grid[i]?.load ?? loadImage(r.tiles.replace('{bbox-epsg-3857}', tileBounds(x, y, z).join(',')).replace('WIDTH=512&HEIGHT=512', `WIDTH=${TILE}&HEIGHT=${TILE}`)));
    const [img, ...over] = await Promise.all([under, ...tops]);
    if (signal.aborted || (!img && !over.some(Boolean))) return;
    const c = Object.assign(document.createElement('canvas'), { width: TILE, height: TILE });
    const ctx = c.getContext('2d');
    const piece = (im, { k, part }) => ctx.drawImage(im, (x % k) * part, (y % k) * part, part, part, 0, 0, TILE, TILE);
    if (img) piece(img, low);
    over.forEach((o, i) => { if (o && grid[i]) piece(o, grid[i]); else if (o) ctx.drawImage(o, 0, 0, TILE, TILE); });
    onTile(c, x, y);
    c.width = 0;
  }));
}

/* ── Häuser sammeln: jedes für sich, mit einer Bodenhöhe ────────────────── */

const ringCenter = (ring) => { let x = 0, y = 0; const n = ring.length - 1; for (let i = 0; i < n; i += 1) { x += ring[i][0]; y += ring[i][1]; } return [x / n, y / n]; };
const ringBox = (ring) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of ring) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
const inBox = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
function inRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const areaOf = (ring) => { let a = 0; for (let i = 0; i < ring.length - 1; i += 1) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return a / 2; };
// Kleine Zahl je Haus für die Farbe – aus der Lage, nicht aus der Kennung (die teilen sich zusammengefasste Häuser)
const tint = (p) => Math.abs(Math.round(p[0] * 1e5) * 7 + Math.round(p[1] * 1e5) * 13);

/**
 * Geländehöhe an einem Punkt – schnell. Ab MapLibre 6.12 liest `queryTerrainElevation` aus dem gezeichneten Gelände
 * und ist billig. Davor bestimmte es bei jedem Aufruf neu, welche Kacheln im Bild sind, nur um die Zoomstufe des
 * Geländes zu finden (am Handy Sekunden für eine Stadt) – dort wird diese Stufe einmal abgehört.
 */
function groundOf(map) {
  const t = map.terrain;
  const slow = (p) => map.queryTerrainElevation?.(p) ?? 0;
  if (t?.getDrawnElevationForLngLat || !t?.getElevationForLngLatZoom) return slow;
  let z = null;
  const own = t.getElevationForLngLatZoom;
  t.getElevationForLngLatZoom = function (lngLat, zoom) { z = zoom; return own.call(this, lngLat, zoom); };
  try { map.queryTerrainElevation(map.getCenter()); } finally { t.getElevationForLngLatZoom = own; }
  if (z == null) return slow;
  return (p) => t.getElevationForLngLatZoom(new maplibregl.LngLat(p[0], p[1]), z);
}

/* ── In Häppchen: lange Arbeit in Stücke, dazwischen zeichnet die Karte weiter ── */

const STALE = Symbol('stale');
/** Nach 8 ms Arbeit eine Pause bis zum nächsten Durchlauf; gilt die Arbeit danach nicht mehr (`alive`), Abbruch */
function pacer(alive) {
  let t = performance.now();
  return {
    due: () => performance.now() - t > 8,
    async rest() {
      await new Promise((r) => setTimeout(r, 0));
      if (!alive()) throw STALE;
      t = performance.now();
    },
  };
}
const NO_PACE = { due: () => false, rest: async () => {} };

/**
 * → [{ key, rings, height, min, ground, tint, rank }] – jedes Haus (jedes Polygon, auch aus zusammengefassten
 * Objekten) einmal, mit der gemeinsamen Bodenhöhe seiner Gruppe. `near` ({ point, radius } in m): nur Häuser im
 * Umkreis (Street View – der Rest bis zum Horizont kostet nur)
 */
export async function collectBuildings(map, pace = NO_PACE, near = null, shops = [], roofs = [], shelters = [], shapes = []) {
  // Dachformen aus OSM (Street View): das Haus, dessen Mitte im Umriss liegt
  const shapeBoxes = shapes.map((x) => [ringBox(x.ring), x]);
  const shapeAt = (c) => shapeBoxes.find(([b, x]) => inBox(c, b) && inRing(c, x.ring))?.[1] ?? null;
  // Dächer auf Pfosten (Street View, aus OSM) zeichnet streetMesh – hier nicht als Klotz
  const roofBoxes = roofs.map((r) => [ringBox(r.ring), r.ring]);
  const isRoof = (c) => roofBoxes.some(([b, ring]) => inBox(c, b) && inRing(c, ring));
  const isShelter = (c) => shelters.some((p) => Math.abs(p[0] - c[0]) < 0.00012 && Math.abs(p[1] - c[1]) < 0.00008);   // ~8 m
  const kx = near ? 111320 * Math.cos((near.point[1] * Math.PI) / 180) : 0;
  const far = near ? (p) => Math.hypot((p[0] - near.point[0]) * kx, (p[1] - near.point[1]) * 111320) > near.radius : () => false;
  const feats = map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' });
  const outlines = [];
  const solids = [];
  const seen = new Set();
  for (const f of feats) {
    if (pace.due()) await pace.rest();
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    const height = Math.max(3, Number(f.properties.render_height) || 6);
    const min = Number(f.properties.render_min_height) || 0;
    for (const rings of polys) {
      const outer = rings[0];
      if (!outer || outer.length < 4 || far(outer[0])) continue;
      if (roofBoxes.length && height <= 10 && isRoof(ringCenter(outer))) continue;
      // Wartehäuschen aus den Kacheln (kleiner Klotz): das Häuschen mit Dach, Bank und Glas steht schon da
      if (shelters.length && height <= 6 && isShelter(ringCenter(outer))) continue;
      const key = `${outer[0]}|${outer.length}|${height}|${min}|${f.properties.hide_3d ? 1 : 0}`;
      if (seen.has(key)) continue;           // gleiche Fläche aus der Nachbarkachel
      seen.add(key);
      const item = { key, rings, height, min, center: ringCenter(outer), box: ringBox(outer), area: Math.abs(areaOf(outer)), n: outer.length,
        // Street View: Farbe aus OSM (building:colour bzw. Material, in den Kacheln „colour“)
        colour: near ? colourOf(f.properties.colour) : null };
      if (shapeBoxes.length) {
        const sh = shapeAt(item.center);
        if (sh) { item.shape = sh; item.colour = colourOf(sh.colour) ?? item.colour; }
      }
      // Ein Haus über einer Kachelgrenze: gleiche Kennung, eigenes Polygon je Kachel. Zusammengefasste Häuser
      // (MultiPolygon) teilen sich die Kennung auch – die gehören nicht zusammen
      if (f.id != null && f.geometry.type === 'Polygon') item.idKey = `${f.id}`;
      (f.properties.hide_3d ? outlines : solids).push(item);
    }
  }
  // Gruppen: Union-Find über die Häuser (Index) – Umrisse bekommen eigene Plätze dahinter
  const all = [...solids, ...outlines];
  const parent = all.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const join = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  // Raster nach Lage (Zellen von etwa 35 m), damit nicht jedes Haus gegen jedes geprüft wird
  const CELL = 0.0005;
  const cellOf = (x, y) => Math.floor(x / CELL) * 1e6 + Math.floor(y / CELL);
  const grid = new Map();
  for (let i = 0; i < all.length; i += 1) {
    const b = all[i].box;
    for (let x = Math.floor(b[0] / CELL); x <= Math.floor(b[2] / CELL); x += 1) {
      for (let y = Math.floor(b[1] / CELL); y <= Math.floor(b[3] / CELL); y += 1) {
        const c = x * 1e6 + y;
        const list = grid.get(c);
        if (list) list.push(i); else grid.set(c, [i]);
      }
    }
  }
  const byId = new Map();
  for (let i = 0; i < solids.length; i += 1) {
    if (pace.due()) await pace.rest();
    const s = solids[i];
    if (s.idKey) { if (byId.has(s.idKey)) join(i, byId.get(s.idKey)); else byId.set(s.idKey, i); }
    // In einem Umriss (Teil eines Hauses) oder in einem größeren Körper: dessen Gruppe
    const cell = grid.get(cellOf(s.center[0], s.center[1])) ?? [];
    let host = -1, hostArea = Infinity;
    for (const j of cell) {
      if (j === i) continue;
      const o = all[j];
      const isOutline = j >= solids.length;
      if (!isOutline && o.area <= s.area) continue;
      if (!inBox(s.center, o.box) || !inRing(s.center, o.rings[0])) continue;
      // Ein Umriss geht vor; sonst der kleinste umgebende Körper
      const rank = isOutline ? -1 : o.area;
      if (rank < hostArea) { host = j; hostArea = rank; }
    }
    if (host >= 0) join(i, host);
  }
  /*
   * Bodenhöhe je Gruppe aus fünf Proben (Mitte und Ecken, 15 % nach innen – die Ecken eines L-Hauses lägen sonst
   * auf der Straße): die Wände reichen bis zur tiefsten (`ground`, am Hang schwebt nichts), die Höhe aus OSM zählt
   * ab der mittleren (`ref`) – sonst steckte die Bergseite um den ganzen Hang im Boden (das Gelände ist dazu noch
   * 1,5-fach überhöht). Liegt eine Gruppe über mehr als 4 m Höhe (ein Block am Hang), steht jedes Haus für sich.
   */
  const SPREAD = 4;
  const ground = groundOf(map);
  const samples = (box, at) => {
    const k = 0.15, [x0, y0, x1, y1] = box, dx = (x1 - x0) * k, dy = (y1 - y0) * k;
    const v = [ground(at), ground([x0 + dx, y0 + dy]), ground([x1 - dx, y0 + dy]), ground([x0 + dx, y1 - dy]), ground([x1 - dx, y1 - dy])];
    return { min: Math.min(...v), max: Math.max(...v), ref: v.reduce((a, b) => a + b, 0) / v.length };
  };
  const groups = new Map();
  all.forEach((it, i) => {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, { outline: null, x: 0, y: 0, w: 0, color: null, box: [Infinity, Infinity, -Infinity, -Infinity] });
    const g = groups.get(r);
    if (i >= solids.length) { if (!g.outline || it.area > g.outline.area) g.outline = it; return; }
    g.x += it.center[0] * it.n; g.y += it.center[1] * it.n; g.w += it.n;
    g.box = [Math.min(g.box[0], it.box[0]), Math.min(g.box[1], it.box[1]), Math.max(g.box[2], it.box[2]), Math.max(g.box[3], it.box[3])];
    if (!g.color || it.area > g.colorArea) { g.color = it.center; g.colorArea = it.area; }
  });
  for (const g of groups.values()) {
    if (pace.due()) await pace.rest();
    const at = g.outline ? g.outline.center : g.w ? [g.x / g.w, g.y / g.w] : null;
    const box = g.outline ? g.outline.box : g.box;
    if (at && Number.isFinite(box[0])) {
      const p = samples(box, at);
      g.ground = p.min; g.ref = p.ref; g.split = p.max - p.min > SPREAD;
    } else { g.ground = at ? ground(at) : 0; g.ref = g.ground; }
    g.tint = tint(g.outline ? g.outline.center : g.color ?? at ?? [0, 0]);
  }
  // Rang in der Gruppe: der höchste 0, dann absteigend (bei gleicher Höhe der größere zuerst)
  const members = new Map();
  solids.forEach((s, i) => { const r = find(i); if (!members.has(r)) members.set(r, []); members.get(r).push(i); });
  const rank = new Array(solids.length).fill(0);
  for (const list of members.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => solids[b].height - solids[a].height || solids[b].area - solids[a].area).forEach((i, k) => { rank[i] = k; });
  }
  // Street View: ein Geschäft im Haus gibt ihm Schaufenster und Blende – jedem Körper am Boden, in dem es liegt (Hausteile
  // überlappen sich), das erste zählt
  const shopOf = new Map();
  for (const sh of shops) {
    for (const j of grid.get(cellOf(sh.point[0], sh.point[1])) ?? []) {
      if (j >= solids.length || shopOf.has(j)) continue;
      const o = solids[j];
      if (o.min > 0 || o.height < 2.5 || !inBox(sh.point, o.box) || !inRing(sh.point, o.rings[0])) continue;
      shopOf.set(j, sh.color);
    }
  }
  // Dasselbe Haus liegt oft mehrfach da (Stücke aus Kacheln verschiedener Stufen): Steckt die Mitte des einen im anderen, gilt
  // die Blende für beide – sonst verdeckt eine Wand ohne sie die mit
  const holds = (o, p) => inBox(p, o.box) && inRing(p, o.rings[0]);
  for (const [i, color] of [...shopOf]) {
    for (const j of members.get(find(i)) ?? []) {
      if (!shopOf.has(j) && !solids[j].min && (holds(solids[i], solids[j].center) || holds(solids[j], solids[i].center))) shopOf.set(j, color);
    }
  }
  // Ein Haus über einer Kachelgrenze: alle Stücke bekommen die Blende
  const shopById = new Map([...shopOf].filter(([i]) => solids[i].idKey).map(([i, c]) => [solids[i].idKey, c]));
  solids.forEach((s, i) => { if (s.idKey && !shopOf.has(i) && shopById.has(s.idKey)) shopOf.set(i, shopById.get(s.idKey)); });
  return solids.map((s, i) => {
    const g = groups.get(find(i));
    const own = g.split ? samples(s.box, s.center) : g;
    return { key: s.key, rings: s.rings, height: s.height, min: s.min, ground: own.min ?? own.ground, ref: own.ref, tint: g.tint, rank: rank[i], shop: shopOf.get(i) ?? null, colour: s.colour, shape: s.shape, area: s.area };
  });
}

/* ── Häuser als Dreiecke ────────────────────────────────────────────────── */

// Web-Mercator wie maplibregl.MercatorCoordinate – ohne ein Objekt je Ecke
const mercX = (lng) => (180 + lng) / 360;
const mercY = (lat) => (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) / 360;

/**
 * Ein Meter in Mercator an dieser Breite. Der Ursprung liegt bis 40 km weg; 0,3° Unterschied machen bei 600 m Höhe
 * schon fast 3 m aus.
 */
const unitAt = (lat) => 1 / (2 * Math.PI * 6371008.8 * Math.cos((lat * Math.PI) / 180));

/** Fensterachsen und Stockwerke einer Wand (m) → { cols, rows } oder null: zu schmal oder zu niedrig */
function wallGrid(len, height) {
  if (len < 1.7 || height < 2.3) return null;
  return { cols: Math.max(1, Math.round(len / 2.7)), rows: Math.min(60, Math.max(1, Math.round(height / 3.1))) };
}
/** Garage, Schuppen, Trafohaus: ohne Fenster */
const isShed = (area, height) => area < 45 && height < 4;

/**
 * Ein Haus → Float32Array: je Ecke x, y, z (relativ zum Ursprung), u, v, r, g, b, a
 *   a = 0: Dach mit Luftbild (nur `sat`), sonst die Farbe
 */
function houseMesh(hs, origin, unit = unitAt(hs.rings[0][0][1]), { sat, darkMode, facade = false }) {
  const look = (c) => (darkMode ? dark(c) : c);
  const high = hs.height >= 40;
  // Farbe aus OSM (Street View) – leicht mit dem üblichen Ton gemischt, reines Weiß oder Rot wirkt sonst grell
  const own = !sat && hs.colour ? hs.colour.map((v, i) => v * 0.8 + WALLS[hs.tint % 4][i] * 0.2) : null;
  const wall = sat ? SAT_WALL : look(own ?? (high ? WALLS_HIGH[hs.tint % 3] : WALLS[hs.tint % 4]));
  const roof = sat ? SAT_WALL.map((v) => v * 1.08) : look(colourOf(hs.shape?.roofColour) ?? (hs.height >= 25 ? ROOF_HIGH : ROOFS[hs.tint % 4]));
  // Höhe ab der mittleren Bodenhöhe (`ref`), Wände bis zur tiefsten (`ground`) – siehe collectBuildings
  const ref = hs.ref ?? hs.ground;
  const zTop = (ref + hs.height) * unit;
  const zEave = (ref + Math.max(hs.min, hs.height - EAVE)) * unit;
  const zBase = (hs.min > 0 ? ref + hs.min : hs.ground - SINK) * unit;
  // Geschäft im Haus (Street View): das Erdgeschoss in der Farbe seiner Art, bis 3,6 m
  // (zu einem Viertel mit der Wand gemischt – sonst leuchten ganze Häuserzeilen)
  const shop = hs.shop ? look(hex(hs.shop).map((v, i) => v * 0.75 + wall[i] * 0.25)) : null;
  const zShop = shop ? (ref + Math.min(SHOP_FLOOR, hs.height - EAVE - 0.3)) * unit : null;
  const band = shop && zShop > zBase;
  // Ecken in Mercator; eingerückt (rank > 0): jede Ecke zur Mitte des Hauses hin
  const outer = hs.rings[0];
  let cx = 0, cy = 0;
  for (let i = 0; i < outer.length - 1; i += 1) { cx += mercX(outer[i][0]); cy += mercY(outer[i][1]); }
  cx /= outer.length - 1; cy /= outer.length - 1;
  const pull = hs.rank * INSET * unit;
  const flat = [], holes = [], rings = [];
  for (const ring of hs.rings) {
    if (flat.length) holes.push(flat.length / 2);
    const pts = [];
    for (let i = 0; i < ring.length - 1; i += 1) {
      let x = mercX(ring[i][0]), y = mercY(ring[i][1]);
      if (pull) {
        const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
        const k = d > pull * 2 ? 1 - pull / d : 0.5;
        x = cx + dx * k; y = cy + dy * k;
      }
      pts.push(x, y); flat.push(x, y);
    }
    rings.push(pts);
  }
  const plan = hs.shape && rings.length === 1 ? roofPlan(rings[0], hs, unit) : null;
  const windows = facade && !(hs.min > 0) && !isShed((hs.area ?? 1) * 111320 ** 2 * Math.cos((hs.rings[0][0][1] * Math.PI) / 180), hs.height);
  const zRef = (ref + hs.min) * unit;
  if (plan) return shapedMesh(rings[0], plan, { unit, windows, zRef, origin, zBase, wall, roof, shop, zShop: band ? zShop : null, ccw: areaOf(hs.rings[0]) > 0, sat });
  const tris = earcut(flat, holes);
  let n = tris.length;
  for (const pts of rings) n += (pts.length / 2) * (band ? 18 : 12);
  const out = new Float32Array(n * 9);
  let o = 0;
  const put = (x, y, z, u, v, c, a) => {
    out[o++] = x - origin.x; out[o++] = y - origin.y; out[o++] = z; out[o++] = u; out[o++] = v;
    out[o++] = c[0]; out[o++] = c[1]; out[o++] = c[2]; out[o++] = a;
  };
  const long = windows ? longestEdge(rings[0]) : -1;
  rings.forEach((pts, r) => {
    // Außenring und Löcher: Richtung der Außenseite aus dem Umlaufsinn (Breite wächst nach Norden)
    const ccw = areaOf(hs.rings[r]) > 0;
    const outward = r === 0 ? ccw : !ccw;
    const k = pts.length / 2;
    for (let i = 0; i < k; i += 1) {
      const j = (i + 1) % k;
      const ax = pts[2 * i], ay = pts[2 * i + 1], bx = pts[2 * j], by = pts[2 * j + 1];
      // Normale nach außen in Ost/Nord: Kante (dx, -dy) gedreht
      const ex = bx - ax, ny = -(by - ay), len = Math.hypot(ex, ny) || 1;
      const nx = outward ? ny / len : -ny / len, nn = outward ? -ex / len : ex / len;
      const lit = Math.max(0, nx * LIGHT[0] + nn * LIGHT[1]);
      const shade = 0.72 + 0.3 * lit;
      const lo = wall.map((v) => v * shade * 0.86), hi = wall.map((v) => v * shade);
      if (band) {
        const s0 = shop.map((v) => v * shade * 0.9), s1 = shop.map((v) => v * shade);
        const w = wallMap(windows && wallGrid(len / unit, 3), zRef, zShop, DISPLAY);
        put(ax, ay, zBase, w.u(0), w.v(zBase), s0, w.a); put(bx, by, zBase, w.u(1), w.v(zBase), s0, w.a); put(bx, by, zShop, w.u(1), w.v(zShop), s1, w.a);
        put(ax, ay, zBase, w.u(0), w.v(zBase), s0, w.a); put(bx, by, zShop, w.u(1), w.v(zShop), s1, w.a); put(ax, ay, zShop, w.u(0), w.v(zShop), s1, w.a);
      }
      const z0 = band ? zShop : zBase, from = band ? zShop : zRef;
      const w = wallMap(windows && wallGrid(len / unit, (zEave - from) / unit), from, zEave, r === 0 && i === long && !band ? WITH_DOOR : WINDOWS);
      put(ax, ay, z0, w.u(0), w.v(z0), lo, w.a); put(bx, by, z0, w.u(1), w.v(z0), lo, w.a); put(bx, by, zEave, w.u(1), w.v(zEave), hi, w.a);
      put(ax, ay, z0, w.u(0), w.v(z0), lo, w.a); put(bx, by, zEave, w.u(1), w.v(zEave), hi, w.a); put(ax, ay, zEave, w.u(0), w.v(zEave), hi, w.a);
      // Dachkante in Dachfarbe (nur Karte)
      const eave = sat ? hi : roof.map((v) => v * (0.82 + 0.18 * lit));
      put(ax, ay, zEave, 0, 0, eave, 1); put(bx, by, zEave, 0, 0, eave, 1); put(bx, by, zTop, 0, 0, eave, 1);
      put(ax, ay, zEave, 0, 0, eave, 1); put(bx, by, zTop, 0, 0, eave, 1); put(ax, ay, zTop, 0, 0, eave, 1);
    }
  });
  // Dach: Fläche auf Dachhöhe – Luftbild oder Farbe
  for (const i of tris) put(flat[2 * i], flat[2 * i + 1], zTop, 0, 0, roof, sat ? 0 : 1);
  return out;
}

/** Lage auf der Wand (0…1, Höhe z) → Fensterachse und Stockwerk; ohne Raster eine leere Wand */
const PLAIN = { u: () => 0, v: () => 0, a: 1 };
function wallMap(grid, z0, z1, a) {
  if (!grid) return PLAIN;
  const rows = a === DISPLAY ? 1 : grid.rows, mid = Math.floor(grid.cols / 2);
  return { u: (t) => t * grid.cols - mid, v: (z) => wallV(((z - z0) / (z1 - z0)) * rows, rows), a };
}
function longestEdge(pts) {
  const n = pts.length / 2;
  let best = 0, at = -1;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n, d = Math.hypot(pts[2 * j] - pts[2 * i], pts[2 * j + 1] - pts[2 * i + 1]);
    if (d > best) { best = d; at = i; }
  }
  return at;
}

/* ── Amtliche Gebäude (map/official.js) ──────────────────────────────────── */

/**
 * Ein amtliches Haus → Ecken wie houseMesh. Dach und Wände sind fertige Dreiecke ab Höhe 0; hier kommen Boden, Farbe,
 * Licht und (Umsehen) die Fenster dazu. Wände, die in einer Ebene liegen, bekommen ein gemeinsames Raster.
 */
function officialMesh(h, { origin, unit, k, ground, ref, tone, shop, sat, darkMode, facade }) {
  const look = (c) => (darkMode ? dark(c) : c);
  const t = h.tris, n = h.kinds.length;
  let top = 0;
  for (let i = 2; i < t.length; i += 3) top = Math.max(top, t[i]);
  const wall = sat ? SAT_WALL : look(top >= 40 ? WALLS_HIGH[tone % 3] : WALLS[tone % 4]);
  const roof = sat ? SAT_WALL.map((v) => v * 1.08) : look(top >= 25 ? ROOF_HIGH : ROOFS[tone % 4]);
  const shopWall = shop ? look(hex(shop).map((v, i) => v * 0.75 + wall[i] * 0.25)) : null;
  const size = (h.box[2] - h.box[0]) * (h.box[3] - h.box[1]) * k * k;
  const windows = facade && !isShed(size, top);
  const normal = (o) => {
    const ax = t[o + 3] - t[o], ay = t[o + 4] - t[o + 1], az = (t[o + 5] - t[o + 2]) / k;
    const bx = t[o + 6] - t[o], by = t[o + 7] - t[o + 1], bz = (t[o + 8] - t[o + 2]) / k;
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
  // Wände je Ebene: Ausdehnung entlang (d) und Höhe an beiden Enden – daraus Achsen, Stockwerke und Traufe
  const planes = [], of = new Array(n);
  if (windows) {
    for (let i = 0; i < n; i += 1) {
      if (h.kinds[i] !== WALL) continue;
      const o = i * 9, [nx, ny] = normal(o), l = Math.hypot(nx, ny);
      if (l < 0.5) continue;
      const ux = nx / l, uy = ny / l, c = (t[o] - h.box[0]) * ux + (t[o + 1] - h.box[1]) * uy;
      let p = planes.find((q) => q.ux * ux + q.uy * uy > 0.997 && Math.abs(q.c - c) < 0.25);
      if (!p) planes.push(p = { ux, uy, c, d0: Infinity, d1: -Infinity, z0: Infinity, pts: [] });
      for (let j = 0; j < 9; j += 3) {
        const d = (t[o + j + 1] - h.box[1]) * p.ux - (t[o + j] - h.box[0]) * p.uy;
        p.d0 = Math.min(p.d0, d); p.d1 = Math.max(p.d1, d); p.z0 = Math.min(p.z0, t[o + j + 2]);
        p.pts.push(d, t[o + j + 2]);
      }
      of[i] = p;
    }
    let long = null;
    for (const p of planes) {
      let zl = 0, zr = 0;
      for (let i = 0; i < p.pts.length; i += 2) {
        if (p.pts[i] < p.d0 + 0.3) zl = Math.max(zl, p.pts[i + 1]);
        if (p.pts[i] > p.d1 - 0.3) zr = Math.max(zr, p.pts[i + 1]);
      }
      p.eave = Math.min(zl, zr);
      if (p.z0 < 1 && (!long || p.d1 - p.d0 > long.d1 - long.d0)) long = p;
    }
    for (const p of planes) {
      p.shop = !!shopWall && p.z0 < 1 && p.eave > SHOP_FLOOR + 0.3;
      if (p.shop) p.display = wallMap(wallGrid((p.d1 - p.d0) * k, 3), 0, SHOP_FLOOR, DISPLAY);
      const from = p.shop ? SHOP_FLOOR : p.z0 < 1 ? 0 : p.z0;
      p.map = wallMap(wallGrid((p.d1 - p.d0) * k, p.eave - from), from, p.eave, p === long && !p.shop ? WITH_DOOR : WINDOWS);
    }
  }
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const o = i * 9, kind = h.kinds[i], [nx, ny] = normal(o), p = of[i];
    const lit = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1]);
    const steep = Math.min(1, Math.hypot(nx, ny) * 1.6);
    const put = (x, y, up, base, map) => {
      const [mx, my] = toMerc(x, y);
      const f = kind === ROOF ? 1 - steep * (0.3 - 0.35 * lit) : (0.72 + 0.3 * lit) * (0.86 + 0.14 * Math.min(1, up / Math.max(3, top)));
      const u = p ? map.u(((y - h.box[1]) * p.ux - (x - h.box[0]) * p.uy - p.d0) / Math.max(0.01, p.d1 - p.d0)) : 0;
      out.push(mx - origin.x, my - origin.y, (up < 0.05 && kind === WALL ? ground - SINK : ref + up) * unit,
        u, p ? map.v(up) : 0, base[0] * f, base[1] * f, base[2] * f, kind === ROOF && sat ? 0 : map.a);
    };
    const corners = [0, 3, 6].map((j) => [t[o + j], t[o + j + 1], t[o + j + 2]]);
    const fan = (pts, base, map) => { for (let q = 1; q + 1 < pts.length; q += 1) for (const c of [pts[0], pts[q], pts[q + 1]]) put(...c, base, map); };
    if (p?.shop) {
      // Erdgeschoss in der Farbe des Geschäfts, darüber die gewöhnliche Wand
      fan(cutAt(corners, SHOP_FLOOR, false), shopWall, p.display);
      fan(cutAt(corners, SHOP_FLOOR, true), wall, p.map);
    } else fan(corners, kind === ROOF ? roof : wall, p?.map ?? PLAIN);
  }
  return new Float32Array(out);
}

/** Teil eines Dreiecks über bzw. unter der Höhe z */
function cutAt(pts, z, above) {
  const out = [], inside = (p) => (above ? p[2] >= z : p[2] <= z);
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) { const q = (z - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, z]); }
  });
  return out;
}

/** Geladene amtliche Kacheln und die Häuser der Karte → was gezeichnet wird: { houses (Rest der Karte), parts: () → Ecken[] } */
function mixOfficial(tiles, houses, { map, near, shops }) {
  const covered = (hs) => {
    const c = ringCenter(hs.rings[0]), ring = hs.rings[0];
    const pts = [c, ...[0, 0.25, 0.5, 0.75].map((q) => ring[Math.floor(q * (ring.length - 1))].map((v, i) => c[i] + (v - c[i]) * 0.7))];
    return pts.filter((p) => tiles.some((x) => x.covers(p))).length >= 2;
  };
  const kx = near ? 111320 * Math.cos((near.point[1] * Math.PI) / 180) : 0;
  const ground = groundOf(map);
  const list = [];
  const seen = new Set();
  for (const tile of tiles) for (const h of tile.houses) {
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    const a = toLngLat(h.box[0], h.box[1]), b = toLngLat(h.box[2], h.box[3]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (near && Math.hypot((c[0] - near.point[0]) * kx, (c[1] - near.point[1]) * 111320) > near.radius) continue;
    list.push({ h, c, box: [a[0], a[1], b[0], b[1]], size: (b[0] - a[0]) * (b[1] - a[1]), shop: null });
  }
  for (const sh of shops) {
    let best = null;
    for (const x of list) if (inBox(sh.point, x.box) && (!best || x.size < best.size)) best = x;
    if (best) best.shop ??= sh.color;
  }
  return {
    list,
    houses: houses.filter((hs) => !covered(hs)),
    banded: (p) => list.some((x) => x.shop && inBox(p, x.box)),
    async mesh(origin, opts, cache, next, pace) {
      const parts = [];
      for (const x of list) {
        if (pace.due()) await pace.rest();
        const [x0, y0, x1, y1] = x.box, dx = (x1 - x0) * 0.15, dy = (y1 - y0) * 0.15;
        const g = [x.c, [x0 + dx, y0 + dy], [x1 - dx, y0 + dy], [x0 + dx, y1 - dy], [x1 - dx, y1 - dy]].map(ground);
        const low = Math.min(...g), ref = g.reduce((p, q) => p + q, 0) / g.length;
        x.ref = ref;
        const key = `amtlich|${x.h.id}|${low.toFixed(2)}|${ref.toFixed(2)}|${x.shop ?? ''}`;
        const part = cache.get(key) ?? officialMesh(x.h, { ...opts, origin, unit: unitAt(x.c[1]), k: Math.cos((x.c[1] * Math.PI) / 180), ground: low, ref, tone: tint(x.c), shop: x.shop });
        next.set(key, part);
        parts.push(part);
      }
      return parts;
    },
  };
}

/* ── Dachformen (Street View, roof:shape aus OSM) ────────────────────────── */

/*
 * Das Dach steht über dem kleinsten Rechteck um den Grundriss. Jede Dachfläche gehört zu einer Seite des Rechtecks
 * und steigt von ihr gleichmäßig an; die Höhe an einem Punkt ist die der nächsten Fläche:
 *   z = Traufe + Steigung · min(Abstand zu den Seiten der Flächen)
 *   Satteldach  die zwei langen Seiten (roof:orientation=across: die kurzen) – Giebel an den anderen
 *   Walmdach    alle vier (auch Zelt-, Mansard-, Kuppel- und Zwiebeldach, angenähert)
 *   Pultdach    eine lange Seite, steigt bis zur gegenüber
 * Jede Fläche ist eben: der Teil des Grundrisses, der ihrer Seite am nächsten liegt (Schnitt mit Halbebenen).
 */
const ROOF_SIDES = {
  gabled: 'long', 'half-hipped': 'all', hipped: 'all', pyramidal: 'all', mansard: 'all', gambrel: 'long', saltbox: 'long',
  dome: 'all', onion: 'all', round: 'long', skillion: 'one', 'side_hipped': 'all', cone: 'all',
};
function roofPlan(pts, hs, unit) {
  const kind = ROOF_SIDES[hs.shape.shape];
  if (!kind) return null;
  // Kleinstes Rechteck: je Kante des Grundrisses als Richtung probiert
  const n = pts.length / 2;
  let best = null;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const dx = pts[2 * j] - pts[2 * i], dy = pts[2 * j + 1] - pts[2 * i + 1], len = Math.hypot(dx, dy);
    if (!len) continue;
    const ux = dx / len, uy = dy / len;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let k = 0; k < n; k += 1) {
      const x = pts[2 * k], y = pts[2 * k + 1], u = x * ux + y * uy, v = -x * uy + y * ux;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area) best = { area, ux, uy, u0, u1, v0, v1 };
  }
  if (!best) return null;
  const { ux, uy, u0, u1, v0, v1 } = best;
  // Seiten als Abstand nach innen: d = nx·x + ny·y − c
  const sU0 = { nx: ux, ny: uy, c: u0 }, sU1 = { nx: -ux, ny: -uy, c: -u1 };
  const sV0 = { nx: -uy, ny: ux, c: v0 }, sV1 = { nx: uy, ny: -ux, c: -v1 };
  const uLong = u1 - u0 >= v1 - v0;
  const across = hs.shape.orientation === 'across';
  const longSides = uLong !== across ? [sV0, sV1] : [sU0, sU1];
  const sides = kind === 'all' ? [sU0, sU1, sV0, sV1] : kind === 'one' ? [longSides[0]] : longSides;
  // Abstand von der Traufe bis zum First: Satteldach halber Abstand der Traufseiten, Walmdach halbe Breite,
  // Pultdach der ganze Abstand
  const between = longSides[0] === sV0 ? v1 - v0 : u1 - u0;
  const span = kind === 'one' ? between : kind === 'all' ? Math.min(u1 - u0, v1 - v0) / 2 : between / 2;
  const spanM = span / unit;                                   // bis zum First (m)
  if (!(spanM > 0.5)) return null;
  // Dachhöhe aus OSM, sonst etwa 35° (Pultdach flacher) – höchstens 60 % des Hauses, mindestens 2 m Wand bleiben
  const wantM = hs.shape.height ?? spanM * (kind === 'one' ? 0.27 : 0.7);
  const rh = Math.max(0.5, Math.min(wantM, hs.height * 0.6, hs.height - hs.min - 2));
  if (!(rh > 0.4)) return null;
  const ref = hs.ref ?? hs.ground;
  return { sides, eave: (ref + hs.height - rh) * unit, slope: (rh * unit) / span, top: (ref + hs.height) * unit };
}

const dOf = (s, x, y) => s.nx * x + s.ny * y - s.c;
function roofZ(plan, x, y) {
  let d = Infinity;
  for (const s of plan.sides) d = Math.min(d, dOf(s, x, y));
  return Math.min(plan.top, plan.eave + plan.slope * Math.max(0, d));
}

/** Polygon (x, y, …) ∩ Halbebene f(x, y) ≤ 0 – Sutherland-Hodgman */
function clipHalf(pts, f) {
  const out = [];
  const n = pts.length / 2;
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const ax = pts[2 * i], ay = pts[2 * i + 1], bx = pts[2 * j], by = pts[2 * j + 1];
    const fa = f(ax, ay), fb = f(bx, by);
    if (fa <= 0) out.push(ax, ay);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push(ax + (bx - ax) * t, ay + (by - ay) * t); }
  }
  return out;
}

function shapedMesh(pts, plan, { unit, windows, zRef, origin, zBase, wall, roof, shop, zShop, ccw, sat }) {
  const out = [];
  const put = (x, y, z, c, a = 1, u = 0, v = 0) => out.push(x - origin.x, y - origin.y, z, u, v, c[0], c[1], c[2], a);
  const n = pts.length / 2;
  const long = windows ? longestEdge(pts) : -1;
  // Wände: jede Kante bis unters Dach – geteilt, wo die nächste Dachfläche wechselt (Giebel, Grate)
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const ax = pts[2 * i], ay = pts[2 * i + 1], bx = pts[2 * j], by = pts[2 * j + 1];
    const ts = [0, 1];
    const S = plan.sides;
    for (let p = 0; p < S.length; p += 1) {
      for (let q = p + 1; q < S.length; q += 1) {
        const fa = dOf(S[p], ax, ay) - dOf(S[q], ax, ay), fb = dOf(S[p], bx, by) - dOf(S[q], bx, by);
        if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) ts.push(fa / (fa - fb));
      }
    }
    ts.sort((a, b) => a - b);
    const ex = bx - ax, ny = -(by - ay), len = Math.hypot(ex, ny) || 1;
    const nx = ccw ? ny / len : -ny / len, nn = ccw ? -ex / len : ex / len;
    const lit = Math.max(0, nx * LIGHT[0] + nn * LIGHT[1]);
    const shade = 0.72 + 0.3 * lit;
    const lo = wall.map((v) => v * shade * 0.86), hi = wall.map((v) => v * shade);
    // Traufe dieser Wand: die niedrigere Seite; im Giebel darüber keine Fenster
    const band = shop && zShop > zBase, from = band ? zShop : zRef;
    const eave = Math.min(roofZ(plan, ax, ay), roofZ(plan, bx, by));
    const w = wallMap(windows && wallGrid(len / unit, (eave - from) / unit), from, eave, i === long && !band ? WITH_DOOR : WINDOWS);
    const ws = wallMap(windows && band && wallGrid(len / unit, 3), zRef, zShop, DISPLAY);
    for (let k = 0; k + 1 < ts.length; k += 1) {
      const t0 = ts[k], t1 = ts[k + 1];
      if (t1 - t0 < 1e-9) continue;
      const x0 = ax + ex * t0, y0 = ay + (by - ay) * t0, x1 = ax + ex * t1, y1 = ay + (by - ay) * t1;
      const z0 = roofZ(plan, x0, y0), z1 = roofZ(plan, x1, y1);
      let b0 = zBase;
      const on = (m, x, y, z, t, c) => put(x, y, z, c, m.a, m.u(t), m.v(z));
      if (band) {
        const s0 = shop.map((v) => v * shade * 0.9), s1 = shop.map((v) => v * shade);
        on(ws, x0, y0, zBase, t0, s0); on(ws, x1, y1, zBase, t1, s0); on(ws, x1, y1, zShop, t1, s1);
        on(ws, x0, y0, zBase, t0, s0); on(ws, x1, y1, zShop, t1, s1); on(ws, x0, y0, zShop, t0, s1);
        b0 = zShop;
      }
      on(w, x0, y0, b0, t0, lo); on(w, x1, y1, b0, t1, lo); on(w, x1, y1, z1, t1, hi);
      on(w, x0, y0, b0, t0, lo); on(w, x1, y1, z1, t1, hi); on(w, x0, y0, z0, t0, hi);
    }
  }
  // Dachflächen: je Seite der Teil des Grundrisses, der ihr am nächsten liegt
  const S = plan.sides;
  S.forEach((s, i) => {
    let poly = pts;
    for (let k = 0; k < S.length && poly.length >= 6; k += 1) {
      if (k === i) continue;
      const o = S[k];
      poly = clipHalf(poly, (x, y) => dOf(s, x, y) - dOf(o, x, y) - 1e-12);
    }
    if (poly.length < 6) return;
    // Fläche zeigt nach außen über ihre Seite (Normale nach innen umgedreht, Nord nach oben)
    const lit = Math.max(0, -s.nx * LIGHT[0] + s.ny * LIGHT[1]);
    const c = roof.map((v) => v * (0.7 + 0.35 * lit));
    for (const t of earcut(poly)) put(poly[2 * t], poly[2 * t + 1], roofZ(plan, poly[2 * t], poly[2 * t + 1]), c, sat ? 0 : 1);
  });
  return new Float32Array(out);
}

/* ── Street View: Haltestellen, Mauern, Dächer auf Pfosten, Bäume ────────── */

/**
 * Sammelt Dreiecke wie houseMesh. `box`: Quader um einen Punkt (Mercator), ausgerichtet nach `dir` (Grad, die
 * Länge u läuft in diese Richtung, die Breite v quer dazu) – Maße in Metern, Höhen über NN. Glas extra (halb
 * durchsichtig gezeichnet). → { box, slab, blob, done, glass }
 */
function pieces(origin, unit, darkMode) {
  const look = (c) => (darkMode ? dark(c) : c);
  const solid = [], glass = [];
  function box(at, dir, u0, u1, v0, v1, z0, z1, color, out = solid) {
    const a = (dir * Math.PI) / 180, ux = Math.sin(a), uy = Math.cos(a), vx = uy, vy = -ux;
    const cx = mercX(at[0]), cy = mercY(at[1]);
    const pt = (u, v) => [cx + (u * ux + v * vx) * unit, cy - (u * uy + v * vy) * unit];
    const c = [pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)];
    const lo = z0 * unit, hi = z1 * unit;
    const col = look(Array.isArray(color) ? color : hex(color));
    const face = (p, q, k) => {
      const c2 = col.map((x) => x * k);
      out.push([p[0], p[1], lo, c2], [q[0], q[1], lo, c2], [q[0], q[1], hi, c2], [p[0], p[1], lo, c2], [q[0], q[1], hi, c2], [p[0], p[1], hi, c2]);
    };
    face(c[0], c[1], 0.8); face(c[1], c[2], 0.92); face(c[2], c[3], 1); face(c[3], c[0], 0.88);
    out.push([...c[0], hi, col], [...c[1], hi, col], [...c[2], hi, col], [...c[0], hi, col], [...c[2], hi, col], [...c[3], hi, col]);
  }
  /** Platte über einem Umriss (Ring [lon, lat]), von z0 bis z1 (m über NN) */
  function slab(ring, z0, z1, color) {
    const pts = ring.slice(0, -1).map(([x, y]) => [mercX(x), mercY(y)]);
    if (pts.length < 3) return;
    const col = look(hex(color));
    const lo = z0 * unit, hi = z1 * unit;
    for (const i of earcut(pts.flat())) solid.push([pts[i][0], pts[i][1], hi, col]);
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i], q = pts[(i + 1) % pts.length], c2 = col.map((x) => x * 0.8);
      solid.push([p[0], p[1], lo, c2], [q[0], q[1], lo, c2], [q[0], q[1], hi, c2], [p[0], p[1], lo, c2], [q[0], q[1], hi, c2], [p[0], p[1], hi, c2]);
    }
  }
  /** Rundliche Krone: sechseckiger Körper mit Spitzen oben und unten, jede Seite in eigener Helligkeit */
  function blob(at, radius, z0, z1, color, turn) {
    const cx = mercX(at[0]), cy = mercY(at[1]), h = z1 - z0, col = look(color);
    const ring = (k, up) => Array.from({ length: 6 }, (_, i) => {
      const a = ((i + turn) * Math.PI) / 3;
      return [cx + Math.sin(a) * radius * k * unit, cy - Math.cos(a) * radius * k * unit, (z0 + h * up) * unit];
    });
    const low = ring(0.72, 0.12), mid = ring(1, 0.42), top = ring(0.7, 0.8), tip = [cx, cy, z1 * unit];
    const tri = (a, b, c, k) => { const c2 = col.map((v) => v * k); for (const q of [a, b, c]) solid.push([...q, c2]); };
    for (let i = 0; i < 6; i += 1) {
      const j = (i + 1) % 6, side = 0.07 * Math.cos(((i + turn + 0.5) * Math.PI) / 3 - 3.9);
      tri(low[i], low[j], mid[j], 0.74 + side); tri(low[i], mid[j], mid[i], 0.74 + side);
      tri(mid[i], mid[j], top[j], 0.9 + side); tri(mid[i], top[j], top[i], 0.9 + side);
      tri(top[i], top[j], tip, 1.04 + side);
    }
  }
  const pack = (list) => {
    const arr = new Float32Array(list.length * 9);
    let o = 0;
    for (const [x, y, z, c] of list) {
      arr[o++] = x - origin.x; arr[o++] = y - origin.y; arr[o++] = z; arr[o++] = 0; arr[o++] = 0;
      arr[o++] = c[0]; arr[o++] = c[1]; arr[o++] = c[2]; arr[o++] = 1;
    }
    return arr;
  };
  return { box, slab, blob, done: () => ({ solid: pack(solid), glass: pack(glass) }), glass };
}

const bearingOf = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
const metersOf = (a, b) => Math.hypot((b[0] - a[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180), (b[1] - a[1]) * 111320);

/**
 * Street View: alles außer Häusern → { solid, glass }
 *   stops   { point, dir, away, shelter }  Mast mit gelbem Schild; mit Häuschen (Dach, Bank, Glas) nur bei shelter
 *   walls   { line, height, width, kind, wood }  Mauern, Hecken (kind=hedge) und Zäune (kind=fence), Stück für Stück
 *   roofs   { ring, height }               Dach auf Pfosten (Haltestellen, Unterstände – building=roof)
 *   trees   { point, height, crown? }      Stamm und rundliche Krone
 */
function streetMesh({ stops = [], walls = [], roofs = [], trees = [] }, ground, origin, unit, darkMode) {
  const k = pieces(origin, unit, darkMode);
  for (const st of stops) {
    const g = ground(st.point), d = st.dir, s = st.away;
    const v = (a, b) => (s > 0 ? [a, b] : [-b, -a]);       // quer: weg von der Straße
    if (st.shelter) {
      k.box(st.point, d, -1.6, 1.6, ...v(0.5, 1.9), g + 2.4, g + 2.52, '#4a4f57');           // Dach
      for (const u of [-1.5, 1.44]) for (const w of [0.6, 1.76]) k.box(st.point, d, u, u + 0.06, ...v(w, w + 0.06), g, g + 2.4, '#5b616a');
      k.box(st.point, d, -1.0, 1.0, ...v(1.35, 1.7), g + 0.45, g + 0.5, '#6b5b4b');           // Bank
      k.box(st.point, d, -1.44, 1.44, ...v(1.77, 1.8), g + 0.1, g + 2.35, '#b9d7e6', k.glass);
      k.box(st.point, d, -1.5, -1.47, ...v(0.66, 1.76), g + 0.1, g + 2.35, '#b9d7e6', k.glass);
      k.box(st.point, d, 1.47, 1.5, ...v(0.66, 1.76), g + 0.1, g + 2.35, '#b9d7e6', k.glass);
    }
    const u = st.shelter ? 2.1 : 0;
    k.box(st.point, d, u, u + 0.08, ...v(0.3, 0.38), g - SINK, g + 2.9, '#7a7f87');          // Mast
    k.box(st.point, d, u - 0.25, u + 0.33, ...v(0.3, 0.36), g + 2.35, g + 2.9, '#f2c230');   // Schild
  }
  // Am Hang in Stücken, sonst steckt ein langes Stück im Boden
  let spare = 12000;                       // Quader höchstens
  for (const w of walls) {
    const green = w.kind === 'hedge', fence = w.kind === 'fence', part = fence ? 2.5 : 8;
    const color = green ? TREE_GREEN[tint(w.line[0]) % TREE_GREEN.length] : w.height >= 4 ? '#a8957a' : '#9c9488';
    for (let i = 1; i < w.line.length; i += 1) {
      const a = w.line[i - 1], b = w.line[i], len = metersOf(a, b), dir = bearingOf(a, b), n = Math.ceil(len / part);
      if (len < 0.05) continue;
      const at = (q) => [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q];
      for (let j = 0; j < n && spare > 0; j += 1) {
        spare -= !fence ? 1 : w.wood ? 9 : 3;
        const p = at(j / n), l = len / n, g = Math.min(ground(p), ground(at((j + 1) / n)));
        if (!fence) { k.box(p, dir, 0, l, -w.width / 2, w.width / 2, g - SINK, g + w.height, color); continue; }
        // Zaun: Pfosten und zwei Riegel, aus Holz mit Latten davor
        const wood = w.wood ? '#8d6f4e' : '#7f868c';
        k.box(p, dir, -0.04, 0.04, -0.04, 0.04, g - SINK, g + w.height, wood);
        for (const up of [0.25, 0.85]) k.box(p, dir, 0, l, -0.015, 0.015, g + w.height * up - 0.035, g + w.height * up + 0.035, wood);
        if (w.wood) for (let u = 0.25; u < l - 0.1; u += 0.42) k.box(p, dir, u, u + 0.12, 0.015, 0.035, g + 0.08, g + w.height * 0.97, '#a08058');
      }
    }
  }
  for (const r of roofs) {
    const g = Math.min(...r.ring.slice(0, 4).map((p) => ground(p)));
    k.slab(r.ring, g + r.height - 0.25, g + r.height, '#6f747c');
    // Pfosten an den Ecken (höchstens acht)
    const n = r.ring.length - 1, step = Math.max(1, Math.ceil(n / 8));
    for (let i = 0; i < n; i += step) k.box(r.ring[i], 0, -0.06, 0.06, -0.06, 0.06, g - SINK, g + r.height - 0.2, '#7a7f87');
  }
  for (const t of trees) {
    // Krone: Durchmesser aus OSM, sonst 0,4 × Höhe (höchstens 6 m) – ab halber Höhe
    const g = ground(t.point), h = t.height, c = Math.min(t.crown || h * 0.4, 6) / 2;
    const tone = TREE_GREEN[tint(t.point) % TREE_GREEN.length];
    k.box(t.point, 0, -0.12, 0.12, -0.12, 0.12, g - SINK, g + h * 0.6, '#6b5440');
    k.blob(t.point, c * 1.15, g + h * 0.32, g + h, tone, (tint(t.point) % 7) / 7);
  }
  return k.done();
}
const TREE_GREEN = ['#4f7f3c', '#5c8a43', '#466f36', '#6a8f45'].map(hex);

/**
 * Alle Häuser → { data: Float32Array, next: Zwischenspeicher }. Ein Haus, das schon im Zwischenspeicher liegt
 * (gleiche Fläche, Bodenhöhe, Rang, Farbe), wird übernommen statt neu gerechnet.
 */
async function buildMesh(houses, origin, opts, cache = new Map(), pace = NO_PACE, street = null, official = null) {
  const unit = unitAt(opts.lat);
  const next = new Map();
  const parts = [];
  let total = 0;
  // Glas kommt ans Ende – es wird nach allem anderen halb durchsichtig gezeichnet
  const glass = [];
  let glassTotal = 0;
  if (street) {
    const m = streetMesh(street.things, street.ground, origin, unit, opts.darkMode);
    parts.push(m.solid); total += m.solid.length;
    glass.push(m.glass); glassTotal += m.glass.length;
  }
  if (official) for (const part of await official.mesh(origin, opts, cache, next, pace)) { parts.push(part); total += part.length; }
  for (const hs of houses) {
    if (pace.due()) await pace.rest();
    const key = `${hs.key}|${hs.ground.toFixed(2)}|${(hs.ref ?? hs.ground).toFixed(2)}|${hs.rank}|${hs.tint}|${hs.shop ?? ''}|${hs.colour ?? ''}|${hs.shape?.id ?? ''}`;
    const part = cache.get(key) ?? next.get(key) ?? houseMesh(hs, origin, undefined, opts);
    next.set(key, part);
    parts.push(part);
    total += part.length;
  }
  const data = new Float32Array(total + glassTotal);
  let o = 0;
  for (const p of [...parts, ...glass]) { data.set(p, o); o += p.length; }
  return { data, next, glass: glassTotal / 9 };
}

/* ── Steht ein Punkt in einem Haus? (Street View geht nicht hinein) ──────── */

/**
 * Grundrisse im Raster (Zellen von etwa 35 m) → (Punkt) → im Haus? Nur Häuser, die am Boden stehen und höher
 * als 2 m sind – Brückenteile, Dächer über Durchfahrten (render_min_height) und Mauern zählen nicht.
 */
function houseIndex(houses) {
  const CELL = 0.0005;
  const grid = new Map();
  for (const h of houses) {
    if (h.min > 0 || h.height < 2) continue;
    const b = ringBox(h.rings[0]);
    for (let x = Math.floor(b[0] / CELL); x <= Math.floor(b[2] / CELL); x += 1) {
      for (let y = Math.floor(b[1] / CELL); y <= Math.floor(b[3] / CELL); y += 1) {
        const c = x * 1e6 + y;
        const list = grid.get(c);
        if (list) list.push([b, h.rings]); else grid.set(c, [[b, h.rings]]);
      }
    }
  }
  return (p) => (grid.get(Math.floor(p[0] / CELL) * 1e6 + Math.floor(p[1] / CELL)) ?? [])
    .some(([b, rings]) => inBox(p, b) && inRing(p, rings[0]) && !rings.slice(1).some((hole) => inRing(p, hole)));
}

/** Oberkante der gezeichneten Häuser am Punkt [lon, lat] (m über NN), −Infinity ohne Haus: Karte und amtliche (`list`) */
function topIndex(houses, list = []) {
  const CELL = 0.0005, grid = new Map();
  const put = (b, top) => {
    for (let x = Math.floor(b[0] / CELL); x <= Math.floor(b[2] / CELL); x += 1) {
      for (let y = Math.floor(b[1] / CELL); y <= Math.floor(b[3] / CELL); y += 1) {
        const c = x * 1e6 + y;
        if (grid.has(c)) grid.get(c).push([b, top]); else grid.set(c, [[b, top]]);
      }
    }
  };
  for (const h of houses) {
    if (h.min > 0 || h.height < 2) continue;
    const top = (h.ref ?? h.ground) + h.height;
    put(ringBox(h.rings[0]), (p) => (inRing(p, h.rings[0]) && !h.rings.slice(1).some((hole) => inRing(p, hole)) ? top : -Infinity));
  }
  for (const x of list) put(x.box, (p) => roofAt(x.h, p) + (x.ref ?? 0));
  return (p) => {
    let top = -Infinity;
    for (const [b, f] of grid.get(Math.floor(p[0] / CELL) * 1e6 + Math.floor(p[1] / CELL)) ?? []) if (inBox(p, b)) top = Math.max(top, f(p));
    return top;
  };
}
/** Höhe des amtlichen Dachs über dem Boden am Punkt: das Dachdreieck darüber */
function roofAt(h, p) {
  const [x, y] = fromLngLat(p), t = h.tris;
  let top = -Infinity;
  for (let i = 0; i < h.kinds.length; i += 1) {
    if (h.kinds[i] !== ROOF) continue;
    const o = i * 9, x0 = t[o], y0 = t[o + 1], ax = t[o + 3] - x0, ay = t[o + 4] - y0, bx = t[o + 6] - x0, by = t[o + 7] - y0;
    const det = ax * by - bx * ay;
    if (Math.abs(det) < 1e-6) continue;
    const u = ((x - x0) * by - bx * (y - y0)) / det, v = (ax * (y - y0) - (x - x0) * ay) / det;
    if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
    top = Math.max(top, t[o + 2] + u * (t[o + 5] - t[o + 2]) + v * (t[o + 8] - t[o + 2]));
  }
  return top;
}

/**
 * Steht der Punkt [lon, lat] in einem Haus? Direkt an den Grundrissen der Kacheln – wenn MapLibre die Häuser zeichnet
 * (nativ), gibt es keinen eigenen Bau, aus dem man es wüsste. Nur bei Bedarf (Umsehen), nicht je Bild.
 */
function insideTiles(map, p) {
  const feats = map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' });
  return feats.some((f) => {
    if ((f.properties.render_min_height ?? 0) > 0 || f.properties.hide_3d) return false;
    const g = f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.some((rings) => inBox(p, ringBox(rings[0])) && inRing(p, rings[0]) && !rings.slice(1).some((hole) => inRing(p, hole)));
  });
}

/* ── Die Ebene ──────────────────────────────────────────────────────────── */

/**
 * Häuser zeichnen – in der normalen Karte MapLibre selbst („building-3d“, „building-roof“: ab 6.x steht jedes Haus
 * auf dem Gelände unter seiner eigenen Mitte, auch wenn die Kacheln viele zu einem Objekt zusammenfassen; die Wände
 * reichen in den Boden und das Gelände verdeckt sie; gebaut im Hintergrund statt im Hauptfaden). Diese Ebene zeichnet
 * dann nur Haltestellen. Selbst gezeichnet werden die Häuser auf dem Luftbild (Luftbild auf den Dächern) und in
 * Street View (Geschäfte im Erdgeschoss, Wartehäuschen, Bäume).
 * `official`: { allowed() } – nah dran die amtlichen Gebäude laden (map/official.js); was da ist, ersetzt die Häuser der Karte.
 * `darkMode()`: dunkles Design? → { setSat(an, Quellen der Satellitenkarte), rebuild, inside(Punkt) }
 */
export function mountBuildings(map, { darkMode = () => false, official = null } = {}) {
  let gl = null, prog = null, buf = null, texture = null;
  let count = 0, glassCount = 0, origin = null, hasTex = false;
  let loc = {};
  let ctl = null, timer = null;
  let tex = null;                         // Mercator-Bereich der Textur
  let tilesIn = 0;                        // so viele Luftbild-Kacheln liegen schon darin (Tests)
  let sat = false, flat = false, off = false, slow = false, sources = [];

  const lod2 = official ? officialBuildings({ allowed: official.allowed, onTile: () => schedule(true, 30) }) : null;
  const spot = () => focus?.point ?? map.getCenter().toArray();
  const lod2Tiles = () => (lod2 && (focus || (!flat && map.getZoom() >= OFFICIAL_ZOOM)) ? lod2.near(spot(), focus?.radius ?? OFFICIAL_R) : []);
  let lod2Count = 0;

  const layer = {
    id: ID, type: 'custom', renderingMode: '3d',
    onAdd(m, context) {
      gl = context;
      gl.getExtension('OES_standard_derivatives');
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, glsl(gl, src, type === gl.FRAGMENT_SHADER)); gl.compileShader(s); return s; };
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      loc = {
        pos: gl.getAttribLocation(prog, 'a_pos'), uv: gl.getAttribLocation(prog, 'a_uv'), color: gl.getAttribLocation(prog, 'a_color'),
        matrix: gl.getUniformLocation(prog, 'u_matrix'), tex: gl.getUniformLocation(prog, 'u_tex'), hasTex: gl.getUniformLocation(prog, 'u_hasTex'), alpha: gl.getUniformLocation(prog, 'u_alpha'),
        texOff: gl.getUniformLocation(prog, 'u_texOff'), texScale: gl.getUniformLocation(prog, 'u_texScale'),
      };
      buf = gl.createBuffer();
      texture = gl.createTexture();
      // Bis das Luftbild da ist ein Pixel – eine leere Textur meldet WebGL bei jedem Bild als Fehler
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([170, 170, 170, 255]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      schedule();
    },
    render(context, args) {
      if (!count || !origin || map.getZoom() < MIN_ZOOM) return;
      // Matrix · Verschiebung zum Ursprung – so bleiben die Ecken genau (Float32)
      const M = args.defaultProjectionData?.mainMatrix ?? args.modelViewProjectionMatrix;
      const m = Array.from(M);
      const [ox, oy] = [origin.x, origin.y];
      for (let r = 0; r < 4; r += 1) m[12 + r] += m[r] * ox + m[4 + r] * oy;
      gl.useProgram(prog);
      gl.uniformMatrix4fv(loc.matrix, false, new Float32Array(m));
      gl.uniform1f(loc.hasTex, sat && hasTex ? 1 : 0);
      // Lage des Luftbilds zum Ursprung – in doppelter Genauigkeit gerechnet, erst die Differenz geht an die Grafikkarte
      if (tex) {
        gl.uniform2f(loc.texOff, ox - tex.x0, oy - tex.y0);
        gl.uniform2f(loc.texScale, 1 / (tex.x1 - tex.x0), 1 / (tex.y1 - tex.y0));
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(loc.tex, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const stride = 9 * 4;
      gl.enableVertexAttribArray(loc.pos); gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(loc.uv); gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(loc.color); gl.vertexAttribPointer(loc.color, 4, gl.FLOAT, false, stride, 20);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.uniform1f(loc.alpha, 1);
      gl.drawArrays(gl.TRIANGLES, 0, count - glassCount);
      // Glas der Wartehäuschen zuletzt, halb durchsichtig – schreibt keine Tiefe, dahinter bleibt sichtbar
      if (glassCount) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniform1f(loc.alpha, 0.3);
        gl.drawArrays(gl.TRIANGLES, count - glassCount, glassCount);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      gl.disableVertexAttribArray(loc.pos); gl.disableVertexAttribArray(loc.uv); gl.disableVertexAttribArray(loc.color);
    },
    onRemove() {
      gl?.deleteBuffer(buf);
      gl?.deleteTexture(texture);
      gl?.deleteProgram(prog);
      gl = null; count = 0;
    },
  };

  function upload(data, at, glass = 0) {
    if (!gl) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    count = data.length / 9;
    glassCount = glass;
    origin = at;
    map.triggerRepaint();
  }

  /*
   * Häuser bauen – in Häppchen, die Karte läuft dabei weiter; bis sie fertig sind, bleiben die alten stehen.
   * Ein neuer Bau löst einen laufenden ab. Der Ursprung ist die Ecke eines festen Felds (etwa 40 km), so passen
   * die schon gerechneten Häuser beim nächsten Bau wieder – neu gerechnet wird nur, was neu ist.
   */
  let gen = 0;
  let cache = new Map(), cacheFor = '';
  let inside = () => false;               // Grundrisse vom letzten Bau
  let top = () => -Infinity;              // … und wie hoch die gezeichneten Häuser sind (nur Umsehen)
  let banded = () => false;               // … und wo über dem Erdgeschoss eine farbige Blende sitzt
  let focus = null;                       // Street View: { point, radius } – nur Häuser im Umkreis
  // Street View: Geschäfte (Erdgeschoss färben), Haltestellen, Mauern, Dächer auf Pfosten, Bäume
  const NONE = { shops: [], stops: [], walls: [], roofs: [], trees: [], shapes: [], key: '' };
  let things = NONE;
  let mapStops = 0;                       // 3D-Karte: so viele Haltestellen stehen (Tests)
  async function make(o) {
    const mine = ++gen;
    const pace = pacer(() => mine === gen && !!gl);
    const opts = { sat, darkMode: darkMode(), facade: !!focus && !sat, lat: spot()[1] };
    const zone = new maplibregl.MercatorCoordinate(Math.floor(o.x * 1024) / 1024, Math.floor(o.y * 1024) / 1024, 0);
    const look = `${zone.x}|${zone.y}|${opts.sat}|${opts.darkMode}|${opts.facade}`;
    if (look !== cacheFor) { cache = new Map(); cacheFor = look; }
    try {
      // 3D-Karte nah dran: Haltestellen aus den Kacheln wie in Street View (ohne Overpass)
      let stops = null;
      if (!focus && map.getZoom() >= STOP_ZOOM) {
        const c = map.getCenter().toArray();
        const { raw, shelters } = scanStops(map, c, STOP_R);
        stops = placeStops(map, raw, shelters, c, STOP_R).filter((x) => x.dir != null);
      }
      mapStops = stops?.length ?? 0;
      const shown = focus ? things.stops : stops ?? [];
      const tiles = lod2Tiles(), direct = wantNative(tiles.length);
      const houses = direct ? [] : await collectBuildings(map, pace, focus, focus ? things.shops : [], focus ? things.roofs : [],
        shown.filter((x) => x.shelter).map((x) => x.point), focus ? things.shapes : []);
      inside = direct ? (p) => insideTiles(map, p) : houseIndex(houses);
      const mix = tiles.length ? mixOfficial(tiles, houses, { map, near: focus, shops: focus ? things.shops : [] }) : null;
      const own = mix?.houses ?? houses;
      const signed = houseIndex(own.filter((h) => h.shop && h.height > SHOP_FLOOR + EAVE));
      banded = (p) => signed(p) || !!mix?.banded(p);
      const street = focus ? { things, ground: groundOf(map) }
        : stops?.length ? { things: { ...NONE, stops }, ground: groundOf(map) } : null;
      const { data, next, glass } = await buildMesh(own, zone, opts, cache, pace, street, mix);
      if (mine !== gen || look !== cacheFor) return;
      cache = next;
      top = focus ? topIndex(own, mix?.list) : () => -Infinity;
      upload(data, zone, glass);
      // Erst jetzt MapLibres Häuser aus- oder einblenden – so ist zwischendurch nichts leer
      lod2Count = tiles.length;
      native();
    } catch (e) {
      if (e !== STALE) throw e;
    }
  }

  let built = null;                       // wo und bei welchem Zoom zuletzt gebaut

  /**
   * Häuser neu bauen – nur, wenn sich Ort oder Zoom wirklich geändert haben (oder Kacheln nachkamen, das
   * Gelände wechselte: force). Drehen und Neigen ändern nichts.
   */
  async function rebuild({ force = false } = {}) {
    if (!gl || map.getZoom() < MIN_ZOOM || (flat && !focus)) { gen += 1; count = 0; built = null; map.triggerRepaint(); return; }
    const c = map.getCenter();
    const o = merc(c.lng, c.lat);
    const zoom = map.getZoom();
    const px = built ? Math.hypot(o.x - built.x, o.y - built.y) * 512 * 2 ** zoom : Infinity;
    // Street View: Umkreis 250 m – neu erst nach 100 m Weg
    const walked = built?.fp && focus ? Math.hypot((focus.point[0] - built.fp[0]) * 71000, (focus.point[1] - built.fp[1]) * 111320) : Infinity;
    const stopsSwitch = built && (zoom >= STOP_ZOOM) !== (built.zoom >= STOP_ZOOM);
    if (!force && built && !stopsSwitch && (focus ? walked < 100 : Math.abs(zoom - built.zoom) < 0.5 && px < 200)) return;
    built = { x: o.x, y: o.y, zoom, fp: focus ? [...focus.point] : null };
    if (lod2 && (focus || zoom >= OFFICIAL_ZOOM)) lod2.want(spot(), focus?.radius ?? OFFICIAL_R);
    await make(o);
    if (!sat) return;
    // Luftbild: fester Block aus 8×8 Kacheln um die Mitte
    const z = Math.min(18, Math.max(15, Math.round(zoom) + 1));
    const n = 2 ** z;
    const cx = Math.floor(o.x * n), cy = Math.floor(o.y * n);
    const half = MAX_TEX / TILE / 2;
    const x0 = cx - half + 1, x1 = cx + half, y0 = cy - half + 1, y1 = cy + half;
    const area = { x0: x0 / n, x1: (x1 + 1) / n, y0: y0 / n, y1: (y1 + 1) / n };
    // Die Mitte liegt noch gut im alten Block? Dann bleibt er
    const inner = (v, a, b) => v > a + (b - a) * 0.2 && v < b - (b - a) * 0.2;
    if (tex && hasTex && tex.z === z && inner(o.x, tex.x0, tex.x1) && inner(o.y, tex.y0, tex.y1)) return;
    ctl?.abort();
    ctl = new AbortController();
    const signal = ctl.signal;
    // Neuer Block: leer (durchsichtig – die Dächer zeigen ihre Farbe), dann Kachel für Kachel hinein. Die Häuser
    // bleiben stehen, nur das Bild auf den Dächern kommt nach
    const W = (x1 - x0 + 1) * TILE, H = (y1 - y0 + 1) * TILE;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    tex = { ...area, z };
    hasTex = true;
    tilesIn = 0;
    map.triggerRepaint();
    await paintTiles(sources, z, x0, x1, y0, y1, signal, (c, x, y) => {
      if (signal.aborted || !gl || !sat) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (x - x0) * TILE, (y - y0) * TILE, gl.RGBA, gl.UNSIGNED_BYTE, c);
      tilesIn += 1;
      map.triggerRepaint();
    });
  }
  const schedule = (force = false, wait = 250) => { clearTimeout(timer); timer = setTimeout(() => rebuild({ force }), wait); };
  map.on('moveend', () => schedule());
  /*
   * Kommen Kacheln nach, neu bauen – ohne dass man die Karte bewegen muss:
   *   Häuser (openmaptiles)  sobald diese Quelle ganz geladen ist – nicht erst, wenn auch Gelände, Relief und
   *                          Overlays fertig sind (das kostete am Handy Sekunden)
   *   Gelände (genauer)      wenn die Karte ruht (idle); Gelände an/aus: die Häuser stehen dann anders hoch
   */
  let houseTiles = false, dirty = false;
  map.on('sourcedata', (e) => {
    if (!e.tile) return;
    if (e.sourceId === 'openmaptiles') houseTiles = true;
    else if (e.sourceId?.startsWith('terrain')) dirty = true;
    if (houseTiles && map.isSourceLoaded('openmaptiles')) { houseTiles = false; dirty = false; schedule(true, 30); }
  });
  map.on('idle', () => { if (dirty || houseTiles) { dirty = false; houseTiles = false; schedule(true, 0); } });
  map.on('terrain', () => schedule(true));

  // MapLibres 3D-Häuser in der normalen Karte, sonst diese Ebene an ihrer Stelle (Routen bleiben darunter)
  const extrusions = () => map.getStyle().layers.filter((l) => l.type === 'fill-extrusion').map((l) => l.id);
  const first = extrusions()[0];
  let shownNative = null;
  // 3D-Häuser ganz aus: auf der Karte die flachen Grundrisse, die der Stil sonst nur weiter draußen zeigt, auf dem
  // Luftbild nichts
  const ground = map.getLayer('building');
  const groundZoom = ground ? [ground.minzoom, ground.maxzoom] : null;
  function footprints() {
    if (!ground) return;
    const on = flat && !focus;
    map.setLayerZoomRange('building', groundZoom[0], on ? 24 : groundZoom[1]);
    map.setLayoutProperty('building', 'visibility', on && sat ? 'none' : 'visible');
  }
  const wantNative = (tiles) => !sat && !focus && !flat && !tiles;
  function native() {
    const on = wantNative(lod2Count);
    if (on !== shownNative) {
      shownNative = on;
      for (const id of extrusions()) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    }
    return on;
  }
  native();
  map.addLayer(layer, first);
  function applyFlat() {
    if ((off || slow) === flat) return;
    flat = off || slow;
    footprints();
    native();
    built = null;
    schedule(true);
  }

  return {
    /** Luftbild auf den Dächern an/aus */
    setSat(value, satSources = sources) {
      const same = sources.map((s) => s.id).join() === satSources.map((s) => s.id).join();
      sources = satSources;
      if (value === sat && (same || !sat)) return;
      tex = null; hasTex = false;
      sat = value;
      if (!sat) ctl?.abort();
      footprints();
      native();
      built = null;
      schedule(true);
    },
    /** Häuser ganz aus (true) – nur in Street View stehen sie weiter */
    setFlat(value) { off = value; applyFlat(); },
    /** Schlechtes Netz: vorerst flach (map/slow-net.js) – die Wahl des Nutzers bleibt gemerkt */
    setSlow(value) { slow = value; applyFlat(); },
    /** Luftbild: { tiles: Kacheln schon auf den Dächern, houses: Ecken gezeichnet } (Tests) */
    satState: () => ({ tiles: tilesIn, houses: count, z: tex?.z ?? null }),
    /** Stehen 3D-Häuser auf der normalen Karte – von MapLibre oder von hier? (map/signals.js, map/poi-hide.js) */
    onMap: () => wantNative(0),
    /** So viele amtliche Kacheln stehen gerade (Tests, Hinweis im Umsehen) */
    officialCount: () => lod2Count,
    /** Design gewechselt: neu einfärben */
    rebuild: () => { built = null; schedule(true); },
    /** Steht der Punkt [lon, lat] in einem Haus? (aus dem letzten Bau) */
    inside: (p) => inside(p),
    /** Oberkante des gezeichneten Hauses am Punkt (m über NN), −Infinity ohne Haus – nur im Umsehen */
    top: (p) => top(p),
    /** Hat das Haus dort eine Blende für den Namen eines Geschäfts? */
    banded: (p) => banded(p),
    /** Street View: nur Häuser im Umkreis ({ point: [lon, lat], radius: m }), null: alle. Gilt ab dem nächsten Bau;
     *  der Punkt darf sich danach ändern (wird gelesen, nicht kopiert) */
    setFocus(f) { const was = !!focus; focus = f; if (!f) things = NONE; if (was !== !!f) { footprints(); built = null; schedule(true); } },
    /** Street View: Geschäfte ({ point, color } – ihr Haus bekommt ein farbiges Erdgeschoss) und Wartehäuschen
     *  ({ point, dir, away }) – neu gebaut nur, wenn sich etwas geändert hat */
    /** Was gerade steht: { stops, shelters, walls, roofs, trees } (Tests) */
    thingCount: () => ({ stops: things.stops.length, shelters: things.stops.filter((x) => x.shelter).length,
      walls: things.walls.length, roofs: things.roofs.length, trees: things.trees.length, shapes: things.shapes.length, mapStops }),
    /** Street View: Geschäfte ({ point, color }) und was aus Overpass kommt (`details`: { id, walls, roofs, trees })
     *  – neu gebaut nur, wenn sich etwas geändert hat */
    setStreetThings({ shops = [], stops = [], details = null } = {}) {
      const key = JSON.stringify([shops.map((x) => [x.point, x.color]), stops.map((x) => [x.point, Math.round(x.dir), x.away, !!x.shelter]), details?.id ?? '']);
      if (key === things.key) return;
      things = { shops, stops, walls: details?.walls ?? [], roofs: details?.roofs ?? [], trees: details?.trees ?? [], shapes: details?.shapes ?? [], key };
      if (focus) schedule(true);
    },
  };
}

/** Für Tests: Dachformen an einem Haus durchrechnen → Ecken (x, y, z relativ, …) */
export const roofTest = (hs, origin, unit) => houseMesh(hs, origin, unit, { sat: false, darkMode: false });
