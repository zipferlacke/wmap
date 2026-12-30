<?php
/**
 * Plugins: Kartenebenen von Anbietern – z. B. geologische Karten, Messnetze.
 * Meist wird nur die Beschreibung gespeichert und woher die Ebene kommt – die
 * Daten liegen beim Anbieter. Eigene Messdaten (bis 2 MB) können hier liegen.
 *   list {}      öffentliche + eigene
 *   save {id?, name, description, operator, contact, source_url, source_type, attribution, data_date, publish}
 *   delete {id}
 *   data {id}    GeoJSON eines hochgeladenen Plugins
 * status: private · public · blocked (vom Betreiber gesperrt, stats.php) – für den Ersteller wie private, veröffentlichen geht nicht
 * source_type: geojson (Link) · raster (Kacheln {z}/{x}/{y} oder WMS) · stored
 * (GeoJSON liegt hier, bis 2 MB – für eigene Messdaten, privat oder öffentlich)
 * · theme (Farben, Ecken, Schrift als kleines JSON, data; geprüft hier und in js/core/look.js)
 * · script (Funktion: wmap-plugin.json oder ES-Modul per https, läuft abgeschottet und erst nach
 * Zustimmung im Browser, js/extensions/)
 */

/** Nur Farben #rrggbb und bekannte Wörter kommen durch → JSON oder null */
function clean_theme($json){
    $o = strlen((string)$json) < 4000 ? json_decode((string)$json, true) : null;
    if (!is_array($o)) return null;
    $out = [];
    foreach (["light", "dark"] as $mode) foreach (["accent", "bg", "field", "text", "route"] as $k) {
        $v = $o[$mode][$k] ?? null;
        if (!is_string($v) || !preg_match('/^#[0-9a-f]{6}$/iD', $v)) return null;
        $out[$mode][$k] = strtolower($v);
    }
    foreach (["corners" => ["round", "medium", "square"], "space" => ["normal", "compact"], "font" => ["system", "rounded", "serif"]] as $k => $words) $out[$k] = in_array($o[$k] ?? "", $words, true) ? $o[$k] : $words[0];
    return json_encode($out);
}

function plugins($requestArray, $data){
    global $db_helper;
    $request = array_shift($requestArray);
    $user = current_user();
    $uid = $user["id"] ?? -1;

    switch ($request) {
        case 'list':
            return $db_helper->execSql("SELECT p.id, p.name, p.description, p.operator, p.contact, p.source_url, p.source_type, p.attribution, p.data_date, CASE WHEN p.status = 'blocked' THEN 'private' ELSE p.status END AS status, p.updated, CASE WHEN p.source_type = 'theme' THEN p.data END AS look, u.name AS author, p.user_id = ? AS mine
                FROM Plugins p JOIN Users u ON u.id = p.user_id WHERE p.status = 'public' OR p.user_id = ? ORDER BY p.name LIMIT 300", [$uid, $uid], $request);

        case 'save':
            $user = need_user();
            $name = clean($data["name"] ?? "", 120);
            $url = trim((string)($data["source_url"] ?? ""));
            $geo = isset($data["data"]) ? (string)$data["data"] : null;
            if ($name === "")                           return [1, "Die Erweiterung braucht einen Namen"];
            $type = in_array($data["source_type"] ?? "", ["geojson", "raster", "stored", "script", "theme"], true) ? $data["source_type"] : "geojson";
            if ($type === "stored") {
                if ($geo === null || strlen($geo) > MAX_PLUGIN_DATA) return [1, "Die Daten fehlen oder sind größer als 2 MB"];
                $parsed = json_decode($geo, true);
                if (($parsed["type"] ?? "") !== "FeatureCollection") return [1, "Erwartet wird eine GeoJSON-FeatureCollection"];
                $url = "";
            } elseif ($type === "theme") {
                $geo = clean_theme($geo);
                if ($geo === null)                      return [1, "Das ist kein Theme"];
                $url = "";
            } else {
                $geo = null;
                if (!preg_match('#^https://[^\s"<>]+$#', $url) || strlen($url) > 1000) return [1, "Die Quelle muss ein https-Link sein"];
                if ($type === "raster" && !str_contains($url, "{z}") && !str_contains($url, "{bbox-epsg-3857}")) return [1, "Kachel-Links brauchen {z}/{x}/{y} – WMS-Links {bbox-epsg-3857}"];
                if ($type === "script" && !preg_match('#\.(m?js|json)(\?.*)?$#', $url)) return [1, "Eine Funktion ist eine wmap-plugin.json oder eine JavaScript-Datei"];
            }
            $status = !empty($data["publish"]) ? "public" : "private";
            // Im Katalog nutzen es andere: Sie müssen wissen, von wem die Daten sind
            if ($status === "public" && $type !== "theme" && clean($data["attribution"] ?? "", 300) === "") return [1, "Für den Katalog fehlt die Quellenangabe (Copyright und Lizenz)"];
            $vals = [$name, clean($data["description"] ?? "", 2000), clean($data["operator"] ?? "", 120), clean($data["contact"] ?? "", 200), $url, $type, $geo, clean($data["attribution"] ?? "", 300), clean($data["data_date"] ?? "", 30), $status];
            if (!empty($data["id"])) {
                $own = $db_helper->execSql("SELECT id, status FROM Plugins WHERE id = ? AND user_id = ?", [(int)$data["id"], $user["id"]], $request)[1];
                if (!count($own))                       return [1, "Das ist nicht deine Erweiterung"];
                if ($own[0]["status"] === "blocked") {
                    if ($status === "public")           return [1, "Der Betreiber von WMap hat diese Erweiterung gesperrt – sie lässt sich nur noch privat nutzen"];
                    $vals[count($vals) - 1] = "blocked";
                }
                $db_helper->execSql("UPDATE Plugins SET name=?, description=?, operator=?, contact=?, source_url=?, source_type=?, data=?, attribution=?, data_date=?, status=?, updated=CURRENT_TIMESTAMP WHERE id=?", [...$vals, (int)$data["id"]], $request);
                return [0, ["id" => (int)$data["id"], "status" => $status]];
            }
            $db_helper->execSql("INSERT INTO Plugins (name, description, operator, contact, source_url, source_type, data, attribution, data_date, status, user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)", [...$vals, $user["id"]], $request);
            $id = $db_helper->lastId();
            log_event("plugin_neu", null, "$status $type");
            return [0, ["id" => $id, "status" => $status]];

        case 'data':
            $r = $db_helper->execSql("SELECT data FROM Plugins WHERE id = ? AND source_type = 'stored' AND (status = 'public' OR user_id = ?)", [(int)($data["id"] ?? 0), $uid], $request);
            if ($r[0] != 0 || !count($r[1]))            return [1, "Erweiterung nicht gefunden oder privat"];
            return [0, json_decode($r[1][0]["data"], true)];

        case 'mine':
            $user = need_user();
            return $db_helper->execSql("SELECT id, name, CASE WHEN status = 'blocked' THEN 'private' ELSE status END AS status, source_type, COALESCE(LENGTH(data), 0) + 200 AS size FROM Plugins WHERE user_id = ? ORDER BY name", [$user["id"]], $request);

        case 'delete':
            $user = need_user();
            $db_helper->execSql("DELETE FROM Plugins WHERE id = ? AND user_id = ?", [(int)($data["id"] ?? 0), $user["id"]], $request);
            return [0, true];

        default:
            return [1, "nix gefunden... Anfrage falsch"];
    }
}
?>
