# WMap 3.3.0

WMap synchronizuje teraz trasy także bezpośrednio z twoją chmurą. Strona trasy jest bardziej zwarta. Od teraz jeszcze przed aktualizacją zobaczysz, co najważniejszego przynosi nowa wersja. Potem WMap pokaże wszystkie nowości, dokładnie na stronie takiej jak ta. Do tego wiele nowych tras naraz pojawia się na liście od razu.

## Nowości

### Synchronizacja tras z chmurą

WMap synchronizuje teraz trasy bezpośrednio z Nextcloud, IONOS HiDrive lub inną usługą WebDAV, także w przeglądarce i bez programu do synchronizacji.

W sekcji „Kopia zapasowa i synchronizacja” wybierz „Chmura”, podaj adres, nazwę użytkownika i hasło, a potem wybierz folder albo utwórz nowy. Gdy na każdym urządzeniu połączysz ten sam folder, wszędzie masz te same trasy, zakładki i ustawienia. Usunięte pliki leżą tam jeszcze 30 dni w koszu. Zapytania przechodzą przez serwer WMap, który niczego z nich nie zapisuje. Dlatego chmura dostępna tylko w sieci domowej nie zadziała. Folder na urządzeniu nadal jest możliwy, tak jak wcześniej.

![Synchronizacja tras z chmurą](cloud.webp)

### Bardziej zwarta strona trasy

Data, kolor linii i wszystkie wartości są teraz blisko siebie, a zaraz pod nimi wykres. Pozostałe trasy na mapie są tylko bladoszare.

Na górze są data, sport, źródło i tagi, a pod nimi wąskie kafelki ze wszystkimi wartościami. Zamiast tempa kroków przy chodzeniu i bieganiu widzisz łączną liczbę kroków, przy wiosłowaniu pociągnięcia, a przy pływaniu ruchy. WMap oblicza je z tempa, więc zegarek może podać nieco inną liczbę. Przy nartach i snowboardzie widać zjazd w metrach. „Porównaj z 4 trasy” znajdziesz teraz pod okrążeniami. W porównaniu mapa pokazuje tylko porównywane trasy: twoją na niebiesko, dotkniętą na pomarańczowo, pozostałe na szaro.

![Bardziej zwarta strona trasy](tourseite.webp)

### Wiele nowych tras od razu na liście

Nowe trasy z folderu i z Health Connect pojawiają się na liście od razu, nawet 150 naraz. Wczytują się w tle, i to znacznie szybciej.

Dotknij trasy, której WMap jeszcze nie wczytał, a pobierze dokładnie ją i pokaże. Przy wielu nowych plikach WMap od razu pyta, czy dodać wszystkie, zamiast najpierw wszystko czytać. Z Health Connect najpierw przychodzą trasy, potem tętno i kadencja.

![Wiele nowych tras od razu na liście](viele-touren.webp)

### Zobacz nowości przed aktualizacją

Powiadomienie o nowej wersji podaje najważniejsze nowości w Twoim języku. Po aktualizacji zobaczysz wszystkie, a jeśli chcesz, dokładnie ze zdjęciami.

Tak jak dotąd, gdy pojawi się nowa wersja, otwiera się powiadomienie. Nowością są trzy najważniejsze nagłówki w środku, także po pominięciu kilku wersji. Po aktualizacji otwiera się cała lista. Stamtąd „Szczegóły ze zdjęciami” prowadzi na stronę wersji, a strzałka w lewym górnym rogu z powrotem.

![Zobacz nowości przed aktualizacją](hinweis.webp)

### Czytelniejsze nowości

Najpierw nowości, od najważniejszej, potem poprawki.

Poprawki są ponumerowane, więc łatwo je odnaleźć na stronie ze szczegółami. Na komputerze strona ze szczegółami ma po lewej spis, który prowadzi prosto do każdego punktu.

## Poprawki

- **Fix 1:** „Później” działa teraz od razu: powiadomienie o nowej wersji pojawiało się nawet trzy razy z rzędu.
- **Fix 2:** Plików GPX, w których trasa nie ma nazwy, nie można było wczytać.
