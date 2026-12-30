<?php
/** bEnd/fetch_lib.php: welche Adressen und Dateien der Server durchreicht – php test/fetch.php */
require __DIR__."/../bEnd/fetch_lib.php";
$bad = 0;
$is = function (string $what, $got, $want) use (&$bad) { if ($got !== $want) { $bad++; echo "FALSCH $what: ".var_export($got, true)."\n"; } };
foreach (["127.0.0.1", "10.1.1.1", "192.168.178.1", "172.16.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "198.18.0.1", "224.0.0.1", "::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1"] as $ip) $is($ip, public_ip($ip), false);
foreach (["8.8.8.8", "100.128.0.1", "2a01:4f8::1"] as $ip) $is($ip, public_ip($ip), true);
foreach (["http://a.de/x" => "https", "file:///etc/passwd" => "https", "https://u:p@a.de/" => "address", "https://a.de:8080/" => "address", "https://127.0.0.1/" => "private", "https://[::1]/" => "private", "https://a.de/\nx" => "address", "ftp://a.de" => "https", "https://a.de\\@b.de/" => "address"] as $u => $want) $is($u, check_address($u)[0], $want);
$is("join //", join_url("https://a.de/x/y", "//b.de/z"), "https://b.de/z");
$is("join /", join_url("https://a.de/x/y", "/z"), "https://a.de/z");
$is("join rel", join_url("https://a.de/x/y", "z"), "https://a.de/x/z");
$is("join http", join_url("https://a.de/x", "http://b.de/"), "http://b.de/");
foreach (['{"type":"FeatureCollection","features":[]}', "<?xml version=\"1.0\"?>\n<kml xmlns=\"x\">", "PK\x03\x04....doc.kml", "Name;Breite;Länge\nA;1;2", "\xEF\xBB\xBFlat,lon\r\n1,2"] as $f) $is(substr($f, 0, 30), is_map_file($f), true);
foreach (["<html></html>", '{"secret":1}', "<script>x</script>", "root:x:0:0", "PK\x03\x04....a.docx", ""] as $f) $is(substr($f, 0, 30), is_map_file($f), false);
$is("ext js", is_extension_file("https://a.de/x.js", "export const a = 1"), true);
$is("ext html", is_extension_file("https://a.de/x.js", " <html>"), false);
$is("ext json", is_extension_file("https://a.de/x.json", '{"a":1}'), false);
$page = '<html><script>alert(1)</script><script type="application/geo+json" data-wmap="a">{"type":"Point","coordinates":[1,2]}</script><script data-wmap="b" type="application/geo+json">{"type":"Point","coordinates":[3,4]}</script></html>';
$is("Seite b", map_in_page($page, "b"), '{"type":"Point","coordinates":[3,4]}');
$is("Seite erste", map_in_page($page), '{"type":"Point","coordinates":[1,2]}');
$is("Seite ohne", map_in_page('<html><script type="application/geo+json" data-wmap="a">alert(1)</script></html>'), null);
// Jede Datei, die der Browser anspricht, muss in bEnd/.htaccess stehen – sonst geht sie nur hier, nicht auf dem Server
preg_match('/"\^\(([a-z|]+)\)/', file_get_contents(__DIR__."/../bEnd/.htaccess"), $m);
$open = explode("|", $m[1] ?? "");
$js = shell_exec("cat ".escapeshellarg(__DIR__."/../js")."/*/*.js ".escapeshellarg(__DIR__."/../js")."/*.js");
preg_match_all('~bEnd/([a-z_]+)\.php~', preg_replace('~^\s*(\*|//|/\*).*$~m', '', $js), $m);
foreach (array_unique($m[1]) as $f) $is(".htaccess: $f.php", in_array($f, $open, true), true);
$is("Teile bleiben zu", array_values(array_intersect($open, ["database", "config", "keys", "fetch_lib", "api_maps"])), []);
echo $bad ? "ERGEBNIS FALSCH\n" : "ERGEBNIS ok\n";
exit($bad ? 1 : 0);
