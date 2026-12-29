<?php
/**
 * Geteilte Karten (js/data/map-share.js) – zwei Arten, beide verschlüsselt, der Schlüssel steht nur im Link hinter #:
 *   ziel    nur die Adresse einer Datei, die woanders liegt (karte.html#z=…): Wer den Link hat, bekommt die Datei über
 *           bEnd/fetch.php und sieht nicht, wo sie liegt. Laufzeit nach Wahl (MAP_DAYS)
 *   karte   die Karte selbst (karte.html#m=…), immer 30 Tage. Der Ersteller kann sie ändern
 *
 *   put {kind, code, days, renew}   → { id, token, expires }   renew: jeder Aufruf verlängert wieder um days
 *   get {id}                        → { code, rev, expires }   nur „karte“
 *   mine {id, token}                → { created, expires, days, renew, last, doomed, views: { Tag: n } }   für den Ersteller
 *   update {id, token, code?, renew?, prolong?} → { expires }
 *   drop {id, token}                → true
 *
 * Gemerkt wird, wann angelegt, wie oft je Tag aufgerufen (MAP_VIEW_DAYS Tage lang, ohne Adresse) und wann zuletzt. Genau
 * das sieht der Ersteller. Wird der Platz knapp (maps_max), wird vorgemerkt, was am längsten niemand geöffnet hat
 * (doomed); nach MAP_NOTICE_DAYS Tagen ist es weg – außer jemand öffnet es bis dahin oder der Ersteller verlängert.
 */

const MAP_DAYS = [7, 30, 90, 365];
const MAP_VIEW_DAYS = 92;
const MAP_NOTICE_DAYS = 30;
const MAP_PER_DAY = 40;
const MAX_MAP_CODE = 4000000;            // Zeichen einer „karte“
const MAPS_MAX_MB = 500;                 // Vorgabe – einstellbar in karten.php (MAPS_SETTINGS)
const MAPS_SETTINGS = __DIR__."/data/karten.json";

/** So viel Platz dürfen geteilte Karten belegen (Bytes) */
function maps_max(): int {
    if (defined("TEST_MAPS_MAX")) return TEST_MAPS_MAX;
    $set = is_file(MAPS_SETTINGS) ? json_decode((string)file_get_contents(MAPS_SETTINGS), true) : null;
    return max(10, (int)($set["max_mb"] ?? MAPS_MAX_MB)) * 1048576;
}

/** Abgelaufenes und Vorgemerktes löschen, Platz prüfen */
function maps_tidy(){
    global $db_helper;
    $now = time();
    $db_helper->execSql("DELETE FROM MapShares WHERE expires < CAST(? AS INTEGER) OR (doomed IS NOT NULL AND doomed < CAST(? AS INTEGER))", [$now, $now], "maps");
    $db_helper->execSql("DELETE FROM MapViews WHERE day < ? OR (id NOT IN (SELECT id FROM MapShares) AND id NOT IN (SELECT id FROM Shares))", [gmdate("Y-m-d", $now - MAP_VIEW_DAYS * 86400)], "maps");
    $max = maps_max();
    $sum = fn($where) => (int)($db_helper->execSql("SELECT COALESCE(SUM(size), 0) AS n FROM MapShares $where", [], "maps")[1][0]["n"] ?? 0);
    $over = $sum("WHERE doomed IS NULL") - (int)($max * 0.8);
    if ($over > 0) foreach ($db_helper->execSql("SELECT id, size FROM MapShares WHERE doomed IS NULL ORDER BY last LIMIT 500", [], "maps")[1] ?? [] as $r) {
        if ($over <= 0) break;
        $db_helper->execSql("UPDATE MapShares SET doomed = ? WHERE id = ?", [$now + MAP_NOTICE_DAYS * 86400, $r["id"]], "maps");
        $over -= (int)$r["size"];
    }
    return $sum("") < $max;
}
/** Aufrufe je Tag, drei Monate: { Tag: n } */
function map_views(string $id): object {
    global $db_helper;
    $views = [];
    foreach ($db_helper->execSql("SELECT day, n FROM MapViews WHERE id = ? ORDER BY day", [$id], "maps")[1] ?? [] as $v) $views[$v["day"]] = (int)$v["n"];
    return (object)$views;
}
function map_row(string $id): ?array {
    global $db_helper;
    if (!preg_match('/^[A-Za-z0-9]{12}$/D', $id)) return null;
    return $db_helper->execSql("SELECT * FROM MapShares WHERE id = ?", [$id], "maps")[1][0] ?? null;
}
/** Aufgerufen: zählen, Vormerkung weg, auf Wunsch verlängern */
function map_seen(string $id){
    global $db_helper;
    $now = time();
    $db_helper->execSql("INSERT INTO MapViews (id, day, n) VALUES (?, ?, 1) ON CONFLICT(id, day) DO UPDATE SET n = n + 1", [$id, gmdate("Y-m-d")], "maps");
    $db_helper->execSql("UPDATE MapShares SET last = CAST(? AS INTEGER), doomed = NULL, expires = CASE WHEN renew = 1 THEN CAST(? AS INTEGER) + days * 86400 ELSE expires END WHERE id = ?", [$now, $now, $id], "maps");
}
/** Verschleierte Adresse aufdecken – nur hier auf dem Server, für einen Abruf (AES-128-GCM wie js/data/short-link.js) */
function map_target(string $id, string $key): ?string {
    maps_tidy();
    $r = map_row($id);
    if (!$r || $r["kind"] !== "ziel") return null;
    $un = fn(string $s) => base64_decode(strtr($s, "-_", "+/")) ?: "";
    $all = $un($r["code"]); $k = $un($key);
    if (strlen($k) !== 16 || strlen($all) < 29) return null;
    $url = openssl_decrypt(substr($all, 12, -16), "aes-128-gcm", $k, OPENSSL_RAW_DATA, substr($all, 0, 12), substr($all, -16));
    return is_string($url) ? $url : null;
}

function maps($requestArray, $data){
    global $db_helper;
    $request = array_shift($requestArray);
    $room = maps_tidy();
    $code = (string)($data["code"] ?? "");
    $good = $code !== "" && preg_match('/^[A-Za-z0-9_-]+$/D', $code);
    $gone = [1, "Das wird nicht mehr geteilt"];

    if ($request === "put") {
        $kind = $data["kind"] ?? "";
        if (!in_array($kind, ["ziel", "karte"], true))              return [1, "Unbekannte Art"];
        if (!$good || ($kind === "ziel" && strlen($code) > 4000))   return [1, "Der Inhalt passt nicht"];
        if (strlen($code) > MAX_MAP_CODE)                           return [1, "Die Karte ist zu groß dafür"];
        if (!$room)                                                 return [1, "Auf dem Server ist gerade kein Platz – bitte einen anderen Weg nehmen"];
        $days = $kind === "karte" ? 30 : (in_array((int)($data["days"] ?? 30), MAP_DAYS, true) ? (int)$data["days"] : 30);
        $who = hash("sha256", ($_SERVER["REMOTE_ADDR"] ?? "").date("Y-m-d"));
        if ((int)($db_helper->execSql("SELECT COUNT(*) AS n FROM MapShares WHERE who = ?", [$who], $request)[1][0]["n"] ?? 0) >= MAP_PER_DAY) return [1, "Heute sind schon sehr viele kurze Links entstanden – bitte den langen Link nehmen"];
        $abc = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        $id = "";
        for ($i = 0; $i < 12; $i++) $id .= $abc[random_int(0, strlen($abc) - 1)];
        $token = bin2hex(random_bytes(16));
        $now = time();
        $r = $db_helper->execSql("INSERT INTO MapShares (id, kind, code, size, token, created, days, renew, expires, last, who) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [$id, $kind, $code, strlen($code) + 200, hash("sha256", $token), $now, $days, !empty($data["renew"]) ? 1 : 0, $now + $days * 86400, $now, $who], $request);
        return $r[0] == 0 ? [0, ["id" => $id, "token" => $token, "expires" => $now + $days * 86400]] : [1, "Der kurze Link ließ sich nicht anlegen"];
    }

    $id = (string)($data["id"] ?? "");
    $s = map_row($id);
    if (!$s) return $gone;
    if ($request === "get") {
        if ($s["kind"] !== "karte") return $gone;
        map_seen($id);
        return [0, ["code" => $s["code"], "rev" => (int)$s["rev"], "expires" => (int)map_row($id)["expires"]]];
    }
    // Alles Weitere nur für den Ersteller
    if (!hash_equals($s["token"], hash("sha256", (string)($data["token"] ?? "")))) return $gone;
    switch ($request) {
        case "mine":
            return [0, ["created" => (int)$s["created"], "expires" => (int)$s["expires"], "days" => (int)$s["days"], "renew" => (bool)$s["renew"], "last" => (int)$s["last"],
                "doomed" => $s["doomed"] === null ? null : (int)$s["doomed"], "size" => (int)$s["size"], "views" => map_views($id)]];
        case "update":
            if ($code !== "") {
                if (!$good || $s["kind"] !== "karte")   return [1, "Der Inhalt passt nicht"];
                if (strlen($code) > MAX_MAP_CODE)       return [1, "Die Karte ist zu groß dafür"];
                $db_helper->execSql("UPDATE MapShares SET code = ?, size = ?, rev = rev + 1 WHERE id = ?", [$code, strlen($code) + 200, $id], $request);
            }
            if (isset($data["renew"])) $db_helper->execSql("UPDATE MapShares SET renew = ? WHERE id = ?", [$data["renew"] ? 1 : 0, $id], $request);
            if (!empty($data["prolong"])) $db_helper->execSql("UPDATE MapShares SET expires = CAST(? AS INTEGER) + days * 86400, last = CAST(? AS INTEGER), doomed = NULL WHERE id = ?", [time(), time(), $id], $request);
            return [0, ["expires" => (int)map_row($id)["expires"]]];
        case "drop":
            $db_helper->execSql("DELETE FROM MapShares WHERE id = ?", [$id], $request);
            $db_helper->execSql("DELETE FROM MapViews WHERE id = ?", [$id], $request);
            return [0, true];
        default:
            return [1, "nix gefunden... Anfrage falsch"];
    }
}
