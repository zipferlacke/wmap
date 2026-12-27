# WMap 3.3.0

Deine Touren gleicht WMap jetzt auch direkt mit deiner Cloud ab. Die Seite einer Tour ist kompakter. Ab jetzt siehst du schon vor dem Aktualisieren, was eine neue Version Wichtiges bringt. Danach zeigt WMap alles Neue, ausführlich auf einer eigenen Seite wie dieser. Außerdem sind viele neue Touren auf einmal sofort in deiner Liste.

## Neuerungen

### Touren mit deiner Cloud abgleichen

WMap gleicht deine Touren jetzt direkt mit Nextcloud, IONOS HiDrive oder einem anderen WebDAV-Dienst ab, auch im Browser und ohne Sync-Programm.

Unter „Sicherung & Synchronisation“ wählst du „Cloud“, gibst Adresse, Nutzername und Passwort ein und suchst einen Ordner aus oder legst einen an. Verbindest du auf jedem Gerät denselben Ordner, hast du überall dieselben Touren, Lesezeichen und Einstellungen. Gelöschte Dateien liegen dort noch 30 Tage in einem Papierkorb. Die Anfragen laufen über den WMap-Server, der nichts davon speichert. Eine Cloud, die nur im Heimnetz erreichbar ist, geht deshalb nicht. Der Ordner auf dem Gerät bleibt als Alternative, wie er war.

![Touren mit deiner Cloud abgleichen](cloud.webp)

### Tourseite kompakter

Datum, Farbe der Linie und alle Werte stehen jetzt eng beieinander, danach folgt gleich der Verlauf. Alle anderen Touren auf der Karte sind nur noch blassgrau.

Oben stehen Datum, Sportart, Herkunft und Tags, darunter schmale Kacheln mit allen Werten. Statt der Schrittfrequenz siehst du dort beim Gehen und Laufen die Schritte insgesamt, beim Rudern und Paddeln die Schläge, beim Schwimmen die Züge. WMap rechnet sie aus der Frequenz aus, deine Uhr kann leicht abweichen. Bei Ski und Snowboard steht dort die Abfahrt in Höhenmetern. „Mit 4 Touren vergleichen“ findest du jetzt unter den Runden. Im Vergleich zeigt die Karte nur noch die verglichenen Touren: deine blau, die angetippte orange, die übrigen grau.

![Tourseite kompakter](tourseite.webp)

### Viele neue Touren sofort da

Neue Touren aus dem Ordner und aus Health Connect stehen sofort in der Liste, auch 150 auf einmal. Eingelesen werden sie im Hintergrund, und zwar deutlich schneller.

Tippst du auf eine Tour, die WMap noch nicht eingelesen hat, holt es genau diese sofort und zeigt sie. Bei vielen neuen Dateien fragt WMap gleich, ob es alle übernehmen soll, statt erst alles zu lesen. Bei Health Connect kommen zuerst die Strecken, Puls und Frequenz folgen danach.

![Viele neue Touren sofort da](viele-touren.webp)

### Vor dem Aktualisieren sehen, was neu ist

Der Hinweis auf eine neue Version nennt gleich die wichtigsten Neuerungen in deiner Sprache. Nach dem Aktualisieren siehst du alle, auf Wunsch ausführlich mit Bildern.

Sobald es eine neue Version gibt, öffnet sich wie bisher ein Hinweis. Neu sind die drei wichtigsten Überschriften darin, auch wenn du mehrere Versionen übersprungen hast. Nach dem Aktualisieren öffnet sich die ganze Liste. Über „Ausführlich mit Bildern“ kommst du von dort auf die Seite zur Version, der Pfeil oben links führt zurück.

![Vor dem Aktualisieren sehen, was neu ist](hinweis.webp)

### Neuigkeiten übersichtlicher

Erst die Neuerungen, das Wichtigste zuerst, danach die Fehlerbehebungen.

Die Fehlerbehebungen sind durchnummeriert. So findest du sie auf der ausführlichen Seite leicht wieder. Dort steht am Rechner links eine Übersicht, mit der du direkt zu jedem Punkt springst.

## Behobene Fehler

- **Fix 1:** „Später“ gilt jetzt sofort: Der Hinweis auf eine neue Version kam bisher bis zu dreimal hintereinander.
- **Fix 2:** GPX-Dateien, in denen die Tour keinen Namen hat, ließen sich nicht einlesen.
