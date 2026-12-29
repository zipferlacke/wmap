<?php
/**
 * Reicht Anfragen an eine Cloud (WebDAV: Nextcloud, HiDrive …) weiter. Browser dürfen sie nicht direkt ansprechen (CORS).
 * Gespeichert und protokolliert wird nichts davon – weder Zugangsdaten noch Dateien (js/data/cloud.js, Vorbild: MusicTrack).
 *
 * POST mit den Kopfzeilen
 *   X-Dav-Method  PROPFIND | GET | PUT | MKCOL | MOVE | DELETE | SHARE (Nextcloud: Freigabelink für eine Datei, nur lesen)
 *   X-Dav-Url     https://…
 *   X-Dav-Auth    base64(Nutzer:Passwort)
 *   X-Dav-Etag    nur PUT: die Fassung, die ersetzt werden darf. „*new“: die Datei darf es noch nicht geben. Fehlt es: egal
 *   X-Dav-Target  MOVE: neue Adresse auf demselben Server; SHARE: Pfad der Datei (%-kodiert)
 * Antwort: der Inhalt; bei PUT { etag, modified } (ms). Fehler: { error: Kürzel } – Texte dazu unter sync.cloud.error
 *
 * Grenzen: nur von der eigenen Seite und der App, nur https auf dem normalen Port, keine Ziele im eigenen Netz, höchstens MAX_BYTES,
 * endgültig gelöscht wird nur im Papierkorb von WMap, je Absender und Minute PER_MINUTE Anfragen und WRONG_PER_MINUTE
 * abgelehnte Anmeldungen (sonst sperrt die Cloud irgendwann diesen Server – und damit alle).
 */
declare(strict_types=1);

const MAX_BYTES = 30 * 1024 * 1024;
const TIMEOUT_SECONDS = 40;
const PER_MINUTE = 1500;
const WRONG_PER_MINUTE = 8;

header("Cache-Control: no-store");
header("X-Content-Type-Options: nosniff");

function fail(int $status, string $code, array $more = []): never {
    http_response_code($status);
    header("Content-Type: application/json; charset=utf-8");
    echo json_encode(["error" => $code] + $more, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

// Eigene Kopfzeilen kann eine fremde Seite ohne CORS-Freigabe nicht setzen – die hat nur die App (ihre Seiten liegen
// auf dem Gerät und kommen von diesen Adressen)
$app = in_array($_SERVER["HTTP_ORIGIN"] ?? "", ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"], true);
if ($app) {
    header("Access-Control-Allow-Origin: ".$_SERVER["HTTP_ORIGIN"]);
    header("Vary: Origin");
    header("Access-Control-Allow-Methods: POST");
    header("Access-Control-Allow-Headers: Content-Type, X-Dav-Method, X-Dav-Url, X-Dav-Auth, X-Dav-Etag, X-Dav-Target");
    header("Access-Control-Max-Age: 7200");
    if (($_SERVER["REQUEST_METHOD"] ?? "") === "OPTIONS") exit;
}
if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") fail(405, "bad_request");
if (!$app && ($_SERVER["HTTP_SEC_FETCH_SITE"] ?? "same-origin") !== "same-origin") fail(403, "bad_request");

$method = $_SERVER["HTTP_X_DAV_METHOD"] ?? "";
if (!in_array($method, ["PROPFIND", "GET", "PUT", "MKCOL", "MOVE", "DELETE", "SHARE"], true)) fail(400, "bad_request");
$url = $_SERVER["HTTP_X_DAV_URL"] ?? "";
$parts = parse_url($url);
if (!$parts || ($parts["scheme"] ?? "") !== "https" || empty($parts["host"])) fail(400, "https");
if (isset($parts["user"]) || isset($parts["pass"]) || ($parts["port"] ?? 443) !== 443 || preg_match('/[\x00-\x20\x7f]/', $url)) fail(400, "address");

// Endgültig löschen: nur ein einzelner Eintrag direkt im Papierkorb
if ($method === "DELETE" && (!preg_match('~/\.wmap/Papierkorb/([^/]+)$~', $parts["path"] ?? "", $m)
    || preg_match('~^\.+$|[/\\\\]~', rawurldecode($m[1])) || isset($parts["query"]))) fail(400, "bad_request");

$target = $_SERVER["HTTP_X_DAV_TARGET"] ?? "";
if ($method === "MOVE") {
    // Die Zugangsdaten gelten nur für diesen einen Server
    $origin = "https://".$parts["host"].(isset($parts["port"]) ? ":443" : "")."/";
    if (stripos($target, $origin) !== 0 || preg_match('/[\x00-\x20\x7f]/', $target)) fail(400, "address");
}

// Freigeben: nur an der Schnittstelle von Nextcloud dafür, und nur zum Lesen
if ($method === "SHARE" && (!str_ends_with($parts["path"] ?? "", "/ocs/v2.php/apps/files_sharing/api/v1/shares") || isset($parts["query"]) || $target === "")) fail(400, "bad_request");

// Wie oft? Dieselbe Tabelle wie proxy.php. Ohne Datenbank geht es ohne Grenze weiter
$count = null;
try {
    require_once(__DIR__."/database.php");
    $db_helper = new DB_Helper();
    if ($db_helper->openDatabase()[0] == 0) {
        $minute = intdiv(time(), 60);
        $me = substr(hash("sha256", ($_SERVER["REMOTE_ADDR"] ?? "").date("Y-m-d")), 0, 20);
        $count = function (string $what, int $add) use ($db_helper, $minute, $me): int {
            $who = "$what:$me";
            if ($add) $db_helper->execSql("INSERT INTO RateLimit (minute, who, n) VALUES (?, ?, 1) ON CONFLICT(minute, who) DO UPDATE SET n = n + 1", [$minute, $who], "rate");
            return (int)($db_helper->execSql("SELECT n FROM RateLimit WHERE minute = ? AND who = ?", [$minute, $who], "rate")[1][0]["n"] ?? 0);
        };
        if ($count("dav", 1) > PER_MINUTE || $count("davno", 0) >= WRONG_PER_MINUTE) fail(429, "too_many");
    }
} catch (Throwable $e) { $count = null; }

// Keine Ziele im eigenen Netz. Die geprüfte Adresse wird für die Verbindung festgehalten, damit der Name zwischen
// Prüfung und Abruf nicht umgebogen werden kann
$host = trim($parts["host"], "[]");
$addresses = [];
if (filter_var($host, FILTER_VALIDATE_IP)) $addresses[] = $host;
else foreach (@dns_get_record($host, DNS_A | DNS_AAAA) ?: [] as $r) $addresses[] = $r["ip"] ?? $r["ipv6"] ?? "";
$addresses = array_values(array_filter($addresses));
if (!$addresses) fail(502, "not_found_server");
foreach ($addresses as $a) {
    if (!filter_var($a, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)
        || preg_match('/^(100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|22[4-9]\.|23\d\.|::|64:ff9b:|2002:|ff)/i', $a)) fail(403, "private");
}
$pinned = implode(",", array_map(fn($a) => str_contains($a, ":") ? "[$a]" : $a, $addresses));

$auth = base64_decode($_SERVER["HTTP_X_DAV_AUTH"] ?? "", true);
$common = ["X-Requested-With: XMLHttpRequest"];
if ($auth) $common[] = "Authorization: Basic ".base64_encode($auth);

const PROPS = '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getetag/><d:getlastmodified/><d:getcontentlength/></d:prop></d:propfind>';

/** Eine Anfrage an die Cloud → [Status (0: keine Verbindung), Inhalt, Kopfzeilen klein geschrieben] */
function dav(string $method, string $url, array $headers, ?string $body = null): array {
    global $host, $pinned;
    $curl = curl_init($url);
    $out = ""; $got = []; $large = false;
    curl_setopt_array($curl, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_RESOLVE => ["$host:443:$pinned"],
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => TIMEOUT_SECONDS,
        CURLOPT_PROXY => "",
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_HEADERFUNCTION => function ($c, string $line) use (&$got): int {
            $p = explode(":", $line, 2);
            if (count($p) === 2) $got[strtolower(trim($p[0]))] = trim($p[1]);
            return strlen($line);
        },
        CURLOPT_WRITEFUNCTION => function ($c, string $chunk) use (&$out, &$large): int {
            if (strlen($out) + strlen($chunk) > MAX_BYTES) { $large = true; return 0; }
            $out .= $chunk;
            return strlen($chunk);
        },
    ]);
    if ($body !== null) curl_setopt($curl, CURLOPT_POSTFIELDS, $body);
    $ok = curl_exec($curl);
    if ($large) fail(413, "large");
    return [$ok ? (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE) : 0, $out, $got];
}

$headers = $common;
$body = null;
if ($method === "PROPFIND") {
    array_push($headers, "Depth: 1", "Content-Type: application/xml; charset=utf-8");
    $body = PROPS;
}
if ($method === "PUT") {
    $body = file_get_contents("php://input", false, null, 0, MAX_BYTES + 1);
    // Zu große Anfragen kommen leer an, wenn post_max_size sie abgeschnitten hat
    if (strlen($body) > MAX_BYTES || strlen($body) !== (int)($_SERVER["CONTENT_LENGTH"] ?? 0)) fail(413, "large");
    $etag = $_SERVER["HTTP_X_DAV_ETAG"] ?? "";
    if (preg_match('/[\x00-\x1f"\x7f]/', $etag)) fail(400, "bad_request");
    if ($etag === "*new") $headers[] = "If-None-Match: *";
    elseif ($etag !== "") $headers[] = "If-Match: \"$etag\"";
    array_push($headers, "Content-Type: application/octet-stream", "Expect:");
}
if ($method === "MOVE") array_push($headers, "Destination: $target", "Overwrite: F");

if ($method === "SHARE") {
    array_push($headers, "OCS-APIRequest: true", "Accept: application/json", "Content-Type: application/x-www-form-urlencoded");
    $url .= "?format=json";
    $body = http_build_query(["path" => rawurldecode($target), "shareType" => "3", "permissions" => "1"]);
}

[$status, $answer, $got] = dav($method === "SHARE" ? "POST" : $method, $url, $headers, $body);
$writing = !in_array($method, ["PROPFIND", "GET", "SHARE"], true);
if ($status === 0) fail(502, "offline");
if ($status === 401 || ($status === 403 && !$writing)) { if ($count) $count("davno", 1); fail(401, "denied"); }
if ($status === 503 && (($got["x-nextcloud-maintenance-mode"] ?? "") === "1" || stripos($answer, "maintenance mode") !== false)) fail(502, "maintenance");
$codes = [403 => "readonly", 404 => "missing", 409 => "no_parent", 412 => $method === "MOVE" ? "exists" : "changed", 423 => "locked", 507 => "full"];
if ($status === 405 && $method === "MKCOL") fail(405, "exists");
if (isset($codes[$status])) fail($status, $codes[$status]);
if ($status < 200 || $status >= 300) fail(502, "status", ["status" => $status]);

if ($method === "PUT") {
    // Neue Fassung und Zeit gleich mitgeben – der Abgleich erkennt daran seine eigene Datei wieder
    $clean = fn(string $e): string => preg_replace('/-gzip$/', '', trim(preg_replace('/^W\//', '', $e), '" '));
    [$s, $xml] = dav("PROPFIND", $url, [...$common, "Depth: 0", "Content-Type: application/xml; charset=utf-8"], PROPS);
    $find = fn(string $name): string => $s >= 200 && $s < 300 && preg_match("~<(?:[\\w-]+:)?$name\\b[^>]*>([^<]*)<~i", $xml, $m) ? html_entity_decode($m[1], ENT_QUOTES | ENT_XML1, "UTF-8") : "";
    $answer = json_encode(["etag" => $clean($find("getetag") ?: ($got["oc-etag"] ?? $got["etag"] ?? "")), "modified" => (strtotime($find("getlastmodified")) ?: 0) * 1000]);
} elseif ($writing) $answer = "";

// Nie als Webseite ausliefern
header("Content-Type: application/octet-stream");
header("Content-Disposition: attachment");
header("Content-Length: ".strlen($answer));
echo $answer;
