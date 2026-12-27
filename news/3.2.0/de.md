# WMap 3.2.0

Diese Version zeigt Speisekarten, Fotos und Spritpreise direkt am Ort, findet Bus- und Bahnlinien und bringt neue Werkzeuge für deine Touren. Lokale, Preise und Fahrten auf den Bildern sind Beispiele.

## Neuerungen

### Speisekarten in der App

„Speisekarte“ steht am Ort neben „Website“ und öffnet die Gerichte in einer eigenen Leiste, mit Suche und Abschnitten.

WMap liest die Karte von der Website des Lokals. Karten als PDF liest es ebenfalls aus, das Original steht daneben. Besteht eine Karte nur aus Bildern, erkennt WMap den Text auf deinem Gerät. Das Auslesen von PDFs ist noch experimentell, Gerichte und Preise können also abweichen. Kann WMap eine Karte nicht lesen, führt ein Knopf zur Website.

![Speisekarten in der App](speisekarte.webp)

### Bus- und Bahnlinien suchen

Suche zum Beispiel „Göttingen Bus 154“ oder „Prag Tram 22“: Du siehst den Verlauf auf der Karte und die nächsten Abfahrten an deinem Halt.

Oben schaltest du die Richtung um. Hat die Linie verschiedene Ziele oder Wege, wählst du einen davon aus. Tippst du eine Abfahrt an, siehst du die ganze Fahrt. Auch die Abfahrten der folgenden Tage lassen sich ansehen.

![Bus- und Bahnlinien suchen](linien.webp)

### Bus & Bahn in vielen Ländern

Abfahrten, Fahrtverlauf und Verbindungen gibt es jetzt auch in fast ganz Europa, den USA und vielen anderen Ländern.

Die Fahrpläne kommen von Transitous, einem freien Gemeinschaftsprojekt.

### Fotos und Bilder zu Orten

Sehenswürdigkeiten, Plätze und Wanderwege zeigen freie Fotos, Restaurants, Geschäfte, Hotels und Museen Bilder von ihrer eigenen Website.

Tippe ein Bild an, um es groß zu sehen und weiterzublättern. Bei den freien Fotos stehen Name und Lizenz dabei. Die Übersicht der App nennt alle Datenquellen.

![Fotos und Bilder zu Orten](fotos.webp)

### Öffnungszeiten mit Feiertagen

Du siehst die nächsten sieben Tage mit Datum, auch an Feiertagen, in fast ganz Europa, den USA und Kanada.

Fehlt die Angabe zu einem Feiertag, steht das dabei. In einem eigenen Dialog trägst du Zeiten ein, auch für einzelne Feiertage, Urlaub und kurzfristige Änderungen, jedes Jahr oder nur dieses Mal. Solche Tage zeigt der Ort bis zu zwei Monate im Voraus.

![Öffnungszeiten mit Feiertagen](oeffnungszeiten.webp)

### Orte übersichtlicher

Route, Teilen und Merken stehen direkt da, alles Weitere liegt hinter dem Pfeil.

Fehlen Öffnungszeiten oder die Speisekarte, kannst du sie gleich dort eintragen oder vorschlagen. Drückst du lange auf ein Haus, erscheint die Adresse sofort und ohne Wartezeit.

### Spritpreise und Ladesäulen

Spritpreise gibt es jetzt auch in Frankreich, Österreich, Spanien, Italien, Slowenien, Island und Mexiko. Ladesäulen lassen sich „ab 50 kW“ filtern.

Leistung und freie Ladepunkte stehen auch entlang der Route und im Auto. Ob eine Säule frei ist, zeigt WMap nur in Deutschland. Von den Tankstellen geht es direkt zu den Ladesäulen, und die Suche versteht auch „E-Tankstelle“ und „Schnelllader“.

![Spritpreise und Ladesäulen](spritpreise.webp)

### Sperrungen und Baustellen

Gesperrte Straßen abseits der Autobahn siehst du als Ebene auf der Karte und auf deiner Route, dort mit „Umfahren“.

Das gibt es für große Teile Deutschlands, die Niederlande, Belgien, Luxemburg, Frankreich, Finnland und Litauen.

![Sperrungen und Baustellen](sperrungen.webp)

### Wege entdecken und Runden vorschlagen

„Entdecken“ zeigt schon vor dem Losgehen Dauer, Anstieg und Höhenprofil. „Runde vorschlagen“ findet drei Rundtouren in deiner Wunschlänge.

Bei den Wegen stehen auch der unbefestigte Anteil, Parkplatz und Haltestelle am Start und ob du den Weg schon gegangen bist. „Starten“ führt dich hin, „Merken“ hebt den Weg auf. Rundtouren gibt es im Tourenplaner zu Fuß, mit dem Rad und mit dem Auto. Kommst du erst nach Sonnenuntergang an, weist WMap darauf hin und zeigt im Planer, bis wann du losgehen musst.

![Wege entdecken und Runden vorschlagen](runden.webp)

### Aufgezeichnete Touren zuschneiden und einfärben

Schneide Anfang und Ende ab, teile oder verbinde Wege und entferne GPS-Sprünge. Die Linie färbst du nach Tempo, Steigung, Puls oder Höhe.

Das Original lässt sich jederzeit wiederherstellen. Die Legende zeigt die echten Werte. Der Filter in „Meine Touren“ nennt wieder „Alle Arten“, und Wege ohne Art („GPX“) lassen sich einzeln filtern.

![Aufgezeichnete Touren zuschneiden und einfärben](zuschneiden.webp)

### Android Auto: Lesezeichen in der Suche

Deine ersten Lesezeichen stehen im Auto direkt in der Suche und führen mit einem Tipp zur Route.

## Behobene Fehler

- **Fix 1:** Im Diagramm einer Tour stand der Tooltip nach dem Scrollen an der falschen Stelle, und die ganze Seite ließ sich seitlich schieben.
- **Fix 2:** „Aktualisieren“ brach manchmal mit „Das Laden hat nicht geklappt“ ab, obwohl die neue Version bereitlag.
