# WMap 2.3.1

Den här versionen hämtar turer från din klocka med puls och varv och gör den anslutna mappen enklare.

## Nyheter

### Öppna FIT-filer

WMap läser FIT-filer från Garmin, Zepp och andra, med puls, kadens och klockans varv.

Med den nya appen går det även via ”Öppna med” och ”Dela”. Innehåller en tur wattvärden ser du också effekten.

![Öppna FIT-filer](leistung.webp)

### Titta först, spara sedan

Öppnar du en fil får du först bara titta på turen. Sedan sparar du den som inspelad eller planerad tur.

Finns turen redan bestämmer du vad som tas från filen: sträcka, puls, kadens eller varv.

![Titta först, spara sedan](zusammenfuehren.webp)

### Flera filer på en gång

Välj flera GPX- och FIT-filer eller dra dem till ”Mina turer”: WMap frågar bara en gång för alla.

Du kan ta de noggrannare uppgifterna överallt eller ställa in varje fil för sig. Samma fråga kommer vid start om du har en tur dubbelt, till exempel från klocka och mobil.

![Flera filer på en gång](dateien.webp)

### Enklare ansluten mapp

Lägg GPX- och FIT-filer var som helst i mappen. WMap frågar vad som ska göras med dem och sorterar dem efter år och månad.

Dina data ligger nu direkt i den valda mappen i stället för i undermappen ”WMap”, och flytten sker av sig själv vid första synkningen. FIT-filer förblir FIT-filer. Det som inte är en tur eller inte går att läsa hamnar i ”Unbekannte Dateien” och raderas efter 30 dagar. För andra filer som foton eller PDF frågar WMap en gång först.

![Enklare ansluten mapp](ordner.webp)

### Dela turer

Dela en tur som kort länk eller som fil.

Länken gäller i 30 dagar, och så länge ligger turen på WMap-servern. Som fil skickar eller laddar du ner den i formatet GPX eller FIT. Även ZIP-säkerhetskopian finns med GPX eller FIT.

### Varv och diagram

”Mina turer” visar klockans varv, och diagram kan öppnas i helskärm.

På kartan är långsamt tempo nu grönt och snabbt rött.

### Bättre överblick vid navigering

Kartan zoomar inte längre in lika mycket och visar mer på fria sträckor.

### Färre behörigheter

Med den nya appen behöver Health Connect inte längre åtkomst till hastighet.

### Android Auto: körlogg

Om kartan hänger sig i bilen kan du med den nya appen slå på en logg i inställningarna.

Filen ligger efter körningen under Download/WMap och hjälper vid felsökningen.

## Rättningar

- **Fix 1:** Inspelning med släckt skärm tappade sträckan. Du behöver den nya appen.
- **Fix 2:** Kartlänkar från andra appar öppnade bara WMap i mobilen, inte platsen. Du behöver den nya appen.
- **Fix 3:** ”Synkar …” stod kvar efter synkningen med mappen.
- **Fix 4:** Inställningarna i mappen skrev över varandra mellan flera enheter.
- **Fix 5:** Rutan i diagrammet var svårläst i mörkt tema.
