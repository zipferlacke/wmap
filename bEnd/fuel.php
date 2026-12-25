<?php
/**
 * Spritpreise aus Ländern, die nur ihre ganze Liste veröffentlichen (Megabytes, kein Abruf aus dem Browser): gesammelt auf dem
 * WMap-Server, beantwortet wird nur die gefragte Tankstelle. Frankreich, Österreich, Slowenien und Deutschland fragt die App
 * einzeln (js/services/media.js).
 *   GET fuel.php?lat=…&lon=…   → { price: { p95|e5|e10|regular|premium|diesel: Preis je Liter, currency, at (Sekunden) } | null,
 *                                  source: [Name, Adresse, Lizenz], pending }
 *   GET fuel.php?status        → je Quelle Anzahl, Alter und letzter Fehler
 *
 * Alle Quellen: ohne Anmeldung, ohne Schlüssel, mit offener Lizenz. Jede wird höchstens einmal je `ttl` geholt, egal wie viele
 * Nutzer fragen – ein Abfragelimit kann so nicht erreicht werden.
 *   Vorrat    data/fuel/<id>.json. Ist er älter als `ttl`, kommt sofort die alte Fassung und die neue wird nach der Antwort
 *             geholt (flock: ein Prozess je Quelle); fehlt er ganz, steht `pending` da – die App fragt noch einmal
 *   Ausfall   der alte Vorrat gilt `keep` weiter (danach lieber kein Preis als ein falscher), nach einem Fehler 10 Minuten Pause
 *   Neue Quelle: Eintrag in FUEL und eine Funktion fuel_…([Dateien]) → [[lon, lat, Preise, Zeit | null], …]
 */
const FUEL = [
    'es' => ['name' => 'Ministerio para la Transición Ecológica (MITECO)', 'home' => 'https://geoportalgasolineras.es', 'license' => 'CC BY 4.0', 'currency' => 'EUR',
        'urls' => ['https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/'], 'box' => [-18.3, 27.5, 4.5, 43.9], 'ttl' => 3600, 'keep' => 86400],
    'it' => ['name' => 'Ministero delle Imprese e del Made in Italy (MIMIT)', 'home' => 'https://www.mimit.gov.it/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti', 'license' => 'IODL 2.0', 'currency' => 'EUR',
        'urls' => ['https://www.mimit.gov.it/images/exportCSV/anagrafica_impianti_attivi.csv', 'https://www.mimit.gov.it/images/exportCSV/prezzo_alle_8.csv'], 'box' => [6.6, 35.4, 18.6, 47.1], 'ttl' => 21600, 'keep' => 172800],
    'mx' => ['name' => 'Comisión Nacional de Energía (CNE)', 'home' => 'https://historico.datos.gob.mx/busca/dataset/estaciones-de-servicio-gasolineras-y-precios-finales-de-gasolina-y-diesel', 'license' => 'Libre Uso MX', 'currency' => 'MXN',
        'urls' => ['https://publicacionexterna.azurewebsites.net/publicaciones/places', 'https://publicacionexterna.azurewebsites.net/publicaciones/prices'], 'box' => [-118.5, 14.5, -86.7, 32.8], 'ttl' => 21600, 'keep' => 172800],
    'is' => ['name' => 'Gasvaktin', 'home' => 'https://github.com/gasvaktin/gasvaktin', 'license' => 'MIT', 'currency' => 'ISK',
        'urls' => ['https://raw.githubusercontent.com/gasvaktin/gasvaktin/master/vaktin/gas.min.json'], 'box' => [-24.6, 63.2, -13.4, 66.6], 'ttl' => 3600, 'keep' => 86400],
];
const FUEL_DIR = __DIR__."/data/fuel";
const FUEL_PAUSE = 600;
const FUEL_NEAR = 150;               // m – die Tankstelle in OSM und die gemeldete liegen selten exakt übereinander
const FUEL_OLD = 45 * 86400;         // so alte Einzelmeldungen gelten nicht mehr

function fuel_num($s){ $s = str_replace(",", ".", trim((string)$s)); return is_numeric($s) ? (float)$s : null; }
/** Preis im glaubhaften Bereich, sonst null – in den Listen stehen Tippfehler und Platzhalter wie 0,01 */
function fuel_price($s, $min, $max){ $v = fuel_num($s); return $v !== null && $v >= $min && $v <= $max ? $v : null; }
function fuel_time($s, $format, $tz){ $d = DateTimeImmutable::createFromFormat($format, trim((string)$s), new DateTimeZone($tz)); return $d ? $d->getTimestamp() : null; }

function fuel_es($files){
    $d = json_decode((string)file_get_contents($files[0]), true);
    if (!is_array($d["ListaEESSPrecio"] ?? null)) throw new Exception("kein JSON");
    $at = fuel_time($d["Fecha"] ?? "", "d/m/Y H:i:s", "Europe/Madrid"); $out = [];
    foreach ($d["ListaEESSPrecio"] as $s) {
        // „Precio Gasoleo A“ und „Precio Gasóleo A“ kommen beide vor
        $k = []; foreach ($s as $n => $v) $k[strtr($n, ["ó" => "o", "é" => "e", "í" => "i"])] = $v;
        if (($k["Tipo Venta"] ?? "P") !== "P") continue;             // nur für Mitglieder
        $p = ["e5" => fuel_price($k["Precio Gasolina 95 E5"] ?? "", 0.5, 4), "e10" => fuel_price($k["Precio Gasolina 95 E10"] ?? "", 0.5, 4), "diesel" => fuel_price($k["Precio Gasoleo A"] ?? "", 0.5, 4)];
        $out[] = [fuel_num($k["Longitud (WGS84)"] ?? ""), fuel_num($k["Latitud"] ?? ""), $p, $at];
    }
    return $out;
}
/** CSV des MIMIT: eine Zeile „Estrazione del …“, dann die Spaltennamen; seit Februar 2026 mit „|“, davor „;“ */
function fuel_it_rows($file, $each){
    $h = fopen($file, "r"); fgets($h);
    $head = (string)fgets($h); $sep = str_contains($head, "|") ? "|" : ";";
    $cols = array_map(fn($c) => strtolower(trim($c, " \t\r\n\"\xEF\xBB\xBF")), explode($sep, $head));
    if (!in_array("idimpianto", $cols, true)) throw new Exception("Spalten unbekannt");
    while (($l = fgets($h)) !== false) {
        $v = explode($sep, rtrim($l, "\r\n"));
        if (count($v) === count($cols)) $each(array_combine($cols, $v));
    }
    fclose($h);
}
function fuel_it($files){
    $st = []; $now = time();
    fuel_it_rows($files[1], function ($r) use (&$st, $now) {
        $name = strtolower(trim($r["desccarburante"]));
        $kind = $name === "benzina" ? "p95" : ($name === "gasolio" ? "diesel" : null);
        $v = $kind ? fuel_price($r["prezzo"], 0.5, 4) : null;
        $at = $v ? fuel_time($r["dtcomu"], "d/m/Y H:i:s", "Europe/Rome") : null;
        if (!$at || $now - $at > FUEL_OLD) return;
        // Selbstbedienung zählt; nur mit Bedienung, wo es nichts anderes gibt
        $self = trim($r["isself"]) === "1"; $id = trim($r["idimpianto"]);
        if (isset($st[$id][$kind]) && $st[$id][$kind][1] && !$self) return;
        $st[$id][$kind] = [$v, $self, $at];
    });
    $out = [];
    fuel_it_rows($files[0], function ($r) use (&$out, $st) {
        $s = $st[trim($r["idimpianto"])] ?? null;
        if ($s) $out[] = [fuel_num($r["longitudine"]), fuel_num($r["latitudine"]), ["p95" => $s["p95"][0] ?? null, "diesel" => $s["diesel"][0] ?? null], max(array_column($s, 2))];
    });
    return $out;
}
function fuel_mx($files){
    $prices = [];
    foreach (simplexml_load_file($files[1])->place ?? [] as $p) foreach ($p->gas_price as $g) {
        $v = fuel_price((string)$g, 8, 80);
        if ($v) $prices[(string)$p["place_id"]][(string)$g["type"]] = $v;
    }
    $out = [];
    foreach (simplexml_load_file($files[0])->place ?? [] as $p) {
        $v = $prices[(string)$p["place_id"]] ?? null;
        if ($v) $out[] = [fuel_num($p->location->x), fuel_num($p->location->y), ["regular" => $v["regular"] ?? null, "premium" => $v["premium"] ?? null, "diesel" => $v["diesel"] ?? null], null];
    }
    return $out;
}
function fuel_is($files){
    $d = json_decode((string)file_get_contents($files[0]), true);
    if (!is_array($d["stations"] ?? null)) throw new Exception("kein JSON");
    return array_map(fn($s) => [$s["geo"]["lon"] ?? null, $s["geo"]["lat"] ?? null, ["p95" => fuel_price($s["bensin95"] ?? "", 80, 900), "diesel" => fuel_price($s["diesel"] ?? "", 80, 900)], null], $d["stations"]);
}

/* ── Vorrat ─────────────────────────────────────────────────────────────── */

function fuel_refresh($id){
    $src = FUEL[$id];
    if (!is_dir(FUEL_DIR)) @mkdir(FUEL_DIR, 0775, true);
    $lock = @fopen(FUEL_DIR."/$id.lock", "c");
    if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) return;
    clearstatcache();
    $file = FUEL_DIR."/$id.json"; $tmp = [];
    if (is_file($file) && time() - filemtime($file) < $src["ttl"]) return;
    try {
        $ctx = stream_context_create(["http" => ["timeout" => 90, "header" => "User-Agent: WMap (https://app.wuefl.de/wmap/)\r\nAccept: application/json, text/csv, application/xml, */*\r\nAccept-Encoding: gzip\r\n"]]);
        foreach ($src["urls"] as $i => $url) {
            $tmp[] = $f = FUEL_DIR."/$id.$i.tmp";
            if (!@copy($url, $f, $ctx)) throw new Exception(preg_replace('/^.*:\s*/', '', (string)(error_get_last()["message"] ?? "")) ?: "keine Antwort");
            if ((string)file_get_contents($f, false, null, 0, 2) === "\x1f\x8b") { copy("compress.zlib://$f", "$f.x"); rename("$f.x", $f); }
        }
        [$w, $s, $e, $n] = $src["box"]; $out = [];
        foreach (("fuel_$id")($tmp) as [$lon, $lat, $p, $at]) {
            $p = array_filter($p);
            if ($p && $lon >= $w && $lon <= $e && $lat >= $s && $lat <= $n) $out[] = [round($lon, 5), round($lat, 5), $p, $at];
        }
        // Eine leere oder halbe Liste ersetzt keine gute
        if (count($out) < 50) throw new Exception("nur ".count($out)." Tankstellen");
        file_put_contents("$file.new", json_encode($out)); rename("$file.new", $file);
        @unlink(FUEL_DIR."/$id.err");
    } catch (Throwable $e) { file_put_contents(FUEL_DIR."/$id.err", mb_substr($e->getMessage(), 0, 200)); }
    foreach ($tmp as $f) @unlink($f);
    flock($lock, LOCK_UN);
}
/** → [Liste | null, veraltet?, Zeit des Abrufs] */
function fuel_load($id){
    $file = FUEL_DIR."/$id.json"; $err = FUEL_DIR."/$id.err";
    clearstatcache();
    $rest = is_file($err) && time() - filemtime($err) < FUEL_PAUSE;
    if (!is_file($file) || time() - filemtime($file) > FUEL[$id]["keep"]) return [null, !$rest, null];
    $t = filemtime($file);
    return [json_decode((string)file_get_contents($file), true) ?: [], time() - $t >= FUEL[$id]["ttl"] && !$rest, $t];
}

if (defined("FUEL_AS_LIBRARY")) return;

header("Access-Control-Allow-Origin: *");
header("Content-Type: application/json; charset=utf-8");
ini_set("memory_limit", "384M");
if (isset($_GET["status"])) {
    $out = [];
    foreach (FUEL as $id => $s) {
        $f = FUEL_DIR."/$id.json";
        $out[$id] = ["name" => $s["name"], "stations" => is_file($f) ? count(json_decode((string)file_get_contents($f), true) ?: []) : null, "age" => is_file($f) ? time() - filemtime($f) : null, "error" => @file_get_contents(FUEL_DIR."/$id.err") ?: null];
    }
    die(json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
}
$lat = fuel_num($_GET["lat"] ?? ""); $lon = fuel_num($_GET["lon"] ?? "");
if ($lat === null || $lon === null || abs($lat) > 85) { http_response_code(400); die(json_encode([1, "Ort fehlt"])); }
$answer = ["price" => null, "source" => null, "pending" => false]; $stale = [];
foreach (FUEL as $id => $s) {
    [$w, $so, $e, $n] = $s["box"];
    if ($lon < $w || $lon > $e || $lat < $so || $lat > $n) continue;
    [$list, $old, $when] = fuel_load($id);
    if ($old) $stale[] = $id;
    if ($list === null) { if ($old) $answer["pending"] = true; continue; }
    $best = FUEL_NEAR; $kx = 111320 * cos(deg2rad($lat));
    foreach ($list as [$x, $y, $p, $at]) {
        if (abs($y - $lat) > 0.002) continue;
        $d = hypot(($x - $lon) * $kx, ($y - $lat) * 111320);
        if ($d < $best) { $best = $d; $answer["price"] = $p + ["currency" => $s["currency"], "at" => $at ?? $when]; $answer["source"] = [$s["name"], $s["home"], $s["license"]]; }
    }
}
$text = json_encode($answer, JSON_UNESCAPED_UNICODE);
header($answer["pending"] ? "Cache-Control: no-store" : "Cache-Control: private, max-age=600");
$later = function_exists("fastcgi_finish_request") ? "fastcgi_finish_request" : (function_exists("litespeed_finish_request") ? "litespeed_finish_request" : null);
// Ohne „nach der Antwort“: Länge nennen, damit der Browser nicht auf das Nachladen wartet
if ($stale && !$later) { header("Content-Length: ".strlen($text)); header("Connection: close"); }
echo $text;
if ($stale) {
    if ($later) $later(); else { while (ob_get_level()) ob_end_flush(); flush(); }
    ignore_user_abort(true); set_time_limit(300);
    foreach ($stale as $id) fuel_refresh($id);
}
?>
