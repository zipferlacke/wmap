/**
 * Symbole für eigene Karten: häufige, nach Themen, mit Suchwörtern in allen Sprachen der App. Alle übrigen der
 * Schrift stehen mit ihrem englischen Namen in appdata/icons.json (tools/icon-names.py).
 * Reihenfolge der Sprachen: de, en, fr, da, nb, pl, sv
 */
const LANGS = ['de', 'en', 'fr', 'da', 'nb', 'pl', 'sv'];
const GROUPS = [
  ['Markt und Feste|Markets and events|Marchés et fêtes|Markeder og fester|Markeder og fester|Targi i imprezy|Marknader och fester', {
    storefront: 'Stand Laden Markt|stall shop market|stand magasin|bod butik|bod butikk|stoisko sklep|stånd butik',
    checkroom: 'Kleidung Garderobe|clothes|vêtements|tøj|klær|ubrania|kläder',
    toys: 'Spielzeug|toys|jouets|legetøj|leker|zabawki|leksaker',
    menu_book: 'Bücher Speisekarte|books menu|livres carte|bøger|bøker|książki|böcker',
    chair: 'Möbel Sitzplatz|furniture seat|meubles siège|møbler|møbler|meble|möbler',
    celebration: 'Fest Feier Party|party|fête|fest|fest|impreza|fest',
    music_note: 'Musik Bühne Konzert|music stage|musique scène|musik|musikk|muzyka|musik',
    theater_comedy: 'Theater Bühne|theatre|théâtre|teater|teater|teatr|teater',
    confirmation_number: 'Eintritt Karten Kasse|tickets|billets|billetter|billetter|bilety|biljetter',
    loyalty: 'Tombola Preis Angebot|raffle offer|tombola|tombola|lotteri|loteria|lotteri',
    palette: 'Kunst Basteln Handwerk|art crafts|art artisanat|kunst|kunst|sztuka|konst',
    child_care: 'Kinder Baby Spielplatz|children baby|enfants bébé|børn|barn|dzieci|barn',
  }],
  ['Essen und Trinken|Food and drink|Manger et boire|Mad og drikke|Mat og drikke|Jedzenie i picie|Mat och dryck', {
    restaurant: 'Restaurant Essen|restaurant food|restaurant repas|restaurant mad|restaurant mat|restauracja jedzenie|restaurang mat',
    local_cafe: 'Kaffee Café|coffee|café|kaffe|kaffe|kawa|kaffe',
    cake: 'Kuchen Torte Geburtstag|cake birthday|gâteau|kage|kake|ciasto|tårta',
    bakery_dining: 'Bäcker Brot Brötchen|bakery bread|boulangerie pain|bager brød|bakeri brød|piekarnia chleb|bageri bröd',
    icecream: 'Eis|ice cream|glace|is|is|lody|glass',
    local_pizza: 'Pizza|pizza|pizza|pizza|pizza|pizza|pizza',
    lunch_dining: 'Burger Imbiss|burger snack|burger|burger|burger|burger|hamburgare',
    outdoor_grill: 'Grill Wurst|barbecue|grillades|grill|grill|grill|grill',
    local_bar: 'Bar Getränke Cocktail|bar drinks|bar boissons|bar|bar drikke|bar napoje|bar dryck',
    sports_bar: 'Bier|beer|bière|øl|øl|piwo|öl',
    wine_bar: 'Wein|wine|vin|vin|vin|wino|vin',
    water_drop: 'Wasser Trinkwasser Brunnen|water|eau|vand|vann|woda|vatten',
  }],
  ['Unterwegs|Getting around|En route|Undervejs|Underveis|W drodze|På väg', {
    local_parking: 'Parkplatz|parking|parking|parkering|parkering|parking|parkering',
    directions_car: 'Auto|car|voiture|bil|bil|samochód|bil',
    directions_bike: 'Fahrrad|bicycle|vélo|cykel|sykkel|rower|cykel',
    directions_bus: 'Bus Haltestelle|bus stop|bus arrêt|bus|buss|autobus|buss',
    train: 'Zug Bahnhof|train station|train gare|tog|tog|pociąg|tåg',
    tram: 'Straßenbahn|tram|tram|sporvogn|trikk|tramwaj|spårvagn',
    ev_station: 'Ladesäule|charging station|borne|ladestander|ladestasjon|ładowarka|laddstation',
    hiking: 'Wandern|hiking|randonnée|vandring|tur|wędrówka|vandring',
    sailing: 'Boot Segeln Hafen|boat sailing|bateau voile|båd|båt|łódź|båt',
    flight: 'Flugzeug Flughafen|plane airport|avion|fly|fly|samolot|flyg',
    downhill_skiing: 'Ski Piste|skiing|ski|ski|ski|narty|skidor',
    accessible: 'Rollstuhl barrierefrei|wheelchair|fauteuil roulant|kørestol|rullestol|wózek|rullstol',
  }],
  ['Orte|Places|Lieux|Steder|Steder|Miejsca|Platser', {
    location_on: 'Ort Punkt Stecknadel|place pin|lieu|sted|sted|miejsce|plats',
    home: 'Haus Zuhause|house home|maison|hus|hus|dom|hus',
    church: 'Kirche|church|église|kirke|kirke|kościół|kyrka',
    school: 'Schule|school|école|skole|skole|szkoła|skola',
    castle: 'Burg Schloss|castle|château|slot|slott|zamek|slott',
    museum: 'Museum|museum|musée|museum|museum|muzeum|museum',
    hotel: 'Hotel Übernachtung|hotel|hôtel|hotel|hotell|hotel|hotell',
    cabin: 'Hütte|cabin|cabane|hytte|hytte|chata|stuga',
    camping: 'Camping Zelt|camping tent|camping tente|camping telt|camping telt|kemping namiot|camping tält',
    wc: 'Toilette WC|toilet|toilettes|toilet|toalett|toaleta|toalett',
    medical_services: 'Erste Hilfe Arzt|first aid doctor|secours médecin|førstehjælp læge|førstehjelp lege|pierwsza pomoc lekarz|första hjälpen läkare',
    info: 'Information|information|information|information|informasjon|informacja|information',
  }],
  ['Natur und Messen|Nature and measuring|Nature et mesures|Natur og måling|Natur og måling|Przyroda i pomiary|Natur och mätning', {
    forest: 'Wald|forest|forêt|skov|skog|las|skog',
    park: 'Baum Park|tree park|arbre parc|træ park|tre park|drzewo park|träd park',
    landscape: 'Berg Gipfel|mountain|montagne|bjerg|fjell|góra|berg',
    pets: 'Tier Hund|animal dog|animal chien|dyr hund|dyr hund|zwierzę pies|djur hund',
    local_florist: 'Blume Garten|flower garden|fleur jardin|blomst have|blomst hage|kwiat ogród|blomma trädgård',
    hive: 'Bienen Imker Honig|bees honey|abeilles miel|bier honning|bier honning|pszczoły miód|bin honung',
    agriculture: 'Traktor Hof Landwirtschaft|tractor farm|tracteur ferme|traktor gård|traktor gård|traktor gospodarstwo|traktor gård',
    waves: 'Pegel See Fluss|water level lake|niveau lac|vandstand sø|vannstand innsjø|stan wody jezioro|vattennivå sjö',
    thermostat: 'Temperatur Messung|temperature|température|temperatur|temperatur|temperatura|temperatur',
    science: 'Probe Labor Messpunkt|sample lab|échantillon laboratoire|prøve laboratorium|prøve laboratorium|próbka laboratorium|prov laboratorium',
    visibility: 'Aussicht Hochsitz|viewpoint|point de vue|udsigt|utsikt|punkt widokowy|utsikt',
    photo_camera: 'Foto|photo|photo|foto|foto|zdjęcie|foto',
  }],
  ['Freizeit und Hinweise|Leisure and notes|Loisirs et remarques|Fritid og noter|Fritid og merknader|Czas wolny i uwagi|Fritid och noter', {
    sports_soccer: 'Fußball Sport|football sport|football sport|fodbold sport|fotball sport|piłka nożna sport|fotboll sport',
    pool: 'Schwimmbad Baden|swimming|piscine|svømmehal|svømming|basen|simning',
    fitness_center: 'Fitness|gym|fitness|fitness|trening|siłownia|gym',
    groups: 'Treffpunkt Gruppe|meeting point group|rendez-vous groupe|mødested gruppe|møteplass gruppe|miejsce spotkania grupa|mötesplats grupp',
    flag: 'Start Ziel Fahne|start finish flag|départ arrivée|start mål|start mål|start meta|start mål',
    star: 'Stern Besonders|star|étoile|stjerne|stjerne|gwiazda|stjärna',
    favorite: 'Herz Lieblingsort|heart|cœur|hjerte|hjerte|serce|hjärta',
    bolt: 'Strom|electricity|électricité|strøm|strøm|prąd|el',
    construction: 'Baustelle|construction|travaux|byggeplads|byggeplass|budowa|bygge',
    warning: 'Achtung Gefahr|warning danger|attention danger|advarsel fare|advarsel fare|uwaga niebezpieczeństwo|varning fara',
    block: 'Gesperrt|closed blocked|fermé|spærret|sperret|zamknięte|avstängt',
    lock: 'Schloss Zugang|lock access|cadenas accès|lås adgang|lås tilgang|zamek dostęp|lås tillträde',
  }],
];

/** → [{ title, icons: [{ name, words }] }] in der Sprache der App (dazu Englisch zum Suchen) */
export function iconGroups(locale) {
  const n = Math.max(0, LANGS.indexOf(String(locale).slice(0, 2)));
  return GROUPS.map(([titles, icons]) => ({ title: titles.split('|')[n],
    icons: Object.entries(icons).map(([name, all]) => { const w = all.split('|'); return { name, label: w[n].split(' ')[0], words: `${w[n]} ${w[1]}`.toLowerCase() }; }) }));
}
