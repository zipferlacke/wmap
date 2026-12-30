<?php
/**
 * Zugang zu den Seiten des Betreibers (stats.php, karten.php) – nur mit einem vertrauten OpenStreetMap-Konto.
 *   keys.php   'admins' => [123456, 234567]   Nutzernummern bei OpenStreetMap (Namen lassen sich dort ändern)
 *              Fehlt der Eintrag oder ist er leer, gilt der Schlüssel im Link (?key=…, 'stats' in keys.php)
 *
 * admin_gate($db_helper) → ["name", "form", "query"] oder zeigt die Anmeldung und endet:
 *   name    angemeldetes Konto, null beim Schlüssel im Link
 *   form    versteckte Felder für jedes Formular, das etwas ändert – ohne sie lehnt admin_gate() ein POST ab
 *   query   Anhang für Links zwischen den Seiten: „“ oder „key=…“
 *
 * Anmelden: Der Browser holt bei OSM ein id_token (OAuth 2 mit PKCE, nur Recht „openid“), osm_login.php prüft es, es darf
 * höchstens ADMIN_FRESH Sekunden alt sein. Danach gilt ein Cookie ADMIN_HOURS Stunden (AdminSessions, nur der Hash). Bei jedem
 * Aufruf wird neu nachgesehen, ob das Konto noch in der Liste steht.
 */
require_once(__DIR__."/config.php");
require_once(__DIR__."/osm_login.php");

const ADMIN_COOKIE = "wmap_admin";
const ADMIN_HOURS = 12;
const ADMIN_FRESH = 600;

function admin_ids(): array {
    $list = wmap_keys()["admins"] ?? [];
    return array_values(array_filter(array_map("intval", is_array($list) ? $list : [$list]), fn($id) => $id > 0));
}
function admin_cookie(string $value, int $expires): void {
    $https = ($_SERVER["HTTPS"] ?? "off") !== "off" || ($_SERVER["HTTP_X_FORWARDED_PROTO"] ?? "") === "https";
    setcookie(ADMIN_COOKIE, $value, ["expires" => $expires, "path" => rtrim(dirname($_SERVER["SCRIPT_NAME"]), "/")."/", "secure" => $https, "httponly" => true, "samesite" => "Strict"]);
}
function admin_gate($db_helper): array {
    header("Cache-Control: no-store");
    header("Referrer-Policy: no-referrer");
    header("X-Robots-Tag: noindex");
    $post = ($_SERVER["REQUEST_METHOD"] ?? "") === "POST";
    $h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES);
    $ids = admin_ids();
    if (isset($_POST["id_token"])) admin_login($db_helper, $ids);

    if (!$ids) {
        $secret = (string)(wmap_keys()["stats"] ?? "");
        $key = (string)(($post ? $_POST : $_GET)["key"] ?? "");
        if ($secret !== "" && hash_equals($secret, $key))
            return ["name" => null, "form" => '<input type="hidden" name="key" value="'.$h($key).'">', "query" => "key=".rawurlencode($key)];
        if ($key !== "" || $post) { http_response_code(403); die("Kein Zugang"); }
        admin_page("Hier dürfen nur vertraute Konten hinein.");
    }

    $db_helper->execSql("DELETE FROM AdminSessions WHERE expires < CAST(? AS INTEGER)", [time()], "admin");
    $token = (string)($_COOKIE[ADMIN_COOKIE] ?? "");
    $s = $token === "" ? null : ($db_helper->execSql("SELECT * FROM AdminSessions WHERE token = ?", [hash("sha256", $token)], "admin")[1][0] ?? null);
    if (!$s || !in_array((int)$s["osm_id"], $ids, true)) {
        if ($post) { http_response_code(403); die("Kein Zugang – bitte neu anmelden"); }
        admin_page("Hier dürfen nur vertraute Konten hinein.");
    }
    $form = hash_hmac("sha256", "form", $token);
    if ($post && !hash_equals($form, (string)($_POST["form"] ?? ""))) { http_response_code(403); die("Kein Zugang – bitte die Seite neu laden"); }
    if (isset($_POST["logout"])) {
        $db_helper->execSql("DELETE FROM AdminSessions WHERE token = ?", [hash("sha256", $token)], "admin");
        admin_cookie("", 1);
        header("Location: ".basename($_SERVER["SCRIPT_NAME"]), true, 303);
        exit;
    }
    return ["name" => $s["name"], "form" => '<input type="hidden" name="form" value="'.$form.'">', "query" => ""];
}
/** id_token einlösen: vertrautes Konto → Cookie, sonst die Anmeldung mit der Nummer des Kontos */
function admin_login($db_helper, array $ids): never {
    $r = osm_id_token((string)$_POST["id_token"]);
    if ($r[0] != 0) admin_page($r[1]);
    $id = (int)$r[1]["sub"];
    $name = mb_substr((string)($r[1]["preferred_username"] ?? "OSM $id"), 0, 80);
    if (abs(time() - (int)($r[1]["iat"] ?? 0)) > ADMIN_FRESH) admin_page("Die Anmeldung ist zu alt – bitte noch einmal.");
    if (!in_array($id, $ids, true)) admin_page("„{$name}“ hat hier keinen Zugang. Zum Freischalten gehört diese Nummer in bEnd/keys.php: 'admins' => [$id],");
    $token = b64url_encode(random_bytes(32));
    $until = time() + ADMIN_HOURS * 3600;
    if ($db_helper->execSql("INSERT INTO AdminSessions (token, osm_id, name, expires) VALUES (?, ?, ?, ?)", [hash("sha256", $token), $id, $name, $until], "admin")[0] != 0) admin_page("Die Anmeldung ließ sich nicht speichern.");
    admin_cookie($token, $until);
    header("Location: ".basename($_SERVER["SCRIPT_NAME"]), true, 303);
    exit;
}
/** Seite mit dem Knopf „Mit OpenStreetMap anmelden“ */
function admin_page(string $text): never {
    http_response_code(403);
    $nonce = b64url_encode(random_bytes(12));
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-$nonce'; connect-src ".OSM_ISSUER."; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    ?><!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Anmelden – WMap</title>
<style>
:root { color-scheme: light dark; }
body { display: grid; place-content: center; justify-items: start; gap: 1rem; min-height: 100dvh; max-width: 30rem; margin: 0 auto; padding: 1rem; box-sizing: border-box; font: 16px/1.5 Inter, system-ui, sans-serif; }
h1 { margin: 0; font-size: 1.35rem; } p { margin: 0; overflow-wrap: anywhere; } small { color: light-dark(#5f6368, #9aa0a6); }
button { padding: .6rem 1.2rem; border: 0; border-radius: 99px; background: light-dark(#1a73e8, #8ab4f8); color: light-dark(#fff, #111); font: inherit; cursor: pointer; }
button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
</style></head><body>
<h1>WMap verwalten</h1>
<p id="text" role="status"><?= htmlspecialchars($text, ENT_QUOTES) ?></p>
<button id="login">Mit OpenStreetMap anmelden</button>
<small>Das Passwort gibst du bei OpenStreetMap ein, WMap sieht es nicht.</small>
<form method="post" id="send" hidden><input type="hidden" name="id_token"></form>
<script type="module" nonce="<?= $nonce ?>">
// Ablauf und Speicherplätze wie js/osm/api.js; oauth.html bringt den Code auf diese Seite zurück
const OSM = <?= json_encode(OSM_ISSUER) ?>, CLIENT = <?= json_encode(OSM_CLIENT_ID) ?>, REDIRECT = 'https://app.wuefl.de/wmap/oauth.html';
const text = document.getElementById('text');
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n) => b64(crypto.getRandomValues(new Uint8Array(n)));
const take = (key) => { const v = JSON.parse(localStorage.getItem(key) ?? 'null'); localStorage.removeItem(key); return v; };
document.getElementById('login').addEventListener('click', async () => {
  const verifier = random(48);
  const home = new URL('../', location.href).href;
  const state = `${random(16)}~${b64(new TextEncoder().encode(home))}`;
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  localStorage.setItem('wmap.osm.pkce', JSON.stringify({ verifier, state, server: 'live', at: Date.now(), from: location.href.split(/[?#]/)[0] }));
  location.assign(`${OSM}/oauth2/authorize?${new URLSearchParams({ client_id: CLIENT, redirect_uri: REDIRECT, response_type: 'code', scope: 'openid', state, code_challenge: challenge, code_challenge_method: 'S256' })}`);
});
const back = take('wmap.osm.return');
if (back) try {
  const pending = take('wmap.osm.pkce');
  if (back.error || !pending || pending.state !== back.state) throw new Error();
  text.textContent = 'Anmeldung wird geprüft …';
  const res = await fetch(`${OSM}/oauth2/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code: back.code, redirect_uri: REDIRECT, client_id: CLIENT, code_verifier: pending.verifier }) });
  const { id_token } = await res.json();
  if (!id_token) throw new Error();
  const form = document.getElementById('send');
  form.elements.id_token.value = id_token;
  form.submit();
} catch { text.textContent = 'Die Anmeldung hat nicht geklappt – bitte noch einmal.'; }
</script>
</body></html><?php
    exit;
}
