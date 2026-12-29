<?php
/**
 * Geteilte Karten im Blick: bEnd/karten.php?key=… (derselbe Schlüssel wie stats.php: 'stats' in keys.php).
 * Zeigt Platz, Zahl und Aufrufe der letzten drei Monate (je Woche), je Eintrag Alter, Ablauf, Größe. Einträge lassen sich löschen, die
 * Grenze für den Speicherplatz einstellen (data/karten.json). Inhalt und Adressen sind verschlüsselt und hier nicht zu sehen.
 */
declare(strict_types=1);
require_once(__DIR__."/config.php");
require_once(__DIR__."/database.php");
require_once(__DIR__."/api_maps.php");
header("Cache-Control: no-store");
header("Referrer-Policy: no-referrer");
header("X-Robots-Tag: noindex");
header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
$key = (string)($_POST["key"] ?? $_GET["key"] ?? "");
$want = (string)(wmap_keys()["stats"] ?? "");
if ($want === "" || !hash_equals($want, $key)) { http_response_code(403); exit("Kein Zugang"); }
$db_helper = new DB_Helper();
if ($db_helper->openDatabase()[0] != 0) { http_response_code(503); exit("Datenbank nicht erreichbar"); }
$rows = fn(string $sql, array $in = []) => $db_helper->execSql($sql, $in, "karten")[1] ?? [];

if (($_SERVER["REQUEST_METHOD"] ?? "") === "POST") {
    if (isset($_POST["mb"])) file_put_contents(MAPS_SETTINGS, json_encode(["max_mb" => max(10, min(100000, (int)$_POST["mb"]))]), LOCK_EX);
    if (preg_match('/^[A-Za-z0-9]{6,20}$/D', (string)($_POST["drop"] ?? ""))) foreach (["MapShares", "Shares"] as $table) $rows("DELETE FROM $table WHERE id = ?", [$_POST["drop"]]);
    header("Location: karten.php?key=".rawurlencode($key).(isset($_POST["sort"]) ? "&sort=".rawurlencode((string)$_POST["sort"]) : ""), true, 303);
    exit;
}

maps_tidy();
$sorts = ["last" => "seen DESC", "views" => "views DESC", "size" => "size DESC", "created" => "created DESC", "expires" => "expires"];
$sort = isset($sorts[$_GET["sort"] ?? ""]) ? $_GET["sort"] : "last";
// Karten und Touren (api_share.php, 30 Tage ab Anlegen bzw. ab der letzten Änderung beim gemeinsamen Planen) in einer Liste
$all = "SELECT id, kind, size, created, expires, renew, doomed FROM MapShares UNION ALL
    SELECT id, CASE WHEN token IS NOT NULL THEN 'plan' ELSE kind END, LENGTH(code), created, (CASE WHEN token IS NULL THEN created ELSE COALESCE(changed, created) END) + 30 * 86400, 0, NULL FROM Shares";
$list = $rows("SELECT s.*, COALESCE((SELECT SUM(n) FROM MapViews v WHERE v.id = s.id), 0) AS views, (SELECT MAX(day) FROM MapViews v WHERE v.id = s.id) AS seen FROM ($all) s ORDER BY ".$sorts[$sort]." LIMIT 300");
$byKind = array_column($rows("SELECT kind, COUNT(*) AS n, SUM(size) AS size FROM ($all) GROUP BY kind"), null, "kind");
$used = (int)($byKind["karte"]["size"] ?? 0) + (int)($byKind["ziel"]["size"] ?? 0);
$tours = array_sum(array_map(fn($k) => (int)($byKind[$k]["n"] ?? 0), ["tour", "weg", "plan"]));
$max = maps_max();
$days = array_column($rows("SELECT day, SUM(n) AS n FROM MapViews GROUP BY day"), "n", "day");
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES);
$mb = fn($b) => $b < 100000 ? number_format($b / 1000, 1, ",", ".")." KB" : number_format($b / 1e6, 1, ",", ".")." MB";
$months = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
$date = fn($t) => date("Y-m-d", (int)$t) === date("Y-m-d") ? "heute" : "am ".date("j. ", (int)$t).$months[(int)date("n", (int)$t) - 1].(date("Y", (int)$t) === date("Y") ? "" : date(" Y", (int)$t));
$plain = fn($t) => preg_replace('/^am /', '', $date($t));
$weeks = array_fill(0, 13, 0);
foreach ($days as $d => $n) { $w = 12 - intdiv(max(0, time() - strtotime("$d UTC")), 7 * 86400); if ($w >= 0) $weeks[$w] += (int)$n; }
$top = max(1, ...$weeks);
$bars = "";
foreach ($weeks as $w => $n) $bars .= "<i style=\"height:".max(2, round(100 * $n / $top))."%\" title=\"Woche ab ".date("d.m.", time() - (13 - $w) * 7 * 86400 + 86400).": $n\"></i>";
$doomed = count(array_filter($list, fn($r) => $r["doomed"]));
$names = ["last" => "Zuletzt geöffnet", "views" => "Aufrufe", "size" => "Größe", "created" => "Angelegt", "expires" => "Ablauf"];
$link = fn($k) => "?key=".$h(rawurlencode($key))."&amp;sort=$k";
$count = fn($n) => (int)$n === 1 ? "1 Aufruf" : (int)$n." Aufrufe";
?><!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Geteilt – WMap</title>
<style>
:root { color-scheme: light dark; --blau: light-dark(#1a73e8, #8ab4f8); --leise: light-dark(#5f6368, #9aa0a6); --linie: light-dark(#e8eaed, #3c4043); --feld: light-dark(#f1f3f4, #2a2b2e); }
* { box-sizing: border-box; }
body { max-width: 44rem; margin: 0 auto; padding: 1rem; font: 15px/1.45 Inter, system-ui, sans-serif; }
h1 { margin: 0 0 .8rem; font-size: 1.35rem; } h2 { margin: 1.3rem 0 .3rem; font-size: .9rem; font-weight: 400; color: var(--leise); }
small { color: var(--leise); }
.kacheln { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); gap: .5rem; div { padding: .5rem .75rem; border-radius: .8rem; background: var(--feld); } strong { display: block; font-size: 1.2rem; } }
.wochen { display: flex; align-items: end; gap: 5px; height: 5.5rem; i { flex: 1; background: var(--blau); border-radius: 3px 3px 0 0; } }
.achse { display: flex; justify-content: space-between; margin-top: .2rem; font-size: .8rem; color: var(--leise); }
nav { display: flex; flex-wrap: wrap; gap: .35rem; margin-bottom: .5rem; a { padding: .2rem .7rem; border-radius: 99px; background: var(--feld); color: inherit; font-size: .85rem; text-decoration: none; } a[aria-current] { background: var(--blau); color: light-dark(#fff, #111); } }
ul { margin: 0; padding: 0; list-style: none; }
li { display: flex; align-items: center; gap: .7rem; padding: .55rem 0; border-top: 1px solid var(--linie); > div { flex: 1; min-width: 0; } small { display: block; } .weg { color: light-dark(#a65d00, #ffc078); } }
.art { flex: none; display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: var(--blau); color: light-dark(#fff, #111); &.adresse { background: var(--leise); } &.tour { background: light-dark(#2f9e44, #69db7c); } svg { width: 1.1rem; height: 1.1rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; } }
form { margin: 0; } button, input { font: inherit; } button { padding: .25rem .7rem; border: 0; border-radius: 99px; background: var(--feld); color: inherit; cursor: pointer; }
.platz { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; input { width: 6rem; padding: .25rem .5rem; border: 1px solid var(--linie); border-radius: .5rem; background: none; } }
</style></head><body>
<p><a href="stats.php?key=<?= $h(rawurlencode($key)) ?>#shared">Zurück zur Statistik</a></p>
<h1>Geteilte Karten und Touren</h1>
<div class="kacheln">
<div><strong><?= (int)($byKind["karte"]["n"] ?? 0) ?></strong><small>Karten</small></div>
<div><strong><?= (int)($byKind["ziel"]["n"] ?? 0) ?></strong><small>geschützte Adressen</small></div>
<div><strong><?= $tours ?></strong><small>Touren</small></div>
<div><strong><?= array_sum($days) ?></strong><small>Aufrufe in 3 Monaten</small></div>
<div><strong><?= $mb($used) ?></strong><small>Karten, von <?= round($max / 1048576) ?> MB</small></div>
</div>
<h2>Aufrufe je Woche</h2><div class="wochen"><?= $bars ?></div>
<div class="achse"><span><?= $plain(time() - 12 * 7 * 86400) ?></span><span><?= $plain(time() - 6 * 7 * 86400) ?></span><span>heute</span></div>
<h2>Einträge<?= $doomed ? ", davon $doomed zum Löschen vorgemerkt" : "" ?></h2>
<nav><?php foreach ($names as $k => $n) echo "<a href=\"".$link($k)."\"".($k === $sort ? " aria-current=\"true\"" : "").">$n</a>"; ?></nav>
<ul>
<?php $kinds = ["karte" => "Karte", "ziel" => "Geschützte Adresse", "tour" => "Geplante Tour", "plan" => "Tour, gemeinsam geplant", "weg" => "Aufzeichnung"];
foreach ($list as $r): $map = $r["kind"] === "karte"; $tour = !$map && $r["kind"] !== "ziel"; ?><li><span class="art<?= $map ? "" : ($tour ? " tour" : " adresse") ?>"><svg viewBox="0 0 24 24"><path d="<?= $map ? "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" : ($tour ? "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" : "M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6l-7-3z") ?>"/></svg></span>
<div><strong><?= $kinds[$r["kind"]] ?? $h($r["kind"]) ?></strong>
<small><?= $count($r["views"]) ?> in 3 Monaten · <?= $mb($r["size"]) ?></small>
<small>Angelegt <?= $date($r["created"]) ?><?= $r["seen"] ? ", zuletzt geöffnet ".$date(strtotime($r["seen"]." 12:00 UTC")) : "" ?></small>
<small>Gültig bis <?= $plain($r["expires"]) ?><?= $r["renew"] ? ", verlängert sich" : "" ?></small><?= $r["doomed"] ? "<small class=\"weg\">Wird ".$date($r["doomed"])." gelöscht, wenn sie niemand öffnet</small>" : "" ?></div>
<form method="post"><input type="hidden" name="key" value="<?= $h($key) ?>"><input type="hidden" name="sort" value="<?= $sort ?>"><button name="drop" value="<?= $h($r["id"]) ?>">Löschen</button></form></li>
<?php endforeach; ?></ul>
<?= $list ? "" : "<p><small>Noch nichts geteilt.</small></p>" ?><?= count($list) === 300 ? "<p><small>Nur die ersten 300.</small></p>" : "" ?>
<p><small>Name, Inhalt und Adresse sind verschlüsselt. Den Schlüssel hat nur, wer den Link hat.</small></p>
<h2>Speicherplatz für Karten</h2>
<form method="post" class="platz"><input type="hidden" name="key" value="<?= $h($key) ?>"><input type="number" name="mb" min="10" max="100000" value="<?= round($max / 1048576) ?>" aria-label="Speicherplatz in MB"> MB <button>Speichern</button></form>
<p><small>Ab 80 % wird vorgemerkt, was am längsten niemand geöffnet hat. 30 Tage später ist es weg, außer jemand öffnet es.</small></p>
</body></html>
