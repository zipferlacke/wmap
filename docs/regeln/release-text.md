# Release-Texte

Je Version gibt es **eine** Quelle: `appdata/news/<Version>.json`, alle Sprachen nebeneinander (ab 3.2.1). Daraus entsteht alles:

| Wo | Was davon |
|---|---|
| Hinweis auf das Update, „Was es in WMap gibt“ | `title` und `text`, danach `fix` |
| `neuigkeiten.html`, ausführlich mit Bildern | dazu `more` und `image` |
| GitHub-Release | die deutsche Kurzliste, von `appdata/version.py` in `appdata/messages.json` geschrieben (`changes` nie von Hand) |

## Ablauf

1. Prüfbericht nach der [Vorlage](vorlage-pruefbericht.md) schreiben. Neuerungen und Fixes haben dort schon die richtige
   Reihenfolge und Form.
2. Daraus `appdata/news/<Version>.json` nach der [Vorlage](vorlage-news.json) füllen, in alle Sprachen übersetzen, Bilder
   nach `appdata/news/<Version>/`.
3. Neue Version oben im `changelog` von `appdata/messages.json` eintragen, ohne `changes`.
4. `python3 appdata/version.py`. Es bricht ab, wenn eine Sprache oder ein Bild fehlt.
5. `neuigkeiten.html` und den Hinweis am Handy ansehen, auch in einer zweiten Sprache.

## Für alle Texte

1. **Erst die Neuerungen, dann die Fixes.** Nie gemischt.
2. **Neuerungen nach Wichtigkeit:** oben, was die meisten merken.
3. **Für Nutzer schreiben:** was man jetzt tun kann, nicht wie es gebaut ist. Keine Datei-, Funktions- oder Branchnamen.
4. **Namen wie in der App:** Knöpfe und Einstellungen in Anführungszeichen, in jeder Sprache genau so wie dort.
5. **Einschränkungen dazusagen:** „nur in Deutschland“, „experimentell“, „mit der neuen App“.
6. **Nur, was drin ist.** Nichts ankündigen und nichts nennen, was nicht geprüft wurde.
7. Anrede „du“, kurze Sätze, keine Werbesprache.

## Neuerung

| Feld | Regel |
|---|---|
| `title` | Das Thema in zwei bis sechs Wörtern, ohne Punkt und Doppelpunkt: „Touren zuschneiden“ |
| `text` | Der Nutzen in ein bis zwei Sätzen, bis etwa 180 Zeichen. Muss ohne `more` verständlich sein |
| `more` | Blocktext, zwei bis fünf Sätze: wie es geht, wo man es findet, was die Grenzen sind. Wiederholt `text` nicht. Fehlt bei kleinen Neuerungen |
| `image` | Dateiname ohne Endung. Jede größere Neuerung hat ein Bild |

Ein Thema ist ein Eintrag, Zusammengehöriges wird zusammengefasst. Höchstens zehn Neuerungen.

## Fix

- Erscheint als **„Fix 1: Text“**, **„Fix 2: Text“** und so weiter, je Version ab 1, auch wenn es nur einen gibt.
- Im JSON steht nur der Text. Die Nummer ergibt sich aus der Reihenfolge und ist so in jeder Sprache gleich.
- Der Text sagt, was falsch war. Was jetzt gilt, steht nur dabei, wenn es nicht offensichtlich ist.
- Der wichtigste Fix steht oben. Ein Fehler, der erst in dieser Version entstanden ist, kommt nicht hinein.

## Bilder

- Aus der fertigen App dieser Version. Sind Inhalte Beispiele, sagt es der Text.
- Keine privaten Daten: keine eigenen Touren, kein eigener Standort, keine Namen und Konten.
- `appdata/news/<Version>/<name>.webp`, 640 px breit, möglichst unter 40 KB, sprechender Name (`zuschneiden`).
- Das Bild zeigt genau das, was der Titel nennt: Er ist zugleich die Bildbeschreibung.

## Was nicht hineingehört

Testergebnisse, offene Punkte und Aufgaben vor dem Hochladen stehen nur im Prüfbericht.
