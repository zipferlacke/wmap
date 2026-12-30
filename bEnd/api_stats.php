<?php
/**
 * Statistik: was über WMap passiert – eine Zeile je Ereignis in der Tabelle
 * Statistics, anonym (kein Konto, kein Gerät, kein Ort, keine IP).
 *   count {kind, via, n}  Beitrag zu OpenStreetMap, von der App gemeldet:
 *                         kind frage (Ja/Nein-Frage unterwegs) · bearbeitet · neu
 *                         via  karte (direkt in OSM) · hinweis (OSM-Hinweis)
 *   summary {}            → { osm: {kind: {via: n}}, events: {event: n}, months: [{month, event, frage, n}] }
 *   ping {new, week, month, back_week, back_month, app, services: {dienst: n}}   einmal am Tag je Gerät → Tabelle Counts
 *                         (ping:*, client:*, feat:*, src*:*, dazu je Gruppe ping:app:… bzw. ping:web:… und app:… bzw.
 *                         web:… für die Zähler der App); back_*: das letzte Mal war in der Vorwoche / im Vormonat
 * Konten, Touren, Plugins und Bewertungen trägt der Server selbst ein (log_event()).
 */

const STAT_KINDS = ['frage', 'bearbeitet', 'neu'];
const STAT_VIA = ['karte', 'hinweis'];

/** Ereignis festhalten – Fehler hier dürfen nichts anderes aufhalten */
function log_event($event, $frage = null, $detail = null){
    global $db_helper;
    $db_helper->execSql("INSERT INTO Statistics (event, frage, detail) VALUES (?, ?, ?)", [$event, $frage, $detail], "stat");
}

/** Kommt die Anfrage aus den Tests (test/common.py setzt den Cookie wmap_test=1)? */
function is_test(){
    return ($_COOKIE["wmap_test"] ?? "") === "1";
}

/** Zähler des Tages (Tabelle Counts) hochzählen – Fehler sind egal; Anfragen aus den Tests unter test:… */
function count_up($name, $n = 1){
    global $db_helper;
    if (is_test()) $name = "test:$name";
    $db_helper->execSql("INSERT INTO Counts (day, name, n) VALUES (?, ?, ?) ON CONFLICT(day, name) DO UPDATE SET n = n + excluded.n",
        [gmdate("Y-m-d"), $name, $n], "count");
}

/**
 * Zufallswert des Tages für Prüfwerte aus Adressen: Ohne ihn lässt sich keine Adresse durch Ausprobieren finden. Beim ersten
 * Aufruf am neuen Tag werden der alte und alle Prüfwerte der Vortage gelöscht (Geräte, Grenze beim Teilen, Bremse je Minute).
 */
function day_salt(): string {
    global $db_helper;
    $day = gmdate("Y-m-d");
    $get = fn() => (string)($db_helper->execSql("SELECT salt FROM DaySalt WHERE day = ?", [$day], "salt")[1][0]["salt"] ?? "");
    $salt = $get();
    if ($salt !== "") return $salt;
    foreach (["DaySalt", "DayDevices"] as $table) $db_helper->execSql("DELETE FROM $table WHERE day < ?", [$day], "salt");
    $start = strtotime("$day UTC");
    foreach (["Shares", "MapShares"] as $table) $db_helper->execSql("UPDATE $table SET who = NULL WHERE who IS NOT NULL AND created < CAST(? AS INTEGER)", [$start], "salt");
    $db_helper->execSql("DELETE FROM RateLimit WHERE minute < CAST(? AS INTEGER)", [intdiv(time(), 60) - 2], "salt");
    $db_helper->execSql("INSERT OR IGNORE INTO DaySalt (day, salt) VALUES (?, ?)", [$day, bin2hex(random_bytes(16))], "salt");
    return $get();
}
/** Prüfwert des Absenders, nur heute gültig – für die Grenze beim Teilen (api_share.php, api_maps.php) */
function sender_today(): string {
    return hash_hmac("sha256", "teilen|".($_SERVER["REMOTE_ADDR"] ?? ""), day_salt());
}

/**
 * Verschiedene Geräte je Tag (hit:device), auch ohne Nutzungsstatistik: Prüfwert aus Adresse und Browserkennung mit einem
 * Zufallswert, der nur für diesen Tag gilt (day_salt()). Prüfwerte und Zufallswert der Vortage werden gelöscht, dann bleibt nur die Zahl;
 * über Tage hinweg lässt sich niemand wiedererkennen. Näherung: gleiche Geräte hinter einem Anschluss zählen einmal, wer
 * das Netz wechselt, mehrfach.
 */
function count_device(){
    global $db_helper;
    $day = gmdate("Y-m-d");
    $salt = day_salt();
    if ($salt === "") return;
    $who = hash_hmac("sha256", (is_test() ? "test|" : "").($_SERVER["REMOTE_ADDR"] ?? "")."|".($_SERVER["HTTP_USER_AGENT"] ?? ""), $salt);
    if ($db_helper->execSql("SELECT 1 AS da FROM DayDevices WHERE day = ? AND who = ?", [$day, $who], "device")[1] !== []) return;
    // Zwei Anfragen zugleich: Nur die erste legt die Zeile an und zählt
    if ($db_helper->execSql("INSERT INTO DayDevices (day, who) VALUES (?, ?)", [$day, $who], "device")[0] != 0) return;
    count_up("hit:device");
}

function stats($requestArray, $data){
    global $db_helper;
    $request = array_shift($requestArray);

    switch ($request) {
        case 'count':
            $kind = $data["kind"] ?? "";
            $via = $data["via"] ?? "";
            if (!in_array($kind, STAT_KINDS, true) || !in_array($via, STAT_VIA, true)) return [1, "Unbekannte Art"];
            $n = max(1, min(50, (int)($data["n"] ?? 1)));   // ein Upload hat selten mehr
            for ($i = 0; $i < $n; $i++) log_event("osm", $kind === "frage" ? 1 : 0, "$kind $via");
            return [0, true];

        case 'ping':
            // Einmal am Tag je Gerät (services/ping.js) – ohne Kennung: nur Ja/Nein und was die App angefragt hat
            // Alles zweimal: gesamt und getrennt nach App (Android-App, installierte Web-App) und Website
            $group = !empty($data["app"]) ? "app" : "web";
            foreach (["active" => true, "new" => 0, "week" => 0, "month" => 0, "back_week" => 0, "back_month" => 0] as $k => $always) {
                if (!$always && empty($data[$k])) continue;
                count_up("ping:$k");
                count_up("ping:$group:$k");
            }
            // Dienste → client:<dienst>; Features (services/usage.js) → feat:<feature>, feat:<feature>:<dienst>;
            // Anbieter je Feature → src:, srcfail:, srcms: (Summe der Antwortzeiten in ms)
            $services = is_array($data["services"] ?? null) ? array_slice($data["services"], 0, 200, true) : [];
            foreach ($services as $name => $n) {
                $name = (string)$name;
                if (preg_match('/^feat:[a-z][a-z0-9_]{0,19}(:[a-z][a-z0-9_]{0,19})?$/', $name)
                    || preg_match('/^(src|srcfail|srcms):[a-z][a-z0-9_]{0,19}:[a-z][a-z0-9_]{0,19}$/', $name)) $key = $name;
                elseif (preg_match('/^[a-z][a-z0-9_]{0,19}$/', $name)) $key = "client:$name";
                else continue;
                $n = (int)$n;
                if ($n <= 0) continue;
                $n = min($n, str_starts_with($key, "srcms:") ? 100000000 : 100000);
                count_up($key, $n);
                // Dasselbe getrennt nach App und Website (app:client:…, web:feat:…) – stats.php zeigt es noch nicht
                count_up("$group:$key", $n);
            }
            return [0, true];

        case 'summary':
            $osm = [];
            foreach (STAT_KINDS as $k) foreach (STAT_VIA as $v) $osm[$k][$v] = 0;
            foreach ($db_helper->execSql("SELECT detail, COUNT(*) AS n FROM Statistics WHERE event = 'osm' GROUP BY detail", [], $request)[1] ?? [] as $r) {
                [$k, $v] = array_pad(explode(" ", (string)$r["detail"]), 2, "");
                if (isset($osm[$k][$v])) $osm[$k][$v] = (int)$r["n"];
            }
            $events = [];
            foreach ($db_helper->execSql("SELECT event, COUNT(*) AS n FROM Statistics GROUP BY event", [], $request)[1] ?? [] as $r) $events[$r["event"]] = (int)$r["n"];
            $months = $db_helper->execSql("SELECT substr(time, 1, 7) AS month, event, frage, COUNT(*) AS n FROM Statistics
                WHERE time >= ? GROUP BY month, event, frage ORDER BY month", [gmdate("Y-m-01", strtotime("-11 months"))], $request)[1] ?? [];
            return [0, ["osm" => $osm, "events" => $events, "months" => $months]];

        default:
            return [1, "nix gefunden... Anfrage falsch"];
    }
}
?>
