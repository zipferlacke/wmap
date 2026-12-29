<?php
/**
 * Öffentliche https-Adresse sicher abrufen – für bEnd/fetch.php. Nur https auf dem normalen Port, keine Ziele im eigenen
 * Netz (jede Weiterleitung wird neu geprüft), höchstens FETCH_MAX Bytes, nur Kartendateien und Erweiterungen.
 */

const FETCH_MAX = 12000000;      // Die Datei liegt dabei im Arbeitsspeicher; dieselbe Zahl in js/services/fetch.js
const EXTENSION_MAX = 10000000;  // MAX_CODE in js/extensions/manage.js
const FETCH_HOPS = 5;

/** Gehört die IP ins Internet? */
function public_ip(string $a): bool {
    return (bool)filter_var($a, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)
        && !preg_match('/^(100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|192\.0\.0\.|198\.1[89]\.|22[4-9]\.|23\d\.|::|64:ff9b:|2001:0?db8:|2002:|ff)/i', $a);
}

/** Adresse prüfen → [null, Server, [IPs]] oder [Kürzel] */
function check_address(string $url): array {
    $p = parse_url($url);
    if (!$p || strtolower($p["scheme"] ?? "") !== "https" || empty($p["host"])) return ["https"];
    if (isset($p["user"]) || isset($p["pass"]) || ($p["port"] ?? 443) !== 443 || strlen($url) > 2000 || preg_match('/[\x00-\x20\x7f\\\\]/', $url)) return ["address"];
    $host = trim($p["host"], "[]");
    $ips = [];
    if (filter_var($host, FILTER_VALIDATE_IP)) $ips[] = $host;
    elseif (function_exists("fetch_test_dns")) $ips = fetch_test_dns($host);
    else foreach (@dns_get_record($host, DNS_A | DNS_AAAA) ?: [] as $r) $ips[] = $r["ip"] ?? $r["ipv6"] ?? "";
    $ips = array_values(array_filter($ips));
    if (!$ips) return ["not_found_server"];
    foreach ($ips as $ip) if (!public_ip($ip)) return ["private"];
    return [null, $host, $ips];
}

/** Ziel einer Weiterleitung */
function join_url(string $from, string $to): string {
    $p = parse_url($from);
    if (preg_match('~^[a-z][a-z0-9+.-]*:~i', $to)) return $to;
    if (str_starts_with($to, "//")) return "https:".$to;
    if (str_starts_with($to, "/")) return "https://".$p["host"].$to;
    return "https://".$p["host"].preg_replace('~[^/]*$~', '', $p["path"] ?? "/").$to;
}

/** Ein Abruf ohne Weiterleitung → [Status (0: keine Verbindung), Inhalt, Location, zu groß] */
function fetch_once(string $url, string $host, array $ips): array {
    // Nur für Tests: php -d auto_prepend_file=… (test/fetch_stub.php)
    if (function_exists("fetch_test_once")) return fetch_test_once($url);
    $out = ""; $to = ""; $large = false;
    $curl = curl_init($url);
    curl_setopt_array($curl, [
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_FOLLOWLOCATION => false,
        // Die geprüfte IP festhalten, damit der Name bis zum Abruf nicht umgebogen werden kann
        CURLOPT_RESOLVE => ["$host:443:".implode(",", array_map(fn($a) => str_contains($a, ":") ? "[$a]" : $a, $ips))],
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 25,
        CURLOPT_PROXY => "",
        CURLOPT_ENCODING => "",
        CURLOPT_USERAGENT => "WMap (+https://wuefl.de/wmap)",
        CURLOPT_HEADERFUNCTION => function ($c, string $line) use (&$to): int {
            if (stripos($line, "location:") === 0) $to = trim(substr($line, 9));
            return strlen($line);
        },
        CURLOPT_WRITEFUNCTION => function ($c, string $chunk) use (&$out, &$large): int {
            if (strlen($out) + strlen($chunk) > FETCH_MAX) { $large = true; return 0; }
            $out .= $chunk;
            return strlen($chunk);
        },
    ]);
    $ok = curl_exec($curl);
    return [$ok || $large ? (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE) : 0, $out, $to, $large];
}

/** Datei holen → [null, Inhalt] oder [Kürzel, Status] */
function fetch_public(string $url): array {
    $url = preg_replace('/#.*$/s', '', $url);
    for ($i = 0; $i <= FETCH_HOPS; $i++) {
        $ok = check_address($url);
        if ($ok[0] !== null) return [$ok[0], 0];
        [$status, $body, $to, $large] = fetch_once($url, $ok[1], $ok[2]);
        if ($large) return ["too_big", 0];
        if ($status === 0) return ["offline", 0];
        if (in_array($status, [301, 302, 303, 307, 308], true) && $to !== "") { $url = join_url($url, preg_replace('/#.*$/', '', $to)); continue; }
        if ($status === 404 || $status === 410) return ["gone", $status];
        if ($status < 200 || $status >= 300) return ["status", $status];
        return [null, $body];
    }
    return ["address", 0];
}

/** Ist das eine Karte (GeoJSON, KML, KMZ, CSV mit Koordinaten)? Alles andere reicht der Server nicht durch */
function is_map_file(string $body): bool {
    if (str_starts_with($body, "PK\x03\x04")) return stripos($body, ".kml") !== false;
    $s = ltrim(preg_replace('/^\xEF\xBB\xBF/', '', $body));
    if ($s === "") return false;
    if ($s[0] === "<") return (bool)preg_match('/<([\w-]+:)?kml\b/i', substr($s, 0, 4000));
    if ($s[0] === "{") {
        $o = json_decode($s, true, 64);
        return is_array($o) && in_array($o["type"] ?? "", ["FeatureCollection", "Feature", "GeometryCollection", "Point", "MultiPoint", "LineString", "MultiLineString", "Polygon", "MultiPolygon"], true);
    }
    $cols = array_map(fn($c) => trim($c, " \"\r"), preg_split('/[;\t,]/', strtok($s, "\n")));
    return (bool)preg_grep('/^(lat|latitude|breite|breitengrad|geo_?lat|y)$/iu', $cols) && (bool)preg_grep('/^(lon|lng|long|longitude|l(ä|ae)nge|l(ä|ae)ngengrad|geo_?lon|x)$/iu', $cols);
}
/** Karte, die in einer Webseite steht (karte-einbetten.js): <script type="application/geo+json" data-wmap="Kennung"> → nur dieser Teil oder null */
function map_in_page(string $body, string $id = ""): ?string {
    if (strlen($body) > 5000000 || !preg_match_all('~<script\b([^>]*)>(.*?)</script>~is', $body, $m, PREG_SET_ORDER)) return null;
    $first = null;
    foreach ($m as [, $attr, $json]) {
        if (stripos($attr, "application/geo+json") === false || !preg_match('~data-wmap(?:\s*=\s*["\']?([^"\'\s>]*))?~i', $attr, $a) || !is_map_file($json)) continue;
        if ($id !== "" && ($a[1] ?? "") === $id) return trim($json);
        $first ??= trim($json);
    }
    return $first;
}
/** Teil einer Erweiterung: ihre Beschreibung (JSON mit script) oder ein JavaScript – nie eine Webseite */
function is_extension_file(string $url, string $body): bool {
    $path = parse_url($url, PHP_URL_PATH) ?? "";
    if (strlen($body) > EXTENSION_MAX || !mb_check_encoding($body, "UTF-8")) return false;
    if (preg_match('/\.json$/i', $path)) return is_array($o = json_decode($body, true, 32)) && is_string($o["script"] ?? null);
    return preg_match('/\.m?js$/i', $path) && !str_starts_with(ltrim($body), "<");
}
