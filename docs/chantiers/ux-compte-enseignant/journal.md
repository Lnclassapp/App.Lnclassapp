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

- Lot B (Classe), exécution : la liste d'élèves rend tous les élèves du filtre et « Voir plus (n) » les révèle sans requête (la pagination `page=` disparaît) ; « En retard » et « À jour » deviennent des filtres (`state=`) ; l'inscription et les jours de séance passent dans le menu ⋮. UDR : `XXXX-classe-enseignant-wave`.

## Validations d'écrans

| Date | Écran | Variante retenue | UDR |
|---|---|---|---|
| 2026-12-05 | Accueil enseignant | `maquettes/accueil.html` v4 (Classes, Niveaux, Annonces comme l'élève, Historique de la semaine ; titres masqués sur téléphone ; ancienne navigation) | UDR-0193 (lot A ; amende UDR-0077 §3.1 pour la croix) |
| 2026-12-05 | Écran Classe | `maquettes/classe.html` + `classe-menu.html` (en-tête intérieur, inscription dans ⋮, devoirs de ses matières seulement, filtres chiffrés, 3 puis « Voir plus ») | posée au lot B (#775) |
| 2026-12-05 | Suivi d'un devoir | `maquettes/devoir.html` (compteurs cohérents, relance, questions les moins réussies, remédiation en classe, élèves filtrés) | validée, posée au lot C (#776) |
| 2026-12-05 | Liste des cours | `maquettes/cours.html` + `cours-niveau.html` (tuiles par niveau comme l'élève, « Leçon N », sans « Progression DPFC », un niveau = ses leçons dans la matière de l'enseignant, anciennes icônes de la barre latérale) | UDR-0195 (lot D) |
| 2026-12-05 | Retouches (lot E) | `maquettes/compte.html`, `profil.html`, `choix-classes.html`, `fiche.html` (Mathématiques en entier, avatar orange, profil Wave avec les 2 établissements et retour vers Mon compte, choix des classes sans répétition, fiche élève Wave limitée aux devoirs des matières de l'enseignant) | Recette locale à 390 px et 1440 px, clair et sombre |

## À trancher

- [x] 2026-12-07 · Lot G · « Salle de révision » devient une pastille de la grille des fiches de cours (avant « Inviter »), à la demande du porteur (« applique le style wave »). Seuil : 8 pastilles au plus, toutes comptées ; les fixes (Salle de révision si pilote, Inviter) comptent ; si niveaux + fixes ≤ 8 tout s'affiche, sinon autant de niveaux que possible pour que niveaux + fixes + « Plus » = 8. Conséquence : sans matière dans l'établissement (carte « Choisissez vos matières »), la pastille n'apparaît pas. Réversible. — décision du porteur, 2026-12-07 : « oui pour les 8 pastilles inviter et resicion inclut ».
- [x] 2026-12-07 · Lot G · « Même règle sur les tuiles de niveau de la liste des cours » : `/courses` n'a pas de pastilles de niveau (les niveaux y sont des puces de filtre, les tuiles sont des leçons) et aucune maquette n'en dessine. Option prudente appliquée : liste des cours inchangée ; la règle (6 + Inviter + « Plus ») ne s'applique qu'à l'accueil. À décider si les puces de niveau de `/courses` doivent devenir des pastilles. Réversible. — tranché par le porteur le 2026-12-07 : liste des cours sans puces de niveau, niveaux gardés (lot H, #798).
- [x] 2026-12-07 · Lot G · Seuil des 8 pastilles : option appliquée, « Inviter » compte dans les 8 (règle du porteur : « jusqu'à 8 pastilles toutes affichées »). 7 niveaux + « Inviter » = tout affiché ; dès 8 niveaux, 6 + « Inviter » + « Plus ». Réversible.
- [ ] 2026-12-07 · Lot G · Le bandeau orange garde sa hauteur de 132 px (`shared/navigation/_home_band`, fichier hors fiche, partagé avec l'élève) ; la maquette en dessine 120 px. Réversible, à reprendre en retouche si voulu.
- [ ] 2026-12-07 · Lot G · Le panneau du compte en `<dialog>` (dès lg) passe aussi au fond gris avec cartes blanches, pour rester identique à la page `/teachers/menu` (même partial). Réversible.

- [ ] 2026-12-05 · Lot F · Devoir actif dont la matière est illisible : le suivi est refusé à l’enseignant. Le refus arrive avant la lecture des élèves, des copies et de la remédiation.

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
- [x] 2026-12-05 · Lot B · Le suivi d'un devoir d'une autre matière reste joignable par son adresse (`/classrooms/:id/assignments/:id`) : seul l'affichage de la classe change, aucun droit n'est modifié. Option prudente appliquée : rien n'est bloqué. À décider : refuser (403/404) le suivi d'un devoir hors de ses matières, ce qui change un droit d'accès. Le porteur redit « le prof ne peut voir que ses devoirs » (liste de la classe, déjà appliquée, dernière session comprise) ; le refus du suivi par adresse change un droit, il reste à confirmer. Reporté au lot F (consigne relayée par la session parente), rien changé dans cette PR. — porteur, 2026-12-05 : à fermer au lot F (droits).
- [x] 2026-12-05 · Lot B · « Archiver la classe » (menu ⋮ de la maquette) : l'action n'existe pas pour l'enseignant (l'archivage est un geste de la direction et de l'équipe). Option prudente : pas d'entrée dans le menu. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot B · Les retards, notes et médailles d'un élève (et les filtres En retard, À jour, Pas encore) ne comptent que les devoirs de ses matières, pour rester d'accord avec la liste des devoirs affichée. Option prudente : filtre appliqué partout sur l'écran enseignant ; l'équipe garde le calcul sur toute la classe. À revoir si le porteur veut les médailles de toute la classe. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot B · La maquette montre la barre du haut (« Besoin d'aide ? ») sur ordinateur ; l'enseignant ne l'a que sur son accueil (UDR accueil-enseignant-actions §3.4) et le layout n'est pas dans les fichiers du lot. Option prudente : barre latérale seule, comme les autres écrans de l'enseignant. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot B · Sans jour de séance renseigné, le rappel « sans eux, pas de date limite » et le bouton « Renseigner » quittent le corps de l'écran : le sous-titre dit « jours de séance à renseigner » et le menu ⋮ « Jours de séance · À renseigner ». Option prudente ; à revoir si les renseignements manquent. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot B · Sans devoir, la section est masquée : l'enseignant ne voit plus le lien « Voir les cours » de l'état vide (règle « jamais de section vide »). Le chemin vers les cours reste la barre latérale et l'accueil. — validé par le porteur le 2026-12-05.
- [x] 2026-12-05 · Lot B · Classe sans élève : le bloc d'inscription (partagé avec d'autres écrans) garde son propre menu ⋮ en plus du ⋮ de l'en-tête, ce qui fait deux ⋮ à l'écran. Option prudente : bloc partagé inchangé. À revoir avec le Lot qui touche ce bloc. Corrigé dans la PR : un seul menu ⋮, celui de l'en-tête (« Changer le lien » y est). — porteur, 2026-12-05 : un seul menu ⋮, corrigé dans #775.
- [x] 2026-12-05 · Lot B · Un enseignant sans matière déclarée dans l'établissement ne voit aucun devoir dans sa classe (ni retard) : option prudente appliquée, testée. À décider : lui montrer tous les devoirs, ou lui demander de choisir ses matières. Corrigé dans la PR : une seule ligne « Déclare ta matière pour voir tes devoirs » vers son profil. — porteur, 2026-12-05 : une ligne « Déclare ta matière pour voir tes devoirs » vers le profil, corrigé dans #775.

## 2026-12-05 — Lot C (suivi d'un devoir, remédiation en classe)

- Bugfix : faits + pas encore faits = élèves (une lecture, trois chiffres et la barre) ; plus de case « Pas encore » à 0 ni de grille de médailles : les médailles passent dans une phrase ; `NextStep` gagne `:chase` (des élèves n'ont pas rendu : on relance, on ne félicite pas) ; le bouton « Relancer les M sur WhatsApp » est celui qui existait.
- Feature : « Remédiation à faire en classe » (`Entities::Assessment::ClassRemediation`, `Queries::Assessment::ClassRemediationQuery`, `RevealAnswersPolicy` avant toute correction). Menace : [`menace-lot-c.md`](menace-lot-c.md). Aucune route, aucune migration, aucune IA, aucun bouton.
- Filtres des élèves : paramètre `?filter=` (`pending`, `done`, `bronze`, `silver`, `gold`, `diamond`) à la place de `?badge=` ; `Pas encore faits` d'abord s'il en reste, sinon `Faits`.
- `Detail.class_questions` : les questions lues sur toute la classe, pour trier « les moins réussies » quel que soit le filtre d'élèves.

## 2026-12-05 — Correctif tests Develop (suite du lot C)

- Suivi d'un devoir : vrai manque de la page. `:inner` retirait la barre latérale que `maquettes/devoir.html` garde ; retiré, et le retour est enveloppé dans un chemin de retour nommé (CA-6). Maquette inchangée.
- `student_classroom_changes_controller_test` : test resté à l'ancien format. Au nouveau format (trois chiffres faits / pas encore / élèves ; état vide sans chiffres), il prouve toujours ADR-0095 §4.3 : l'ancienne classe perd les résultats, la nouvelle n'en gagne pas.

## 2026-12-05 — Lot D (liste des cours)

- Feature : les leçons de l'enseignant en tuiles par niveau (« 3e · 6 leçons »), « Leçon N », recherche grise, puces « Mes niveaux » et niveaux ; un niveau cliqué sur l'accueil n'affiche que lui (titre « 3e », « Mathématiques · 6 leçons », sans puces de niveau). « Progression DPFC » retiré de l'écran. Aucune route, aucune migration.
- « LEÇON 1 » partout : vérifié, ce n'est pas le code. Les fichiers de contenus portent le vrai numéro (« Leçon 1 » à « Leçon 10 » en 3e Maths) ; le jeu standard (`db/seeds/standard/jeu.yml`, section `lecons`) ne charge que la leçon 1 de chaque couple niveau-matière, d'où « Leçon 1 » partout en recette. Le code lit le numéro du sous-titre et ne l'invente pas.
- Icônes de la barre latérale : celles de l'enseignant sont déjà `home`, `user-group`, `book-open` ; un test les fixe, aucun changement de code.

## Décisions retenues pour la fusion du lot D

Conformément à la demande de fusion, la branche conserve les choix de la recette et le périmètre de lecture existant.

- [x] 2026-12-05 · Lot D · Puce « Tous » (maquette) : elle ouvrirait des niveaux sans classe de l'enseignant, ce qui élargit la lecture permise par UDR-0077 §3.2 (droits). Appliqué : pas de « Tous », « Mes niveaux » (tous ses niveaux) puis un niveau par puce ; autres : « Tous » = toute sa matière à tous les niveaux (nouvelle règle de lecture, UDR + revue sécurité) ; recommandé : l'option appliquée tant que le porteur n'a pas voulu élargir la portée.
- [x] 2026-12-05 · Lot D · Une puce de niveau mène à l'écran du niveau (sans puces) ; la flèche retour de cet écran va à l'accueil (maquette), pas à la liste de tous les niveaux. Réversible ; autre option : retour à la liste quand on vient d'une puce (paramètre d'adresse de plus).
- [x] 2026-12-05 · Lot D · Barre du haut (« Lnclass · Besoin d'aide ? ») des maquettes sur ordinateur : l'UDR accueil-enseignant-actions §3.4 la réserve à l'accueil ; appliqué : pas de barre du haut sur ces écrans (la barre latérale y est). Réversible.
- [x] 2026-12-05 · Lot D · Une matière compte plus de 200 leçons : les suivantes ne seraient pas affichées (une page de 200, sans « Afficher plus »). Aucune matière n'en a plus de 100 aujourd'hui ; réversible, à reprendre si cela change.


## 2026-12-05 — Lot E (retouches enseignant)

- Le compte, sa carte latérale et la page de profil affichent les matières en entier. Le profil liste les établissements, signale le courant et conserve les actions de modification via Turbo. « Inviter un collègue » revient à l’accueil.
- Le choix des classes maintient son compteur dans le sous-titre après une bascule. La fiche enseignant filtre ses devoirs et ses compteurs sur les matières déclarées dans l’établissement de la classe. Le lien vers la meilleure copie reste disponible depuis la médaille.
- Le suivi d’un devoir réserve la navigation de retour à son seul lien. L’accueil conserve les devoirs de la semaine et ne calcule plus les médailles ni l’historique de 30 jours de l’ancien écran. Les partials restantes de l’accueil sont toujours appelées.


## 2026-12-05 — Lot F (accès au suivi d’un devoir par matière)

- L’enseignant de la classe ouvre le suivi d’un devoir si sa matière figure dans ses matières déclarées dans l’établissement de la classe. Les compteurs, les copies et les noms d’élèves sont lus après ces deux contrôles.
- Le contrôle réutilise les matières de l’écran Classe. L’accueil, la classe et la fiche élève ne proposent que les liens correspondant à ces matières. L’équipe conserve l’accès et un autre établissement conserve son refus habituel.

## 2026-12-07 — Accueil, retouches mobiles (v5 validée par le porteur le 2026-12-07)
- Maquette `maquettes/accueil-v5.html` : feuille grise aux coins arrondis posée sur le bandeau orange, sections rapprochées (12 px), titres de section cachés sur téléphone, 3 classes puis « Voir plus », plus de 8 pastilles → 6 niveaux + Inviter + pastille « Voir plus » en dernier, au format d'Inviter (icône, libellé dessous, sans nombre) ; « Ajouter une classe » inchangé — retours du porteur.
- Proposition : sigles de classe uniques (1A1, TA2…). Menu du compte : appliquer `maquettes/compte.html` (lot E).
- 2026-12-07 · Règle des pastilles : rond pastel avec une icône, libellé dessous, pour toutes les pastilles (niveaux, Inviter, Voir plus) — décision du porteur.
- 2026-12-07 · Annonces de l'accueil enseignant : sans nom ni logo de l'auteur, comme l'élève (déjà le cas dans l'application ; maquette alignée).
- 2026-12-07 · Maquette `accueil-v5.html` validée ; retouche confiée à une nouvelle session d'orchestration, sur sa propre branche depuis Develop (pas #795, qui traite la Salle de révision) — décision du porteur.
- 2026-12-07 · Proposition : une icône par niveau (`maquettes/pastilles-niveaux.html`) — 6e crayon, 5e règle, 4e calculatrice, 3e trophée, 2de livre, 1re ampoule, Tle toque ; séries distinguées par la couleur. Validée par le porteur le 2026-12-07 (règle des pastilles de niveau).
- 2026-12-07 · Dernière pastille au-delà de 8 niveaux : libellé « Plus » (et non « Voir plus ») sur la pastille ; le « Voir plus (n) » sous les 3 classes de « Mes classes » ne change pas — décision du porteur (« gardons Plus uniquement sur la pastille et non 'voir plus' dans l'accueil »).
- 2026-12-07 · Lot G exécuté : accueil v5 (feuille grise `-mt-wave-lap rounded-t-wave`, 12 px entre sections sous lg), pastilles à icône (`ui_subject_bubble icon:`, règle 8 / 6 + Inviter + Plus), icône par niveau (`ruler` ajoutée à `vendor/lnclass-icons`), sigles uniques (1A1, TA2, 3e1), menu du compte en cartes groupées sur fond gris. Aucune route, migration, droit ni use case.

- 2026-12-07 · Fiches de cours (lot H) : `/courses` perd les puces de niveau (« Mes niveaux », 6e à Tle) et devient identique à la page d'un niveau, en gardant les groupes de tuiles par niveau et leurs titres ; puces de matière du bivalent gardées (présentes aussi sur la page d'un niveau) — décision du porteur.
- 2026-12-07 · Pastille « Salle de révision » de l'accueil enseignant : le texte visible devient « Révisions » (clé `classroom.teacher_homes.course_levels.study_room_short`) ; le nom complet reste dans le menu, l'écran de la salle et le nom accessible de la pastille — décision du porteur (« oui, renommer uniquement le libellé de la pastille. Revisions. »).
