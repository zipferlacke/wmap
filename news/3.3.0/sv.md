# WMap 3.3.0

WMap synkar nu även dina turer direkt med ditt moln. Sidan för en tur är kompaktare. Från och med nu ser du det viktigaste i en ny version innan du uppdaterar. Efteråt visar WMap allt nytt, utförligt på en sida som den här. Och många nya turer på en gång finns nu direkt i din lista.

## Nyheter

### Synka turer med ditt moln

WMap synkar nu dina turer direkt med Nextcloud, IONOS HiDrive eller en annan WebDAV-tjänst, även i webbläsaren och utan synkprogram.

Under ”Säkerhetskopiering & synkronisering” väljer du ”Moln”, anger adress, användarnamn och lösenord och väljer en mapp eller skapar en. Ansluter du samma mapp på varje enhet har du samma turer, bokmärken och inställningar överallt. Raderade filer ligger kvar där i 30 dagar i en papperskorg. Förfrågningarna går via WMap-servern, som inte sparar något av det. Ett moln som bara går att nå i hemnätverket fungerar därför inte. Mappen på enheten finns kvar som alternativ, precis som förut.

![Synka turer med ditt moln](cloud.webp)

### Kompaktare tursida

Datum, linjens färg och alla värden står nu tätt ihop, och direkt efter kommer kurvorna. Alla andra turer på kartan är bara blekt grå.

Överst står datum, sport, källa och taggar, under dem smala rutor med alla värden. I stället för stegfrekvensen ser du vid gång och löpning det totala antalet steg, vid rodd och paddling tagen och vid simning simtagen. WMap räknar ut dem från frekvensen, så din klocka kan skilja sig lite. För skidor och snowboard står utförsåkningen i höjdmeter. ”Jämför med 4 turer” finns nu under varven. I en jämförelse visar kartan bara de jämförda turerna: din i blått, den du trycker på i orange, resten i grått.

![Kompaktare tursida](tourseite.webp)

### Många nya turer direkt i listan

Nya turer från mappen och från Health Connect finns i listan direkt, även 150 på en gång. De läses in i bakgrunden, och mycket snabbare.

Tryck på en tur som WMap inte har läst in än, så hämtas just den och visas. Vid många nya filer frågar WMap direkt om alla ska läggas till i stället för att läsa allt först. Från Health Connect kommer rutterna först, puls och kadens följer efter.

![Många nya turer direkt i listan](viele-touren.webp)

### Se vad som är nytt innan du uppdaterar

Meddelandet om en ny version tar upp de viktigaste nyheterna på ditt språk. Efter uppdateringen ser du alla, utförligt med bilder om du vill.

Precis som förut öppnas ett meddelande så snart det finns en ny version. Det nya är de tre viktigaste rubrikerna i det, även om du har hoppat över flera versioner. Efter uppdateringen öppnas hela listan. Därifrån leder ”Utförligt med bilder” till sidan om versionen och pilen högst upp till vänster leder tillbaka.

![Se vad som är nytt innan du uppdaterar](hinweis.webp)

### Tydligare nyheter

Först nyheterna med det viktigaste överst, sedan rättningarna.

Rättningarna är numrerade, så att du lätt hittar dem igen på den utförliga sidan. På datorn har den utförliga sidan en översikt till vänster som tar dig direkt till varje punkt.

## Rättningar

- **Fix 1:** ”Senare” gäller nu direkt: meddelandet om en ny version kom tidigare upp till tre gånger i rad.
- **Fix 2:** GPX-filer där turen saknar namn gick inte att läsa in.
