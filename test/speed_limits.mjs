/** Tempolimit bei freier Fahrt (js/car/speed-limits.js): node test/speed_limits.mjs */
import { indexRoads, kmhOf, limitAt, speedLimits } from '../js/car/speed-limits.js';

let bad = 0;
const check = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad += 1; console.log(ok ? 'ok    ' : 'FALSCH', name, ok ? '' : `${JSON.stringify(got)} statt ${JSON.stringify(want)}`); };
check('Werte', ['50', '30 mph', 'none', 'walk', 'DE:urban', 'DE:rural', 'DE:zone:30', 'signals', undefined].map(kmhOf), [50, 48, null, 7, 50, 100, 30, null, null]);

const way = (tags, ...pts) => ({ type: 'way', tags, geometry: pts.map(([lon, lat]) => ({ lon, lat })) });
const roads = [
  way({ highway: 'primary', name: 'Hauptstraße', maxspeed: '50' }, [9.90, 51.53], [9.94, 51.53]),
  way({ highway: 'residential', name: 'Querweg', maxspeed: '30' }, [9.92, 51.52], [9.92, 51.54]),
  way({ highway: 'secondary', name: 'Berg', 'maxspeed:forward': '70', 'maxspeed:backward': '50' }, [9.90, 51.535], [9.94, 51.535]),
  way({ highway: 'motorway', ref: 'A 7', maxspeed: '120' }, [9.90, 51.545], [9.94, 51.545]),
  way({ highway: 'motorway', ref: 'A 7' }, [9.94, 51.5452], [9.90, 51.5452]),
  way({ highway: 'residential', name: 'Ohne' }, [9.90, 51.5254], [9.94, 51.5254]),
];
const cells = indexRoads(roads);
check('Hauptstraße nach Osten', limitAt(cells, [9.91, 51.53005], 90), 50);
check('an der Kreuzung zählt die Fahrtrichtung', [limitAt(cells, [9.92, 51.53], 90), limitAt(cells, [9.92, 51.53], 0)], [50, 30]);
check('je Richtung verschieden', [limitAt(cells, [9.91, 51.535], 90), limitAt(cells, [9.91, 51.535], 270)], [70, 50]);
check('Autobahn: die eigene Fahrbahn', [limitAt(cells, [9.91, 51.5451], 90), limitAt(cells, [9.91, 51.5451], 270)], [120, null]);
check('Straße ohne Angabe: nichts, nicht das der nächsten', limitAt(cells, [9.91, 51.5254], 90), null);
check('weit weg: nichts', limitAt(cells, [9.91, 51.5275], 90), null);

// Eine Stunde mit 100 km/h nach Osten, ein Standort je Sekunde
let time = 0;
const asked = [];
const limit = speedLimits(async (q) => { asked.push(q); return roads; }, { now: () => time });
for (let i = 0; i < 3600; i += 1) { limit([9.9 + (i * 27.8) / (111320 * Math.cos(51.53 * Math.PI / 180)), 51.53], { heading: 90, mps: 27.8 }); time += 1000; await null; await null; await null; }
check('100 km: jedes Feld einmal', [asked.length === new Set(asked).size, asked.length < 35], [true, true]);
console.log(`       ${asked.length} Abfragen in einer Stunde`);
const still = [];
const parked = speedLimits(async (q) => { still.push(q); return []; });
for (let i = 0; i < 100; i += 1) { parked([9.9, 51.53], { mps: 0 }); await null; }
check('im Stand keine Abfrage', still.length, 0);
process.exit(bad ? 1 : 0);
