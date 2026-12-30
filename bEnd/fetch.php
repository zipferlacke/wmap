<?php
/**
 * Datei von einer fremden Adresse für den Browser holen: Der darf sie nur selbst lesen, wenn ihr Server es erlaubt (CORS).
 * WMap fragt hier erst, wenn es direkt nicht geht; die App holt sie selbst (js/services/fetch.js, src-tauri/src/fetch.rs).
 * Gespeichert wird nichts davon, protokolliert auch nicht.
 *
 * POST { url, what }   what: map | ext
 * POST { id, key, check? }   (check: Probe beim Anlegen, zählt nicht) verschleierte Adresse (bEnd/api_maps.php, Art „ziel“): Nur dieser Server erfährt sie, und nur für
 *                      diesen Abruf – der Schlüssel steht im Link hinter #. In der Antwort steht sie nie, auch nicht in
 *                      Fehlern; kommt der Servername in der Datei selbst vor, wird er ersetzt.
 * Antwort: die Datei. Fehler: { error: Kürzel, status } – Texte unter fetch.error
 *
 * Grenzen: nur von der eigenen Seite und der App, PER_MINUTE je Besucher, sonst siehe fetch_lib.php.
 */
declare(strict_types=1);

require_once(__DIR__."/fetch_lib.php");
const PER_MINUTE = 30;

header("Cache-Control: no-store");
header("X-Content-Type-Options: nosniff");

function fail(int $http, string $code, int $status = 0): never {
    http_response_code($http);
    header("Content-Type: application/json; charset=utf-8");
    echo json_encode(["error" => $code] + ($status ? ["status" => $status] : []));
    exit;
}

$app = in_array($_SERVER["HTTP_ORIGIN"] ?? "", ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"], true);
if ($app) { header("Access-Control-Allow-Origin: ".$_SERVER["HTTP_ORIGIN"]); header("Vary: Origin"); }
if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") fail(405, "bad_request");
// Fremde Seiten: alte Browser schicken kein Sec-Fetch-Site, bei POST aber immer einen Origin
$origin = parse_url($_SERVER["HTTP_ORIGIN"] ?? "", PHP_URL_HOST);
$here = parse_url("http://".($_SERVER["HTTP_HOST"] ?? ""), PHP_URL_HOST);
if (!$app && (($_SERVER["HTTP_SEC_FETCH_SITE"] ?? "same-origin") !== "same-origin" || ($origin && $origin !== $here))) fail(403, "bad_request");

require_once(__DIR__."/config.php");
require_once(__DIR__."/database.php");
require_once(__DIR__."/api_maps.php");
$db_helper = new DB_Helper();
if ($db_helper->openDatabase()[0] != 0) fail(503, "offline");
$minute = intdiv(time(), 60);
$who = "fetch:".substr(hash("sha256", ($_SERVER["REMOTE_ADDR"] ?? "").date("Y-m-d")), 0, 20);
$db_helper->execSql("INSERT INTO RateLimit (minute, who, n) VALUES (?, ?, 1) ON CONFLICT(minute, who) DO UPDATE SET n = n + 1", [$minute, $who], "rate");
if ((int)($db_helper->execSql("SELECT n FROM RateLimit WHERE minute = ? AND who = ?", [$minute, $who], "rate")[1][0]["n"] ?? 0) > PER_MINUTE) fail(429, "too_many");

$id = (string)($_POST["id"] ?? "");
if ($id !== "") {
    $url = map_target($id, (string)($_POST["key"] ?? ""));
    if ($url === null) fail(404, "expired");
    [$err, $body] = fetch_public($url);
    // Warum genau, erfährt nur der Ersteller (er prüft seine Adresse selbst)
    if ($err !== null) fail(502, $err === "gone" ? "gone" : "hidden");
    $body = is_map_file($body) ? $body : (map_in_page($body, page_id($url)) ?? fail(415, "not_map"));
    if (!str_starts_with($body, "PK")) $body = hide_host($body, (string)parse_url($url, PHP_URL_HOST));
    if (empty($_POST["check"])) map_seen($id);
    // Wie lange der Link noch gilt – das zeigt WMap bei der Karte an
    header("X-WMap-Expires: ".(int)(map_row($id)["expires"] ?? 0));
    if ($app) header("Access-Control-Expose-Headers: X-WMap-Expires");
} else {
    $url = trim((string)($_POST["url"] ?? ""));
    [$err, $body] = fetch_public($url);
    if ($err !== null) fail($err === "gone" ? 404 : 502, $err, (int)$body);
    if (($_POST["what"] ?? "map") === "ext") { if (!is_extension_file($url, $body)) fail(415, "not_map"); }
    elseif (!is_map_file($body)) $body = map_in_page($body, page_id($url)) ?? fail(415, "not_map");
}

// Nie als Webseite ausliefern
header("Content-Type: application/octet-stream");
header("Content-Disposition: attachment");
header("Content-Length: ".strlen($body));
echo $body;

/** Kennung der Karte auf einer Webseite: der Teil hinter # */
function page_id(string $url): string { return rawurldecode((string)parse_url($url, PHP_URL_FRAGMENT)); }

/** Servername in der Datei selbst (Kartenbilder, Links): ersetzen */
function hide_host(string $body, string $host): string {
    $host = trim($host, "[]");
    return $host === "" ? $body : str_ireplace($host, "verborgen.invalid", $body);
}
