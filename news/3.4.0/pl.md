# WMap 3.4.0

Ta wersja porządkuje „Moje trasy”, pokazuje ostre zdjęcia lotnicze w 14 kolejnych krajach i pozwala tworzyć i udostępniać własne mapy. Do tego motywy, bezpośrednie połączenie z twoją chmurą i rozszerzenia, które zbudujesz samodzielnie. Mapa pojawia się też szybciej, a domy w Niemczech mają swoje prawdziwe dachy.

## Nowości

### Przejrzystsza lista tras

U góry „Moich tras” są teraz tylko wyszukiwanie, filtr i „+”. Nagrane trasy są ułożone według lat i miesięcy.

W filtrze są sortowanie, rodzaj, tag, okres i to, co widać na mapie. Pod „+” są nagrywanie, planowanie i import. Trzy kropki przy każdej trasie ukrywają ją na mapie, zmieniają nazwę, udostępniają lub usuwają.

![Przejrzystsza lista tras](touren.webp)

### Mapa pojawia się szybciej, także przy słabej sieci

To, co jest już na urządzeniu, pojawia się od razu. Przy słabej sieci najpierw wczytuje się płaska mapa, potem cała reszta.

Najpierw widzisz ogólną mapę z większymi drogami i nazwami miejscowości, potem wszystkie ulice i sklepy, a na końcu rzeźbę terenu. Budynki 3D i widok pochylony wracają same, gdy sieć znów jest dobra. Kafelki rzadziej pobierają się podwójnie, a zapisane pozostają ważne po aktualizacji mapy.

![Mapa pojawia się szybciej, także przy słabej sieci](netz.webp)

### Prawdziwe dachy i wysokości w Niemczech

Z bliska mapa pokazuje domy z kształtem dachu i wysokością z danych niemieckich urzędów geodezyjnych.

Wczytują się, gdy sieć jest dobra, i zastępują proste bryły, także na zdjęciu lotniczym i w widoku ulicy. W sieci komórkowej tylko, jeśli zezwolono tam na 3D, bo w centrach miast to kilka megabajtów. Dane pochodzą z basemap.de.

### Widok ulicy z elewacjami

W widoku ulicy domy mają teraz okna, drzwi i witryny. Są narysowane i nie odpowiadają rzeczywistości.

Dlatego u góry obrazu zawsze jest o tym informacja. Garaże i szopy pozostają bez okien. Nazwy sklepów są napisane nad witryną, a większe drogi mają linię środkową.

Na komputerze możesz też latać: spacja w górę, Shift w dół, można też patrzeć pionowo w dół. Zastępuje to „Lot” w menu. Naciśnij dwa razy W i przytrzymaj, aby poruszać się szybciej. Nie da się już przechodzić przez ściany domów. Widać też płoty i żywopłoty, jeśli są w OpenStreetMap.

![Widok ulicy z elewacjami](umsehen.webp)

### Zdjęcia lotnicze w 14 kolejnych krajach

Po przybliżeniu „Satelita” pokazuje teraz ostre urzędowe zdjęcia lotnicze także w 14 krajach poza Niemcami.

Są to Austria, Belgia, Czechy, Francja, Hiszpania, Holandia, Luksemburg, Polska, Portugalia, Szwajcaria i USA, bez odległych obszarów, takich jak terytoria zamorskie czy Alaska. Do tego dochodzą RPA, w Kanadzie Ontario, Quebec, Nowy Brunszwik i Saskatchewan, w Australii Nowa Południowa Walia, Queensland i Tasmania oraz Reunion i Majotta. Daleka północ Ontario i Quebecu nie jest objęta. Wszędzie indziej i po oddaleniu widzisz jak dotąd zdjęcie satelitarne.

### Zdjęcie satelitarne według roku

W „Warstwy” wybierasz rok dla „Satelita”, od 2016 do 2025. „Najostrzejsze” pokazuje jak dotąd zdjęcia lotnicze tam, gdzie są.

Zdjęcie satelitarne w „Najostrzejsze” ma teraz inne źródło i może wyglądać nieco inaczej. Konkretny rok pokazuje tylko zdjęcie satelitarne, około 10 metrów na piksel; roku 2017 nie ma.

### Udostępnianie własnych map

Utwórz mapę z własnymi punktami, na przykład na pchli targ, i udostępnij ją jako link lub kod QR.

Każdy punkt ma tytuł, opis, kolor, jeden z ponad 3000 symboli i opcjonalnie przycisk z linkiem. Znajdziesz to w „Warstwach” i „Rozszerzeniach”. Mapa mieści się w samym linku albo pochodzi z twojej chmury, GitHuba lub twojej strony i jest wtedy zawsze aktualna. Jeśli serwer stoi u ciebie w domu, możesz ukryć jego adres. To, co udostępniają ci inni, znajdziesz w „Rozszerzeniach”. Udostępnione nagrania tras można teraz tylko oglądać. Można otwierać mapy z Google My Maps, KML, CSV i GeoJSON.

![Udostępnianie własnych map](teilen.webp)

### Wszystko, co udostępniasz, na jednej stronie

„Udostępnione przeze mnie” pokazuje mapy, trasy i nagrania, które inni widzą przez twój link, oraz jak często są otwierane.

Stronę znajdziesz w przeglądzie. Widać tam też, jak długo link jest ważny i ile miejsca zajmuje w WMap. Trzy kropki pozwalają zakończyć udostępnianie. Lista zawiera to, co udostępniono z tego urządzenia. Starszych krótkich linków na niej nie ma.

![Wszystko, co udostępniasz, na jednej stronie](geteilt.webp)

### Motywy aplikacji

W „Rozszerzenia” › „Motywy” wybierzesz inny wygląd lub stworzysz własny, osobno dla trybu jasnego i ciemnego.

Można ustawić kolory, narożniki, odstępy, czcionkę i kolor trasy. Własny motyw przekażesz jako link lub plik albo udostępnisz w katalogu.

![Motywy aplikacji](themes.webp)

### Chmura bez pośrednika

W nowej aplikacji WMap synchronizuje się bezpośrednio z twoją chmurą, nawet jeśli jest dostępna tylko w domu.

Dane logowania i trasy nie przechodzą już wtedy przez serwer WMap. W przeglądarce nadal jest potrzebny, ale nic się tam nie zapisuje. Twoje mapy też są teraz w synchronizacji, w folderze „Karten”.

### Trasy narciarskie i linie kolejowe

Nowe w „Rozszerzeniach”: trasy zjazdowe, biegowe, skiturowe i saneczkowe oraz linie kolejowe z osobnym kolorem dla każdego rodzaju.

Kolej, wąskotorówka, metro i tramwaj są od siebie odróżnione, tunele są przerywane.

### Pobieranie wycinka mapy

Widoczna część mapy jest teraz dostępna jako ZIP: jako obraz, z danymi wysokości lub jedno i drugie, ze współrzędnymi i licencjami.

Znajdziesz to na samym dole w „Warstwy”. Przeciągnij narożniki ramki, aby ją dopasować. Przy każdym widać współrzędne, możesz je też podać dokładnie. Wybrane jest to, co masz teraz na mapie, a dodane warstwy od razu pojawiają się w podglądzie. Przy każdej warstwie widać, od kogo pochodzi i jak możesz jej używać; to samo jest w pliku ZIP i, jeśli chcesz, na dole obrazu. Jakość obrazu ustawiasz poziomem powiększenia: im większy wycinek, tym mniej dokładny jest najwyższy poziom. Dane wysokości to GeoTIFF w metrach, a wszystkie cztery narożniki są zapisane w stopniach, UTM i MGRS, dzięki czemu programy takie jak QGIS umieszczają wszystko poprawnie.

![Pobieranie wycinka mapy](ausschnitt.webp)

### Rozszerzenia, własne i bezpieczne

Wtyczki to teraz rozszerzenia: twórz własne, wczytuj je z GitHuba, a nawet zastępuj karty w Moich trasach.

Każde działa w izolacji. Przed włączeniem WMap pokazuje, co mu wolno. To, które widzi twoje trasy, nie ma internetu. Starsze rozszerzenia z własnym kodem trzeba dostosować. Nie musisz ich publikować: umieść je w folderze na urządzeniu lub w swojej chmurze, a każdy, kto go połączy, będzie miał te same.

![Rozszerzenia, własne i bezpieczne](erweiterungen.webp)

### WMap na twojej stronie

Pokaż na swojej stronie mapę z wyszukiwaniem i trasą do ciebie.

Kod znajdziesz na samym dole „Rozszerzeń”. Jeśli budujesz sam z MapLibre, dostaniesz tam też mapę, satelitę, budynki 3D i rzeźbę terenu do własnej mapy.

### Przejrzystsze warstwy

W „Warstwach” są teraz tylko „Mapa”, „Satelita” i „Rozejrzyj się” (beta), rzeźba terenu, budynki 3D i to, co sam dodasz.

Menu jest teraz tuż obok przycisku, więc podczas przełączania widzisz mapę. Jeśli masz dużo warstw, pokazuje tylko włączone i ostatnio używane. „Wszystkie warstwy” otwiera pełną listę z wyszukiwaniem.

Szlaki piesze, rowerowe, rower górski, trasy narciarskie i linie kolejowe aktywujesz w „Rozszerzeniach”, a potem włączasz i wyłączasz w menu warstw. To, co było włączone, zostaje włączone. „Piesze i rower” nie ma już osobnego przełącznika: przy szlakach pieszych, rowerowych lub rowerze górskim duże drogi same przygasają.

### Zamknięcia i roboty drogowe zawsze na mapie

Zamknięcia i roboty drogowe widać teraz zawsze na mapie, gdy wystarczająco ją przybliżysz.

Nie ma już do tego przełącznika. Dotknij znaku, aby zobaczyć powód, termin i objazd. Zgłoszenia obejmują części Niemiec, Holandię, Belgię, Francję i kilka innych obszarów.

### Kolor linii podczas planowania

Planując trasę, wybierasz na samej górze, jak pokolorowana jest linia.

Do wyboru są nachylenie, wysokość, nawierzchnia, typ drogi lub jeden kolor. Dotąd było to pod trzema kropkami.

Po najechaniu na wykres wysokości widać też, co oznacza kolor w tym miejscu, na przykład żwir albo nachylenie 8 %. Zaplanowane trasy otwierają się też znacznie szybciej: cały przebieg jest teraz zapisany, a na nowo obliczane są tylko odcinki, na których przesuwasz punkty.

### Wyłączanie budynków 3D

Przyciskiem „Budynki 3D” w „Warstwy” wyłączasz domy. Mapa jest wtedy całkiem płaska, także na zdjęciu satelitarnym.

## Poprawki

- **Fix 1:** Zmiana folderu najpierw pobierała wszystko ze starego, zanim można było wybrać nowy. W nowej aplikacji widać też ścieżkę folderu.
- **Fix 2:** Gdy podczas synchronizacji dochodziła trasa, lista przeskakiwała, a lata rozwijały się lub zwijały.
- **Fix 3:** Miejsca z kategorii i linie autobusowe często się nie wczytywały, bo serwery były przeciążone. Doszedł kolejny serwer i pamięć podręczna.
- **Fix 4:** Gdy podczas synchronizacji brakowało jednego pliku w folderze, wszystko się przerywało. Teraz jest pomijany, a strona podaje jego nazwę.
- **Fix 5:** W widoku nagranej trasy jej prawy brzeg był na telefonie zasłonięty przyciskami mapy. Teraz jest tam wolne miejsce.
- **Fix 6:** Gdy pamięć była pełna, WMap usuwał najstarsze nagrane trasy bez pytania. Teraz najpierw pyta.
- **Fix 7:** W widoku ulicy brakowało kształtów dachów z OpenStreetMap i wszystkie dachy były płaskie.
- **Fix 8:** W widoku ulicy droga tuż przed tobą była o wiele za szeroka, a dalej za wąska, domy unosiły się nad ziemią, a szyldy wisiały za nisko.
- **Fix 9:** Po większym oddaleniu mapy brakowało numerów autostrad i dróg krajowych.
- **Fix 10:** Kolorowe linie, takie jak roboty na autostradzie i trasy, zakrywały numery dróg i nazwy miejscowości. Teraz napisy są czytelne.
- **Fix 11:** W aplikacji na Androida nawigacja zawsze mówiła niemieckim głosem, także w innych językach. W nowej aplikacji mówi w języku WMap.
