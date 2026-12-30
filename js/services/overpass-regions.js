/**
 * Overpass bei dresel.systems: je Erdteil eine eigene Datenbank (Geofabrik-Auszüge). Außerhalb ihres Gebiets antwortet
 * sie nicht mit einem Fehler, sondern leer. Darum fragt WMap sie nur, wenn alle Orte der Abfrage sicher darin liegen: Die
 * Rechtecke sind mit Absicht enger als das Gebiet. Was dazwischen liegt (Kanaren, Grenze Europa–Asien in Russland,
 * Kleinstaaten am Rand) und Abfragen ohne Ort (nach Nummer) gehen an die weltweiten Server.
 */
const BASE = 'https://ovp.dresel.systems/';
/** Pfad → [[West, Süd, Ost, Nord], …] */
const REGIONS = {
  api: [[-11, 43.5, 30, 71.5], [-24.7, 63.2, -13.4, 66.6], [-9.6, 37.3, 4.5, 43.5], [-9, 36.05, -1.7, 37.3], [7, 37.6, 26, 43.5], [12.1, 36.4, 15.8, 37.6],
    [26, 37.6, 41, 43.5], [19.5, 34.7, 28.5, 37.6]],
  'api-na': [[-167, 49, -52, 71], [-125, 28, -66.8, 49], [-83, 25, -80, 28], [-117, 18.5, -92.5, 28], [-161, 18.5, -154.5, 22.5]],
  'api-ca': [[-92, 8.4, -82.9, 17.7]],
  'api-sa': [[-81.4, -56, -34, 1.9], [-78, 1.9, -60.5, 7]],
  'api-as': [[62, 6, 141, 49], [141, 35, 146, 45.2], [95, -10, 140.9, 6], [46, 16, 62, 38], [35.2, 28, 46, 37]],
  'api-af': [[-17.4, -35, 33.5, 34.4], [33.5, -35, 43, 11.5], [43, -26, 50.6, -14], [43, -10, 51.5, 11.5]],
  'api-oc': [[112, -44.5, 154, -10.8], [166, -47.5, 179, -34]],
};

/** Alle Orte einer Abfrage: Rechteck (Süd, West, Nord, Ost), around:Radius,Breite,Länge,…, poly:"Breite Länge …" → [[lon, lat]] */
export function placesIn(query) {
  const out = [];
  const pairs = (list) => { for (let i = 0; i + 1 < list.length; i += 2) out.push([Number(list[i + 1]), Number(list[i])]); };
  for (const m of query.matchAll(/\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/g)) pairs(m.slice(1));
  for (const m of query.matchAll(/around:[\d.]+,([-\d.,]+)/g)) pairs(m[1].split(','));
  for (const m of query.matchAll(/poly:"([-\d. ]+)"/g)) pairs(m[1].trim().split(/\s+/));
  return out;
}

/** Adresse der zuständigen Datenbank oder null */
export function regionServer(query) {
  const places = placesIn(query);
  if (!places.length) return null;
  const path = Object.keys(REGIONS).find((k) => places.every(([x, y]) => REGIONS[k].some(([w, s, e, n]) => x >= w && x <= e && y >= s && y <= n)));
  return path ? `${BASE}${path}/interpreter` : null;
}
