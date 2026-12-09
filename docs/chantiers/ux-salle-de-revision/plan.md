# Plan — ux-salle-de-revision (retouche)

Retouche d'interface des écrans de la Salle de révision (chantier `salle-de-revision`, lots 0, A, B, C intégrés), demandée par le porteur le 2026-12-07 : « améliore l'UI/UX de la fonctionnalité de révision, teste tous les écrans, assure-toi qu'ils respectent nos spécifications UI/UX ». Références : UDR-0197 (parcours), UDR-0173 et skill `ecrans-wave` (8 règles), UDR-0005 (tokens).

Aucune route, migration, règle d'accès ni use case touché. Les lots D et E du chantier `salle-de-revision` (composition, corrigé) ne sont pas commencés : ils ne sont pas dans ce lot.

## Lot U — Écrans de la Salle de révision au format Wave

Branche `feature/ux-salle-de-revision`, depuis Develop.

### Constats (audit du 2026-12-07 sur develop.lnclass.com, élève pilote, 390 et 1440 px, clair et sombre)

| # | Écran | Constat | Gravité |
|---|---|---|---|
| 1 | Salle de révision (`/salle-de-revision`) | Le champ « Nom de la salle » déborde à 390 px : défilement horizontal de la page | Bloquant |
| 2 | Séances, Programmer une séance, Récré, Rejoindre une salle privée | Rendus hors du shell de l'application : ni marge latérale (texte collé au bord), ni menu sur ordinateur, fond blanc | Bloquant |
| 3 | Ma classe (`/salle-de-revision/classe/:id`) | Deux boutons « Séances » et « Récré » sur un écran vide : rien de valeur à l'écran (règle 1) ; UDR-0197 attend annonces, séances à venir et Récré | Majeur |
| 4 | Tous | Sections vides affichées (« Aucune annonce. », « Aucun message. », « Aucune séance programmée. », « Aucune salle privée pour le moment. ») : règle 2 | Majeur |
| 5 | Tous | Fond blanc, cartes à bordure, liens bleus soulignés : ni fond `bg-mist`, ni cartes blanches groupées, ni listes plates (règles 5 et 7) | Majeur |
| 6 | Rejoindre une salle privée | Pas de flèche retour (règle 4) | Majeur |
| 7 | Salle de révision | Création d'une salle privée (champ + bouton) posée en permanence au milieu de l'écran | Mineur |

### Changements

1. **Shell** : les écrans des contrôleurs `StudyRoomActivityController` et `StudyRoomInvitationsController` prennent le layout `shell` (même règle que `AuthenticatedController`) pour un acteur connecté ; l'invité sans compte (`kind = invite`, invitation enseignant) garde le layout actuel. Aucune règle d'accès ne change.
2. **Salle de révision** : écran Wave — groupe « Ma classe » (ligne plate par classe, icône, chevron), groupe « Salles privées » (lignes plates ; masqué s'il est vide), puis une carte d'actions « Créer une salle privée » et « Rejoindre avec un code ». Le formulaire de création ne casse plus la largeur (champ `w-full`).
3. **Ma classe** : écran intérieur (flèche retour + grand titre). Lignes plates « Séances » (valeur : nombre de séances à venir) et « Récré » (valeur : annonces ou messages s'il y en a), au lieu des deux boutons. Prochaine séance montrée en tête si elle existe.
4. **Séances, Programmer une séance, Récré, Rejoindre, Salle privée** : écrans intérieurs Wave — fond gris, groupes blancs `rounded-card`, libellés de section `text-mute`, listes plates, 3 éléments puis « Voir plus (n) ».
5. **Sections vides** : masquées, titre compris. Exception : la liste des séances vide garde une seule ligne d'état vide sous l'action « Programmer une séance » (UDR-0197 : états vides prévus), et la Récré garde le formulaire d'envoi.
6. Tokens seulement, `t(".key")`, en-tête HITL, cibles ≥ 48 px.

### Tests

Contrôleurs : layout `shell` pour l'élève connecté, layout actuel pour l'invité ; sections vides absentes ; lignes plates présentes. Tests système touchés via `bin/system-changed`.

### Fini quand

Captures 390 et 1440 px, clair et sombre, élève et enseignant, de chaque écran ; aucun débordement ; `bin/ci-quiet` vert sur le head.

## Suite validée par le porteur (2026-12-07)

Maquette validée : [`maquettes/salle-onglets.html`](maquettes/salle-onglets.html), qui comprend cinq cadres : la liste des salles, l'onglet Messages, l'onglet Salle, la composition et la fenêtre centrale sur ordinateur. Ces lots continuent sur la même branche et la même PR (#801), une PR par chantier et par jour.

## Lot V — « Révisions » : nom, pastille, liste des salles, onglets Messages / Salle, boutons flottants

1. **Nom** : « Salle de révision » devient « Révisions » pour tous les utilisateurs : titres des écrans, pastilles élève et enseignant, liste des salles. **Le menu de gauche garde « Salle de révision »** (correction du porteur, 2026-12-07) ; la clé `shared.navigation.study_room_bubble` porte « Révisions ». Les routes ne changent pas.
2. **Accueil élève** : la pastille « Révisions » (ampoule, jaune) prend la place d'« Inviter » quand l'élève est pilote, et le bouton cerclé disparaît. Hors pilote, l'accueil élève reste inchangé.
3. **Liste des salles** (`/salle-de-revision`), sur le modèle de la liste des discussions de WhatsApp :
   - « Ma classe », puis « Salles privées » ;
   - chaque ligne montre le dernier message visible, ou à défaut la prochaine séance, avec l'heure à droite ;
   - « Rejoindre avec un code » sur une ligne à part ;
   - un bouton flottant « + » crée une salle privée (pour l'élève).
4. **Salle** (Ma classe et salle privée) : en-tête avec retour, nom et nombre de membres, puis deux onglets.
   - **Messages** (l'ex-Récré) : annonces épinglées en haut, discussion en bulles (les miennes à droite), champ d'envoi fixé en bas. La lecture seule pendant une séance en cours reste celle d'aujourd'hui.
   - **Salle** : la séance en cours en tête (temps restant, bouton vers la séance), puis « À venir » avec « Participer » ou « Inscrit », et « Terminées » ; un bouton flottant « Programmer » pour les membres qui en ont le droit.
   - Les onglets sont deux adresses existantes (`seances` et `recre`) présentées comme deux onglets. Aucune nouvelle route.
5. L'écran de composition reste au lot D du chantier `salle-de-revision`. La maquette (cadre 4) lui sert de référence.

## Lot W — Fenêtre centrale sur ordinateur

Sur ordinateur (lg et plus), une salle et ses écrans s'ouvrent dans une fenêtre au centre (`<dialog>` et Turbo Frame), par-dessus la liste, sans recharger le menu. L'adresse change, si bien que le lien se partage, que le retour du navigateur ferme la fenêtre et qu'une adresse ouverte directement donne l'écran complet. Sur téléphone, rien ne change : écrans complets.

## Lot X — Exercices des leçons dans la salle

1. Dans « Programmer une séance », un choix « Depuis une leçon » permet de choisir un cours, une fiche Prépare interro ou Prépare devoirs, puis ses exercices (le formulaire sait déjà recevoir `course_slug` et `sheet`).
2. Depuis la fiche d'une leçon, « Ajouter à une salle » propose « Ma classe » et les salles privées de l'élève (aujourd'hui « Ma classe » seulement).

## Lot Y — Défauts relevés à la recette Develop avec de vrais comptes (2026-12-08)

Retouche : aucune route, migration, policy ni use case.

1. **« Participer » sur l'écran d'une séance** : le bouton porte la classe `ln-btn`, qui n'existe pas, si bien qu'il s'affiche sans style. Il prend le style du bouton principal (`ui_button` ou les mêmes classes).
2. **Messages** : l'onglet s'ouvre en haut, sur le message le plus ancien. Il s'ouvre sur le plus récent, juste au-dessus du champ d'envoi (y compris dans la fenêtre centrale sur ordinateur).
3. **Écran d'une séance côté enseignant** : fond blanc et pas de cartes. Il prend le format Wave de l'élève : fond gris et cartes blanches groupées.
4. **Deux champs d'envoi chez l'enseignant** (carte « annonce » plus champ fixé en bas) : option prudente, réversible, notée dans « À trancher » du journal. La carte d'annonce est repliée derrière une ligne « Publier une annonce » qui l'ouvre ; un seul champ reste visible par défaut, celui du bas.
5. **Liste des classes de l'enseignant** (liste des salles) : 3 lignes puis « Voir plus (n) », comme les autres listes.
6. **Messages vide** : l'écran est blanc. Une seule ligne d'état vide (« Aucun message pour l'instant », par exemple) au-dessus du champ d'envoi.
7. **Toast à 390 px** : il recouvre l'en-tête (retour, titre). Il se place sous l'en-tête, ou en bas au-dessus du champ d'envoi, sans rien masquer.

### Fini quand

Tests des fichiers touchés et `bin/system-changed` verts ; captures 390 et 1440 px des écrans touchés, élève et enseignant.
