# WMap 2.1.0

WMap działa teraz w Android Auto, ułatwia współtworzenie mapy i daje więcej możliwości przy nagranych trasach.

## Nowości

### WMap w Android Auto

Wyszukiwanie, trasa, „Moje trasy” i miejsca w pobliżu są teraz także na ekranie w samochodzie, razem z nawigacją głosową.

Dotykaj miejsc na mapie albo szukaj parkingów i stacji paliw w pobliżu. Widok miejsca od razu wyznacza trasę, a inną wybierzesz na mapie. Po drodze WMap na życzenie zadaje krótkie pytania o miejsca.

![WMap w Android Auto](auto.webp)

### Cel to parking

Gdy jedziesz samochodem do sklepu lub lokalu, trasa kończy się na parkingu tuż przed nim.

Dotyczy to miejsc, przy których jest publiczny parking. Pinezka zostaje przy sklepie, a „P” oznacza koniec jazdy.

### Łatwiejsze współtworzenie

Krótkie pytania o miejsca pojawiają się podczas nawigacji lub na końcu jazdy. Które mają się pojawiać, ustawisz w ustawieniach w „W drodze”.

Prostsza jest też edycja miejsc: okno pokazuje tylko to, co pasuje do danego rodzaju.

### Więcej możliwości nagranych tras

Trasy mają kolor swojej dyscypliny lub własny, starsze są bledsze. Lata i pojedyncze trasy można ukryć.

Możesz przejść trasę ponownie z nawigacją, otworzyć ją jako plan i udostępnić razem z tętnem. Zdublowane trasy, na przykład z zegarka i telefonu, połączysz w „Kopia zapasowa i synchronizacja” i wybierzesz, który przebieg i które dane o zdrowiu zostają.

![Więcej możliwości nagranych tras](tour.webp)

### Nagrywanie podczas nawigacji

Przy starcie trasy WMap pyta, czy ją nagrywać. W nawigacji służy do tego przycisk z pauzą i zakończeniem.

### Otwieranie plików GPX

Otwieraj pliki GPX w WMap jako trasę nagraną lub zaplanowaną, na komputerze także przez przeciągnięcie.

### Wszystko na drogę w „Offline”

Nowa strona w przeglądzie pokazuje, co jest na urządzeniu bez sieci: mapy, trasy i mapy nawigacji.

Przy połączonym folderze w aplikacji zostaje tylko ostatni miesiąc i to, co oznaczysz jako „dostępna offline”. Starsze trasy leżą w folderze. Okres możesz ustawić. Również ostatni widok mapy trafia przez folder na Twoje pozostałe urządzenia.

### Linki i skróty

Udostępnione miejsca i trasy otwierają się od razu w aplikacji na Androida, a w komunikatorach pokazują logo i opis.

W Androidzie i Linuksie „Zaplanuj trasę”, „Nagrywaj” i „Moje trasy” są dostępne z ikony aplikacji.

### Numery wyników i szersze trasy

Na każdej liście wyników przy nazwie jest numer, ten sam znajdziesz na mapie. Trasy i alternatywy lepiej widać.

![Numery wyników i szersze trasy](treffer.webp)

### Spokojniejszy GPS i mniej baterii

Pozycja mniej skacze podczas nawigacji, a WMap zużywa ogólnie mniej energii.

Obraz w obrazie pokazuje już tylko to, co najważniejsze: mapę z Twoją pozycją, strzałkę i odległość.

## Poprawki

- **Fix 1:** W aplikacji na Androida nawigacja zgłaszała brak GPS, choć sygnał był, i brakowało komunikatów głosowych.
- **Fix 2:** Aplikacja na Androida po pewnym czasie przestawała reagować („Strona internetowa niedostępna”).
- **Fix 3:** Podczas postoju pozycja wędrowała, a prędkość nie wynosiła 0.
- **Fix 4:** Wyszukiwanie kategorii i miejsc wzdłuż trasy w aplikacjach nie dawało wyników lub trwało długo.
- **Fix 5:** Trasy usunięte na jednym urządzeniu wracały przez folder z innych urządzeń.
- **Fix 6:** Synchronizacja z folderem dodawała trasy z Health Connect po kilka razy i zaczynała się od nowa przy każdej zmianie strony.
- **Fix 7:** Po uruchomieniu mapa bywała mała i schowana w rogu.
- **Fix 8:** Drobne błędy wyświetlania przy przyciskach w nawigacji, długich odpowiedziach i udostępnionych trasach.
