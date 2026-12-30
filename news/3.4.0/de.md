# WMap 3.4.0

Diese Version räumt „Meine Touren“ auf, zeigt in 14 weiteren Ländern scharfe Luftbilder und lässt dich eigene Karten anlegen und teilen. Dazu kommen Themes, ein direkter Weg zu deiner Cloud und Erweiterungen, die du selbst bauen kannst. Außerdem ist die Karte schneller da, und in Deutschland haben Häuser ihre echten Dächer.

## Neuerungen

### Übersicht der Touren aufgeräumt

Unter „Meine Touren“ stehen oben nur noch Suche, Filter und „+“. Aufgezeichnete Touren sind nach Jahren und Monaten sortiert.

Hinter dem Filter liegen Sortieren, Art, Tag, Zeitraum und was auf der Karte zu sehen ist. Hinter „+“ liegen Aufzeichnen, Planen und Importieren. Die drei Punkte an jeder Tour blenden sie auf der Karte aus, benennen sie um, teilen oder löschen sie.

![Übersicht der Touren aufgeräumt](touren.webp)

### Karte schneller da, auch bei schlechtem Netz

Was schon auf dem Gerät liegt, erscheint sofort. Bei schlechtem Netz kommt zuerst die flache Karte, alles andere danach.

Erst siehst du eine grobe Karte mit größeren Straßen und Ortsnamen, dann alle Straßen und Geschäfte, zuletzt das Relief. 3D-Gebäude und die geneigte Ansicht kommen von selbst zurück, sobald das Netz wieder gut ist. Kacheln werden seltener doppelt geladen, und Gespeichertes gilt auch nach einem neuen Kartenstand weiter.

![Karte schneller da, auch bei schlechtem Netz](netz.webp)

### Echte Dächer und Höhen in Deutschland

Nah herangezoomt zeigt die Karte Häuser mit der Dachform und Höhe aus den Daten der Vermessungsämter.

Sie laden nach, sobald das Netz gut ist, und ersetzen die einfachen Klötze, auch auf dem Luftbild und im Umsehen. Im Mobilfunknetz nur, wenn du 3D dort erlaubt hast, denn in Innenstädten sind es einige Megabyte. Die Daten kommen von basemap.de.

### Umsehen mit Fassaden

Im Umsehen haben Häuser jetzt Fenster, Türen und Schaufenster. Sie sind gezeichnet und nicht wie in echt.

Oben im Bild steht deshalb immer ein Hinweis. Garagen und Schuppen bleiben ohne Fenster. Namen von Geschäften stehen als Schrift über dem Schaufenster, und größere Straßen haben eine Mittellinie.

Am Rechner kannst du dabei fliegen: Leertaste hoch, Shift runter, und du kannst senkrecht nach unten schauen. Das bisherige „Fliegen“ im Menü gibt es dafür nicht mehr. Zweimal W und halten macht dich schneller. Durch Hauswände geht es nicht mehr. Zäune und Hecken sind jetzt auch zu sehen, soweit sie in OpenStreetMap stehen.

![Umsehen mit Fassaden](umsehen.webp)

### Luftbilder in 14 weiteren Ländern

Beim Heranzoomen zeigt „Satellit“ jetzt auch in 14 Ländern außerhalb Deutschlands scharfe amtliche Luftbilder.

Das sind Belgien, Frankreich, Luxemburg, die Niederlande, Österreich, Polen, Portugal, die Schweiz, Spanien, Tschechien und die USA, jeweils ohne weit entfernte Gebiete wie Übersee oder Alaska. Dazu kommen Südafrika, in Kanada Ontario, Québec, New Brunswick und Saskatchewan, in Australien New South Wales, Queensland und Tasmanien sowie Réunion und Mayotte. Im hohen Norden von Ontario und Québec fehlen sie. Überall sonst und weiter herausgezoomt siehst du wie bisher das Satellitenbild.

### Satellitenbild nach Jahr

Unter „Ebenen“ wählst du bei „Satellit“ das Jahr, von 2016 bis 2025. „Am schärfsten“ zeigt wie bisher Luftbilder, wo es sie gibt.

Das Satellitenbild bei „Am schärfsten“ hat jetzt eine andere Quelle und kann etwas anders aussehen. Ein bestimmtes Jahr zeigt nur das Satellitenbild mit etwa 10 Metern je Bildpunkt; 2017 gibt es nicht.

### Eigene Karten teilen

Lege eine Karte mit eigenen Punkten an, zum Beispiel für den Dorfflohmarkt, und teile sie als Link oder QR-Code.

Jeder Punkt hat Titel, Beschreibung, Farbe, ein Symbol aus über 3000 und auf Wunsch einen Knopf mit Link. Du findest es unter „Ebenen“ und unter „Erweiterungen“. Die Karte steckt im Link selbst oder kommt aus deiner Cloud, von GitHub oder deiner Webseite und bleibt dann immer aktuell. Steht der Server bei dir zu Hause, verschleierst du seine Adresse. Was andere mit dir teilen, findest du unter „Erweiterungen“ › „Eigene“. Geteilte Aufzeichnungen einer Tour sind jetzt nur noch zum Ansehen. Karten aus Google My Maps, KML, CSV und GeoJSON lassen sich öffnen.

![Eigene Karten teilen](teilen.webp)

### Alles, was du teilst, auf einer Seite

„Von mir geteilt“ zeigt alle Karten, Touren und Aufzeichnungen, die andere über einen Link von dir sehen, und wie oft sie geöffnet werden.

Du findest die Seite in der Übersicht. Dort steht auch, wie lange ein Link noch gilt und wie viel Platz er bei WMap belegt. Einen Link beendest du mit den drei Punkten. Aufgelistet ist, was du von diesem Gerät aus geteilt hast. Ältere kurze Links stehen nicht dabei.

![Alles, was du teilst, auf einer Seite](geteilt.webp)

### Themes für die App

Unter „Erweiterungen“ › „Themes“ wählst du ein anderes Aussehen oder baust dein eigenes, getrennt für hell und dunkel.

Farben, Ecken, Abstände, Schriftart und die Farbe der Route lassen sich einstellen. Ein eigenes Theme gibst du als Link oder Datei weiter oder bietest es im Katalog an.

![Themes für die App](themes.webp)

### Cloud ohne Umweg

Mit der neuen App gleicht WMap direkt mit deiner Cloud ab, auch wenn sie nur zu Hause erreichbar ist.

Deine Zugangsdaten und Touren gehen dann nicht mehr über den WMap-Server. Im Browser geht es nicht ohne ihn, gespeichert wird dort nichts. Eigene Karten liegen jetzt auch in deinem Abgleich, im Ordner „Karten“.

### Skipisten und Bahnstrecken

Neu unter „Erweiterungen“: Skipisten mit Loipen, Skitouren und Rodelbahnen, außerdem Bahnstrecken mit einer Farbe je Art.

Bahn, Schmalspur, U- und Stadtbahn sowie Straßenbahn sind getrennt zu erkennen, Tunnel gestrichelt.

### Ausschnitt herunterladen

Den sichtbaren Teil der Karte gibt es jetzt als ZIP: als Bild, mit Höhendaten oder beides, dazu Koordinaten und Lizenzen.

Du findest es ganz unten unter „Ebenen“. Den Rahmen ziehst du an den Ecken zurecht, an jeder stehen ihre Koordinaten, auf Wunsch gibst du sie genau ein. An ist, was du gerade auf der Karte hast, weitere Ebenen kommen dazu und erscheinen sofort in der Vorschau. Bei jeder steht, von wem sie ist und wie du sie nutzen darfst, und dasselbe steht auch in der ZIP und auf Wunsch unten im Bild. Die Bildqualität stellst du über die Zoomstufe ein: Je größer der Ausschnitt, desto gröber ist die feinste Stufe. Die Höhendaten sind ein GeoTIFF in Metern, und alle vier Ecken liegen in Grad, UTM und MGRS bei, sodass Programme wie QGIS alles richtig einordnen.

![Ausschnitt herunterladen](ausschnitt.webp)

### Erweiterungen, selbst gebaut und sicher

Aus Plugins werden Erweiterungen: Du kannst eigene bauen, von GitHub laden und sogar Reiter in „Meine Touren“ ersetzen.

Jede läuft abgeschottet. Vor dem Aktivieren steht da, was sie darf. Wer deine Touren sieht, kommt nicht ins Internet. Du musst sie nicht veröffentlichen: Leg sie in einen Ordner auf dem Gerät oder in deiner Cloud, und alle, die ihn verbinden, haben dieselben. Ältere Erweiterungen mit eigenem Programmcode müssen angepasst werden.

![Erweiterungen, selbst gebaut und sicher](erweiterungen.webp)

### WMap auf deiner Webseite

Zeig auf deiner Webseite eine Karte mit Suche und Route zu dir, zum Beispiel für die Anfahrt.

Den Code dafür gibt es unter „Erweiterungen“, ganz unten. Wer selbst mit MapLibre baut, bekommt dort auch Karte, Satellit, 3D-Gebäude und Relief für die eigene Karte.

### Ebenen übersichtlicher

Unter „Ebenen“ stehen jetzt nur noch „Karte“, „Satellit“ und „Umsehen“ (Beta), Relief, 3D-Gebäude und was du selbst hinzugefügt hast.

Das Menü liegt jetzt direkt neben dem Knopf, sodass du die Karte beim Umschalten siehst. Hast du viele Ebenen, zeigt es nur die eingeschalteten und zuletzt benutzten. „Alle Ebenen“ öffnet die ganze Liste mit Suche.

Wanderwege, Radwege, Mountainbike, Skipisten und Bahnstrecken aktivierst du unter „Erweiterungen“, danach schaltest du sie im Ebenen-Menü an und aus. Was bei dir an war, bleibt an. „Wandern & Rad“ ist kein eigener Schalter mehr: Mit Wanderwegen, Radwegen oder Mountainbike treten große Straßen von selbst zurück.

### Sperrungen und Baustellen immer dabei

Sperrungen und Baustellen siehst du jetzt immer auf der Karte, sobald du nah genug heranzoomst.

Einen Schalter dafür gibt es nicht mehr. Tipp auf ein Zeichen, dann stehen dort Grund, Zeitraum und Umleitung. Meldungen gibt es für Teile Deutschlands, die Niederlande, Belgien, Frankreich und einige weitere Gegenden.

### Farbe der Linie beim Planen

Beim Planen einer Tour wählst du ganz oben, wie die Linie gefärbt ist.

Zur Wahl stehen Steigung, Höhe, Untergrund, Wegtyp oder eine einzige Farbe. Bisher lag das unter den drei Punkten.

Fährst du über das Höhendiagramm, steht dort neben der Höhe auch, wofür die Farbe an der Stelle steht, zum Beispiel Schotter oder 8 % Steigung. Geplante Touren öffnen sich außerdem viel schneller: Die ganze Strecke ist jetzt gespeichert, neu berechnet wird nur, wo du Punkte verschiebst.

### 3D-Gebäude ausschalten

Mit „3D-Gebäude“ unter „Ebenen“ schaltest du die Häuser aus. Die Karte ist dann ganz flach, auch auf dem Satellitenbild.

## Behobene Fehler

- **Fix 1:** „Ordner ändern“ holte erst alles aus dem alten Ordner, bevor man einen neuen wählen konnte. Mit der neuen App steht auch der Pfad des Ordners dabei.
- **Fix 2:** Kam beim Abgleich eine Tour dazu, sprang die Liste und Jahre klappten auf oder zu.
- **Fix 3:** Orte einer Kategorie und Buslinien ließen sich oft nicht laden, weil die Server ausgelastet waren. Es gibt jetzt einen weiteren Server und einen Zwischenspeicher.
- **Fix 4:** Fehlte beim Abgleich eine einzelne Datei im Ordner, brach alles ab. Jetzt wird sie übersprungen, und die Seite nennt sie.
- **Fix 5:** In der Ansicht einer aufgezeichneten Tour lag ihr rechter Rand am Handy unter den Knöpfen der Karte. Jetzt bleibt dort Platz.
- **Fix 6:** War der Speicher voll, löschte WMap ohne Rückfrage die ältesten aufgezeichneten Touren. Jetzt fragt es vorher.
- **Fix 7:** Im Umsehen fehlten die Dachformen aus OpenStreetMap, alle Dächer waren flach.
- **Fix 8:** Im Umsehen war die Straße vor einem viel zu breit und weiter hinten zu schmal, Häuser schwebten und Schilder saßen zu tief.
- **Fix 9:** Weiter herausgezoomt fehlten die Nummern von Autobahnen und Bundesstraßen.
- **Fix 10:** Farbige Linien wie Baustellen auf der Autobahn und Touren lagen über Straßennummern und Ortsnamen. Jetzt bleibt die Beschriftung lesbar.
- **Fix 11:** In der Android-App sprach die Navigation immer mit deutscher Stimme, auch in anderen Sprachen. Mit der neuen App spricht sie in der Sprache von WMap.
