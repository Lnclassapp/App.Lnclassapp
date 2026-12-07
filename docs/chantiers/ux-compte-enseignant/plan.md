# Plan d'exécution — UI/UX du compte enseignant

> Une maquette validée par le porteur par écran, avant chaque lot. Les lots suivent l'ordre décidé le 2026-12-05.

## Graphe

```
Lot A Accueil (validé) → Lot B Classe → Lot C Suivi d'un devoir → Lot D Cours → Lot E Retouches restantes ; Lot F Accès au suivi d'un devoir (droits) ; Lot G Accueil v5 (retouche)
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

## Lot D — Liste des cours de l'enseignant (`/courses`)

- **Type**         : feature · branche `feature/ux-enseignant-cours`
- **Maquette**     : [`maquettes/cours.html`](maquettes/cours.html) (tous les niveaux) et [`maquettes/cours-niveau.html`](maquettes/cours-niveau.html) (un niveau), validées par le porteur le 2026-12-05 (données fictives)
- **Règles**       : skill `ecrans-wave` (mêmes règles que l'élève) ; composants `app/views/shared/screens/`
- **Couche**       : ui + query de lecture si besoin. **Aucune route nouvelle ni modifiée** (`get "courses"` est gelée : on lit les paramètres déjà passés, `level`, `series`, `material`), aucune migration
- **Fichiers**     : `app/views/catalog/courses/` (index et partials enseignant : `_teacher_course`, `_teacher_header`, `_lesson_tiles`, `_lesson_tile`, `_course_group_title`…), le contrôleur `catalog/courses#index` seulement pour transmettre le filtre, la query de liste si besoin, `config/locales/catalog/*.fr.yml`, `app/helpers/navigation_helper.rb` (icônes), les tests associés
- **Ce qui change** :
  1. **Petits rectangles comme l'élève** : les leçons s'affichent en tuiles (grille de 4 sur téléphone, 8 sur ordinateur), regroupées par niveau sous un titre « 3e · 6 leçons ». Plus de longue liste de cartes (≈ 10 000 px à 390 px).
  2. **Numérotation** : chaque tuile porte « Leçon N » dans l'ordre du niveau (fin du « LEÇON 1 » partout) ; les révisions sont repliées, pas listées comme des leçons.
  3. **En-tête** : titre « Fiches de cours », sous-titre = la matière de l'enseignant ; champ « Chercher une leçon » gris uni ; filtres « Mes niveaux », « Tous », 6e … Tle.
  4. **Clic sur un niveau depuis l'accueil** (ex. 3e) : l'écran n'affiche **que les leçons de ce niveau et de la matière de l'enseignant** ; titre « 3e », sous-titre « Mathématiques · 6 leçons », **pas de filtres** des autres niveaux ; flèche retour vers l'accueil.
  5. **« Progression DPFC 2026-2027 » retiré** des fiches/tuiles.
  6. **Barre latérale** : les anciennes icônes (heroicons home, user-group, book-open) pour Accueil, Classes, Cours.
  7. Ce qui ne change pas : l'écran de l'élève, l'écran d'une leçon, la barre du haut de l'accueil.
- **Test associé** : tests de contrôleur/vue (regroupement par niveau et « Leçon N » ; filtre niveau + matière de l'enseignant sans chips ; absence de « Progression DPFC » ; un enseignant ne voit pas les leçons d'une autre matière dans la vue d'un niveau), test des icônes de navigation, tests système touchés relancés
- **Done quand**   : la liste des cours du compte enseignant de recette rend les deux maquettes à 390 px et 1440 px, clair et sombre ; captures envoyées ; PR prête avec la ligne de preuve `bin/ci-quiet`

## Lot E — Retouches restantes et code mort de l'ancien accueil

- **Type**         : retouche + nettoyage · branche `feature/ux-enseignant-retouches` (PR ouverte par l'orchestrateur avec ce plan ; le pilote s'assigne avant de pousser)
- **Maquettes**    : [`maquettes/compte.html`](maquettes/compte.html), [`maquettes/profil.html`](maquettes/profil.html), [`maquettes/choix-classes.html`](maquettes/choix-classes.html), [`maquettes/fiche.html`](maquettes/fiche.html), validées par le porteur le 2026-12-05 (données fictives ; elles font foi)
- **Règles**       : skill `ecrans-wave` (fond `bg-mist`, cartes blanches `rounded-card` groupées, listes plates avec la valeur à droite, flèche retour + grand titre, 3 puis « Voir plus (n) ») ; composants `app/views/shared/screens/` (`_group`, `_row`)
- **Couche**       : ui + query de lecture (fiche élève). **Aucune route nouvelle ni modifiée** (`teachers/classrooms` et `profile` sont gelées), aucune migration
- **Ce qui change** :
  1. **Mon compte** (`/teachers/menu`) : matière en entier (« Mathématiques · LMH », plus « Maths ») — même libellé dans la carte de la barre latérale sur ordinateur ; avatar orange (`primary`) comme partout. Le reste de l'écran est inchangé.
  2. **Mon profil** (`/profile`, vue enseignant, `app/views/identity/profiles/`) : retour vers « Mon compte » (`teacher_menu_path`) au lieu de l'accueil ; mise en page Wave (carte identité, groupe « Mes informations » : Photo, Nom, Numéro, Matière, Inscrit le, action à droite) ; groupe **« Mes établissements · N » qui liste tous les établissements de l'enseignant** (sigle + nom, « en cours » sur l'établissement courant) puis « Ajouter un établissement · N sur 3 » ; groupes « Sécurité » (code secret) et « Apparence » (mode sombre). Le profil de l'élève ne change pas.
  3. **Inviter un collègue** (`/teachers/invite`, `app/views/identity/referrals/show.html.erb`) : retour vers l'accueil enseignant au lieu de « Classes » (l'écran s'ouvre depuis l'accueil et le profil).
  4. **Choix des classes** (`/teachers/classrooms`, `classroom/teaching_selections#index`) : le niveau en petit titre de groupe (« 6ème »), ses classes en lignes à cocher dans une carte blanche ; plus d'icône ni de « 1 classe » répété ; le nombre de classes cochées passe dans le sous-titre (« Au LMH · 14 classes cochées. Vous pourrez en ajouter plus tard. »).
  5. **Fiche élève** (`/classrooms/:id/students/:id`, `classroom/classroom_students#show`) : plus de point en trop après le numéro masqué ; carte de synthèse « 11 faits sur 13 » + médailles en une phrase (« 2 bronze · 6 or · 3 diamant ») + pastille « N en retard » ; **« Devoirs de <matière> » : seulement les devoirs des matières de l'enseignant** (même règle que l'écran Classe, lot B), liste plate titre / « Pour <date> · fait le <date> » / médaille ou « En retard » à droite, 3 puis « Voir plus (n) » ; « Fait seul · 30 derniers jours » en liste plate ; « Gérer » en lignes (Code de récupération, Retirer de la classe en rouge) ; une seule colonne sur ordinateur (plus de grand vide).
  6. **Code mort de l'ancien accueil** (décision du porteur) : retirer ce que l'accueil n'utilise plus depuis le lot A — `TeacherFollowUpsQuery#history` sur 30 jours, le calcul des médailles de l'accueil, les partials de `app/views/classroom/teacher_homes/` devenues orphelines — **et les tests qui leur sont liés** (`test/infrastructure/queries/classroom/teacher_follow_ups_query_test.rb`, parties de `archived_classroom_reads_test.rb`). Vérifier par `grep` avant chaque suppression qu'aucun autre écran ne s'en sert.
  7. **Suivi d'un devoir** (reprise de #779) : le titre de la page sort du `<nav>` du retour ; seul le lien de retour reste dans le `<nav>`.
- **Test associé** : retour de « Mon profil » et d'« Inviter un collègue » ; profil qui liste les 2 établissements du compte de recette ; choix des classes sans « N classe(s) » répété ; fiche élève sans devoir d'une autre matière (test de lecture), « Voir plus (n) », numéro sans point final ; libellé « Mathématiques » ; tests système touchés relancés
- **Done quand**   : les 4 écrans du compte enseignant de recette rendent les maquettes à 390 px et 1440 px, clair et sombre ; captures envoyées au porteur ; PR prête avec la ligne de preuve `bin/ci-quiet` ; revue `silent-failure-hunter` si une query est touchée

## Lot F — Accès au suivi d'un devoir par l'adresse (droits)

- **Type**         : bugfix (droits) · branche `fix/ux-enseignant-suivi-matiere`
- **Décision**     : porteur, 2026-12-05 (point 1 du lot B) : un enseignant de la classe qui **n'enseigne pas la matière du devoir** ne peut plus ouvrir son suivi, même en tapant l'adresse. **On resserre seulement** : l'équipe garde l'accès ; la direction reste refusée (ADR-0072 §4.5, inchangé) ; un enseignant d'un autre établissement garde sa réponse actuelle.
- **Couche**       : domaine (`Policies::Classroom::FollowAssignmentPolicy`, qui reçoit la matière du devoir) + contrôleur `classroom/assignment_follow_ups#show` (passe la matière, même rendu de refus 403 qu'aujourd'hui). Aucune route, aucune migration, aucun écran.
- **Règle de matière** : la même que l'écran Classe du lot B (devoirs des matières déclarées par l'enseignant dans l'établissement). Un enseignant sans matière déclarée est refusé. Si le devoir n'a pas de matière lisible : option prudente = refus, entrée dans `## À trancher`.
- **Test associé** : tests de policy rouges d'abord (enseignant de la matière → accès ; autre enseignant de la classe → refus ; sans matière déclarée → refus ; équipe → accès ; direction → refus ; élève → refus) ; test de contrôleur sur l'adresse directe (403) ; aucun lien de l'application vers un suivi refusé (écran Classe, accueil, fiche élève).
- **Done quand**   : PR prête avec la ligne de preuve `bin/ci-quiet` ; revue `security-reviewer` (policy et contrôleur touchés).

## Lot G — Accueil v5, pastilles, sigles et menu du compte (retouche)

- **Type**         : retouche (vues et helpers d'affichage) · branche `feature/ux-enseignant-accueil-v5`, depuis `Develop`, PR propre vers Develop (sans lien avec #795, Salle de révision)
- **Maquettes**    : [`maquettes/accueil-v5.html`](maquettes/accueil-v5.html), [`maquettes/pastilles-niveaux.html`](maquettes/pastilles-niveaux.html), [`maquettes/compte.html`](maquettes/compte.html) — validées par le porteur (2026-12-07 ; compte.html au lot E), données fictives
- **Règles**       : skill `ecrans-wave` ; tokens Tailwind seulement ; `t(".key")` ; en-tête HITL
- **Couche**       : UI + helpers d'affichage. **Aucune route, aucune migration, aucun droit, aucun use case.**
- **Fichiers**     : `app/views/classroom/teacher_homes/` (show et partials), `app/views/classroom/teacher_menus/show.html.erb`, `app/helpers/classroom/teacher_home_helper.rb`, `app/helpers/components_helper.rb` (pastille ronde à icône), icônes `ui_icon` manquantes au même format, `config/locales/**` touchées, tests associés
- **Ce qui change** :
  1. **Accueil (`/teachers`)** : bandeau orange sous l'avatar et « Besoin d'aide ? », puis feuille `bg-mist` aux coins hauts arrondis posée sur le bandeau ; cartes blanches posées sur la feuille, avec un espace sous la ligne avatar. Espaces entre sections : 12 px sur téléphone. Titres de section cachés sur téléphone, visibles dès `lg`.
  2. **Mes classes** : inchangé (3 classes puis « Voir plus (n) », « + Ajouter une classe »).
  3. **Règle des pastilles** (niveaux, Inviter, Plus) : rond pastel avec une icône, libellé dessous. Fiches de cours : jusqu'à 8 pastilles (« Inviter » comprise : 7 niveaux au plus), toutes affichées ; au-delà, 6 niveaux + « Inviter » + « Plus » (sans nombre) en dernier. La liste des cours n'est pas touchée (lot H).
  3 bis. **Salle de révision** (pilote seulement, même lien et même condition qu'avant) : pastille au format d'« Inviter » (rond pastel, ampoule, libellé dessous) dans la grille, avant « Inviter » ; l'ancien bouton cerclé disparaît. Les pastilles fixes (Salle de révision, Inviter) comptent dans les 8 : niveaux + fixes ≤ 8 → tout ; sinon autant de niveaux que possible pour que niveaux + fixes + « Plus » = 8 (décision du porteur, 2026-12-07).
  4. **Une icône par niveau** : 6e crayon, 5e règle, 4e calculatrice, 3e trophée, 2de livre, 1re ampoule, Tle toque ; les séries gardent l'icône de leur niveau, la couleur pastel les distingue. Icônes du jeu `ui_icon` si elles y sont, sinon ajoutées au même format.
  5. **Sigles de classe uniques** : initiale du niveau + lettre de série + numéro (« 1re A 1 » → « 1A1 », « Tle A 2 » → « TA2 », « 1re D » → « 1D », « Tle D » → « TD ») ; sans série, nom court du niveau + numéro (« 3ème 1 » → « 3e1 »).
  6. **Annonces** : sans nom ni logo de l'auteur (déjà le cas : ne rien casser).
  7. **Menu « Mon compte » (`/teachers/menu`)** : appliquer `maquettes/compte.html` — fond gris, cartes blanches groupées.
- **Test associé** : helper des sigles (cas ci-dessus, deux classes d'un même niveau et série → sigles distincts) ; règle des pastilles (7 niveaux + Inviter → 8 pastilles ; 8 niveaux → 6 + Inviter + Plus) ; icône par niveau ; menu du compte rendu en cartes groupées ; tests système touchés (`bin/system-changed`)
- **Done quand**   : accueil et menu du compte rendent les maquettes à 390 et 1440 px, clair et sombre ; captures avant/après envoyées (jamais commitées) ; PR prête avec la ligne de preuve `bin/ci-quiet`

## Lot H — Fiches de cours sans puces de niveau (`/courses`)

- **Type**         : retouche · branche `feature/ux-enseignant-cours-sans-puces`
- **Décision**     : porteur, 2026-12-07 : « rend /courses identique a /courses?level=tle&series=d…, mais garde les niveaux ».
- **Périmètre**    : sur `/courses` sans niveau, retirer les puces de niveau (« Mes niveaux », 6e … Tle) de `_teacher_header` et le code mort (`teacher_level_chips`, clés `levels_label`/`all_mine`). Les groupes de tuiles par niveau et leur titre restent. Puces de matière du bivalent inchangées (elles existent aussi sur la page d'un niveau).
- **Hors périmètre** : page d'un niveau, `_teacher_levels`, `_lesson_tile`, élève, accueil ; aucune route, migration ni droit.
- **Test associé** : tests de contrôleur et système adaptés (`#courses_level_chips` absent, titres de groupe présents), rouges d'abord.
- **Done quand**   : captures avant/après de `/courses` et d'un niveau à 390 et 1440 px, clair et sombre.

## Décisions ouvertes

- [x] Croix des annonces sur l'accueil enseignant (UDR-0077 §3.1 la refusait) — le porteur a validé la maquette qui la montre, après signalement du conflit : on la met et l'UDR du lot amende UDR-0077 §3.1.
