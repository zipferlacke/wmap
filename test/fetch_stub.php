<?php
/** Nur für test/map_share.py: ein kleines Internet für bEnd/fetch_lib.php (php -d auto_prepend_file=test/fetch_stub.php) */
function fetch_test_dns(string $host): array {
    return ["nas.beispiel-familie.de" => ["203.0.114.7"], "www.beispiel.de" => ["203.0.114.8"], "intern.beispiel.de" => ["192.168.178.20"], "drive.usercontent.google.com" => ["142.250.1.1"]][$host] ?? [];
}
function fetch_test_once(string $url): array {
    file_put_contents(sys_get_temp_dir()."/wmap-fetch.log", $url."\n", FILE_APPEND);
    $map = '{"type":"FeatureCollection","name":"Dorfflohmarkt","overlay":{"tiles":"https://nas.beispiel-familie.de/t/{z}/{x}/{y}.png"},"features":[{"type":"Feature","geometry":{"type":"Point","coordinates":[9.93,51.53]},"properties":{"name":"Stand 1","description":"mehr auf https://nas.beispiel-familie.de/info"}}]}';
    $p = parse_url($url);
    if ($p["host"] === "drive.usercontent.google.com") return [200, $map, "", false];
    return match ($p["path"]) {
        "/s/AbCdEfGh12345/download" => [303, "", "/public.php/dav/files/AbCdEfGh12345/", false],
        "/public.php/dav/files/AbCdEfGh12345/" => [200, $map, "", false],
        "/weiter-intern" => [302, "", "https://intern.beispiel.de/router", false],
        "/seite.geojson" => [200, "<!DOCTYPE html><html>Anmelden</html>", "", false],
        "/flohmarkt" => [200, '<!DOCTYPE html><html><head><title>x</title></head><body><script>geheim()</script><script type="application/geo+json" data-wmap="a">{"type":"Point","coordinates":[1,1]}</script><script type="application/geo+json" data-wmap="dorfflohmarkt">'.$map."</script></body></html>", "", false],
        "/ext/wmap-plugin.json" => [200, '{"name":"Test","script":"a.js"}', "", false],
        "/ext/a.js" => [200, "export function activate(w){}", "", false],
        default => [404, "", "", false],
    };
}
if (getenv("WMAP_TEST_MAX")) define("TEST_MAPS_MAX", (int)getenv("WMAP_TEST_MAX"));
