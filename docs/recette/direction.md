# Parcours direction

Compte : la direction d'un établissement créé à l'écran, avec des classes, un enseignant et des élèves actifs. Variantes : une classe vide, une classe d'élèves sans activité, un établissement de nombreux élèves.

| # | Étape | Résultat attendu |
|---|---|---|
| 1 | `/login`, contact et PIN | Accueil de l'espace direction (`/school-admin`) |
| 2 | Lire l'accueil | Établissement, niveaux, effectifs ; activité récente chargée avec les séances du trimestre |
| 3 | Ouvrir un niveau (ex. Tle) | Classes du niveau, séries A1, A2, C et D distinguées |
| 4 | Ouvrir la Tle D | Élèves, enseignants de la classe, indicateurs |
| 5 | Chercher un élève par son nom | Résultat limité à cet établissement |
| 6 | Liste des enseignants | L'enseignant apparaît avec ses classes du lycée |
| 7 | Ouvrir une classe vide | Classe vide : état vide explicite |
| 8 | Dans un établissement de nombreux élèves : parcourir niveaux et classes | Pages rapides malgré le nombre d'élèves ; pagination ou recherche, pas de liste interminable |
| 9 | Se déconnecter | Retour à l'accueil public |

**Chemin d'erreur** : ouvrir l'adresse d'une classe d'un autre établissement. Résultat attendu : refus ou page introuvable ; la direction ne voit que son établissement.

À 390 px et sur ordinateur : aucun défilement horizontal de la page.
