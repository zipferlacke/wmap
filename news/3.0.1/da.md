# WMap 3.0.1

Denne version gør bus og tog mere praktisk og viser ved opdatering, hvor langt indlæsningen er.

## Nyheder

### Tidligere afgange og forbindelser

Ved stoppestedet og i søgningen efter forbindelser kan du nu også bladre tilbage.

“Tidligere afgange” står over listen og kan trykkes, så tit du vil, og det, der allerede er kørt, vises blegt. Ved “Tidligere forbindelser” forbliver din valgte forbindelse valgt, og de tidligere står foran den.

![Tidligere afgange og forbindelser](abfahrten.webp)

### Søg efter linjer

Skriv “Bus 11”, “Göttingen Linie 9” eller “S3”, så viser WMap dig linjen på stedet.

Du ser forløbet med alle stop på kortet og vælger retningen.

![Søg efter linjer](linie.webp)

### Opdatering med statusbjælke

Efter “Opdatér” ser du fremskridtet i procent.

Mislykkes indlæsningen, kommer knapperne tilbage med en besked, og du kan prøve igen.

![Opdatering med statusbjælke](ladebalken.webp)

## Fejlrettelser

- **Fix 1:** På det vippede kort kunne man se butikker bag bygninger gennem væggene.
- **Fix 2:** Når søgningen ikke kunne nås, kom der kun “Failed to fetch”. Ændrer du start eller mål, finder WMap nu navne fra det indlæste kort.
