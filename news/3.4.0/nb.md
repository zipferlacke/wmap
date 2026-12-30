# WMap 3.4.0

Denne versjonen rydder opp i «Mine turer», viser skarpe flyfoto i 14 land til og lar deg lage og dele dine egne kart. I tillegg kommer temaer, en direkte vei til skyen din og utvidelser du kan bygge selv. Kartet kommer også raskere, og i Tyskland har husene sine ekte tak.

## Nyheter

### Ryddigere oversikt over turer

Øverst i «Mine turer» er det nå bare søk, filter og «+». Registrerte turer er sortert etter år og måned.

I filteret ligger sortering, type, merke, periode og det kartet viser. Under «+» ligger opptak, planlegging og import. De tre prikkene ved hver tur skjuler den på kartet, gir den nytt navn, deler eller sletter den.

![Ryddigere oversikt over turer](touren.webp)

### Kartet kommer raskere, også med dårlig nett

Det som allerede ligger på enheten, vises med en gang. Med dårlig nett kommer det flate kartet først og resten etterpå.

Først ser du et grovt kart med større veier og stedsnavn, så alle veier og butikker og til slutt relieffet. 3D-bygninger og den skrå visningen kommer tilbake av seg selv når nettet er bra igjen. Kartfliser hentes sjeldnere to ganger, og lagrede gjelder fortsatt etter en oppdatering av kartet.

![Kartet kommer raskere, også med dårlig nett](netz.webp)

### Ekte tak og høyder i Tyskland

Tett på viser kartet hus med takform og høyde fra de tyske oppmålingsmyndighetene.

De lastes når nettet er bra, og erstatter de enkle klossene, også på flyfotoet og i gatevisningen. På mobilnettet bare hvis du har tillatt 3D der, for i bysentre er det flere megabyte. Dataene kommer fra basemap.de.

### Gatevisning med fasader

I gatevisningen har husene nå vinduer, dører og butikkvinduer. De er tegnet og stemmer ikke med virkeligheten.

Derfor står det alltid en merknad øverst i bildet. Garasjer og skur har ingen vinduer. Navnet på butikker står over butikkvinduet, og større veier har midtlinje.

På datamaskinen kan du også fly: mellomrom opp, Shift ned, og du kan se rett ned. Dette erstatter «Fly» i menyen. Trykk to ganger på W og hold tasten inne for å komme raskere fram. Du kan ikke lenger gå gjennom husvegger. Gjerder og hekker vises nå også, hvis de finnes i OpenStreetMap.

![Gatevisning med fasader](umsehen.webp)

### Flybilder i 14 flere land

Når du zoomer inn, viser «Satellitt» nå også skarpe offisielle flybilder i 14 land utenfor Tyskland.

Det er Belgia, Frankrike, Luxembourg, Nederland, Polen, Portugal, Spania, Sveits, Tsjekkia, USA og Østerrike, uten fjerne områder som oversjøiske territorier eller Alaska. I tillegg kommer Sør-Afrika, i Canada Ontario, Québec, New Brunswick og Saskatchewan, i Australia New South Wales, Queensland og Tasmania samt Réunion og Mayotte. Helt nord i Ontario og Québec mangler de. Alle andre steder, og når du zoomer ut, ser du satellittbildet som før.

### Satellittbilde etter år

Under «Lag» velger du året for «Satellitt», fra 2016 til 2025. «Skarpeste» viser som før flybilder der de finnes.

Satellittbildet under «Skarpeste» har nå en annen kilde og kan se litt annerledes ut. Et bestemt år viser bare satellittbildet med omtrent 10 meter per piksel; 2017 finnes ikke.

### Del dine egne kart

Lag et kart med egne punkter, for eksempel til et loppemarked, og del det som lenke eller QR-kode.

Hvert punkt har tittel, beskrivelse, farge, ett av over 3000 symboler og, om du vil, en knapp med lenke. Du finner det under «Lag» og «Utvidelser». Kartet ligger i selve lenken eller kommer fra skyen din, GitHub eller nettsiden din og er da alltid oppdatert. Står serveren hjemme hos deg, kan du skjule adressen. Det andre deler med deg, ligger under «Utvidelser». Delte opptak av en tur er nå bare til visning. Kart fra Google My Maps, KML, CSV og GeoJSON kan åpnes.

![Del dine egne kart](teilen.webp)

### Alt du deler, på én side

«Delt av meg» viser alle kart, turer og opptak som andre ser via en lenke fra deg, og hvor ofte de åpnes.

Du finner siden i oversikten. Der står det også hvor lenge en lenke gjelder, og hvor mye plass den bruker hos WMap. Med de tre prikkene slutter du å dele. Listen viser det du har delt fra denne enheten. Eldre korte lenker er ikke med.

![Alt du deler, på én side](geteilt.webp)

### Temaer for appen

Under «Utvidelser» › «Temaer» velger du et annet utseende eller lager ditt eget, hver for seg for lys og mørk.

Farger, hjørner, avstand, skrifttype og rutens farge kan stilles inn. Gi temaet ditt videre som lenke eller fil, eller tilby det i katalogen.

![Temaer for appen](themes.webp)

### Sky uten omvei

Med den nye appen synkroniserer WMap direkte med skyen din, også hvis den bare kan nås hjemme.

Innloggingen og turene dine går da ikke lenger via WMap-serveren. I nettleseren trengs den fortsatt, men ingenting lagres der. Dine egne kart ligger nå også i synkroniseringen, i mappen «Karten».

### Skibakker og jernbaner

Nytt under «Utvidelser»: skibakker, løyper, skiturer og akebakker samt jernbaner med en farge for hver type.

Tog, smalspor, T-bane og trikk kan skilles fra hverandre, tunneler er stiplet.

### Last ned utsnitt av kartet

Den synlige delen av kartet fås nå som ZIP: som bilde, med høydedata eller begge deler, pluss koordinater og lisenser.

Du finner det nederst under «Lag». Dra i hjørnene på rammen for å tilpasse den. Hvert hjørne viser koordinatene sine, og du kan også angi dem nøyaktig. Det du har på kartet akkurat nå, er valgt, og flere lag vises med en gang i forhåndsvisningen. Ved hvert lag står det hvem som har laget det, og hvordan du kan bruke det; det samme står i ZIP-filen og, om du vil, nederst på bildet. Bildekvaliteten stiller du inn med zoomnivået: Jo større utsnitt, desto grovere er det fineste nivået. Høydedataene er en GeoTIFF i meter, og alle fire hjørnene følger med i grader, UTM og MGRS, så programmer som QGIS plasserer alt riktig.

![Last ned utsnitt av kartet](ausschnitt.webp)

### Utvidelser, hjemmelagde og trygge

Plugins heter nå utvidelser: Bygg dine egne, hent dem fra GitHub og erstatt til og med faner i Mine turer.

Hver av dem kjører skjermet. Før du aktiverer den, viser WMap hva den får gjøre. Den som ser turene dine, har ikke internett. Eldre utvidelser med egen kode må tilpasses. Du trenger ikke publisere dem: Legg dem i en mappe på enheten eller i skyen din, så har alle som kobler den til, de samme.

![Utvidelser, hjemmelagde og trygge](erweiterungen.webp)

### WMap på nettsiden din

Vis et kart på nettsiden din med søk og rute til deg.

Koden finner du nederst under «Utvidelser». Bygger du selv med MapLibre, får du også kart, satellitt, 3D-bygninger og relieff til ditt eget kart der.

### Mer oversiktlig lagmeny

Under «Lag» står nå bare «Kart», «Satellitt» og «Se deg rundt» (beta), relieff, 3D-bygninger og det du selv har lagt til.

Menyen ligger nå rett ved siden av knappen, så du ser kartet mens du bytter. Har du mange lag, viser den bare dem som er på, og dem du brukte sist. «Alle lag» åpner hele listen med søk.

Turstier, sykkelruter, terrengsykkel, skibakker og jernbaner aktiverer du under «Utvidelser», og så slår du dem av og på i lagmenyen. Det som var på hos deg, forblir på. «Tur og sykkel» har ikke lenger sin egen bryter: Med turstier, sykkelruter eller terrengsykkel tones store veier ned av seg selv.

### Stengninger og veiarbeid alltid med

Stengninger og veiarbeid vises nå alltid på kartet når du zoomer nær nok.

Det finnes ikke lenger en bryter for det. Trykk på et tegn for å se årsak, tidsrom og omkjøring. Det finnes meldinger for deler av Tyskland, Nederland, Belgia, Frankrike og noen andre områder.

### Farge på linjen under planleggingen

Når du planlegger en tur, velger du helt øverst hvordan linjen er farget.

Du kan velge stigning, høyde, underlag, veitype eller én enkelt farge. Før lå det bak de tre prikkene.

Når du beveger deg over høydeprofilen, ser du også hva fargen betyr på stedet, for eksempel grus eller 8 % stigning. Planlagte turer åpnes også mye raskere: Hele ruten er nå lagret, og bare delene der du flytter punkter, beregnes på nytt.

### Slå av 3D-bygninger

Med «3D-bygninger» under «Lag» slår du av husene. Da er kartet helt flatt, også på satellittbildet.

## Feilrettinger

- **Fix 1:** Når man byttet mappe, ble alt først hentet fra den gamle før man kunne velge en ny. Med den nye appen vises også stien til mappen.
- **Fix 2:** Kom det en tur til under synkroniseringen, hoppet listen, og år ble åpnet eller lukket.
- **Fix 3:** Steder i en kategori og busslinjer lot seg ofte ikke laste fordi serverne var overbelastet. Nå finnes det en server til og et mellomlager.
- **Fix 4:** Manglet én enkelt fil i mappen under synkroniseringen, stoppet alt. Nå hoppes den over, og siden nevner den.
- **Fix 5:** I visningen av en tur som er tatt opp, lå høyre kant under kartets knapper på telefonen. Nå er det plass til dem.
- **Fix 6:** Når lagringen var full, slettet WMap de eldste turene som var tatt opp, uten å spørre. Nå spør det først.
- **Fix 7:** I gatevisningen manglet takformene fra OpenStreetMap, og alle tak var flate.
- **Fix 8:** I gatevisningen var veien altfor bred foran deg og for smal lenger unna, husene svevde, og skiltene satt for lavt.
- **Fix 9:** Zoomet man lenger ut, manglet numrene på motorveier og riksveier.
- **Fix 10:** Fargede linjer som veiarbeid på motorveien og turer lå over veinumre og stedsnavn. Nå er teksten alltid lesbar.
- **Fix 11:** I Android-appen snakket navigasjonen alltid med tysk stemme, også på andre språk. Med den nye appen snakker den samme språk som WMap.
