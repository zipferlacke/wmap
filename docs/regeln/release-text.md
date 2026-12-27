# Release-Texte

Jede Version hat zwei Fassungen aus **einer** Quelle, dem Ordner `news/<Version>/`:

| Fassung | Datei | Wo sie erscheint |
|---|---|---|
| Ausführlich, mit Bildern | `de.md`, `en.md` … (je Sprache eine) | eigene Seite `news/index.html?v=<Version>&lang=<Sprache>` mit Pfeil zurück |
| Kurz | `short.json`, erzeugt von `appdata/version.py` | Vor dem Update im Hinweis die drei obersten Titel, die übrigen hinter „und n weitere“ zum Aufklappen. Nach dem Update und unter „Was es in WMap gibt“ alles, darüber der Verweis auf die ausführliche Seite |

Kurz heißt: je Neuerung der Titel und der **erste Absatz**, dazu alle Fixes. `short.json` und `changes` in
`appdata/messages.json` (für den GitHub-Release) schreibt man nie von Hand.

Der Prüfbericht in `.claude/pruefen/` ist intern und wiederholt davon nichts: Er verweist auf `news/<Version>/de.md`.

## Ablauf

1. `news/<Version>/de.md` nach der [Vorlage](vorlage-news.md) schreiben, Bilder in denselben Ordner.
2. In alle Sprachen übersetzen, Aufbau und Bilder gleich.
3. Neue Version oben im `changelog` von `appdata/messages.json` eintragen, ohne `changes`.
4. `python3 appdata/version.py`. Es bricht ab, wenn eine Sprache oder ein Bild fehlt oder die Sprachen nicht zusammenpassen.
5. Seite und Hinweis am Handy ansehen, auch in einer zweiten Sprache (`test/news_page.py` prüft alle).
6. Beim Hochladen müssen die `.md` in `news/` mit auf den Server.

## Für alle Texte

1. **Erst die Neuerungen, dann die Fixes.** Nie gemischt.
2. **Neuerungen nach Wichtigkeit:** oben, was die meisten merken.
3. **Für Nutzer schreiben:** was man jetzt tun kann, nicht wie es gebaut ist. Keine Datei-, Funktions-, Branch- oder
   Bibliotheksnamen, keine Testergebnisse, keine Aufgaben an die Entwicklung. Das gilt auch für die ausführliche Fassung.
4. **Namen wie in der App:** Knöpfe und Einstellungen in Anführungszeichen, in jeder Sprache genau so wie dort.
5. **Einschränkungen dazusagen:** „nur in Deutschland“, „experimentell“, „mit der neuen App“.
6. **Nur, was drin ist.** Nichts ankündigen und nichts nennen, was nicht geprüft wurde.
7. Anrede „du“, kurze Sätze, keine Werbesprache.

## Neuerung

| Teil | Regel |
|---|---|
| `### Titel` | Das Thema in zwei bis sechs Wörtern, ohne Punkt: „Touren zuschneiden“ |
| Erster Absatz | Der Nutzen in ein bis zwei Sätzen, bis etwa 180 Zeichen. Muss allein verständlich sein. Nur Text, kein Link, kein Fett |
| Weitere Absätze | Zwei bis fünf Sätze: wie es geht, wo man es findet, was die Grenzen sind. Wiederholt den ersten Absatz nicht. Fehlt bei kleinen Neuerungen |
| Bild | Jede größere Neuerung hat eins |

Ein Thema ist ein Eintrag, Zusammengehöriges wird zusammengefasst. Etwa zehn Neuerungen sind genug.

## Fix

- Schreibweise **„Fix 1: Text“**, **„Fix 2: Text“** und so weiter, in jeder Sprache „Fix“, je Version ab 1, auch wenn es nur einen gibt.
- Der Text sagt, was falsch war. Was jetzt gilt, steht nur dabei, wenn es nicht offensichtlich ist.
- Der wichtigste Fix steht oben. Ein Fehler, der erst in dieser Version entstanden ist, kommt nicht hinein.

## Bilder

- Aus der fertigen App dieser Version. Sind Inhalte Beispiele, sagt es der Text.
- Keine privaten Daten: keine eigenen Touren, kein eigener Standort, keine Namen und Konten, keine lokale Adresse.
- Ein Bildschirm je Bild, 640 px breit, möglichst unter 40 KB, sprechender Name (`zuschneiden.webp`).
- Das Bild zeigt genau das, was der Titel nennt: Er ist zugleich die Bildbeschreibung.
