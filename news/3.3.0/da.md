# WMap 3.3.0

WMap synkroniserer nu også dine ture direkte med din cloud. Siden for en tur er mere kompakt. Fra nu af kan du se det vigtigste i en ny version, før du opdaterer. Bagefter viser WMap alt det nye, udførligt på en side som denne. Og mange nye ture på én gang står nu med det samme på din liste.

## Nyheder

### Synkroniser ture med din cloud

WMap synkroniserer nu dine ture direkte med Nextcloud, IONOS HiDrive eller en anden WebDAV-tjeneste, også i browseren og uden synkroniseringsprogram.

Under “Sikkerhedskopi og synkronisering” vælger du “Cloud”, skriver adresse, brugernavn og adgangskode og vælger en mappe eller opretter en. Forbinder du den samme mappe på hver enhed, har du de samme ture, bogmærker og indstillinger overalt. Slettede filer ligger der 30 dage endnu i en papirkurv. Forespørgslerne går via WMap-serveren, som ikke gemmer noget af det. En cloud, der kun kan nås på hjemmenetværket, virker derfor ikke. Mappen på enheden er stadig en mulighed, som den var.

![Synkroniser ture med din cloud](cloud.webp)

### Mere kompakt turside

Dato, linjens farve og alle værdier står nu tæt sammen, og kurverne følger lige efter. Alle andre ture på kortet er kun blegt grå.

Øverst står dato, sportsgren, kilde og tags, derunder smalle felter med alle værdier. I stedet for skridtfrekvensen ser du ved gang og løb det samlede antal skridt, ved roning og padling tagene og ved svømning svømmetagene. WMap beregner dem ud fra frekvensen, så dit ur kan afvige lidt. Ved ski og snowboard står nedkørslen i højdemeter. “Sammenlign med 4 ture” findes nu under omgangene. I en sammenligning viser kortet kun de sammenlignede ture: din i blåt, den du trykker på i orange, resten i gråt.

![Mere kompakt turside](tourseite.webp)

### Mange nye ture med det samme

Nye ture fra mappen og fra Health Connect står med det samme på listen, også 150 på én gang. De indlæses i baggrunden, og meget hurtigere.

Tryk på en tur, som WMap endnu ikke har indlæst, så hentes netop den og vises. Ved mange nye filer spørger WMap med det samme, om alle skal overtages, i stedet for at læse alt først. Fra Health Connect kommer ruterne først, puls og frekvens følger efter.

![Mange nye ture med det samme](viele-touren.webp)

### Se nyhederne, før du opdaterer

Beskeden om en ny version nævner de vigtigste nyheder på dit sprog. Efter opdateringen ser du dem alle, udførligt med billeder, hvis du vil.

Som før åbner der en besked, så snart der er en ny version. Det nye er de tre vigtigste overskrifter i den, også hvis du har sprunget flere versioner over. Efter opdateringen åbner hele listen. Derfra fører “Udførligt med billeder” til siden om versionen, og pilen øverst til venstre fører tilbage.

![Se nyhederne, før du opdaterer](hinweis.webp)

### Mere overskuelige nyheder

Først nyhederne med det vigtigste øverst, derefter fejlrettelserne.

Fejlrettelserne er nummereret, så du nemt finder dem igen på den udførlige side. På computeren har den udførlige side en oversigt til venstre, som fører dig direkte til hvert punkt.

## Fejlrettelser

- **Fix 1:** “Senere” virker nu med det samme: Beskeden om en ny version kom før op til tre gange i træk.
- **Fix 2:** GPX-filer, hvor turen ikke har noget navn, kunne ikke indlæses.
