# WMap 3.4.0

Den här versionen städar upp ”Mina turer”, visar skarpa flygbilder i 14 länder till och låter dig skapa och dela egna kartor. Dessutom kommer teman, en direkt väg till ditt moln och tillägg som du kan bygga själv. Kartan visas också snabbare, och i Tyskland har husen sina riktiga tak.

## Nyheter

### Tydligare lista över turer

Överst i ”Mina turer” finns nu bara sök, filter och ”+”. Inspelade turer är sorterade efter år och månad.

I filtret finns sortering, typ, tagg, period och vad kartan visar. Under ”+” finns inspelning, planering och import. De tre prickarna vid varje tur döljer den på kartan, byter namn på, delar eller tar bort den.

![Tydligare lista över turer](touren.webp)

### Kartan visas snabbare, även med dåligt nät

Det som redan finns på enheten visas direkt. Med dåligt nät kommer den platta kartan först och allt annat efteråt.

Först ser du en grov karta med större vägar och ortnamn, sedan alla vägar och butiker och till sist reliefen. 3D-byggnader och den lutade vyn kommer tillbaka av sig själva när nätet är bra igen. Kartrutor hämtas mer sällan två gånger, och sparade gäller fortfarande efter en uppdatering av kartan.

![Kartan visas snabbare, även med dåligt nät](netz.webp)

### Riktiga tak och höjder i Tyskland

På nära håll visar kartan hus med takform och höjd från de tyska lantmäterierna.

De laddas när nätet är bra och ersätter de enkla klossarna, även på flygbilden och i gatuvyn. I mobilnätet bara om du har tillåtit 3D där, för i stadskärnor är det flera megabyte. Uppgifterna kommer från basemap.de.

### Gatuvy med fasader

I gatuvyn har husen nu fönster, dörrar och skyltfönster. De är ritade och stämmer inte med verkligheten.

Därför står det alltid en anmärkning överst i bilden. Garage och skjul har inga fönster. Butikernas namn står ovanför skyltfönstret, och större vägar har en mittlinje.

På datorn kan du också flyga: mellanslag uppåt, Skift nedåt, och du kan titta rakt ner. Det ersätter ”Flyg” i menyn. Tryck två gånger på W och håll kvar för att komma fram snabbare. Det går inte längre att gå genom husväggar. Staket och häckar syns nu också, om de finns i OpenStreetMap.

![Gatuvy med fasader](umsehen.webp)

### Flygbilder i 14 länder till

När du zoomar in visar ”Satellit” nu även skarpa officiella flygbilder i 14 länder utanför Tyskland.

Det är Belgien, Frankrike, Luxemburg, Nederländerna, Polen, Portugal, Schweiz, Spanien, Tjeckien, USA och Österrike, utan avlägsna områden som utomeuropeiska territorier eller Alaska. Dessutom Sydafrika, i Kanada Ontario, Québec, New Brunswick och Saskatchewan, i Australien New South Wales, Queensland och Tasmanien samt Réunion och Mayotte. Längst i norr i Ontario och Québec saknas de. Överallt annars, och när du zoomar ut, ser du satellitbilden som förut.

### Satellitbild efter år

Under ”Lager” väljer du året för ”Satellit”, från 2016 till 2025. ”Skarpaste” visar som förut flygbilder där de finns.

Satellitbilden under ”Skarpaste” har nu en annan källa och kan se lite annorlunda ut. Ett visst år visar bara satellitbilden med ungefär 10 meter per pixel; 2017 finns inte.

### Dela egna kartor

Skapa en karta med egna punkter, till exempel för en loppmarknad, och dela den som länk eller QR-kod.

Varje punkt har titel, beskrivning, färg, en av över 3000 symboler och, om du vill, en knapp med länk. Du hittar det under ”Lager” och ”Tillägg”. Kartan ligger i själva länken eller kommer från ditt moln, GitHub eller din webbplats och är då alltid aktuell. Står servern hemma hos dig kan du dölja adressen. Det som andra delar med dig finns under ”Tillägg”. Delade inspelningar av en tur går nu bara att titta på. Kartor från Google My Maps, KML, CSV och GeoJSON går att öppna.

![Dela egna kartor](teilen.webp)

### Allt du delar på en sida

”Delat av mig” visar alla kartor, turer och inspelningar som andra ser via en länk från dig, och hur ofta de öppnas.

Du hittar sidan i översikten. Där står också hur länge en länk gäller och hur mycket plats den tar hos WMap. Med de tre prickarna slutar du dela. Listan visar det du delat från den här enheten. Äldre korta länkar är inte med.

![Allt du delar på en sida](geteilt.webp)

### Teman för appen

Under ”Tillägg” › ”Teman” väljer du ett annat utseende eller bygger ditt eget, var för sig för ljust och mörkt.

Färger, hörn, avstånd, typsnitt och ruttens färg går att ställa in. Dela ditt tema som länk eller fil, eller erbjud det i katalogen.

![Teman för appen](themes.webp)

### Molnet utan omväg

Med den nya appen synkar WMap direkt med ditt moln, även om det bara går att nå hemma.

Dina inloggningsuppgifter och turer går då inte längre via WMap-servern. I webbläsaren behövs den fortfarande, men inget sparas där. Dina egna kartor finns nu också i synken, i mappen ”Karten”.

### Skidbackar och järnvägar

Nytt under ”Tillägg”: skidbackar, spår, skidturer och pulkabackar samt järnvägar med en färg per typ.

Tåg, smalspår, tunnelbana och spårvagn går att skilja åt, tunnlar är streckade.

### Ladda ner utsnitt av kartan

Den synliga delen av kartan finns nu som ZIP: som bild, med höjddata eller både och, plus koordinater och licenser.

Du hittar det längst ner under ”Lager”. Dra i ramens hörn för att anpassa den. Varje hörn visar sina koordinater, och du kan också ange dem exakt. Det du har på kartan just nu är valt, och fler lager syns direkt i förhandsvisningen. Vid varje lager står vem som har gjort det och hur du får använda det; samma sak står i ZIP-filen och, om du vill, längst ned på bilden. Bildkvaliteten ställer du in med zoomnivån: Ju större utsnitt, desto grövre är den finaste nivån. Höjddatan är en GeoTIFF i meter, och alla fyra hörnen följer med i grader, UTM och MGRS, så att program som QGIS placerar allt rätt.

![Ladda ner utsnitt av kartan](ausschnitt.webp)

### Tillägg, egna och säkra

Plugins heter nu tillägg: bygg egna, hämta dem från GitHub och ersätt till och med flikar i Mina turer.

Varje tillägg körs isolerat. Innan du aktiverar det visar WMap vad det får göra. Det som ser dina turer har inget internet. Äldre tillägg med egen kod måste anpassas. Du behöver inte publicera dem: lägg dem i en mapp på enheten eller i ditt moln, så har alla som ansluter den samma.

![Tillägg, egna och säkra](erweiterungen.webp)

### WMap på din webbplats

Visa en karta på din webbplats med sökning och rutt till dig.

Koden hittar du längst ned under ”Tillägg”. Bygger du själv med MapLibre får du där också karta, satellit, 3D-byggnader och relief till din egen karta.

### Tydligare lagermeny

Under ”Lager” finns nu bara ”Karta”, ”Satellit” och ”Titta runt” (beta), relief, 3D-byggnader och det du själv har lagt till.

Menyn ligger nu precis bredvid knappen, så att du ser kartan medan du växlar. Har du många lager visar den bara de som är på och de du använde senast. ”Alla lager” öppnar hela listan med sökning.

Vandringsleder, cykelleder, mountainbike, skidbackar och järnvägar aktiverar du under ”Tillägg”, sedan slår du på och av dem i lagermenyn. Det som var på hos dig förblir på. ”Vandring & cykel” har inte längre ett eget reglage: med vandringsleder, cykelleder eller mountainbike tonas stora vägar ned av sig själva.

### Avstängningar och vägarbeten alltid med

Avstängningar och vägarbeten syns nu alltid på kartan när du zoomar in tillräckligt nära.

Det finns inget reglage för det längre. Tryck på en symbol för att se orsak, tidsperiod och omledning. Rapporter finns för delar av Tyskland, Nederländerna, Belgien, Frankrike och några andra områden.

### Linjens färg när du planerar

När du planerar en tur väljer du högst upp hur linjen färgas.

Du kan välja lutning, höjd, underlag, vägtyp eller en enda färg. Tidigare låg det bakom de tre prickarna.

När du rör dig över höjdprofilen ser du också vad färgen betyder på platsen, till exempel grus eller 8 % lutning. Planerade turer öppnas också mycket snabbare: hela rutten sparas nu, och bara delarna där du flyttar punkter räknas om.

### Stäng av 3D-byggnader

Med ”3D-byggnader” under ”Lager” stänger du av husen. Då är kartan helt platt, även på satellitbilden.

## Rättningar

- **Fix 1:** När man bytte mapp hämtades först allt från den gamla innan man kunde välja en ny. Med den nya appen visas även mappens sökväg.
- **Fix 2:** När en tur tillkom under synkningen hoppade listan, och år öppnades eller stängdes.
- **Fix 3:** Platser i en kategori och busslinjer gick ofta inte att ladda eftersom servrarna var överbelastade. Nu finns ytterligare en server och en cache.
- **Fix 4:** Saknades en enda fil i mappen vid synkroniseringen avbröts allt. Nu hoppas den över, och sidan nämner den.
- **Fix 5:** I vyn för en inspelad tur låg dess högra kant under kartans knappar på telefonen. Nu finns det plats för dem.
- **Fix 6:** När lagringsutrymmet var fullt tog WMap bort de äldsta inspelade turerna utan att fråga. Nu frågar det först.
- **Fix 7:** I gatuvyn saknades takformerna från OpenStreetMap och alla tak var platta.
- **Fix 8:** I gatuvyn var vägen alldeles för bred framför en och för smal längre bort, husen svävade och skyltarna satt för lågt.
- **Fix 9:** Längre utzoomat saknades numren på motorvägar och riksvägar.
- **Fix 10:** Färgade linjer som vägarbeten på motorvägen och turer låg över vägnummer och ortnamn. Nu går texten alltid att läsa.
- **Fix 11:** I Android-appen talade navigeringen alltid med tysk röst, även på andra språk. Med den nya appen talar den samma språk som WMap.
