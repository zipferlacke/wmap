# WMap – Karte, Navigation und Touren

WMap ist eine Karte für unterwegs: suchen, Routen planen, navigieren, Touren
planen und aufzeichnen, Wanderwege entdecken – alles auf Basis offener Daten
(OpenStreetMap), ohne Konto und ohne dass eigene Daten das Gerät verlassen.

Online: <https://app.wuefl.de/wmap/> · als App installierbar (PWA), als
Desktop-App (Tauri, siehe [`src-tauri/README.md`](src-tauri/README.md)) und für
Android (`tauri-android wmap`, siehe [Werkzeuge](#werkzeuge)).

Diese Datei beschreibt **jede Ansicht so, wie sie sich verhält** – mit den
Zahlen, die im Code stehen. Sie ist zum Nachprüfen gedacht („ist das so
gewollt?“) und als Grundlage für Erklärungen in der App.

---

## Inhalt

1. [Aufbau: zwei Hauptbildschirme](#1-aufbau-zwei-hauptbildschirme)
2. [Karte](#2-karte)
3. [Suchen und Orte](#3-suchen-und-orte)
4. [Route planen](#4-route-planen)
5. [Navigation](#5-navigation)
6. [Ebenen: Satellit, Wege, Plugins](#6-ebenen-satellit-wege-plugins)
7. [3D, Gelände und Höhen](#7-3d-gelände-und-höhen)
8. [Tastatur und Street View](#8-tastatur-und-street-view)
9. [Übersicht (Dashboard)](#9-übersicht-dashboard)
10. [Meine Touren: Geplant, Aufgezeichnet, Bus & Bahn, Orte](#10-meine-touren-geplant-aufgezeichnet-bus--bahn-orte)
11. [Tour planen](#11-tour-planen)
12. [Aufzeichnen](#12-aufzeichnen)
13. [Entdecken](#13-entdecken)
14. [Erweiterungen und eigene Ebenen](#14-erweiterungen-und-eigene-ebenen)
15. [Sicherung & Synchronisation: Ordner, Health Connect](#15-sicherung--synchronisation-ordner-health-connect)
16. [Teilen, Standort anfragen, Bild in Bild](#16-teilen-standort-anfragen-bild-in-bild)
17. [Mitmachen bei OpenStreetMap, Meldungen](#17-mitmachen-bei-openstreetmap-meldungen)
18. [WMap-Konto (OpenStreetMap) und Server](#18-wmap-konto-openstreetmap-und-server)
19. [Einstellungen](#19-einstellungen)
20. [Offline und Datenverbrauch](#20-offline-und-datenverbrauch)
21. [Was wo gespeichert wird](#21-was-wo-gespeichert-wird)
22. [Aufruf per Link](#22-aufruf-per-link)
23. [Android Auto](#23-android-auto)
24. [Werkzeuge](#werkzeuge)
25. [Entwicklung](#entwicklung)

---

## 1. Aufbau: zwei Hauptbildschirme

| Bildschirm | Wozu | Datei |
|---|---|---|
| **Karte** | Start. Suchen, Route, Navigation, Aufzeichnen | `index.html` |
| **Übersicht** | Kacheln zu allen Ansichten, Gespeichertes, Dank | `dashboard.html` |

Man startet immer mit der Karte.

- **Seiten mit Karte** (Karte, Meine Touren, Entdecken, Tour planen) haben
  oben rechts das **Menü** (neun Punkte): oben die Schnellwege – Übersicht,
  Karte, Meine Touren, Tour planen, Entdecken, Erweiterungen –, nach einem
  Strich die Einträge der Seite (auf der Karte z. B. Aufzeichnen, Standort
  teilen/anfragen, Tastatur, Einstellungen). Mitmachen steht nicht
  im Menü, sondern in der Übersicht und im Hinweis nach einer Fahrt.
- **Seiten ohne Karte** (Übersicht, Plugins, Einstellungen, Sicherung &
  Synchronisation, Offline, GPX öffnen) zeichnen keine Karte, sondern haben
  eine **Navigationsleiste** – am Rechner links, am Handy unten:
  Karte · Übersicht · Touren · Entdecken · Erweiterungen (`js/ui/appbar.js`).

**Kartenseiten mit Panel** (Meine Touren, Entdecken) sind alle gleich gebaut:

- Karte über den ganzen Bildschirm, daneben das Panel als **Seitenleiste zum
  Ziehen** – ein `userDialog` aus wuefl-libs mit `position: { wide: 'left',
  small: 'bottom' }` und `backgroundUsage` (`js/ui/side-panel.js`): **am
  Rechner links in voller Höhe, am Handy von unten**. Kein grauer Hintergrund:
  die Karte bleibt bedienbar. Der Inhalt steht im HTML der Seite und zieht beim
  Start in den Dialog um – hinter dessen Formular, weil die Seiten eigene
  Formulare haben (Suche, Bewertung). Was die Bibliothek nicht anbietet, läuft
  dort über ihren Griff: Starthöhe am Handy (58 %), gemerkte Größe und
  Einklappen aus dem Programm.
- **← oben links:** in der Liste zurück zur Übersicht, in einer Detailansicht
  zurück zur Liste. Im Detail steht oben der Name der Tour/des Wegs.
- **✕ oben rechts:** schließt die Seite und führt zur Karte.
- **Griff** über die ganze Kante (am Rechner der rechte Rand, am Handy oben):
  **ziehen** macht das Panel breiter bzw. höher (mind. 300 px, höchstens
  70 % der Breite; am Handy bis 92 % der Höhe). **Weiter als das
  Minimum gezogen** klappt es ganz ein – nur der Griff bleibt am Rand.
  **Antippen** klappt ein und aus; Pfeiltasten auf dem Griff ändern die Größe.
  Größe und Zustand bleiben gespeichert.
- **Esc:** im Detail zurück zur Liste, in der Liste klappt Esc das Panel ein
  (führt aber nie aus der Seite heraus).
- Die Karte passt ihren Ausschnitt an den freien Platz neben/über dem Panel an.

---

**Zurück-Taste** (`js/core/back.js`, auf jeder Seite als erstes Modul geladen):
Handy und Browser wirken wie der Zurück-Knopf dessen, was oben liegt. Ein
modaler Dialog (Rückfrage, Diagramm im Vollbild …) geht zu und die Seite
bleibt – er legt beim Öffnen einen Eintrag in den Verlauf, per Knopf
geschlossen verschwindet der still wieder. Karte, Meine Touren und Plugins
führen ihren eigenen Verlauf; Entdecken drückt mit `trapBack()` das ← der
Detailansicht, in der Liste verlässt Zurück die Seite. Seiten, deren ← auf eine
andere Seite führt (Eigene Ebenen, Offline-Karten, Offline, Tourenplaner),
markieren es mit `data-back` – Zurück drückt dann genau diesen Knopf, statt
zur zuvor besuchten Seite zu gehen.

## 2. Karte

- **Navigation unten bzw. links** (ui/appbar.js): Karte · Übersicht · Touren ·
  Entdecken · Plugins – am Handy unten (ein offener Dialog legt sich darüber,
  sein ✕ gibt sie frei), am Rechner als Leiste links; beim Navigieren weg.
- **Dialoge am Rechner links** unter der Suche, so hoch wie ihr Inhalt – die
  Karte rechts bleibt frei und passt Routen und Orte daneben ein.
- **Ampeln** ab Zoom 15 als kleines Symbol – nur wo eine steht, ohne Rot/Grün
  (OSM `highway=traffic_signals` per Overpass; die Grundkarte kennt keine
  Ampeln). Geholt wird in Feldern von etwa 1 km: nur Felder im Blick, die
  noch fehlen – beim Verschieben der neue Streifen, beim Zurückschieben
  nichts. Die Abfrage fragt die Server nacheinander statt parallel; ein
  Server, der ablehnt (429 bzw. 406) oder überlastet ist (5xx), bekommt 60,
  30 bzw. 20 s Pause – das gilt für alle Overpass-Abfragen der App.
  Geneigt verschwindet eine Ampel hinter einem Haus (MapLibre zeichnet
  Symbole sonst durch die Häuser): Sichtstrahl von der Kamera zur Ampel (2 m
  hoch) gegen Grundriss und Höhe der Häuser aus den Kacheln, nach jeder
  Bewegung und währenddessen höchstens alle 250 ms.
- **Overpass und Kennung:** Die öffentlichen Server verlangen einen
  User-Agent oder Referer, der die App eindeutig erkennen lässt (sonst 406;
  [Nutzungsregeln](https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances):
  unter 10 000 Abfragen und 1 GB am Tag, nach 406/429 mindestens 30 s
  Pause). Im Browser schickt der Browser den Referer `app.wuefl.de` mit. Die
  Apps laufen auf `tauri://localhost` bzw. `http://tauri.localhost` – ohne
  bzw. ohne eindeutigen Referer; dort fragt die App selbst (Befehl
  `overpass` in `src-tauri/src/lib.rs`, nur die Server aus
  `API.overpass`) mit User-Agent `WMap/<Version> (+https://wuefl.de/wmap)`
  und Referer `https://app.wuefl.de/wmap/`. Eine E-Mail braucht es nicht.
  **Reihenfolge** (`API.overpass`, `serverOrder` in `js/services/overpass.js`): zuerst private.coffee und
  dresel.systems, je Seitenaufruf gelost, dann VK Maps, zuletzt overpass-api.de – dessen Betreiber (FOSSGIS)
  erlaubt [10 Anfragen je Minute für alle Nutzer einer App zusammen](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/).
  dresel.systems hat je Erdteil eine Datenbank, ist auf dem Stand vom Vortag und antwortet außerhalb leer statt mit
  einem Fehler: `overpass-regions.js` fragt es nur, wo es sicher passt, und nicht für „Mitmachen“ (`fresh`).
  **Zwischenspeicher** (`bEnd/overpass.php`, `share`): Ampeln, Zugang von Parkplätzen, Details für Street View, Linien und
  bekannte Wege nach Nummer hebt der WMap-Server einen Tag auf (`bEnd/data/overpass/`, höchstens 300 MB). Fällt er aus,
  fragt die App selbst. Alles andere hängt am genauen Ausschnitt und geht weiter direkt an die Server.
- **Kartenbild:** OpenFreeMap „Liberty“ mit deutschen Namen (`name:de` vor
  `name`; bei nicht-lateinischer Schrift steht der deutsche Name vorn und das
  Original darunter). Gebäude haben Farben nach Nutzung; Dächer sind eine eigene
  Fläche. Den aufgemalten Schatten am Boden gibt es seit 3.0.0 nicht mehr – der
  versetzte Grundriss ließ die Häuser schräg von nah schweben.
- **Globus:** ganz herausgezoomt ist die Erde eine Kugel.
- **Hell und dunkel:** Karte und App folgen dem Modus des Geräts (auch wenn er
  abends umschaltet) oder fest „Hell“/„Dunkel“ aus Einstellungen → Darstellung.
  Dunkel wird der helle Kartenstil umgefärbt – Wasser bleibt blau, Wald grün,
  Straßen heller als der Boden, Häuser fast grau; 3D, POIs und eigene Ebenen
  bleiben. Knöpfe, Popups und Dialoge wechseln mit.
- **Knöpfe rechts oben** (alle 40 px, eckig mit runden Ecken wie der Menüknopf
  darüber): Zoom +/−, Kompass (Norden oben; zeigt die Neigung),
  eigener Standort, **Ebenen** (siehe [6](#6-ebenen-satellit-wege-plugins)),
  Gelände an/aus.
- **Eigener Standort von Anfang an:** Ist der Standort schon freigegeben,
  steht der Punkt gleich auf der Karte – auch in der Routenansicht, wo
  „Mein Standort“ keinen eigenen Startpunkt hat –, ohne dass die Karte
  dafür verschoben wird (`showDot` in `js/app/core.js`: der Standort-Knopf
  startet „im Hintergrund“). Ein Tipp auf den Knopf springt wie gewohnt
  hin. Gefragt wird beim Start nicht. In der **Routenansicht** steht er als
  Pfeil wie in der Navigation (weiße Scheibe, blauer Pfeil in
  Blickrichtung; `.wmap-arrow`, `body.route-view`).
- **Folgen endet, wenn die Karte von selbst woanders hingeht** (Route
  einpassen, Ort zeigen – `releaseLock` in `js/app/core.js`): MapLibre
  lässt den Standort-Knopf nur beim Verschieben los, nicht bei einem Flug
  mit Zoom; die Routenübersicht sprang sonst mit der nächsten
  Standortmeldung zurück zum eigenen Standort.
- **Quellenangabe:** nur ein kleines (i) unten links, das erst beim Antippen
  aufgeht. Ausführlich stehen die Quellen, Version und Impressum unten auf
  der Übersicht (Danke-Banner).
  In der Navigation gibt es kein (i).
- **Letzter Ausschnitt:** Die Karte merkt sich Mitte, Zoom, Neigung und
  Richtung (`wmap.view`) und startet dort wieder.
- **Symbole der Orte** (`js/map/poi-icons.js`): ein runder Knopf in der Farbe
  der Art mit weißem Symbol aus der Icon-Schrift (Material Symbols Rounded, wie
  überall in der App) – Parkplatz, Fahrradständer, Mülleimer, Bus, Straßenbahn,
  Bäckerei, Drogerie, Supermarkt, Trinkwasser und gut 150 weitere – statt der
  Symbole des Grundstils. Gibt es eine WMap-Kategorie, gelten deren Symbol und
  Farbe; der Dialog zeigt dasselbe (auch ohne Kategorie: `iconForTags`).
  Schranken, Poller und Tore ohne Symbol. Gezeichnet erst, wenn die Karte ein
  Bild braucht (`poi:<Klasse>:<Unterklasse>`).
- **Antippen:** ein Ort der Karte (Laden, Haltestelle …) öffnet seine Karte
  unten; ein Treffer einer eigenen Ebene zeigt alle Werte des Objekts.
- **Haltestellen und Bahnhöfe** (die Symbole der Grundkarte):
  - Zuerst der **Fahrplan** (EFA der NVBW, ganz Deutschland, gut ¼ s, mit
    Echtzeit, wo es sie gibt). Seine Steige haben Koordinaten: der nächste
    zum angetippten Symbol ist **diese Straßenseite**, also eine Richtung
    (passt der IFOPT-Schlüssel aus OSM, zählt der – auch wenn die EFA eine
    andere Kreisnummer nutzt).
  - Nur noch **Abfahrten**, zeitlich sortiert: Uhrzeit, Verspätung, Linie,
    Ziel, „in N min“, Steig. Darüber die Wahl des Steigs: **Hier** (die
    angetippte Seite – Vorgabe), **Alle Steige** oder ein einzelner Steig.
  - **Frühere Abfahrten** über der Liste holen schon Abgefahrene davor (erst eine
    halbe Stunde zurück, wenn dort nichts fährt zwei und zwölf Stunden; mehrmals
    möglich, die späteren bleiben stehen, Abgefahrenes blass).
  - Eine Abfahrt antippen zeigt **genau diese Fahrt** auf der Karte –
    Verlauf und Halte aus dem Fahrplan (XML_STOPSEQCOORD_REQUEST, rund ⅕ s):
    ab hier kräftig, der Weg bis hierher blass. Darunter klappt auf, wann sie
    wo ist: alle Halte mit Zeit, gefahrene blass, dieser Halt fett. Kennt der
    Fahrplan den Verlauf nicht, kommt die Linie aus OSM (Overpass).
  - OSM (Overpass) läuft nur nebenher im Hintergrund-Modus für die echten
    Linienfarben; ohne Fahrplan liefert es die Linien.
  - **Merken** (wie bei jedem Ort) legt die Haltestelle als Lesezeichen ab –
    in der Routenplanung mit Bus & Bahn steht sie dann ganz oben.
  - Ein eigenes Liniennetz wird nie gezeichnet.

- **Geneigte Karte:** Orte der Grundkarte hinter einem Haus werden ausgeblendet (`js/map/poi-hide.js`,
  Sichtstrahl wie bei den Ampeln), MapLibre zeichnet Symbole sonst über die 3D-Häuser. Das eigene Haus
  verdeckt einen Ort erst, wenn er mehr als 12 m hinter der Wand zur Kamera liegt; verdeckte lassen sich
  nicht antippen. Flach oder unter Zoom 15 wird nichts gerechnet.
- **Suchdienst nicht erreichbar:** Photon wird einmal wiederholt; danach zeigt die Suche statt
  einer Fehlermeldung Namen aus dem geladenen Kartenausschnitt (`mapPlaces` in `js/app/search.js` –
  Orte, POIs, Straßen, Gewässer) und darunter einen Hinweis. Enter in Start oder Ziel nimmt den ersten
  davon. Kostet beim normalen Suchen nichts.
- **Reicht das Tageslicht?** (`js/core/daylight.js`, `js/core/sun.js`, gerechnet auf dem Gerät): Zu Fuß und mit dem Rad steht
  unter der Route, wenn man erst nach Sonnenuntergang ankommt, der Weg länger ist als der Tag oder es schon dunkel ist. In der
  Navigation kommt der Hinweis einmal, 45 Minuten vor Sonnenuntergang. „Tour starten“ zeigt bei Eintagestouren, bis wann man
  heute losgehen muss.
- **Sperrungen & Baustellen** abseits der Autobahn (`bEnd/roads.php`, `js/services/roads.js`): offene Daten der
  Straßenverwaltungen, kostenlos und ohne Schlüssel – Baden-Württemberg, Schleswig-Holstein, Niedersachsen
  (Bundesstraßen), Mecklenburg-Vorpommern, Hamburg, Berlin, Brandenburg, Sachsen, Sachsen-Anhalt, München, Köln, die Niederlande,
  Flandern, Luxemburg, Frankreich (mautfreie Nationalstraßen), Finnland und Litauen.
  - **Auf der Karte:** immer, ab Zoom 12, ohne Schalter (`js/app/roads-layer.js`); Geplantes (14 Tage) blass. Antippen zeigt
    Grund, Zeitraum, Umleitung und Quelle. Nicht bei schlechtem Netz und nicht in eingebetteten Karten; ein Kasten von
    0,1° je Anfrage, 5 Minuten gemerkt.
  - **Auf der Route** (Auto): steht unter „Verkehrslage“, zusammen mit der Autobahn. „Vollsperrung“ heißt es nur, wenn ein
    Stück der Route auf der gesperrten Strecke liegt, die Richtung stimmt und sie zur Ankunftszeit gilt (Nachtsperrungen);
    **Umfahren** rechnet die Route darum herum. Unsichere Meldungen (`soft`) werden nur gezeigt.
  - **Server:** holt eine Quelle erst, wenn jemand in ihre Gegend schaut, und hebt sie 10–60 Minuten auf (`bEnd/data/roads/`).
    `roads.php?status` zeigt Stand und Fehler je Quelle. Kein Cronjob. Neue Quelle: ein Eintrag in `ROADS`.
- **Ladesäulen** (Kategorie, neben den Tankstellen – dort führt ein Chip direkt hin): In Deutschland mit Belegung aus der
  Ladesäulen-Datenbank der MobiData BW (offen, ohne Schlüssel; `js/services/charging.js`), Filter „Nur freie“, „ab 50 kW“
  und Stecker. „Entlang der Route“ und im Auto stehen Leistung und freie Ladepunkte an den ersten zwölf. Außerhalb
  Deutschlands kommen Leistung und Stecker von Open Charge Map, wenn in `bEnd/keys.php` ein (kostenloser) Schlüssel steht
  (`'openchargemap' => '…'`), sonst aus OpenStreetMap; die Belegung meldet dort niemand in einer gemeinsamen Quelle.
- **Linie suchen:** „Bus 11“, „Linie9“, „Göttingen Bus 154“, „Göttingen Linie 154“, „Darmstadt Bus H“, „S3“ – in der
  Suche steht die Linie als erster Vorschlag (ohne Anfrage, `js/app/lines.js`). Antippen sucht sie beim genannten Ort,
  sonst um den Standort bzw. die Kartenmitte (`services/transit.js` `findLines`); gleichnamige Städte gehen dabei kleinen Orten in
  der Nähe vor. Die Karte springt sofort zum Ort, dann zur Linie. Alles steht in der Seitenleiste (`js/app/panel.js`, wie Meine Touren):
  - **Richtung** oben zum Umschalten, aus jeder Quelle höchstens zwei je Linie. Darunter die **Varianten** (`js/app/line-variants.js`): die Ziele
    der Fahrten, bei nur einem Ziel die Wege („über …“). Eine gewählte Variante gilt für Liste und Karte. `lineSamples` holt dafür zwei gewöhnliche
    Dienstage (in gut zwei und sieben Wochen), so stehen auch Schulfahrten in den Ferien da; fährt eine in den nächsten Tagen nicht, zeigt die Leiste
    ihre Fahrten an einem solchen Tag. Den Weg jeder Abfahrt liefert die EFA mit (`includeCompleteStopSeq`).
  - **Abfahrten** dieser Linie darunter: am nächsten Halt zum Standort (bis 3 km), sonst zum
    gesuchten Ort, jeder andere Halt ist wählbar. Antippen zeigt die Fahrt mit Zeiten auf der Karte, unten stehen alle Halte.
  - `lineDepartures`: Die EFA schaut etwa einen Tag voraus; sind das zu wenige Fahrten, kommen die vier folgenden Tage dazu.
    Kennt sie für die Linie keine, fragt WMap die übrigen Anbieter. Transitous fasst Varianten einer Richtung zusammen.
  - **Zuerst der Fahrplan** (`services/timetable` `findLines`): Die EFA nennt alle Linien „154“ in Deutschland
    (`XML_SERVINGLINES_REQUEST`); welche hier fährt, sagen Ort und Halte (`XML_COORD_REQUEST`, `XML_LINESTOP_REQUEST`),
    zuerst im Umkreis von 8 km, dann 30 km.
    Verlauf, Halte und Zeiten kommen von ihrer nächsten Fahrt (`XML_DM_REQUEST` mit `line=`) – auch wenn die erst morgen
    früh fährt. Außerhalb Deutschlands Transitous: Abfahrten im Umkreis zu einer Tageszeit, zu der die Linie fährt.
  - **Sonst OpenStreetMap** (Overpass): im Umkreis von 30 km, nur der Verkehrsverbund der nächsten.
- **Bus & Bahn außerhalb Deutschlands:** Abfahrten, Verlauf und Verbindungen über
  [Transitous](https://transitous.org) (`services/timetable/motis.js`; MOTIS, ohne Schlüssel) – fast ganz Europa, die USA und
  viele andere Länder, Echtzeit, wo sie offen ist. In Deutschland fragt WMap es erst, wenn EFA, RMV und TRIAS ausfallen: Der
  Dienst ist ehrenamtlich und nur für freie, nicht kommerzielle Projekte ([Regeln](https://transitous.org/api/)). Wer WMap
  für viele Leute betreibt, meldet sich vorher dort.
- **Bus & Bahn** (Art in der Routenplanung): Verbindungen nach Fahrplan über
  die EFA der NVBW (ganz Deutschland, ohne Schlüssel, Echtzeit wo es sie
  gibt). Keine Navigation; Zwischenziele zählen hier nicht.
  - **Wann:** im Formular „Abfahrt ab“ oder „Ankunft bis“ mit Datum und
    Uhrzeit; leer heißt jetzt, „Jetzt“ setzt zurück. Fahrten vor der Zeit
    (bzw. mit späterer Ankunft), die die EFA mitliefert, fallen weg.
  - **Schnell zuerst:** Die Verbindungen kommen ohne Verlauf und
    Fußweg-Texte (`genC=0`, `genP=0` – rund 3 s statt 9 s, ein Drittel der
    Daten) und stehen erst von Halt zu Halt auf der Karte. Für die gewählte
    Verbindung lädt `refineJourney()` den echten Verlauf nach (je Fahrt aus
    dem Fahrplan, Fußwege über Valhalla samt Wegbeschreibung) – gut 1 s.
  - Zwei Anfragen zugleich (normal und „langsam umsteigen“), zusammen bis
    zu sechs Verbindungen: Abfahrt–Ankunft, Linien, Dauer, Umstiege und
    „Schnellste“ (bei „Ankunft bis“: „Späteste Abfahrt“) bzw. „≥ N min
    umsteigen“ / „knapp: N min umsteigen“.
  - **Frühere Verbindungen** über der Liste setzt die vorigen davor, immer wieder
    (gefragt wird nach Ankunft bis zur ersten gezeigten, so entsteht keine Lücke).
  - **Filter-Knopf** (siehe [4](#4-route-planen)): Verkehrsmittel
    (Fernzüge ICE/IC, Regionalzug/S-Bahn, U-Bahn/Tram, Bus), **Umsteigezeit
    mindestens** 2–20 min, **Schnellste auch zeigen** (auch wenn knapp).
    Gezeigt werden alle mit genug Umsteigezeit, dazu – wenn eingeschaltet –
    die schnellste.
  - **Abschnitte direkt unter der gewählten Verbindung** (die
    Wegbeschreibung unten entfällt bei Bus & Bahn): „Zu Fuß nach …“ mit
    Zeit, Strecke und Tempo; „Bus 91 nehmen → Roringen“ mit Einstieg →
    Ausstieg samt Steigen, Halte · Fahrzeit · km. Zwischen zwei Fahrten
    steht immer die Umsteigezeit und wo (knapp: orange). Einen Abschnitt
    antippen (Liste oder Karte) hebt ihn hervor, zoomt hin und klappt die
    Halte dazwischen mit Zeiten bzw. den Fußweg auf.
  - Auf der Karte jede Fahrt in der Farbe ihres Verkehrsmittels, Fußwege
    gestrichelt, an jedem Ein- und Ausstieg ein Punkt.
  - **Merken** legt die Verbindung unter Meine Touren → Bus & Bahn ab.
  - **Ticket bei der Bahn** (wenn Züge dabei sind): Suche auf bahn.de mit
    erstem und letztem Bahnhof und Abfahrt. Reine Bus-/Tramfahrten haben
    keinen Link (Verbund, Deutschlandticket).

## Sprachen

Alle Texte stehen in `appdata/lang/<sprache>.json` (`de_DE.json`), verschachtelt wie auf dem Bildschirm; im Code
`t('settings.look.theme.title')`, im HTML `data-i18n` (`js/core/i18n.js`). Neue Sprache: `de_DE.json` kopieren, unter
`_meta` Name und `locale` setzen, übersetzen, `python3 appdata/version.py` laufen lassen. Fehlendes bleibt Deutsch.
Dazu gehören auch Listen mit Wörtern, die Eingaben auswerten (`categories.*.terms`, `lines.words`,
`search.words.filler`, `tracks.names.filler`, die deutschen werden immer mitverstanden), die Meldungen des Servers im
Wortlaut (`server`, dort nur die Werte in anderen Sprachen ändern) und optional `news` für Neuigkeiten
(`welcome`, `changes`, `messages`). Immer Deutsch: Hinweise und Kommentare an OpenStreetMap (`tBase`), Ordner- und
Dateinamen im Sync-Ordner. Noch nicht übersetzbar: die nativen Android-Auto-Texte (`tools/android/car`).

## Server

Dienste mit einer Liste in `API` (`js/core/config.js`) laufen über `askServer` (`js/services/servers.js`): gemischt,
beim Ausfall einmal wiederholt, dann der nächste, 10 Minuten Pause. Ein weiterer Server ist nur eine Zeile, er muss
dieselbe Schnittstelle sprechen und CORS erlauben. Photon, Valhalla und EFA laufen so; Overpass hat seine eigene
Umschaltung (`services/overpass.js`).

## 3. Suchen und Orte

- **Suchfeld oben:** Orte, Adressen und Kategorien. Tippfehler werden
  verziehen („Parkplaz“, „Backerei“: ein Buchstabe Abweichung).
- **Nahes zuerst** (`js/services/geocode.js`): Photon reiht bekannte Orte
  weit weg – auch im Ausland – gern vor gleichnamige um die Ecke. Darum
  fragt die Suche zusätzlich nur die Umgebung (40 km um den eigenen
  Standort, solange er im Kartenausschnitt liegt, sonst um die Kartenmitte)
  und stellt diese Treffer nach vorn; nur ein großer Ort (Stadt, Land) als
  erster Treffer bleibt vorn – wer „Berlin“ tippt, meint Berlin. Unter dem
  Namen steht der **Ort vor der Gemeinde**: „Rittmarshausen, Gleichen“
  statt nur „Gleichen“.
- **Entfernung an jedem Treffer** (rechts über der Art), sobald der eigene
  Standort bekannt ist: bei den ersten drei die Strecke auf der Straße –
  dieselbe Zahl wie danach in der Route, gerechnet mit dem zuletzt
  genutzten Profil –, bei den übrigen „≈“ und die Luftlinie. Die genauen
  Zahlen kommen kurz nach der Liste (`fillRoad` in `js/app/search.js`,
  `roadDistances` in `js/services/routing.js`).
- **Koordinaten und Links** (`js/app/search-direct.js`, ohne Suchdienst): Wer
  eine Koordinate tippt oder einen Link einfügt, bekommt genau einen Vorschlag;
  Enter zeigt den Punkt mit Adresse wie langes Drücken. Gelesen werden
  (`js/core/coords.js`): Dezimalgrad mit Punkt oder Komma („51.5319, 9.9355“,
  „51,5319 9,9355“, „N 51.5319 E 9.9355“), Grad/Minuten/Sekunden
  („51°31'55"N 9°56'08"E“), Grad mit Dezimalminuten („N 51° 31.914 E 009°
  56.130“), **MGRS/UTMREF** („32U NC 64889 09391“, auch ohne Leerzeichen und
  kürzer: „32U NC 648 093“ = 100-m-Quadrat), UTM („32U 564398 5710079“) und
  Plus Codes („8FVC9G8F+6X“, kurz mit Ort: „9G8F+6X Zürich“). Links
  (`js/core/map-links.js`): **WMap** (app.wuefl.de, dev.wuefl.de … – „WMap-Link
  öffnen“ geht auf die Seite: Tour, Aufzeichnung, Ort, Route), OpenStreetMap
  (`#map=`, Marker, `/node|way|relation/…` – dann mit Details),
  Google Maps (Stecknadel samt Name, `@`, `?q=`, Suche), Apple Karten, Bing,
  `geo:`; Google-Kurzlinks (maps.app.goo.gl) löst nur Google auf – dazu ein
  Hinweis. Auch in den Feldern der Routenplanung: eine Koordinate wird
  Wegpunkt. Adressen mit Hausnummer („Weg 1, 2“) bleiben Suche.
- **Adresse sofort:** Lange auf ein Haus gedrückt, steht Straße und Hausnummer in Millisekunden im Titel
  (`js/map/tile-address.js`): die nächste Hausnummer aus der Kachel der Karte (Zoom 14, liegt schon im Browser; höchstens 40 m) und die ihr
  nächste Straße. Liegen zwei Straßen fast gleich nah (Ecke), steht sie nur als „bei …“ darunter. Photon ergänzt
  Postleitzahl und Ort und berichtigt; ohne Netz bleibt die Adresse aus der Karte.
- **Koordinaten jedes Orts** stehen im Sheet direkt unter den Knöpfen: Breite/Länge
  und MGRS (das Gitter von NATO, Bundeswehr, Feuerwehr, THW, auf 1 m) – ein
  Tipp kopiert (`paintCoords` in `js/app/place.js`).
- **Kategorien** („Parkplatz“, „Bäckerei“, „Fluss“ …): zuerst sofort aus den
  Kartenkacheln (Zoom 14, ohne Netzabfrage), dann ergänzt aus Overpass
  (Flächen, Linien, seltene Kategorien). Restaurants zeigen auch Imbisse.
- **Treffer mit Nummer:** In jeder Trefferliste (Kategorie, Erreichbarkeit,
  entlang der Route, in der Navigation) trägt der Eintrag seine Nummer am
  Namen – „Parkplatz, (3)“ – und steht mit derselben Nummer auf der Karte:
  eine Pille in der Farbe der Kategorie mit ihrem Symbol und der Nummer,
  auch an Flächen (`numberHits` in `js/app/category.js`; Ebenen `hl-nr`,
  `poi-nr`, Bild `hit-<Kategorie>-<Nummer>` in `js/map/map.js`). Treffer,
  die die Liste nicht mehr zeigt, behalten den Tropfen ohne Nummer.
- **Ortskarte:** Name, Art, Öffnungszeiten (die nächsten sieben Tage, siehe unten),
  Ausstattung als Chips (Außenplätze, Toiletten für Gäste/öffentlich,
  Wickeltisch, WLAN, Klimaanlage, Hunde erlaubt), Adresse, Bild und Kurztext aus
  Wikipedia/Commons, an Bahnhöfen die Abfahrten, an Tankstellen die Preise, bei Lokalen die
  Speisekarte, bei Sehenswertem Fotos (alles unten). Knöpfe: **Route**, Teilen,
  Merken; dazu Erreichbar, Umsehen, Bearbeiten (OSM) bzw. am freien Punkt „Hier
  eintragen“ – erst nach dem Pfeil
  („Als Start“ gibt es in der Routenplanung).
- **Fehlt noch:** Hat ein Laden, Lokal, Museum … keine Öffnungszeiten (`lacksHours`) oder ein Lokal keine
  Speisekarte (weder verlinkt noch auf der Website gefunden), steht das als Zeile da, mit OSM-Konto mit „Hinzufügen“,
  ohne mit „Vorschlagen“ (geht als Hinweis). Der Knopf öffnet einen Dialog nur mit Zeiten bzw. Speisekarte und Website; vorhandene
  Zeiten haben „Ändern“. Die
  Speisekarte ist ein Link (`website:menu`: Seite, PDF oder Bild) – Fotos nimmt OpenStreetMap nicht auf.
- **Speisekarte** (`js/app/menu.js`, `bEnd/menu.php`): Der WMap-Server sucht sie auf der Website des Lokals (`website:menu`,
  sonst `website`, höchstens vier Seiten): schema.org-Daten, Zeilen mit Preis, sonst PDF oder Bild. Im Ortsblatt steht der
  Chip „Speisekarte“ neben „Website“, er öffnet die Karte in der Seitenleiste (`js/app/panel.js`) mit Suche und Abschnitten; PDFs (bis 40 MB) zeichnet PDF.js (`libs/pdfjs/`, erst bei
  Bedarf geladen). Steht im PDF richtiger Text, liest `js/app/menu-pdf.js` daraus Gerichte, Abschnitte und Preise (nach Spalten,
  Schriftgröße und Lage), das Original liegt daneben; ist die Aufteilung unsicher (eingescannt, Namen gezeichnet, Fließtext), kommt nur
  das Original, vorher versucht es die Texterkennung: `js/app/menu-ocr.js` zeichnet die Seiten und liest sie auf dem Gerät mit Tesseract
  (`libs/tesseract/`, rund 5 MB, erst beim Öffnen einer solchen Karte, bei Datensparen auf Antippen), `js/app/menu-layout.js` ordnet Namen, Zutaten und Überschriften nach Lage und
  Größe zu; Preise kommen genau aus dem PDF-Text, soweit vorhanden. Preise ohne sicheren Namen fallen weg. Alles aus einer PDF
  Gelesene trägt „Experimentell“, Gerichte von der Website nicht. Das Ergebnis merkt sich
  der Browser für die letzten acht Karten; beim nächsten Öffnen lädt das PDF dann erst für „Original“. „Stand …“: Datum aus dem PDF, sonst was der Server der Website nennt. Mehrere Karten: die der Filiale (Ortsteil, Stadt)
  zuerst, die anderen in einer Auswahl oben (erst dann geladen). Die Leiste hat oben „Menü“ und „Original“ (PDF, Bild oder Website). Immer mit Verweis auf die Quelle, auf dem Server einen Tag gemerkt (`data/menu/`). Der Server ruft nur
  öffentliche Adressen ab, je Absender begrenzt, und gibt Dateien nur mit eigener Unterschrift heraus. Karten, die nur mit
  JavaScript erscheinen oder ein eingebettetes Fremdsystem sind, kann er nicht lesen – dann ein Verweis auf die Website.
- **Fotos** (`js/services/photos.js`, `js/ui/photos.js`): freie Fotos von Wikimedia Commons, bei Sehenswertem, Plätzen, Parks und
  Lokalen aus der Umgebung (35 bis 250 m) oder aus der Kategorie des Orts, in Entdecken entlang des Wegs. Groß immer mit Name,
  Lizenz und Quelle – das verlangen die Lizenzen. Davor bei Lokalen, Geschäften,
  Hotels, Museen und Freizeitorten „Bilder von der Website“ (bis zehn, auch aus der Galerie; ohne Logos): Der Server nennt nur die Adressen, geladen wird direkt von dort und
  mit Herkunft, damit eine Website das Einbinden sperren kann. `noimageindex` wird beachtet.
  Nicht bei Startseiten von Ketten (Werbung) und nicht bei Praxen, Schulen und Ämtern (dort meist Porträts).
- **Spritpreise** (`js/services/media.js`, `bEnd/fuel.php`): ohne Schlüssel in Frankreich, Österreich (die fünf billigsten je
  Sorte), Slowenien, Spanien, Italien (Stand 8 Uhr am Vortag), Island und Mexiko; Deutschland nur mit Tankerkönig-Schlüssel.
  Spanien, Italien, Island und Mexiko veröffentlichen nur ganze Listen: Der Server holt sie höchstens alle 1 bis 6 Stunden
  (`data/fuel/`, `fuel.php?status` zeigt Alter und Fehler) und beantwortet daraus jede Anfrage.
- **Öffnungszeiten** (`js/core/opening-hours.js`): die nächsten sieben Tage ab heute mit Datum, Feiertage beim
  Namen. Ausgewertet werden Feiertagsregeln (`PH`), feste Tage („Dec 24 08:00-13:00“), Betriebsferien, Saison,
  Wochen, „erster Donnerstag“, Sonnenstand und Zeiten über Mitternacht, immer in der Uhrzeit am Ort. Sagt OSM
  nichts zum Feiertag, behauptet WMap nicht „geöffnet“: Läden, Ämter und Praxen gelten in Ländern mit
  Feiertagsruhe (DE, AT, CH, LI, LU, NO, PL) als „vermutlich geschlossen“, sonst heißt es „Zeiten können
  abweichen“; „Feiertage eintragen“ öffnet den Bearbeiten-Dialog. Schulferien kennt WMap nicht.
  **Feiertage** (`js/core/holidays.js`): Regeln statt Datumslisten, rund 7 KB gepackt, für 45 Länder in Europa,
  die USA und Kanada, mit Bundesländern, Kantonen und Regionen; Feste nach dem Mond (Türkei, Bosnien …)
  fehlen. Land und Bundesland fragt `js/core/region.js` einmal je Gegend bei Photon und merkt sie sich.
- **Merken:** ein Tipp legt ein **Lesezeichen** in der Liste „Allgemein“ an
  (Ort, Adresse, Haltestelle); die Meldung bietet „Ändern“: eigener Name
  („Oma“, „Verein“ …), eine andere oder neue **Liste** („Hannover Urlaub“),
  Zuhause oder Arbeit. „Gemerkt“ antippen öffnet denselben Dialog mit
  „Entfernen“.
- **Orte der Karte nach Wichtigkeit** (`sortPois` in `js/map/map.js`): Der
  Grundstil zeigte Orte nur nach dem `rank` der Kacheln (Zoom 15/16/17). Jetzt
  stehen Supermärkte, Bäckereien, Ärzte, Apotheken, Krankenhäuser, Museen,
  Sehenswürdigkeiten, Burgen, Denkmäler, Parks, Zoos, Aussichtspunkte und
  Theater ab Zoom 14 (eigene Ebene `poi_early`, gewinnt bei Platzmangel);
  Kleidung, Schuhe, Bücher, Kaufhäuser, Schmuck, Handy, Parfüm, Spielhallen,
  Büros u. Ä. erst ab Zoom 17,5 (`poi_late`, verliert bei Platzmangel) –
  C&A, Karstadt, Only kommen eine Ebene tiefer. Bushaltestellen wie immer.
- **Je näher, desto mehr Orte** (`POI_PLACEMENT` in `js/map/map.js`): MapLibre
  prüft Platz in Bildschirmpixeln – der Name eines Ladens am Straßenrand
  überlappt auf dem Bild den Straßennamen, und bisher flog der Laden samt
  Symbol raus, beim Hineinzoomen um eine Viertelstufe bis zu 21 Orte, obwohl
  sie im Bild blieben. Jetzt sperren Straßennamen keinen Platz mehr und
  stehen immer (`text-ignore-placement`, `text-allow-overlap`), die Orte liegen
  darüber (unter den Ortsnamen); das Symbol bleibt auch ohne Namen
  (`text-optional`), der Name weicht unter, über, rechts oder links aus, und
  wer gewinnt, steht fest (`symbol-sort-key` = rank der Kacheln). Gemessen in
  Göttingen (Zoom 15–18,5): flach wie geneigt etwa doppelt so viele Orte,
  beim Hineinzoomen verschwinden meist 1–5; Straßennamen 30 flach / 20
  geneigt. Straßennamen fast schwarz mit weißem Rand (`STREET_NAME`).
- **Geneigte Karte scharf beschriftet:** Straßennamen stehen aufrecht entlang
  der Straße (`text-pitch-alignment: viewport`) statt flach auf dem Boden –
  steil von der Seite waren sie gestaucht und unscharf. MapLibre vergrößert
  Namen und Symbole vorn bis aufs Vierfache; angepasst
  (`tools/maplibre-anpassen.py`) liegt der Faktor zwischen 0,5 (hinten) und 1
  – nie größer als eingestellt.
- **Speicher mit Gelände** (`drapeTogether` in `js/map/map.js`): MapLibre malt
  mit Gelände die Bodenebenen je Geländekachel in eine Textur von 2048 × 2048
  (16 MB), und zwar je Folge von Bodenebenen zwischen anderen Ebenen eine. Es
  waren 6 Folgen – am Darmstädter Schloss geneigt 1,7 GB Grafikspeicher, das
  iPad 9 (3 GB) lud die Seite immer wieder neu. Mit Gelände stehen jetzt alle
  Bodenebenen vor den übrigen (eine Folge; am Bild ändert das nichts, Häuser
  verdecken dann über die Tiefe), ohne Gelände kommt die alte Reihenfolge
  zurück. Gemessen in Chrome am Handy, Zoom 19, 70°: Grafik 1680 → 460 MB,
  gesamt 1966 → 792 MB. Pixeldichte 1 statt 2 spart dabei nichts – die
  Texturen sind immer gleich groß.
- **Fußgängerzonen und Plätze** hell ocker (`PEDESTRIAN_FILL`) statt
  schraffiert – anders als Wasser und Wege.
- **Nicht öffentliche Orte blass** (`js/map/poi-access.js`): Die Kacheln
  kennen keinen Zugang. Ab Zoom 16 fragt WMap im Hintergrund Overpass nach
  Parkplätzen, Toiletten, Ladesäulen, Bänken u. Ä. mit `access` im Ausschnitt
  (Felder von ≈ 1 km wie bei den Ampeln, nur fehlende, nach Absage Pause) und
  setzt den Feature-State `access`: privat (private, no, Anwohner,
  Genehmigung) mit Deckkraft 0,4, nur für Kunden/Anlieger 0,7 – wie die grauen
  Treffer in der Liste „in der Nähe“.
- **Ort ohne Namen** (Parkplatz, Bank, Toilette …): groß steht, was es ist
  („Parkplatz“), klein darunter die Art – nicht mehr „Ort“. Mit Namen wie
  bisher: groß der Name („Rewe“), klein die Art („Supermarkt“).
- **Zuhause und Arbeit auf der Karte** (`js/map/my-places.js`): rundes
  Abzeichen mit Haus (blau) bzw. Koffer (braun), der eigene Name darunter
  („Zuhause“, „Bei Oma“). Kommt aus den Lesezeichen und zieht beim Ändern
  sofort nach; antippen öffnet den Ort (als gemerkt). Übrige Lesezeichen
  (noch) nicht.
- **In der Suche** (und in den Feldern der Routenplanung): ohne Eingabe
  Zuhause und Arbeit ganz oben; beim Tippen dazu die Lesezeichen, deren
  Name, Ort oder Liste passt – im Abschnitt „Lesezeichen“ vor den
  Suchergebnissen (bei Bus & Bahn gemerkte Haltestellen zuerst).
- **Listen ansehen und teilen:** Meine Touren → Orte.
- **Zuletzt gesucht:** WMap merkt sich Orte, Kategorien und Routen; löschbar
  in den Einstellungen und in der Übersicht.

**Suche nach Namen** („Rewe“, „Aldi“, „dm“ – `nameCategory` in
`js/core/categories.js`): Steht keine Hausnummer oder Postleitzahl im Text
(keine Ziffer), kommt oben „in der Nähe“ – die passende Kategorie
(„Parkplatz“ → Parkplätze) bzw. „„Rewe“ in der Nähe“: alle Geschäfte, Lokale
usw. der Gegend, deren Name oder Marke den Text enthält, als Liste und auf der
Karte (jeder mit dem Symbol seiner Art; antippen öffnet ihn, dort „Route“).
Darunter wie bisher die einzelnen Treffer zum direkten Wählen; **Enter** nimmt den
obersten – stehen die Vorschläge zu genau diesem Text schon da, sofort; sonst
wird frisch gesucht, und eine noch ausstehende Vorschlagssuche verfällt (kam
sie nach Enter, machte sie die Suche ungültig: „Nichts gefunden“). Mit Ziffer ist eine Adresse gemeint: die Treffer zuerst.

**Filter der Trefferlisten** (In der Nähe, Entlang der Route, „Vor dir“ in der
Navigation, Erreichbar – `filterHits` in `js/app/category.js`): Was man nicht
nutzen kann, fehlt zunächst – **private** Orte (access=private/no, nur
Anwohner, mit Genehmigung) und was **gerade geschlossen** hat (nach den
Öffnungszeiten; ohne Angabe gilt es als offen). Chips über der Liste holen sie
dazu: „Auch private“ (aus) und „Nur offene“ (an, mit der Zahl der
geschlossenen); dann stehen sie **grau** da, in der Liste und auf der Karte.
Eingeschränkte wie **Kundenparkplätze** oder „nur Anlieger“ bleiben in der
Liste, mit dem Hinweis dahinter, und stehen im Dialog gelb gleich unter dem
Namen („Nur für Kunden“ – `accessOf` in `js/ui/poi-info.js`).

## 4. Route planen

- Knopf **Route** neben dem Suchfeld oder „Route“ in einer Ortskarte.
- **Profile** immer oben: Zu Fuß, Fahrrad, Auto (Valhalla auf Servern der
  FOSSGIS), Bus & Bahn (Fahrplan, siehe [2](#2-karte)).
- **Filter-Knopf** (unten neben „Zwischenziel“ und in der zusammengeklappten
  Zeile; ein Punkt zeigt, dass etwas verstellt ist) öffnet eine Notiz:
  Auto – Autobahnen, Mautstraßen, Fähren vermeiden; Fahrrad – unbefestigte
  Wege, Fähren; zu Fuß – Fähren; Bus & Bahn – siehe oben. Gilt auch fürs
  Neuberechnen in der Navigation (`wmap.routePrefs`).
- **Lange Strecken zu Fuß und mit dem Rad** (Göttingen → Hamburg): Valhalla
  rechnet am Stück nur 90 bzw. 135 km Luftlinie. Darüber wird die Strecke
  wie im Tourenplaner in Stücke geteilt und zusammengesetzt – eine Route
  ohne Alternativen; die Navigation rechnet unterwegs genauso neu.
- Start ist standardmäßig der eigene Standort; ein Klick in die Karte füllt
  das erste leere Feld. Zwischenziele lassen sich hinzufügen.
- Wo es welche gibt, stehen Alternativen zur Auswahl – mit Zeit, Strecke und Höhenprofil.
  Auf der Karte ist die gewählte Route breit mit weißem Rand, die Alternativen sind etwas
  schmaler und leicht durchscheinend (`route-main`, `route-alt` in `js/map/map.js`).
  Das Höhenprofil folgt dem in WMap gewählten Thema und zeichnet sich beim Wechsel neu
  (`js/ui/elevation.js`); Gitter und Achsen sind hell wie dunkel dasselbe leichte Grau.
- **Mit dem Auto zu einem Geschäft, Lokal, einer Praxis …:** Hineinfahren kann man dort nicht – die Route
  endete an der Straße, die dem Punkt des Orts am nächsten liegt (oft die Rückseite), und „Ziel erreicht“
  kam dort. Liegt ein Parkplatz direkt am Ort (sein Rand höchstens 75 m vom Punkt, nicht privat), endet die
  Fahrt jetzt dort: Die Nadel bleibt am Ort, ein „P“ markiert das Ende, im Sheet steht „Die Fahrt endet am
  Parkplatz davor – 40 m bis …“; Navigation und Neuberechnen fahren denselben Punkt an (`state.drive`).
  Sonst bleibt alles wie bisher. Gilt für Ziele, die als Ort gewählt wurden (Wegpunkt mit `poi` – Suche,
  Kategorie, Tipp auf die Karte, damit gemerkte Lesezeichen und letzte Ziele, auch im Auto), nicht für
  Adressen, Punkte auf der Karte, Zwischenziele oder Orte, in die man hineinfährt (Parkplatz, Tankstelle,
  Ladesäule). Gefragt wird Overpass (höchstens 2,5 s, kennt „privat“), sonst zählen die Parkplätze aus den
  Kartenkacheln (`js/app/drive-target.js`).
- **Routenserver antwortet nicht:** Die Abfrage versucht es nach 0,8 s von selbst noch einmal (`services/servers.js`).
  Klappt auch das nicht, steht statt „Load failed“ ein verständlicher Satz da (Server nicht
  erreichbar, überlastet oder kein Netz) und darunter der Knopf **Erneut versuchen**
  (`request` in `js/services/routing.js`, `routeStatus` in `js/app/route-results.js`).
- **Entlang der Route** suchen (Tankstelle, Bäckerei …) – ab der aktuellen
  Stelle der Navigation.
- **Erreichbarkeit** (Suchfeld antippen → „Was ist von hier erreichbar?“, oder
  Punkt auf der Karte → „Erreichbar“): Flächen, die man in 5, 10, 15, 30 oder 60 Minuten
  (bzw. 1–25 km) erreicht, optional mit Treffern einer Kategorie darin.
- Jede berechnete Route landet in „Letzte Routen“ (Übersicht, löschbar).

## 5. Navigation

Start mit **Los** unter einer Route. Die Karte wechselt in die Fahreransicht.

**Pfeil und Straße**

- Der Pfeil gleitet zwischen zwei GPS-Meldungen auf der Straße entlang
  (30 Bilder/s). Kommt eine Meldung spät (Tunnel, Häuserschlucht), rollt er
  bis zu **4 s** mit dem letzten Tempo weiter.
- **Start:** in gut 1,5 s in der Fahreransicht (Zoom, Neigung, Richtung
  die ersten 3 s zügig), danach wird ruhig nachgeführt.
- **Strom:** Bewegt sich nichts (Ampel, Pause), wird nicht gezeichnet und nur
  alle 250 ms nachgesehen statt bei jedem Bild des Bildschirms (bis 120/s);
  eine neue Meldung weckt sofort. Die Route wird nur neu an die Karte
  gegeben, wenn man ≥ 8 m weiter ist (sie wird dabei jedes Mal neu in
  Kacheln zerlegt).
- Die Richtung folgt der Straße voraus (Blick 12–55 m nach vorn, je nach
  Tempo), nicht der sprunghaften GPS-Richtung.
- **Im Stand** wandert das GPS um einige Meter und meldet ein kleines Tempo.
  Zwei ruhige Meldungen hintereinander (unter 0,5 m/s) → der Pfeil hält in
  der Mitte der beiden, Tempo **0**. Er läuft erst wieder, wenn das GPS
  zweimal hintereinander Fahrt misst (ab 0,9 m/s) oder man sich weiter
  entfernt als die doppelte Ungenauigkeit (mindestens 12 m).
- Bei schwachem Signal meldet das GPS auch im Stand 1–2 m/s (am Handy
  gemessen). Das Tempo zählt darum nur, wenn man in den letzten 8 s auch
  vorangekommen ist (≥ 6–8 m je nach Ungenauigkeit, gut ein Drittel dessen,
  was das Tempo verspricht) und in den letzten 5 s ≥ 3–5 m – sonst 0
  (`trustedSpeed` in `core/smooth.js`, ebenso für den Punkt auf der Karte
  und wie oft er fragt).
- Der Pfeil sitzt im unteren Drittel; der Rand oben wird bei jeder
  Größenänderung neu berechnet – so bleibt er auch im kleinen Bild in Bild
  sichtbar.
- Der Pfeil bleibt auf der Straße, bis **3 Meldungen hintereinander mehr als
  40 m** daneben liegen – erst dann gilt man als abgekommen und die Route wird
  neu berechnet (danach 10 s Pause bis zur nächsten Neuberechnung).
- Ab Zoom **16,2** wird die Fahrbahn mit ihren **echten Spuren** gezeichnet
  (Breite in Metern, Pfeile auf dem Asphalt, Übergänge über 50 m weich). Der
  Pfeil fährt dann in seiner Spur rechts der Mitte.

**Standort** (`js/core/native.js`, `#startGps` in `js/nav/navigation.js`)

- Im Browser `watchPosition`. Nach 6 s ohne Meldung steht „GPS-Signal
  schwach“; neu gestartet wird erst nach **20 s** Stille (ein Neustart
  braucht selbst Sekunden bis zur ersten Position), nach einer
  Zeitüberschreitung gar nicht – die Abfrage läuft laut Standard weiter.
- In der Handy-App das Tauri-Plugin `geolocation`. Es kennt nur **einen**
  Empfänger (jede neue Abfrage ersetzt die vorige) und nimmt `timeout` als
  Abstand zwischen zwei Meldungen. Darum eine gemeinsame Abfrage mit **1 s**
  Abstand für alle (Navigation, Aufzeichnung); sie endet erst 0,5 s nach dem
  letzten Empfänger, ein Neustart der Navigation nutzt dieselbe weiter.
- **Korrigiertes Plugin:** `tauri-plugin-geolocation` 2.4.0 beantwortet unter
  Android den Aufruf `watchPosition` nie; die Rust-Seite wartet blockierend
  darauf und hält je Aufruf einen Arbeits-Thread der App fest. Nach acht
  solchen Aufrufen (Pixel 9) antwortete die App auf nichts mehr – „Webseite
  nicht verfügbar – http://tauri.localhost“. WMap bringt das Plugin darum
  als korrigierte Kopie mit (`src-tauri/plugins/geolocation`, was geändert
  ist, steht dort in `WMAP.md`; eingebunden über `[patch.crates-io]` in
  `src-tauri/Cargo.toml`). Läuft die Oberfläche in einer älteren App ohne
  diese Korrektur, startet `native.js` die Abfrage nur neu, wenn sie öfter
  kommen muss.

**Kamera** – feste Stufen statt ständigem Nachregeln; eher von schräg oben
als aus Fahrersicht, damit Häuser Straße und Abzweig nicht verdecken:

| Umgebung | normal | kurz vor dem Abbiegen* |
|---|---|---|
| Stadt | Zoom 17,1 · 49° | 17,8 · 45° |
| Land | 16,2 · 54° | 17,2 · 50° |
| Autobahn/schnell (≥ 100 km/h) | 15,2 · 56° | 16,6 · 52° |
| Zu Fuß | 17,7 · 44° | 18,4 · 45° |
| verzwickte Stelle (Kreisel, ≥ 3 Spuren, zwei Manöver dicht) | – | 18,1 · 40° |

\* „kurz vor dem Abbiegen“: weniger als 30 s oder 150 m (zu Fuß 40 m).
Einstellung „Zoom in der Navigation“: Näher +0,7, Mehr Überblick −0,9. Der
eigene Standort liegt im unteren Drittel, damit man voraus sieht.

**Knöpfe**

- **Folgen-Knopf** (einer für alles): **blau**, solange die Karte folgt.
  Antippen, während sie folgt, wechselt zwischen geneigt (3D) und flach.
  Verschiebt, dreht, neigt oder zoomt man die Karte selbst, hört sie auf zu
  folgen und der Knopf wird **farblos** und zeigt die Nadel im Kreis
  (`share_location`); Antippen holt sie zurück.
- **Kompass:** Fahrtrichtung oben ↔ Norden oben.
- **Übersicht:** ganze Restroute im Bild.
- **Stumm**, **Suchen** (entlang der Route), **Teilen** (Ankunftszeit als
  Link, mit dem üblichen Teilen-Symbol), **Beenden**. Nach dem Beenden ist die Route weg. **Melden** (Glocke)
  ist vorerst ausgeblendet (`.nav-report` in `css/app/navigation.css`), bis
  es fertig ist.
- Knöpfe rechts und Tempo links stehen immer über der Leiste unten – deren
  Höhe misst ein ResizeObserver (`--nav-bar-h`; Gestenleiste, große
  Systemschrift, Offline-Hinweis).

**Ansagen**

- Immer mit Richtung: „In 300 Metern links abbiegen Richtung Kassel / B 3 /
  A 7“, „… in die Weender Straße“.
- Zeitpunkt: früh bei „far“ (Auto 500 m, Rad 200 m, Fuß 80 m) bzw. 20 s
  vorher, wenn man schnell ist; jetzt bei „near“ (Auto 60 m, Rad 30 m, Fuß
  15 m) bzw. 6 s vorher.
- Nach einem Manöver, wenn das nächste weit ist: „2 Kilometer der Route folgen.“
- Text und Stimme sind in der Sprache der App. Die Stimme ist wählbar (Einstellungen → Stimme); Stimmen der großen
  Anbieter werden bevorzugt.
- **Android-App:** Das WebView kennt keine Web-Sprachausgabe
  (`speechSynthesis`) – dort spricht Android selbst (TextToSpeech über
  `window.WMapAndroid.speakIn(text, Sprache)`, `tools/android/MainActivity.kt`); Musik wird
  währenddessen leiser. Stimme und Tempo aus den Android-Einstellungen
  („Sprachausgabe“).

**Spurleiste:** Vor einer Kreuzung (bis 700 m vorher) zeigt die Leiste oben
alle Spuren mit Pfeilen; die richtigen sind hervorgehoben.

**Tempo:** aktuelles Tempo und – wo bekannt – das erlaubte; über dem Limit
(+3 km/h) wird die Anzeige rot.

**Sonstiges:** Der Bildschirm bleibt an (Wake Lock). Vor dem Start wird auf
Wunsch die Karte entlang der Route offline gespeichert.

**Simulation zum Testen** (am Schreibtisch, ohne GPS): `sim` an die Adresse
hängen, Route planen, auf „Los“ tippen – ein simulierter Standort fährt die
Route ab, mit Ansagen, Umleitung und allem.

```
index.html?from=Göttingen&to=Kassel&profile=car&sim           Auto, echtes Tempo
index.html?from=9.9338,51.5374&to=9.95,51.54&profile=bike&sim&tempo=5
index.html?sim=verfahren&from=…&to=…                          biegt einmal falsch ab (neu berechnen)
index.html?sim=rauschen&from=…&to=…                           wackliges GPS (± 8 m, Ausreißer)
```

- Tempo: zu Fuß 5,4 km/h, Rad 18 km/h, Auto so schnell wie erlaubt (höchstens
  120 km/h); `tempo=2` … `10` als Zeitraffer.
- Ohne `from`/`to` geht es auch: mit `?sim` öffnen und die Route wie sonst
  planen. Startet die Route bei „Mein Standort“, fragt der Browser trotzdem
  einmal nach dem Standort.
- Simulierte Fahrten werden nicht aufgezeichnet und nicht als Spur gemerkt.
- In der App gibt es keine Adresszeile – dort am Rechner im Browser testen.

## 6. Ebenen: Satellit, Wege, Plugins

Knopf **Ebenen** rechts oben auf der Karte. Die Wahl bleibt gespeichert.

- **Grundkarte**
  - **Karte** – das normale Kartenbild.
  - **Satellit** – weltweit Mapterhorn (Sentinel-2, 10 m), darüber ab Zoom
    11 die amtlichen Luftbilder (20–40 cm) von **Niedersachsen, NRW, Bayern,
    Hessen, Thüringen, Sachsen, Brandenburg, Berlin, Mecklenburg-Vorpommern,
    Rheinland-Pfalz, Saarland und Baden-Württemberg** (offen, Abruf aus dem
    Browser erlaubt; Sachsen-Anhalt sperrt ihn, Hamburg hat keinen passenden
    Dienst). Hessen liefert sein 20-cm-Bild erst ab Zoom 15; darunter
    springen die gröberen Übersichten desselben Dienstes (3,2 m, 50 m) ein.
    Hessen, Rheinland-Pfalz und das Saarland liefern JPEG statt PNG (ein
    Drittel bis ein Zehntel der Daten). Die übrigen neun holt WMap im
    Landesinneren als JPEG, an der Grenze als durchsichtiges PNG (`js/map/aerial.js`). Straßen (etwas zurückgenommen), Flüsse und Namen liegen obenauf.
    **Gebäude**: graue, deckende Wände, auf dem Dach das Luftbild – die
    eigene Gebäude-Ebene (map/buildings.js, siehe 3D-Häuser); weiter hinten
    bleiben Dächer grau. Die Häuser stehen sofort, das Bild kommt Kachel für
    Kachel darauf, von der Mitte nach außen (8 × 8 Kacheln). Welches Stück
    Bild auf welches Dach gehört, rechnet die Grafikkarte aus der Lage der Ecke
    – kommt ein neues Bild, bleiben die Häuser stehen (bis 3.0.0 wartete die
    App auf alle 64 Kacheln und baute dann jedes Haus ein zweites Mal).
  - **Satellitenbild** (Auswahl unter „Satellit“): „Am schärfsten“ oder ein Jahr von EOX (2016, 2018–2025), dann
    ohne Luftbilder. **Vorrang hat Mapterhorn**: `js/map/mapterhorn.js` fragt einmal am Tag, in welchen Quadraten es
    scharfe Bilder gibt, dort je Gegend die genaue Abdeckung, und lässt den Dienst des Landes weg, wo Mapterhorn alles
    abdeckt. Neue Länder kommen so ohne Update dazu (Stand Dezember 2026: nur die Schweiz). Österreich, Belgien, Tschechien, Spanien,
    Frankreich, Luxemburg, die Niederlande, Polen, Portugal (Festland) und die USA (ohne Alaska und
    Hawaii) kommen von ihren Vermessungsämtern (`js/map/aerial.js`), ab Zoom 12 und nur innerhalb grober Umrisse
    (`aerial-lands.js`); weiße Ränder an der Grenze werden durchsichtig. Dazu Kanada (Ontario, Québec,
    New Brunswick, Saskatchewan), Australien (New South Wales, Queensland, Tasmanien), Südafrika, Réunion und Mayotte.
    Antwortet ein Dienst 15 s nicht, pausiert er zwei Minuten. Nicht dabei, weil keine offene Lizenz gefunden: übriges
    Kanada und Australien, Tasmanien ab 2023, übriges Afrika.
- **3D-Gebäude** aus: auf der Karte flache Grundrisse, auf dem Luftbild nichts (`setFlat` in map/buildings.js);
  Street View behält die Häuser.
- **Umsehen** (Beta) – startet Street View in der Kartenmitte; nur auf der Hauptkarte.
- Das Menü ist ein Popup neben dem Knopf: Grundkarte, Relief und 3D-Gebäude (Chips) und höchstens fünf weitere Ebenen (was an ist,
  dann die zuletzt benutzten). Ab der sechsten führt **Alle Ebenen** zur ganzen Liste mit Suche: an, eigene,
  Erweiterungen. Ebenen, die eine Erweiterung selbst zeichnet, stehen mit darin (`js/extensions/on-map.js`), ein
  Schalter je Erweiterung.
- **Ausschnitt herunterladen** (`js/ui/area-export.js`, `js/data/area-export.js`): Dialog mit Vorschau. Der Rahmen hat vier
  Ecken zum Ziehen oder genauen Eingeben (Grad, UTM, MGRS). Die Vorschau zeichnet derselbe Stil wie das Bild. Heraus kommt
  eine ZIP mit Bild (JPG, WebP, PNG samt Lagedateien), `hoehen.tif` (GeoTIFF aus Mapterhorn), `lage.json` (Ecken in
  WGS 84, UTM, MGRS) und `LIZENZ.md`; die Quellen stehen auf Wunsch auch klein unten im Bild.
  - Bildqualität = Zoomstufe der Kacheln, höchstens 19. Mit Schrift (Karte, Straßen und Namen) höchstens 4096 Punkte je
    Seite, ohne bis 8192, aus Stücken zu 2048 zusammengesetzt; dazu eine Grenze je Gerät (iPhone 16,7 Millionen Punkte).
  - „Satellit“ ist dort immer „Am schärfsten“: Die Jahresbilder von EOX dürfen nicht gewerblich genutzt werden. Welche
    Länder in `LIZENZ.md` stehen, zeigt eine kleine Probe bei jedem Luftbild-Dienst.
- **Quellenangabe** (`js/core/licenses.js`): Pflicht im Katalog (Copyright und Lizenz) und für Ebenen von Erweiterungen,
  die nicht aus dem eigenen Ordner kommen. Private Ebenen ohne Angabe oder ohne erkannte Lizenz zeigen beim
  Herunterladen „Lizenz prüfen“.
- **Mitgelieferte Ebenen** (`js/data/builtin-layers.js`): Wanderwege, Radwege, Mountainbike, Skipisten & Loipen (alles
  Waymarked Trails) und Bahnstrecken. Aktiviert werden sie unter „Erweiterungen“, erst dann stehen
  sie im Ebenen-Menü zum An- und Ausschalten. Was bis 3.3.0 eingeschaltet war, ist aktiviert. Mit Wander-, Rad- oder
  Mountainbike-Wegen treten große Straßen (Autobahn bis Kreisstraße) auf 40 % zurück, und das Relief wird kräftiger.
- **Bahnstrecken** (`js/map/rail-lines.js`): hebt die Gleise der Grundkarte hervor, eine Farbe je Art, Tunnel gestrichelt.
  Aus den ohnehin geladenen Kacheln, ohne weiteren Dienst. OpenRailwayMap hätte Strom, Tempo und Signale, erlaubt aber
  nur kleine Anwendungen und keine Massenabrufe.
- **Eigene Ebenen & Plugins:** jede eigene Ebene und jedes geholte Plugin als
  Knopf. Darunter **Eigene Karte anlegen** und **Verwalten** → Plugin-
  Seite: Plugins holen, eigene Quelle (Kacheln, WMS, GeoJSON – auf Wunsch mit
  Benutzer und Passwort), Deckkraft.
- **Plugin-Ordner** (`js/data/plugin-folders.js`, Anleitung für Nutzer:
  `plugin-anleitung.html`, verlinkt auf der Plugin-Seite): mehrere lokale
  Ordner, gemerkt und mit „Neu einlesen“ aktualisierbar. Lose `.geojson` →
  Ebene, lose `.js` → Erweiterung; ein Unterordner mit `wmap-plugin.json`
  ist ein Plugin: GeoJSON-Ebene (`data`, `color`, `colorBy`, `description`,
  `operator`, `attribution`), Kartenkacheln (`tiles`, `minzoom`, `maxzoom`,
  `opacity`) oder Erweiterung (`type: "extension"`, `script`; der Code läuft
  als Blob-Modul, erst nach dem Aktivieren). Neu einlesen ersetzt, was aus
  dem Ordner kam, und behält „auf der Karte“ bzw. „aktiv“.
  App: Plugin `folder` mit je einem Platz (`slot` „layers“, „layers2“ …);
  Chrome/Edge: File System Access, der Zugriff liegt in IndexedDB (nach
  einem Neustart fragt der Browser beim Neu-Einlesen einmal nach);
  Firefox/Safari: nur einmal einlesen (`<input webkitdirectory>`) – beide
  bieten `showDirectoryPicker` nicht an (Mozilla hält dauerhaften
  Ordnerzugriff für Webseiten für zu riskant).

## 7. 3D, Gelände und Höhen

- **Von selbst 3D:** Ab Zoom **15,5** neigt sich die Karte auf 50° und das
  Gelände kommt dazu; unter Zoom **12,5** wird sie wieder flach. Wer selbst
  neigt oder das Gelände schaltet, behält seine Wahl.
- **Höhendaten:** Mapterhorn, in Deutschland bis Zoom 16 – das sind
  **≈ 0,75 m je Pixel**, gerechnet aus den amtlichen 1-m-Geländemodellen der
  Länder. **Schummerung und Gelände nutzen diese volle Auflösung.** Bis 2.3.2
  ging das Gelände nur bis Zoom 14 (≈ 3 m), weil ältere MapLibre-Versionen
  die 3D-Häuser bei feinerem Gelände neben ihren Grundriss in die Luft
  setzten; mit 5.24 an einem Hang (St. Andreasberg, Zoom 15–17,5)
  nachgesehen – sie stehen. **Eine einzige Quelle** (`terrain`) für Gelände,
  Schummerung und Navigation: jede Kachel einmal geladen, entpackt und auf
  der Grafikkarte. Bis 3.0 waren es drei (eigene für die Schummerung, grob
  für die Navigation) – doppelter Grafikspeicher am Handy.
- **MapLibre 6.15** (seit 3.0; vorher 5.24): nur noch als ES-Modul,
  `js/core/maplibre.js` lädt es und stellt es als `window.maplibregl` bereit
  (steht in jeder Seite vor dem eigenen Modul). Den Worker liefert es als
  `maplibre-gl-worker.js` mit (nicht `.mjs` – nicht jeder Server gibt `.mjs`
  als JavaScript aus), der Pfad steht dort (`setWorkerUrl`). Gewechselt wegen der
  Kamera über Gelände: Version 5 legte nach Gesten über 84° die Mitte 10 km
  weit weg (Zoom 20 → 12,6), hob die Ansicht beim Eintreffen von Geländekacheln
  ruckartig an, ließ die Kamera nach dem Start auf 0 m und verlor beim Schieben
  den angefassten Punkt – alles ab 6.3–6.15 behoben, die Umwege von WMap sind
  weg. Interna, die WMap nutzt: `map._camera.transform` (Street View, Gesten),
  `map._handlers._updateMapTransform` (Gesten), `map.terrain`,
  GeolocateControl-Felder (`_watchState` …), `style.tileManagers`.
- **Neigen zoomt mit** (`js/map/tilt-gestures.js`, ab 40°): bis 1,6 Stufen
  näher bei 85°, zurückkippen wieder heraus – in der Geste selbst (nicht mit
  setZoom danach: das meldete je Bild „Bewegung zu Ende“, Häuser und Namen
  wurden mitten in der Geste neu gebaut).
- **Schieben geneigt:** mit einem Finger im Maßstab des Vordergrunds (unteres
  Viertel des Bilds) mal 0,5 + 0,5 · cos(Neigung) – gleitend zwischen 1 flach
  und 0,5 (0,75 bei 60°, 0,63 bei 75°, 0,54 bei 85°), das Nachrollen ebenso. MapLibre schiebt so, dass der Punkt unter dem
  Finger mitgeht – nahe am Horizont waren das Kilometer je Wisch.
- **Warnungen:** Der Grundstil wird vor dem ersten Zeichnen gerichtet –
  fehlende Gebäudehöhen gelten als 0, Zahlenvergleiche in Filtern bekommen
  ein `has`, fehlende Symbole werden nachgeliefert (`setMissingStyleImageResolver`;
  ohne eigenes Bild leer). Sonst meldet MapLibre das je Kachel in der Konsole.
- **Eigener Standort:** ein ruhiger Punkt – das Pulsieren von MapLibre ist aus.
- **Überhöhung:** auf jeder Zoomstufe 1,5-fach. Bis 2.3.2 nah heran 1-fach,
  weil MapLibres Häuser sonst schief im Hang standen – die eigenen stehen auf
  ihrer Bodenhöhe, auch überhöht.
- **Relief (Schummerung):** Schatten an Hängen, damit Berge und Täler auch
  flach von oben sichtbar sind – kräftig bis Zoom 12, nah heran etwas
  schwächer, aber deutlich (Zoom 16: 0,45, Zoom 17,5: 0,35; `RELIEF` in
  `js/map/map.js`). Bis 2.3.2 fiel es nah heran fast auf null – dort tat der
  Schalter „Relief“ sichtbar nichts. Mit Wander-, Rad- oder Mountainbike-Wegen stärker.
- **Hausnummern** ab Zoom 17, klein und blass (9–11 px, grau; im Grundstil
  fehlen sie – Ebene `housenumber` aus den Kacheln, `addHouseNumbers` in
  `js/map/map.js`); Straßennamen und Orte gehen vor.
- **3D-Häuser zeichnet in der normalen Karte MapLibre** (`building-3d` und
  die Dächer `building-roof`, seit 3.0): Ab 6.x steht jedes Haus auf dem
  Gelände unter seiner eigenen Mitte, auch wenn die Kacheln viele zu einem
  Objekt zusammenfassen; die Wände reichen 10 m in den Boden, das Gelände
  verdeckt sie. Gebaut wird im Hintergrund (Worker) statt im Hauptfaden – am
  Rechner fiel rund 1 s je Bau weg. „Steht der Punkt in einem Haus?“
  (Umsehen) prüft dann die Grundrisse der Kacheln bei Bedarf (`insideTiles`).
- **Auf dem Luftbild und in Street View zeichnet WMap die Häuser selbst**
  (`js/map/buildings.js`, eine eigene WebGL-Ebene; MapLibres Häuser sind dann
  aus) – fürs Luftbild auf den Dächern und für Geschäfte, Wartehäuschen und
  Bäume in Street View. In der normalen Karte zeichnet die Ebene nur die
  Haltestellen. Warum selbst (bis 3.0 überall): MapLibre 5 stellte jedes Objekt
  der Kacheln auf die Bodenhöhe an seiner Mitte – die Kacheln fassen aber
  kleine Häuser gleicher Höhe zu einem Objekt zusammen (am Birkenweg in
  Rittmarshausen fast 1800 Häuser mit 5 m): Alle standen auf der Höhe eines
  Punkts, mit feinem Gelände in der Luft oder im Boden, und wo zwei Körper
  ineinander stecken (dasselbe Haus mit 12 m und als 5-m-Stück), flackerten
  die Wände. Jetzt steht jedes Haus für sich, mit einer Bodenhöhe für alles,
  was dazugehört:
  - Teile eines Hauses (`building:part`): die Höhe seines Umrisses (`hide_3d`
    – selbst nicht gezeichnet)
  - Stücke über einer Kachelgrenze (gleiche Kennung): eine Höhe
  - ein Körper in einem größeren: dessen Höhe; der niedrigere rückt 10 cm je
    Rang ein, sonst kämpfen Wände in derselben Ebene ums Pixel

  Die Wände reichen bis zur **tiefsten Stelle** des Grundrisses (Mitte und
  Ecken gemessen) – am Hang schwebt nichts; die Höhe aus OSM zählt ab der
  **mittleren** (sonst steckte die Bergseite um den ganzen, 1,5-fach überhöhten
  Hang im Boden). Liegt eine Gruppe über mehr als 4 m (ein Block am Hang), steht
  jedes Haus für sich. Die Wände reichen nur 0,5 m in den
  Boden: MapLibre verdeckt eigene Ebenen nicht mit dem Gelände, bis 2.3.2 (10 m)
  lagen die unterirdischen Wände je nach Blickrichtung über der Straße. Farben wie
  vorher: warme Wände, hohe Häuser kühler, rote, braune oder graue Dächer mit
  Dachkante – je Haus nach seiner Lage (zusammengefasste Häuser teilen sich die
  Kennung), Licht aus Südwest, im Dunkeln fast grau; auf dem Luftbild graue
  Wände und das Luftbild auf dem Dach. Gebaut wird neu, wenn Ort oder Zoom sich
  merklich ändern, Kacheln nachkommen (Häuser: sobald die Kartenkacheln da sind,
  nicht erst, wenn auch Gelände und Relief fertig sind), das Gelände wechselt
  oder das Design – nicht beim Drehen und Neigen. Ohne Ruckeln: Die Geländehöhe wird einmal je
  Durchgang nachgeschlagen (`queryTerrainElevation` sucht sonst bei jedem Haus
  die Kacheln im Bild – in Göttingen 1,2 s), jedes Haus wird nur einmal zu
  Dreiecken (Zwischenspeicher, fester Ursprung je ≈ 40-km-Feld), und gebaut
  wird in Häppchen von 8 ms – die Karte zeichnet dazwischen weiter, bis zum
  Ende stehen die alten Häuser.
- **Schärfe der Karte** (Einstellungen, ganz unten): Pixeldichte, mit der die
  Karte zeichnet – Automatisch (wie der Bildschirm, höchstens 2), Sparsam (1),
  Mittel (1,5), Scharf (2), Volle Auflösung. Höher: schärfer, aber mehr
  Arbeits- und Grafikspeicher, Akku, weniger flüssig. Gilt beim nächsten
  Öffnen der Karte (`sharpness`, `mapPixelRatio` in `js/map/map.js`).
- **Mobilfunk:** Einmal je Sitzung wird gefragt, ob 3D Daten laden darf. Im
  Datensparmodus bleibt alles flach.
- **Kartenquelle neu laden:** Scheitert das Laden einer Quelle (TileJSON von
  OpenFreeMap: kurz kein Netz beim Start), versucht MapLibre es nie wieder –
  die Karte blieb dann bis zum Neustart ohne Straßen, Orte und Namen. WMap lädt
  sie selbst neu: nach 2, 5, 10 s, dann alle 30 s, und sofort, wenn das Netz
  zurück ist oder die App wieder vorn ist (`retryFailedSources` in
  `js/map/map.js`).
- **Funkloch:** Scheitern Höhenkacheln dreimal, geht das Gelände aus und wird
  nach einer Minute wieder versucht.

## 8. Tastatur und Street View

**Tastatur** (solange kein Eingabefeld den Fokus hat):

| Taste | Wirkung |
|---|---|
| W / S | vor / zurück in Blickrichtung |
| A / D | nach links / rechts |
| Q / E | drehen |
| R / F | nach oben / unten schauen (Neigung) |
| Leertaste / Shift | höher / tiefer |
| Esc | flach und Norden oben; in der Navigation zurück zum Standort |

Das Tempo beginnt **langsam** und wird beim Halten schneller – sanft
ansteigend bis zum **Sechsfachen nach 2,5 s**.

**Street View** (`js/map/street.js`; dritte Kachel im Ebenen-Menü neben Karte
und Satellit, Menü → Street View, am Ort „Umsehen“, `?action=street`): als
Mensch auf der Straße stehen, umhergehen und fliegen – **nicht in Häuser**: Wer
gegen ein Haus läuft oder fliegt, bleibt 60 cm davor stehen oder rutscht an der
Wand entlang; über dem Dach geht es weiter (Oberkante der gezeichneten Häuser,
`top` in `js/map/buildings.js`; Brückenteile und Durchfahrten zählen nicht).
Mauern, Zäune, Hecken und Bäume halten nicht auf.

- Kamera auf **Augenhöhe** (1,7 m über dem Gelände, folgt Hängen weich), Blick
  82°, bis 60° in den Himmel, Blickwinkel 60°. Der **Boden als Modell**
  (`js/map/street-look.js`, in der Art von Streets GL) statt Luftbild: Straßen
  und Wege in echter Breite (Meter), Gehwege als heller Rand, Asphalt grau,
  Rasen, Wald, Wasser, Plätze gepflastert (ohne Muster); war Satellit an, kommt
  es danach wieder. Einbahnige Fahrstraßen (`oneway`, meist eine Fahrbahn einer
  zweibahnigen Straße) gut halb so breit – sonst deckten sie den Grünstreifen zu. Suche und Knöpfe weg, unten ein Hinweis mit dem Knopf „Karte“.
- **Rechner:** Ein Klick ins Bild fängt die Maus (Pointer Lock, Punkt in der
  Mitte) – sie dreht den Blick ohne Ziehen, gleichzeitig gehen W/A/S/D
  (1,6 m/s); zweimal W und halten rennt (6 m/s), bis man loslässt. Q/E (←/→)
  drehen, R/F hoch/runter schauen,
  Mausrad vor/zurück, Doppelklick geht zur Bildmitte. Esc gibt die Maus frei,
  ein zweites Esc beendet.
- **Fliegen** (nur mit Tastatur): Leertaste hoch, Shift runter, bis 80 m über dem
  Boden; losgelassen bleibt man auf der Höhe. Vorwärts 15 m/s, mit zweimal W
  60 m/s, hoch und runter 14 m/s (schnell 28). Der Blick geht in der Luft bis
  senkrecht nach unten und hebt sich nach dem Landen von selbst. Runter geht es bis zum Boden oder aufs Dach. Ab 12 m Höhe stehen
  Häuser im Umkreis von 450 m, unter 6 m wieder 250 m.
- Beschriftungen und Symbole der Karte sind in Street View aus (auch später
  dazukommende wie Ampeln): MapLibre zeichnet sie über alles, auch durch
  Hauswände.
- **Geschäfte** (`js/map/street-shops.js`): ihr Haus bekommt ein Erdgeschoss
  (bis 3,6 m) in der Farbe ihrer Art, darüber steht der Name an der Fassade –
  nur, was man sieht (kein Haus dazwischen), bis 200 m (fern kleiner);
  überdecken sich Namen, bleibt der nähere. **Bauwerke** (Schloss, Kirche,
  Museum, Denkmal …) mit grauem Namen höher an der Fassade, Hinschauen bis 80 m. **Hinschauen** (bis 35 m, ±7° um die Bildmitte, 0,8 s)
  öffnet unten den Dialog des Geschäfts, wegschauen schließt ihn wieder; wer
  ihn selbst schließt, bekommt ihn erst nach einem Blick woanders hin wieder.
  Antippen des Namens öffnet ihn auch (bleibt dann offen).
- **Dachformen** aus OSM (`roof:shape`, `roof:height`, `roof:orientation`,
  `roof:colour`, `building:colour` – mit den Details aus Overpass geholt):
  Das Dach steht über dem kleinsten Rechteck um den Grundriss, jede Fläche
  steigt gleichmäßig von ihrer Seite an. Satteldach (First längs, mit
  `across` quer; Giebelwände bis unter den First), Walm- und Zeltdach, Pultdach;
  Mansard-, Kuppel- und Zwiebeldach angenähert. Ohne `roof:height` etwa 35°
  (Pultdach flacher), höchstens 60 % des Hauses. Dach- und Hausfarbe aus OSM.
- **Gleise:** Schotterbett mit Schwellen (alle 64 cm) und zwei Schienen
  (Spur 1,435 m); Straßenbahn ohne Schotter, die Schienen im Straßenbelag.
- **Bilder an der Wand:** Hat ein Geschäft oder Bauwerk in OSM ein Bild
  (`image`, `wikimedia_commons`), steht es klein vorn im Schild (gleicher
  Name, höchstens 60 m weg; aus derselben Overpass-Abfrage).
- **Haltestellen aus den Kacheln** (Bus und Straßenbahn): Mast mit gelbem
  Schild; steht ein Unterstand (`amenity=shelter`) bis 12 m daneben, ein
  Wartehäuschen (Dach, Bank, Glas halb durchsichtig). Straßenbahn-Halte rücken
  vom Gleis an den nächsten Bahnsteig (bis 25 m); jede nur einmal.
  Darüber ein gelber Knopf „H Name ›“ – antippen öffnet die Abfahrten
  (`js/map/tile-stops.js`, auch für die 3D-Karte). Der Klotz des Unterstands
  aus den Kacheln fällt dort weg.
- **3D-Karte ab Zoom 17:** dieselben Haltestellen (Schild, Häuschen) im Umkreis
  von 600 m – ohne Overpass, Mauern und Bäume nur in Street View.
- **Namen als Schild an der Wand:** auf dem farbigen Erdgeschoss der Wand zur
  Straße, perspektivisch (CSS `matrix3d`); zu klein zum Lesen (unter 10 px):
  schwebend davor.
- **Sparsam:** Geländehöhe nur für Namen im Bild (je Name höchstens alle 5 s),
  Lage der Haltestellen an der Straße einmal je Haltestelle.
- **Aus Overpass nur, was die Kacheln nicht kennen** – je Feld des Rasters
  (Kachel z16, rund 400 × 400 m; das eigene und Nachbarn bis 200 m) einmal
  gefragt, 30 Tage im Cache „wmap-street“ behalten (leere Antworten nur für
  die Sitzung – so antwortet ein überlasteter Server); nach einem Fehler 60 s
  Ruhe:
  - **Mauern** (`barrier=wall`, Stadtmauer, Stützmauer) mit Höhe aus OSM.
  - **Zäune** (`barrier=fence`, aus Holz mit Latten) und **Hecken** (`barrier=hedge`).
  - **Dächer auf Pfosten** (`building=roof`, Unterstände) statt Klotz – dort
    kein zweites Häuschen.
  - **Bäume** und Baumreihen (alle 8 m ein Baum); Krone aus `diameter_crown`,
    sonst 0,4 × Höhe (höchstens 6 m).
- **Hausfarben** aus OSM (`building:colour` bzw. Material, in den Kacheln
  `colour`), leicht mit dem üblichen Ton gemischt. Grün sind nur echte Parks –
  nicht Natur- und Geoparks über ganzen Städten.
- **Oben** nur, wo man ist: „Haltestelle …“ (bis 15 m) oder Straße bzw. Platz.
- **Häuser nur im Umkreis von 250 m** (`setFocus` in `js/map/buildings.js`),
  neu gebaut erst nach 100 m Weg – der Rest bis zum Horizont kostet nur.
- **Handy:** Ein Finger dreht (und hebt) den Blick – ein Wisch über die ganze
  Breite dreht doppelt so weit, wie das Bild breit ist (hoch und runter bleibt
  die Welt am Finger); die Zoomgeste geht vor
  (auseinander) oder zurück (zusammen) in Blickrichtung – 14 m je Verdopplung
  des Fingerabstands. Doppelt tippen: dorthin gehen (bis 300 m, 1,5 m davor
  stehen bleiben). Ein Tipp auf ein Geschäft öffnet es wie auf der Karte.
- **Teilen** (Knopf unten): Link `?street=Länge,Breite,Richtung,Blick` – wer
  ihn öffnet, steht genau so da.
- **Esc** oder „Karte“: zurück zur Karte über dem Punkt, an dem man stand.
- Technik: MapLibre bekommt Mitte, Zoom und Neigung aus Kamera-Ort, Höhe und
  Blick (`calculateCameraOptionsFromCameraLngLatAltRotation`); die Mitte darf
  dafür nicht am Boden kleben (`centerClampedToGround` aus), sonst hebt
  MapLibre die Kamera an. Ab 85° legt MapLibre die Mitte 10 km weit weg – die
  Karte nähme die Zoomstufe der Übersicht (breite Straßen, grobe Kacheln).
  Ab 90° Neigung findet MapLibre den Punkt unter der Kamera nicht mehr (er
  läge unendlich weit oben) und nahm den Startpunkt – nach 100–200 m Weg teilte
  es Kacheln bis Zoom 26 und lud nichts mehr. Street View gibt ihn selbst an
  (`fixCameraPoint`); genau 90° wird zu 90,05° (sonst atan(0/0)).

## 9. Übersicht (Dashboard)

Zweiter Hauptbildschirm (`dashboard.html`), ohne Karte, mit Navigationsleiste.

- **Kacheln** nur für Ansichten (am Handy flach und zu zweit nebeneinander, ohne den Satz), mit großem blassem Symbol, Titel, einem Satz
  und – wo es passt – einer Zahl: Karte (groß), Geplante Touren (Anzahl),
  Aufgezeichnete Touren (Anzahl, km in diesem Jahr), Entdecken, Plugins
  (Anzahl aktiv), **Offline** (Gebiete und ihre Größe; führt zur Seite
  „Offline“, siehe [20](#20-offline-und-datenverbrauch)), Mitmachen,
  **Sicherung & Synchronisation**
  (verbundener Ordner und letzter Abgleich, rot bei einem Fehler),
  Einstellungen. Tour planen, Aufzeichnen und Erreichbarkeit gibt
  es in Karte bzw. Touren.
- **Gespeichert auf diesem Gerät:**
  - Karten für die Navigation: jede vorgeladene Navigation mit Datum, Anzahl
    Kacheln und wie viele Tage sie noch bleibt; dazu Kacheln angesehener
    Gegenden – alles löschen
  - Letzte Routen – einzeln (✕) oder alle löschen; antippen öffnet sie
  - Suchverlauf – löschen
  - Speicher insgesamt
- **Danke-Banner** (grün, Hand mit Herz) mit allen Anbietern und dem Knopf
  „Entwicklung unterstützen“ (paypal.me/wuefl), darunter Version und Impressum.

## 10. Meine Touren: Geplant, Aufgezeichnet, Bus & Bahn, Orte

Eine Seite, vier Reiter (`wege.html`; am Handy scrollen die Reiter in sich).
**Bus & Bahn** (`?tab=bahn`) zeigt gemerkte Verbindungen: kommende
oben, **vergangene zugeklappt** darunter; im Detail alle Abschnitte zum
Aufklappen, auf der Karte jede Fahrt in ihrer Farbe; Knöpfe Neu suchen,
Ticket bei der Bahn, Löschen.

**Orte** (`?tab=orte`): die Lesezeichen – Zuhause & Arbeit, dann je Liste
(„Allgemein“, „Hannover Urlaub“ …) mit Farbe; auf der Karte alle als Punkte
mit Namen. Je Liste „Liste teilen“ (Link `wege.html?liste=…`, alle Orte
gepackt in der Adresse, ohne Server) und „Auf der Karte“; je Ort Route
dorthin. Ein geteilter Link zeigt die Liste rot zur Vorschau mit
„Als Liste übernehmen“ bzw. „Verwerfen“.

Die ersten zwei:

| | Geplant | Aufgezeichnet |
|---|---|---|
| Was | Touren, die man noch machen will | was man wirklich gefahren/gelaufen ist |
| Woher | Planer, übernommene bekannte Wege, GPX ohne Zeiten | Aufzeichnen, Navigation, GPX mit Zeiten |
| Gruppen | Zu Fuß · Rad · Auto | Jahre, jede Tour in der Farbe ihrer Art |
| Zahlen | Strecke, Anstieg | Strecke, Zeit in Bewegung, Tempo, Puls |

- **Sortieren und Filtern** (Knopf neben der Suche, `js/pages/wege-filter.js`):
  nach Datum, Länge, Dauer, Tempo oder Name (dieselbe Wahl noch einmal dreht
  um), nach Art, Tag und Zeitraum, dazu was auf der Karte liegt. Jede Wahl
  gilt sofort; gemerkt (`wmap.wegeView`). Was von der Voreinstellung
  abweicht, steht als Chip zum Wegnehmen über der Liste. Nach Datum ist die
  Liste nach Jahren und darin nach Monaten geteilt, sonst eine Liste mit der
  Summe oben. Im Auswahlmodus kreuzt **Alle auswählen** alle sichtbaren an –
  erst filtern, dann alle vergleichen.
- **Auswählen per langem Tippen:** lange auf eine Zeile (Maus halten) wählt
  sie aus statt sie zu öffnen – die Liste geht in den Auswahlmodus, weitere
  kreuzt ein kurzer Tipp an; wer beim Halten scrollt, wählt nichts. Die
  Liste springt dabei nicht nach oben – die Zeile bleibt unter dem Finger. Die
  Leiste („2 gewählt“, Abbrechen) steht unter der Suche: **Vergleichen** (ab zwei) und **Tag** – gibt allen ausgewählten
  einen Tag (vorhandene zum Antippen; Abbrechen setzt keinen). Die Suche
  findet Touren auch über ihre Tags.
- **Immer aktuell:** Kommen im Hintergrund Touren dazu oder ändern sich
  (Health Connect, Abgleich im Service Worker, Aufzeichnung, Import), zieht
  die Übersicht nach knapp einer Sekunde nach, ohne die Ansicht zu wechseln.
  Ist gerade ein Weg offen, bleibt er offen; beim Zurück steht der neue in der
  Liste (`listSoon` in `js/pages/wege.js`).
- **Dauer** gemessener Touren (Liste, Summen, Weg, Vergleich, Teilen): unter
  einer Stunde auf die Sekunde („35 min 12 s“), ab einer Stunde auf die
  Minute („1 h 23 min“) – `fmtTime` in `js/core/geo.js`. Geschätzte Zeiten
  (Route, geplante Tour, Verbindung) bleiben auf die Minute.
- **Namen** (`js/data/auto-name.js`): Touren, die nur nach Datei, App oder
  Datum heißen („Zepp20240503181502“, „Activity_1234.fit“, „Morning Run“,
  „Lauf 1“), bekommen einen Namen aus Art, Gegend und Tageszeit: „Lauf in
  Klein Lengden am Sonntagmorgen“. Die Gegend ist der nächste Ort laut Photon
  (bei Runden die Mitte der Strecke, sonst der Start; höchstens ein Abruf je
  Sekunde, ohne Netz ohne Gegend). Beim Import (Datei, Ordner, Uhr) bekommt
  jede fremde Datei so einen Namen – von WMap exportierte behalten ihren.
  Selbst Aufgezeichnetes nie. Benannt wird jede Tour einmal (`nameAuto`);
  ändert man den Namen selbst, bleibt er.
- **Tags:** im Weg direkt unter dem Datum (Chips, „+ Tag“) – z. B. „Rennen“,
  „Vorbereitung“; vorhandene werden vorgeschlagen. Sie stehen an der Zeile,
  filtern die Liste und stehen in der GPX-Datei (`<wmap:track tags="…"/>`).
- **Oben:** Suche, Filter und „+“ – darin Tour planen bzw. Aufzeichnen und GPX/FIT importieren (mehrere
  Dateien bzw. solche, die es als Tour schon gibt: mit der Rückfrage aus
  [15](#mehrere-dateien-eine-frage-für-alle)). Die Suche (Name, Ort, Jahr, Monat, Profil, Tag …;
  steht ein WMap-Link darin, erscheint „Link öffnen“, Enter öffnet ihn),
  dann je Gruppe eine Tabelle – Jahre bzw. Gruppen als Aufklapp-Zeile mit
  Pfeil. Überfahren einer Zeile hebt die Linie auf der Karte hervor.
  **GPX- und FIT-Dateien lassen sich auf die Seite ziehen** (Drag & Drop, eine
  oder mehrere – dieselbe Rückfrage): unter
  „Geplant“ werden es Touren, sonst aufgezeichnete Touren.
- **Aufgezeichnet – Art, Farbe, Alter** (`js/data/track-look.js`):
  - Jede Tour hat eine **Art** (Gehen, Wandern, Laufen, Rad, Auto, Rudern …):
    aus Health Connect, bei eigenen Aufzeichnungen aus dem Profil, aus einer
    fremden GPX-Datei, wenn sie sie in `<type>` nennt (running, cycling …) –
    oder von Hand gewählt. Ohne Art heißt sie nur „GPX“, mit neutralem
    Symbol in Grau.
  - **Farbe:** die der Art (Gehen orange, Rad grün, Rudern petrol, Auto blau
    …) oder eine eigene je Tour. **Je älter, desto blasser:** bis einen
    Monat voll, dann in Monatsschritten bis 0,4 ab zwei Jahren.
  - **Zeile:** Symbol der Art in ihrer Farbe, Name, darunter Datum · Art ·
    Herkunft (ohne Uhrzeit) und kleine Symbole: Gesundheitsdaten (Puls,
    Frequenz, Leistung), offline verfügbar, liegt im Ordner. ausgeblendet. Rechts
    **⋮**: auf der Karte aus- bzw. einblenden, umbenennen, teilen,
    vergleichen, löschen (geplante: umbenennen, teilen, löschen).
  - **Auf der Karte** liegt, was in den eingestellten Zeitraum fällt
    (Einstellungen → Daten: alle · dieses Jahr · letzte 365 · letzte 30
    Tage). Das **Auge am Jahr** blendet ein Jahr ein oder aus, ⋮ an
    der Zeile (und „Auf der Karte“ in der Tour) eine einzelne – das geht
    vor; Jahre ohne Sichtbares sind
    zugeklappt, das Auge durchgestrichen. Die Suche zeigt alle Treffer.
- **Karte:** nur der aktive Reiter. Weit herausgezoomt (unter Zoom 9) je
  Tour ein Punkt am Start, nahe beieinander zusammengefasst mit der Anzahl
  (antippen zoomt hinein); näher die Linien. Die gewählte Tour trägt
  **Kilometermarken** 1, 2, 3 … (lange Touren alle 5 bzw. 10 km); der Punkt
  aus dem Diagramm liegt über der Linie. **Antippen mit Spielraum:** die
  Linien sind nur 2–4 px dünn – getroffen wird erst genau, dann immer weiter
  um den Punkt (am Handy bis 24 px um den Finger, mit der Maus bis 8 px).
- **Unten:** ein Hinweis auf „Sicherung & Synchronisation“ (Ordner, Health
  Connect, ZIP) – die Knöpfe dafür stehen nur noch dort.
- **Detail** (Zeile oder Linie antippen): Name oben, ← zurück – im Verlauf,
  wenn man innerhalb der Seite hierher kam (dann führen ← und die
  Zurück-Taste von Handy und Browser an dieselbe Stelle, auch durch mehrere
  Wechsel), sonst zur Liste.
  - Aufgezeichnet: im Kopf zwischen ← und ✕ das Symbol der Art und der
    **Name als Feld** (antippen und ändern, Enter oder Verlassen speichert;
    geteilte und geöffnete nur lesen – `header()` in `js/ui/map-page.js`),
    darunter Datum, Uhrzeit, Art, Herkunft und Tags, die **Farbe der Linie** nach Tempo, Steigung (0 bis 16 %),
    Puls, Höhe oder einfarbig, gemerkt in `wmap.trackColor`, mit Anfangs- und Endwert (`js/data/track-color.js`),
    die Zeit in Bewegung und klein dahinter die mit Pausen. In schmalen **Kacheln**: Strecke, Ø min/km und Ø km/h ebenso
    („5:33 / 6:38“), max. km/h, Anstieg, Ø/max. Puls, Leistung (aus GPX oder Health Connect) und je nach Art die
    Schritte (zu Fuß), Schläge (Rudern, Paddeln) oder Züge (Schwimmen) insgesamt – aus Frequenz mal Zeit gerechnet,
    `cadStat` in `js/data/track-look.js` –, beim Rad die Ø Trittfrequenz, bei Ski und Snowboard die Abfahrt.
    Danach Verlauf, Runden und „Mit n Touren vergleichen“. Auf der Karte sind alle anderen Touren blassgrau.
    Unten vier Knöpfe (Navigieren, Teilen, Zuschneiden, Mehr), alles Weitere unter „Mehr“.
    **Pause** heißt überall: langsamer als 0,5 m/s oder zwei Minuten ohne Punkt (`isMoving` in `js/data/track-stats.js`).
    **Zuschneiden** (`js/pages/wege-edit.js`, `js/data/track-edit.js`): drei Reiter am selben Arbeitsstand. *Enden* schneidet
    Anfang und Ende ab, *Mitte* ein oder mehrere Stücke heraus, *Ausreißer* schlägt GPS-Sprünge vor (nur unmögliche sind
    angehakt), eigene Punkte tippt man auf der Karte an. Eine Stelle ist immer ein GPS-Punkt: Griff ziehen, ‹ › genau einen
    Punkt weiter, oder Strecke, Zeit, Uhrzeit oder Punkt eintragen. „Deine Änderungen“ zählt alles auf, jede lässt sich einzeln
    zurücknehmen; beim Übernehmen fragt WMap, ob Abgeschnittenes eigene Touren werden und ob ein Schnitt in der Mitte die
    Tour teilt. Bleibt es eine Tour, merkt sie sich die **Lücke** (`gaps`: Nummer des ersten Punkts danach) – deren Strecke
    und Zeit zählen nirgends mit, über sie geht keine Linie; in der GPX-Datei beginnt dort ein neuer Abschnitt, im geteilten
    Link geht sie mit (nicht in der FIT-Datei). „Andere Tour anhängen“ nimmt eine vom selben Tag dazu. Der alte Verlauf bleibt
    auf dem Gerät (`original`), „Original wiederherstellen“ holt ihn samt geteilter und angehängter Touren zurück.
    **Verlauf**: von Anfang an alles in einem Diagramm – Höhe, Tempo, Puls, Schritt- bzw. Trittfrequenz, Leistung, nur, was
    gemessen wurde. Die farbigen Chips darüber sind Legende und Schalter (auch im Vollbild; eine Kurve bleibt, gemerkt in
    `wmap.chart`), darunter je Kurve eine Zeile mit Ø, Höchst- und Tiefstwert, bei der Höhe An- und Abstieg (`showTrack` in
    `js/ui/elevation.js`). Jede Kurve hat ihre eigene Skala: die erste sichtbare links, die zweite rechts, die weiteren nur im
    Tooltip. Tempo zu Fuß als min/km, sonst km/h. Der Tooltip nennt immer alle sichtbaren Kurven, steht außerhalb des
    Diagramms und geht beim Tippen daneben weg (Diagramm-Bibliothek ab 1.10.0). Zeiger im Diagramm und auf der Linie zeigen
    dieselbe Stelle; der Knopf rechts im Kopf öffnet das Diagramm im **Vollbild**, zoomen geht nur dort.
    **Runden** je 1, 2, 5, 10 km (bzw. Meilen; Rudern ab 500 m, Schwimmen ab 100 m), je 5 min bis 1 h oder die der Uhr
    (FIT-Datei, `marks`), gemerkt in `wmap.lapsize`; die Spalten wählt man (`wmap.lapcols`): Zeit, Gesamtzeit, min/km, km/h,
    Ø/max. Puls, An-/Abstieg, Frequenz. Auch hier steht vorn der Wert in Bewegung und klein dahinter der mit Pausen; die
    schnellste (Blitz) und die langsamste (Sanduhr) gelten in Bewegung. Eine Runde antippen hebt sie auf der Karte hervor.
    Die Frequenz heißt je Art Schritt-, Tritt-, Schlag- bzw. Zugfrequenz.
    (Zepp liefert über Health Connect fürs Rudern nur Puls und Strecke:
    als Frequenz kommen ein paar Werte aus den letzten Sekunden, alle 0,
    und ein einziger Abschnitt mit „1 Wiederholung“ – am Handy
    nachgemessen. Die Schlagfrequenz steht nur in der FIT-Datei, die Zepp
    exportiert – im GPX von Zepp ist sie bei Bootstouren 0. Über „GPX
    öffnen“ kommt sie in die vorhandene Tour; `tools/zepp/` exportiert
    alle Trainings aus der Zepp-App.)
    **Herunterladen** fragt nach GPX (alles, was WMap zur Tour weiß) oder
    FIT (`js/data/fit.js` – Punkte, Puls, Frequenz, Leistung, Runden,
    Sportart); **Teilen** gibt immer nur den Link, nie eine Datei.
    **Art, Farbe und Anzeige** – ein Block zum Auf- und Zuklappen (zu; der
    Kopf nennt Art, Farbe und ob die Tour ausgeblendet bzw. offline
    verfügbar ist; beim Ändern bleibt er offen): Art wählen, Farbe (die der
    Art, eine von zwölf oder frei), „Auf der Karte“ ein/aus und – mit
    verbundenem Ordner – „Offline verfügbar“ (bleibt ganz in der App, siehe
    [15](#15-sicherung--synchronisation-ordner-health-connect)).
    Art, Farbe und Ausblenden stehen in der GPX-Datei (`<wmap:track sport
    color hidden …/>`) und gelten damit auf allen Geräten.
    Knöpfe:
    - **Navigieren** (`index.html?track=ID&start`): der Verlauf als Punkte,
      dazwischen wird neu gerechnet – wie „Tour starten“ bei einer geplanten.
    - **Als Planung öffnen:** der Verlauf als neue Tour im Planer
      (`tour.html#t=…`) – gespeichert wird erst dort.
    - **Teilen:** die Aufzeichnung selbst, nicht nur ihr Verlauf – Strecke,
      Zeiten und Tempo, dazu nach Wahl Puls, Frequenz, Leistung (Haken im
      Dialog). Als **Link** (`wege.html#weg=…`, alles gepackt in der Adresse,
      lange Wege auf 500 Punkte ausgedünnt; der kurze Link trägt alle, `js/data/track-share.js`): wer ihn
      öffnet, sieht die Tour mit Diagrammen und kann sie „Bei mir speichern“.
      Oder als **GPX-Datei** (Teilen-Menü des Geräts, sonst speichern).
    - **Vergleichen:** zurück in die Liste, diese Tour schon angekreuzt.
    - GPX, Löschen.
    Liegt die Tour nur im Ordner, zeigt die Seite erst die Karteikarte und
    holt dann alle Punkte; ist der Ordner nicht erreichbar, bleiben Zahlen
    und grober Verlauf mit einem Hinweis.
    **Gleiche Strecke** (`js/data/same-route.js`): Gibt es denselben Weg öfter
    (gleiche Art – zu einem Lauf nur Läufe, keine Spaziergänge –, Länge ±15 %, Start bei Start und Ziel bei Ziel je
    200 m, Verlauf deckt sich zu 90 % auf 60 m – in beide Richtungen geprüft),
    steht oben im Weg nur eine Zeile „Mit n Touren vergleichen“. Die
    **Abweichung** wählt man im Vergleich oben: Genau (so), Ähnlich (150 m,
    Länge ±30 %, 75 %) oder Grob (400 m, ±50 %, 60 %, Start und Ziel 1,5 km) –
    je mit der Zahl der weiteren Touren, gemerkt (`wmap.sameLevel`); findet
    die gemerkte Stufe nichts, gilt die strengste, die etwas findet
    (`?compare=…&focus=id&same=id`; ein Tipp auf eine Stufe füllt den
    Vergleich neu). Die gefundenen Touren sind nur der Anfang: in „Im
    Vergleich“ nimmt man weitere dazu oder wirft welche raus.
    **Tooltip im Verlauf:** je Größe eine Zeile – vorn groß das aktuelle
    Training, dahinter in derselben Zeile (umbrechend) die anderen mit ihrem
    Datum (grau, die Werte schwarz); nur die letzten vier, das schnellste (▲) und das
    langsamste (▼), nicht alle. Die Werte liest WMap selbst zwischen den
    Punkten jeder Reihe ab (ECharts nennt nur Reihen mit einem Punkt genau dort).
    **Datum statt Nummer:** jedes Training heißt im Vergleich nach seinem Tag
    („29.9.“, am selben Tag mit Uhrzeit) – Tabellenspalten, Tooltip.
    Der Tooltip darf die Umschalter (Tempo, Puls …) verdecken, nur das Diagramm
    hält er frei.
    **Oben zwei Auswahlfelder** (wuefl-libs selectpicker): **Im Vergleich**
    – eine Mehrfachauswahl, die zu nur zählt („40 Touren“); aufgeklappt
    stehen die gewählten angehakt oben, darunter alle anderen Aufzeichnungen
    (neueste zuerst), die Suche geht über Datum, Name, Tags und Art.
    Speichern vergleicht neu (mindestens zwei). Daneben **Aktuell**: welche
    davon die aktuelle ist (ohne Wahl die neueste), auch mit Suche – sie ist
    kräftig, die anderen blass; ein Wechsel ist ein neuer Eintrag im Verlauf,
    Zurück führt zur vorigen. Auf der Karte auch **Doppelklick** auf eine
    andere Linie (am Handy: erster Tipp hebt hervor, zweiter wechselt).
    **Keine Farbe je Tour:** auf der Karte die aktuelle blau, die anderen
    grau, die angetippte bzw. unter der Maus orange, alle nicht verglichenen
    gar nicht; im Verlauf gehört die Farbe der Größe.
    **Kacheln** zur aktuellen:
    zum vorigen Mal, zu den letzten 5, zum Durchschnitt, zum besten bzw.
    schlechtesten (umschaltbar, gemerkt) – groß der Wert, darunter in einer
    Zeile ± absolut und Prozent, grün besser, rot schlechter (weniger Zeit,
    Puls und Herzschläge je km sind besser). Die Tabelle aller Läufe ist
    zugeklappt; die **Entwicklung** zeigt die Gesamtzeit (oder Ø Tempo, Puls …)
    über die Tage, der aktuelle als großer Punkt.
    **Vergleichen** (`js/pages/wege-compare.js`, `wege.html?compare=id,id,…`):
    in Aufgezeichnet lange auf eine Zeile tippen, dann weitere Zeilen (oder Linien auf der Karte)
    ankreuzen – oben eine Leiste mit der Anzahl, ab zwei geht es los. Die
    Trainings stehen nach Datum, das älteste zuerst. Eine **Tabelle**: Zeit in Bewegung,
    Strecke, Ø Tempo, Ø/max. Puls, Herzschläge je km (Ø Puls × Zeit ÷
    Strecke – gleich schnell mit weniger Schlägen heißt fitter), Ø Frequenz,
    Ø Leistung; rechts die **Veränderung** der aktuellen zum vorigen Mal (bei der ersten: zum nächsten), mit
    Prozent: grün besser, rot schlechter (Tempo, Strecke, Leistung, Frequenz
    mehr; Zeit, Puls, Herzschläge je km weniger; unter 0,5 % zählt nicht). Darunter der **Verlauf über die Strecke** – Tempo, Puls,
    Frequenz und Leistung aller Trainings in **einem** Diagramm: die Farbe
    gehört der Größe (alle Pulse rot, Tempo blau …), jede Größe ihre Skala,
    das aktuelle Training kräftig, die anderen blass (`showCompare` in
    `js/ui/elevation.js`) –
    und ab drei Trainings die **Entwicklung**: der Durchschnitt des
    gewählten Maßes je Training, am Datum.
    Puls, Frequenz und Leistung stehen je Punkt am Weg und gehen als
    GPX-Erweiterung (gpxtpx:hr/cad, power) mit in den verbundenen Ordner;
    beim Ausdünnen bleibt mindestens alle 30 s ein Punkt.
  - Geplant: Profil, Strecke, Dauer, Anstieg/Abstieg, Beschreibung,
    Höhenprofil. Knöpfe: **Tour starten** (Karte mit den Punkten der Tour
    als Route, Profil passend – Wandern → zu Fuß, Rennrad → Rad –, die
    Navigation startet von selbst: `index.html?tour=ID&start`; vorher
    fragt WMap, ob die Tour aufgezeichnet werden soll), Im Planer
    öffnen, Teilen, GPX, Löschen.

## 11. Tour planen

`tour.html` – Punkte in die Karte setzen, dazwischen wird nach Profil geroutet.

- **Gemeinsam planen** (Teilen → „Gemeinsam planen“): Die Tour liegt
  verschlüsselt auf dem WMap-Server – 30 Tage ab der letzten Änderung, solange
  geplant wird, verfällt sie nicht. Der Link
  (`tour.html#k=<Kennung>.<Schlüssel>.<Recht>`) erlaubt das Mitplanen. Wer ihn
  öffnet, wählt „Als neue Tour“ oder „Mit der gewählten verbinden“ (eine eigene
  Tour, z. B. dieselbe Runde – beide werden zusammengeführt); danach plant er
  mit. Jede gespeicherte Änderung geht zurück (`share/update`, mit
  Stand-Nummer), die der anderen kommen alle 20 s und beim Zurückkehren zur
  Seite. Haben zwei gleichzeitig geändert, **führt die App zusammen**
  (`data/tour-merge.js`, wie diff3 gegen den letzten gemeinsamen Stand): Was
  nur einer geändert hat, kommt ohne Frage hinein; nur wo beide dieselbe
  Stelle anders geändert haben (dieselben Punkte, Name, Beschreibung, Art),
  fragt sie – bei Punkten mit beiden Fassungen auf der Karte (eigene lila,
  die andere orange, gestrichelt vom Punkt davor bis danach). Oben im Panel
  und in Meine Touren ein Chip: „Geteilt · noch 28 Tage“ bzw. „Eingeladen
  von Anna · noch 28 Tage“, darunter „zuletzt geändert von …“; der Name kommt
  aus derselben Frage wie bei Standort-Anfragen (einmal, bleibt auf dem Gerät).
- **Link öffnen** (Meine Touren, Geplant und Aufgezeichnet): einen geteilten
  WMap-Link einfach in die Suche einfügen – „Link öffnen“ neben dem Feld bzw.
  Enter öffnet ihn in der App, ohne Umweg über den Browser; Text drumherum
  (aus dem Chat) stört nicht (`openLinkText` in `ui/open-link.js`).

- **Übersicht der Tour** (`wege.html?tour=ID`, `selectTour` in `js/pages/wege.js`): Kacheln Strecke, Dauer, Anstieg,
  Abstieg; Höhendiagramm (Tooltip: Höhe und der Wert, nach dem
  die Linie gefärbt ist: Steigung, Höhe, Untergrund oder Wegtyp; `colorAt` in `js/ui/ways.js`); Balken für
  Wegtypen und Untergrund; **Farbe der Linie** nach Steigung, Höhe, Untergrund, Wegtyp oder einfarbig, gemerkt in
  `wmap.planColor` und auch im Planer (`js/ui/ways.js`). Wegtyp und Untergrund kommen aus Valhalla `trace_attributes`
  (`wayInfo`). „Unterwegs als“ ändert hier nur die Dauer und die Vorauswahl beim Starten (`goAs`), nicht die Planung.
  Knöpfe: Starten, Bearbeiten, Teilen, Mehr (Veröffentlichen, GPX, Kopie, Beschreibung, Löschen), mit Android Auto
  verbunden als fünfter „Ans Auto“.
- **Starten** (`js/ui/start-tour.js`, auch bei aufgezeichneten Touren und in Entdecken): womit man unterwegs ist, bei
  anderer Art „Genau wie geplant“ (Wege der geplanten Art) oder „Neu berechnen“ (gleiche Punkte, Wege der gewählten Art),
  und ob aufgezeichnet wird – gespeichert wird in der gewählten Art. Darunter bei Eintagestouren, bis wann man heute los
  muss, um im Hellen anzukommen. Weiter mit
  `index.html?tour=ID&start&as=…&way=plan|new&rec=0|1`.
- **Aufbau des Planers:** Panel wie bei Meine Touren und Entdecken – am Rechner links in voller Höhe (Breite ziehen, ganz
  einklappen), am Handy unten. Kopf: ←, Name, Speicherstand (grüner Haken = gesichert), ✕ zur Karte; ← führt zur Übersicht der Tour.
  Auf der Karte oben quer eine Leiste mit fünf Werkzeugen: Rückgängig, Wiederholen, Hintergrund, Ort suchen, Mehr (Umdrehen, Zurück zum Start, Runde
  vorschlagen, Teilen und gemeinsam planen, GPX, Anleitung, alle Punkte löschen). Im Blatt **Farbe der Linie** (Steigung, Höhe, Untergrund, Wegtyp, einfarbig), Zahlen, „Unterwegs als“,
  Höhendiagramm, Wegtypen, Etappen, Beschreibung. Eine **leere Tour** fragt zuerst: mit einer bestehenden Tour, leer,
  mit einem Rundenvorschlag oder mit einem Ort. Ebenen-Knopf wie auf der Hauptkarte; Straßennamen eine Zoomstufe früher.

- **Unterwegs als** (Auswahlliste mit dem Symbol der gewählten Art):
  Wandern, Spazieren, Rennrad (Asphalt), Tourenrad, Gravel (Schotter),
  Mountainbike, Auto. Nur Touren mit „Auto“ erscheinen in Android Auto
  (siehe [23](#23-android-auto)).
- **Strecke in der Tour:** Linie, Höhen, Wegtypen und die Abschnitte zwischen den Punkten stehen in der Tour
  (`tour.route`, `js/data/tour-route.js`, rund 300 Zeichen je Kilometer). Öffnen fragt den Routenserver nicht; der Planer
  fragt nur nach Abschnitten, deren Punkte sich ändern. Ältere Touren holen das beim ersten Öffnen einmal nach.
- Unten stehen immer Strecke, Zeit, Anstieg, Höhenprofil und die Anteile von
  Wegtypen und Belägen.
- **Lange Touren** (Fernwanderung, mehrtägige Radtour) gehen mit wenigen
  Punkten: große Abstände werden automatisch in Stücke geteilt.
- **Fester Verlauf:** Übernommene bekannte Wege und GPX-Importe behalten ihren
  Originalverlauf; erst wenn man Punkte verschiebt, wird neu gerechnet (steht am (i) neben der Art).
- **Hintergrund:** andere Touren liegen farbig unter der Planung. Ausgewählt werden sie im Dialog „Tour auswählen“
  (`js/ui/tour-pick.js`): geplante, aufgezeichnete, Entdecken (bekannte Wege und Touren von anderen) oder GPX-Dateien, mit
  Suche. Je Zeile zwei Schalter: in den Hintergrund (beliebig viele) und zum Bearbeiten (eine, sie wird zur eigenen
  Strecke) – zusammen und über alle Reiter hinweg. Bekannte Wege liegen so da, wie sie in
  OpenStreetMap erfasst sind, Lücken bleiben Lücken. Im Blatt stehen sie als schmale Zeile mit Chips unter
  „Unterwegs als“ (antippen: ausblenden, als Strecke bearbeiten, entfernen); der Hintergrund-Knopf auf der Karte öffnet dieselben
  Möglichkeiten als Liste, dazu alle auf einmal ausblenden und eine Tour hinzufügen. Sie werden mit
  der Tour gespeichert; im geteilten Link stehen nur die bekannten Wege, nie eigene Aufzeichnungen.
  - **Selbst planen:** Punkte nah an einem Hintergrund rasten auf ihm ein
    (auch beim Ziehen). Liegen zwei Punkte nacheinander darauf, folgt die
    Strecke dazwischen **genau dem Weg** – der kürzere Weg entlang, bei
    Rundwegen auch über Start/Ziel hinweg, über Lücken hinweg der verbundene
    Verlauf. Liegt ein Punkt daneben, wird dorthin normal geroutet.
  - **Als Strecke übernehmen:** der ganze Weg auf einen Klick als fester Verlauf
    (auch Rundwege).
- **Ort suchen:** ein Treffer landet nicht gleich in der Tour, sondern
  erscheint als blaue Nadel mit Menü: „Als nächsten Punkt anhängen“,
  „Einfügen, wo es passt“ (kleinster Umweg), „Als Start setzen“,
  „Verwerfen“. Tippen in die Karte schließt die Vorschau.
- **Punkt antippen:** Punkt entfernen; am Start „Auch als Ziel – Rundweg“;
  an anderen Punkten „Zum Start machen“ (im Rundweg „Hier starten und
  enden“: die Runde dreht sich, der Punkt wird Start und Ziel) und „Zum Ziel
  machen“.
- **Runde vorschlagen** (`js/pages/tour-rounds.js`, `js/services/roundtrips.js`): drei Rundtouren ab dem ersten Punkt, der
  Kartenmitte oder dem Standort – zu Fuß 5/10/15/25 km, mit dem Rad 20–100, mit dem Auto 50–200. Je Richtung ein Kreis mit
  drei Punkten, einmal nach dem Ergebnis angepasst (Ziel ± 12 %); was zu über einem Drittel auf demselben Weg zurückführt,
  fällt weg. Nacheinander, höchstens sechs Anfragen – der Routing-Server ist ein Gemeinschaftsdienst. Wählen in der Liste oder
  auf der Karte, „Übernehmen“ nimmt genau diesen Verlauf (rückgängig möglich), „Andere vorschlagen“ dreht die Richtungen.
- **Etappen – in Tagestouren teilen** (ab 5 km): „Etappen“ an, dann setzt ein
  Tipp auf die Linie ein Tagesende (Fähnchen mit Nummer, antippen entfernt
  es) – oder „Alle X km“ → Automatisch teilen. Die Tage erscheinen abwechselnd
  orange/violett auf der Karte und als Liste mit Länge, Höhenmetern, Zeit und
  Ort am Tagesende. „Als N Tagestouren speichern“ legt jede Etappe als eigene
  Tour mit dem Originalverlauf an („Karstwanderweg – Tag 3“). Geht auch bei
  geteilten, nur lesbaren Touren (z. B. aus Entdecken); die Tagesenden werden
  mit der Tour gespeichert.
- **Speichern** geht von selbst; das Symbol neben dem ✕ zeigt den Stand. **Veröffentlichen** (sofort für alle unter
  Entdecken → Von anderen; braucht ein Konto) und **Löschen** stehen in der Übersicht der Tour unter „Mehr“
  (`js/pages/tour-publish.js`).

## 12. Aufzeichnen

- Menü → Aufzeichnen, Art wählen (zu Fuß, Rad, Auto), los. Unten Zeit, Strecke
  und Tempo, Pause und Stopp; die Linie wächst live mit.
- Das GPS meldet sich **jede Sekunde** (genau, `enableHighAccuracy`; im
  Hintergrund-Dienst der App alle 2 s). Ein Punkt kommt dazu, wenn das GPS
  auf **35 m** genau ist und man sich **4 m** bewegt hat – zu Fuß also etwa
  alle 3 s, mit dem Rad jede Sekunde. Stehzeiten zählen nicht zur
  Bewegungszeit.
- **Karte:** Sie folgt dem Standort, er steht im unteren Teil des Bilds –
  vorn ist mehr zu sehen. Wer selbst schiebt, zoomt oder dreht, schaut frei
  herum: Dann wandert nur der Punkt, **Mitführen** holt die Karte zurück.
  Suchen und Navigieren gehen nebenher (die Aufzeichnung läuft weiter);
  **Zum Start** plant die Route vom Standort zum Anfang der Aufzeichnung.
- Nach Absturz oder Neuladen geht es weiter (bis 12 Stunden).
- Beim Stopp einen Namen geben oder verwerfen. Gespeichert wird nur auf dem
  Gerät.
- **In der Navigation:** Startet man eine Tour (geplant: „Tour starten“,
  aufgezeichnet: „Navigieren“), fragt WMap vorher **„Tour aufzeichnen?“**
  (im Auto geht keine Rückfrage – dort wird sie aufgezeichnet). Andere
  Navigationen werden nur mit Einstellungen → „Jede Navigation merken“
  aufgezeichnet (Standard: aus). Unterwegs steht rechts oben in der
  Knopfleiste der **Aufnahme-Knopf**: grau = aus (antippen startet die
  Aufzeichnung auch nachträglich), rot = läuft, orange = Pause; bei
  laufender Aufzeichnung öffnet er Pause/Weiter, „Beenden und speichern“
  und „Verwerfen“ – die Navigation läuft dabei weiter (`js/app/nav.js`).
- Browser zeichnen im Hintergrund nicht auf – der Bildschirm bleibt an.
- **Android-App (ab 2.2.0): Aufzeichnen bei ausgeschaltetem Bildschirm.** Mit dem Start der Aufzeichnung
  startet ein Vordergrund-Dienst mit der Benachrichtigung „WMap zeichnet auf“
  (`src-tauri/plugins/geolocation/…/RecordService.kt`). Er holt den Standort selbst und sammelt die Punkte,
  solange die App nicht zu sehen ist; zurück im Bild trägt der Recorder sie nach (`geo.background` in
  `js/core/native.js`, `recorder.addAll`). Der Bildschirm muss dann nicht an bleiben.
  - **Benachrichtigung:** in der Kopfzeile die Zeit (läuft von selbst mit, ohne die Pausen), darunter die
    Strecke; aufgeklappt „Pause“/„Weiter“ und „Beenden“. Pause wirkt sofort im Dienst, die Seite übernimmt sie
    beim nächsten Abgleich (alle 1,5 s, solange sie zu sehen ist – `#sync` im Recorder). „Beenden“ holt die
    App nach vorn und öffnet dort „Aufzeichnung beenden“ (Name, Speichern, Verwerfen) bzw. in der Navigation
    die Auswahl des Aufnahme-Knopfs. Ist die App nicht zu sehen, zählt der Dienst die Strecke mit denselben
    Regeln weiter wie der Recorder.
  - **Hinweis vor der Freigabe:** Vor dem Start einer Aufzeichnung erklärt ein Hinweis der App, wofür die
    Benachrichtigung da ist (`recordingNotice` in `js/ui/permissions.js`); erst „Erlauben“ holt das Fenster von
    Android – fragt Android nicht mehr (zweimal abgelehnt), öffnen sich die Einstellungen der App. „Später“:
    weiter ohne. Solange die Benachrichtigung nicht erlaubt ist, kommt der Hinweis bei jedem Aufzeichnen
    wieder; die Aufzeichnung beginnt erst danach. Auch unter Einstellungen → Berechtigungen.
  - **Pause:** Die Zeit steht in der Pause (`recorder.elapsed`, Pausen im laufenden Stand).

  Gilt für jede
  Aufzeichnung, auch die während der Navigation (der Recorder in `js/data/tracks.js` startet den Dienst). Die
  Navigation selbst – Ansagen, Karte – macht weiter, sobald der Bildschirm wieder an ist. Ältere Apps und iOS bleiben
  beim angeschalteten Bildschirm.

## 13. Entdecken

`entdecken.html` – zwei Reiter; Plugins haben eine eigene Seite (`plugins.html`).

**Wege** (Wander-, Rad-, MTB-Routen aus OpenStreetMap)

- Oben die Art (Wandern, Rad, Mountainbike). Die Karte zeigt das Wegenetz
  (Waymarked Trails). Rundwege stehen als „Rundweg“ in der Zeile.
- Die Liste zeigt **alle Wege im Kartenausschnitt** (ab Zoom 8,5; aktualisiert
  sich 0,7 s nach dem Verschieben) als Tabelle, **gruppiert nach dem
  Gesamtweg**: Etappen des Harzer-Hexen-Stiegs stehen unter „Harzer-Hexen-
  Stieg · 3 Etappen hier · 97 km“, mit „Ganzen Weg ansehen“. Gehört eine
  Etappe zu mehreren (E6 und nationaler Weg), zählt der bedeutendere.
- **Filtern:** Tippen filtert die Tabelle sofort (Name, Nummer, Gesamtweg).
  **Enter** sucht den Namen überall („Karstwanderweg“): was im Ausschnitt
  passt, steht sofort oben, dazu kommen die Treffer aus dem Suchindex von
  Waymarked Trails (rund 1 s; fällt der aus, Overpass über ganz Deutschland).
- **Auf eine farbige Linie tippen:** Waymarked Trails nennt die Wege an genau
  dieser Stelle (unter 1 s). Ist es einer, öffnet er sich gleich; liegen
  mehrere übereinander (Fernweg und örtlicher Weg), kommt eine kurze Auswahl
  mit den Wegzeichen. Geht auch aus der Detailansicht heraus.
- **Hervorheben:** Fährt man mit der Maus über eine Zeile, erscheint der Weg
  als Vorschau. Geöffnet steht er kräftig mit hellem Rand auf der Karte, das
  übrige Wegenetz tritt zurück.
- **Orte am Weg** (`js/ui/places-along.js`): Aussichtspunkte, Gipfel, Wasserfälle, Burgen, Hütten und Einkehr bis 150 m neben
  dem Weg (eine Overpass-Abfrage), höchstens 14, über den Weg verteilt, mit Foto in der Liste und als rundes Bild auf der
  Karte. Bilder aus OSM, Wikipedia/Wikidata, Wikimedia Commons oder von der Website des Orts – kleine Fassung (250 px),
  geladen erst, wenn die Zeile zu sehen ist, höchstens drei zugleich. Antippen des Bilds öffnet die Quelle.
- **Detail:** Verlauf auf der Karte (von Waymarked Trails, ~0,2 s; sonst
  Overpass), Netz, Nummer, Länge, von → nach, Wegzeichen mit Beschreibung,
  Webseite, Etappen im Ausschnitt; „Im Planer öffnen“ setzt den Verlauf
  zusammen: Ist der Weg in OSM lückenhaft erfasst (Karstwanderweg: sieben
  Stücke), werden die Stücke der Lage nach aneinandergereiht, winzige
  Bruchstücke abseits weggelassen und Lücken über echte Wege geroutet statt
  als gerade Linie gezogen; „Im Planer öffnen“ übernimmt den
  Originalverlauf. Gesamtwege mit bis zu 60 Etappen werden zusammengesetzt.

- **Vor dem Losgehen** (`js/services/tour-preview.js`): Strecke, Dauer, Anstieg, unbefestigter Anteil (bis 80 km), Höhenprofil,
  wie lange es heute hell ist und bis wann man los muss, nächster Parkplatz und nächste Haltestelle mit Linien (600 m um den
  Start, bei Rundwegen bis 30 km irgendwo am Weg; aus den Kartenkacheln) und wie oft man den Weg schon gegangen oder gefahren
  ist (eigene Aufzeichnungen, die ihn zu 85 % überdecken, Richtung egal). Jeder Teil lädt für sich, Ausfälle bleiben ein Strich.
  **Starten** navigiert, **Merken** legt den Weg mit seinem Verlauf einmal unter „Geplant“ ab.

**Von anderen:** Touren, die WMap-Nutzer veröffentlicht haben, im
Kartenausschnitt – mit Sternen. Detail mit Kommentaren, Bewerten (Konto),
Im Planer öffnen; eigene lassen sich löschen.

Unten in „Von anderen“: Konto-Zeile (Anmelden/Abmelden).

## 14. Erweiterungen und eigene Ebenen

`plugins.html` – wie ein App-Store, ohne Karte.

(In der App heißt alles zusammen „Erweiterungen“, im Code und in Adressen weiter `plugins`.)

- **Filter:** Alle · Kartenebenen · Themes · Funktionen · Eigene · Aktiv, dazu eine
  Suche. Jedes Plugin ist eine Kachel mit Symbol, Name, Anbieter, zwei Zeilen
  Beschreibung und „Aktiv“-Marke.
- **Antippen** zeigt es groß: Beschreibung, Art, Anbieter, Stand der Daten,
  Namensnennung, Kontakt, Quelle – und **Aktivieren/Deaktivieren**.
- **Kartenebenen:** aus dem Katalog (WMap-Server) und eingebaut (Wander-,
  Rad-, MTB-Wege von Waymarked Trails;
  Geologie und Gesteinsarten Deutschland der BGR, GÜK250, zu sehen ab Zoom 9;
  Geologie weltweit von Macrostrat). Aktivieren legt sie auf die Hauptkarte
  (im Ebenen-Menü an/aus), Deaktivieren nimmt sie wieder weg.
- **Was ist hier? (langes Drücken / Rechtsklick):** Mit einer Geologie-Ebene
  an steht unter „Punkt auf der Karte“, was dort ist – Gesteinsart
  („Schluff, schwach tonig …“) bzw. Erdzeitalter, bei Macrostrat Einheit,
  Alter in Millionen Jahren und Gestein. Ein einfacher Klick bleibt für Orte.
- **Deckkraft:** im Plugin-Detail (gilt beim nächsten Öffnen der Karte).
  Kartenkacheln starten bei 70 %, Daten bei 100 %.
- **Legende:** im Plugin-Detail und im Info-Dialog aufklappbar – bei der BGR
  das Legendenbild in Originalgröße (scrollbar), bei Macrostrat ein Satz zu
  den Farben der Zeitskala.
- **Themes** (`js/core/look.js`, Editor `js/pages/plugin-look.js`): Hauptfarbe, Hintergrund, Felder, Schrift und Route,
  je für hell und dunkel, dazu Ecken, Abstände, Schriftart. Vier sind dabei, eigene baut man im Editor (die Seite zeigt
  sie sofort), weitergeben als Link (`plugins.html#theme=…`, alles steckt im Link), Datei (`.wmap-theme.json`) oder im
  Katalog (`source_type` `theme`).
  - **Sicher:** Ein Theme ist nur eine Beschreibung. `cleanLook()` lässt Farben `#rrggbb` und bekannte Wörter durch, kein
    CSS, keine Adressen; der Server prüft Katalog-Themes genauso (`clean_theme`). Reicht der Kontrast nicht, rückt
    `shownColors()` Schrift und Hauptfarbe nach.
  - **CSS:** Das Theme setzt `--route`, `--clr-neutral-*` usw. am `<html>` (`core/theme.js`). Rundungen im CSS immer als
    `calc(… * var(--round))` bzw. `var(--pill)` schreiben, sonst bleiben sie bei „eckig“ rund.
- **Funktionen** (`js/map/extensions.js`, `js/extensions/`): kleine Programme anderer, die Ebenen zeigen, Menüpunkte
  anbieten oder in „Meine Touren“ einen eigenen Reiter füllen (auch statt eines vorhandenen), dazu Reiter umordnen,
  umbenennen, ausblenden. Anleitung für alle, die eine bauen: `plugin-anleitung.html`; Beispiele in `docs/erweiterungen/`.
  - **Kasten** (`box.js`): je ein iframe `sandbox="allow-scripts"` ohne eigene Herkunft; Regeln (CSP) erlauben nur die
    Adressen aus der `wmap-plugin.json`. Zusätzlich setzt WMap auf der eigenen Seite `frame-src 'none'` – ohne das könnte
    sich der Kasten selbst auf eine fremde Adresse schicken. **Darum auf Seiten mit Erweiterungen (Karte, Meine Touren)
    keine fremden iframes einbauen.** WebRTC und die Brücken der Apps (`WMapAndroid`, `ipc`, `__TAURI…`) nimmt der Anlasser
    weg, bevor der fremde Code läuft; bleibt etwas davon, startet die Funktion nicht. Kommt in `MainActivity.kt` eine neue
    Brücke dazu, muss ihr Name mit `WMap` beginnen (oder in `risky()` stehen).
  - **Rechte** (`rights.js`): `touren` **oder** `internet`, nie beides. Wer Touren sieht, hat kein Internet, darum muss
    niemand fremden Code prüfen. Vor dem Aktivieren steht da, was sie darf.
  - **Aufrufe** (`api.js`): alles geprüft, Text nie als HTML. Löschen einer Tour bestätigt der Nutzer in einem Dialog von
    WMap. Nebenwege sind zu: mit Touren keine fremden Kacheln, keine Kartenbewegung; mit Internet in „Meine Touren“ keine Karte.
  - **Fassungen** (`manage.js`): WMap führt den gespeicherten Code aus. Einmal am Tag sieht es nach einem neuen; will der mehr
    dürfen, wartet er auf Zustimmung. Löst Internet die Touren ab, ist alles weg, was sich die Funktion gemerkt hatte.
  - **Prüfen:** `python3 test/extensions.py` versucht über 40 Auswege. Auf dem Gerät: `docs/erweiterungen/sicherheitstest`
    per Adresse hinzufügen, aktivieren, „Meine Touren“ › „Test“ öffnen. Nach jedem Umbau an der App-Hülle wiederholen.
- **Hinzufügen:** ein Knopf (`add()` in `js/pages/plugins.js`) mit Auswahl: eigene Karte, eigenes Theme, Datei (GeoJSON, KML, KMZ,
  CSV oder Theme, am Inhalt erkannt), Adresse (Kacheln, WMS, Karte oder Funktion, `kindOf` in `js/ui/own-source.js`, auf Wunsch mit
  Anmeldung), Ordner auf dem Gerät oder aus der Cloud, **im Katalog anbieten** (privat oder öffentlich; Konto nötig).

**Erweiterungen, ohne sie zu veröffentlichen** (`js/data/plugin-folders.js`): aus einem Ordner auf dem Gerät oder aus der Cloud –
mit Anmeldung oder über den Link zu einem geteilten Nextcloud-Ordner (`sharedFolder`, ohne Konto, nur lesen). Wer denselben Ordner
verbindet, hat dieselben. Alle drei Stunden sieht WMap nach Änderungen (`refresh`); will eine Funktion dann mehr, ist sie aus, bis
der Nutzer zustimmt. Liegt der Ordner als `Erweiterungen/` im Abgleich, lässt der ihn in Ruhe.

**Eigene Karten** (`karte.html`, `js/pages/karte.js`, Formate `js/data/own-map.js`): Punkte mit Titel, Beschreibung, Knopf mit
Link, Symbol und Farbe – gespeichert als eigene Ebene (`styled`). Angelegt über das Ebenen-Menü oder die Seite Erweiterungen.

- **Symbole** (`js/ui/icon-picker.js`): häufige nach Themen mit Suchwörtern in allen Sprachen (`js/data/icon-words.js`), dazu
  die Suche über die ganze Schrift (`appdata/icons.json`, erzeugt mit `python3 tools/icon-names.py` – nach jedem Wechsel der Schrift).
- **Teilen** (Dialog in `karte.js`): einmaliger Link, dauerhafter Link (`shareForever`: Adresse prüfen, „NAS schützen“, zugeklappt
  „Bei WMap ablegen“), auf Webseite einbinden, Datei. Ab der fünften Karte bei WMap oder ab 300 KB fragt WMap, ob sie auch in
  eine eigene Cloud passt (`park`).
- **Auf der eigenen Webseite** (`karte-einbetten.js`): Die Punkte stehen als `<script type="application/geo+json" data-wmap="…">`
  in der Seite, dahinter kommt ein iframe mit der Karte. Die Adresse der Seite geht auch als `?von=…#kennung`: `fetch.js` und
  `fetch_lib.php` holen nur diese Punkte heraus, der Rest der Seite geht nie durch den Server.
- **Ohne WMap-Server:** `#k=…` (alles im Link, QR-Code bis rund 100 Punkte) oder `?von=…` (Datei bei GitHub, in einer
  Cloud oder auf einer Webseite; wird bei jedem Öffnen neu geholt). `&nur=karte` zum Einbetten.
- **Datei holen** (`js/services/fetch.js`): erst selbst, dann in der App über das Gerät (`fetch_url`, `src-tauri/src/fetch.rs`),
  sonst über `bEnd/fetch.php`. `fileUrl()` macht aus Freigabelinks (GitHub, Google Drive, Dropbox, Nextcloud) die Datei. Der
  Server reicht nur Karten und Teile von Erweiterungen durch, nur https, nie Ziele im privaten Netz (jede Weiterleitung wird
  neu geprüft), höchstens 12 MB und 30 Abrufe je Minute und Besucher. Über das Gerät gehen 30 MB, selbst geladene und vom
  Gerät geöffnete Dateien haben keine Grenze.
- **Adresse verschleiern** (`js/data/map-share.js`, `bEnd/api_maps.php`): Ist der Server kein bekannter Anbieter (`PROVIDERS`),
  könnte er bei jemandem zu Hause stehen – WMap fragt. `#z=…`: Auf dem Server liegt nur die verschlüsselte Adresse, der
  Schlüssel steht im Link. `fetch.php` entschlüsselt sie für den einen Abruf, reicht die Datei durch und ersetzt darin den
  Servernamen. **Die Adresse darf nie in einer Antwort stehen, auch nicht in einem Fehler.** Dasselbe im Katalog; Kartenbilder
  (`overlay`) eines unbekannten Servers gehen nur mit Zustimmung mit (`shareable`).
- **Bei WMap abgelegt** `#m=…`: verschlüsselte Kopie, 30 Tage, `push` bringt Änderungen nach. Als letzte Möglichkeit gedacht.
  Voreingestellt verlängert jeder Aufruf (`renew`), auch bei verschleierten Adressen.
- **Aufräumen:** Tabelle `MapShares` (angelegt, Ablauf, zuletzt geöffnet) und `MapViews` (Aufrufe je Tag, drei Monate, ohne
  Adresse). Ab 80 % der Grenze (500 MB, einstellbar) wird vorgemerkt, was am längsten niemand geöffnet hat, 30 Tage später ist es
  weg. Der Ersteller sieht dieselben Zahlen in seiner Karte und kann verlängern.
- **Übersicht für den Betreiber:** `bEnd/karten.php`: geteilte Karten und Touren mit Art, Anlagedatum, Aufrufen und Größe,
  löschen, Grenze einstellen. Neue PHP-Dateien, die von außen erreichbar sein sollen, in `bEnd/.htaccess` eintragen.
- **Private Adressen** in Beschreibung und Knöpfen (`js/data/private-links.js`): Heimnetz, IP-Adressen, Namen wie `myfritz.net`
  und der Server, auf dem die Karte liegt. Vor dem Teilen zeigt `askLinks` sie als Liste (Punkt, Adresse; antippen ändert ihn,
  danach geht es dort weiter). Ohne Zustimmung nimmt `shareable` sie aus allem, was hinausgeht, die eigene Karte behält sie.
- **Von mir geteilt** (`geteilt.html`, `js/pages/geteilt.js`, Kachel in der Übersicht): Karten, Touren, Aufzeichnungen, gemeinsam
  Geplantes und der eigene Katalog mit Name, Ort, Ablauf, Aufrufen und Platz bei WMap; dort beenden oder verlängern. Kurze Links
  merkt sich `myShares` (`js/data/short-link.js`) auf dem Gerät samt `owner`, dem Recht auf Zahlen und Löschen. Dieselbe Tour
  noch einmal geteilt ergibt denselben Link.
- **Mit mir geteilt** (`js/pages/shared-maps.js`, Erweiterungen › Eigene): Was man öffnet, merkt sich WMap auf dem Gerät. Läuft der
  Link ab, bleibt die letzte Fassung. Zwei Monate nicht geöffnet: Vorschlag zum Löschen.
- **Im Abgleich:** eigene Karten als `Karten/<Name>.geojson` (nur geschrieben). Mit Nextcloud legt WMap den Freigabelink selbst an.
- Prüfen: `python3 test/map_share.py`, `php test/fetch.php`, `cargo test` (Adressen, `fetch.rs`).
- **Lesen:** GeoJSON (auch simplestyle), KML/KMZ, CSV. **Schreiben:** GeoJSON, KML.

**WMap auf fremden Webseiten** (`einbinden.html`):

- **Anfahrt:** `index.html?ort=lon,lat&name=…&einbetten` (`=sat`: mit Satellit) als iframe – Karte mit Suche und Route, ohne
  Menüleiste, Erweiterungen, Neuigkeiten und eigene Daten (`EMBED` in `js/app/core.js`, `html.embed` im CSS).
- **Entwickler:** `embed.js` – `WMap.add(map, { satellite, buildings, relief, trails, dark, buttons })` gibt einer MapLibre-Karte
  das Aussehen von WMap; `wmap.relief = false` schaltet um. **Gebaut** aus `js/map/map.js`, `satellite.js`, `aerial.js` …: nach
  Änderungen dort `sh tools/embed/build.sh` (Quelltext und Ersatzteile in `tools/embed/`). Die Jahresbilder von EOX (nicht
  gewerblich) sind darum nicht dabei.
- Prüfen: `python3 test/own_map.py`.

**Eigene Ebenen ansehen** (`ebenen.html`, aus dem Plugin-Detail „Auf der Karte
ansehen“) – GeoJSON auf heller Karte (z. B. aus QGIS).

- Koordinaten müssen WGS84 (Grad) sein – sonst eine klare Meldung.
- **Farbe nach Messwert:** Eigenschaften mit Zahlen werden erkannt (auch „12,5“
  als Text); Verlauf blau (niedrig) → rot (hoch), mit Legende.
- Objekte antippen zeigt alle Werte als Tabelle.
- „Auch auf der Hauptkarte“ = derselbe Schalter wie im Ebenen-Menü und
  Aktivieren auf der Plugin-Seite.
- **Als Plugin:** hochladen (bis 2 MB), privat oder öffentlich.
- Alles liegt nur im Browser (IndexedDB).

**Health Connect** (nur Android-App): Sicherung & Synchronisation → „Trainings
holen“ übernimmt neue Trainings mit Route als Wege (Name aus dem Training
oder „Rudern am …“, Profil aus der Art, sonst am Tempo erkannt), dazu Puls,
Frequenz und Leistung je Punkt (das Tempo rechnet WMap aus der Strecke – die
Geschwindigkeit aus Health Connect wird nicht gelesen, die Berechtigung dafür
gibt es seit 2.3.0 nicht mehr). Jeder Weg behält Art und App: Symbol
und „Rudern · Zepp“ in Liste und Detail, auch in der Suche. Schon
Übernommenes kommt nicht doppelt. Indoor-Trainings (Rudergerät, Workout,
Laufband …) haben keine Strecke – hängt eine App trotzdem eine Route mit
Rückfrage an (Zepp), wird sie still übergangen. Routen fremder Apps gibt Health Connect
nur mit „Immer erlauben“ ohne Rückfrage heraus – lehnt man eine Rückfrage
ab, fragt der Import für den Rest nicht mehr, übernimmt aber alles andere
(`js/services/health.js`, Plugin in `src-tauri/plugins/health`).
Automatisch holen: siehe Abschnitt 15.

**Berechtigungen** (nur Android-App, `js/ui/permissions.js`): Nach dem
Willkommen beim ersten Start erklärt ein Dialog Standort und Health Connect –
je Recht wofür, der Zustand und darunter der Knopf (erlauben bzw. in die
Einstellungen von Android oder Health Connect zum Ändern und Widerrufen).
Derselbe Dialog kommt, wenn etwas den Standort oder Health Connect braucht,
das noch nicht erlaubt ist (Standort-Knopf, Navigation, Aufzeichnen, Route
ab „Mein Standort“), und unter Einstellungen → Berechtigungen. Beim Start
der Karte fragt in der App gleich Android selbst (ohne den Dialog davor,
einmal je Sitzung, `locationAtStart`) – die Karte springt dabei nicht hin, der
Punkt folgt nur. Im Browser wird beim Start nicht gefragt.

**Standort in der App** (`js/core/native.js`): eine gemeinsame Abfrage über
das Plugin „geolocation“ für alle – so oft, wie der Eifrigste es braucht:
Navigation und Aufzeichnen jede Sekunde, der Punkt auf der Karte (MapLibres
Standort-Knopf, über `geolocationApi` statt `navigator.geolocation`) je nach
Bewegung: in Bewegung jede Sekunde, wer steht, nach 15 s alle 5 s, nach einer
Minute alle 10 s (`geo.retime`). Beim Losgehen meldet der
Beschleunigungssensor (`devicemotion`) Schritte bzw. Fahrt gleich – dann
sofort wieder jede Sekunde; sonst fällt das Losfahren nach höchstens 10 s auf.
Ein Tipp auf den Standort-Knopf holt den Standort immer frisch (`locateNow` in
`js/app/core.js`): die Abfrage wieder jede Sekunde und neu gestartet
(`geo.wake` – auch wenn sie nach einem Fehler weg war), dazu eine eigene
Anfrage. Kommt nach 12 s nichts, steht unten „Noch kein Standort – WMap sucht
weiter“; ist der Standort am Handy aus, steht das da. Fehlt das Recht aufs Plugin, geht es über den
Standort des WebViews (dort bestimmt der Browser den Abstand).

**Ruhiger Punkt auf der Karte** (`js/core/smooth.js`, auch im Browser): Nah
an der letzten Stelle und ohne Fahrt bleibt der Punkt stehen, die Meldungen
werden im Hintergrund gemittelt (genaue zählen mehr) – höchstens alle 10 s
rückt er auf das Mittel, wenn es sich ≥ 3 m verschoben hat. Sonst geht er ¾
zur neuen Meldung (ungenauere zählen weniger), in Fahrt mit Richtung und
Tempo des GPS vorausgerechnet, damit er nicht hinterherhinkt. Ausreißer
(Sprung, der nicht zum Tempo passt, oder viel ungenauer) werden verworfen,
drei hintereinander gelten. Zwischen zwei Meldungen gleitet der Punkt
(nur der Marker, die Karte wird dafür nicht neu gezeichnet). Im Stand kommt
nichts Neues – auch die Karte muss nicht nachgeführt werden.

**Punkt, Kreis, Richtung** (`js/map/location-dot.js`): Der Kreis der
Ungenauigkeit ist blau durchsichtig und ruhig (geglättete Ungenauigkeit, kein
Pulsieren); ist der Standort genau (≤ 12 m), ist er ganz weg. Die
Blickrichtung zeigt ein Kegel am Punkt – in Fahrt die Richtung des GPS,
sonst der Kompass (`deviceorientationabsolute`). MapLibre selbst kennt keine
Richtung (`showUserHeading` gibt es nur bei Mapbox).

## 15. Sicherung & Synchronisation: Ordner, Health Connect

Eigene Seite `sync.html` (Kachel in der Übersicht; Einstellungen → Daten und
unten in Meine Touren verweisen dorthin). Zwei Teile, je mit letztem
Abgleich, Fehler (rot, auch auf der Kachel) und **Automatisch**: aus / beim
Öffnen von WMap / beim Öffnen und alle 30 Minuten (`js/data/auto-sync.js`).

**Knöpfe der Kachel für Ordner und Cloud:**

| Zustand | Knöpfe |
|---|---|
| nichts verbunden | „Wo liegen deine Touren?“: **Ordner auf diesem Gerät** oder **Cloud** · Aus Ordner importieren · Exportieren (ZIP) |
| Ordner verbunden | Jetzt abgleichen · Ordner ändern · Exportieren (ZIP) · Trennen – dazu „Synchronisiert mit *Name*“ |
| Cloud verbunden | dieselben, dazu Zugangsdaten (neues Passwort: alles Gemerkte gilt weiter) |
| Firefox, Safari | wie oben, „Ordner auf diesem Gerät“ ist gesperrt |

Darunter „Export als ZIP wieder einspielen: ZIP wählen“ (nicht bei
verbundenem Ordner – der hat ja schon alles).

### Ordner

Alles, was man in WMap anlegt, als Dateien in einem Ordner, den ein
Sync-Programm abgleicht – **Nextcloud, Proton Drive, Google Drive,
Syncthing**. Jede WMap, die denselben Ordner verbindet, liest ihn ein und
gleicht mit ab: dieselben Daten auf allen Geräten, bewusst lokal, ohne Konto
und ohne Server.

```
(der gewählte Ordner)
├─ settings.json                     Einstellungen (hell/dunkel, Navigation, Stimme …)
├─ Geplante Touren/Harzer Hexenstieg.gpx
├─ Aufgezeichnete Touren/2026/09 September/2026-09-20 Radtour am Samstagnachmittag.gpx
├─ Aufgezeichnete Touren/2026/09 September/2026-09-21 Rudern.fit   FIT der Uhr – bleibt, wie sie ist
├─ Bus & Bahn/2026-09-30 08.15 Göttingen → Kassel.json   je gemerkte Verbindung
├─ Lesezeichen.json                  Zuhause, Arbeit, Lesezeichen mit Listen
├─ Gelöscht.json                     auf einem Gerät Gelöschtes (IDs, ein Jahr)
├─ Kartenausschnitt.json             wo die Karte zuletzt stand
├─ Karten/                             eigene Karten als GeoJSON (nur geschrieben)
├─ Unbekannte Dateien/                  was keine Tour ist oder sich nicht lesen ließ – 30 Tage
└─ Inhalt.json                       Verzeichnis: je Datei ID, Art, Fingerabdruck, Stand
```

- **Direkt im gewählten Ordner** (seit 2.3.0). Bis 2.2 lag alles im
  Unterordner `WMap/` – der Inhalt zieht beim ersten Abgleich eine Ebene hoch
  (`liftOld`), die gemerkten Pfade ziehen mit. Darum `minVersion` 2.3.0: Eine
  ältere Oberfläche fände ihre Dateien nicht mehr und hielte sie für gelöscht.
- **Jede GPX- und FIT-Datei im Ordner zählt**, egal wo sie liegt (außer unter
  `Unbekannte Dateien/`), dazu `Bus & Bahn/` und die Dateien von WMap selbst.
  Was nicht an seinem Platz liegt (eigener Unterordner, falscher Ordner),
  zieht dorthin; leer gewordene Ordner gehen.
- **Andere Dateien** (Fotos, Dokumente – weder GPX/FIT noch von WMap,
  `foreign` in `data/folder.js`) gehören nicht in den Ordner: Sie kommen nach
  `Unbekannte Dateien/` – aber erst, wenn das einmal bestätigt ist. Beim
  ersten Fund fragt die Seite (`offerOthers` in `js/ui/folder-inbox.js`):
  „Nach ‚Unbekannte Dateien‘“ oder „Liegen lassen“. Die Antwort gilt für den
  Ordner (`sweep`), auch für alles, was später dazukommt; wer sie liegen
  lässt, sieht sie auf der Seite mit „Aufräumen …“. So räumt WMap keinen
  Ordner ungefragt leer, der noch anderes enthält. Die Plugins listen dafür
  alle Dateien (`list { all }`).
- **Viele neue Touren: sofort zu sehen** (`js/data/incoming.js`). Aus der Liste des Ordners (Dateiname, Datum) stehen
  neue Dateien gleich unter „Aufgezeichnete Touren“, bevor eine davon gelesen ist – ebenso Trainings aus Health Connect,
  deren Liste Name, Zeit und Art nennt. Eingelesen wird danach im Service Worker, eine nach der anderen; Puls und
  Frequenz aus Health Connect zuletzt. Tippt man vorher auf eine, holt die Seite genau diese (`folder.peek`,
  `peekHealth`) und wechselt von selbst auf die fertige. Ab zehn neuen Dateien fragt WMap sofort („Alle übernehmen“,
  `wmap:folder-many`); die Antwort gilt für den laufenden Abgleich (`folder.decideNow`), so wird jede Datei nur einmal
  gelesen. „Meine Touren“ sieht beim Öffnen auch kurz nach dem letzten Abgleich nach, ob etwas Neues daliegt.
- **GPX lesen** (`parseGpx`): Die Punkte kommen direkt aus dem Text (`readPoints`), nur der Rest geht durch den
  XML-Leser. Der ist im Browser der `DOMParser`, den es im Service Worker nicht gibt – dort `js/core/xml.js`. Ungewöhnlich
  aufgebaute Dateien (Präfixe, CDATA) liest weiter ganz der XML-Leser. FIT liest `js/data/fit.js` direkt aus den Bytes.
- **Neue Dateien: erst fragen.** Eine Datei ohne WMap-Kennung, die kein Gerät
  kennt (Export der Uhr, Garmin, Komoot …), fasst der Abgleich nicht an – sie
  steht in `inbox`, und die Seite fragt beim Start (`js/ui/folder-inbox.js`)
  mit derselben Rückfrage wie beim Wählen und Hineinziehen von Dateien
  in drei Schritten:
  1. **Die neuen** (`askNewFiles`): „Alle übernehmen“, „Auswählen“ (je Datei
     Schalter für Puls, Frequenz, Leistung und Runden – die Strecke kommt immer;
     dazu „Für alle Dateien so übernehmen“, „Nicht importieren“ für diese eine
     und „Später weitermachen“), „Nicht importieren“ (alle nach
     `Unbekannte Dateien/`, nach 30 Tagen gelöscht) oder „Später“. Dann werden
     sie übernommen.
  2. **Die zu Touren, die es schon gibt** – auch zwei Dateien derselben Tour,
     die eben zusammen kamen: dieselbe Rückfrage wie beim Wählen und
     Hineinziehen ([Mehrere Dateien](#mehrere-dateien-eine-frage-für-alle)),
     dazu „Nicht importieren“.
  3. **Doppelte Touren** in der App (`js/ui/duplicates-ask.js`).

  Der Abgleich bekommt die Antwort als `folder.sync({ decide })` (`fresh`/`news`
  für die neuen, `merge`/`merges` für die anderen: `'take'` bzw. `'best'`,
  `'skip'`, `'later'` oder Haken – für alle bzw. je Pfad; bis 2.3.1 `rest`/`files`
  für beide). Die Antwort merkt sich der Ordner (`c.decide`), bis ein Abgleich
  durch ist: Bricht er ab (Seite gewechselt), macht der nächste damit weiter,
  statt noch einmal zu fragen. Wartende Dateien werden nicht bei jedem Abgleich
  neu gelesen.
  - GPX ohne Zeiten → geplante Tour, als WMap-Datei unter `Geplante Touren/`
  - neue Aufzeichnung → GPX wird zur WMap-Datei unter Jahr/Monat; **FIT bleibt
    FIT** und zieht dorthin. Name, Art und Farbe einer FIT-Tour stehen im
    Verzeichnis (`Inhalt.json`, `meta`), ebenso ihre Kennung – auf allen
    Geräten dieselbe. Außerhalb der Aufbewahrungszeit liegt in der App nur die
    Karteikarte, der ganze Weg kommt beim Öffnen aus der FIT-Datei
  - gibt es die Tour schon → zusammenführen mit Haken je Angabe (Strecke,
    Puls, Frequenz, Leistung, Runden; `data/duplicates.js` `choices`/`combine`,
    Dialog `js/ui/merge-ask.js`). Das Ergebnis steht in der WMap-Datei der
    Tour; die GPX geht, die FIT bleibt daneben und steht für die Tour. Hat die
    Datei nichts anderes, ohne Frage
- **Unbekannte Dateien:** GPX/FIT, lesbar, aber keine Tour darin → `Unbekannte Dateien/`
  (ohne Frage), ebenso andere Dateien nach der Bestätigung oben.
  Die Seite nennt sie mit dem Hinweis, selbst nachzusehen, und (in der App)
  einem Knopf zum Dateimanager (`folder.reveal`); 30 Tage nach dem Fund löscht
  WMap sie (Zeitpunkt in `Inhalt.json`, `broken`). Leere und gerade nicht
  lesbare Dateien (Cloud-Ordner hakt) bleiben liegen.
- **Schnell durch das Verzeichnis `Inhalt.json`:** Jede WMap trägt dort ein,
  was sie geschrieben oder gelesen hat. Ein Abgleich holt die Liste des
  Ordners (Namen, Änderungszeit) und das Verzeichnis – den Inhalt einer
  Datei nur, wenn sie neu ist (nicht im Verzeichnis: von Hand hineingelegt),
  sich laut Änderungszeit bzw. Verzeichnis geändert hat oder hier fehlt.
  Manche Cloud-Ordner unter Android melden keine Änderungszeit; dort gilt
  der Fingerabdruck aus dem Verzeichnis, sonst würde jedes Mal alles
  gelesen. Ein neu verbundener Ordner, dessen Einträge hier schon da sind,
  wird ebenfalls nicht gelesen (gleiche ID, gleicher Fingerabdruck). Das
  Verzeichnis ist nur eine Abkürzung – was da ist, sagt die Liste des
  Ordners; fehlt oder irrt es, wird gelesen. Was gelesen werden muss (erster
  Abgleich eines neuen Geräts), kommt zu viert zugleich.
- **In der App oder nur im Ordner** („In der App behalten“ auf der Seite:
  letzte 30 Tage – Standard –, 90 Tage, letztes Jahr, alles; gilt je Gerät).
  Mit verbundenem Ordner müssen aufgezeichnete Touren nicht doppelt liegen:
  - Ganz in der App bleiben die Touren aus dem gewählten Zeitraum und alles,
    was in Meine Touren als **offline verfügbar** markiert ist (`pin`).
  - Von den älteren bleibt eine **Karteikarte** (`stub`: Name, Zeiten,
    Strecke, Art, Farbe, grober Verlauf mit höchstens 60 Punkten, welche
    Messwerte es gibt) – sobald die Datei im Ordner denselben Stand hat.
    Eine Datei aus einer älteren WMap wird dafür erst neu geschrieben.
  - Öffnet man so eine Tour, kommen Punkte und Messwerte aus der Datei
    (`tracks.full` → `readTrack`). Liste, Karte und Suche brauchen den
    Ordner nicht.
  - Ändert man die Karteikarte (Name, Art, Farbe), schreibt der Abgleich
    die Datei aus ihrem Inhalt und der Karteikarte neu – nie aus der
    Karteikarte allein.
  - Sicherung und ZIP holen alles ganz; „Trennen“ und „Ordner ändern“ holen
    vorher alles zurück in die App.
  - Geplante Touren, Verbindungen und Lesezeichen bleiben immer ganz in der
    App – sie sind klein, und navigieren soll auch ohne den Ordner gehen.
- **Ohne Ordner** bleibt jede Aufzeichnung ganz in der App, so lange man
  will – nach Zeit wird nie gelöscht. Eine Tour belegt rund 2 KB (am Handy
  gemessen: 90 Touren aus neun Monaten = 182 KB; in 30 Jahren wären das
  etwa 7 MB bei rund 10 GB, die der Browser erlaubt).
- **Speicher voll** (`makeRoom` in `js/data/tracks.js`): Nimmt das Gerät
  eine Tour nicht mehr an (`QuotaExceededError`), macht WMap Platz und
  speichert noch einmal. Mit Ordner werden die zehn ältesten Touren zur
  Karteikarte (`shelveOldest` – nur, wenn ihre Datei im Ordner denselben
  Stand hat), gelöscht wird nichts. Ohne Ordner fragt WMap, ob die fünf ältesten weichen
  sollen; bei „Behalten“ bleibt eine laufende Aufzeichnung angehalten liegen. Gelöscht wird nie etwas als „offline verfügbar“ Markiertes; was aus Health Connect
  kam, holt der nächste Import nicht wieder. Eine Meldung sagt, was
  geschehen ist.
- **Von Hand im Ordner:** eine Datei in die Ordnung gelegt → wird
  übernommen und ins Verzeichnis eingetragen; eine Datei gelöscht, die das
  Gerät schon kannte → der Eintrag verschwindet auch in WMap.

- Heißt der verbundene Ordner selbst „WMap“, entfällt diese Ebene. Dateien
  aus der alten Ordnung (`Geplant/`, `Abgeschlossen/<Jahr>/`, `Gemerkt.json`)
  ziehen beim ersten Abgleich um.
- **Fortschritt:** „Gleiche ab … 40 von 96 (42 %) · noch etwa 1 Min.“ mit
  Balken, in der Übersicht „Gleiche ab …“ auf der Kachel. Alle 2 s wird der
  Stand gespeichert (`pending`) und schon Übernommenes gemeldet (Meine
  Touren zeigt es sofort).
- **Antwortet das Gerät nicht** (eine Datei im Cloud-Ordner, die der Anbieter
  nicht herausgibt; eine Antwort, die im Hintergrund verloren geht), wartet
  WMap nicht endlos (`LIMIT` in `js/data/folder.js`): 30 s je Datei, 2 min für
  die Liste. Die übrigen Dateien laufen weiter, die Seite nennt die stumme;
  nach drei stummen hintereinander gilt der ganze Ordner als stumm. **Trennen**
  und **Ordner ändern** beenden einen laufenden Abgleich, warten je Datei
  höchstens 10 s und fragen nach, wenn Touren nicht zu holen waren. Nachrichten
  des Service Workers an die Seite bestätigt sie (`ack`); ohne Bestätigung
  schickt er sie noch einmal (`js/core/tauri.js`). Test: `folder_silent.py`.
  Sind `Lesezeichen.json` oder `settings.json` auch beim zweiten Mal nicht zu
  lesen, schreibt dieses Gerät seinen Stand hinein – so steht immer ein
  gültiger drin.
- **Im Service Worker** (`js/sw/sync.js`, angemeldet als Modul `sw-app.js`):
  Ordner-Abgleich, Health Connect, Import von Dateien und ZIP laufen dort –
  ein **Seitenwechsel bricht sie nicht ab**. Die Seiten geben nur Aufträge
  (`js/core/sw-link.js`: `sync:auto`, `sync:folder`, `sync:soon` nach einer
  Änderung …) und zeigen den Stand aus seinen Meldungen (`wmap:folder`,
  `wmap:folder-progress` … kommen auf jeder offenen Seite an – Meine Touren
  zeigt neue Wege ohne Neuladen). Solange er arbeitet, halten ihn die Seiten
  alle 20 s wach.
  - **App:** Ordner und Health Connect gibt es nur über Tauri in der Seite –
    der Service Worker bittet eine offene Seite als **Boten**
    (`js/core/tauri.js`); beim Seitenwechsel wartet er, bis die nächste da
    ist, und fragt dort noch einmal. Im Hintergrund friert Android die App
    samt Service Worker nach etwa 10 s ein – zurück im Bild geht es weiter.
  - **Browser:** den gewählten Ordner öffnet er selbst; nach dem Recht fragt
    die Seite (braucht den Klick). Darf er ihn nicht, gleicht die Seite ab.
  - Einstellungen, Touren, Lesezeichen liegen im localStorage, den es im
    Service Worker nicht gibt – was der Abgleich braucht, hat eine Kopie in
    IndexedDB (`local`, `js/data/store.js`); je Schlüssel gilt das Neuere.
  - GPX liest er mit einem eigenen kleinen XML-Leser (`js/core/xml.js`, kein
    DOMParser im Service Worker).
  - Ohne Service Worker (erster Besuch, Debug-App mit eingepackter
    Oberfläche) gleicht die Seite selbst ab; ein abgebrochener Abgleich wird
    von der nächsten Seite fertig gemacht (auch bei Automatik „Aus“) und
    liest nur, was noch nicht im Stand war.
- **Abgleich** beim Öffnen und 2,5 s nach jeder Änderung (je nach
  Automatik), sonst mit „Jetzt abgleichen“. Beim Öffnen einer Seite höchstens
  alle 5 Minuten (`autoFolderSync` – WMap hat mehrere Seiten, sonst liefe er
  bei jedem Wechsel neu an); holt Health Connect gerade Trainings, wartet er
  bis danach (`bulk` in `js/data/tracks.js`):
  - nur im Ordner → übernehmen; nur in WMap → Datei schreiben
  - im Ordner gelöscht → auch in WMap weg; in WMap gelöscht → Datei weg
    und Eintrag in `Gelöscht.json` (ein Jahr) – jedes Gerät löscht es dann
    auch und schreibt es nie zurück, auch eins, das den Ordner neu verbunden
    hat oder lange nicht abgeglichen hat (sein Gedächtnis, welche Dateien
    schon da waren, reicht dafür nicht). Wieder angelegt (ZIP einspielen,
    Import, Bearbeiten) → gilt wieder
  - eine Datei ist einmal nicht lesbar (Cloud-Ordner hakt) → bleibt bekannt,
    der Eintrag hier bleibt; eine unbekannte, nicht lesbare Datei → in
    diesem Lauf wird nichts Gleichnamiges daneben geschrieben
  - **derselbe Weg zweimal im Ordner** – der Abgleich legt zusammen, auf
    jedem Gerät mit derselben Wahl (sonst löschte jedes eine andere Datei):
    - dieselbe Kennung in zwei Dateien (Kopie, „… (2).gpx“): die Datei ohne
      Zusatz bzw. mit dem kleineren Pfad bleibt
    - dieselbe Aufzeichnung unter zwei Kennungen (`sameRecordings`: dasselbe
      Training aus Health Connect – `wmap-hc:…` neben `wmap:ID` – oder
      gleicher Start und gleiche Länge): die Datei mit der kleinsten Kennung
      bleibt, was nur die anderen hatten (Puls …), kommt dazu, die anderen
      Kennungen stehen in `Gelöscht.json`. So etwas entstand, wenn nach einer
      Neuinstallation Health Connect noch einmal gelesen wurde, während der
      Ordner die Wege schon hatte
    - Wege aus Health Connect bekommen ihre Kennung darum aus Start und
      Kennung des Trainings (`healthTrackId`), nicht gewürfelt – dasselbe
      Training hat überall dieselbe. Health Connect holt Gelöschtes nicht
      wieder und erkennt Wege aus dem Ordner am Start (± 5 s) und der Länge
  - Doppelte ohne ID (fremde GPX): Weg an Start und Länge (`sameTrack` in
    `js/data/tracks.js`: Start ± 5 s und Länge ± 2 % – oder gleicher Start
    und gleiches Ende bei bis zu 15 % anderer Länge, so kommt eine GPX-Datei
    einer älteren WMap zurück, die nur die vereinfachten Punkte enthielt);
    geplante Tour an Verlauf und Name
  - GPX-Dateien von WMap tragen neben den vereinfachten Punkten, was aus
    allen gemessen wurde (Strecke, Zeit in Bewegung, Spitze), die Herkunft
    und das Aussehen (Art, Farbe, ein-/ausgeblendet, Start und Ziel –
    `<wmap:track …/>` in `metadata/extensions`) – auf dem nächsten Gerät ist
    der Weg derselbe, nicht kürzer und nicht nur „GPX“. Wieder eingelesen
    wird so eine Datei Punkt für Punkt übernommen, nicht noch einmal
    ausgedünnt
  - dieselbe Aktivität aus zwei Quellen (mit der Uhr über Health Connect und
    mit dem Handy aufgezeichnet, oder als GPX in den Ordner gelegt –
    `sameActivity`: Zeiten überlappen zu 80 %, Längen bis 15 % verschieden,
    Gebiete berühren sich): beide bleiben erst stehen, zusammengeführt wird
    unter „Doppelte Touren“ – dort wählt man je Tour getrennt, **wessen
    Strecke (GPS)** bleibt und – wenn mehrere Aufzeichnungen Puls, Frequenz
    oder Leistung haben – **von welcher die Gesundheitsdaten** kommen (je
    Aufzeichnung stehen Herkunft, km, Dauer, Punkte und z. B. „Puls (Ø 120)“
    da); die Werte kommen nach der Uhrzeit an die Punkte der gewählten
    Strecke (`withValuesFrom`)
  - schon vorhandene Doppelte: **Frage am Anfang** (einmal je Sitzung,
    `js/ui/duplicates-ask.js` aus `data/auto-sync.js`) mit denselben Dialogen
    wie beim Import – „Ja, überall die genaueren Daten“ (je Gruppe bleibt die
    Aufzeichnung mit den meisten Angaben, von den anderen kommt, was fehlt,
    und Abweichendes von der Seite mit mehr Punkten), „Selbst einstellen“
    (Haken je doppelter Aufzeichnung) oder „Später“; geschrieben wird erst am
    Ende (`resolveDuplicates`). Wer wählen will, welche Aufzeichnung bleibt:
    Abschnitt „Doppelte Touren“ mit
    „Zusammenführen“ auf dieser Seite, nur wenn es welche gibt
    (`js/data/duplicates.js`) – je Gruppe bleibt die gewählte Aufzeichnung,
    ohne Wahl der Eintrag mit den meisten Angaben (Kennung aus Health
    Connect, Puls & Co.), die anderen werden
    gelöscht und stehen damit in `Gelöscht.json`
  - `Kartenausschnitt.json`: beim Start der Karte steht sie sofort am
    Ausschnitt dieser App, gleich danach wird nur diese Datei gelesen (nicht
    der ganze Abgleich) – ist sie neuer (anderes Gerät oder hier noch keiner),
    springt die Karte dorthin, solange man sie nicht selbst bewegt hat.
    Geschrieben beim Verlassen der Karte, sonst höchstens alle 2 Minuten
  - beides geändert → das Neuere gewinnt; geändert heißt: andere Zeit und
    anderer Inhalt als beim letzten Abgleich (manche Cloud-Ordner unter
    Android melden keine Zeit)
  - `Lesezeichen.json`: je Eintrag das Neuere, Gelöschtes steht ein Jahr in
    `deleted`, damit es nicht von einem anderen Gerät zurückkommt
  - `settings.json`: hier geändert → schreiben, nur dort geändert →
    übernehmen; beim ersten Abgleich eines Geräts gilt die Datei. Nicht
    dabei: Konten, Verlauf, Kartenausschnitt (eigene Datei, s. u.).
- Erkannt wird eine Datei am Stichwort `wmap:ID` (GPX) bzw. an der `id`
  (JSON). Fremde GPX (Garmin, Komoot-Export …) gehören in `Geplante
  Touren/` (wird eine Tour) bzw. `Aufgezeichnete Touren/` (mit Zeiten ein
  Weg); sie bleiben, wo sie dort liegen. Puls, Frequenz, Leistung bleiben
  erhalten.
- **Wo es geht:**
  - **WMap-App** (Android, Linux, macOS, Windows): eigenes Plugin
    `src-tauri/plugins/folder` – Android wählt den Ordner über den
    Speicherzugriff des Systems (auch Nextcloud, Drive …), am Rechner ein
    Ordnerdialog. Die App liest und schreibt nur in diesem Ordner.
  - **Chrome und Edge** (File System Access API); der Browser fragt nach
    einem Neustart ggf. erneut („Erlauben und abgleichen“).
  - **Firefox, Safari:** kein fester Ordner – nur eine Cloud,
    importieren und exportieren.
- **Aus Ordner importieren** (`importFolder`): liest einen Ordner einmal ein,
  ohne ihn zu verbinden – in der App über das Plugin (eigener Platz
  `import`, danach wieder freigegeben), im Browser über die Ordnerauswahl.
  Liegt eine `wmap-sicherung.json` darin (ausgepackter Export), kommt alles
  daraus, sonst die GPX-Dateien (Doppelte werden erkannt).

### Cloud (Nextcloud, HiDrive, WebDAV)

Statt eines Ordners auf dem Gerät: Der Ordner liegt in der Cloud, WMap gleicht ihn selbst ab – mit denselben Dateien
und denselben Regeln wie oben, auch in Firefox und Safari. Je Gerät ist entweder ein Ordner oder eine Cloud verbunden.

- **Verbinden** (`js/ui/cloud-connect.js`): Anbieter, Adresse, Nutzername, Passwort, Ordner. Bei Nextcloud genügt die
  Adresse aus dem Browser, den WebDAV-Pfad ergänzt WMap; bei HiDrive steht sie fest. Den Ordner sucht man in der Cloud
  aus oder legt ihn an. Ganz oben geht nicht, sonst räumte WMap in der ganzen Cloud auf.
- **Zugang** (`js/data/cloud.js`): dieselbe Schnittstelle wie die Ordner in `data/folder.js`. Bei Nextcloud ändert sich
  mit jeder Datei das ETag aller Ordner darüber, Unverändertes sieht WMap darum höchstens einmal je Stunde an.
- **Nichts geht verloren:** Fehlt beim Auflisten ein Unterordner, bricht der Abgleich ab, statt Dateien für gelöscht zu
  halten. Überschrieben wird nur die Fassung, die aufgelistet wurde; war ein anderes Gerät schneller, läuft der Abgleich
  noch einmal mit dessen Stand. Gelöschtes kommt nach `.wmap/Papierkorb/` und geht nach 30 Tagen.
- **App:** spricht direkt mit der Cloud (`direct()` in `cloud.js`, `fetch_url`), auch mit einer, die nur im eigenen Netz steht
  (https mit gültigem Zertifikat). Apps ohne diesen Befehl nehmen den Server.
- **Server** (`bEnd/webdav.php`): Browser dürfen eine Cloud nicht direkt ansprechen (CORS), darum reicht der WMap-Server
  die Anfragen durch. Er speichert und protokolliert weder Zugangsdaten noch Dateien. Nur https auf
  dem normalen Port, keine Ziele im privaten Netz (ein NAS nur mit öffentlicher Adresse), höchstens 30 MB je Datei,
  1500 Anfragen und acht abgelehnte Anmeldungen je Minute und Absender.
- Das Passwort steht in der Datenbank dieses Geräts, nicht im Export (ZIP) und nicht in `settings.json`.

### Health Connect (Android-App)

Standard: automatisch beim Öffnen – ohne Freigabe still, ohne Fehler.
„Trainings holen“ übernimmt neue Trainings mit Route – der Fortschritt steht
am Knopf, am Ende nur eine Meldung „x importiert“. Routen, für die Health
Connect einzeln fragt, bleiben beim automatischen Holen liegen (Hinweis:
in Health Connect WMap → Trainingsrouten „Immer erlauben“). Dazu
„Berechtigungen“ (Dialog aus Abschnitt 14).

### Export als ZIP

Dieselbe Ordnung wie im Ordner (GPX, Bus & Bahn, `Lesezeichen.json`), dazu
`WMap/wmap-sicherung.json` mit allem für die Wiederherstellung. Beim Export
fragt ein Dialog, ob die aufgezeichneten Touren als GPX oder als FIT in die ZIP
kommen (`zipBackup({ format })`); geplante Touren sind immer GPX. „ZIP wählen“
nimmt das ZIP (oder eine alte `.json`); ein ZIP ohne JSON, etwa ein
gezippter GPX-Ordner von woanders, wird als GPX eingelesen.

### GPX öffnen (`import.html`)

Eine GPX-Datei antippen bzw. doppelklicken öffnet WMap; über die Dateiauswahl
geht auch **FIT** (Garmin, Zepp/Amazfit, Wahoo – `js/data/fit.js` liest Ort,
Zeit, Puls, Frequenz, Leistung, Sportart und die Runden der Uhr). Je Datei:

- **Als aufgezeichnete Tour speichern** (nur mit Zeiten in der Datei):
  vorher Prüfung auf Doppelte (WMap-ID im Stichwort `wmap:…` bzw. derselbe
  Weg – `sameTrack`); gibt es ihn schon: „Gibt es schon – ansehen“. Sonst
  speichern und gleich zeigen (`wege.html?id=…`), der Ordner gleicht ihn mit ab.
- **Erst ansehen:** Eine einzelne geöffnete Datei („Öffnen mit“, „Teilen“,
  Doppelklick) wird gleich gezeigt, gespeichert ist da noch nichts – mit
  Zeiten als Aufzeichnung in Meine Touren (`wege.html#datei`, die Datei liegt
  für die Sitzung in `sessionStorage`), sonst im Planer. Dort: **Als
  aufgezeichnete Tour speichern** oder **Als geplante Tour öffnen**. Bei
  mehreren Dateien hat jede Karte „Ansehen“.
- **Zusammenführen: Neu oder Bisher.** Gibt es die Tour schon, sagt der
  Dialog oben, was **Neu** ist (die Datei, die doppelte Aufzeichnung samt
  Herkunft – sie wird danach gelöscht – oder der geteilte Link) und was
  **Bisher** (die Tour, die bleibt). Je Angabe, die sich unterscheidet, eine
  Zeile mit beiden Werten zur Wahl: **Strecke · Zeit · Kilometer** (eine
  Angabe – alle drei kommen aus denselben Punkten; z. B. „8,4 km · 47 min ·
  88 Punkte“ gegen „8,3 km · 46 min · 41 Punkte“), Puls, Frequenz, Leistung,
  Runden der Uhr. Gewählt ist, wo die genaueren Daten sind; „Neu“ ersetzt das
  Bisherige, Name, Art und Farbe bleiben. „Abbrechen“ ändert nichts
  (`choices`/`combine`, `js/ui/merge-ask.js`). Neue Dateien ohne vorhandene
  Tour behalten die Haken, welche Messwerte mitkommen.
- **Mehrere Dateien:** oben die Übersicht (neu / zu einer Tour, die es schon
  gibt / gibt es schon) und „Alle … übernehmen …“; die Frage für alle kommt
  gleich nach dem Wählen von selbst (nächster Abschnitt).
- **Als geplante Tour öffnen:** nur öffnen, wie eine geteilte Tour
  (`tour.html#t=…`, Speichern mit Ausrufezeichen) – gespeichert wird erst dort.

#### Mehrere Dateien: eine Frage für alle

Dieselbe Rückfrage auf allen drei Wegen (`js/ui/import-ask.js`; eingelesen und
übernommen wird in `js/data/import-files.js`):

| Weg | Wo |
|---|---|
| Dateien wählen | „GPX/FIT öffnen“ (`import.html`), „GPX/FIT importieren“ auf Meine Touren |
| Hineinziehen | auf Meine Touren, eine oder mehrere GPX/FIT |
| Ordner | von Hand in den verbundenen Ordner gelegt – gefragt wird beim Start |

1. **Eine Frage für alle** (`askAll`): „Ja, überall die genaueren Daten“ ·
   „Selbst einstellen“ · „Abbrechen“ (Ordner: „Nicht importieren“ und
   „Später“). Sie kommt, sobald es etwas zu entscheiden gibt – mehrere Dateien,
   von denen mindestens eine zu einer vorhandenen Tour gehört. Im Ordner kommt
   vorher eine eigene Frage für die neuen (siehe Ordner, „Neue Dateien“). Nur neue Touren: werden ohne Frage gespeichert. Eine einzelne
   Datei, die es schon gibt: gleich die Haken.
2. **Ja:** Neue werden gespeichert; gibt es die Tour schon, gilt der Vorschlag
   (`choices`: was fehlt, kommt dazu; Abweichendes von der Seite mit mehr
   Punkten). Name, Art und Farbe bleiben.
3. **Selbst einstellen** (`askOne`): Neue kommen dazu; je Datei, die es schon
   gibt, die Schalter – vorbelegt mit dem Vorschlag, oben die Frage „Die Tour
   … gibt es schon. Was willst du aus der Datei … übernehmen?“. Darunter
   **Weiter** (bei der letzten „Zusammenführen“), **Für alle Dateien so
   übernehmen** (die Schalter gelten für den Rest), **Für alle die genaueren
   Daten** und **Später weitermachen**: Was bis dahin gewählt ist, gilt; diese
   und der Rest bleiben liegen – auf `import.html` in der Liste, im Ordner als
   wartende Dateien. Ein „Abbrechen“ gibt es hier nicht; das ✕ heißt
   ebenfalls „Später weitermachen“.

Wie die Datei ankommt:

| Wo | Wie |
|---|---|
| Android-App | „Öffnen mit“ (`ACTION_VIEW`) und „Teilen“ (`ACTION_SEND`) – Intent-Filter aus `tools/android-einbinden.py`, das folder-Plugin liest die Datei (nur mit `<gpx` oder FIT-Kopf; FIT kommt in Base64 als `data`), `opened` gibt sie der Seite |
| Rechner-Apps | Dateizuordnung `.gpx` und `.fit` (`bundle.fileAssociations`): Start mit Datei, zweiter Start (single-instance) bzw. macOS „Opened“ → `open_paths()` im folder-Plugin |
| installierte Web-App | Chrome/Edge am Rechner: `file_handlers` im Manifest (`launchQueue`); am Handy das Teilen-Menü: `share_target` → `sw-app.js` legt die Dateien in den Cache `wmap-share` → `import.html?shared` |
| sonst | Dateiauswahl auf der Seite |

In der App schickt `js/core/theme.js` beim Start einer Seite zu
`import.html`, wenn das Plugin Dateien bereithält (`opened { peek }`).

## 16. Teilen, Standort anfragen, Bild in Bild

- **Kurzer Link** (`js/data/short-link.js`, `bEnd/api_share.php`): Der Link
  einer Aufzeichnung oder Tour ist bei vielen Daten zu lang für manches
  Chatfeld. Ab 400 Zeichen bietet der Teilen-Dialog „Kurzen Link erstellen“:
  Der gepackte Inhalt liegt dann 30 Tage auf dem WMap-Server (Tabelle
  `Shares`) – **verschlüsselt** (AES-GCM im Browser), der Link trägt Kennung
  und Schlüssel (`wege.html#k=<Kennung>.<Schlüssel>`, `tour.html#k=…`); der
  Schlüssel steht hinter `#` und erreicht den Server nie. Ältere Links ohne
  Schlüssel gehen weiter; ohne https (keine Verschlüsselung im Browser) wie
  früher. Beim Öffnen holt die Seite den Inhalt und setzt den langen
  Link in die Adresse (`resolveShort`). Ohne Anmeldung, höchstens 40 Links je
  Herkunft und Tag; Älteres löscht der Server bei jedem Aufruf. Der lange Link
  ohne Server bleibt die Voreinstellung.
- **Teilen per Link** – ohne Server, alles steckt in der Adresse: ein Ort,
  „Hier bin ich“ (mit Uhrzeit), eine Route mit Profil und Wegpunkten, eine
  Tour (`tour.html#t=…`), in der Navigation die Ankunftszeit. Die Links
  zeigen immer auf `app.wuefl.de/wmap/` – auch aus den Apps; die
  Android-App öffnet sie selbst (src-tauri/README.md, „Geteilte Links“).
  Ein Ort („Teilen“ am Ort, „Hier bin ich“, Ankunft in der Navigation) geht
  als Karten-Link `geo:Breite,Länge?q=Breite,Länge(Name)` – den öffnet jede
  Karten-App –, der WMap-Link steht in Klammern darunter (`geoUri` und
  `share({ geo })` in `js/ui/share.js`).
- **Standort anfragen:** Link schicken; wer ihn öffnet, schickt seinen
  Standort zurück.
- **Teilen-Dialog:** Teilen-Menü des Geräts, Text mit Link kopieren oder nur
  den Link. Die Android-App öffnet das Teilen-Menü von Android und kopiert
  über das System (Plugin `browser`) – das WebView kann beides nicht.
- **Weblinks in der App** (Website eines Orts, Quellen …, `js/core/links.js`):
  nicht im Fenster von WMap, sondern darüber mit einer Leiste – ✕ links
  schließt, rechts „Im Browser öffnen“. Android: Custom Tab des Systems,
  Rechner: eigenes Fenster. Im Browser wie gewohnt ein neuer Tab.
- **Bild in Bild** während der Navigation – überall nur die Karte mit dem
  eigenen Standort (weit unten, ~80 %) und oben der Pfeil der nächsten
  Anweisung mit der Entfernung; kein Text, keine Knöpfe, Leisten oder Zeiten
  (`js/nav/pip.js`):
  - **Android-App:** Wischt man die App weg (oder drückt Home), geht sie von
    selbst ins Mini-Fenster – die ganze App, per `html.pip-mode`
    (`css/app/dialogs.css`) auf Karte und Anweisung reduziert. Der Knopf in
    der Navigation geht sofort hinein. Ab Android 12 schaltet das System
    selbst, bei 8–11 WMap beim Verlassen. Karte und GPS laufen im
    Mini-Fenster weiter (`MainActivity.kt` setzt die Plugins nach der Pause
    gleich wieder fort; wird das Fenster weggewischt, ruhen sie).
  - **Chrome, Edge am Rechner, neue Firefox:** der Knopf schiebt die Karte
    samt Anweisung in ein Mini-Fenster über anderen Apps und Tabs
    (Document Picture-in-Picture); schließt man es, kehrt die Karte zurück.
  - **Chrome am Handy, Safari:** Video-Bild-in-Bild – Karte (nach jedem
    Kartenbild kopiert), Standortpfeil und Anweisung auf ein Canvas gemalt.

## 17. Mitmachen bei OpenStreetMap, Meldungen

- **Mitmachen:** Nach einer Fahrt kurze Fragen zu Orten, an denen man
  nachweislich war („Kostet das Parken hier etwas?“, „Hat die Bäckerei noch
  diese Zeiten?“, Belag, Beleuchtung). Öffnungszeiten und Parkplätze nur,
  wo man angehalten hat (≥ 3 min) – im Vorbeigehen sieht man sie nicht.
  Öffnungszeiten mit Wochen-Editor, „Rund um die Uhr“ und „Gibt es nicht
  mehr“. Jede Frage hat ein ✕ (vergessen – kommt man wieder vorbei, darf sie wiederkommen);
  „Weiß nicht / später“ stellt sie einen Tag zurück. Die Übersicht zeigt
  bei „Mitmachen“, wie viele Fragen offen sind.
- **Fragen unterwegs** (`js/app/ask-along.js`) – in der Navigation und
  ohne sie, wenn man mit dem Standortpunkt unterwegs ist (Fortbewegung dann
  nach dem Tempo; „Gesperrt?“ nur in der Navigation), als kleine Pille (`quickAsk({ pill: true })`): links ✕, die Frage, rechts
  „Bestätigen“ in Grün; sie läuft nach 12 s von selbst ab und steht dann am
  Ende in der Liste, ✕ heißt vergessen. Keine Höchstzahl, aber zwischen
  zwei Pillen 2 min oder 1 km:
  - **„Neue Straße?“ / „Neuer Weg?“** – mindestens 200 m am Stück mehr als
    30 m neben jedem Weg der Karte (Schicht `transportation` der
    Kartenkacheln), nur in Bewegung und bei Genauigkeit ≤ 20 m; Bestätigen
    schickt einen Hinweis mit dem Verlauf.
  - **„Gesperrt?“** – nach einer Neuberechnung erst, wenn man ≥ 100 m neben
    der alten Route ist (zurück auf ihr: keine Frage).
  - **„Gibt es … noch?“** – Läden und Lokale direkt am Weg (zu Fuß 15 m,
    Rad 20 m, Auto 25 m und nur langsamer als 30 km/h), seit über zwei
    Jahren unbestätigt – nach dem Vorbeikommen; Bestätigen setzt
    `check_date`. Die Orte kommen aus den Kartenkacheln (Schicht `poi`, kein
    Netz); erst nach dem Vorbeikommen fragt eine Anfrage bei der OSM-API nach
    genau diesem Ort (Art, Stand). Im Auto nur Läden an der eigenen Straße:
    Liegt eine andere Straße fürs Auto ≥ 8 m näher am Laden (Rückseite,
    Parallelstraße), wird nicht gefragt.
  - **Meldungen auf der Route** („Immer noch Stau?“, „Immer noch
    gesperrt?“, „Baustelle noch da?“ – Autobahn-Verkehrslage und geteilte
    Meldungen, `js/app/report.js`) kommen immer sofort als Pille
    (`urgent`), auch kurz nach einer anderen, die sie wegschiebt; ✕ heißt
    „nicht mehr da“, die Antwort geht an die Meldung.
  - Die Abfrage der Kartenkacheln für „Neuer Weg?“ (lokal, kein Netz) läuft
    höchstens alle 5 s bzw. 25 m.
  Je Fortbewegung abschaltbar (Einstellungen → Unterwegs: Zu Fuß, Rad,
  Auto); dann kommen „Neuer Weg?“ und „Gesperrt?“ gleich in die Liste.
- Hochladen mit OSM-Konto direkt in die Karte, sonst anonym als Hinweis.
  Das OSM-Konto ist zugleich das WMap-Konto (Abschnitt 18).
  Die Anmeldung braucht eine **OAuth-Client-ID** in `OSM_AUTH` in
  `js/core/config.js` und dieselbe in `OSM_CLIENT_ID` in `bEnd/config.php`
  (Einstellungen → Für Entwickler kann sie im Browser überschreiben – dann
  nur Karte bearbeiten, kein WMap-Konto). Einmal anlegen: openstreetmap.org
  → Mein Konto → OAuth 2 Anwendungen → „Neue Anwendung“, Weiterleitungs-URL
  `https://app.wuefl.de/wmap/oauth.html`, **nicht vertraulich** (PKCE – ohne
  diesen Haken will OSM ein Client-Geheimnis, das eine App nicht geheim
  halten kann), Rechte „Benutzereinstellungen lesen“, „Karte bearbeiten“,
  „Notizen bearbeiten“, „Melde dich mit OpenStreetMap an“ (`openid`).
  Die Client-ID ist nicht geheim und steht im Repository; ein
  Client-Geheimnis gehört nirgends hin.
  Alle WMaps (Browser, App, lokal) nutzen diese eine Weiterleitung:
  `oauth.html` reicht den Code an die WMap weiter, von der die Anmeldung
  kam (steht im `state`). In der App läuft die Anmeldung im selben Fenster
  statt im Popup; danach geht es zurück auf die Seite, von der sie kam
  (`osm/login-return.js`, geladen von `theme.js`, Ereignis `wmap:login`).
- Die Aufzeichnung dafür bleibt 14 Tage auf dem Gerät, abschaltbar.
- **Gezählt** (`osm/stats.js`): jeder hochgeladene Beitrag – Ja/Nein-Frage,
  Ort bearbeitet, Ort neu; direkt in die Karte oder als Hinweis. Auf dem Gerät
  (Einstellungen → Mitmachen: „Du hast über WMap …“) und anonym auf dem Server.
- **Orte bearbeiten und eintragen** (osm/edit.js): in der Ortskarte
  **Bearbeiten**; neben jedem Feld steht klein der OSM-Schlüssel. Der Dialog
  von oben nach unten:
  1. **Name**.
  2. **Angaben** – je Art dieselben Felder wie in den Kacheln der Ortskarte
     (`SCHEMA` in ui/poi-info.js, `editFields()`), auch die „unbekannten“:
     Zahl (Stellplätze, Ladepunkte, Höhe …), Auswahl (Gebühr, Belag, Zugang,
     Art …), Häkchen (Kraftstoffe `fuel:…`, Bezahlung `payment:…` – abhaken
     entfernt ein „yes“), an Ladesäulen je Stecker Anzahl und Leistung
     (`socket:type2`, `socket:type2:output` …), Öffnungszeiten.
  3. **Grundlegendes**, soweit nicht schon bei den Angaben: Beschreibung
     (`description`, kurz und sachlich), Öffnungszeiten, Telefon, Website.
     Telefon und Website ändern den Tag, den es schon gibt (`contact:phone`,
     `contact:website`), statt einen zweiten anzulegen.
  4. **Ausgefülltes** aus dem Rest – Adresse, Programm (`website:events`, wie
     WMap es für Veranstaltungen nutzt), Bild, Merkmale mit Wert.
  5. **Weiteres** (zugeklappt): dieselben Felder, solange sie leer sind, und
     am Ende immer **Alle Tags**.

  Die Kacheln der Ortskarte selbst öffnen nichts – bearbeitet wird nur über
  den Knopf. Bild: ein Link zu einem freien Foto (`image`); ein Link auf
  Wikimedia Commons wird zu `wikimedia_commons=File:…`.
  **Merkmale:** Lieferdienst, Zum Mitnehmen, Bio, Vegan, Vegetarisch, Draußen
  sitzen, WLAN, Drive-in, Rollstuhl – je Ja/Nur/Nein (was schon bei den
  Angaben steht, nicht noch einmal). Die Ortskarte zeigt sie wie bei Google
  unter dem Namen („Bäckerei · Lieferdienst · Bio“), darunter die
  Beschreibung (ui/poi-info.js `TRAITS`).
  **Alle Tags:** die Rohdaten, eine Zeile `Schlüssel=Wert` – ändern,
  ergänzen, Zeile löschen = Tag entfernen; was man oben in den Feldern
  ändert, läuft dort gleich mit und gilt vorrangig.
  **Eintragen:** Art (mit Suche), Marke, Name, die Angaben der gewählten Art
  (passen sich beim Wechsel an), Beschreibung, Öffnungszeiten, Telefon,
  Website, Adresse; unter „Weiteres“ Programm, Bild, Merkmale und „Weitere
  Tags“, die zu den Angaben dazukommen.
  Die **Öffnungszeiten** als aufklappbarer Block (osm/hours-editor.js):
  Montag bis Sonntag und Feiertage untereinander, rechts die Zeiten (mehrere
  je Tag, schmale Felder fürs Handy), „+ Zeit“, bei Feiertagen „wie
  Sonntag“; unten „Montag für Di–Fr“, „24/7 geöffnet“, „Dauerhaft
  geschlossen“ (geht immer als Hinweis) und „Als Text“ – zurück aus dem Text
  wird gelesen, was dasteht, nie Platzhalterzeiten. Darunter **einzelne Feiertage und
  besondere Tage**: jeder Feiertag der nächsten zwölf Monate mit Name und Datum, dazu eigene Tage oder Zeiträume (Urlaub, kurzfristige
  Änderung) – jedes Jahr (`Dec 24 …`, `easter +1 day …`) oder nur dieses Mal (`2026 Dec 30 …`); vergangene einmalige fallen beim Ändern
  weg. Der Ort zeigt solche Tage mit Datum, Zeit und Name bis zwei Monate voraus. Verschachteltes
  (Monate, Schulferien) bleibt als Text, Unverändertes bleibt genau so
  stehen.
  Lange drücken → **Hier eintragen** legt einen Ort an: Art aus einer
  gruppierten Auswahl mit Suche (Einkaufen – Supermarkt, Bäckerei,
  Getränkemarkt, Drogerie … –, Essen & Trinken, Dienstleistung, Kultur &
  Freizeit; wuefl-libs selectpicker), bei Läden und Ketten die **Marke**
  (`brand`) mit Vorschlägen passend zur Art (EDEKA, REWE … bzw. Getränke
  Hoffmann, trinkgut …), Name, Öffnungszeiten, Kontakt, Adresse aus der
  Rückwärtssuche. Mit OSM-Konto geht es direkt in die Karte (ein Changeset,
  Konflikte werden erkannt). Ohne Konto erklärt ein Dialog, wozu es gebraucht
  wird: **Konto verbinden** führt zu Einstellungen → Konto
  (`settings.html#osm`), **Als Hinweis senden** schickt es anonym als Hinweis.
- **Meldungen unterwegs** (Stau, Unfall, Baustelle) mit kurzer Rückfrage für
  andere als Pille („Immer noch Stau?“, siehe Fragen unterwegs). Autobahn-Verkehrslage aus den offenen
  Daten der Autobahn GmbH.

## 18. WMap-Konto (OpenStreetMap) und Server

- Nur nötig zum **Eintragen in OSM, Veröffentlichen, Bewerten und für
  Plugins**. Das Konto ist das **OpenStreetMap-Konto** – bei WMap gibt es
  kein Passwort. Eine Anmeldung gilt für beides (Karte bearbeiten und
  WMap-Konto), Abmelden ebenso (`services/konto.js`).
- Ablauf: Anmelden bei OSM mit Recht `openid` → OSM schickt mit dem
  Zugangstoken ein **id_token** → `auth/osm` auf dem WMap-Server prüft es
  (`bEnd/osm_login.php`: Signatur RS256 mit den öffentlichen Schlüsseln von
  OSM, zwischengespeichert in `bEnd/data/osm-jwks.json`; Aussteller
  `https://www.openstreetmap.org`; `aud` = `OSM_CLIENT_ID`; Ablauf) → Konto
  zur OSM-Nutzernummer (`Users.osm_id`) anlegen oder wiederfinden, Name wie
  bei OSM → eigenes WMap-Token (180 Tage). Mit dem OSM-Testserver gibt es
  kein WMap-Konto.
- **Konten aus der Passkey-Zeit:** Wer noch damit angemeldet ist, bekommt
  sein Konto bei der ersten OSM-Anmeldung übernommen (mit Touren, Plugins,
  Bewertungen). Nicht mehr angemeldete Passkey-Konten bleiben in der
  Datenbank, sind aber nicht mehr erreichbar (Tabellen `Credentials`,
  `Challenges` und Spalte `handle` nur noch in alten Datenbanken).
- Server: `bEnd/api.php` (PHP, SQLite in `bEnd/data/`, von außen gesperrt).
- **Statistik** (Tabelle `Statistics`, `bEnd/api_stats.php`): eine Zeile je
  Ereignis mit Zeit (UTC), `event`, `frage` (1 = Ja/Nein-Frage, 0 = bewusst
  bearbeitet/eingetragen) und `detail` – ohne Konto, Gerät, Ort oder IP.
  Ereignisse: `osm` (von der App gemeldet, z. B. „frage karte“, „neu hinweis“),
  `konto_neu`, `konto_geloescht`, `tour_neu`, `plugin_neu`, `bewertung`
  (trägt der Server selbst ein). `stats/summary` liefert Summen und Monate.
  Wer die Luftbilder liefert, zählt die App als `src:aerial:<dienst>`, `srcfail:…` und `srcms:…` (Kacheln, nicht Aufrufe;
  `mapterhorn` oder das Land wie `de_by`, `fr`).
- **Veröffentlichen ist sofort öffentlich**, wie bei Komoot. Privat heißt:
  nur für dich, aber auf allen deinen Geräten. Löschen kann jeder nur Eigenes.
- **Erweiterungen verwalten** (Betreiber): `bEnd/stats.php`, Abschnitt „Erweiterungen“. Sperren (`status = 'blocked'`)
  nimmt eine aus dem Katalog; für den Ersteller ist sie dann privat und lässt sich nicht wieder veröffentlichen. Löschen
  entfernt sie ganz. Wer sie schon hinzugefügt hat, behält sie auf dem Gerät.
- **Prüfwerte aus Adressen** (`day_salt()`, `sender_today()` in `api_stats.php`): Zufallswert des Tages, beides beim ersten Aufruf am
  nächsten Tag (UTC) gelöscht. Beim Teilen gilt damit höchstens 40 Links je Anschluss und Tag.
- **Geräte ohne Nutzungsstatistik:** `appdata/messages.php` zählt verschiedene Geräte je Tag (`hit:device`, `count_device()`):
  Prüfwert aus Adresse und Browserkennung mit Zufallswert des Tages, am nächsten Tag gelöscht. `stats.php` rechnet daraus
  „Alle Nutzer, geschätzt“ hoch. Muss in der Datenschutzerklärung stehen.
- **Zugang für Betreiber** (`bEnd/admin.php`, für `stats.php` und `karten.php`): Anmeldung mit OpenStreetMap, erlaubt sind die
  Nutzernummern unter `'admins' => [123456, 234567]` in `bEnd/keys.php`. Wer noch nicht darin steht, sieht nach der Anmeldung
  seine Nummer. Gilt 12 Stunden; aus der Liste genommen heißt sofort gesperrt. Ohne `admins` gilt der Schlüssel im Link (`?key=…`).
- **Konto löschen:** `deleteKonto.html` (auch ohne App erreichbar, für den
  Play Store: `https://app.wuefl.de/wmap/deleteKonto.html`; Knopf in den
  Einstellungen). Nicht angemeldet: erst mit OSM anmelden, dann löschen
  (`auth/delete`). Gelöscht werden in einem Rutsch Name, OSM-Nutzernummer,
  Sitzungen, alle Touren (samt Bewertungen anderer dazu), alle Plugins und
  die eigenen Bewertungen; das OSM-Konto selbst bleibt. Anmelden geht nicht:
  per E-Mail an contact@wuefl.de.

## 19. Einstellungen

`settings.html` – eigene Seite ohne Karte (Menü der Karte → Einstellungen,
Kachel in der Übersicht).
Was die Karte betrifft (Datensparmodus), gilt beim nächsten Öffnen der Karte.

- **Darstellung:** hell oder dunkel – wie das System (Standard), Hell, Dunkel;
  im Browser am Rechner „Karten-Links (geo:) mit WMap öffnen“, in der
  Android-App „Berechtigungen“. Am Handy stehen Auswahlfelder unter
  ihrer Beschriftung, lange Knopftexte brechen um.
- **Unterwegs:** Karte für die Navigation offline speichern, Zoom in der
  Navigation (Automatisch/Näher/Mehr Überblick), 3D in der Navigation,
  **Kurze Fragen unterwegs** je Fortbewegung (Zu Fuß, Rad, Auto – siehe
  [17](#17-mitmachen-bei-openstreetmap-meldungen)), Datensparmodus, Stimme,
  Spritpreise, Offline-Karten (Gebiete-Editor).
- **Konto** (`#osm`): Anmelden mit OpenStreetMap (zugleich WMap-Konto), wer
  angemeldet ist, Abmelden, „Konto löschen“ (→ `deleteKonto.html`), für
  Entwickler Server und Client-ID.
- **Mitmachen:** Weg aufzeichnen und danach fragen, Aufzeichnung löschen,
  ohne Konto als Hinweis senden, eigene Beiträge.
- **Daten:** Jede Navigation merken (Standard: aus – geplante Touren und
  „Aufzeichnen“ werden immer gespeichert), **Aufgezeichnete Touren auf der
  Karte** (alle · dieses Jahr · letzte 365 Tage · letzte 30 Tage, siehe
  [10](#10-meine-touren-geplant-aufgezeichnet-bus--bahn-orte)), Sicherung &
  Synchronisation, aufgezeichnete Wege, Suchverlauf löschen.

## 20. Offline und Datenverbrauch

- Es gibt **einen Service Worker, `sw-app.js`** (als Modul, mit dem Abgleich aus
  Abschnitt 15). Er hält **genau eine Version** der App bereit – **erst
  Speicher, sonst Netz**, auch mit Netz. Jede Fassung hat ihren Cache
  `wmap-app-<Version>-<Hashwert>`; angemeldet wird er beim ersten Besuch erst,
  wenn die Seite steht. Nur `appdata/messages.json` kommt immer erst aus dem
  Netz (sie sagt, ob es Neues gibt), `bEnd/` nur aus dem Netz.
- **So kommt ein Update** (alles in `sw-app.js`, ohne neuen Service Worker):
  1. `appdata/sw-files.json` (von `appdata/version.py`) nennt **Version und
     Hashwert** (`build`) der neuesten Fassung und je Datei einen Prüfwert –
     alles, was die Seiten über `import`, `@import`, `url()`, `src`/`href`
     erreichen, aus wuefl-libs nur das Genutzte.
  2. Beim Öffnen einer Seite (höchstens einmal je Minute) und bei
     „Aktualisieren“ holt der Service Worker die Liste. Hashwert wie der der
     laufenden Fassung: fertig.
  3. Sonst füllt er im Hintergrund einen neuen Speicher, sechs Dateien
     zugleich. Was gleich blieb, kommt aus dem alten – geladen wird nur, was
     sich geändert hat.
  4. Jede Datei muss zu ihrem Prüfwert passen. Passt eine nicht (der Upload
     läuft noch), wird das Neue verworfen, die alte Fassung bleibt.
  5. Passt alles, liegt die neue bereit. „Aktualisieren“ schaltet um und lädt
     die Seite neu; sonst gilt sie ab dem nächsten Start, wenn vorher alle
     WMap-Tabs zu waren. Bei gleicher Nummer und neuem Hashwert fragt niemand:
     Sie wird beim Öffnen genommen, solange man noch nichts angefasst hat.

  Was läuft und was bereitliegt, steht im Cache `wmap-state`.
- **`sw-app.js` selbst** vergleicht und tauscht der Browser, das lässt sich
  nicht abstellen. Dazu gehört auch, was er einbindet. Darum schreibt
  `appdata/version.py` darüber eine Prüfsumme hinein (`// Stand: …`): Ist nur
  eine eingebundene Datei neu, startet Chromium den neuen Service Worker sonst
  nicht („ServiceWorker cannot be started“ – daran scheiterte das Update von
  3.1.1 auf die erste 3.2.0). Ein normales Update hängt daran nicht.
- **`sw.js` ist nur noch zum Abmelden da und muss auf dem Server bleiben:**
  Browser ohne Service Worker als Modul (Firefox vor 147) hatten bis 3.2.0
  diese Datei. Sie räumt dort die alte Fassung weg; WMap läuft in ihnen
  danach nur noch mit Netz.
- **Updates** (`js/ui/news.js`, nur mit Netz): Ist im `changelog` eine
  neuere Version, fragt ein Popup „Aktualisieren“ oder „Später“ (dann erst beim
  nächsten Start wieder). Nach „Aktualisieren“ gehen die Knöpfe weg, es zeigt
  Ladebalken und Prozent (der Service Worker meldet „update-progress“; lädt er
  schon im Hintergrund, steht der Balken gleich dort), danach lädt die Seite
  neu und zeigt, was neu ist: alle Versionen seit der zuletzt gesehenen. Im Hinweis selbst stehen nur die drei
  wichtigsten Überschriften (reihum aus jeder Version die oberste) und „und n weitere“ zum Aufklappen für die übrigen
  Neuerungen und Fixes, vom Server geholt, in der Sprache der App.
  Gefragt wird je Seite nur einmal, auch wenn Karte, Leiste und Menü zugleich nachsehen. Ausgelassene
  Versionen werden übersprungen. Während Navigation oder Aufzeichnung fragt es
  nicht; scheitert das Laden, bleibt alles, wie es ist, und die Knöpfe kommen
  wieder. Von selbst neu lädt die Seite nur bei einer neuen Fassung derselben
  Nummer. Auch unterwegs
bei `minVersion` bzw. `minAppVersion`, siehe `messages.json` unten.
- Auf **localhost** arbeitet der Service Worker wie früher erst mit Netz –
  Änderungen sind beim Entwickeln sofort zu sehen. Cache first ausprobieren:
  über `127.0.0.1` statt `localhost` öffnen (so auch `test/update.py`).
- Kacheln, Schriften und Symbole angesehener Gegenden bleiben im Cache
  `wmap-tiles-v1` (bis 8000 Kacheln, älteste zuerst raus). Geholt werden
  Kacheln mit `cache: 'no-store'`: am HTTP-Cache des Browsers vorbei, sonst
  lagen sie ein zweites Mal auf dem Gerät (Desktop-App: 263 MB zusätzlich).
- Vor der Navigation werden alle Kacheln entlang der Route geladen –
  jede Navigation in einen eigenen Cache `wmap-nav-<Zeit>`. Nach **10 Tagen**
  wird er gelöscht; reicht der Platz vorher nicht, weicht zuerst die
  **älteste** Navigation. Schon vorhandene Kacheln werden übernommen statt
  neu geladen. Höhendaten nicht – ohne Netz bleibt die Karte darum flach.
  Ohne Service Worker (App mit eingepackter Oberfläche – `http://tauri.localhost`
  darf keinen anmelden) lädt die Seite selbst vor, sechs zugleich; die
  Kacheln liegen dann im HTTP-Cache des WebViews (`saveRouteOffline`).
- **Seite „Offline“** (`offline-daten.html`, Kachel in der Übersicht,
  `js/pages/offline-daten.js`): alles, was ohne Netz auf dem Gerät liegt,
  nach Art – je Eintrag **„Nicht mehr offline“**:
  - **Karten-Gebiete** mit Größe, Kacheln und Stand; antippen zeigt das
    Gebiet im Editor (`offline.html?gebiet=ID`), „Neues Gebiet“ und
    „Gebiete bearbeiten“ führen hin. Entfernen fragt nach.
  - **Aufgezeichnete Touren:** ohne Ordner liegen alle ganz auf dem Gerät
    (nur die Zahl); mit Ordner die der letzten Zeit und die als „offline
    verfügbar“ markierten – diese als Liste, antippen öffnet die Tour.
  - **Geplante Touren** – immer ganz in der App, antippen öffnet sie.
  - **Karten der Navigation** mit Datum, Kacheln und Resttagen, einzeln
    oder alle löschen (`navCaches`, `clearNavCaches` in
    `js/data/offline.js`, auch für die Übersicht).
  Unten steht der belegte Speicher. Offline-Gebiete werden **nicht von
  selbst aktualisiert** – nur mit „Neu laden“ im Editor.
- **Offline-Karten – der Gebiete-Editor** (`offline.html`, von der Seite
  „Offline“ und aus den Einstellungen): Gebiete als Rechteck (zwei Ecken ziehen) oder freie Form
  (Punkte tippen) aufs Gerät laden. Vorher steht die Größe da – geschätzt
  aus einer Stichprobe echter Kacheln, in der Stadt sind sie viel größer als
  auf dem Land. Detail „Alles“ (bis Zoom 14) oder „Übersicht“ (bis 11), auf
  Wunsch das Gelände bis Zoom 13 für Schummerung und 3D. Eine Obergrenze gibt es
  nicht; reicht der freie Speicher nicht, steht es bei der Größe. Jedes Gebiet hat einen eigenen Cache
  `wmap-area-<id>-<Zeit>` und bleibt, bis man es löscht. In der Liste:
  hinzoomen, **Neu laden** (in einen neuen Cache, der alte bleibt bis zum
  Ende nutzbar), **Weiter laden** nach Abbruch, umbenennen, löschen. Die
  Kacheln von OpenFreeMap liegen dort ohne Version im Pfad – OpenFreeMap
  baut die Karte wöchentlich neu, das Gebiet passt trotzdem
  (`sw-app.js`, `js/data/offline-areas.js`).
- **Gespeichertes zuerst:** Kartenstil und TileJSON kommen aus dem Speicher und werden im Hintergrund erneuert
  (`savedFirst`). Angesehene Kacheln gelten auch unter den letzten fünf Ständen der Karte weiter (`planetVersions`); bei
  gutem Netz kommt der heutige Stand fürs nächste Mal nach. Dieselbe Kachel ist nur einmal unterwegs, auch wenn MapLibre
  sie ab Zoom 15 mehrfach anfragt.
- **Amtliche Gebäude in Deutschland** (`js/map/official.js`, gezeichnet in `js/map/buildings.js`): ab Zoom 16 und im
  Umsehen Häuser mit Dachform und Höhe aus basemap.de 3D (LoD2), im Umkreis von 300 m, höchstens zwei Kacheln gleichzeitig.
  Eine Kachel (1 km im Kartenmaß, in Göttingen gut 600 m) hat in der Stadt 1,5 bis 3 MB: nur bei gutem Netz, ohne Datensparen, mobil nur,
  wer 3D dort erlaubt hat. Häuser der Karte fallen weg, wo amtlich ein Dach steht; neuere bleiben. Bis alles gebaut ist,
  stehen die alten. **Lizenz:** Es gilt die Beta-Lizenz (basemap.de, Stand 12/2026): Einbinden in öffentliche Anwendungen
  „zu Testzwecken“, Speichern nur zur Laufzeit – darum `no-store` und nichts offline. Abschalten: `officialOn` in
  `js/core/config.js`.
- **Gezeichnete Fassaden** (nur Umsehen, `facade` im Shader von `buildings.js`): Fenster, Türen und Schaufenster entstehen
  auf der Grafikkarte aus Fensterachsen und Stockwerken je Wand. Sie sind erfunden, das steht im Bild immer dabei
  (`street.drawn`).
- **Boden im Umsehen** (`js/map/street-look.js`): Straßen, Wege und Gehwege sind eigene Ebenen mit fester Breite in Metern
  (`ROADS`). Eine Breite nach `class` in einer Ebene rechnet MapLibre je Kachel für deren Zoomstufe – auf Augenhöhe wäre die
  Straße damit vor den Füßen zu breit und hinten zu schmal. Rund um Häuser liegt Pflaster (`sv-apron`).
- **Höhen der eigenen Häuser** (`unitAt` in `buildings.js`): Meter in Mercator gelten nur für ihre Breite, darum je Haus gerechnet.
- **Schlechtes Netz** (`js/sw/tile-queue.js`, `js/map/slow-net.js`): Bei gutem Netz lädt alles gleichzeitig. Kommen die
  Kartenkacheln langsamer als 190 kB/s (gut wieder ab 320), geht es der Reihe nach: eine grobe Kachel (Zoom 12) über den
  ganzen Ausschnitt, dann die feinen, dann die Höhen, zuletzt das Vorladen einer Strecke. Solange bleibt die Karte flach:
  keine 3D-Häuser, kein Neigen von selbst; in der Navigation bleibt es, wie es war. Häuser machen nur etwa ein Fünftel
  einer Kachel aus und lassen sich nicht weglassen – eine Kachel mit Höhen ist dagegen ein Mehrfaches der Karte.
- Suche, Routing und Overpass gehen nur mit Netz.

## 21. Was wo gespeichert wird

| Was | Wo | Verlässt das Gerät? |
|---|---|---|
| Aufgezeichnete Wege | IndexedDB `wmap` / tracks – mit verbundenem Ordner von älteren nur die Karteikarte, der Rest in der GPX-Datei | nur per Ordner, GPX, Sicherung |
| Für Android Auto: geplante Touren, Lesezeichen, letzte Ziele, ein paar Einstellungen, „Karte im Auto läuft“ | Android SharedPreferences `wmap_shared` (nur in der Android-App) | nein |
| Android Auto: letzter Standort für den nächsten Start | localStorage `wmap.carPos` | nein |
| Geplante Touren | localStorage `wmap.tours` | nur per Ordner, GPX, Link, Veröffentlichen |
| Eigene Ebenen, Plugins, Zugangsdaten | IndexedDB / layers | nur „Als Plugin“ |
| Verbundener Ordner | IndexedDB / kv | nein |
| Zugang zur Cloud (Adresse, Nutzername, Passwort) | IndexedDB / kv | bei jedem Abgleich über den WMap-Server zur Cloud, dort nicht gespeichert |
| Funktionen samt Code, was sie sich merken | IndexedDB / kv „extensions“, „extdata:…“ | nein (der Code kommt vom Anbieter) |
| Gemerkte Verbindungen, Zuhause/Arbeit, Lesezeichen mit Listen | localStorage `wmap.saved` | nur per Ordner (`Bus & Bahn/`, `Lesezeichen.json`) oder geteilte Liste |
| Einstellungen (Auswahl) | localStorage `wmap.*` | nur per Ordner (`settings.json`) |
| Offline-Gebiete | localStorage `wmap.areas`, Kacheln im Cache `wmap-area-…` | nein |
| Verlauf, Einstellungen, Ansicht | localStorage `wmap.*` | nein |
| Veröffentlichte Touren, Bewertungen, Plugins | Server (SQLite) | ja, gewollt |

## 22. Aufruf per Link

| Link | Wirkung |
|---|---|
| `?view=lon,lat,zoom,neigung,richtung` | Kamera |
| `?q=Parkplatz` | Suche |
| `?from=Göttingen&to=Kassel&profile=bike` | Route (auch `lon,lat`) |
| `?reach=lon,lat` | Erreichbarkeit |
| `?action=route\|record\|fly\|street\|reach\|survey` | Ansicht öffnen |
| `?street=lon,lat,richtung,blick` | geteilte Street-View-Ansicht |
| `?ort=…`, `?route=…`, `?anfrage=…` | Geteiltes |
| `?geo=geo:51.53,9.93?q=…` | Karten-Link einer anderen App (`geo:`) – Punkt, Punkt mit Namen oder Suche. In der App: `open_link` (läuft schon) bzw. beim Start `pending_link` – die Seite holt den Link selbst ab (`js/core/theme.js`), am Handy kommt das Umschalten beim Start sonst nicht an |
| `?sim`, `?tempo=4` | Navigation simulieren – auch am Handy im Browser oder in der App (Link `https://app.wuefl.de/wmap/index.html?from=…&to=…&profile=car&sim` öffnen); `sim=verfahren`, `sim=rauschen` |
| `?car`, `&at=lon,lat` | Karte für den Autobildschirm (Android Auto, siehe [23](#23-android-auto)); `at`: dort beginnen |
| `?tour=ID&start`, `?track=ID&start` | geplante bzw. aufgezeichnete Tour navigieren |
| `wege.html?tab=geplant`, `?tour=ID`, `?id=ID`, `#weg=…` | Meine Touren; `#weg=` ist eine geteilte Aufzeichnung |
| `entdecken.html#wege\|andere`, `?view=lon,lat,zoom` | Entdecken |
| `offline-daten.html` | Seite „Offline“: alles, was ohne Netz auf dem Gerät liegt |
| `offline.html?neu`, `?gebiet=ID` | Gebiete-Editor: gleich ein neues Gebiet wählen bzw. auf ein Gebiet zoomen |
| `sync.html`, `import.html` | Sicherung & Synchronisation; GPX öffnen |
| `plugins.html?f=layer\|extension\|own\|active`, `?id=…` | Erweiterungen |
| `karte.html?neu`, `?id=…`, `#k=…`, `?von=…`, `&nur=karte` | Eigene Karte |
| `index.html?ort=…&einbetten`, `einbinden.html` | WMap auf fremden Webseiten |

**Shortcuts** (lange aufs App-Symbol – installierte Web-App, Android, Linux):
Route planen, Aufzeichnen, Meine Touren (`shortcuts` in
`appdata/manifest.json`; für die Apps siehe `src-tauri/README.md`).

## 23. Android Auto

Mit dem Handy am Auto erscheint WMap in Android Auto als Navigations-App.
Das Auto zeigt dabei nur Googles Vorlagen – eigene Oberflächen lässt
Android Auto nicht zu (Ablenkung). WMap malt einzig die Karte selbst:

**Kombiinstrument und Head-up-Display:** Jeder Abbiegehinweis geht auch als Daten ans Auto
(`NavigationManager.updateTrip` in `tools/android/car/WMapCarService.kt`: nächster Schritt mit Entfernung, Ziel
mit Reststrecke und Ankunft) – Autos, die das anzeigen, zeigen ihn hinter dem Lenkrad.
**Simulierte Fahrt:** Schaltet das Auto sie ein (`onAutoDriveEnabled`, Googles Prüfung von Navigations-Apps),
lädt sich die Karte mit `?sim` neu und fährt jede Route von selbst ab (`autoDrive` in `js/car/car.js`) – ohne
Aufzeichnung.

**Ans Auto senden** (Android-App ab 2.2.0, nur solange das Handy mit Android Auto verbunden ist –
`js/data/car-link.js`, `tools/android/car/CarLink.kt`):
- **Ort:** in der Ortsansicht der Knopf „Ans Auto“ – im Auto öffnet sich die Routenübersicht dorthin, mit dem
  Parkplatz davor als Ziel (bei Geschäften …) und „Los“.
- **Route:** in der Routenplanung „Ans Auto“ neben „Starten“, gleich groß (nur bei Auto-Profilen) – dieselben Punkte,
  gewählt ist im Auto die Alternative, die der am Handy gewählten am nächsten kommt (Länge und Fahrzeit;
  gerechnet wird im Auto neu, ab dessen Standort, wenn die Route bei „Mein Standort“ begann).
- **Tour:** in „Meine Touren“ der fünfte Knopf „Ans Auto“ unten in der Übersicht einer Tour. Fürs Auto geplant: die ganze Tour,
  im Auto wie aus „Meine Touren“ dort. Sonst (Wandern, Rad): ihr Startpunkt – das Auto fährt dorthin.
- Läuft WMap im Auto schon, übernimmt es sofort; sonst wartet das Gesendete bis zu 15 Minuten, bis WMap im Auto
  geöffnet wird. Im Auto: `shared` in `js/car/car.js`.

**Geplante Tour verlassen:** Wer bei der Navigation einer geplanten Tour von der Strecke abkommt, wird so schnell
wie möglich auf sie zurückgeführt – die Neuberechnung geht über einen Punkt der geplanten Strecke ein Stück
voraus (300 m bis 2 km, je weiter weg, desto weiter vorn; `#rejoin` in `js/nav/navigation.js`, Durchfahrtspunkt
ohne Halt und ohne Ansage), ab dort wieder wie geplant. Andere Navigationen rechnen wie bisher den schnellsten
Weg zum Ziel. Gilt am Handy und im Auto; nach einem Neustart der App mitten in der Navigation nicht mehr.

- **Start am Standort:** Die Karte beginnt gleich dort, wo das Auto steht,
  geneigt – nicht beim Globus oder beim letzten Ausschnitt der App. Android
  gibt den letzten bekannten Standort schon mit der Adresse mit
  (`?car&at=lon,lat`, `CarWeb.startAt`), sonst gilt der zuletzt im Auto
  gemerkte (`wmap.carPos`, alle 15 s aus `js/car/drive.js`).
- **Startseite:** links eine feste Such-„Leiste“ – **Suchen** und daneben das
  Routen-Symbol (Ziel wählen, ein Tipp plant gleich die Route). Sie bleibt
  stehen; die Leisten des Autos blendet Android Auto nach ein paar Sekunden
  aus. Rechts von oben: Übersicht (nur mit Route), +, −, Standort.
- **Suchen:** oben das Suchfeld, rechts der Umschalter **Meine Touren** /
  **Orte** (Reiter erlaubt Android Auto nur auf der Startseite). Orte leer:
  **In der Nähe** (Parkplatz und Tanken als Knöpfe, antippen: alle
  Kategorien als Raster mit großen Symbolen), darunter **Lesezeichen**
  (Zuhause und Arbeit als Knöpfe, antippen: alle gemerkten Orte als Raster
  aus Kacheln mit Entfernung – `bookmarks` in `js/car/car.js`,
  `BookmarksScreen`; die Zeile steht auch ohne Gemerktes da), dann die
  ersten drei Lesezeichen und die letzten Ziele. Die Schlüssel der Zeilen enthalten Lage und Name,
  sie gelten auch nach einem Neuladen der Seite. Kachel, Knopf und letztes
  Ziel führen gleich zur Routenwahl. Mit Text findet die Suche gemerkte
  Orte weiter in der Liste.
  **Meine Touren:** nur die **fürs Auto geplanten** Touren (Planer →
  Unterwegs als „Auto“; Wander- und Radtouren fehlen, ohne
  solche steht „Keine Touren fürs Auto geplant“), das Suchfeld filtert.
- **In der Nähe:** Eine Kategorie zeigt ihre Treffer als Liste neben der
  Karte, die Karte zoomt dafür auf die nächsten acht heraus (`fitHits`).
  Jeder Treffer trägt eine **Nummer in Klammern hinter dem Namen**
  („Parkplatz, (3)“ – mit Komma, sie gehört nicht zum Namen) und steht mit derselben Nummer und dem Symbol der Kategorie auf der Karte (`showNumbers` – statt der
  Symbole, die nicht sagen, welcher es ist). Ein Treffer der Liste führt
  direkt zur Routenwahl, ohne die Ortskarte dazwischen; ein Tipp auf den
  nummerierten Punkt öffnet den Ort.
- **Entfernungen in den Listen** (Suche, letzte Ziele, Lesezeichen, „In der
  Nähe“): bei den **ersten drei** die Strecke auf der Straße – dieselbe
  Zahl wie danach in der Route –, bei den übrigen **„≈“ und die
  Luftlinie**. So fragt nicht jede Zeile den Routenserver
  (`roadDistances` in `js/services/routing.js`: nahe Ziele in einer
  Sammelabfrage `sources_to_targets`, ferne einzeln als Route ohne
  Wegbeschreibung; gemerkt je Start und Ziel). Dasselbe gilt für die
  Vorschläge der Suche in der App.
- **Immer mit dem Auto:** Im Auto wird jede Route mit dem Profil Auto
  gerechnet – auch wenn am Handy zuletzt Rad oder zu Fuß gewählt war; die
  Wahl am Handy bleibt davon unberührt (`setProfile` in
  `js/app/route-plan.js`).
- **Standort-Knopf wie in der Navigation am Handy:** ◎, solange die Karte
  nicht folgt, sonst Pfeil (geneigt) bzw. Kompass (flach); antippen holt
  zurück bzw. wechselt geneigt ↔ flach (Neigen mit zwei Fingern reicht das
  Auto nicht an Apps weiter).
- **Fahren ohne Route wie in der Navigation:** Pfeil statt Punkt, beim
  Fahren (ab ~7 km/h) auf der Straße (nächste Autostraße aus den
  Kartenkacheln, passend zur Fahrtrichtung), die Karte folgt geneigt; immer sichtbar Tempo,
  Tempolimit (aus OpenStreetMap, Felder von 0,05° über Overpass und den Zwischenspeicher, `js/car/speed-limits.js`) und der
  Straßenname (`js/car/drive.js`). Beim Navigieren kommen Tempo und Limit
  von der Navigation.
- **Orte antippen** auf der Karte (Parkplatz, Laden, Treffer) oder aus der
  Suche öffnen: wie der Dialog in der App – Art, Adresse, Öffnungszeiten,
  Merken als Stern oben. Die Route dorthin wird gleich mitgerechnet und
  auf der Karte gezeigt; in der ersten Zeile stehen Dauer und Strecke der
  gewählten, unten **Los** und **Filter**. Eine andere Route wählt man
  durch Antippen in der Karte. Während einer laufenden Navigation bleibt
  es bei „Route“ und „Abbrechen“ (das Ansehen eines Orts soll die Fahrt
  nicht abbrechen). Ein Ziel kommt erst mit „Los“ in die letzten Ziele.
- **✕ oben** (ab dem dritten Bildschirm) führt in einem Schritt zurück zur
  Karte – statt mehrmals „Zurück“.
- **Routenwahl** gebaut wie der Ort: Karte mit Feld daneben, je Route eine
  Zeile mit Dauer und Länge (höchstens vier, immer in derselben
  Reihenfolge): die gewählte mit Pfeil und „Gewählt“, jede andere mit einem
  **Haken-Knopf zum Wählen** – die Zeilen selbst lässt Android Auto in
  diesem Feld nicht antippen. Auch ein **Tipp auf die Route in der Karte**
  wählt sie. Am eigenen Standort steht kein Startpunkt (er verdeckte den
  Pfeil). Darunter groß **Los** und **Filter**. Die Routen füllen die
  freie Fläche neben dem Feld: `fitTo` nimmt der Karte vorher den Rand, den
  sie aus der freien Fahrt noch trägt – MapLibre zählt ihn sonst zum neuen
  dazu, die Route lag dann winzig in der Mitte.
- **Filter:** Autobahnen, Mautstraßen, Fähren vermeiden – dieselben
  Einstellungen wie hinter dem Filter-Knopf der App (`wmap.routePrefs`;
  das Auto liest sie vor jeder Route neu, eine Änderung im Auto gilt auch
  in der App). Zurück in der Routenwahl wird neu gerechnet
  (`RoutePrefsScreen`, `routesAgain`).
- Beim Start der Navigation verschwindet der Pfeil der freien Fahrt sofort
  (nicht erst mit der nächsten Standortmeldung), nach dem Ende steht er
  gleich wieder am letzten Standort (`js/car/drive.js`).
- „Los“ startet die
  Navigation: Pfeil, Entfernung, Straße und Ankunftszeit in der Vorlage des
  Autos, Ansagen über die Lautsprecher des Autos, Ton aus, „In der Nähe“
  unterwegs, Übersicht der ganzen Route; beendet wird mit dem ✕ neben der
  Ankunftszeit (von Android Auto, auch wo Anweisung und Zeit stehen, legt
  das Auto fest).
- **Ziel erreicht:** Die Ankunftskarte bleibt stehen (0 min · 0 m) – an
  ihr hängt das ✕ zum Beenden; nach **30 s** endet die Navigation von
  selbst (`ARRIVED_MS` in `js/car/car.js`).
- **Kurze Fragen zum Mitmachen** (Pillen, „Immer noch Stau?“) kommen als
  Hinweis des Autos – die Pille wie am Handy mit **✕** und „Bestätigen“,
  sonst mit ihren ersten zwei Knöpfen. Hinweise zeigt Android Auto nur
  während der Navigation.
- **Fragen nach der Fahrt** („3 kurze Fragen zu deinem Weg“) kommen im Auto
  nicht – dort lassen sie sich nicht beantworten. Die App bietet sie beim
  nächsten Start an (`wmap.survey.fromCar`, `js/app/mitmachen.js`).
- **Offline-Gebiete** der App nutzt die Karte im Auto mit: In der fertigen
  App laden beide von app.wuefl.de und teilen sich Speicher und Service
  Worker (am Gerät nachgeprüft: eine Kachel aus einem Gebiet der App kommt
  in der Auto-Seite an).
- Ohne Standort-Freigabe fragt das Auto am Handy danach.
- „Navigiere zu …“ aus anderen Apps oder per Sprache (`geo:`) öffnet die
  Routenwahl bzw. die Suche.

**Fahrt-Protokoll (Fehlersuche bei Hängern im Auto):** Einstellungen → „Android Auto: Fahrt protokollieren“
(nur in der Android-App; liegt im gemeinsamen Speicher `wmap_shared`, Schlüssel `carlog`). Ab dem nächsten Start
von WMap im Auto schreibt die App je Fahrt eine Datei – erst nach `Android/data/<Paket>/files/car-log/`, am Ende
der Fahrt (bzw. beim nächsten Start) nach **Download/WMap/**`wmap-auto-<Datum>.log`. Geht auch in der fertigen App
aus dem Play Store – eine Debug-Fassung nimmt Google Play nicht an. Zeilen (`tools/android/car/CarLog.kt`,
`js/car/carlog.js`):

| Zeile | Inhalt |
|---|---|
| `start`, `js anfang` | Gerät, Android, App, Fläche des Autos; wer zeichnet (`grafik` – „SwiftShader“ hieße: ohne Grafikchip), Bildpunkte, Bildrate |
| `fix` | Standort vom Handy: Alter der Messung, Abstand zur vorigen, Genauigkeit, Tempo |
| `js` (je Sekunde) | `b` Kartenbilder · `pause` längste Zeit zwischen zwei Bildern · `lang` lange Aufgaben (Anzahl/Summe/längste) · `takt` größter Verzug eines 100-ms-Takts · `fix`, `weg` (App → Seite), `alter` (GPS-Zeit → Seite) · Messstellen `fahrt`, `strasse`, `hinweis` (Anzahl/Summe/längste) · `nav`, Zoom, Neigung, Kacheln geladen |
| `call` | Anfrage der Vorlagen an die Seite über 300 ms |
| `mainlag` | Haupt-Thread der App hing über 150 ms (er trägt das WebView, die Vorlagen und den Standort) |
| `sys` (alle 10 s), `thermal` | Wärmestufe, Akku-Temperatur, Handy-Bildschirm an?, Zähler (Hinweise, Neuzeichnen) |
| `surface`, `page` | Fläche des Autos kam/ging; Warnungen und Fehler der Seite |

Die Zeilen der Seite kommen nur, wenn die Karte im Auto diesen Stand der Webversion lädt (fertige App:
app.wuefl.de; Debug-Fassung: der Rechner über `adb reverse`, sonst ebenfalls app.wuefl.de).

Technik: Die Vorlagen stehen in `tools/android/car/` (Kotlin, Car App
Library), `tools/android-einbinden.py` setzt sie ins erzeugte Android-Projekt.
Die Karte ist die Webversion mit `?car` (`js/car/car.js`, `js/car/drive.js`, `css/app/car.css`)
in einem eigenen WebView auf der Kartenfläche des Autos (virtuelles Display);
sie beantwortet die Fragen der Vorlagen – Suche, Kategorien, Ort, Routen,
Touren – mit derselben Logik wie die App. Die Debug-Fassung lädt sie vom
Rechner (`adb reverse tcp:8080 tcp:8080`), sonst von app.wuefl.de.

**Dieselben Touren und Lesezeichen wie in der App:** Die fertige App läuft
wie die Karte im Auto von app.wuefl.de – beide WebViews haben dann
denselben Browser-Speicher, es gibt nichts abzugleichen. Anders, wenn die
Adressen verschieden sind: Die Debug-Fassung läuft unter `tauri.localhost`
(die Karte im Auto vom Rechner), ebenso eine App, die ohne Netz bei ihrer
eingepackten Kopie bleibt – „Meine Touren“ war dort im Auto leer. Beide
Seiten gleichen darum über einen gemeinsamen Speicher von Android ab
(SharedPreferences `wmap_shared`, `WMapAndroid.shareGet/shareSet` in
`MainActivity.kt` und `car/CarWeb.kt`, `js/data/car-share.js`): geplante
Touren und ein paar Einstellungen (Routen-Vorlieben, Stimme, Spritpreise)
von der App ins Auto, Lesezeichen und letzte Ziele in beide Richtungen (je
Eintrag das Neuere, Gelöschtes bleibt gelöscht). Jede Seite legt ihre
Adresse dazu; übernommen wird nur von einer anderen Adresse – bei
gemeinsamem Speicher fasst das Auto nichts an. Die App legt beim Start und
nach jeder Änderung ab, das Auto liest beim Start und bevor es Touren oder
Ziele auflistet. Die App muss dafür einmal geöffnet gewesen sein.

**Rechenzeit und Wärme** (`js/core/fps.js`): Die Karte im Auto und die App
sind zwei WebViews derselben App – sie teilen sich einen Rechen-Thread. Am
Pixel 9 gemessen zeichnete die Auto-Seite bei freier Fahrt gut 40
Kartenbilder je Sekunde zu je 15–19 ms (64–80 % der Rechenzeit); navigierte
die App dazu, fiel jede auf rund 20 Bilder, das Handy wurde heiß und
drosselte – die Karte hing dann hunderte Meter hinter dem Standort her und
reagierte erst nach Sekunden. Darum:

- Im Auto höchstens **20 Bilder je Sekunde** (30, solange ein Finger die
  Karte verschiebt) – gemessen danach 18 Bilder, 30 % der Rechenzeit.
- Die **App zeichnet nur noch 10 Bilder je Sekunde**, solange die Karte im
  Auto läuft: Das Auto meldet sich alle 5 s im gemeinsamen Speicher
  (`carAlive`, `js/data/car-share.js`); bleibt die Meldung 15 s aus, gilt
  die App wieder allein.
- **Nur die neueste Standortmeldung zählt** (`__carFix` in `index.html`):
  Kommt die Seite einmal nicht nach, staut sich nichts auf. Wischen und
  Zoomen werden je Bild zu einem Schritt zusammengefasst.

**Höchstens fünf Bildschirme hintereinander:** Android Auto zählt mit, wie
viele Vorlagen eine App nacheinander zeigt („Task step … of 5“ im Protokoll
des Autos); der sechste bleibt leer. Die Navigation setzt den Zähler zurück,
„Zurück“ senkt ihn, ein Neuzeichnen derselben Vorlage zählt nicht. Darum
sind die Wege kurz gehalten: Das Raster „In der Nähe“ **ersetzt** die Suche,
statt über ihr zu liegen (erst zurück zur Karte, die öffnet es dann –
`WMapSession.afterHome`, `SearchScreen.replace` in
`tools/android/car/CarScreens.kt`), und ein Treffer geht ohne Ortskarte zur
Routenwahl. So ist „Los“ auch auf dem längsten Weg (Suchen → In der Nähe →
Treffer → Routenwahl) der vierte Schritt, der Filter der fünfte.

**Routenwahl ohne Googles Vorlage:** `RoutePreviewNavigationTemplate` blieb
in der aktuellen Fassung von Android Auto leer, sobald der Bildschirm davor
schon eine Karte zeigte (Ort nach Kartentipp, Trefferliste) – sie ging nur
direkt aus der Suche. Die Routenwahl ist darum ab Car API 7 eine
`MapWithContentTemplate` mit `PaneTemplate`; Googles Vorlage bleibt für
ältere Autos (`RoutePreviewScreen.classic()`).

Zeigt das Auto eine Vorlage ohne Karte (Suche, Listen), nimmt es der App die
Kartenfläche weg. Die Seite läuft dann weiter (`CarWeb.onSurfaceDestroyed`
hält sie nicht an, ihr Prozess bleibt wichtig) – sie beantwortet ja gerade
dann die Suche, „Meine Touren“ und die Ziele. Angehalten kamen Timer und
Netz der Seite nicht mehr zurück: die Listen blieben leer.

Ausprobieren ohne Auto: Android Auto auf dem Handy → Version zehnmal
antippen → Entwicklereinstellungen → „Unbekannte Quellen“ an (sonst fehlt
eine nicht aus dem Play Store installierte App) → Menü „Head Unit Server
starten“; am Rechner `tools/android-auto.sh` (lädt Googles Desktop Head
Unit beim ersten Mal, richtet die adb-Weiterleitungen ein; auf ARM-Linux
über muvm/FEX, siehe `tools/README.md`). Mit `id3`, `mercedes`, `golf` oder
`klein` als erstem Wort zeigt es den Bildschirm dieses Autos
(`tools/dhu/*.ini`). **Mit Kabel:** Über WLAN meldet sich adb bei jedem
Aussetzer mit anderem Port neu an, die Weiterleitungen sind dann weg und
der Simulator verliert das Handy – das Skript nimmt darum das Kabel, wenn
beides verbunden ist, und startet den Simulator nach einem Abriss von
selbst neu. Was Android Auto mit den Vorlagen macht, zeigt
`adb shell setprop log.tag.CarApp.H.Dis VERBOSE` (ebenso `CarApp`,
`CarApp.H`, `CarApp.H.Tem`; gilt bis zum Neustart des Handys) in `adb
logcat`.

## Werkzeuge

Zentral für alle Projekte unter `wuefl_products` – die Skripte liegen neben
`git-release` in `~/wuefl_profiles/shell_scripts` (im PATH):

```bash
tauri-android wmap              # bauen, aufs Handy, Protokoll (Debug-Fassung: heißt „wmap-Debug“)
tauri-android wmap build        # nur bauen (auch: clean, install, log, connect)
tauri-android wmap release      # signiertes AAB (Play Store) + APKs → src-tauri/target/android-release/
takeshots wmap                  # Screenshots nach appdata/images/, Werbebilder nach appdata/werbung/
takeshots wmap compose          # nur die Werbebilder neu zusammensetzen (auch: shots)
takeshots wmap --eigener-server # ohne Docker
tools/android-auto.sh id3       # Android Auto am Rechner (Simulator), siehe Abschnitt 23
```

- `tauri-android` liest den Paketnamen aus `src-tauri/tauri.conf.json` und
  ruft vor jedem Bauen `tools/android-einbinden.py` des Projekts auf (bei
  WMap: Standortrechte, App-Symbol, Bild in Bild und – für `release` – die
  Upload-Signatur).
- **App-Symbol:** `python3 tools/android-symbole.py` baut
  `appdata/icons/android/` aus `appdata/wmap-1024.png` – das Logo so klein,
  dass es in jeder Maske (rund, eckig, Tropfen) ganz bleibt, auf dem
  Hintergrund des maskierbaren Web-Symbols. Nicht `cargo tauri icon` dafür
  nehmen: das legt das Logo randlos hin, dann fehlen die Ecken.
- **Release fürs Hochladen:** braucht einmalig den Upload-Schlüssel in
  `.secrets/` (weder in Git noch per FTP auf dem Server). Wie er angelegt
  und für GitHub Actions hochgeladen wird, steht in
  `.secrets/README.md` (liegt wie der ganze Ordner nur lokal, nicht in Git); fehlt er, zeigt auch
  `tauri-android wmap release` die Schritte. Gradle signiert damit AAB und
  APKs selbst. Die Version (versionCode) kommt aus
  `src-tauri/tauri.conf.json` – vor jedem Upload erhöhen.
- `takeshots` liest `appdata/takeshots.json`, setzt `{base}` auf den
  Docker-Server (`http://localhost:8080/web/wuefl_products/wmap/`) und bricht
  mit „Server nicht erreichbar“ ab, wenn der nicht läuft. Welches Bild was
  zeigt und welche acht Werbebilder in den Play Store gehören, steht in
  [`tools/README.md`](tools/README.md); die Store-Texte liegen in
  `appdata/store/de-DE/`. Die Bilder aus Android Auto kommen aus dem
  Simulator: Navigation (`screenshot-auto*.png`) und Routenwahl mit „Los“
  (`screenshot-auto-route*.png`), je Tag und Nacht.
- **GitHub Actions:** Ein Tag `v*` (von `git-release`) legt das Release an und übernimmt die App-Dateien des letzten
  (`.github/workflows/release.yml`), gebaut wird dabei nichts. Ein Tag `app-v*` (von `git-release --app`,
  `.github/workflows/build.yml`) baut Windows (.exe), macOS (.dmg), Linux (RPM,
  AppImage, je x86_64/aarch64) und Android (AAB + APKs) und veröffentlicht
  das Release der Version erst danach, wenn alle fertig sind; `release.yml` macht dann nichts. Scheitert ein Teil, bleibt das
  bisherige Release das neueste, bis er unter „Actions“ neu gelaufen ist. Beides steckt in `.github/release.sh`, gleich in
  WMap, MusicTrack, WMucon und WKeePass. Die Dateien haben feste Namen, auf die wuefl.de/wmap über
  `releases/latest/download/…` zeigt: `wmap-windows-setup.exe`,
  `wmap-macos.dmg`, `wmap-x86_64.AppImage`, `wmap-aarch64.AppImage`,
  `wmap-x86_64.rpm`, `wmap-aarch64.rpm`, `wmap-android.apk` (dazu `-armv7`,
  `-x86_64`) und `wmap-android.aab`. `wuefl-libs` holt `.github/actions/wuefl-libs` (neuester Tag),
  die Web-Dateien kopiert je Job `src-tauri/web-kopieren.sh`
  (`src-tauri/tauri.ci.json` schaltet dafür den beforeBuildCommand ab). Die
  Android-Signatur kommt aus den Secrets (siehe `.secrets/README.md`, nur lokal).
- Weitere Hinweise: [`tools/README.md`](tools/README.md).

## Entwicklung

- **Regeln** für Features und Release-Texte: [`docs/regeln/`](docs/regeln/README.md).
- Kein Build-Schritt: ES-Module direkt im Browser, UI-Bausteine aus
  `libs/wuefl-libs` (Verweis aufs Nachbarprojekt, nicht in Git).
- **Ordner in `js/`** – nach Art gruppiert:

  | Ordner | Was drin ist |
  |---|---|
  | `app.js`, `app/` | Kartenseite (`index.html`): Einstieg und ihre Teile, siehe unten |
  | `pages/` | Einstieg jeder anderen Seite: Übersicht, Meine Touren, Tour planen, Entdecken, Ebenen, Plugins, Einstellungen, Sicherung & Synchronisation, Offline, Offline-Karten (Gebiete), GPX öffnen, Konto löschen |
  | `car/` | Karte für Android Auto (`index.html?car`): Schnittstelle für die Vorlagen des Autos, Fahren ohne Route |
  | `ui/` | HTML-Bausteine: Dialoge und Toast, Sheet, Leiste und Menü, Teilen, Höhenprofil, Ebenen-Menü, Ort-Infos, Routen-Filter, Abschnitte Bus & Bahn, Aufzeichnen, Etappen |
  | `map/` | Karte: Stil und Ebenen, eigene Ebenen, fertige Ebenen, Gebäude im Satellitenmodus, Ampeln, Orte aus den Kacheln, Tastatur, Plugins ausführen |
  | `nav/` | Navigation unterwegs: Ansicht, Ansagen, Hinweise, Bild in Bild, Meldungen |
  | `services/` | Dienste im Netz: WMap-API und Konto, Suche, Routing, Overpass, Fahrplan, ÖPNV, Verkehr, Bilder, bekannte Touren |
  | `data/` | Was auf dem Gerät bleibt: Speicher, Datenbank, Gemerktes, Wege (Aussehen, Zahlen, Teilen, Doppelte), Spur, Ordner und Abgleich, ZIP, Offline, Plugin-Ordner, Abgleich mit Android Auto |
  | `osm/` | OpenStreetMap: Anmelden und Hochladen, Objekte laden, Bearbeiten, Fragen (Mitmachen), Beiträge zählen |
  | `core/` | Grundlagen ohne Oberfläche: Endpunkte und Profile, Geometrie, Kategorien, Danksagung, Geräte-Funktionen, Hell/Dunkel |

- **Aufbau der Kartenseite** (`index.html`): `js/app.js` ist nur der Einstieg
  (Startansicht, Menü, Aufruf per Link). Die Teile liegen in `js/app/`:

  | Modul | Was |
  |---|---|
  | `core.js` | Karte, Zustand, Hilfen (Einpassen, Marker, Chips) – hängt von keinem anderen Teil ab |
  | `views.js` | Bottom-Sheet mit Zurück-Stapel |
  | `search.js` | Suchfeld, Vorschläge, Zuletzt genutzt, Merken |
  | `place.js` | Ort im Sheet, Punkt auf der Karte, Verkehrsmeldung |
  | `category.js` | Kategorien und Trefferlisten |
  | `reach.js` | Erreichbarkeit |
  | `route-plan.js` | Wegpunkte, Profil, Abfahrt ab / Ankunft bis |
  | `route-results.js` | Routen berechnen und zeigen, Bus & Bahn im Sheet |
  | `traffic-along.js` | Verkehrslage und „Entlang der Route“ |
  | `stops.js` | Haltestellen: Abfahrten, Steige, Fahrt im Detail |
  | `map-clicks.js` | Klicks und langes Drücken, Ebenen-Menü, Tastatur |
  | `nav.js` | Navigation, Bild in Bild, Offline, Suche unterwegs |
  | `report.js` | Fragen und Melden unterwegs |
  | `ask-along.js` | Kurze Fragen unterwegs („Neuer Weg?“, „Gibt es … noch?“) |
  | `mitmachen.js` | Mitmachen bei OpenStreetMap |

  Die Teile rufen sich gegenseitig über Funktionen auf. Was ein Teil an
  Zustand besitzt, ändern andere nur über seine Funktionen (z. B.
  `removePlaceMarker()`, `resetStop()`, `cancelSuggestions()`).
  Oberste Ebene eines Teils: nur `core.js` benutzen – sonst kann beim Laden
  ein Wert eines anderen Teils noch fehlen.
- **Stile der Kartenseite** liegen in `css/app/` (Grundlage, Suche, Sheet,
  Karte, Navigation, Menü, Ort, Verkehr/Mitmachen, Einstellungen, Dialoge,
  Ebenen, Haltestellen, Leiste, Bus & Bahn). `css/index.css` bindet sie in
  fester Reihenfolge ein – die Reihenfolge ist die Kaskade, nicht umsortieren.
- Fremde Bibliotheken liegen fest versioniert in `libs/` und stehen in Git –
  kein CDN, damit Web, App und Offline-Cache dasselbe laden:
  MapLibre GL JS (`libs/maplibre-gl/`), PDF.js für Speisekarten (`libs/pdfjs/`, nur bei
  Bedarf geladen), Tesseract.js für die Texterkennung darin (`libs/tesseract/`, nur bei Bedarf geladen), Apache ECharts für das Höhenprofil (`libs/echarts/`) und earcut für die Dächer der Satelliten-Häuser
  (`libs/earcut/`). Versionen in `libs/VERSIONEN.txt`; neue Version: Nummer
  in `tools/libs-holen.sh` ändern und das Skript laufen lassen.
- Lokal: Docker-Container `php` (Port 8080), Live-Neuladen auf Port 3001 nur
  mit `LIVE=1 docker compose up -d php`.
- Dienste: OpenFreeMap, Mapterhorn, Photon, Valhalla (FOSSGIS), Overpass,
  Waymarked Trails, EOX Sentinel-2, Luftbilder der Länder (12 Vermessungs-
  verwaltungen), Fahrplanauskunft (EFA) der NVBW für Bus & Bahn (DELFI-Daten,
  nicht opendata-oepnv.de), Autobahn GmbH, Tankerkönig, Geologie BGR
  (GÜK250) und Macrostrat. Die Danksagung im Dashboard kommt aus
  `js/core/credits.js`.
- **`appdata/messages.json`** – was die App den Nutzern sagt (`js/ui/news.js`):

  ```json
  {
    "welcome": ["Absatz", "…"],
    "minVersion": "2.1.0",
    "minAppVersion": "2.1.0",
    "messages": [
      { "id": "wartung-okt", "title": "Wartung", "text": ["Absatz", "…"],
        "icon": "construction", "from": "2026-10-01", "until": "2026-10-05" }
    ],
    "changelog": [{ "version": "1.0.0", "date": "2026-09-28", "appVersion": "1.0.0", "changes": ["…"] }]
  }
  ```

  | Feld | Wirkung |
  |---|---|
  | `welcome` | Dialog beim allerersten Start |
  | `changelog` | nach einem Update: alle Versionen seit der zuletzt gesehenen bis zur laufenden; in der Übersicht über die Versionsnummer alles. Oberster Eintrag = neueste Version – daraus macht `git-release` den Tag und GitHub den Release-Text |
  | `messages` | Nachrichten als Dialog, jede einmal (gemerkt über `id`); `from`/`until` (Datum) optional, `text` HTML erlaubt |
  | `minVersion` | kleinste Version der **Oberfläche**. Ist die laufende älter (z. B. nach einer Änderung an der Server-API): „Update nötig“ – nur **Aktualisieren**, lädt den neuen Service Worker |
  | `minAppVersion` | kleinste Version der **App selbst** (Tauri-Teil: Rust, Kotlin, Plugins, Rechte). Ist die installierte App älter: gesperrt mit „WMap-App aktualisieren“ – sichern (in den Ordner bzw. als ZIP), dann Play Store bzw. wuefl.de. Im Browser gilt es nicht (`src-tauri/README.md`) |
  | `changelog[].appVersion` | die **App** (Tauri-Teil), die zu dieser Version gehört – steht an jedem Eintrag, es gilt die des neuesten. Ist die installierte App älter: Hinweis „Neue Version der WMap-App“ mit Link zum Play Store bzw. zu wuefl.de („Später“ geht) – und die neue Oberfläche kommt so lange nicht: Der Service Worker fragt vor dem Laden die offene Seite nach der App-Version und lädt sie in einer älteren App nicht (`sw-app.js` `appTooOld`). Die neue App muss deshalb vor der Web-App zu haben sein |

  **Neuerungen** stehen je Version (ab 2.1.0) in `news/<Version>/`, in allen Sprachen und zwei Fassungen. Regeln und
  Vorlagen: [`docs/regeln/release-text.md`](docs/regeln/release-text.md).

  | Datei | Fassung |
  |---|---|
  | `de.md`, `en.md` … und Bilder | ausführlich, von Hand geschrieben: `news/index.html?v=<Version>&lang=<Sprache>` zeigt das Markdown als Seite; der Verweis darauf steht in der App über der kurzen Fassung |
  | `short.json` | kurz, erzeugt von `version.py` (Titel, erster Absatz, Fixes): im Hinweis auf das Update nur die drei wichtigsten Titel, nach dem Update und unter „Was es in WMap gibt“ alles |

  In breiten Fenstern steht links der Inhalt der Version (Neuerungen und Fixes, mit Sprungmarken `#neu-1`, `#fix-1`).
  Die Seite bindet nichts von der App ein, damit sie auch aus einer älteren Fassung heraus passt, und geht auch direkt im
  Browser. Alles kommt vom Server und ist so schon vor dem Update zu lesen. Fehlt eine Sprache, gilt Englisch. `version.py`
  prüft, ob jede Sprache und jedes Bild da ist und die Sprachen zusammenpassen, und schreibt die deutsche
  Kurzfassung (`changes`) nach `messages.json` – für den GitHub-Release und ohne Netz. Fassungen bis 3.2.1 können das nicht: 3.1.1 bis
  3.2.1 gibt `appdata/messages.php` dieselben Überschriften als Nachricht mit „Jetzt aktualisieren“, übersprungene Versionen mitgezählt
  (alle Sprachen, CSS zeigt die eingestellte). Bis 3.1.0 kommt der alte Hinweis ohne Neuerungen, sie stehen gleich nach dem Update.
  Ohne Netz geht die Seite der laufenden Version samt Bildern: Der Service Worker legt sie einmal je Fassung ab (`sw-app.js`
  `keepNews`). **Beim Hochladen müssen die `.md` in `news/` mit**, sonst meldet die Seite, dass der Text auf dem Server fehlt.

  **Neue Version:** oben im `changelog` eintragen (ohne `changes`), dazu den Ordner `news/<Version>/`, dann
  `python3 appdata/version.py` – trägt die Nummer in `js/core/config.js`,
  `src-tauri/tauri.conf.json`, `Cargo.toml` und `Cargo.lock` ein und
  schreibt `appdata/sw-files.json` (Version, Hashwert, Prüfwerte) und den Stand in `sw-app.js` neu
  (`--pruefen` nur prüfen; `git-release` prüft das vor dem Tag). **Vor jedem
  Hochladen** laufen lassen, auch ohne neue Nummer – sonst bekommen
  Installierte die geänderten Dateien nicht.

  Die Dialoge kommen nur beim normalen Start der Karte, nicht wenn ein Link
  etwas öffnet – dann beim nächsten Mal (so auch nicht auf den Screenshots).
  Sie kommen sofort beim Start (nicht erst, wenn die Karte geladen ist) und
  nacheinander: Was von selbst kommt (Willkommen, Neuigkeiten, „Navigation
  fortsetzen?“, 3D im Mobilfunk), wartet, bis kein anderer Dialog offen ist
  (`ask({ auto: true })` bzw. `whenFree()` in `js/ui/dialogs.js`).

  **Alle Rückfragen** laufen über `ask()` und damit über den `userDialog`
  aus wuefl-libs (ab 2.7.0; `sheet()` und eigene `<dialog>`-Fassungen gibt es
  nicht mehr): am Rechner mittig, am Handy von unten mit Griff. Ein Hauptknopf
  und höchstens ein zweiter stehen in der Fußzeile der Bibliothek; mehr
  Knöpfe, „stacked“ und Knöpfe, die den Dialog offen lassen (`run`), stehen
  als eigene Zeile im Inhalt. ✕ oben rechts und Esc liefern `null`;
  `closable: false` nimmt beides weg (zwingendes Update). Auch Tastatur-Hilfe,
  „Mobilfunk erkannt“, Stimme, Update und „Aufzeichnung beenden“ gehen diesen
  Weg. Das Blatt der Hauptkarte und die Leisten von „Ebenen“ und
  „Offline-Karten“ sind weiter eigene Blätter (`js/ui/sheet.js`).
  Gemerkt wird in localStorage `wmap.seen`. Zum Ausprobieren:
  `localStorage.setItem('wmap.seen', '{"version":"0.9.0","messages":[]}')`.
