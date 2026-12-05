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
- Lot B, points ouverts (porteur, 2026-12-05) : 2 à 6 acceptés ; 7 (un seul ⋮ sur une classe vide) et 8 (« Déclare ta matière pour voir tes devoirs ») corrigés dans #775 ; 1 (accès par l'adresse au devoir d'une autre matière) → lot F.
- Lot C, test système partagé avec le lot B (`classroom_page_test.rb`) : accepté par le porteur.

## Validations d'écrans

| Date | Écran | Variante retenue | UDR |
|---|---|---|---|
| 2026-12-05 | Accueil enseignant | `maquettes/accueil.html` v4 (Classes, Niveaux, Annonces comme l'élève, Historique de la semaine ; titres masqués sur téléphone ; ancienne navigation) | UDR-0193 (lot A ; amende UDR-0077 §3.1 pour la croix) |
| 2026-12-05 | Écran Classe | `maquettes/classe.html` + `classe-menu.html` (en-tête intérieur, inscription dans ⋮, devoirs de ses matières seulement, filtres chiffrés, 3 puis « Voir plus ») | à poser au lot B (règle de lecture des devoirs) |
| 2026-12-05 | Suivi d'un devoir | `maquettes/devoir.html` (compteurs cohérents, relance, questions les moins réussies, remédiation en classe, élèves filtrés) | validée, posée au lot C (#776) |
| 2026-12-05 | Liste des cours | `maquettes/cours.html` + `cours-niveau.html` (tuiles par niveau comme l'élève, « Leçon N », sans « Progression DPFC », un niveau = ses leçons dans la matière de l'enseignant, anciennes icônes de la barre latérale) | UDR-XXXX-fiches-de-cours-enseignant-tuiles (lot D) |

## À trancher

- [x] 2026-12-05 · Croix des annonces sur l'accueil enseignant (UDR-0077 §3.1 la refuse) — maquette avec la croix validée par le porteur après signalement : croix gardée.
- [x] 2026-12-05 · Lot C · « vise la question N » sur chaque question de la remédiation (maquette) : la banque n'a aucun lien entre une question d'exercice et une question d'un autre devoir ; je n'invente pas ce lien. Option prudente appliquée : la phrase « pourquoi » nomme les questions du devoir à reprendre, les questions proposées sont numérotées. Réversible. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot C · Pastille « 10 min environ » (maquette) : aucune durée n'existe sur un exercice ; pastille omise (« N questions » et « Corrigé détaillé » seulement). Réversible. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot C · « Erreur fréquente » : la fiche porte un seul « piège à éviter » (pas un par question) ; il est affiché une fois, dans l'en-tête de la carte, quand la fiche en a un. Réversible. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot C · Fichier partagé touché : `test/system/classroom/classroom_page_test.rb` (la seule partie « suivi d'un devoir » du parcours : filtre « Faits 1 », bouton retour). Lot B (écran Classe) doit le fusionner à l'identique ; aucun fichier d'app/ de lot A ou B touché. Réversible. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot C · Le paramètre d'adresse du suivi passe de `?badge=` à `?filter=` (pending, done, médailles) ; l'ancien paramètre est ignoré (aucun lien de l'application ne l'utilise). Réversible. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot A, croix des annonces : pour qu'elle fonctionne, `DismissPolicy` et `MessageDismissalsController` acceptent aussi l'enseignant (même route, aucune nouvelle) ; une annonce officielle (direction) reste refusée. Option prudente : seul l'accueil porte la croix, la liste « Annonces » de l'enseignant reste sans croix.
- [x] 2026-12-05 · Lot A, ligne d'une classe sans retard : détail = effectif (« 12 élèves »), sans valeur à droite ; l'ancien détail « N exercices en cours » est retiré (le plan ne le garde pas). À confirmer par le porteur si les exercices en cours lui manquent. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot A, pastille de classe : sigle sur fond `warning-soft` pour toutes les classes (comme la maquette), pas seulement les classes en retard. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot A, `TeacherFollowUpsQuery#history` (30 jours) et le calcul des médailles ne servent plus à l'accueil : laissés en place, à retirer par une retouche (hors périmètre du lot). — validé par le porteur le 2026-12-05 ; la retouche retire aussi les tests liés (lot E).

## 2026-12-05 — Lot C (suivi d'un devoir, remédiation en classe)

- Bugfix : faits + pas encore faits = élèves (une lecture, trois chiffres et la barre) ; plus de case « Pas encore » à 0 ni de grille de médailles : les médailles passent dans une phrase ; `NextStep` gagne `:chase` (des élèves n'ont pas rendu : on relance, on ne félicite pas) ; le bouton « Relancer les M sur WhatsApp » est celui qui existait.
- Feature : « Remédiation à faire en classe » (`Entities::Assessment::ClassRemediation`, `Queries::Assessment::ClassRemediationQuery`, `RevealAnswersPolicy` avant toute correction). Menace : [`menace-lot-c.md`](menace-lot-c.md). Aucune route, aucune migration, aucune IA, aucun bouton.
- Filtres des élèves : paramètre `?filter=` (`pending`, `done`, `bronze`, `silver`, `gold`, `diamond`) à la place de `?badge=` ; `Pas encore faits` d'abord s'il en reste, sinon `Faits`.
- `Detail.class_questions` : les questions lues sur toute la classe, pour trier « les moins réussies » quel que soit le filtre d'élèves.

## 2026-12-05 — Lot D (liste des cours)

- Feature : les leçons de l'enseignant en tuiles par niveau (« 3e · 6 leçons »), « Leçon N », recherche grise, puces « Mes niveaux » et niveaux ; un niveau cliqué sur l'accueil n'affiche que lui (titre « 3e », « Mathématiques · 6 leçons », sans puces de niveau). « Progression DPFC » retiré de l'écran. Aucune route, aucune migration.
- « LEÇON 1 » partout : vérifié, ce n'est pas le code. Les fichiers de contenus portent le vrai numéro (« Leçon 1 » à « Leçon 10 » en 3e Maths) ; le jeu standard (`db/seeds/standard/jeu.yml`, section `lecons`) ne charge que la leçon 1 de chaque couple niveau-matière, d'où « Leçon 1 » partout en recette. Le code lit le numéro du sous-titre et ne l'invente pas.
- Icônes de la barre latérale : celles de l'enseignant sont déjà `home`, `user-group`, `book-open` ; un test les fixe, aucun changement de code.

## À trancher (lot D)

- [ ] 2026-12-05 · Lot D · Puce « Tous » (maquette) : elle ouvrirait des niveaux sans classe de l'enseignant, ce qui élargit la lecture permise par UDR-0077 §3.2 (droits). Appliqué : pas de « Tous », « Mes niveaux » (tous ses niveaux) puis un niveau par puce ; autres : « Tous » = toute sa matière à tous les niveaux (nouvelle règle de lecture, UDR + revue sécurité) ; recommandé : l'option appliquée tant que le porteur n'a pas voulu élargir la portée.
- [ ] 2026-12-05 · Lot D · Une puce de niveau mène à l'écran du niveau (sans puces) ; la flèche retour de cet écran va à l'accueil (maquette), pas à la liste de tous les niveaux. Réversible ; autre option : retour à la liste quand on vient d'une puce (paramètre d'adresse de plus). 
- [ ] 2026-12-05 · Lot D · Barre du haut (« Lnclass · Besoin d'aide ? ») des maquettes sur ordinateur : l'UDR accueil-enseignant-actions §3.4 la réserve à l'accueil ; appliqué : pas de barre du haut sur ces écrans (la barre latérale y est). Réversible.
- [ ] 2026-12-05 · Lot D · Une matière compte plus de 200 leçons : les suivantes ne seraient pas affichées (une page de 200, sans « Afficher plus »). Aucune matière n'en a plus de 100 aujourd'hui ; réversible, à reprendre si cela change.
