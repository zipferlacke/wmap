# WMap 2.3.1

Ta wersja przejmuje trasy z Twojego zegarka razem z tętnem i okrążeniami oraz upraszcza połączony folder.

## Nowości

### Otwieranie plików FIT

WMap czyta pliki FIT z urządzeń Garmin, Zepp i innych, z tętnem, kadencją i okrążeniami z zegarka.

W nowej aplikacji działa to także przez „Otwórz za pomocą” i „Udostępnij”. Jeśli trasa zawiera waty, zobaczysz też moc.

![Otwieranie plików FIT](leistung.webp)

### Najpierw podgląd, potem zapis

Po otwarciu pliku najpierw tylko oglądasz trasę. Potem zapisujesz ją jako nagraną lub zaplanowaną.

Jeśli taka trasa już istnieje, decydujesz, co wziąć z pliku: przebieg, tętno, kadencję czy okrążenia.

![Najpierw podgląd, potem zapis](zusammenfuehren.webp)

### Wiele plików naraz

Wybierz kilka plików GPX i FIT lub przeciągnij je na „Moje trasy”: WMap zapyta tylko raz o wszystkie.

Możesz wszędzie przyjąć dokładniejsze dane albo ustawić każdy plik osobno. To samo pytanie pojawia się przy uruchomieniu, gdy masz trasę podwójnie, na przykład z zegarka i telefonu.

![Wiele plików naraz](dateien.webp)

### Prostszy połączony folder

Wrzuć pliki GPX i FIT w dowolne miejsce w folderze. WMap zapyta, co z nimi zrobić, i uporządkuje je według lat i miesięcy.

Dane leżą teraz bezpośrednio w wybranym folderze, a nie w podfolderze „WMap”; przeniesienie następuje samo przy pierwszej synchronizacji. Pliki FIT pozostają plikami FIT. To, co nie jest trasą lub nie daje się odczytać, trafia do „Unbekannte Dateien” i jest usuwane po 30 dniach. Przy innych plikach, jak zdjęcia czy PDF, WMap najpierw raz pyta.

![Prostszy połączony folder](ordner.webp)

### Udostępnianie tras

Udostępnij trasę jako krótki link lub jako plik.

Link jest ważny 30 dni i tak długo trasa leży na serwerze WMap. Jako plik wyślesz ją lub pobierzesz w formacie GPX albo FIT. Kopia zapasowa ZIP też może zawierać GPX lub FIT.

### Okrążenia i wykresy

„Moje trasy” pokazują okrążenia z zegarka, a wykresy otworzysz na pełnym ekranie.

Na mapie wolne tempo jest teraz zielone, a szybkie czerwone.

### Więcej widać podczas nawigacji

Mapa nie przybliża się już tak mocno i na prostych odcinkach pokazuje więcej.

### Mniej uprawnień

W nowej aplikacji Health Connect nie potrzebuje już dostępu do prędkości.

### Android Auto: dziennik jazdy

Jeśli mapa w samochodzie się zacina, w nowej aplikacji możesz włączyć dziennik w ustawieniach.

Plik po jeździe znajdziesz w Download/WMap. Pomaga w szukaniu błędu.

## Poprawki

- **Fix 1:** Przy nagrywaniu z wyłączonym ekranem przepadał przebieg trasy. Potrzebna jest nowa aplikacja.
- **Fix 2:** Linki do map z innych aplikacji otwierały na telefonie tylko WMap, bez miejsca. Potrzebna jest nowa aplikacja.
- **Fix 3:** Napis „Synchronizuję …” zostawał po synchronizacji z folderem.
- **Fix 4:** Ustawienia w folderze nadpisywały się nawzajem między kilkoma urządzeniami.
- **Fix 5:** Dymek na wykresie był słabo czytelny w ciemnym motywie.
