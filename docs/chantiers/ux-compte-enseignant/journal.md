# Journal — ux-compte-enseignant

## 2026-12-05

- Audit en captures reçu (18 écrans, 390 px et 1440 px, clair et sombre) ; dossier du chantier créé.
- Consigne du porteur : maquettes validées écran par écran avant tout lot.
- Décisions du porteur :
  - Écran Classe : l'enseignant ne voit **que les devoirs de ses matières** (ceux des collègues disparaissent de son écran). Règle de lecture, donc UDR au lot 2.
  - Ordre : 1 Accueil → 2 Classe → 3 Suivi d'un devoir → 4 Cours → 5 Retouches restantes.
  - **Les écrans enseignant suivent les mêmes règles que ceux de l'élève** (UDR « Écrans minimalistes, style Wave », skill `ecrans-wave`) : une chose de valeur par écran, jamais de section vide, fond gris et cartes blanches groupées, listes plates à valeur à droite, 3 éléments puis « Voir plus (n) », écrans intérieurs avec flèche retour et grand titre.
  - Retouches fondues dans le lot de leur écran ; lot 5 réduit à ce qui n'a pas d'écran de lot (profil, retours de « Mon compte », fiche élève, choix des classes).

- Accueil, consignes du porteur (2026-12-05) : ordre des sections 1 Classes, 2 Niveaux (fiches de cours), 3 Annonces, 4 Cette semaine (3 devoirs ou exercices de l'enseignant, puis « Voir plus »), 5 Historique (3 devoirs de plus de 8 jours, puis « Voir plus ») ; ancienne barre de navigation gardée ; nouveau format de liste des classes à tester ; médailles retirées. Puis : « Cette semaine » retirée ; « Historique » contient les exercices et devoirs de la semaine (3, puis « Voir plus »). Ordre final : Classes, Niveaux, Annonces, Historique. Puis : carte d'annonce identique à celle de l'élève (carrousel, audio, croix) ; sur téléphone, titres de section masqués (Mes classes, Fiches de cours, Annonces, Historique), gardés sur ordinateur. Maquette : `maquettes/accueil.html`. Validation section par section en cours.
- Suivi d'un devoir : le porteur ajoute une **remédiation à faire en classe** (exercice ciblé sur les lacunes, avec sa correction, pour que l'enseignant n'ait pas à le préparer). Décisions : exercice tiré de la **banque de la même fiche** (pas d'IA) ; **aucun bouton** (ni projeter, ni assigner).
- Liste des cours (porteur, 2026-12-05) : au clic sur un niveau de l'accueil (ex. 3e), l'écran n'affiche **que les leçons de ce niveau et de la matière de l'enseignant** (pas de filtres d'autres niveaux). Maquette : `maquettes/cours-niveau.html`.
- Lot C, test système partagé avec le lot B (`classroom_page_test.rb`) : accepté par le porteur.

## Validations d'écrans

| Date | Écran | Variante retenue | UDR |
|---|---|---|---|
| 2026-12-05 | Accueil enseignant | `maquettes/accueil.html` v4 (Classes, Niveaux, Annonces comme l'élève, Historique de la semaine ; titres masqués sur téléphone ; ancienne navigation) | UDR-0193 (lot A ; amende UDR-0077 §3.1 pour la croix) |
| 2026-12-05 | Écran Classe | `maquettes/classe.html` + `classe-menu.html` (en-tête intérieur, inscription dans ⋮, devoirs de ses matières seulement, filtres chiffrés, 3 puis « Voir plus ») | à poser au lot B (règle de lecture des devoirs) |
| 2026-12-05 | Suivi d'un devoir | `maquettes/devoir.html` (compteurs cohérents, relance, questions les moins réussies, remédiation en classe, élèves filtrés) | à poser au lot C |

## À trancher

- [x] 2026-12-05 · Croix des annonces sur l'accueil enseignant (UDR-0077 §3.1 la refuse) — maquette avec la croix validée par le porteur après signalement : croix gardée.
- [x] 2026-12-05 · Lot A, croix des annonces : pour qu'elle fonctionne, `DismissPolicy` et `MessageDismissalsController` acceptent aussi l'enseignant (même route, aucune nouvelle) ; une annonce officielle (direction) reste refusée. Option prudente : seul l'accueil porte la croix, la liste « Annonces » de l'enseignant reste sans croix.
- [x] 2026-12-05 · Lot A, ligne d'une classe sans retard : détail = effectif (« 12 élèves »), sans valeur à droite ; l'ancien détail « N exercices en cours » est retiré (le plan ne le garde pas). À confirmer par le porteur si les exercices en cours lui manquent. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot A, pastille de classe : sigle sur fond `warning-soft` pour toutes les classes (comme la maquette), pas seulement les classes en retard. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot A, `TeacherFollowUpsQuery#history` (30 jours) et le calcul des médailles ne servent plus à l'accueil : laissés en place, à retirer par une retouche (hors périmètre du lot). — validé par le porteur le 2026-12-05 ; la retouche retire aussi les tests liés (lot E).
