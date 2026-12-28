# Vague 2 : routes d'API, écrans et tâches de fond

40 lots, dans l'ordre où les commencer : les premiers possèdent les blocs que les autres importent. Les routes, les vues et les scripts communs du socle (vague en cours) ne sont dans aucun lot.

|     | Lot                      | Titre                                                                               |  Écrans |  Routes | Lignes Rails | Attend                                                |
| --- | ------------------------ | ----------------------------------------------------------------------------------- | ------: | ------: | -----------: | ----------------------------------------------------- |
| 1   | `exercice-seance`        | Faire un exercice : questions, indices et envoi de la copie                         |       1 |       4 |         1162 |                                                       |
| 2   | `hors-connexion`         | Travailler sans réseau : paquet, copie gardée, envoi au retour                      |       1 |       3 |          958 | exercice-seance                                       |
| 3   | `pwa-notifications`      | App installée, programme d'arrière-plan, notifications et mesures d'usage           |       0 |       7 |          976 |                                                       |
| 4   | `fiche-revision`         | Fiche de révision et « Je m'entraîne »                                              |       1 |       4 |          734 |                                                       |
| 5   | `feuille-papier`         | Feuille d'exercices d'une leçon, et la leçon vue depuis une classe                  |       1 |       1 |          856 | exercice-seance, fiche-revision                       |
| 6   | `lecons`                 | Catalogue des leçons et page d'une leçon, pour chaque rôle                          |       3 |       3 |         1034 | exercice-seance, fiche-revision, feuille-papier       |
| 7   | `assigner`               | Assigner un exercice, suivre et relancer                                            |       3 |       8 |          959 | exercice-seance                                       |
| 8   | `exercice-resultat`      | Page d'un exercice, résultat et corrigé                                             |       2 |       3 |         1059 | exercice-seance, pwa-notifications, assigner          |
| 9   | `feuille-remplir`        | Remplir une feuille « Prépare interros » et vérifier ses réponses                   |       5 |       6 |          670 | exercice-seance, feuille-papier, assigner             |
| 10  | `choisir-ecole-classe`   | Chercher son école, choisir ou changer de classe                                    |       3 |       9 |          989 |                                                       |
| 11  | `connexion`              | Se connecter, appareil reconnu, se déconnecter                                      |       2 |       8 |          872 |                                                       |
| 12  | `code-et-invitations`    | Code oublié, double facteur, invitations par lien                                   |       6 |      13 |          869 |                                                       |
| 13  | `inscription-eleve`      | Inscription d'un élève, lien et code de classe                                      |       2 |       7 |          989 | choisir-ecole-classe, connexion                       |
| 14  | `inscription-enseignant` | Inscription d'un enseignant, compte en attente, ses établissements                  |       5 |      12 |          820 | choisir-ecole-classe, connexion                       |
| 15  | `profil`                 | Profil, photo, numéro, PIN et matières                                              |       8 |      15 |         1014 | pwa-notifications                                     |
| 16  | `annonces-lecture`       | Lire les annonces : cartes, carrousel, audio, modération                            |       2 |       6 |          741 |                                                       |
| 17  | `annonces-ecriture`      | Écrire, programmer et illustrer une annonce, régler les notifications               |       6 |      13 |          933 | pwa-notifications, annonces-lecture                   |
| 18  | `accueil-enseignant`     | Accueil de l'enseignant, choix de ses classes, parrainage                           |       4 |       8 |          674 | annonces-lecture                                      |
| 19  | `classe-enseignant`      | Page d'une classe : élèves, lien, affiches                                          |       5 |       8 |          891 |                                                       |
| 20  | `salles-revision`        | Salles de révision : entrer, salles privées, invitations                            |       6 |      12 |          745 |                                                       |
| 21  | `salles-seances`         | Salles de révision : séances, récré et signalements                                 |       6 |      14 |          998 | salles-revision                                       |
| 22  | `salles-copies`          | Salles de révision : copie en séance, corrigé et notes                              |       2 |       5 |          684 | salles-revision                                       |
| 23  | `cartes-abonnement`      | Cartes d'abonnement : l'élève active, l'équipe vend et encaisse                     |      10 |      16 |          981 |                                                       |
| 24  | `accueil-eleve`          | Accueil de l'élève, sa classe, son parcours                                         |       4 |       6 |          980 | hors-connexion, annonces-lecture, cartes-abonnement   |
| 25  | `site-public`            | Site public : accueil, niveaux, matières, pages, aide, plan du site                 |      10 |      13 |          854 |                                                       |
| 26  | `campagnes-fiches`       | Campagnes de fiches : visiteur, équipe et rapport                                   |       8 |      17 |          710 | exercice-seance, fiche-revision, site-public          |
| 27  | `blog`                   | Blog : lire, écrire et publier un article                                           |       5 |      11 |          935 | annonces-ecriture                                     |
| 28  | `taxonomie`              | Équipe : niveaux, séries, matières et plan de classes                               |      11 |      23 |          988 |                                                       |
| 29  | `structure-ecole`        | Classes et direction d'un établissement : blocs communs équipe et direction         |       3 |      13 |          962 | code-et-invitations                                   |
| 30  | `direction-classes`      | Direction : accueil, classes et niveaux                                             |       4 |      10 |          746 | annonces-lecture, classe-enseignant, structure-ecole  |
| 31  | `direction-personnes`    | Direction : établissement, enseignants, élèves partis, recherche, activité          |       6 |      11 |          639 | classe-enseignant, structure-ecole, direction-classes |
| 32  | `comptes-croissance`     | Équipe : trouver un compte, le supprimer, page Croissance                           |       5 |      10 |          864 |                                                       |
| 33  | `contenus`               | Équipe : modifier, publier et archiver leçons et exercices                          |       6 |      19 |          851 | exercice-seance                                       |
| 34  | `imports`                | Équipe : imports de leçons, d'écoles et de référentiels                             |       3 |       4 |          788 |                                                       |
| 35  | `cockpit-semaine`        | Cockpit : semaine, rétention, entonnoir, écoles, usages, contenus                   |       6 |       6 |          953 |                                                       |
| 36  | `cockpit-personnes`      | Cockpit : activité, utilisateurs, entretiens, santé technique                       |       4 |       5 |          952 | cockpit-semaine                                       |
| 37  | `crm-relances`           | Relances et assistants : liste, clôture, préparer l'appel, dicter, message WhatsApp |       5 |      14 |         1032 |                                                       |
| 38  | `crm-ecole`              | Suivi d'une école : étape, responsable, contacts, journal, rapport pédagogique      |       5 |      17 |          993 | crm-relances                                          |
| 39  | `accueil-equipe`         | Équipe : accueil, référentiel, DRENA, vacances, codes et classes en masse           |       7 |      14 |          809 | comptes-croissance, crm-ecole                         |
| 40  | `ecoles`                 | Équipe : liste et fiche des établissements, code, ajout de classes                  |       6 |      12 |          877 | structure-ecole, crm-ecole                            |
|     | **Total**                |                                                                                     | **182** | **390** |    **35541** |                                                       |

« Écrans » : pages et fenêtres. « Lignes Rails » : contrôleurs, vues et JavaScript. « Attend » : lots dont un bloc est importé ; s'ils tournent en même temps, l'adresse du composant est déjà fixée dans `lots.json` (`shared`).

## Règles des noms

- **API** : un fichier et un contrat par contrôleur Rails, au même chemin (`teams/school_codes` → `server/api/teams/school-codes.routes.ts`, `contracts/teams/school-codes.ts`).
- **Écran** : une vue ou un partial Rails → `web/screens/<même chemin>.tsx`. Un `*.turbo_stream.erb` n'a pas de fichier : sa réponse devient du JSON, et l'écran se met à jour. Deux ou trois petits partials peuvent tenir dans un seul fichier du lot, sauf ceux de `shared`.
- **Adresse** : `web/routes/<adresse, avec $param>/index.tsx`. Une fenêtre a aussi son adresse : ouverte directement, elle montre son contenu dans une page, comme en Rails.
- **Nature d'une route** (`kind`) : `page`, `modal` ; `frame` (bloc chargé après la page : API et composant, pas d'adresse) ; `redirect` ; `json` ; `raw` (octets servis à l'adresse Rails, sans `/api`) ; `write`.

## Fichiers

- `routes.json` : chaque route, ses droits, ses vues, ses use cases, son lot. `roles` dit qui passe la porte ; la policy décide ensuite du cas précis. `team:unverified` : un membre de l'équipe avant son double facteur.
- `lots.json` : les 40 lots. `hors-vague.json` : le socle et ce qui est abandonné, avec la raison.
- `check.ts` : prouve que tout est dans un seul lot. `node js/tools/plan/check.ts` ; avec la sortie de `bin/rails routes --expanded` en argument, il compare aussi route par route.
