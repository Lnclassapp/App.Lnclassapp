# Plan d'exécution — UI/UX du compte enseignant

> Une maquette validée par le porteur par écran, avant chaque lot. Les lots suivent l'ordre décidé le 2026-12-05.

## Graphe

```
Lot A Accueil (validé) → Lot B Classe → Lot C Suivi d'un devoir → Lot D Cours → Lot E Retouches restantes
```

---

## Lot A — Accueil enseignant (`/teachers`)

- **Type**         : feature · branche `feature/ux-enseignant-accueil`
- **Maquette**     : [`maquettes/accueil.html`](maquettes/accueil.html), validée par le porteur le 2026-12-05 (fait foi ; les données y sont fictives)
- **Règles**       : skill `ecrans-wave` (mêmes règles que l'élève), composants `app/views/shared/screens/` (`_group`, `_row`, « Voir plus (n) »)
- **Couche**       : ui + query de lecture si besoin (pas de nouvelle table, pas de migration, pas de route)
- **Fichiers**     : `app/views/classroom/teacher_homes/` (show, `_to_follow`, `_to_follow_row`, `_history`, `_follow_ups`, `_course_levels`),
                     `app/infrastructure/queries/classroom/teacher_home_query.rb` et la query de l'historique si l'historique change de fenêtre,
                     `config/locales/classroom/teacher_homes.fr.yml`, l'ordre `HOME_SECTIONS[:teacher]`, les tests associés
- **Ce qui change** :
  1. **Ordre des sections** : Classes, Fiches de cours (niveaux), Annonces, Historique. « Cette semaine » est **retirée**.
  2. **Classes** : liste plate en carte blanche (`shared/screens/group` + `row`), la classe la plus en retard d'abord ; ligne = pastille (sigle de la classe), nom, détail gris « N devoirs en retard » (ou l'effectif), valeur à droite « 40/40 » + « élèves en retard ». Plus de texte orange. 3 lignes puis « Voir plus (n) », qui déplie aussi « Ajouter une classe ».
  3. **Fiches de cours** : grille des niveaux dans une carte blanche ; la tuile « Inviter » reste au bout de la grille (comme l'élève).
  4. **Annonces** : la même carte que l'accueil de l'élève (carrousel, expéditeur et logo, titre, texte, illustration, audio, croix pour masquer).
  5. **Historique** : les devoirs et exercices de l'enseignant **de la semaine** ; titre en entier (deux lignes au plus, plus de troncature), détail « classe · à rendre <date> » + pastille « N en retard », valeur à droite « 6/12 » + « faits ». **Médailles retirées.** 3 lignes puis « Voir plus (n) ». Section masquée si vide.
  6. **Téléphone** : titres de section masqués (Mes classes, Fiches de cours, Annonces, Historique), gardés pour les lecteurs d'écran (`sr-only`) ; visibles sur ordinateur.
  7. **Barre de navigation inchangée** (bandeau orange avec « Besoin d'aide ? » sur téléphone, barre du haut et barre latérale sur ordinateur).
- **Test associé** : tests de contrôleur/vue de l'accueil enseignant (ordre des sections, « Voir plus (n) », absence de « Cette semaine » et des médailles, historique de la semaine), tests système touchés relancés
- **Done quand**   : l'accueil du compte enseignant de recette rend la maquette à 390 px et à 1440 px, clair et sombre ; captures envoyées au porteur ; PR prête avec la ligne de preuve `bin/ci-quiet`

## Lot B — Écran Classe (`/classrooms/:id`, vue enseignant)

- **Type**         : feature · branche `feature/ux-enseignant-classe`
- **Maquette**     : [`maquettes/classe.html`](maquettes/classe.html) et [`maquettes/classe-menu.html`](maquettes/classe-menu.html) (menu ⋮ ouvert), validées par le porteur le 2026-12-05 (données fictives)
- **Règles**       : skill `ecrans-wave` ; composants `app/views/shared/screens/`
- **Couche**       : ui + query de lecture (filtre des devoirs par matière de l'enseignant). Pas de migration, pas de nouvelle route.
- **Fichiers**     : `app/views/classroom/classrooms/` (show, `_header`, `_link`, `_session_days`, `_assigned_exercises`, `_gaps`, `_roster*`), la query des devoirs de la classe, `config/locales/classroom/classrooms.fr.yml`, les tests associés. Aucun fichier de `classroom/teacher_homes/` (lot A).
- **Ce qui change** :
  1. **En-tête intérieur** : flèche retour (`aria-label`) + grand titre (nom de la classe) + sous-titre « établissement · année · séances le <jours> ». Menu ⋮ : « Inscrire des élèves » (ouvre code, WhatsApp, lien, QR code), « Jours de séance », « Archiver la classe » (si l'action existe déjà). Le bloc « Inscrire vos élèves » et la ligne « Jours de séance » quittent le corps de l'écran. Classe sans élève : le bloc d'inscription reste en tête (jamais d'écran vide).
  2. **Devoirs** : **seulement les devoirs des matières de l'enseignant** (décision du porteur, 2026-12-05 ; UDR à poser) ; titre « Devoirs de <matière> » (une matière) ou « Devoirs » (plusieurs). Liste plate : titre en entier, détail « type · pour <date> » + pastille « N en retard », valeur à droite « 10/40 » + « faits », lien vers le suivi. 3 puis « Voir plus (n) ». Section masquée si vide.
  3. **Fiches à revoir** : une ligne plate (titre, « N élèves n'ont pas encore levé cette fiche », chevron) ; 3 puis « Voir plus (n) ».
  4. **Élèves** : titre « N élèves · M nouveaux » ; champ de recherche gris plein avec placeholder « Chercher un élève » ; le compteur « 40 en retard · 0 à jour » devient des filtres avec leur nombre (« Tous 40 », « En retard 40 », « À jour 0 », « Pas encore », puis les médailles) ; rangée de filtres qui défile avec un fondu à droite (rien de coupé sans indice) ; liste plate (avatar, nom, détail « N devoirs en retard », pastille d'état à droite) ; 3 puis « Voir plus (n) ».
  5. Titres de section visibles sur téléphone et sur ordinateur (écran intérieur).
- **Test associé** : un enseignant de maths ne voit pas un devoir de Français de la même classe (test de query + contrôleur) ; menu ⋮ ; classe vide garde l'inscription ; « Voir plus (n) » ; filtres avec nombres ; tests système touchés relancés
- **Done quand**   : l'écran Classe du compte enseignant de recette rend la maquette à 390 px et 1440 px, clair et sombre, menu ouvert ; captures envoyées ; PR prête avec la ligne de preuve `bin/ci-quiet`

## Lot C — Suivi d'un devoir (`/classrooms/:id/assignments/:id`) et remédiation en classe

- **Type**         : bugfix (compteurs) + feature (remédiation en classe) · branche `feature/ux-enseignant-suivi-devoir`
- **Maquette**     : [`maquettes/devoir.html`](maquettes/devoir.html), validée par le porteur le 2026-12-05 (données et énoncés fictifs ; formules rendues en vraie notation dans l'application)
- **Règles**       : skill `ecrans-wave` ; `app/views/shared/screens/`
- **Couche**       : ui + query de lecture (compteurs, lacunes, choix de l'exercice). Pas de migration, pas de nouvelle route, pas de génération par IA.
- **Ce qui change** :
  1. **En-tête intérieur** : flèche retour vers la classe, titre du devoir en entier, sous-titre « classe · matière · N questions · à rendre <date> », bouton secondaire « Voir l'exercice ».
  2. **Où en est la classe** (bugfix) : trois chiffres cohérents « N faits · M pas encore faits · T élèves » (faits + pas encore faits = élèves), barre d'avancement ; plus de cases de médailles à 0, les médailles passent dans une phrase (« Parmi les 10 copies : 5 en Or, 5 en Bronze ») ; le « Prochain geste » ne dit plus « la classe a atteint l'Argent » quand des élèves n'ont pas rendu : il propose « Relancer les M sur WhatsApp » (lien de relance existant).
  3. **Questions les moins réussies** : triées de la moins à la plus réussie, score à droite « 4/10 justes » ; 3 puis « Voir plus (n) ».
  4. **Remédiation à faire en classe** (nouveau) : un exercice **de la banque de la même fiche** (déjà écrit et validé), choisi pour viser les questions les moins réussies et la lacune la plus fréquente de la classe (règle de choix de l'ADR-0101, lacunes lues sous `ReadClassroomPolicy`) ; carte : « Exercice proposé », titre, pourquoi (« Fait pour les questions 3 et 4… N élèves sur T ont la lacune … »), pastilles (nombre de questions, durée estimée si elle existe), puis chaque question avec la question ratée qu'elle vise, sa **correction détaillée** (bonne réponse + explication de la fiche) et, si la fiche la porte, l'erreur fréquente ; 2 questions puis « Voir plus (n) ». **Aucun bouton** (ni projeter, ni assigner) : l'enseignant lit et corrige au tableau. Section masquée si aucune copie, aucune lacune ou aucun exercice adapté (jamais de section vide). La correction n'est visible que de l'enseignant (jamais de l'élève : décision du 2026-09-25).
  5. **Élèves** : filtres chiffrés « Pas encore faits M » (sélectionné par défaut), « Faits N », puis les médailles présentes ; liste plate, 3 puis « Voir plus (n) » (plus de liste entière).
- **Test associé** : compteurs cohérents (faits + pas encore faits = élèves) avec un devoir échu ; « Prochain geste » sans médaille trompeuse ; choix de l'exercice de remédiation (vise la question la moins réussie, jamais l'exercice du devoir lui-même, section absente sans exercice adapté) ; un élève ne voit jamais la correction (test de policy) ; « Voir plus (n) » ; tests système touchés relancés
- **Done quand**   : le suivi d'un devoir du compte enseignant de recette rend la maquette à 390 px et 1440 px, clair et sombre ; captures envoyées ; PR prête avec la ligne de preuve `bin/ci-quiet` ; revue `security-reviewer` (policy touchée)

## Lots D et E

Maquette à faire et à valider avant lancement (consigne du porteur).

Déjà au lot E (retouche, décision du porteur du 2026-12-05) : retirer le code que l'accueil n'utilise plus depuis le lot A (`TeacherFollowUpsQuery#history` sur 30 jours, calcul des médailles de l'accueil, partials devenues orphelines) **et les tests qui leur sont liés**. Vérifier avant suppression qu'aucun autre écran ne s'en sert.

## Décisions ouvertes

- [x] Croix des annonces sur l'accueil enseignant (UDR-0077 §3.1 la refusait) — le porteur a validé la maquette qui la montre, après signalement du conflit : on la met et l'UDR du lot amende UDR-0077 §3.1.
