<?php
/**
 * Speisekarte eines Restaurants von seiner eigenen Website, damit WMap sie selbst zeigen kann (js/app/menu.js).
 *   GET menu.php?site=<website>[&menu=<website:menu>]
 *     → { kind: 'items', url, title, sections: [{ title, items: [{ name, text, price }] }], photo }    Gerichte gelesen
 *       { kind: 'files', url, files: [{ type: 'pdf'|'image', url, label, get }], photo }               PDF oder Bild; `get`: menu.php?file=…
 *       { kind: 'page', url, photo }                                                                   Karte gefunden, nicht lesbar
 *       { kind: 'none', photo }
 *   GET menu.php?file=<adresse>&sig=<unterschrift>   → die Datei selbst (PDF), für pdf.js
 *
 * Gesucht wird erst nach strukturierten Daten (schema.org Menu), dann nach Zeilen mit Preis, sonst nach PDF oder Bild. Höchstens
 * vier Seiten je Restaurant. Gemerkt wird nur kurz (MENU_TTL), damit nicht jeder Nutzer die Website neu abruft; angezeigt wird die
 * Karte immer mit Verweis auf die Quelle.
 *
 * Sicher gegen Missbrauch als Schlupfloch: nur http(s) auf den üblichen Ports, nur öffentliche Adressen (der geprüfte Server wird
 * auch benutzt, jede Weiterleitung neu geprüft), Größe und Zeit begrenzt, je Absender begrenzt. Zurück kommt nie die Seite selbst,
 * Dateien nur, wenn dieser Server sie vorher gefunden und unterschrieben hat.
 */
require_once(__DIR__."/config.php");

const MENU_DIR = __DIR__."/data/menu";
const MENU_TTL = 86400;
const MENU_PAGES = 4;
const MENU_HTML = 3000000;
const MENU_FILE = 20000000;
const MENU_PER_MINUTE = 30;
const MENU_AGENT = "Mozilla/5.0 (compatible; WMap; +https://app.wuefl.de/wmap/)";

/* ── Abruf ──────────────────────────────────────────────────────────────── */

function menu_public($ip){ return (bool)filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) && !preg_match('/^(::|64:ff9b|2002:|2001:0?:|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|192\.0\.|198\.1[89]\.|22[4-9]\.|23\d\.)/i', $ip); }
/** Adresse prüfen → [Adresse, Host, Port, IP] oder null */
function menu_target($url){
    $u = parse_url($url); $scheme = strtolower($u["scheme"] ?? ""); $host = strtolower(trim($u["host"] ?? "", "[]."));
    if (!in_array($scheme, ["http", "https"], true) || $host === "" || isset($u["user"]) || strlen($url) > 1500) return null;
    $port = $u["port"] ?? ($scheme === "https" ? 443 : 80);
    if (!in_array($port, [80, 443], true) && !defined("MENU_TEST_PORT")) return null;
    if (defined("MENU_TEST_PORT") && $port === MENU_TEST_PORT) return [$url, $host, $port, "127.0.0.1"];
    if (filter_var($host, FILTER_VALIDATE_IP)) $ips = [$host];
    else {
        if (!str_contains($host, ".")) return null;
        $ips = array_merge(array_column(@dns_get_record($host, DNS_A) ?: [], "ip"), array_column(@dns_get_record($host, DNS_AAAA) ?: [], "ipv6"));
        if (!$ips && ($ip = gethostbyname($host)) !== $host) $ips = [$ip];
    }
    if (!$ips) return null;
    foreach ($ips as $ip) if (!menu_public($ip)) return null;
    return [$url, $host, $port, $ips[0]];
}
/** → [Inhalt, Art (Content-Type), endgültige Adresse] oder null */
function menu_get($url, $max = MENU_HTML, $timeout = 10){
    for ($hop = 0; $hop < 5; $hop++) {
        $t = menu_target($url);
        if (!$t) return null;
        [, $host, $port, $ip] = $t;
        $body = ""; $next = null;
        $c = curl_init(preg_replace('/#.*$/', '', $url));
        curl_setopt_array($c, [
            CURLOPT_RESOLVE => ["$host:$port:".(str_contains($ip, ":") ? "[$ip]" : $ip)], CURLOPT_PROXY => defined("MENU_TEST_PORT") ? "" : null, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_TIMEOUT => $timeout, CURLOPT_ENCODING => "", CURLOPT_USERAGENT => MENU_AGENT,
            CURLOPT_HTTPHEADER => ["Accept: text/html,application/pdf,image/*;q=0.9,*/*;q=0.5", "Accept-Language: ".(preg_match('/^[a-z]{2}/i', $_SERVER["HTTP_ACCEPT_LANGUAGE"] ?? "", $m) ? strtolower($m[0]) : "de").",en;q=0.7"],
            CURLOPT_HEADERFUNCTION => function ($c, $h) use (&$next) { if (preg_match('/^location:\s*(\S+)/i', $h, $m)) $next = $m[1]; return strlen($h); },
            CURLOPT_WRITEFUNCTION => function ($c, $part) use (&$body, $max) { $body .= $part; return strlen($body) > $max ? 0 : strlen($part); },
        ]);
        curl_exec($c);
        $code = curl_getinfo($c, CURLINFO_RESPONSE_CODE); $type = strtolower((string)curl_getinfo($c, CURLINFO_CONTENT_TYPE)); $err = curl_errno($c);
        curl_close($c);
        if ($code >= 300 && $code < 400 && $next) { $url = menu_abs($next, $url); continue; }
        return $code === 200 && !$err && $body !== "" ? [$body, $type, $url] : null;
    }
    return null;
}
/** Verweis auf einer Seite → vollständige Adresse */
function menu_abs($href, $base){
    $href = trim(html_entity_decode($href, ENT_QUOTES | ENT_HTML5));
    if (preg_match('#^https?://#i', $href)) return menu_enc($href);
    $b = parse_url($base); $root = $b["scheme"]."://".$b["host"].(isset($b["port"]) ? ":".$b["port"] : "");
    if (str_starts_with($href, "//")) return menu_enc($b["scheme"].":".$href);
    if (str_starts_with($href, "/")) return menu_enc($root.$href);
    if (str_starts_with($href, "?")) return menu_enc($root.($b["path"] ?? "/").$href);
    $dir = preg_replace('#[^/]*$#', '', $b["path"] ?? "/") ?: "/"; $out = [];
    foreach (explode("/", $dir.$href) as $p) { if ($p === "..") array_pop($out); elseif ($p !== ".") $out[] = $p; }
    return menu_enc($root."/".ltrim(implode("/", $out), "/"));
}
/** Leerzeichen und Umlaute in Adressen („Speisekarte März.pdf“) */
function menu_enc($u){ return preg_replace_callback('/[^\x21-\x7e]/', fn($m) => rawurlencode($m[0]), $u); }

/* ── Lesen ──────────────────────────────────────────────────────────────── */

// Sicher eine Karte – und Wörter, die es nur vielleicht meinen
const MENU_SURE = '/speise.?karte|speisen(?!be)|getr(ä|ae)nke.?karte|abendkarte|tageskarte|mittagskarte|wochenkarte|men(ü|ue).?karte|food.?menu|dinner.?menu|lunch.?menu|our.?menu|menukaart|menukort|spisekort|spisekarte|matmeny|matsedel|j(í|i)deln(í|i)|jad(ł|l)ospis|la.?carte|carta.?(de.?)?(menu|comida)|men(ù|u).?ristorante|ruokalista|jelovnik|(é|e)tlap/iu';
const MENU_MAYBE = '/\b(men(u|ü|ù|ú|ue)s?|meny|karte|carte|carta|kaart|kort|essen|speisen|food|gerichte|k(ü|ue)che|mittagstisch|lunch|pizza)\b/iu';
const MENU_NOT = '/gutschein|voucher|landkarte|anfahrt|kontakt|impressum|datenschutz|privacy|allergen|catering|geschenk|kreditkarte|karriere|cookie|login|facebook|instagram|google|tripadvisor|sitemap|wp-login|mailto:|tel:/iu';
const MENU_PRICE = '/(?<![\d.,:\/])(?:(?:€|EUR|CHF|£|\$)\s*(\d{1,3}(?:[.,]\d{1,2})?)|(\d{1,3}[.,]\d{2})(?:\s*(?:€|EUR|CHF|kr\.?|zł|£|\$|,-))?|(\d{1,4})\s*(?:€|EUR|CHF|kr\.?|zł|,-))(?![\d:%]|\s*(?:Uhr|h\b|l\b|cl\b|ml\b|km\b|m²))/iu';

function menu_dom($html, $type){
    if (!preg_match('/charset=["\']?([\w-]+)/i', $type, $m) && !preg_match('/<meta[^>]+charset=["\']?([\w-]+)/i', substr($html, 0, 4000), $m)) $m = [0, "UTF-8"];
    // Wie Browser: ISO-8859-1 heißt Windows-1252; behauptetes UTF-8, das keines ist, auch
    $set = strtoupper($m[1]); if (in_array($set, ["ISO-8859-1", "LATIN1", "US-ASCII"], true) || ($set === "UTF-8" && !mb_check_encoding($html, "UTF-8"))) $set = "Windows-1252";
    try { $text = mb_convert_encoding($html, "UTF-8", $set); } catch (ValueError $e) { $text = mb_convert_encoding($html, "UTF-8", "Windows-1252"); }
    $doc = new DOMDocument();
    @$doc->loadHTML('<?xml encoding="UTF-8">'.preg_replace('/<meta[^>]+charset[^>]*>/i', '', $text), LIBXML_NOERROR | LIBXML_NOWARNING | LIBXML_NONET);
    return $doc;
}
function menu_text($s, $max = 400){ return mb_substr(trim(preg_replace('/[\s\x{00a0}\x{200b}]+/u', ' ', (string)$s)), 0, $max); }

/** schema.org: Menu/hasMenu mit hasMenuSection und hasMenuItem → [Abschnitte, Adresse der Karte] */
function menu_ld($doc){
    $sections = []; $link = null;
    $list = fn($x) => is_array($x) ? (array_is_list($x) ? $x : [$x]) : ($x === null ? [] : [$x]);
    $item = function ($i) use ($list) {
        $o = $list($i["offers"] ?? null)[0] ?? []; $p = is_array($o) ? ($o["price"] ?? "") : "";
        $c = is_array($o) ? ($o["priceCurrency"] ?? "") : "";
        return ["name" => menu_text($i["name"] ?? "", 160), "text" => menu_text($i["description"] ?? ""), "price" => $p === "" ? "" : str_replace(".", ",", is_numeric($p) ? number_format((float)$p, 2, ".", "") : (string)$p).($c === "EUR" || $c === "" ? " €" : " $c")];
    };
    $walk = function ($n, $depth = 0) use (&$walk, &$sections, &$link, $list, $item) {
        if (!is_array($n) || $depth > 12) return;
        if (isset($n["hasMenuItem"])) {
            $items = array_values(array_filter(array_map(fn($i) => is_array($i) ? $item($i) : null, $list($n["hasMenuItem"])), fn($i) => $i && $i["name"] !== ""));
            if ($items) $sections[] = ["title" => menu_text($n["name"] ?? "", 120), "items" => $items];
        }
        foreach (["hasMenu", "menu"] as $k) if (is_string($n[$k] ?? null) && preg_match('#^https?://#', $n[$k])) $link ??= $n[$k];
        foreach ($n as $v) if (is_array($v)) $walk($v, $depth + 1);
    };
    foreach ((new DOMXPath($doc))->query('//script[@type="application/ld+json"]') as $s) { $j = json_decode(trim($s->textContent), true); if ($j) $walk($j); }
    return [$sections, $link];
}

/** Sichtbarer Text in Zeilen: [[Text, Überschrift?], …] */
function menu_lines($doc){
    $skip = ["script", "style", "noscript", "nav", "header", "footer", "form", "select", "button", "svg", "iframe", "template", "head"];
    $inline = ["a", "b", "strong", "em", "i", "span", "small", "sup", "sub", "u", "font", "abbr", "mark", "wbr", "label", "s", "del", "bdi"];
    $out = []; $cur = ""; $head = false;
    $flush = function () use (&$out, &$cur, &$head) { $s = menu_text($cur); if ($s !== "") $out[] = [$s, $head]; $cur = ""; };
    $walk = function ($n) use (&$walk, &$cur, &$head, $flush, $skip, $inline) {
        foreach ($n->childNodes as $c) {
            if ($c->nodeType === XML_TEXT_NODE) { $cur .= $c->nodeValue; continue; }
            if ($c->nodeType !== XML_ELEMENT_NODE) continue;
            $tag = strtolower($c->nodeName);
            if (in_array($tag, $skip, true) || preg_match('/display:\s*none/i', $c->getAttribute("style"))) continue;
            if ($tag === "br") { $flush(); continue; }
            // Zellen einer Zeile gehören zusammen (Gericht | Preis)
            if ($tag === "td" || $tag === "th") { $cur .= " "; $walk($c); $cur .= " "; continue; }
            if (in_array($tag, $inline, true)) { $cur .= " "; $walk($c); $cur .= " "; continue; }
            $flush(); $was = $head; $head = (bool)preg_match('/^(h[1-6]|caption|legend)$/', $tag);
            $walk($c); $flush(); $head = $was;
        }
    };
    $body = $doc->getElementsByTagName("body")->item(0);
    if ($body) $walk($body);
    $flush();
    return $out;
}
/** Zeilen mit Preis → Gerichte: Name in derselben Zeile oder davor, Beschreibung dazwischen oder danach */
function menu_items($lines){
    $sections = [["title" => "", "items" => []]]; $wait = []; $priced = 0;
    foreach ($lines as [$s, $head]) {
        $n = &$sections[count($sections) - 1];
        if (!preg_match(MENU_PRICE, $s, $m)) {
            if ($head && mb_strlen($s) < 80) { $wait[] = [$s, true]; } elseif (mb_strlen($s) < 300 && preg_match('/\p{L}{2}/u', $s)) $wait[] = [$s, false];
            if (count($wait) > 6) array_shift($wait);
            continue;
        }
        if (preg_match('/\d{1,2}[.:]\d{2}\s*(?:Uhr)?\s*(?:-|–|bis|to|à|til)\s*\d{1,2}[.:]\d{2}(?!\s*€)/iu', $s)) { $wait = []; continue; }      // Öffnungszeiten
        if (mb_strlen($s) > 320) { $wait = []; continue; }            // Fließtext mit einer Zahl
        $price = preg_match('/\d[.,]\d|€|EUR|CHF|kr|zł|£|\$|,-/iu', $m[0]) ? trim($m[0]) : "";
        if ($price === "") continue;
        $name = trim(preg_replace(['/[.\s…_·–-]{3,}/u', '/\s+/u'], ' ', preg_replace(MENU_PRICE, ' ', $s)), " .–-|:…·\u{a0}");
        // Überschriften vor dem Gericht: die letzte ist sein Name, wenn der Preis allein steht, sonst ein Abschnitt
        $heads = array_keys(array_filter($wait, fn($w) => $w[1])); $text = "";
        if (!preg_match('/\p{L}{2}/u', $name)) {
            $own = array_values(array_filter($wait, fn($w) => true));
            $k = $heads ? end($heads) : max(0, count($own) - 2);
            if (!$own) continue;
            // Zwei Zeilen vor dem Preis: Name und Beschreibung – nur wenn die erste nicht schon Beschreibung des vorigen ist
            if (!$heads && count($own) >= 2 && $n["items"] && mb_strlen($own[$k][0]) > 60) $k = count($own) - 1;
            $name = $own[$k][0]; $text = implode(" ", array_map(fn($w) => $w[0], array_slice($own, $k + 1)));
            $heads = array_filter($heads, fn($h) => $h < $k);
        } elseif ($n["items"] && $wait && !$heads) {
            $last = &$n["items"][count($n["items"]) - 1];
            if ($last["text"] === "" && count($wait) <= 2) $last["text"] = menu_text(implode(" ", array_map(fn($w) => $w[0], $wait)));
            unset($last);
        }
        if ($heads) {
            $h = end($heads);
            // Was zwischen dem letzten Gericht und der Überschrift stand, beschreibt noch dieses Gericht
            if ($n["items"] && $n["items"][count($n["items"]) - 1]["text"] === "") { $b = array_filter(array_slice($wait, 0, reset($heads)), fn($w) => !$w[1]); if ($b && count($b) <= 2) $n["items"][count($n["items"]) - 1]["text"] = menu_text(implode(" ", array_map(fn($w) => $w[0], $b))); }
            unset($n); $sections[] = ["title" => $wait[$h][0], "items" => []]; $n = &$sections[count($sections) - 1];
        }
        $wait = [];
        if (mb_strlen($name) < 2) continue;
        $n["items"][] = ["name" => menu_text($name, 200), "text" => menu_text($text), "price" => preg_replace('/\s*(EUR|€)$/iu', ' €', $price)]; $priced++;
        unset($n);
    }
    if (isset($n)) { if ($wait && $n["items"] && !$wait[0][1] && $n["items"][count($n["items"]) - 1]["text"] === "" && mb_strlen($wait[0][0]) < 160) $n["items"][count($n["items"]) - 1]["text"] = $wait[0][0]; unset($n); }
    $sections = array_values(array_filter($sections, fn($x) => $x["items"]));
    return [array_slice($sections, 0, 60), $priced];
}

/** Verweise einer Seite, die nach Speisekarte aussehen: [[Punkte, Adresse, Text, Art], …], beste zuerst */
function menu_links($doc, $base, $inMenu){
    $out = [];
    foreach ((new DOMXPath($doc))->query('//a[@href]|//iframe[@src]|//embed[@src]|//object[@data]') as $a) {
        $href = $a->getAttribute("href") ?: $a->getAttribute("src") ?: $a->getAttribute("data");
        if ($href === "" || $href[0] === "#" || preg_match('/^(javascript|mailto|tel|data|whatsapp):/i', $href)) continue;
        $label = menu_text($a->textContent, 80) ?: menu_text($a->getAttribute("title") ?: $a->getAttribute("aria-label"), 80);
        if ($label === "" && ($img = $a->getElementsByTagName("img")->item(0))) $label = menu_text($img->getAttribute("alt"), 80);
        $url = menu_abs($href, $base); $path = rawurldecode((string)parse_url($url, PHP_URL_PATH)); $hay = "$label ".str_replace(["-", "_", "/", "."], " ", $path);
        $type = preg_match('/\.pdf$/i', $path) ? "pdf" : (preg_match('/\.(jpe?g|png|webp)$/i', $path) ? "image" : "page");
        $sure = preg_match(MENU_SURE, $hay); $maybe = preg_match(MENU_MAYBE, $hay);
        if (preg_match(MENU_NOT, "$hay $href") && !$sure) continue;
        if (!$sure && !$maybe && !($inMenu && $type === "pdf")) continue;
        if (!$sure && $type === "image") continue;
        $same = parse_url($url, PHP_URL_HOST) === parse_url($base, PHP_URL_HOST);
        $p = ($sure ? 10 : ($maybe ? 5 : 2)) + ($type === "pdf" ? 1 : 0) + ($same ? 2 : 0) - (preg_match('/getr(ä|ae)nke|wein|drinks|wine|dessert|kinder/iu', $hay) ? 3 : 0);
        $out[$url] = max([$p, $url, $label, $type], $out[$url] ?? [0]);
    }
    usort($out, fn($a, $b) => $b[0] <=> $a[0]);
    return $out;
}
/** Bild der Seite, wie es auch Messenger als Vorschau zeigen (og:image) – keine Logos */
function menu_photo($doc, $base){
    foreach (['//meta[@property="og:image"]/@content', '//meta[@name="twitter:image"]/@content'] as $q) foreach ((new DOMXPath($doc))->query($q) as $a) {
        $u = menu_abs($a->nodeValue, $base);
        if ($a->nodeValue !== "" && !preg_match('/logo|icon|favicon|placeholder|default|\.svg/i', $u)) return preg_replace('#^http:#', 'https:', $u);
    }
    return null;
}

function menu_secret(){
    $f = MENU_DIR."/secret";
    if (!is_file($f)) { file_put_contents("$f.".getmypid(), bin2hex(random_bytes(32))); @link("$f.".getmypid(), $f); @unlink("$f.".getmypid()); }
    return (string)file_get_contents($f);
}
function menu_sign($url){ return substr(hash_hmac("sha256", $url, menu_secret()), 0, 32); }

function menu_find($site, $menu){
    $photo = null; $files = []; $page = null; $seen = []; $queue = [];
    if ($menu) $queue[] = [20, $menu, "", "page"];
    if ($site) $queue[] = [1, $site, "", "page"];
    for ($n = 0; $n < MENU_PAGES && $queue; $n++) {
        usort($queue, fn($a, $b) => $b[0] <=> $a[0]);
        [$points, $url, $label] = array_shift($queue);
        $key = preg_replace('#^https?://(www\.)?|/$|\#.*$#', '', $url);
        if (isset($seen[$key])) { $n--; continue; }
        $seen[$key] = true;
        $got = menu_get($url);
        if (!$got) continue;
        [$body, $type, $url] = $got;
        if (str_starts_with($body, "%PDF")) { $files[$url] ??= ["type" => "pdf", "url" => $url, "label" => $label]; continue; }
        if (str_starts_with($type, "image/")) { $files[$url] ??= ["type" => "image", "url" => $url, "label" => $label]; continue; }
        if (!str_contains($type, "html") && !preg_match('/<html|<body|<!doctype/i', substr($body, 0, 2000))) continue;
        $doc = menu_dom($body, $type);
        $photo ??= menu_photo($doc, $url);
        $title = menu_text($doc->getElementsByTagName("title")->item(0)?->textContent ?? "", 120);
        [$sections, $link] = menu_ld($doc);
        if (array_sum(array_map(fn($s) => count($s["items"]), $sections)) >= 3) return ["kind" => "items", "url" => $url, "title" => $title, "sections" => $sections, "photo" => $photo];
        $isMenu = $points >= 5;
        [$sections, $priced] = menu_items(menu_lines($doc));
        // Auf der Startseite braucht es mehr als ein paar Zahlen (Mittagstisch, Eintritt)
        if ($priced >= ($isMenu ? 3 : 8)) return ["kind" => "items", "url" => $url, "title" => $title, "sections" => $sections, "photo" => $photo];
        if ($isMenu) $page ??= $url;
        if ($link) $queue[] = [15, $link, "", "page"];
        foreach (menu_links($doc, $url, $isMenu) as [$p, $u, $l, $t]) {
            if ($t === "page") $queue[] = [$p, $u, $l, $t]; else $files[$u] ??= ["type" => $t, "url" => $u, "label" => $l, "p" => $p];
        }
        // Dateien auf der Seite „Speisekarte“ (oder eine sicher benannte): das ist sie
        if ($files && ($isMenu || max(array_column($files, "p") ?: [0]) >= 10)) break;
    }
    if ($files) {
        usort($files, fn($a, $b) => ($b["p"] ?? 99) <=> ($a["p"] ?? 99));
        $files = array_map(fn($f) => ["type" => $f["type"], "url" => $f["url"], "label" => $f["label"]] + ($f["type"] === "pdf" ? ["get" => "file=".rawurlencode($f["url"])."&sig=".menu_sign($f["url"])] : []), array_slice($files, 0, 8));
        return ["kind" => "files", "url" => $page ?? $site ?: $menu, "files" => $files, "photo" => $photo];
    }
    return $page || $menu ? ["kind" => "page", "url" => $page ?? $menu, "photo" => $photo] : ["kind" => "none", "photo" => $photo];
}

if (defined("MENU_AS_LIBRARY")) return;

require_once(__DIR__."/database.php");
header("Access-Control-Allow-Origin: *");
header("X-Content-Type-Options: nosniff");
$fail = function ($code, $m) { http_response_code($code); header("Content-Type: application/json; charset=utf-8"); die(json_encode([1, $m])); };
if (!is_dir(MENU_DIR)) @mkdir(MENU_DIR, 0775, true);

$db = new DB_Helper();
if ($db->openDatabase()[0] == 1) $fail(500, "Datenbank nicht erreichbar");
$minute = intdiv(time(), 60); $who = "m".substr(hash("sha256", ($_SERVER["REMOTE_ADDR"] ?? "")."|".gmdate("Y-m-d")), 0, 15);
$db->execSql("INSERT INTO RateLimit (minute, who, n) VALUES (?, ?, 1) ON CONFLICT(minute, who) DO UPDATE SET n = n + 1", [$minute, $who], "rate");
if (($db->execSql("SELECT n FROM RateLimit WHERE minute = ? AND who = ?", [$minute, $who], "rate")[1][0]["n"] ?? 0) > MENU_PER_MINUTE) $fail(429, "Zu viele Anfragen – bitte kurz warten");

if (isset($_GET["file"])) {
    $url = (string)$_GET["file"];
    if (!hash_equals(menu_sign($url), (string)($_GET["sig"] ?? ""))) $fail(403, "Unterschrift passt nicht");
    $got = menu_get($url, MENU_FILE, 40);
    if (!$got || !str_starts_with($got[0], "%PDF")) $fail(502, "Datei nicht erreichbar");
    header("Content-Type: application/pdf");
    header("Content-Security-Policy: sandbox");
    header("Cache-Control: private, max-age=86400");
    die($got[0]);
}

$clean = function ($s) { $s = trim((string)$s); if ($s === "") return null; return menu_enc(preg_match('#^https?://#i', $s) ? $s : "https://$s"); };
$site = $clean($_GET["site"] ?? ""); $menu = $clean($_GET["menu"] ?? "");
if (!$site && !$menu) $fail(400, "Adresse fehlt");
$cache = MENU_DIR."/".hash("sha256", "2|$site|$menu").".json";
if (!is_file($cache) || time() - filemtime($cache) > MENU_TTL) {
    set_time_limit(60);
    file_put_contents($cache, json_encode(menu_find($site, $menu), JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE), LOCK_EX);
    // Altes wegräumen
    if (random_int(1, 40) === 1) foreach (glob(MENU_DIR."/*.json") as $f) if (time() - filemtime($f) > MENU_TTL) @unlink($f);
}
header("Content-Type: application/json; charset=utf-8");
header("Cache-Control: private, max-age=3600");
readfile($cache);
?>
