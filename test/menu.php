<?php
/** bEnd/menu.php: Speisekarten finden und lesen – an nachgestellten Websites (eigener kleiner Server), dazu die Sperren.  php test/menu.php */
const MENU_AS_LIBRARY = true; const MENU_TEST_PORT = 8097;
if (PHP_SAPI === "cli-server") {
    $L = '<title>Zum Löwen</title><meta property="og:image" content="/img/gastraum.jpg">';
    $nav = '<nav><a href="/">Start</a><a href="/speisekarte">Speisekarte</a><a href="/gutscheine">Gutscheine</a></nav>';
    $pages = [
        "/" => "<html><head><meta charset=utf-8>$L</head><body>$nav<header><img src=/img/loewen-logo.png></header><p>Willkommen seit 1905</p><img src=/img/terrasse-300x200.jpg srcset='/img/terrasse-300x200.jpg 300w, /img/terrasse-1200x800.jpg 1200w'><img src=/img/terrasse.jpg><img src=/img/punkt.jpg width=20><img data-src=/img/kueche.jpg src=data:image/gif;base64,R0=><a href=/galerie>Impressionen</a></body></html>",
        "/galerie" => "<html><body><img src=/img/saal.webp><img src=/img/kamin.jpg><footer><img src=/img/siegel-x.jpg></footer></body></html>",
        "/ohne" => "<html><head><meta name=robots content='index, noimageindex'><meta property='og:image' content='/a.jpg'></head><body><img src=/b.jpg></body></html>",
        "/speisekarte" => "<html><head><meta charset=utf-8><title>Speisekarte</title></head><body>$nav<h1>Unsere Karte</h1><h2>Vorspeisen</h2>
            <div><h4>Kürbissuppe</h4><p>mit Kernöl und Croûtons</p><span>6,90 €</span></div><div><h4>Feldsalat</h4><p>Speck, Walnüsse</p><span>8,50 €</span></div>
            <h2>Hauptgerichte</h2><table><tr><td>Wiener Schnitzel mit Pommes</td><td>19,80 €</td></tr><tr><td>Käsespätzle</td><td>13,50 €</td></tr></table>
            <h2>Getränke</h2><p>Apfelschorle 0,4 l ........ 3,80</p><p>Hausgemachte Limonade<br>Zitrone-Minze<br>€ 4,20</p><p>Öffnungszeiten 11.30 – 14.30 Uhr</p><footer>Tel. 0551 12.34</footer></body></html>",
        "/pizza/" => "<html><body><h1>Pizzeria Roma</h1><a href='karte/Speisekarte M%C3%A4rz.pdf'>Unsere Speisekarte (PDF)</a> <a href='https://facebook.com/x/menu'>Facebook</a></body></html>",
        "/pizza/karte/Speisekarte%20M%C3%A4rz.pdf" => "%PDF-1.4 test", "/pizza/karte/Speisekarte%20Ma%CC%88rz.pdf" => "%PDF-1.4 test",
        "/ld" => '<html><head><script type="application/ld+json">{"@type":"Restaurant","hasMenu":{"@type":"Menu","hasMenuSection":[{"name":"Mains","hasMenuItem":[{"name":"Burger","description":"with fries","offers":{"price":"12.5","priceCurrency":"EUR"}},{"name":"Steak","offers":{"price":24,"priceCurrency":"GBP"}},{"name":"Soup"}]}]}}</script></head><body>x</body></html>',
        "/bild" => "<html><body><a href='/menu.html'>Menü</a></body></html>", "/menu.html" => "<html><body><a href='/k/speisekarte-1.jpg'>Speisekarte Seite 1</a><a href='/k/speisekarte-2.jpg'>Speisekarte Seite 2</a></body></html>",
        "/leer" => "<html><body><p>Nur Kontakt, seit 1990. Eintritt 5,00 €.</p><a href='/kontakt'>Kontakt</a></body></html>",
        "/js" => "<html><body><a href='/speisekarte-js'>Speisekarte</a></body></html>", "/speisekarte-js" => "<html><body><div id=app></div></body></html>",
        "/latin" => mb_convert_encoding("<html><head><meta charset=iso-8859-1></head><body><h2>Menü</h2><p>Knödel 5,50 €</p><p>Gemüse 6,50 €</p><p>Brühe 4,50 €</p></body></html>", "Windows-1252"),
    ];
    $p = $_SERVER["REQUEST_URI"];
    if ($p === "/weiter") { header("Location: /speisekarte", true, 302); exit; }
    if ($p === "/innen") { header("Location: http://169.254.169.254/latest/", true, 302); exit; }
    if (!isset($pages[$p])) { http_response_code(404); exit("nichts $p"); }
    header("Content-Type: ".(str_ends_with($p, ".pdf") ? "application/pdf" : "text/html".($p === "/latin" ? "" : "; charset=utf-8")));
    exit($pages[$p]);
}
require __DIR__."/../bEnd/menu.php";
$bad = 0;
function ok($name, $c, $more = null){ global $bad; echo $c ? "ok     " : "FALSCH ", $name, $c ? "" : " ".json_encode($more, JSON_UNESCAPED_UNICODE), "\n"; if (!$c) $bad++; }
if (!is_dir(MENU_DIR)) mkdir(MENU_DIR, 0775, true);
$srv = proc_open([PHP_BINARY, "-S", "127.0.0.1:".MENU_TEST_PORT, __FILE__], [["file", "/dev/null", "r"], ["file", "/dev/null", "w"], ["file", "/dev/null", "w"]], $pipes);
usleep(600000); $H = "http://127.0.0.1:".MENU_TEST_PORT;
$r = menu_find("$H/", null); $s = $r["sections"] ?? [];
ok("Startseite → Speisekarte gefunden und gelesen", $r["kind"] === "items" && $r["url"] === "$H/speisekarte", $r);
ok("Abschnitte", array_column($s, "title") === ["Vorspeisen", "Hauptgerichte", "Getränke"], $s);
ok("Name, Beschreibung und Preis aus eigenen Zeilen", ($s[0]["items"][0] ?? 0) === ["name" => "Kürbissuppe", "text" => "mit Kernöl und Croûtons", "price" => "6,90 €"] && ($s[0]["items"][1]["name"] ?? "") === "Feldsalat", $s[0] ?? 0);
ok("Tabelle", ($s[1]["items"][0] ?? 0) === ["name" => "Wiener Schnitzel mit Pommes", "text" => "", "price" => "19,80 €"] && count($s[1]["items"]) === 2, $s[1] ?? 0);
ok("Pünktchen, Literangabe und Uhrzeit", ($s[2]["items"][0]["name"] ?? "") === "Apfelschorle 0,4 l" && ($s[2]["items"][0]["price"] ?? "") === "3,80" && ($s[2]["items"][1]["price"] ?? "") === "€ 4,20" && count($s[2]["items"]) === 2, $s[2] ?? 0);
$P = array_map(fn($u) => basename($u), $r["photos"]);
ok("Bilder der Website: Vorschaubild, größte Fassung, Galerie; ohne Logo, Symbol und Doppelte", $P === ["gastraum.jpg", "terrasse-1200x800.jpg", "kueche.jpg", "saal.webp", "kamin.jpg"], $r["photos"]);
$o = menu_find("$H/", null, true);
ok("Nur Bilder: dieselben, ohne Speisekarte", $o["kind"] === "none" && $o["photos"] === $r["photos"], $o);
ok("Website untersagt Bilder: keine", menu_find("$H/ohne", null)["photos"] === []);
$r = menu_find("$H/pizza/", null);
ok("PDF mit Umlaut und Leerzeichen, Facebook nicht", $r["kind"] === "files" && count($r["files"]) === 1 && $r["files"][0]["url"] === "$H/pizza/karte/Speisekarte%20M%C3%A4rz.pdf", $r);
ok("PDF abrufbar, Unterschrift gilt nur dafür", str_starts_with(menu_get($r["files"][0]["url"])[0] ?? "", "%PDF") && str_ends_with($r["files"][0]["get"], menu_sign($r["files"][0]["url"])) && menu_sign("$H/") !== menu_sign("$H/x"));
$r = menu_find("$H/ld", null);
ok("schema.org-Speisekarte", $r["kind"] === "items" && $r["sections"][0]["items"][0] === ["name" => "Burger", "text" => "with fries", "price" => "12,50 €"] && $r["sections"][0]["items"][1]["price"] === "24,00 GBP" && $r["sections"][0]["items"][2]["price"] === "", $r);
[$x, $n] = menu_items([["Suppe 6,50", false], ["3. Advent, 18 Uhr 13.12", false], ["Bei Stornierung berechnen wir 100 €", false], ["Rösti 18.50", false]]);
ok("Termine und Stornogebühr sind keine Gerichte", $n === 2 && array_column($x[0]["items"], "name") === ["Suppe", "Rösti"], $x);
$r = menu_find("$H/bild", null);
ok("Karte als Bilder", $r["kind"] === "files" && array_column($r["files"], "type") === ["image", "image"], $r);
ok("keine Karte: nichts behaupten", menu_find("$H/leer", null)["kind"] === "none");
ok("Karte nur mit JavaScript: Verweis auf die Seite", menu_find("$H/js", null) === ["kind" => "page", "url" => "$H/speisekarte-js", "photos" => []]);
$r = menu_find(null, "$H/latin");
ok("alter Zeichensatz", ($r["sections"][0]["items"][0]["name"] ?? "") === "Knödel", $r);
ok("Weiterleitung", menu_find(null, "$H/weiter")["kind"] === "items");
foreach (["http://10.0.0.1/", "http://192.168.1.1/", "http://169.254.169.254/latest/", "http://[::1]/", "http://localhost/", "http://127.0.0.1/", "file:///etc/passwd", "ftp://example.org/", "http://user:pw@example.org/", "http://example.org:22/", "http://0.0.0.0/", "http://100.64.0.1/", "http://[::ffff:10.0.0.1]/", "http://2130706433/"] as $u) ok("gesperrt: $u", menu_target($u) === null);
ok("gesperrt: Weiterleitung nach innen", menu_get("$H/innen") === null);
proc_terminate($srv);
exit($bad ? 1 : 0);
