# WMap 2.1.0

WMap fungerar nu i Android Auto, gör det lättare att bidra och gör inspelade turer mer mångsidiga.

## Nyheter

### WMap i Android Auto

Sökning, rutt, ”Mina turer” och platser i närheten finns nu även på bilens skärm, liksom navigering med röstanvisningar.

Tryck på platser på kartan eller sök parkeringar och bensinstationer i närheten. Platsvyn räknar ut rutten direkt, och en annan rutt väljer du på kartan. Under färden ställer WMap korta frågor för att bidra, om du vill.

![WMap i Android Auto](auto.webp)

### Målet är parkeringen

Kör du bil till en butik eller restaurang slutar resan vid parkeringen precis framför.

Det gäller när det finns en allmän parkering direkt vid platsen. Nålen står kvar på butiken och ett ”P” markerar var resan slutar.

### Enklare att bidra

Korta frågor om platser kommer under navigeringen eller när resan är slut. Vilka du vill ha väljer du i inställningarna under ”På väg”.

Det har också blivit enklare att redigera platser: dialogen visar bara det som passar den aktuella typen.

### Mångsidigare inspelade turer

Turer har färgen för sin sport eller en egen, äldre visas blekare. År och enskilda turer kan döljas.

Du kan navigera en tur igen, öppna den som planering och dela den med puls. Dubbla turer, till exempel från klocka och mobil, slår du ihop under ”Säkerhetskopiering & synkronisering” och väljer vilken sträcka och vilka hälsodata som behålls.

![Mångsidigare inspelade turer](tour.webp)

### Spela in medan du navigerar

När du startar en tur frågar WMap om den ska spelas in. I navigeringen finns en knapp för det, med paus och avsluta.

### Öppna GPX-filer

Öppna GPX-filer med WMap som inspelad eller planerad tur, på datorn även genom att dra in dem.

### Allt för vägen under ”Offline”

Den nya sidan i översikten visar vad som finns på din enhet utan nät: kartor, turer och navigeringens kartor.

Med en ansluten mapp finns bara den senaste månaden och det du markerar som ”tillgänglig offline” kvar i appen. Äldre turer ligger i mappen. Du kan ställa in tidsperioden. Även det senaste kartutsnittet följer med via mappen till dina andra enheter.

### Länkar och genvägar

Delade platser, rutter och turer öppnas direkt i Android-appen och visar logotyp och beskrivning i chattappar.

I Android och Linux når du ”Planera rutt”, ”Spela in” och ”Mina turer” via appikonen.

### Numrerade träffar och bredare rutter

I varje träfflista står ett nummer vid namnet, och samma nummer hittar du på kartan. Rutter och alternativ syns bättre.

![Numrerade träffar och bredare rutter](treffer.webp)

### Stabilare GPS och mindre batteri

Positionen hoppar mindre under navigering, och WMap drar mindre ström överlag.

Bild i bild visar nu bara det viktigaste: kartan med din position, pilen och avståndet.

## Rättningar

- **Fix 1:** I Android-appen meddelade navigeringen att GPS saknades fast den fanns, och röstanvisningar uteblev.
- **Fix 2:** Android-appen slutade svara efter en stund (”Webbsidan är inte tillgänglig”).
- **Fix 3:** När du stod stilla vandrade positionen, och farten var inte 0.
- **Fix 4:** Sökning efter kategorier och platser längs rutten gav inga träffar i apparna eller var långsam.
- **Fix 5:** Turer som raderats på en enhet kom tillbaka från andra enheter via mappen.
- **Fix 6:** Synkningen med mappen lade in turer från Health Connect flera gånger och började om vid varje sidbyte.
- **Fix 7:** Efter start var kartan ibland bara liten i ett hörn.
- **Fix 8:** Mindre visningsfel för knappar i navigeringen, långa svar och delade turer.
