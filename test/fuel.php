<?php
/** bEnd/fuel.php: Listen aus Spanien, Italien, Mexiko und Island lesen (Aufbau wie bei den Diensten, Dezember 2026).  php test/fuel.php */
const FUEL_AS_LIBRARY = true;
require __DIR__."/../bEnd/fuel.php";
$bad = 0;
function ok($name, $c, $more = null){ global $bad; echo $c ? "ok     " : "FALSCH ", $name, $c ? "" : " ".json_encode($more, JSON_UNESCAPED_UNICODE), "\n"; if (!$c) $bad++; }
$f = function ($s) { $t = tempnam(sys_get_temp_dir(), "fuel"); file_put_contents($t, $s); return $t; };

$r = fuel_es([$f(json_encode(["Fecha" => "24/12/2026 8:30:15", "ListaEESSPrecio" => [
    ["Latitud" => "40,416775", "Longitud (WGS84)" => "-3,703790", "Precio Gasolina 95 E5" => "1,459", "Precio Gasolina 95 E10" => "", "Precio Gasoleo A" => "1,399", "Rótulo" => "REPSOL", "Tipo Venta" => "P", "IDEESS" => "1"],
    ["Latitud" => "40,1", "Longitud (WGS84)" => "-3,1", "Precio Gasóleo A" => "1,401", "Tipo Venta" => "P"],
    ["Latitud" => "40,2", "Longitud (WGS84)" => "-3,2", "Precio Gasoleo A" => "1,1", "Tipo Venta" => "R"]]]))]);
ok("Spanien: Komma, leere Preise, Zeit", $r[0][0] === -3.70379 && $r[0][1] === 40.416775 && $r[0][2] === ["e5" => 1.459, "e10" => null, "diesel" => 1.399] && gmdate("H:i", $r[0][3]) === "07:30", $r);
ok("Spanien: auch „Gasóleo“, nur öffentlicher Verkauf", count($r) === 2 && $r[1][2]["diesel"] === 1.401, $r);

$today = date("d/m/Y")." 07:00:00"; $old = date("d/m/Y", time() - 90 * 86400)." 07:00:00";
foreach (["|", ";"] as $x) {
    $a = str_replace("|", $x, "Estrazione del 2026-12-23\nidImpianto|Gestore|Bandiera|Tipo Impianto|Nome Impianto|Indirizzo|Comune|Provincia|Latitudine|Longitudine\n3471|MATTESINI & C.|Api-Ip|Autostradale|BADIA AL PINO|A1 Km. 362|CIVITELLA|AR|43.40652172|11.76247347\n99|X|Q8|Stradale|ALT|Via|ROMA|RM|41.9|12.5\n");
    $p = str_replace("|", $x, "Estrazione del 2026-12-23\nidImpianto|descCarburante|prezzo|isSelf|dtComu\n3471|Benzina|2.099|0|$today\n3471|Benzina|1.869|1|$today\n3471|Benzina|2.199|0|$today\n3471|Gasolio|1.789|1|$today\n3471|Blue Diesel|1.959|1|$today\n3471|GPL|0.799|0|$today\n99|Benzina|1.5|1|$old\n");
    $r = fuel_it([$f($a), $f($p)]);
    ok("Italien („{$x}“): Selbstbedienung zählt, Sonderkraftstoffe und alte Meldungen nicht", count($r) === 1 && $r[0][2] === ["p95" => 1.869, "diesel" => 1.789] && abs($r[0][0] - 11.76247) < 1e-4, $r);
}
$r = fuel_mx([$f('<?xml version="1.0"?><places><place place_id="1"><name>UNO</name><cre_id>PL/1</cre_id><location><x>-100.31</x><y>25.67</y></location></place><place place_id="2"><name>DOS</name><location><x>0</x><y>0</y></location></place></places>'),
    $f('<?xml version="1.0"?><places><place place_id="1"><gas_price type="regular">23.5</gas_price><gas_price type="premium">0.01</gas_price></place><place place_id="1"><gas_price type="diesel">26.9</gas_price></place></places>')]);
ok("Mexiko: Preise über mehrere Einträge, Platzhalter weg", count($r) === 1 && $r[0][2] === ["regular" => 23.5, "premium" => null, "diesel" => 26.9], $r);
$r = fuel_is([$f('{"stations":[{"bensin95":232.1,"company":"Atlantsolía","diesel":300.9,"geo":{"lat":65.69913,"lon":-18.135231},"key":"ao_000","name":"Baldursnes"}]}')]);
ok("Island", $r[0][2] === ["p95" => 232.1, "diesel" => 300.9], $r);
if (is_file("/tmp/gv_gas.min.json")) { $r = fuel_is(["/tmp/gv_gas.min.json"]); ok("Island, echte Liste: ".count($r)." Tankstellen", count($r) > 150 && count(array_filter($r, fn($x) => $x[2]["p95"])) > 150); }
exit($bad ? 1 : 0);
