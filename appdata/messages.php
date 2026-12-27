<?php
/**
 * Liefert messages.json und zählt dabei den Zugriff (Tabelle Counts, hit:page): Jede Seite von WMap holt die
 * Neuigkeiten beim Start hier (js/ui/news.js) – so viele Seitenaufrufe gab es, auch von Geräten ohne Nutzungsstatistik. Gezählt wird nur die Zahl je
 * Tag, nichts über das Gerät. Scheitert das Zählen, kommt die Datei trotzdem.
 */
try {
    require_once(__DIR__."/../bEnd/database.php");
    require_once(__DIR__."/../bEnd/api_stats.php");
    $db_helper = new DB_Helper();
    if ($db_helper->openDatabase()[0] == 0) count_up("hit:page");
} catch (Throwable $e) { /* ohne Zähler weiter */ }

header("Content-Type: application/json");
header("Cache-Control: no-cache");
$raw = file_get_contents(__DIR__."/messages.json");
// Ab 3.2.2 schickt WMap seine Sprache mit (`lang`) und zeigt die Neuerungen selbst schon im Hinweis auf das Update
echo (isset($_GET["lang"]) ? null : for_old_clients($raw)) ?? $raw;

/**
 * Bis 3.2.1 nennt der Hinweis nur die Nummer und kommt bis zu dreimal. Hier fragen 3.1.1 bis 3.2.1 (ältere lesen
 * messages.json selbst). Sie bekommen alles nach 3.1.1 nicht im Changelog, sondern als Nachricht (einmal je Version):
 * „Aktualisieren“ und die Neuerungen. Die neueste Version steht immer da, die Versionen davor sind versteckt; das leere
 * Bild am Ende blendet beim Öffnen die ein, die neuer sind als die laufende Fassung (APP_VERSION).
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
        "new": {"de": "Neuerungen", "en": "New", "fr": "Nouveautés", "da": "Nyheder", "nb": "Nyheter", "pl": "Nowości", "sv": "Nyheter"},
        "fix": {"de": "Behobene Fehler", "en": "Fixes", "fr": "Corrections", "da": "Fejlrettelser", "nb": "Feilrettinger", "pl": "Poprawki", "sv": "Rättningar"},
        "go": {"de": "Jetzt aktualisieren", "en": "Update now", "fr": "Mettre à jour maintenant", "da": "Opdater nu", "nb": "Oppdater nå", "pl": "Zaktualizuj teraz", "sv": "Uppdatera nu"},
        "page": {"de": "Ausführlich mit Bildern", "en": "In detail with pictures", "fr": "En détail avec images", "da": "Udførligt med billeder", "nb": "Utførlig med bilder", "pl": "Szczegóły ze zdjęciami", "sv": "Utförligt med bilder"},
        "off": {"de": "Hat gerade nicht geklappt. Die neue Version kommt sonst beim nächsten Start.", "en": "That didn’t work just now. The new version will come the next time you start.", "fr": "Cela n’a pas fonctionné. La nouvelle version arrivera au prochain démarrage.", "da": "Det lykkedes ikke lige nu. Den nye version kommer ellers ved næste start.", "nb": "Det gikk ikke akkurat nå. Den nye versjonen kommer ellers ved neste start.", "pl": "Tym razem się nie udało. Nowa wersja pojawi się przy następnym uruchomieniu.", "sv": "Det gick inte just nu. Den nya versionen kommer annars vid nästa start."}
    }');
    $list = "";
    foreach ($new as $v) {
        $file = __DIR__."/../news/{$v->version}/short.json";
        $news = is_file($file) ? json_decode(file_get_contents($file)) : null;
        if (!$news) continue;
        $list .= $v->version === $latest ? "<section>" : "<section data-v=\"{$v->version}\" hidden><h3>WMap {$v->version}</h3>";
        $list .= "<p><a href=\"./news/index.html?v={$v->version}\"><b>".$say($words->page)."</b></a></p>";
        if ($news->new) $list .= "<h4>".$say($words->new)."</h4><ul>";
        foreach ($news->new as $x) {
            $list .= "<li><b>".$say($x->title)."</b><br>".$say($x->text);
            $list .= "</li>";
        }
        if ($news->new) $list .= "</ul>";
        if ($news->fix) $list .= "<h4>".$say($words->fix)."</h4><ul class=\"fixes\">";
        foreach ($news->fix as $i => $x) $list .= "<li><b>Fix ".($i + 1).":</b> ".$say($x)."</li>";
        if ($news->fix) $list .= "</ul>";
        $list .= "</section>";
    }
    if (!$list) return null;
    $show = implode(",", array_map(fn($c) => "html:lang($c) .old-news [data-l=$c]", array_keys($langs)));
    $css = ".old-news [data-l]{display:none}$show{display:inline}.old-news a{color:light-dark(#1a73e8,#8ab4f8);text-decoration:underline}.old-news h3{margin:1.2rem 0 0}.old-news h4{margin:.5rem 0 .2rem}.old-news .fixes{padding:0!important;list-style:none}.old-news ul{margin:0;padding-left:1.2rem}"
        .".old-news li{margin-bottom:.5rem}.old-news .button{width:100%;justify-content:center;margin:.2rem 0 .4rem}";
    // Laden und umschalten wie „Aktualisieren“ ab 3.2.0 (js/core/updater.js), in 3.1.1 wie dort (applyUpdate in js/ui/news.js); danach meldet 3.2.2 kurz, dass es da ist
    $go = "const b=this,p=b.nextElementSibling,u=window.wmapUpdater;b.disabled=true;p.hidden=true;"
        ."(async()=>{try{if(!u.update){const w=(await import('./js/ui/news.js')).applyUpdate();sessionStorage.setItem('wmap.update.done','$latest');if(!await w)throw 0;return}const r=await u.update();if(r.state!=='ready'&&r.state!=='none')throw 0;sessionStorage.setItem('wmap.update.done','$latest');"
        ."if(r.state==='ready')await u.apply();else location.reload()}catch{b.disabled=false;p.hidden=false}})()";
    $skipped = "const s=[...this.parentNode.querySelectorAll('[data-v]')],n=(v)=>v.split('.').reduce((a,x)=>a*1000+ +x,0);"
        ."import('./js/core/config.js').then((m)=>s.forEach((x)=>{x.hidden=n(x.dataset.v)<=n(m.APP_VERSION)}))";
    $html = "<style>$css</style><div class=\"old-news\"><button type=\"button\" class=\"button primary\" onclick=\"".htmlspecialchars($go, ENT_QUOTES)."\">".$say($words->go)."</button>"
        ."<p hidden>".$say($words->off)."</p>$list<img src=\"data:,\" alt=\"\" hidden onerror=\"".htmlspecialchars($skipped, ENT_QUOTES)."\"></div>";
    $data->changelog = $old;
    $data->messages = array_merge([["id" => "news-$latest", "icon" => "system_update", "title" => "WMap $latest", "text" => $html]], $data->messages ?? []);
    return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: null;
}
