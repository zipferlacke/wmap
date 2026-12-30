# WMap 3.4.0

Denne version rydder op i „Mine ture“, viser skarpe luftfotos i 14 lande mere og lader dig lave og dele dine egne kort. Dertil kommer temaer, en direkte vej til din cloud og udvidelser, du selv kan bygge. Kortet er der også hurtigere, og i Tyskland har husene deres rigtige tage.

## Nyheder

### Ryddeligere oversigt over ture

Øverst i „Mine ture“ er der nu kun søgning, filter og „+“. Optagede ture er sorteret efter år og måned.

I filteret ligger sortering, type, tag, periode og det, kortet viser. Under „+“ ligger optagelse, planlægning og import. De tre prikker ved hver tur skjuler den på kortet, omdøber, deler eller sletter den.

![Ryddeligere oversigt over ture](touren.webp)

### Kortet er der hurtigere, også med dårligt net

Det, der allerede ligger på enheden, vises med det samme. Med dårligt net kommer det flade kort først og resten bagefter.

Først ser du et groft kort med større veje og stednavne, så alle veje og butikker og til sidst relieffet. 3D-bygninger og den skrå visning kommer tilbage af sig selv, når nettet er godt igen. Kortfelter hentes sjældnere to gange, og gemte gælder stadig efter en opdatering af kortet.

![Kortet er der hurtigere, også med dårligt net](netz.webp)

### Rigtige tage og højder i Tyskland

Tæt på viser kortet huse med tagform og højde fra de tyske opmålingsmyndigheder.

De hentes, når nettet er godt, og erstatter de enkle klodser, også på luftfotoet og i gadevisningen. På mobilnettet kun, hvis du har tilladt 3D der, for i bymidter er det flere megabyte. Dataene kommer fra basemap.de.

### Gadevisning med facader

I gadevisningen har husene nu vinduer, døre og butiksruder. De er tegnet og svarer ikke til virkeligheden.

Derfor står der altid en note øverst i billedet. Garager og skure har ingen vinduer. Butikkernes navne står over butiksruden, og større veje har en midterlinje.

På computeren kan du også flyve: mellemrum op, Shift ned, og du kan kigge lige ned. Det erstatter „Flyv“ i menuen. Tryk to gange på W og hold tasten nede for at komme hurtigere frem. Du kan ikke længere gå gennem husmure. Hegn og hække vises nu også, hvis de findes i OpenStreetMap.

![Gadevisning med facader](umsehen.webp)

### Luftfotos i 14 flere lande

Når du zoomer ind, viser »Satellit« nu også skarpe officielle luftfotos i 14 lande uden for Tyskland.

Det er Belgien, Frankrig, Luxembourg, Nederlandene, Polen, Portugal, Schweiz, Spanien, Tjekkiet, USA og Østrig, uden fjerne områder som oversøiske territorier eller Alaska. Dertil kommer Sydafrika, i Canada Ontario, Québec, New Brunswick og Saskatchewan, i Australien New South Wales, Queensland og Tasmanien samt Réunion og Mayotte. Det høje nord i Ontario og Québec er ikke med. Alle andre steder, og når du zoomer ud, ser du satellitbilledet som før.

### Satellitbillede efter år

Under »Lag« vælger du året for »Satellit«, fra 2016 til 2025. »Skarpeste« viser som før luftfotos, hvor de findes.

Satellitbilledet under »Skarpeste« har nu en anden kilde og kan se lidt anderledes ud. Et bestemt år viser kun satellitbilledet med cirka 10 meter pr. pixel; 2017 findes ikke.

### Del dine egne kort

Lav et kort med dine egne punkter, for eksempel til et loppemarked, og del det som link eller QR-kode.

Hvert punkt har titel, beskrivelse, farve, et af over 3000 symboler og, hvis du vil, en knap med link. Du finder det under „Lag“ og „Udvidelser“. Kortet ligger i selve linket eller kommer fra din cloud, GitHub eller din hjemmeside og er så altid opdateret. Står serveren hjemme hos dig, kan du skjule dens adresse. Det, andre deler med dig, ligger under „Udvidelser“. Delte optagelser af en tur er nu kun til visning. Kort fra Google My Maps, KML, CSV og GeoJSON kan åbnes.

![Del dine egne kort](teilen.webp)

### Alt, hvad du deler, på én side

„Delt af mig“ viser alle kort, ture og optagelser, som andre ser via et link fra dig, og hvor ofte de åbnes.

Du finder siden i oversigten. Dér står også, hvor længe et link gælder, og hvor meget plads det bruger hos WMap. Med de tre prikker stopper du delingen. Listen viser det, du har delt fra denne enhed. Ældre korte links er ikke med.

![Alt, hvad du deler, på én side](geteilt.webp)

### Temaer til appen

Under „Udvidelser“ › „Temaer“ vælger du et andet udseende eller laver dit eget, hver for sig til lys og mørk.

Farver, hjørner, afstande, skrifttype og rutens farve kan indstilles. Giv dit tema videre som link eller fil, eller tilbyd det i kataloget.

![Temaer til appen](themes.webp)

### Cloud uden omvej

Med den nye app synkroniserer WMap direkte med din cloud, også hvis den kun kan nås hjemme.

Dine loginoplysninger og ture går så ikke længere via WMap-serveren. I browseren er den stadig nødvendig, men intet gemmes der. Dine egne kort ligger nu også i din synkronisering, i mappen „Karten“.

### Skipister og jernbaner

Nyt under „Udvidelser“: skipister, løjper, skiture og kælkebaner samt jernbaner med en farve for hver type.

Tog, smalspor, metro og letbane kan skelnes, tunneler er stiplede.

### Hent udsnit af kortet

Den synlige del af kortet fås nu som ZIP: som billede, med højdedata eller begge dele, plus koordinater og licenser.

Du finder det nederst under »Lag«. Træk i rammens hjørner for at tilpasse den. Hvert hjørne viser sine koordinater, og du kan også angive dem nøjagtigt. Det, du har på kortet lige nu, er valgt, og flere lag vises med det samme i forhåndsvisningen. Ved hvert lag står, hvem der har lavet det, og hvordan du må bruge det; det samme står i ZIP-filen og, hvis du vil, nederst på billedet. Billedkvaliteten indstiller du med zoomniveauet: Jo større udsnit, desto grovere er det fineste niveau. Højdedata er en GeoTIFF i meter, og alle fire hjørner følger med i grader, UTM og MGRS, så programmer som QGIS placerer alt rigtigt.

![Hent udsnit af kortet](ausschnitt.webp)

### Udvidelser, hjemmelavede og sikre

Plugins hedder nu udvidelser: Byg dine egne, hent dem fra GitHub, og erstat endda faner i Mine ture.

Hver af dem kører afskærmet. Før du aktiverer den, viser WMap, hvad den må. Den, der ser dine ture, har ikke internet. Ældre udvidelser med egen kode skal tilpasses. Du behøver ikke offentliggøre dem: Læg dem i en mappe på enheden eller i din cloud, så har alle, der forbinder den, de samme.

![Udvidelser, hjemmelavede og sikre](erweiterungen.webp)

### WMap på din hjemmeside

Vis et kort på din hjemmeside med søgning og rute til dig.

Koden finder du nederst under „Udvidelser“. Bygger du selv med MapLibre, får du der også kort, satellit, 3D-bygninger og relief til dit eget kort.

### Lag-menuen er mere overskuelig

Under „Lag“ står nu kun „Kort“, „Satellit“ og „Se dig omkring“ (beta), relief, 3D-bygninger og det, du selv har tilføjet.

Menuen ligger nu lige ved siden af knappen, så du kan se kortet, mens du skifter. Har du mange lag, viser den kun dem, der er slået til, og dem, du brugte sidst. „Alle lag“ åbner hele listen med søgning.

Vandrestier, cykelstier, mountainbike, skipister og jernbaner aktiverer du under „Udvidelser“, og derefter slår du dem til og fra i lag-menuen. Det, der var slået til hos dig, bliver slået til. „Vandring & cykel“ har ikke længere sin egen kontakt: Med vandrestier, cykelstier eller mountainbike træder store veje af sig selv tilbage.

### Spærringer og vejarbejde altid med

Spærringer og vejarbejde ses nu altid på kortet, når du zoomer tæt nok ind.

Der er ikke længere en kontakt til det. Tryk på et tegn for at se årsag, tidsrum og omkørsel. Der er meldinger for dele af Tyskland, Nederlandene, Belgien, Frankrig og nogle andre områder.

### Linjens farve under planlægningen

Når du planlægger en tur, vælger du helt øverst, hvordan linjen er farvet.

Du kan vælge stigning, højde, underlag, vejtype eller en enkelt farve. Før lå det bag de tre prikker.

Når du bevæger dig over højdeprofilen, ser du også, hvad farven betyder på stedet, for eksempel grus eller 8 % stigning. Planlagte ture åbner også meget hurtigere: Hele ruten er nu gemt, og kun de dele, hvor du flytter punkter, beregnes igen.

### Slå 3D-bygninger fra

Med »3D-bygninger« under »Lag« slår du husene fra. Så er kortet helt fladt, også på satellitbilledet.

## Fejlrettelser

- **Fix 1:** Når man skiftede mappe, blev alt først hentet fra den gamle, før man kunne vælge en ny. Med den nye app vises mappens sti også.
- **Fix 2:** Kom der en tur til under synkroniseringen, hoppede listen, og år blev foldet ud eller ind.
- **Fix 3:** Steder i en kategori og buslinjer kunne ofte ikke hentes, fordi serverne var overbelastede. Der er nu endnu en server og et mellemlager.
- **Fix 4:** Manglede en enkelt fil i mappen under synkroniseringen, stoppede det hele. Nu springes den over, og siden nævner den.
- **Fix 5:** I visningen af en optaget tur lå dens højre kant under kortets knapper på telefonen. Nu er der plads til dem.
- **Fix 6:** Når lageret var fuldt, slettede WMap de ældste optagede ture uden at spørge. Nu spørger det først.
- **Fix 7:** I gadevisningen manglede tagformerne fra OpenStreetMap, og alle tage var flade.
- **Fix 8:** I gadevisningen var vejen alt for bred foran en og for smal længere væk, husene svævede, og skiltene sad for lavt.
- **Fix 9:** Zoomede man længere ud, manglede numrene på motorveje og hovedveje.
- **Fix 10:** Farvede linjer som vejarbejde på motorvejen og ture lå over vejnumre og stednavne. Nu kan teksten altid læses.
- **Fix 11:** I Android-appen talte navigationen altid med tysk stemme, også på andre sprog. Med den nye app taler den samme sprog som WMap.
