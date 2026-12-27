# Wann ein Feature fertig ist

Ein Feature kommt erst auf `main`, wenn alles davon erledigt ist. Was nicht zutrifft, fällt weg. Für Fixes gilt dieselbe Liste.

## 1. Entwickeln

- [ ] Eigener Branch, z. B. `feature/bus-linien`. Mehrere Features nicht mischen.
- [ ] Bedienung am Handy **und** am Rechner, hell und dunkel angesehen.
- [ ] Bausteine aus wuefl-libs und vorhandene Bereiche der App verwendet, bevor etwas Neues entsteht.
- [ ] Nicht langsamer und nicht speicherhungriger als vorher. Nach größeren Umbauten alt gegen neu messen.
- [ ] Was passiert ohne Netz, ohne Standort und wenn ein Dienst nicht antwortet? Es gibt immer eine verständliche Meldung.
- [ ] Kommentare beschreiben nur, was der Code tut.

## 2. Neue Dienste und Daten

- [ ] Quelle, Lizenz, Anmeldung und Limits sind geprüft und stehen im Prüfbericht.
- [ ] Die Quelle steht in der Danksagung (`js/core/credits.js`).
- [ ] Schlüssel liegen nur auf dem Server (`bEnd/keys.php`) und nie im Repository.
- [ ] Persönliches geht nur an einen Dienst, wenn das Feature es braucht, und der Release-Text sagt es.

## 3. Texte

- [ ] Alle Texte in `appdata/lang/`, in **allen** Sprachen.
- [ ] Der Abschnitt in der `README.md` stimmt noch.
- [ ] Abschnitt in `news/<Version>/<Sprache>.md` nach [release-text.md](release-text.md), in allen Sprachen, bei größeren
      Neuerungen ausführlich und mit Bild.

## 4. Prüfen

- [ ] Ein Test in `test/` deckt das Neue ab, bei einem Fix genau den Fehler. Er steht in `test/README.md`.
- [ ] Die Tests des Bereichs laufen durch, die ganze Reihe (`test/alle.sh`) vor dem Release.
- [ ] Mit echten Diensten ausprobiert, nicht nur nachgestellt.
- [ ] `python3 appdata/version.py`, danach zeigt `--pruefen` keine Warnung.

## 5. Übernehmen

- [ ] Als **ein** Commit auf `main` (`git merge --squash`), Branch gelöscht. Die Nachricht sagt, was sich für Nutzer ändert.
- [ ] Ist die Version schon veröffentlicht (Tag vorhanden), beginnt das Feature eine neue Version.
