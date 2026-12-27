# WMap 3.3.0

WMap synchronise maintenant aussi tes parcours directement avec ton cloud. La page d’un parcours est plus compacte. Désormais, tu vois avant la mise à jour l’essentiel de ce qu’apporte une nouvelle version. Ensuite, WMap montre toutes les nouveautés, en détail sur une page comme celle-ci. Et beaucoup de nouveaux parcours à la fois apparaissent aussitôt dans ta liste.

## Nouveautés

### Synchroniser les parcours avec ton cloud

WMap synchronise maintenant tes parcours directement avec Nextcloud, IONOS HiDrive ou un autre service WebDAV, même dans le navigateur et sans logiciel de synchronisation.

Sous « Sauvegarde et synchronisation », choisis « Cloud », saisis l’adresse, le nom d’utilisateur et le mot de passe, puis choisis un dossier ou crées-en un. Connecte le même dossier sur chaque appareil et tu as partout les mêmes parcours, favoris et réglages. Les fichiers supprimés y restent 30 jours dans une corbeille. Les requêtes passent par le serveur WMap, qui n’en enregistre rien. Un cloud accessible uniquement dans ton réseau domestique ne fonctionne donc pas. Le dossier sur l’appareil reste possible, comme avant.

![Synchroniser les parcours avec ton cloud](cloud.webp)

### Page du parcours plus compacte

La date, la couleur du tracé et toutes les valeurs sont maintenant regroupées, suivies aussitôt des courbes. Les autres parcours de la carte sont en gris pâle.

En haut se trouvent la date, le sport, la source et les étiquettes, puis de petites tuiles avec toutes les valeurs. Au lieu de la cadence, la marche et la course affichent le nombre total de pas, l’aviron et la pagaie les coups, la natation les mouvements. WMap les calcule à partir de la cadence, ta montre peut donner un chiffre légèrement différent. Pour le ski et le snowboard, tu vois le dénivelé descendu. « Comparer avec 4 parcours » se trouve maintenant sous les tours. Dans une comparaison, la carte ne montre que les parcours comparés : le tien en bleu, celui que tu touches en orange, les autres en gris.

![Page du parcours plus compacte](tourseite.webp)

### Beaucoup de nouveaux parcours, visibles aussitôt

Les nouveaux parcours du dossier et de Health Connect apparaissent aussitôt dans la liste, même 150 d’un coup. Ils sont lus en arrière-plan, et bien plus vite.

Touche un parcours que WMap n’a pas encore lu : il charge aussitôt celui-là et l’affiche. Avec beaucoup de nouveaux fichiers, WMap demande tout de suite s’il doit tous les ajouter, au lieu de tout lire d’abord. Avec Health Connect, les tracés arrivent d’abord, puis le pouls et la cadence.

![Beaucoup de nouveaux parcours, visibles aussitôt](viele-touren.webp)

### Voir les nouveautés avant la mise à jour

L’annonce d’une nouvelle version indique les principales nouveautés dans ta langue. Après la mise à jour, tu les vois toutes, en détail avec images si tu veux.

Comme avant, une annonce s’ouvre dès qu’une nouvelle version est disponible. Ce qui est nouveau : elle contient les trois titres les plus importants, même si tu as sauté plusieurs versions. Après la mise à jour, la liste complète s’ouvre. De là, « En détail avec images » ouvre la page de la version, et la flèche en haut à gauche te ramène.

![Voir les nouveautés avant la mise à jour](hinweis.webp)

### Notes de version plus claires

D’abord les nouveautés, la plus importante en tête, puis les corrections.

Les corrections sont numérotées : tu les retrouves facilement sur la page détaillée. Sur ordinateur, la page détaillée affiche à gauche un sommaire qui te mène directement à chaque point.

## Corrections

- **Fix 1:** « Plus tard » fonctionne tout de suite : l’annonce d’une nouvelle version s’affichait jusqu’à trois fois de suite.
- **Fix 2:** Les fichiers GPX dont le parcours n’a pas de nom ne pouvaient pas être lus.
