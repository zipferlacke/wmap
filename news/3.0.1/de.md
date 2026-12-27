# WMap 3.0.1

Diese Version macht Bus & Bahn praktischer und zeigt beim Aktualisieren, wie weit das Laden ist.

## Neuerungen

### Frühere Abfahrten und Verbindungen

An der Haltestelle und in der Verbindungssuche kannst du jetzt auch zurückblättern.

„Frühere Abfahrten“ steht über der Liste und lässt sich beliebig oft antippen, bereits Abgefahrenes erscheint blass. Bei „Frühere Verbindungen“ bleibt deine gewählte Verbindung ausgewählt, die früheren stehen davor.

![Frühere Abfahrten und Verbindungen](abfahrten.webp)

### Nach Linien suchen

Gib „Bus 11“, „Göttingen Linie 9“ oder „S3“ ein, und WMap zeigt dir die Linie vor Ort.

Du siehst den Verlauf mit allen Halten auf der Karte und wählst die Richtung.

![Nach Linien suchen](linie.webp)

### Aktualisieren mit Ladebalken

Nach „Aktualisieren“ siehst du den Fortschritt in Prozent.

Klappt das Laden nicht, kommen die Knöpfe mit einem Hinweis zurück, und du kannst es noch einmal versuchen.

![Aktualisieren mit Ladebalken](ladebalken.webp)

## Behobene Fehler

- **Fix 1:** Auf der geneigten Karte sah man Geschäfte hinter Gebäuden durch die Wände.
- **Fix 2:** War die Suche nicht erreichbar, kam nur „Failed to fetch“. Beim Ändern von Start oder Ziel findet WMap dann Namen aus der geladenen Karte.
