# Parcours équipe

Compte : un compte équipe admin, avec PIN et code à six chiffres ; un compte équipe contenu pour les imports. En développement, le compte équipe est `0700000000` ; `bin/rails db:seed` affiche son code actuel.

| # | Étape | Résultat attendu |
|---|---|---|
| 1 | `/login`, contact, PIN, code à six chiffres | Accueil équipe (`/teams`) |
| 2 | Référentiel (`/teams/referential`) | Niveaux, séries, matières, plan des classes cohérents avec le programme |
| 3 | Liste des établissements | Les établissements créés, avec leur DRENA |
| 4 | Ouvrir un établissement | Classes, personnel, code d'établissement |
| 5 | Recherche de compte (`/teams/accounts`) | Un compte existant est trouvé |
| 6 | Imports (`/teams/imports`), avec le compte contenu | Un fichier de leçon invalide est refusé avec ses erreurs ; la liste des cours montre ceux du programme |
| 7 | Tableau de bord | Voir le parcours [DRENA](drena.md) pour le filtre |
| 8 | Se déconnecter | Retour à l'accueil public |

**Chemin d'erreur** : se connecter avec un mauvais code à six chiffres. Résultat attendu : refus, pas d'accès à `/teams`.

À 390 px et sur ordinateur : les formulaires d'administration restent utilisables, aucun défilement horizontal de la page.
