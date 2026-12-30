<?php
/**
 * Liefert messages.json und zählt dabei den Zugriff (Tabelle Counts, hit:page): Jede Seite von WMap holt die
 * Neuigkeiten beim Start hier (js/ui/news.js) – so viele Seitenaufrufe gab es, auch von Geräten ohne Nutzungsstatistik. Gezählt wird nur die Zahl je
 * Tag, dazu die der verschiedenen Geräte (hit:device, api_stats.php count_device()). Scheitert das Zählen, kommt die Datei trotzdem.
 */
try {
    require_once(__DIR__."/../bEnd/database.php");
    require_once(__DIR__."/../bEnd/api_stats.php");
    $db_helper = new DB_Helper();
    if ($db_helper->openDatabase()[0] == 0) { count_up("hit:page"); count_device(); }
} catch (Throwable $e) { /* ohne Zähler weiter */ }

header("Content-Type: application/json");
header("Cache-Control: no-cache");
$raw = file_get_contents(__DIR__."/messages.json");
// Ab 3.3.0 schickt WMap seine Sprache mit (`lang`) und zeigt die Neuerungen selbst im Hinweis auf das Update und danach
echo (isset($_GET["lang"]) ? null : for_old_clients($raw)) ?? $raw;

/**
 * Bis 3.2.1 nennt der Hinweis nur die Nummer und kommt bis zu dreimal. Hier fragen 3.1.1 bis 3.2.1 (ältere lesen
 * messages.json selbst). Sie bekommen alles nach 3.1.1 nicht im Changelog, sondern als Nachricht (einmal je Version):
 * „Aktualisieren“ und die wichtigsten Überschriften, die übrigen zum Aufklappen; die ganze Liste zeigt die neue Fassung nach dem Update. Für jede
 * Fassung, von der jemand kommt, gibt es eine Liste; das leere Bild am Ende blendet beim Öffnen die zur laufenden
 * Fassung (APP_VERSION) passende ein.
 * Welche Sprache in der App eingestellt ist, weiß nur sie – darum kommen alle mit, und CSS zeigt die eingestellte (:lang).
 * Wer die Nachricht schließt, bekommt die neue Fassung beim nächsten Start (sw-app.js). → JSON, sonst null (unverändert)
 */
function for_old_clients(string $raw): ?string {
    $last = "3.1.1";
    $data = json_decode($raw);
    $old = $new = [];
    foreach ($data->changelog ?? [] as $v) if (version_compare($v->version, $last) > 0) $new[] = $v; else $old[] = $v;
    if (!$new || !$old) return null;
    $latest = $new[0]->version;
    // Braucht es zwingend das Update oder erst eine neuere App, bleibt es beim üblichen Weg
    if (version_compare($data->minVersion ?? "0", $last) > 0) return null;
    if (($new[0]->appVersion ?? null) != ($old[0]->appVersion ?? null)) return null;

    $langs = [];
    // Ein Text in allen Sprachen
    $say = function ($o) use (&$langs) {
        $html = "";
        foreach ($o as $code => $text) { $langs[$code] = true; $html .= "<span data-l=\"$code\">$text</span>"; }
        return $html;
    };
    $words = json_decode('{
        "more": {"de": "und {n} weitere", "en": "and {n} more", "fr": "et {n} de plus", "da": "og {n} mere", "nb": "og {n} til", "pl": "i jeszcze {n}", "sv": "och {n} till"},
        "details": {"de": "Ausführlich mit Bildern nach dem Aktualisieren", "en": "In detail with pictures after updating", "fr": "En détail avec images après la mise à jour", "da": "Udførligt med billeder efter opdateringen", "nb": "Utførlig med bilder etter oppdateringen", "pl": "Szczegóły ze zdjęciami po aktualizacji", "sv": "Utförligt med bilder efter uppdateringen"},
        "go": {"de": "Jetzt aktualisieren", "en": "Update now", "fr": "Mettre à jour maintenant", "da": "Opdater nu", "nb": "Oppdater nå", "pl": "Zaktualizuj teraz", "sv": "Uppdatera nu"},
        "off": {"de": "Hat gerade nicht geklappt. Die neue Version kommt sonst beim nächsten Start.", "en": "That didn’t work just now. The new version will come the next time you start.", "fr": "Cela n’a pas fonctionné. La nouvelle version arrivera au prochain démarrage.", "da": "Det lykkedes ikke lige nu. Den nye version kommer ellers ved næste start.", "nb": "Det gikk ikke akkurat nå. Den nye versjonen kommer ellers ved neste start.", "pl": "Tym razem się nie udało. Nowa wersja pojawi się przy następnym uruchomieniu.", "sv": "Det gick inte just nu. Den nya versionen kommer annars vid nästa start."}
    }');
    // Je Fassung, von der jemand kommt: die drei wichtigsten Überschriften aller Versionen danach (reihum aus jeder die oberste)
    $list = "";
    $parts = [];
    foreach ($new as $i => $v) {
        $file = __DIR__."/../news/{$v->version}/short.json";
        $news = is_file($file) ? json_decode(file_get_contents($file)) : null;
        if ($news) $parts[] = $news;
        if (!$parts) continue;
        $all = [];
        for ($k = 0; $k < max(array_map(fn($p) => count($p->new), $parts)); $k++) foreach ($parts as $p) if (isset($p->new[$k])) $all[] = $p->new[$k]->title;
        foreach ($parts as $p) array_push($all, ...$p->fix);
        $from = $new[$i + 1]->version ?? $last;
        $list .= "<ul data-v=\"$from\"".($list ? " hidden" : "").">";
        foreach (array_slice($all, 0, 3) as $x) $list .= "<li><b>".$say($x)."</b></li>";
        if (count($all) > 3) $list .= "<li class=\"more\"><details><summary>".str_replace("{n}", count($all) - 3, $say($words->more))."</summary><ul>"
            .implode("", array_map(fn($x) => "<li>".$say($x)."</li>", array_slice($all, 3)))."</ul></details></li>";
        $list .= "</ul>";
    }
    if (!$list) return null;
    $show = implode(",", array_map(fn($c) => "html:lang($c) .old-news [data-l=$c]", array_keys($langs)));
    $css = ".old-news [data-l]{display:none}$show{display:inline}.old-news ul{margin:0;padding-left:1.2rem}.old-news [hidden]{display:none}"
        .".old-news li{margin-bottom:.35rem}.old-news .more{list-style:none}.old-news summary{cursor:pointer;text-decoration:underline;margin-bottom:.35rem}.old-news .details{margin:.5rem 0 0;opacity:.7}.old-news .button{width:100%;justify-content:center;margin:.8rem 0 .4rem}";
    // Laden und umschalten wie „Aktualisieren“ ab 3.2.0 (js/core/updater.js), in 3.1.1 wie dort (applyUpdate in js/ui/news.js); danach zeigt die neue Fassung, was neu ist
    $go = "const b=this,p=b.nextElementSibling,u=window.wmapUpdater;b.disabled=true;p.hidden=true;"
        ."(async()=>{try{if(!u.update){const w=(await import('./js/ui/news.js')).applyUpdate();sessionStorage.setItem('wmap.update.done','1');if(!await w)throw 0;return}const r=await u.update();if(r.state!=='ready'&&r.state!=='none')throw 0;sessionStorage.setItem('wmap.update.done','1');"
        ."if(r.state==='ready')await u.apply();else location.reload()}catch{b.disabled=false;p.hidden=false}})()";
    $pick = "const s=[...this.parentNode.querySelectorAll('[data-v]')],n=(v)=>v.split('.').reduce((a,x)=>a*1000+ +x,0);"
        ."import('./js/core/config.js').then((m)=>{const f=s.find((x)=>n(x.dataset.v)<=n(m.APP_VERSION))??s.at(-1);s.forEach((x)=>{x.hidden=x!==f})})";
    $html = "<style>$css</style><div class=\"old-news\">$list<p class=\"details\">".$say($words->details)."</p><button type=\"button\" class=\"button primary\" onclick=\"".htmlspecialchars($go, ENT_QUOTES)."\">".$say($words->go)."</button>"
        ."<p hidden>".$say($words->off)."</p><img src=\"data:,\" alt=\"\" hidden onerror=\"".htmlspecialchars($pick, ENT_QUOTES)."\"></div>";
    $data->changelog = $old;
    $data->messages = array_merge([["id" => "news-$latest", "icon" => "system_update", "title" => "WMap $latest", "text" => $html]], $data->messages ?? []);
    return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: null;
}
