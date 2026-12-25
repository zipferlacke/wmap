<?php
/**
 * Straßensperrungen und Baustellen aus offenen Daten der Straßenverwaltungen – gesammelt, vereinheitlicht und nur für den
 * gefragten Ausschnitt. Der Browser kann die Dienste nicht selbst fragen (kein CORS, ganze Länder als XML bis 23 MB).
 *   GET  roads.php?bbox=west,süd,ost,nord             → { items: [ … ], sources: { id: [Name, Adresse] }, pending: [ … ] }
 *   POST roads.php   { "line": [[lon, lat], … ] }     → dasselbe für alles bis 300 m an der Strecke
 *   GET  roads.php?status                              → je Quelle Anzahl, Alter und letzter Fehler
 *
 * Eintrag: { id, src, kind: closure|roadworks|warning, title, text, road, from, to (Sekunden), periods: [[von, bis], …],
 *            lines: [[[lon, lat], …], …] | area: [[[lon, lat], …], …], point: [lon, lat], oneway, soft }
 *   periods  gilt nur in diesen Zeiten (Nachtsperrung); ohne: durchgehend von `from` bis `to`
 *   oneway   die Linie zeigt die gesperrte Fahrtrichtung
 *   soft     vielleicht doch frei (Dauergenehmigung, „nur Anlieger“, unverbindlich) – anzeigen, nicht umfahren
 *
 *   Vorrat   je Quelle data/roads/<id>.json, höchstens `ttl` Sekunden alt. Ist etwas älter, kommt sofort die alte Fassung und
 *            die neue wird nach der Antwort geholt (ein Prozess je Quelle, flock); fehlt sie ganz, steht die Quelle in
 *            `pending` – die App fragt nach ein paar Sekunden noch einmal. Kein Cronjob nötig.
 *   Ausfall  der alte Vorrat gilt einen Tag weiter; nach einem Fehler 10 Minuten Pause
 *   Neue Quelle: Eintrag in ROADS und, wenn das Format neu ist, eine Funktion read_…($datei) → Einträge.
 *
 * Nur Quellen mit offener Lizenz und ohne Anmeldung. Autobahnen fragt die App selbst (js/services/traffic.js).
 */
require_once(__DIR__."/config.php");

const ROADS_WFS_SH = "https://dienste.gdi-sh.de/WFS_SH_Baustelleninformationen?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=GEOJSON&SRSNAME=EPSG:4326&TYPENAMES=Baustelleninformationen:";
const ROADS = [
    'de-bw' => ['name' => 'Straßenbauverwaltung Baden-Württemberg / MobiData BW (dl-de/by-2-0)', 'home' => 'https://mobidata-bw.de/dataset/baustelleninformationen-baden-wurttemberg',
        'url' => 'https://api.mobidata-bw.de/datasets/traffic/roadworks/roadworks_svzbw.datex2.xml', 'box' => [7.4, 47.4, 10.6, 49.9], 'read' => 'datex', 'ttl' => 1800],
    'de-sh' => ['name' => 'LBV.SH, Geokompetenz/LVermGeo SH (CC BY 4.0)', 'home' => 'https://dienste.gdi-sh.de', 'url' => ROADS_WFS_SH.'Baustellen_SH', 'box' => [7.8, 53.3, 11.4, 55.1], 'read' => 'north', 'ttl' => 1800],
    'de-ni' => ['name' => 'LBV.SH, Geokompetenz/LVermGeo SH (CC BY 4.0)', 'home' => 'https://dienste.gdi-sh.de', 'url' => ROADS_WFS_SH.'Baustellen_Niedersachsen', 'box' => [6.5, 51.2, 11.7, 54.0], 'read' => 'north', 'ttl' => 1800],
    'de-mv' => ['name' => 'LBV.SH, Geokompetenz/LVermGeo SH (CC BY 4.0)', 'home' => 'https://dienste.gdi-sh.de', 'url' => ROADS_WFS_SH.'Baustellen_MV', 'box' => [10.5, 53.0, 14.5, 54.7], 'read' => 'north', 'ttl' => 3600],
    'de-hh' => ['name' => 'LBV.SH, Geokompetenz/LVermGeo SH (CC BY 4.0)', 'home' => 'https://dienste.gdi-sh.de', 'url' => ROADS_WFS_SH.'Baustellen_FHH', 'box' => [9.7, 53.3, 10.4, 53.8], 'read' => 'north', 'ttl' => 1800],
    'de-be' => ['name' => 'Verkehrsinformationszentrale Berlin (dl-de/by-2-0)', 'home' => 'https://viz.berlin.de',
        'url' => 'https://api.viz.berlin.de/daten/baustellen_sperrungen_viz.json', 'box' => [13.0, 52.3, 13.8, 52.7], 'read' => 'berlin', 'ttl' => 900],
    'de-bb' => ['name' => 'Landesbetrieb Straßenwesen Brandenburg (dl-de/by-2-0)', 'home' => 'https://www.ls.brandenburg.de',
        'url' => 'https://isk.geobasis-bb.de/ows/baustelleninfo_wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=app:baustelleninfo&OUTPUTFORMAT=application/geo%2Bjson&SRSNAME=EPSG:4326',
        'box' => [11.2, 51.3, 14.8, 53.6], 'read' => 'brandenburg', 'ttl' => 3600],
    'de-sn' => ['name' => 'Baustelleninformationssystem Sachsen (CC BY 4.0)', 'home' => 'https://www.baustellen.sachsen.de',
        'url' => 'https://www.list.smwa.sachsen.de/gdi/download/baustelleninfo/Baustelleninfo_Sachsen_geojson.zip', 'box' => [11.8, 50.1, 15.1, 51.7], 'read' => 'sachsen', 'ttl' => 3600],
    // Laut Dienst nur für nicht kommerzielle Nutzung
    'de-st' => ['name' => 'Sperrinfo Sachsen-Anhalt, Ministerium für Infrastruktur und Digitales', 'home' => 'https://sperrinfo.sachsen-anhalt.de',
        'url' => 'https://service.ifak.eu/sperrinfo/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=ms:roadworks&OUTPUTFORMAT=geojson&SRSNAME=EPSG:4326', 'box' => [10.5, 50.9, 13.2, 53.1], 'read' => 'anhalt', 'ttl' => 3600],
    'de-muc' => ['name' => 'Landeshauptstadt München (dl-de/by-2-0)', 'home' => 'https://opendata.muenchen.de',
        'url' => 'https://geoportal.muenchen.de/geoserver/mor_wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=mor_wfs:baustellen_opendata&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&CQL_FILTER=art%3D%27Bauma%C3%9Fnahme%27%20AND%20betroffene_bereiche%20LIKE%20%27%25Fahrbahn%25%27',
        'box' => [11.35, 48.05, 11.75, 48.26], 'read' => 'muenchen', 'ttl' => 3600],
    'de-k' => ['name' => 'Stadt Köln (dl-de/zero-2-0)', 'home' => 'https://www.stadt-koeln.de/leben-in-koeln/verkehr/verkehrskalender/',
        'url' => 'https://geoportal.stadt-koeln.de/arcgis/rest/services/verkehr/verkehrskalender/MapServer/0/query?where=anzeige%3D1&outFields=*&f=geojson', 'box' => [6.75, 50.8, 7.2, 51.1], 'read' => 'koeln', 'ttl' => 1800],
    'nl' => ['name' => 'NDW, Niederlande', 'home' => 'https://opendata.ndw.nu', 'url' => 'https://opendata.ndw.nu/tijdelijke_verkeersmaatregelen_afsluitingen.xml.gz', 'box' => [3.3, 50.7, 7.3, 53.6], 'read' => 'datex', 'ttl' => 900],
    'be-vlg' => ['name' => 'Digitaal Vlaanderen – GIPOD', 'home' => 'https://www.vlaanderen.be/digitaal-vlaanderen/onze-oplossingen/gipod', 'url' => 'gipod', 'box' => [2.5, 50.65, 5.95, 51.55], 'read' => 'gipod', 'ttl' => 3600],
    'lu' => ['name' => 'CITA Luxemburg (CC0)', 'home' => 'https://cita.lu', 'url' => 'https://cita.lu/info_trafic/datex/situationrecord36', 'box' => [5.7, 49.4, 6.6, 50.2], 'read' => 'datex', 'ttl' => 600],
    'fr' => ['name' => 'Bison Futé, DIR (Licence Ouverte 2.0)', 'home' => 'https://www.bison-fute.gouv.fr', 'url' => 'https://tipi.bison-fute.gouv.fr/bison-fute-ouvert/publicationsDIR/Evenementiel-DIR/grt/RRN/content.xml',
        'box' => [-5.2, 42.3, 8.3, 51.1], 'read' => 'datex', 'ttl' => 1800],
    'fi' => ['name' => 'Fintraffic / digitraffic.fi (CC BY 4.0)', 'home' => 'https://www.digitraffic.fi', 'url' => 'https://tie.digitraffic.fi/api/traffic-message/v1/messages?situationType=TRAFFIC_ANNOUNCEMENT&situationType=ROAD_WORK',
        'box' => [19.0, 59.7, 31.6, 70.1], 'read' => 'digitraffic', 'ttl' => 900],
    'lt' => ['name' => 'Via Lietuva, eismoinfo.lt (CC BY 4.0)', 'home' => 'https://eismoinfo.lt', 'url' => 'https://restrictions.eismoinfo.lt/', 'box' => [20.9, 53.8, 26.9, 56.5], 'read' => 'eismoinfo', 'ttl' => 3600],
];
const ROADS_DIR = __DIR__."/data/roads";
const ROADS_AHEAD = 14 * 86400;       // so weit im Voraus Geplantes
const ROADS_KEEP = 86400;             // so lange gilt ein alter Vorrat, wenn die Quelle ausfällt
const ROADS_PAUSE = 600;
const ROADS_MAX = 1500;               // Einträge je Antwort

/* ── Hilfen ─────────────────────────────────────────────────────────────── */

const ROADS_TZ = 'Europe/Berlin';
/** Zeitangabe → Sekunden oder null; ohne Zeitzone gilt $tz. Nur ein Datum: Beginn bzw. mit $end Ende des Tages */
function road_time($s, $end = false, $tz = ROADS_TZ){
    $s = trim((string)$s);
    if ($s === "") return null;
    if (preg_match('/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,?\s*(?:um\s*)?(\d{1,2}):(\d{2}))?/u', $s, $m)) {
        $s = sprintf("%04d-%02d-%02d", $m[3], $m[2], $m[1]).(isset($m[4]) ? sprintf(" %02d:%02d", $m[4], $m[5]) : "");
    }
    $s = preg_replace('/(\d{4}-\d{2}-\d{2}),\s*/', '$1 ', $s);
    try { $d = new DateTimeImmutable($s, new DateTimeZone($tz)); } catch (Exception $e) { return null; }
    $t = $d->getTimestamp();
    if ($end && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s)) $t = $d->modify("+1 day")->getTimestamp();
    return $t;
}
/** „12.10.2026 09:27 Uhr bis 29.10.2026 …“ → [von, bis] */
function road_span($s){
    preg_match_all('/\d{1,2}\.\d{1,2}\.\d{4}(?:,?\s*(?:um\s*)?\d{1,2}:\d{2})?/u', (string)$s, $m);
    if (!$m[0]) return [null, null];
    if (count($m[0]) === 1) return preg_match('/bis\s*(ca\.\s*)?\d{1,2}\.\d/u', $s) ? [null, road_time($m[0][0], true)] : [road_time($m[0][0]), null];
    return [road_time($m[0][0]), road_time($m[0][1], true)];
}
const ROADS_EMPTY = ["", "-", ".", "none", "null", "keine", "entfällt", "nicht erforderlich", "keine verkehrseinschränkung"];
function road_text(...$parts){
    $out = [];
    foreach ($parts as $p) {
        $p = trim(preg_replace("/[ \t]*\n\\s*/u", "\n", (string)$p));
        if (!in_array(mb_strtolower($p), ROADS_EMPTY, true) && !in_array($p, $out, true)) $out[] = $p;
    }
    return implode("\n", $out);
}
/** „B 76“, „L 02“ → „B76“, „L2“ */
function road_no($s){ return preg_match('/\b([ABLKS])\s?0*(\d{1,4}[a-z]?)\b/u', (string)$s, $m) ? $m[1].$m[2] : ""; }

/** GeoJSON-Geometrie → [Linien, Flächen, Punkt] */
function road_geo($g){
    $lines = []; $areas = []; $point = null;
    if (!is_array($g)) return [$lines, $areas, $point];
    $c = $g["coordinates"] ?? [];
    switch ($g["type"] ?? "") {
        case "Point": $point = array_slice($c, 0, 2); break;
        case "MultiPoint": $point = array_slice($c[0] ?? [], 0, 2); break;
        case "LineString": $lines[] = $c; break;
        case "MultiLineString": $lines = $c; break;
        case "Polygon": $areas[] = $c[0] ?? []; break;
        case "MultiPolygon": foreach ($c as $p) $areas[] = $p[0] ?? []; break;
        case "GeometryCollection":
            foreach ($g["geometries"] ?? [] as $x) { [$l, $a, $p] = road_geo($x); array_push($lines, ...$l); array_push($areas, ...$a); $point ??= $p; }
    }
    return [$lines, $areas, $point];
}
/** Linie auf 5 Nachkommastellen, ohne Punkte näher als etwa 5 m; null, wenn nichts bleibt */
function road_line($line){
    $out = []; $last = null;
    $n = count($line);
    foreach (array_values($line) as $i => $p) {
        if (!is_numeric($p[0] ?? null) || !is_numeric($p[1] ?? null) || abs($p[1]) > 90 || abs($p[0]) > 180) continue;
        $q = [round((float)$p[0], 5), round((float)$p[1], 5)];
        if ($last && $i < $n - 1 && abs($q[0] - $last[0]) < 0.00006 && abs($q[1] - $last[1]) < 0.00004) continue;
        if ($q !== $last) $out[] = $last = $q;
    }
    return count($out) > 1 ? $out : null;
}
/** Eintrag fertig machen: Geometrie kürzen, Ausschnitt dazu, Abgelaufenes und zu weit Entferntes weg → Eintrag | null */
function road_item($e, $now){
    $from = $e["from"] ?? null; $to = $e["to"] ?? null;
    if ($from && $to && $to <= $from) $to = null;
    if (($to && $to < $now) || ($from && $from > $now + ROADS_AHEAD)) return null;
    $periods = array_values(array_filter($e["periods"] ?? [], fn($p) => $p[1] > $now && $p[0] < $now + ROADS_AHEAD));
    if (!empty($e["periods"]) && !$periods) return null;
    $lines = array_values(array_filter(array_map('road_line', $e["lines"] ?? [])));
    $area = array_values(array_filter(array_map('road_line', $e["area"] ?? [])));
    $all = array_merge(...($lines ?: [[]]), ...($area ?: [[]]));
    $point = $e["point"] ?? null;
    if ($lines) { $l = $lines[0]; $point = $l[intdiv(count($l), 2)]; }
    elseif ($area) $point = [round(array_sum(array_column($all, 0)) / count($all), 5), round(array_sum(array_column($all, 1)) / count($all), 5)];
    if (!$point || !is_numeric($point[0] ?? null) || !is_numeric($point[1] ?? null) || (abs($point[0]) < 0.001 && abs($point[1]) < 0.001)) return null;
    $point = [round((float)$point[0], 5), round((float)$point[1], 5)];
    $all[] = $point;
    $xs = array_column($all, 0); $ys = array_column($all, 1);
    $title = mb_substr(preg_replace('/\s+/u', ' ', (string)($e["title"] ?? "")), 0, 140);
    return array_filter([
        "id" => (string)$e["id"], "kind" => $e["kind"], "title" => $title, "text" => mb_substr((string)($e["text"] ?? ""), 0, 900), "road" => (string)($e["road"] ?? ""),
        "from" => $from, "to" => $to, "periods" => array_slice($periods, 0, 20), "lines" => $lines, "area" => $lines ? [] : $area, "point" => $point,
        "oneway" => !empty($e["oneway"]), "soft" => !empty($e["soft"]), "box" => [min($xs), min($ys), max($xs), max($ys)],
    ], fn($v) => $v !== null && $v !== "" && $v !== [] && $v !== false);
}
function road_features($file){
    $d = json_decode((string)file_get_contents($file), true);
    if (!is_array($d) || !(isset($d["features"]) || ($d["type"] ?? "") === "FeatureCollection")) throw new Exception("kein GeoJSON");
    return $d["features"] ?? [];
}
/** „gesperrt“ für die Straße, nicht nur für Fahrstreifen, Rad- oder Gehweg */
function road_closed($s){
    if (preg_match('/halbseitig|einseitig|Fahrstreifen|Einengung|verengt|Engstelle|wechselseitig/iu', (string)$s)) return false;
    return (bool)preg_match('/Vollsperrung|(?<!Radweg )(?<!Gehweg )(?<!Parkplatz )\b(ge|Straßen)sperr(t|ung)/iu', (string)$s);
}

/* ── Formate ────────────────────────────────────────────────────────────── */

/**
 * DATEX II (Version 2 und 3, auch in SOAP oder messageContainer), Meldung für Meldung gelesen. Je „situation“ höchstens zwei
 * Einträge: die Sperrungen und, ohne Sperrung, die Baustelle.
 */
function read_datex($file){
    $head = (string)file_get_contents($file, false, null, 0, 2);
    $r = new XMLReader();
    if (!$r->open(($head === "\x1f\x8b" ? "compress.zlib://" : "").$file, null, LIBXML_NONET | LIBXML_COMPACT | LIBXML_NOERROR | LIBXML_NOWARNING)) throw new Exception("kein XML");
    $doc = new DOMDocument();
    $out = []; $n = 0;
    $more = $r->read();
    while ($more) {
        if ($r->nodeType === XMLReader::ELEMENT && $r->localName === "situation") {
            $node = $r->expand($doc);
            if ($node) { $n += 1; array_push($out, ...datex_situation($node)); }
            $more = $r->next();
        } else $more = $r->read();
    }
    $r->close();
    if (!$n) throw new Exception("keine Meldungen");
    return $out;
}
function datex_all($el, $name){ return iterator_to_array($el->getElementsByTagNameNS("*", $name), false); }
function datex_val($el, $name){ $x = $el->getElementsByTagNameNS("*", $name)->item(0); return $x ? trim($x->textContent) : ""; }
function datex_situation($s){
    $closed = []; $works = []; $texts = []; $road = "";
    $base = ["from" => null, "to" => null];
    foreach (datex_all($s, "situationRecord") as $rec) {
        if (in_array(datex_val($rec, "validityStatus"), ["suspended", "planned"], true) && datex_val($rec, "overallStartTime") === "") continue;
        if (datex_val($rec, "validityStatus") === "suspended" || datex_val($rec, "end") === "true") continue;
        $type = preg_replace('/^.*:/', '', $rec->getAttributeNS("http://www.w3.org/2001/XMLSchema-instance", "type"));
        if ($type === "ReroutingManagement") continue;
        // Texte: ohne interne Notizen und ohne „Bauphase“
        foreach (datex_all($rec, "generalPublicComment") as $c) {
            if (datex_val($c, "commentType") === "internalNote") continue;
            $v = datex_val($c, "value");
            // Frankreich: Dienststelle und „die Maßnahme ist verbindlich“ sagen nichts über die Sperrung
            if ($v === "" || $v === "Bauphase" || preg_match('/^(La mesure est|DIR [^\/]+\/)/u', $v) || in_array($v, $texts, true)) continue;
            $texts[] = $v;
        }
        $road = $road ?: (datex_val($rec, "roadNumber") ?: datex_val($rec, "roadName"));
        $lines = [];
        foreach (datex_all($rec, "posList") as $p) {
            $v = preg_split('/\s+/', trim($p->textContent)); $l = [];
            for ($i = 0; $i + 1 < count($v); $i += 2) $l[] = [(float)$v[$i + 1], (float)$v[$i]];
            $lines[] = $l;
        }
        $point = null;
        if (!$lines) {
            // Nur Anfang und Ende bekannt: als Punkt zeigen, eine gerade Linie wäre falsch
            $lat = datex_val($rec, "latitude"); $lon = datex_val($rec, "longitude");
            if ($lat === "" || $lon === "") continue;
            $point = [(float)$lon, (float)$lat];
        }
        $periods = [];
        foreach (datex_all($rec, "validPeriod") as $p) {
            $a = road_time(datex_val($p, "startOfPeriod")); $b = road_time(datex_val($p, "endOfPeriod"));
            if ($a && $b) $periods[] = [$a, $b];
        }
        $from = road_time(datex_val($rec, "overallStartTime")); $to = road_time(datex_val($rec, "overallEndTime"));
        $lane = datex_val($rec, "roadOrCarriagewayOrLaneManagementType");
        $full = in_array($lane, ["roadClosed", "carriagewayClosures", "closedPermanentlyForTheWinter"], true);
        $long = !$to || !$from || $to - $from > 365 * 86400;
        $e = ["id" => $rec->getAttribute("id"), "from" => $from, "to" => $to, "periods" => $periods, "lines" => $lines, "point" => $point, "oneway" => true,
            "soft" => $lane === "closedPermanentlyForTheWinter" || datex_val($rec, "complianceOption") === "advisory" || preg_match('/SlipRoad/', datex_val($rec, "carriageway"))
                || (datex_val($rec, "causeType") === "publicEvent" && $long) || !$to];
        if ($full) $closed[] = $e; else $works[] = $e;
    }
    usort($texts, fn($a, $b) => str_starts_with($a, "Point particulier") <=> str_starts_with($b, "Point particulier"));
    // Eine Zeile „L151/L153 … Brücke“ ist ein Name, keine Nummer
    $no = preg_match('/^[A-Z]{1,3}\s?-?\d{1,4}[a-z]?$/u', $road) ? str_replace(" ", "", $road) : road_no($road);
    $out = [];
    $emit = function ($list, $kind) use (&$out, $texts, $road, $no) {
        // Gleiche Zeit und Art: ein Eintrag mit allen Linien (beide Richtungen)
        $by = [];
        foreach ($list as $e) {
            $k = json_encode([$e["from"], $e["to"], $e["periods"], $e["soft"], $e["point"]]);
            if (isset($by[$k])) array_push($by[$k]["lines"], ...$e["lines"]); else $by[$k] = $e;
        }
        foreach ($by as $e) $out[] = $e + ["kind" => $kind, "title" => $texts[0] ?? ($no === $road ? "" : $road), "text" => road_text(...array_slice($texts, 1), ...($no === $road ? [] : [$road])), "road" => $no];
    };
    if ($closed) $emit($closed, "closure"); else $emit($works, "roadworks");
    return $out;
}

/** LBV.SH: je Land eigene Felder. Schleswig-Holstein speichert die Ortszeit immer eine Stunde zu früh, Hamburg in UTC */
function read_north($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; [$lines, $area, $point] = road_geo($f["geometry"] ?? null);
        $id = $p["GmlID"] ?? count($out);
        if (isset($p["Baubeginn"], $p["HEADER"])) {
            $text = preg_replace(['/(?<=[^\s(])(zwischen |in beiden Richtungen|in Richtung |in Höhe )/u', '/(?<=[a-zäöüß0-9.)])(?=[A-ZÄÖÜ][a-zäöüß])/u'], [' $1', ', '], (string)$p["Informationen"]);
            $where = preg_replace('/^Hamburg, /u', '', preg_split('/ (zwischen|in beiden Richtungen|in Richtung|in Höhe) /u', $text)[0]);
            $out[] = ["id" => $id, "kind" => road_closed($text) ? "closure" : "roadworks", "title" => mb_strlen($where) < 90 ? $where : "", "text" => $text,
                "from" => road_time($p["Baubeginn"], false, "UTC"), "to" => road_time($p["Bauende"] ?? "", true, "UTC"), "point" => $point, "lines" => $lines];
            continue;
        }
        if (isset($p["Baubeginn"])) {
            $limit = $p["Erläuterung"] ?? "";
            $out[] = ["id" => $id, "kind" => trim($limit) === "Vollsperrung" ? "closure" : "roadworks", "title" => road_text(implode(" – ", array_filter([$p["Von"] ?? "", $p["Nach"] ?? ""]))),
                "text" => road_text($p["Sperrart"] ?? "", $limit, $p["Andere_Maßnahmen"] ?? "", ($p["Verkehrslenkung"] ?? "") ? "Umleitung: ".$p["Verkehrslenkung"] : ""),
                "road" => road_no(($p["Von"] ?? "")." ".($p["Nach"] ?? "")), "from" => road_time($p["Baubeginn"]), "to" => road_time(preg_replace('/ 00:00(:00)?$/', '', $p["Bauende"] ?? ""), true), "point" => $point, "lines" => $lines];
            continue;
        }
        $limit = trim($p["Verkehrseinschränkung"] ?? "");
        if (preg_match('/halt(e)?verbot|Gehweg|Radweg|Parkplatz/iu', $limit)) continue;
        [$from, $to] = road_span(preg_replace('/(\d{4})-(\d{2})-(\d{2})/', '$3.$2.$1', (string)($p["Dauer_der_Bauphase"] ?? "")));
        if (isset($p["Hinweise_zur_Verkehrsführung"])) { $from = $from ? $from + 3600 : null; $to = $to ? $to + 3600 : null; }
        $road = road_no($p["Straßenname"] ?? "");
        $speed = (int)($p["Höchstgeschwindigkeit_in_km_h"] ?? 0);
        $out[] = ["id" => $id, "kind" => in_array($limit, ["Vollsperrung", "Sperrung"], true) ? "closure" : "roadworks",
            "title" => road_text($p["Art_der_Maßnahme"] ?? ""), "road" => $road,
            "text" => road_text($limit, $road ? "" : ($p["Straßenname"] ?? ""), $p["Hinweise_zur_Verkehrsführung"] ?? "", ($p["Umleitungsempfehlung"] ?? "") ? "Umleitung: ".$p["Umleitungsempfehlung"] : "", $speed ? "Höchstens $speed km/h" : ""),
            "from" => $from, "to" => $to, "lines" => $lines, "point" => $point,
            // „Sperrung“ mit Tempolimit: nur eine Richtung oder halbseitig, welche steht nicht dabei
            "soft" => $limit === "Sperrung" && $speed > 0 || str_contains($p["Art_der_Maßnahme"] ?? "", "Richtungsfahrbahn")];
    }
    return $out;
}
function read_berlin($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; [$lines, $area, $point] = road_geo($f["geometry"] ?? null);
        if (preg_match('/^A\d+\b/', (string)($p["street"] ?? "")) && !in_array($p["subtype"] ?? "", ["Störung", "Gefahr"], true)) continue;
        $sev = $p["severity"] ?? "";
        $out[] = ["id" => $p["id"], "kind" => in_array($sev, ["Vollsperrung", "Fahrtrichtungssperrung"], true) ? "closure" : (in_array($p["subtype"] ?? "", ["Störung", "Gefahr"], true) ? "warning" : "roadworks"),
            "title" => $p["street"] ?? "", "text" => road_text($p["section"] ?? "", $p["content"] ?? ""), "from" => road_time($p["validity"]["from"] ?? ""), "to" => road_time($p["validity"]["to"] ?? "", true),
            "lines" => $lines, "point" => $point, "oneway" => false,
            // Bei einer Richtung sagt die Linie nicht, welche
            "soft" => $sev === "Fahrtrichtungssperrung"];
    }
    return $out;
}
function read_brandenburg($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; [$lines, , $point] = road_geo($f["geometry"] ?? null);
        $place = trim(preg_replace('/\s*(\([^)]*\))?\s*(\d+\s*m\.?)?$/u', '', (string)($p["Ortsangabe"] ?? "")));
        $out[] = ["id" => $p["ID"], "kind" => ($p["Art"] ?? "") === "Sperrung" ? "closure" : "roadworks", "title" => $place, "text" => road_text(preg_replace("/\n\\s*\n+/u", "\n", (string)($p["Verkehrsinformation"] ?? ""))),
            "road" => road_no($p["Straßenummner"] ?? ""), "from" => road_time($p["Baustellen_Beginn"] ?? ""), "to" => road_time($p["Baustellen_Ende"] ?? "", true), "lines" => $lines, "point" => $point];
    }
    return $out;
}
function read_anhalt($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; [$lines, , $point] = road_geo($f["geometry"] ?? null);
        $street = trim($p["street"] ?? ""); $road = preg_match('/^[ABLK]\s?\d+[a-z]?$/', $street) ? str_replace(" ", "", $street) : "";
        $out[] = ["id" => $p["gid"] ?? $p["feature_id"], "kind" => in_array($p["kind"] ?? "", ["D", "F"], true) ? "closure" : "roadworks", "title" => road_text($p["cause"] ?? "") ?: ($p["kind_description"] ?? ""), "road" => $road,
            "text" => road_text(implode(", ", array_filter([$road ? "" : $street, $p["location"] ?? ""])), $p["kind_description"] ?? "", ($p["diversion"] ?? "") ? "Umleitung: ".$p["diversion"] : ""),
            "from" => road_time($p["from_date"] ?? ""), "to" => road_time($p["to_date"] ?? "", true), "lines" => $lines, "point" => $point];
    }
    return $out;
}
/** Sachsen: ZIP mit GeoJSON in ETRS89/UTM 33N. Arten: D, G, F, J sperren die Straße, O sind Halteverbote */
function read_sachsen($file){
    $zip = new ZipArchive();
    if ($zip->open($file) !== true) throw new Exception("kein ZIP");
    $json = null;
    for ($i = 0; $i < $zip->numFiles; $i += 1) if (str_contains((string)$zip->getNameIndex($i), "Sperrungen")) $json = $zip->getFromIndex($i);
    $zip->close();
    $d = json_decode((string)$json, true);
    if (!is_array($d["features"] ?? null)) throw new Exception("kein GeoJSON im ZIP");
    $out = [];
    foreach ($d["features"] as $n => $f) {
        $p = $f["properties"];
        if (($p["Strassenklasse"] ?? "") === "A" || ($p["Sperrung_Art"] ?? "") === "O") continue;
        [$lines, , $point] = road_geo($f["geometry"] ?? null);
        $lines = array_map(fn($l) => array_map(fn($c) => utm_to_lonlat($c[0], $c[1], 33), $l), $lines);
        if ($point) $point = utm_to_lonlat($point[0], $point[1], 33);
        $street = trim($p["Strasse"] ?? ""); $road = preg_match('/^[BSK]\s?\d/', $street) ? road_no($street) : "";
        $u = road_text($p["Umleitung_ueber"] ?? "");
        $out[] = ["id" => $p["ID"]."-".$n, "kind" => in_array($p["Sperrung_Art"] ?? "", ["D", "G", "F", "J"], true) ? "closure" : "roadworks",
            "title" => road_text($p["Sperrung_Grund"] ?? "") ?: ($p["Sperrung_Art_Klartext"] ?? ""), "road" => $road,
            "text" => road_text($p["Ortslage"] ?? "", $p["Sperrung_Art_Klartext"] ?? "", $u ? "Umleitung: $u" : "", $p["Bemerkung"] ?? ""),
            "from" => road_time($p["Sperrung_von"] ?? ""), "to" => road_time($p["Sperrung_bis"] ?? "", true), "lines" => $lines, "point" => $point];
    }
    return $out;
}
/** UTM (WGS84/ETRS89) → [lon, lat] – Reihenentwicklung nach Krüger, auf wenige Zentimeter genau */
function utm_to_lonlat($x, $y, $zone){
    $k0 = 0.9996; $a = 6378137.0; $f = 1 / 298.257223563; $n = $f / (2 - $f);
    $A = $a / (1 + $n) * (1 + $n ** 2 / 4 + $n ** 4 / 64);
    $xi = $y / ($k0 * $A); $eta = ($x - 500000) / ($k0 * $A);
    $b = [$n / 2 - 2 * $n ** 2 / 3 + 37 * $n ** 3 / 96, $n ** 2 / 48 + $n ** 3 / 15, 17 * $n ** 3 / 480];
    $xs = $xi; $es = $eta;
    foreach ($b as $j => $v) { $m = 2 * ($j + 1); $xs -= $v * sin($m * $xi) * cosh($m * $eta); $es -= $v * cos($m * $xi) * sinh($m * $eta); }
    $chi = asin(sin($xs) / cosh($es));
    $d = [2 * $n - 2 * $n ** 2 / 3 - 2 * $n ** 3, 7 * $n ** 2 / 3 - 8 * $n ** 3 / 5, 56 * $n ** 3 / 15];
    $lat = $chi;
    foreach ($d as $j => $v) $lat += $v * sin(2 * ($j + 1) * $chi);
    return [$zone * 6 - 183 + rad2deg(atan2(sinh($es), cos($xs))), rad2deg($lat)];
}
function read_muenchen($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; [, $area, $point] = road_geo($f["geometry"] ?? null);
        $what = (string)($p["beeintraechtigung"] ?? "");
        if (preg_match('/Park|Haltverbot|\bHV\b/iu', $what) && !preg_match('/Fahrbahn|FB\b|sperr|Verkehr|Fahrstreifen|Spur|Einbahn|Umleitung/iu', $what)) continue;
        $out[] = ["id" => md5(json_encode([$p["strasse_hausnr"] ?? "", $p["beschreibung"] ?? "", $point, $area[0][0] ?? null])),
            "kind" => preg_match('/(?<!halbseitige )Straßensperrung|Vollsperrung|Fahrbahn gesperrt/u', $what) ? "closure" : "roadworks", "title" => $p["strasse_hausnr"] ?? "",
            "text" => road_text($p["beschreibung"] ?? "", $what), "from" => road_time($p["beginn_datum_kombiniert"] ?? ""), "to" => road_time($p["ende_datum_kombiniert"] ?? "", true), "area" => $area, "point" => $point,
            // Art und Lage stehen nur im Text – anzeigen, aber nicht umfahren
            "soft" => true];
    }
    return $out;
}
function read_koeln($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; [, , $point] = road_geo($f["geometry"] ?? null);
        $type = (int)($p["typ"] ?? 0); $text = (string)($p["beschreibung"] ?? "");
        if (!in_array($type, [1, 2, 3, 7, 12, 13, 14], true)) continue;
        $day = fn($ms, $end) => is_numeric($ms) ? (int)($ms / 1000) + ($end && $ms % 86400000 === 0 ? 86400 : 0) : null;
        $out[] = ["id" => $p["objectid"], "kind" => $type === 2 || ($type === 3 && road_closed($text)) ? "closure" : (in_array($type, [2, 3], true) ? "roadworks" : "warning"), "title" => $p["name"] ?? "", "text" => $text,
            "from" => $day($p["datum_von"] ?? null, false), "to" => $day($p["datum_bis"] ?? null, true), "point" => $point];
    }
    return $out;
}
/** Flandern: Flächen, in denen jetzt der Kraftverkehr gesperrt ist */
function read_gipod($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; [$lines, $area, $point] = road_geo($f["geometry"] ?? null);
        $what = (string)($p["ConsequenceTreeLevel1"] ?? $p["Consequence"] ?? "");
        $from = road_time($p["HindranceStart"] ?? ""); $to = road_time($p["HindranceEnd"] ?? "");
        $out[] = ["id" => $f["id"] ?? $p["ZoneId"], "kind" => "closure", "title" => strtok((string)($p["HindranceDescription"] ?? ""), "\n") ?: $what, "text" => road_text($what, $p["HindranceDescription"] ?? "", $p["HindranceOwner"] ?? ""),
            "from" => $from, "to" => $to, "lines" => $lines, "area" => $area, "point" => $point,
            "soft" => !str_starts_with($what, "Geen doorgang") || str_contains($what, "plaatselijk verkeer") || ($from && $to && $to - $from > 365 * 86400)];
    }
    return $out;
}
function gipod_url(){
    $like = fn($v) => '<fes:PropertyIsLike wildCard="*" singleChar="." escapeChar="!"><fes:ValueReference>ConsequenceTreeLevel1</fes:ValueReference><fes:Literal>'.$v.'*</fes:Literal></fes:PropertyIsLike>';
    $at = gmdate("Y-m-d\\TH:i:s\\Z");
    $filter = '<fes:Filter xmlns:fes="http://www.opengis.net/fes/2.0"><fes:And><fes:Or>'.$like("Geen doorgang voor gemotoriseerd verkeer").$like("Afgesloten in 1 rijrichting").'</fes:Or>'
        .'<fes:PropertyIsLessThanOrEqualTo><fes:ValueReference>HindranceStart</fes:ValueReference><fes:Literal>'.$at.'</fes:Literal></fes:PropertyIsLessThanOrEqualTo>'
        .'<fes:PropertyIsGreaterThan><fes:ValueReference>HindranceEnd</fes:ValueReference><fes:Literal>'.$at.'</fes:Literal></fes:PropertyIsGreaterThan></fes:And></fes:Filter>';
    return "https://geo.api.vlaanderen.be/GIPOD/wfs?".http_build_query(["SERVICE" => "WFS", "VERSION" => "2.0.0", "REQUEST" => "GetFeature", "TYPENAMES" => "GIPOD:HINDERGEVOLG", "OUTPUTFORMAT" => "application/json", "SRSNAME" => "EPSG:4326", "FILTER" => $filter]);
}
/** Finnland: Sperrung nur mit dem festen Satz „Tie on suljettu liikenteeltä“ */
function read_digitraffic($file){
    $out = [];
    foreach (road_features($file) as $f) {
        $p = $f["properties"]; $a = $p["announcements"][0] ?? null;
        if (!$a) continue;
        [$lines, , $point] = road_geo($f["geometry"] ?? null);
        $names = array_column($a["features"] ?? [], "name");
        $more = array_column($a["features"] ?? [], "description");
        $road = $a["locationDetails"]["roadAddressLocation"]["primaryPoint"]["roadAddress"]["road"] ?? "";
        $shut = in_array("Tie on suljettu liikenteeltä", $names, true);
        $works = ($p["situationType"] ?? "") === "ROAD_WORK";
        $out[] = ["id" => $p["situationId"], "kind" => $shut ? "closure" : ($works ? "roadworks" : "warning"), "title" => trim($a["title"] ?? ""), "text" => road_text($a["location"]["description"] ?? "", implode(", ", $names), ...$more, ...[$a["comment"] ?? ""]),
            "road" => (string)$road, "from" => road_time($a["timeAndDuration"]["startTime"] ?? ""), "to" => road_time($a["timeAndDuration"]["endTime"] ?? ""), "lines" => $lines, "point" => $point,
            // Baustellen in Abschnitten: gesperrt ist nur ein Teil der Linie
            "soft" => $works || empty($a["timeAndDuration"]["endTime"])];
    }
    return $out;
}
function read_eismoinfo($file){
    $d = json_decode((string)file_get_contents($file), true);
    if (!is_array($d)) throw new Exception("kein JSON");
    $out = [];
    foreach ($d as $x) {
        $v = preg_split('/\s+/', trim((string)($x["location"]["polyline"] ?? ""))); $l = [];
        for ($i = 0; $i + 1 < count($v); $i += 2) $l[] = [(float)$v[$i + 1], (float)$v[$i]];
        $r = $x["restrictions"] ?? [];
        // „roadClosed“ neben einem Tempolimit ist nur ein gesperrter Fahrstreifen
        $shut = count($r) === 1 && ($r[0]["restrictionType"] ?? "") === "roadClosed" && ($r[0]["transportType"] ?? "") === "All" && ($x["location"]["direction"] ?? "") === "BOTH_DIRECTIONS";
        $text = preg_replace('/\+?\d[\d ()-]{7,}\d/', '', (string)($x["description"] ?? ""));
        $out[] = ["id" => $x["_id"] ?? count($out), "kind" => $shut ? "closure" : "roadworks", "title" => $x["shortDescription"] ?? "", "text" => road_text($x["location"]["street"] ?? "", $text), "from" => road_time($x["startTime"] ?? ""), "to" => road_time($x["endTime"] ?? ""),
            "lines" => count($l) > 1 ? [$l] : [], "point" => $l[0] ?? null, "soft" => (bool)preg_match('/šviesofor|pakaitom/iu', $text)];
    }
    return $out;
}

/* ── Vorrat ─────────────────────────────────────────────────────────────── */

function roads_file($id){ return ROADS_DIR."/$id.json"; }
/** Quelle holen und ablegen; true, wenn dieser Aufruf es getan hat. Fehler stehen in <id>.err */
function roads_refresh($id){
    $src = ROADS[$id];
    if (!is_dir(ROADS_DIR)) @mkdir(ROADS_DIR, 0775, true);
    $lock = @fopen(ROADS_DIR."/$id.lock", "c");
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) return false;
    clearstatcache();
    if (is_file(roads_file($id)) && time() - filemtime(roads_file($id)) < $src["ttl"]) return false;
    $tmp = ROADS_DIR."/$id.tmp";
    try {
        $ctx = stream_context_create(["http" => ["timeout" => 60, "follow_location" => 1, "header" => "User-Agent: WMap (https://app.wuefl.de/wmap/)\r\nDigitraffic-User: WMap\r\nAccept-Encoding: gzip\r\n"]]);
        $url = $src["url"] === "gipod" ? gipod_url() : $src["url"];
        if (!@copy($url, $tmp, $ctx)) throw new Exception(preg_replace('/^.*:\s*/', '', (string)(error_get_last()["message"] ?? "")) ?: "keine Antwort");
        // Gepackt übertragen (oder als .gz angeboten): auspacken
        if ((string)file_get_contents($tmp, false, null, 0, 2) === "\x1f\x8b") { copy("compress.zlib://$tmp", "$tmp.x"); rename("$tmp.x", $tmp); }
        $now = time();
        $items = array_values(array_filter(array_map(fn($e) => road_item($e, $now), ("read_".$src["read"])($tmp))));
        foreach ($items as &$i) $i["id"] = "$id:".$i["id"];
        unset($i);
        file_put_contents("$tmp.j", json_encode($items, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE));
        rename("$tmp.j", roads_file($id));
        @unlink(ROADS_DIR."/$id.err");
    } catch (Throwable $e) {
        file_put_contents(ROADS_DIR."/$id.err", mb_substr($e->getMessage(), 0, 200));
    }
    @unlink($tmp);
    flock($lock, LOCK_UN);
    return true;
}
/** → [Einträge | null, veraltet?] */
function roads_load($id){
    $file = roads_file($id); $err = ROADS_DIR."/$id.err";
    $rest = is_file($err) && time() - filemtime($err) < ROADS_PAUSE;
    if (!is_file($file)) return [null, !$rest];
    $age = time() - filemtime($file);
    if ($age > ROADS_KEEP) return [null, !$rest];
    return [json_decode((string)file_get_contents($file), true) ?: [], $age >= ROADS[$id]["ttl"] && !$rest];
}

/* ── Anfrage ────────────────────────────────────────────────────────────── */

if (defined("ROADS_AS_LIBRARY")) return;

$origin = $_SERVER["HTTP_ORIGIN"] ?? "";
header("Access-Control-Allow-Origin: ".($origin !== "" ? $origin : "*"));
header("Vary: Origin");
header("Access-Control-Allow-Methods: GET, POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");
if (($_SERVER["REQUEST_METHOD"] ?? "") === "OPTIONS") exit;
header("Content-Type: application/json; charset=utf-8");
ini_set("memory_limit", "384M");

if (isset($_GET["status"])) {
    $out = [];
    foreach (ROADS as $id => $s) {
        $f = roads_file($id);
        $out[$id] = ["name" => $s["name"], "items" => is_file($f) ? count(json_decode((string)file_get_contents($f), true) ?: []) : null, "age" => is_file($f) ? time() - filemtime($f) : null,
            "error" => is_file(ROADS_DIR."/$id.err") ? file_get_contents(ROADS_DIR."/$id.err") : null];
    }
    die(json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
}

$fail = function ($m) { http_response_code(400); die(json_encode([1, $m])); };
$boxes = [];                    // Ausschnitte: der gefragte bzw. einer je Stück der Strecke
if (($_SERVER["REQUEST_METHOD"] ?? "GET") === "POST") {
    $line = json_decode((string)file_get_contents("php://input", false, null, 0, 200001), true)["line"] ?? null;
    if (!is_array($line) || count($line) < 2 || count($line) > 3000) $fail("Strecke fehlt oder ist zu lang");
    foreach ($line as $i => $p) {
        if (!is_numeric($p[0] ?? null) || !is_numeric($p[1] ?? null)) $fail("Strecke unlesbar");
        if (!$i) continue;
        $q = $line[$i - 1]; $dy = 0.0027; $dx = $dy / max(0.2, cos(deg2rad((float)$p[1])));
        $boxes[] = [min($p[0], $q[0]) - $dx, min($p[1], $q[1]) - $dy, max($p[0], $q[0]) + $dx, max($p[1], $q[1]) + $dy];
    }
} else {
    $b = array_map('floatval', explode(",", $_GET["bbox"] ?? ""));
    if (count($b) !== 4 || $b[0] >= $b[2] || $b[1] >= $b[3] || $b[2] - $b[0] > 6 || $b[3] - $b[1] > 4) $fail("Ausschnitt fehlt oder ist zu groß");
    $boxes[] = $b;
}
$hits = fn($a, $b) => $a[0] <= $b[2] && $b[0] <= $a[2] && $a[1] <= $b[3] && $b[1] <= $a[3];
$whole = [min(array_column($boxes, 0)), min(array_column($boxes, 1)), max(array_column($boxes, 2)), max(array_column($boxes, 3))];

$items = []; $sources = []; $pending = []; $stale = [];
$load = function () use (&$items, &$sources, &$pending, &$stale, $boxes, $whole, $hits) {
    $items = []; $sources = []; $pending = []; $stale = [];
    $now = time();
    foreach (ROADS as $id => $s) {
        if (!$hits($s["box"], $whole) || !array_filter($boxes, fn($b) => $hits($s["box"], $b))) continue;
        [$list, $old] = roads_load($id);
        if ($old) $stale[] = $id;
        if ($list === null) { if ($old) $pending[] = $id; continue; }
        foreach ($list as $e) {
            if (!$hits($e["box"], $whole) || (isset($e["to"]) && $e["to"] < $now)) continue;
            $in = false;
            foreach ($boxes as $b) if ($hits($e["box"], $b)) { $in = true; break; }
            if (!$in) continue;
            unset($e["box"]);
            $e["src"] = $id;
            $items[] = $e;
            $sources[$id] = [$s["name"], $s["home"]];
        }
    }
};
$load();
$later = function_exists("fastcgi_finish_request") || function_exists("litespeed_finish_request");
// Ohne „nach der Antwort“: eine Quelle gleich holen, die übrigen beim nächsten Mal
if (!$later && $stale) { set_time_limit(120); roads_refresh($stale[0]); $load(); }
// Sperrungen zuerst, falls es zu viele sind
if (count($items) > ROADS_MAX) { usort($items, fn($a, $b) => ($a["kind"] !== "closure") <=> ($b["kind"] !== "closure")); $items = array_slice($items, 0, ROADS_MAX); }
header($pending ? "Cache-Control: no-store" : "Cache-Control: private, max-age=300");
echo json_encode(["items" => $items, "sources" => (object)$sources, "pending" => $pending], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
if ($later && $stale) {
    function_exists("fastcgi_finish_request") ? fastcgi_finish_request() : litespeed_finish_request();
    ignore_user_abort(true); set_time_limit(300);
    foreach ($stale as $id) roads_refresh($id);
}
?>
