/**
 * Zentrale Endpunkte und Profile.
 *
 * Alle öffentlichen Server sind kostenlos, aber ohne Garantie – beim Umzug auf
 * eigene Server ändert sich nur diese Datei.
 */
import { t } from './i18n.js';

export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
// Mapterhorn-Höhenkacheln (Terrarium, 512 px) – in Deutschland bis Zoom 16
export const TERRAIN_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';

/*
 * Amtliche 3D-Gebäude in Deutschland (map/official.js, basemap.de 3D). Die Lizenz der Beta (Stand 12/2026) erlaubt das
 * Einbinden in öffentliche Anwendungen „zu Testzwecken“ und Speichern nur zur Laufzeit. `false` schaltet sie überall ab.
 */
export const officialOn = true;
export const OFFICIAL_CREDIT = `© GeoBasis-DE / BKG ${new Date().getFullYear()}`;

/*
 * Bei Listen wechselt services/servers.js selbst zwischen den Servern: weiteren Server einfach dazuschreiben (dieselbe
 * Schnittstelle, Abruf aus dem Browser erlaubt). „wmap:<dienst>“ geht über den WMap-Server (bEnd/proxy.php, dort stehen
 * dessen Server und ggf. der Schlüssel).
 */
export const API = {
  // Photon (komoot): tippfehlertolerante Suche über OSM-Daten; fällt komoot aus, über den WMap-Server zu weiteren
  // Photon-Servern (bEnd/proxy.php – die erlauben den Abruf aus dem Browser nicht)
  photon: ['https://photon.komoot.io', 'wmap:photon'],
  // Valhalla (FOSSGIS): nur für die Entwicklung gedacht
  valhalla: ['https://valhalla1.openstreetmap.de'],
  // EFA (NVBW): Abfahrten und Verbindungen
  efa: ['https://www.efa-bw.de/nvbw/'],
  // RMV (HAFAS) und TRIAS der EFA-BW: brauchen einen Schlüssel, darum nur über den WMap-Server (bEnd/proxy.php)
  rmv: ['wmap:rmv'],
  trias: ['wmap:trias'],
  // Transitous (MOTIS): Fahrpläne weltweit, ehrenamtlich betrieben – Nutzungsregeln: https://transitous.org/api/
  motis: ['https://api.transitous.org'],
  // Open Charge Map: Ladesäulen weltweit – braucht einen (kostenlosen) Schlüssel, darum nur über den WMap-Server
  ocm: ['wmap:ocm'],
  // Spritpreise in Frankreich, Österreich und Slowenien: offen, ohne Schlüssel; über den WMap-Server, falls der Browser nicht darf
  fuel_fr: ['https://data.economie.gouv.fr', 'wmap:fuel_fr'],
  fuel_at: ['https://api.e-control.at', 'wmap:fuel_at'],
  fuel_si: ['wmap:fuel_si'],
  // OSM-API: einzelne Objekte nach Klick – Tags und Umriss in ~0,1 s
  osm: 'https://api.openstreetmap.org/api/0.6',
  // Wikipedia/Wikidata/Commons: Bilder und Kurzbeschreibung zu Orten
  wikidata: 'https://www.wikidata.org/wiki/Special:EntityData',
  commons: 'https://commons.wikimedia.org/wiki/Special:FilePath',
  // Tankerkönig (Markttransparenzstelle): Spritpreise, braucht einen
  // kostenlosen Schlüssel – https://creativecommons.tankerkoenig.de
  tankerkoenig: 'https://creativecommons.tankerkoenig.de/json/list.php',
  // Autobahn GmbH: Sperrungen, Baustellen, Meldungen auf Autobahnen
  autobahn: 'https://verkehr.autobahn.de/o/autobahn',
  // Overpass: Kategorien, POIs entlang der Route, Geometrien zum Hervorheben
  // `first`: teilen sich die Anfragen; `then` der Reihe nach, wenn die ausgelastet sind oder nicht antworten.
  // overpass-api.de (FOSSGIS) zuletzt: Dort gelten 10 Anfragen je Minute für alle Nutzer von WMap zusammen.
  // `region`: services/overpass-regions.js sucht die Datenbank des Erdteils
  overpass: {
    first: ['https://overpass.private.coffee/api/interpreter', 'region'],
    then: ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter'],
  },
};

/**
 * Fortbewegungsarten.
 *
 * `costing`  Valhalla-Kostenmodell, `options` dessen Einstellungen
 * `radius`   Suchkorridor für POIs entlang der Route in Metern
 * `announce` Entfernungen für die Sprachansage: früh und kurz vorher
 * `mark`     kleines Zeichen am Symbol, damit sich die Räder unterscheiden (.msr[data-mark], css/app/sheet.css)
 * `tour`     im Tourenplaner wählbar; `nav` in der Routenplanung
 */
export const PROFILES = {
  foot: {
    label: t('common.profiles.foot'), icon: 'directions_walk', costing: 'pedestrian', nav: true,
    radius: 150, announce: { far: 80, near: 15 },
  },
  bike: {
    label: t('common.profiles.bike'), icon: 'directions_bike', costing: 'bicycle', nav: true,
    options: { bicycle_type: 'Hybrid' },
    radius: 250, announce: { far: 200, near: 30 },
  },
  car: {
    label: t('common.profiles.car'), icon: 'directions_car', costing: 'auto', nav: true,
    radius: 400, announce: { far: 500, near: 60 },
  },
  /* Bus & Bahn: Verbindungen nach Fahrplan (services/timetable: EFA, RMV, TRIAS), keine Navigation */
  transit: {
    label: t('common.profiles.transit'), icon: 'directions_transit', nav: true, transit: true,
    radius: 150, announce: { far: 80, near: 15 },
  },

  /* Nur im Tourenplaner: welche Wege genommen werden, steuern die Optionen */
  hike: {
    label: t('common.profiles.hike'), icon: 'hiking', costing: 'pedestrian', tour: true,
    // Wanderwege bis T3 (alpin), Feldwege und Pfade gern, Straßen eher nicht
    options: { max_hiking_difficulty: 3, use_tracks: 1, walkway_factor: 0.9, use_living_streets: 0.6, service_factor: 1.2 },
    radius: 150, announce: { far: 80, near: 15 }, hikeTime: true,
  },
  walk: {
    label: t('common.profiles.walk'), icon: 'directions_walk', costing: 'pedestrian', tour: true,
    options: { max_hiking_difficulty: 1, use_tracks: 0.5 },
    radius: 150, announce: { far: 80, near: 15 }, hikeTime: true,
  },
  road: {
    label: t('common.profiles.road'), icon: 'directions_bike', costing: 'bicycle', tour: true,
    // nur Asphalt, Straßen sind in Ordnung
    options: { bicycle_type: 'Road', avoid_bad_surfaces: 1, use_roads: 0.6, use_hills: 0.5 },
    radius: 250, announce: { far: 200, near: 30 },
  },
  tour: {
    label: t('common.profiles.tour'), icon: 'pedal_bike', costing: 'bicycle', tour: true,
    options: { bicycle_type: 'Hybrid', avoid_bad_surfaces: 0.4, use_roads: 0.3 },
    radius: 250, announce: { far: 200, near: 30 },
  },
  gravel: {
    label: t('common.profiles.gravel'), icon: 'pedal_bike', mark: 'grain', costing: 'bicycle', tour: true,
    // Schotter und Feldwege willkommen, große Straßen meiden
    options: { bicycle_type: 'Cross', avoid_bad_surfaces: 0.1, use_roads: 0.15 },
    radius: 250, announce: { far: 200, near: 30 },
  },
  mtb: {
    label: t('common.profiles.mtb'), icon: 'directions_bike', mark: 'landscape', costing: 'bicycle', tour: true,
    options: { bicycle_type: 'Mountain', avoid_bad_surfaces: 0, use_roads: 0.1, use_hills: 1 },
    radius: 250, announce: { far: 200, near: 30 },
  },
  drive: {
    label: t('common.profiles.drive'), icon: 'directions_car', costing: 'auto', tour: true,
    radius: 400, announce: { far: 500, near: 60 },
  },
};

/**
 * Tankerkönig-Schlüssel. Leer lassen, dann gibt es keine Preise – oder im
 * Menü „Spritpreise“ im Browser hinterlegen (bleibt nur dort gespeichert).
 */
export const TANKERKOENIG_KEY = '';

/** Höchstens so viele Routen werden zur Auswahl gestellt. */
export const MAX_ROUTES = 5;

/** Steht im Changeset (created_by) – bei neuen Versionen mitziehen. */
export const APP_VERSION = '3.4.0';

// Öffentliche Adresse der Web-App (eigene Datei: der Service Worker braucht sie auch und kann diese hier nicht laden)
export { PUBLIC_URL } from './public-url.js';

/**
 * OpenStreetMap-Konto zum Hochladen der Antworten (OAuth 2.0 mit PKCE, ohne
 * Geheimnis). Die App muss einmal registriert werden:
 * openstreetmap.org → Einstellungen → OAuth 2-Anwendungen → neu,
 *   Weiterleitungs-URL: <App-Adresse>/oauth.html
 *   „Vertrauliche Anwendung“: aus
 *   Berechtigungen: Benutzereinstellungen lesen, Karte bearbeiten, Hinweise bearbeiten
 * Die Client-ID kommt hierher – oder in den Einstellungen im Browser.
 * `dev` ist der Testserver: dort darf man ausprobieren, ohne echte Daten zu ändern.
 */
export const OSM_AUTH = {
  live: {
    label: 'OpenStreetMap',
    web: 'https://www.openstreetmap.org',
    api: 'https://api.openstreetmap.org/api/0.6',
    clientId: 'jv-baCEuub6hnMq3q9FlzYyaAuZI0Vqj_3kY3QkDDfQ',
  },
  dev: {
    label: t('common.osm_test_server'),
    web: 'https://master.apis.dev.openstreetmap.org',
    api: 'https://master.apis.dev.openstreetmap.org/api/0.6',
    clientId: '',
  },
};

/**
 * Meldungen unterwegs (Stau, Unfall, Baustelle …) für alle sichtbar machen:
 * eine Supabase-Tabelle, anonym beschreibbar – Aufbau in tools/reports.sql.
 * Leer: Meldungen bleiben auf dem Gerät.
 */
export const REPORTS = {
  url: '',     // z. B. https://xyzcompany.supabase.co
  key: '',     // der öffentliche „anon“-Schlüssel
};
