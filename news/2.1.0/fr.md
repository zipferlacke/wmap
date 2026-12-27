# WMap 2.1.0

WMap fonctionne désormais dans Android Auto, t’aide à contribuer et permet de faire plus avec les parcours enregistrés.

## Nouveautés

### WMap dans Android Auto

La recherche, les itinéraires, « Mes parcours » et les lieux à proximité sont aussi sur l’écran de la voiture, avec le guidage vocal.

Touche des lieux sur la carte ou cherche des parkings et des stations-service à proximité. La fiche d’un lieu calcule aussitôt l’itinéraire, et tu en choisis un autre sur la carte. En route, WMap te pose si tu veux de brèves questions pour contribuer.

![WMap dans Android Auto](auto.webp)

### La destination est le parking

Si tu vas en voiture dans un commerce, un café ou un restaurant, le trajet s’arrête au parking juste devant.

C’est le cas quand un parking public se trouve directement près du lieu. L’épingle reste sur le commerce, un « P » marque la fin du trajet.

### Contribuer plus facilement

De brèves questions sur des lieux arrivent pendant la navigation ou à la fin du trajet. Tu choisis lesquelles dans les réglages, sous « En route ».

Modifier les lieux est aussi plus simple : la fenêtre ne montre que ce qui correspond au type de lieu.

### Parcours enregistrés plus riches

Les parcours ont la couleur de leur sport ou la tienne, les anciens sont plus pâles. Tu peux masquer des années ou des parcours isolés.

Tu peux refaire un parcours en navigation, l’ouvrir comme planification et le partager avec le pouls. Les parcours en double, par exemple de la montre et du téléphone, se fusionnent sous « Sauvegarde et synchronisation », où tu choisis quel tracé et quelles données de santé garder.

![Parcours enregistrés plus riches](tour.webp)

### Enregistrer pendant la navigation

Au démarrage d’un parcours, WMap demande s’il faut l’enregistrer. La navigation a un bouton pour cela, avec pause et fin.

### Ouvrir des fichiers GPX

Ouvre des fichiers GPX avec WMap comme parcours enregistré ou prévu, sur ordinateur aussi en les faisant glisser.

### Tout pour la route sous « Hors ligne »

La nouvelle page dans l’aperçu montre ce qui est sur ton appareil sans réseau : cartes, parcours et cartes de navigation.

Avec un dossier connecté, seuls le dernier mois et ce que tu marques comme « Disponible hors ligne » restent dans l’application. Les parcours plus anciens sont dans le dossier. Tu peux régler la période. La dernière vue de la carte passe aussi à tes autres appareils par le dossier.

### Liens et raccourcis

Les lieux, itinéraires et parcours partagés s’ouvrent directement dans l’application Android et affichent logo et description dans les messageries.

Sous Android et Linux, tu accèdes à « Planifier un itinéraire », « Enregistrer » et « Mes parcours » depuis l’icône de l’application.

### Résultats numérotés et tracés plus larges

Dans chaque liste de résultats, un numéro figure près du nom, et tu retrouves le même sur la carte. Les itinéraires et leurs variantes se voient mieux.

![Résultats numérotés et tracés plus larges](treffer.webp)

### GPS plus stable et moins de batterie

La position saute moins pendant la navigation, et WMap consomme moins d’énergie dans l’ensemble.

L’image dans l’image ne montre plus que l’essentiel : la carte avec ta position, la flèche et la distance.

## Corrections

- **Fix 1:** Dans l’application Android, la navigation signalait l’absence de GPS alors qu’il était là, et des annonces manquaient.
- **Fix 2:** Après un moment, l’application Android ne répondait plus (« Page Web non disponible »).
- **Fix 3:** À l’arrêt, la position dérivait et la vitesse n’était pas à 0.
- **Fix 4:** La recherche par catégorie et de lieux le long de l’itinéraire ne donnait rien ou seulement lentement dans les applications.
- **Fix 5:** Des parcours supprimés sur un appareil revenaient d’autres appareils par le dossier.
- **Fix 6:** La synchronisation du dossier créait plusieurs fois les parcours de Health Connect et recommençait à chaque changement de page.
- **Fix 7:** Après le démarrage, la carte restait parfois toute petite dans un coin.
- **Fix 8:** Petits défauts d’affichage des boutons dans la navigation, des longues réponses et des parcours partagés.
