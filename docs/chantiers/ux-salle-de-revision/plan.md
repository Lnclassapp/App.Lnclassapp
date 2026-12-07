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
