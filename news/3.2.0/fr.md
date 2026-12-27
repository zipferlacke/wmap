# WMap 3.2.0

Cette version affiche cartes des restaurants, photos et prix des carburants sur le lieu, trouve les lignes de bus et de train et apporte de nouveaux outils pour tes parcours. Les établissements, prix et trajets des images sont des exemples.

## Nouveautés

### Menus dans l’application

« Carte » se trouve sur le lieu à côté de « Site web » et ouvre les plats dans leur propre panneau, avec recherche et rubriques.

WMap lit la carte sur le site de l’établissement. Il lit aussi les cartes en PDF, l’original reste à côté. Si une carte n’est faite que d’images, WMap reconnaît le texte sur ton appareil. La lecture des PDF est encore expérimentale, les plats et les prix peuvent donc différer. Si WMap ne peut pas lire une carte, un bouton mène au site.

![Menus dans l’application](speisekarte.webp)

### Chercher bus et trains

Cherche par exemple « Göttingen Bus 154 » ou « Prag Tram 22 » : tu vois le tracé sur la carte et les prochains départs à ton arrêt.

En haut, tu changes de sens. Si la ligne a plusieurs destinations ou itinéraires, tu en choisis un. Touche un départ pour voir tout le trajet. Les départs des jours suivants se consultent aussi.

![Chercher bus et trains](linien.webp)

### Bus et train dans plusieurs pays

Départs, parcours des courses et correspondances existent désormais aussi dans presque toute l’Europe, aux États-Unis et dans bien d’autres pays.

Les horaires viennent de Transitous, un projet communautaire libre.

### Photos et images des lieux

Curiosités, places et sentiers montrent des photos libres ; restaurants, commerces, hôtels et musées des images de leur propre site.

Touche une image pour la voir en grand et faire défiler les suivantes. Les photos libres indiquent l’auteur et la licence. L’aperçu de l’application cite toutes les sources de données.

![Photos et images des lieux](fotos.webp)

### Horaires avec jours fériés

Tu vois les sept prochains jours avec la date, jours fériés compris, dans presque toute l’Europe, aux États-Unis et au Canada.

Si l’information manque pour un jour férié, c’est indiqué. Une fenêtre dédiée permet de saisir des horaires, aussi pour certains jours fériés, les congés et les changements de dernière minute, chaque année ou cette fois seulement. Le lieu affiche ces jours jusqu’à deux mois à l’avance.

![Horaires avec jours fériés](oeffnungszeiten.webp)

### Des lieux plus clairs

Itinéraire, Partager et Enregistrer sont visibles d’emblée, le reste se trouve derrière la flèche.

S’il manque les horaires ou la carte, tu peux les ajouter ou les proposer sur place. Si tu appuies longuement sur une maison, l’adresse apparaît immédiatement, sans attente.

### Carburants et bornes

Les prix des carburants existent aussi en France, en Autriche, en Espagne, en Italie, en Slovénie, en Islande et au Mexique. Les bornes se filtrent « dès 50 kW ».

La puissance et les points libres figurent aussi le long de l’itinéraire et dans la voiture. WMap n’indique qu’en Allemagne si une borne est libre. Des stations-service, tu passes directement aux bornes, et la recherche comprend aussi « borne électrique » et « borne rapide ».

![Carburants et bornes](spritpreise.webp)

### Routes barrées et travaux

Les routes barrées hors autoroute apparaissent comme couche sur la carte et sur ton itinéraire, avec « Contourner ».

C’est disponible pour de grandes parties de l’Allemagne, les Pays-Bas, la Belgique, le Luxembourg, la France, la Finlande et la Lituanie.

![Routes barrées et travaux](sperrungen.webp)

### Chemins et boucles à découvrir

« Découvrir » montre avant le départ la durée, la montée et le profil. « Proposer une boucle » trouve trois boucles de la longueur voulue.

Pour les chemins figurent aussi la part non revêtue, le parking et l’arrêt au départ et si tu les as déjà parcourus. « Démarrer » t’y conduit, « Enregistrer » garde le chemin. Les boucles existent dans le planificateur à pied, à vélo et en voiture. Si tu ne devais arriver qu’après le coucher du soleil, WMap le signale et le planificateur indique l’heure limite de départ.

![Chemins et boucles à découvrir](runden.webp)

### Découper et colorer les parcours

Coupe le début et la fin, divise ou relie des traces et supprime les sauts GPS. Colore la ligne selon la vitesse, la pente, le pouls ou l’altitude.

L’original peut être restauré à tout moment. La légende montre les valeurs réelles. Le filtre de « Mes parcours » affiche de nouveau « Tous les types », et les traces sans type (« GPX ») se filtrent à part.

![Découper et colorer les parcours](zuschneiden.webp)

### Android Auto : favoris

Tes premiers favoris sont directement dans la recherche de la voiture et mènent à l’itinéraire en un geste.

## Corrections

- **Fix 1:** Dans le graphique d’un parcours, l’infobulle était mal placée après un défilement et toute la page pouvait glisser sur le côté.
- **Fix 2:** « Mettre à jour » s’arrêtait parfois sur une erreur de chargement alors que la nouvelle version était prête.
