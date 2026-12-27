# WMap 3.2.0

Den här versionen visar menyer, foton och bränslepriser direkt på platsen, hittar buss- och tåglinjer och ger nya verktyg för dina turer. Restauranger, priser och turer på bilderna är exempel.

## Nyheter

### Menyer i appen

”Meny” står på platsen bredvid ”Webbplats” och öppnar rätterna i en egen panel med sökning och avsnitt.

WMap läser menyn från restaurangens webbplats. Menyer i PDF läses också av, och originalet finns bredvid. Består en meny bara av bilder känner WMap igen texten på din enhet. Avläsningen av PDF är fortfarande experimentell, så rätter och priser kan avvika. Kan WMap inte läsa en meny leder en knapp till webbplatsen.

![Menyer i appen](speisekarte.webp)

### Sök buss- och tåglinjer

Sök till exempel ”Göttingen Bus 154” eller ”Prag Tram 22”: du ser sträckningen på kartan och nästa avgångar från din hållplats.

Högst upp byter du riktning. Har linjen olika mål eller vägar väljer du ett av dem. Trycker du på en avgång ser du hela resan. Även avgångarna de följande dagarna går att se.

![Sök buss- och tåglinjer](linien.webp)

### Buss och tåg i många länder

Avgångar, turernas förlopp och förbindelser finns nu även i nästan hela Europa, USA och många andra länder.

Tidtabellerna kommer från Transitous, ett fritt gemenskapsprojekt.

### Foton och bilder till platser

Sevärdheter, torg och vandringsleder visar fria foton, medan restauranger, butiker, hotell och museer visar bilder från sin egen webbplats.

Tryck på en bild för att se den stor och bläddra vidare. Vid de fria fotona står namn och licens. Appens översikt nämner alla datakällor.

![Foton och bilder till platser](fotos.webp)

### Öppettider med helgdagar

Du ser de kommande sju dagarna med datum, även helgdagar, i nästan hela Europa, USA och Kanada.

Saknas uppgift för en helgdag står det där. I en egen dialogruta anger du tider, även för enskilda helgdagar, semester och ändringar med kort varsel, varje år eller bara den här gången. Sådana dagar visar platsen upp till två månader i förväg.

![Öppettider med helgdagar](oeffnungszeiten.webp)

### Tydligare platser

Rutt, Dela och Spara syns direkt, allt annat finns bakom pilen.

Saknas öppettider eller menyn kan du lägga in eller föreslå dem direkt där. Trycker du länge på ett hus visas adressen direkt, utan väntetid.

### Bränslepriser och laddstationer

Bränslepriser finns nu även i Frankrike, Österrike, Spanien, Italien, Slovenien, Island och Mexiko. Laddstationer går att filtrera på ”från 50 kW”.

Effekt och lediga laddpunkter visas även längs rutten och i bilen. Om en laddare är ledig visar WMap bara i Tyskland. Från bensinstationerna kommer du direkt till laddstationerna, och sökningen förstår även ”elbilsladdning” och ”snabbladdare”.

![Bränslepriser och laddstationer](spritpreise.webp)

### Avstängningar och vägarbeten

Avstängda vägar utanför motorvägen ser du som ett lager på kartan och längs din rutt, där med ”Kör förbi”.

Det finns för stora delar av Tyskland, Nederländerna, Belgien, Luxemburg, Frankrike, Finland och Litauen.

![Avstängningar och vägarbeten](sperrungen.webp)

### Upptäck leder och få förslag på rundturer

”Upptäck” visar tid, stigning och höjdprofil redan före start. ”Föreslå en rundtur” hittar tre rundturer med önskad längd.

För lederna står även andelen obelagd väg, parkering och hållplats vid starten och om du redan har gått leden. ”Starta” leder dig dit, ”Spara” sparar leden. Rundturer finns i turplaneraren för gång, cykel och bil. Om du kommer fram efter solnedgången säger WMap till, och planeraren visar när du senast måste ge dig av.

![Upptäck leder och få förslag på rundturer](runden.webp)

### Beskär och färglägg inspelade turer

Klipp bort början och slut, dela eller foga ihop spår och ta bort GPS-hopp. Linjen kan färgas efter fart, lutning, puls eller höjd.

Originalet går alltid att återställa. Förklaringen visar de verkliga värdena. Filtret i ”Mina turer” visar åter ”Alla typer”, och spår utan typ (”GPX”) går att filtrera för sig.

![Beskär och färglägg inspelade turer](zuschneiden.webp)

### Android Auto: bokmärken i sökningen

Dina första bokmärken finns direkt i bilens sökning och leder till rutten med ett tryck.

## Rättningar

- **Fix 1:** I diagrammet för en tur hamnade värderutan fel efter rullning, och hela sidan gick att skjuta i sidled.
- **Fix 2:** ”Uppdatera” avbröts ibland med ”Det gick inte att ladda”, trots att den nya versionen var klar.
