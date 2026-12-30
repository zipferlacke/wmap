<?php
/**
 * Overpass mit Zwischenspeicher: POST overpass.php, data=<Abfrage> – für Abfragen, die viele gleich stellen
 * (js/services/overpass.js, `share`). Die Antwort liegt einen Tag in data/overpass/ (Dateiname: Hash der Abfrage), der
 * nächste bekommt sie von hier, ohne dass ein Overpass-Server gefragt wird. X-WMap-Cache: hit | miss
 *
 *   Server      wie in der App: private.coffee und dresel.systems, dann VK Maps. overpass-api.de nicht – die App fragt
 *               ihn selbst, wenn hier nichts kommt (502). dresel.systems nur für `region` (die App kennt das Gebiet)
 *   Gespeichert nur vollständige Antworten bis OVERPASS_MAX, zusammen höchstens OVERPASS_DISK, die ältesten fallen weg
 *   Begrenzt    OVERPASS_PER_MINUTE Abfragen je Absender und Minute (Hash wie in proxy.php)
 *   Gezählt     overpass_hit / proxy:overpass (Counts) und je Server Erfolg, Fehler, Zeit (ProxyCalls) – ohne Inhalt
 */
require_once(__DIR__."/config.php");
$origin = $_SERVER["HTTP_ORIGIN"] ?? "";
header("Access-Control-Allow-Origin: ".($origin !== "" ? $origin : "*"));
header("Vary: Origin");
header("Access-Control-Allow-Methods: POST, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type");
if (($_SERVER["REQUEST_METHOD"] ?? "") === "OPTIONS") exit;
require_once(__DIR__."/database.php");
require_once(__DIR__."/api_stats.php");

const OVERPASS_SERVERS = ["https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const OVERPASS_REGIONS = ["api", "api-na", "api-ca", "api-sa", "api-as", "api-af", "api-oc"];
const OVERPASS_KEEP = 86400;
const OVERPASS_MAX = 12 * 1024 * 1024;
const OVERPASS_DISK = 300 * 1024 * 1024;
const OVERPASS_PER_MINUTE = 60;
const OVERPASS_TIMEOUT = 15;
const OVERPASS_PAUSE = 120;

function overpass_fail($status, $message){
    http_response_code($status);
    header("Content-Type: application/json; charset=utf-8");
    header("Cache-Control: no-store");
    die(json_encode([1, $message]));
}
function overpass_send($packed, $how){
    header("Content-Type: application/json; charset=utf-8");
    header("Cache-Control: private, max-age=3600");
    header("X-WMap-Cache: $how");
    // Gepackt weitergeben, wenn der Browser das kann – spart unterwegs Datenvolumen
    if (str_contains($_SERVER["HTTP_ACCEPT_ENCODING"] ?? "", "gzip") && !ini_get("zlib.output_compression")) {
        header("Content-Encoding: gzip");
        header("Vary: Origin, Accept-Encoding");
        echo $packed;
    } else echo gzdecode($packed);
    exit;
}

if (($_SERVER["REQUEST_METHOD"] ?? "GET") !== "POST") overpass_fail(405, "Falsche Methode");
$query = trim((string)($_POST["data"] ?? ""));
// Nur, was die App schickt: JSON, ohne Vergangenheit
if (strlen($query) > 4000 || !preg_match('/^\[out:json\]\[timeout:\d{1,2}\];/', $query)) overpass_fail(400, "Abfrage passt nicht");
$region = (string)($_POST["region"] ?? "");

$db_helper = new DB_Helper();
if ($db_helper->openDatabase()[0] == 1) overpass_fail(500, "Datenbank nicht erreichbar");

$dir = __DIR__."/data/overpass";
if (!is_dir($dir)) @mkdir($dir, 0775, true);
$file = "$dir/".hash("sha256", $query).".gz";
$age = is_file($file) ? time() - filemtime($file) : PHP_INT_MAX;
if ($age < OVERPASS_KEEP && ($packed = @file_get_contents($file)) && @gzdecode($packed) !== false) {
    count_up("overpass_hit");
    overpass_send($packed, "hit");
}

$minute = intdiv(time(), 60);
$who = substr(hash("sha256", ($_SERVER["REMOTE_ADDR"] ?? "")."|".gmdate("Y-m-d")), 0, 16);
$db_helper->execSql("INSERT INTO RateLimit (minute, who, n) VALUES (?, ?, 1) ON CONFLICT(minute, who) DO UPDATE SET n = n + 1", [$minute, $who], "rate");
$n = $db_helper->execSql("SELECT n FROM RateLimit WHERE minute = ? AND who = ?", [$minute, $who], "rate")[1][0]["n"] ?? 0;
if (random_int(1, 50) === 1) $db_helper->execSql("DELETE FROM RateLimit WHERE minute < ?", [$minute - 2], "rate");
if ($n > OVERPASS_PER_MINUTE) overpass_fail(429, "Zu viele Anfragen – bitte kurz warten");

[$main, $later] = OVERPASS_SERVERS;
$first = [$main];
if (in_array($region, OVERPASS_REGIONS, true)) $first[] = "https://ovp.dresel.systems/$region/interpreter";
shuffle($first);
$now = time();
$until = [];
foreach ($db_helper->execSql("SELECT server, until FROM ProxyState", [], "state")[1] ?? [] as $r) $until[$r["server"]] = (int)$r["until"];
// Wer gerade ausfällt, bleibt ganz außen vor – die App fragt dann selbst
$servers = array_slice(array_values(array_filter([...$first, $later], fn($s) => ($until[$s] ?? 0) <= $now)), 0, 2);

$record = function ($server, $ok, $ms, $error = null) use ($db_helper, $now) {
    $db_helper->execSql("INSERT INTO ProxyCalls (hour, service, server, ok, fail, ms) VALUES (?, 'overpass', ?, ?, ?, ?)
        ON CONFLICT(hour, service, server) DO UPDATE SET ok = ok + excluded.ok, fail = fail + excluded.fail, ms = ms + excluded.ms",
        [gmdate("Y-m-d H"), $server, $ok ? 1 : 0, $ok ? 0 : 1, $ok ? $ms : 0], "proxy");
    if ($ok) $db_helper->execSql("INSERT INTO ProxyState (server, until, last_ok) VALUES (?, 0, ?)
        ON CONFLICT(server) DO UPDATE SET until = 0, last_ok = excluded.last_ok", [$server, $now], "proxy");
    else $db_helper->execSql("INSERT INTO ProxyState (server, until, last_fail, error) VALUES (?, ?, ?, ?)
        ON CONFLICT(server) DO UPDATE SET until = excluded.until, last_fail = excluded.last_fail, error = excluded.error",
        [$server, $now + OVERPASS_PAUSE, $now, mb_substr((string)$error, 0, 200)], "proxy");
};

/** Platz schaffen: Abgelaufenes weg, dann die ältesten, bis es passt */
function overpass_clean($dir){
    $files = [];
    foreach (glob("$dir/*.gz*") ?: [] as $f) {
        if (time() - filemtime($f) > OVERPASS_KEEP) @unlink($f); else $files[$f] = filemtime($f);
    }
    asort($files);
    $size = array_sum(array_map("filesize", array_keys($files)));
    foreach (array_keys($files) as $f) {
        if ($size <= OVERPASS_DISK) break;
        $size -= filesize($f);
        @unlink($f);
    }
}

count_up("proxy:overpass");
set_time_limit(OVERPASS_TIMEOUT * 2 + 10);
$ctx = stream_context_create(["http" => [
    "method" => "POST", "timeout" => OVERPASS_TIMEOUT, "ignore_errors" => true,
    "header" => "User-Agent: WMap (https://app.wuefl.de/wmap/)\r\nReferer: https://app.wuefl.de/wmap/\r\nAccept: application/json\r\nContent-Type: application/x-www-form-urlencoded\r\n",
    "content" => http_build_query(["data" => $query]),
]]);
foreach ($servers as $server) {
    $t = microtime(true);
    $http_response_header = [];
    $body = @file_get_contents($server, false, $ctx, 0, OVERPASS_MAX + 1);
    $ms = (int)round((microtime(true) - $t) * 1000);
    $status = preg_match('#^HTTP/\S+\s+(\d{3})#', $http_response_header[0] ?? "", $m) ? (int)$m[1] : 0;
    // Die Abfrage selbst ist falsch: Dafür kann der Server nichts
    if ($status === 400) overpass_fail(400, "Abfrage passt nicht");
    // Ganz da? Ohne die Antwort zu zerlegen (das kostet bei großen viel Speicher): Overpass hängt eine Bemerkung hinten an
    $tail = is_string($body) ? rtrim(substr($body, -3000)) : "";
    if ($status !== 200 || strlen($body) > OVERPASS_MAX || !str_ends_with($tail, "}") || !str_contains(substr($body, 0, 2000), '"elements"') || preg_match('/"remark":\s*"runtime error/i', $tail)) {
        $record($server, false, $ms, $status !== 200 ? "HTTP $status" : "unvollständig");
        continue;
    }
    $record($server, true, $ms);
    $packed = gzencode($body, 6);
    // Erst daneben schreiben: Wer gleichzeitig liest, bekommt nie eine halbe Datei
    $part = "$file.".bin2hex(random_bytes(4));
    if (@file_put_contents($part, $packed) !== false) @rename($part, $file);
    if (random_int(1, 40) === 1) overpass_clean($dir);
    overpass_send($packed, "miss");
}
overpass_fail(502, "Kein Server erreichbar");
?>
