# Rapport — Audit UI/UX des écrans (2026-12-10)

> Lecture seule, aucun code modifié. Cible : jeu standard **local** (`bin/jeu-standard --reset`, commit `76e9c85` de `Develop`), Staging et Develop étant injoignables depuis la session. Comptes : élève `0100000166`, enseignant `0500000011`, direction `0700000010`, équipe de développement (second facteur de développement).
> **31 écrans · 186 captures** (390 × 844, 768 × 1024, 1440 × 900 ; clair et sombre) + 2 films de navigation. Captures envoyées au porteur, non commitées.
> Gravité : **Bloquant** (contenu ou action hors d'atteinte) · **Important** (gêne réelle ou écart net au standard) · **Confort** (finition).
> Bilan : 0 bloquant · 11 importants · 9 confort. Aucune erreur console, aucune réponse 4xx/5xx, aucune clé `translation missing`, aucun défilement horizontal de page sur les 186 captures.

---

## 1. La barre latérale qui « se recharge » : mesures et recommandation

### 1.1 Ce qu'on a mesuré

Navigation au clic dans la barre latérale, 1440 × 900, souris posée sur le lien avant le clic (comme un vrai utilisateur). Serveur en mode développement : les durées absolues sont plus lentes qu'en production, les comptes de requêtes sont identiques.

| Mesure | Résultat |
|---|---|
| Requêtes réseau par navigation | **1** (le HTML, déjà préchargé au survol par Turbo 8) ; 0 JS, 0 CSS, 0 à 4 images servies par le cache |
| Poids du HTML rendu | 28 à 98 ko selon l'écran ; **la barre latérale en pèse 3,4 ko (enseignant), 4,6 ko (direction), 10,5 ko (équipe)** |
| Clic → nouvelle page affichée | 46 à 72 ms (préchargement réussi) |
| Serveur, par page | 57 à 109 ms, 10 à 16 requêtes SQL ; accueil élève 367 ms, 29 requêtes |
| Coût de la coque (en-tête + barre) | **1 requête** (`ShellUserQuery`) + 1 à 3 requêtes constantes (écoles de l'enseignant, salle d'étude ×2, droit CRM). Rendu de la barre : 4 à 13 ms. **Aucun N+1.** |
| La barre est-elle conservée ? | **Non, jamais** : l'élément `<aside>` est remplacé à chaque navigation (Turbo Drive remplace tout le `<body>`). |
| Défilement de la barre | **Perdu** à chaque navigation (remis à 0). La barre équipe déborde dès 1366 × 768 (714 px pour 704) et 1280 × 720 (714 pour 656). |
| Décalage mesuré (CLS) | 0 : le remplacement du `<body>` n'est pas compté par le navigateur, mais il se voit (ci-dessous). |

### 1.2 D'où vient le « clignotement »

Ce n'est **pas** un coût de chargement : la coque est légère, sans N+1, et le préchargement au survol rend le clic quasi instantané. Trois causes visibles, filmées image par image (`clignotement-enseignant-1366.png`, `clignotement-equipe-1366.png`) :

1. **Enseignant : la coque change de forme.** La barre du haut n'existe que sur l'accueil (UDR accueil-enseignant-actions §3.4). En passant de « Accueil » à « Classes », l'en-tête disparaît et la barre latérale **remonte de 64 px** ; elle redescend au retour. C'est le saut le plus visible.
2. **Élève : la barre disparaît.** « Ma classe » est une entrée de la barre latérale mais un « écran intérieur » (UDR-0173 §3) : au clic, en-tête et barre latérale disparaissent entièrement à 1440 px. « Cours » les garde.
3. **Tous : la barre est redessinée.** Nouvel élément à chaque page : défilement remis en haut (équipe sur un portable 13″), état actif repeint, et sur un vrai réseau sans survol (clavier, écran tactile), aucune réaction avant 500 ms (barre de progression Turbo), puis tout change d'un coup.

### 1.3 (a) Ne charger que le nécessaire avec Hotwire

| Lot | Contenu | Gain | Coût | Risque |
|---|---|---|---|---|
| **1. Coque stable** | À partir de `lg`, un même rôle a la même coque sur tous ses écrans : l'enseignant garde l'en-tête partout (ou nulle part) ; l'élève garde la barre latérale sur les écrans qu'elle ouvre (« Ma classe », « Fiches »). Amende UDR-0173 et accueil-enseignant-actions → **à trancher**. | Supprime le saut de 64 px et la disparition : **la cause n° 1 du ressenti** | 0,5 j (`layouts/shell`, 2 UDR amendées) | Faible |
| **2. Barre persistante** | `data-turbo-permanent` sur `<aside>` avec un `id` dérivé d'une empreinte (rôle, nom, ligne de détail, entrées) : Turbo la garde tant que rien ne change, la remplace sinon (changement d'école, photo, salle d'étude). Un contrôleur Stimulus `nav-current` repose `aria-current` et l'état actif à `turbo:load` (URL + `content_for :nav_key` publié dans un `<meta>`). | Barre jamais redessinée, **défilement conservé**, 3 à 10 ko de DOM en moins à insérer | 1 j + test système (état actif, changement d'école) | Moyen : un état actif faux si le contrôleur échoue |
| **3. Transition douce** | `<meta name="view-transition" content="same-origin">` (Turbo 8) et `view-transition-name` sur l'en-tête et la barre : seul le contenu change en fondu ; rien sous `prefers-reduced-motion`. | Le changement de page ne « flashe » plus | 0,25 j, CSS seul | Faible (Firefox ignore, sans casse) |
| **4. Réaction immédiate** | `Turbo.setProgressBarDelay(150)` et `aria-busy` sur `<main>` pendant la visite | L'utilisateur voit que son clic est pris, sur réseau lent | 0,1 j | Faible |

**Non recommandé** : un Turbo Frame « contenu » avec la barre en dehors. Il casse le titre de page, les `content_for :head`, les variantes de coque (`:inner`, `:focus`, `:wave_home`) et l'accès direct aux URL, pour un gain serveur nul (la barre coûte 1 requête). Le serveur doit continuer à rendre la barre dans chaque réponse (accès direct, rechargement).

**Recommandation chiffrée** : lots 1 + 3 + 4 d'abord (≈ 1 j, retouches et 2 amendements d'UDR) ; lot 2 ensuite si la perte de défilement gêne encore l'équipe (≈ 1 j). Gain attendu : 0 saut de coque, 0 repeint de barre, défilement conservé ; aucun coût serveur ajouté.

### 1.4 (b) Fenêtre superposée « à la Substack »

L'application a déjà le socle : cadre `modal` + `<dialog>` natif (34 vues, focus piégé, Échap, retour du focus au déclencheur, `placement: :sheet`). Ce qui manque : **l'URL ne change pas**, donc la fiche ouverte n'est ni partageable ni rouverte par le bouton retour.

Motif proposé, **« panneau de lecture »** :

- Lien `data-turbo-frame="modal" data-turbo-action="advance"` vers l'URL habituelle de la fiche : l'URL change, le bouton retour referme.
- Le contrôleur ne change pas : même use case, même query. Seule la vue choisit son cadre (panneau si `turbo_frame_request?`, page sinon) : une URL collée ou rechargée ouvre la **page entière**.
- Fermer (Échap, croix, clic hors panneau) = `history.back()` si on est arrivé par le panneau, sinon lien vers la liste.
- Seulement à partir de `lg` ; en dessous, le lien ouvre la page (sur téléphone, un panneau plein écran n'apporte rien).
- CSP : aucun script en ligne ; thème sombre et I18n hérités des composants `ui_*`.

| Écran | Panneau ? | Pourquoi |
|---|---|---|
| Enseignant · fiche d'un élève depuis la classe | **Oui** | Courte, consultée en série élève après élève, sans quitter la liste filtrée |
| Enseignant / élève · aperçu d'une leçon ou d'une fiche de révision depuis « Cours » | **Oui** | Lecture pure, c'est le cas Substack |
| Tous · lecture d'une annonce, d'un article | **Oui** | Lecture, liste derrière |
| Direction · un enseignant, une classe depuis la liste | **Oui** | Fiche courte, actions déjà en modale |
| Équipe · détail d'un import, d'une notification, d'une relance | **Oui** | Consultation rapide en série |
| Équipe · fiche d'un établissement | **Non** | Longue (code, suivi, journal, classes par niveau), beaucoup d'actions : une page |
| Équipe · Cockpit | **Non** | Déjà des onglets ; un panneau masquerait les graphiques |
| Élève · séance d'exercice, devoir à faire | **Non** | Parcours long, mode concentré (UDR-0087) |
| Formulaires critiques (inscription, versement en caisse, import de fichier, création de cours) | **Non** | Perte de saisie au retour, erreurs à afficher en entier |
| Tout écran à 390 px | **Non** | Page entière |

Lot proposé : **5. Panneau de lecture** (composant + 1 premier écran : fiche élève de l'enseignant), ≈ 1,5 j, UDR à écrire (`/feature panneau-de-lecture`). Les autres écrans suivent en retouches, un par PR.

---

## 2. Améliorations par écran et par public

| # | Public · écran | Largeur | Gravité | Constat | Recommandation | Capture | Effort | Lot |
|---|---|---|---|---|---|---|---|---|
| 1 | Enseignant · tous sauf accueil | 1440 | Important | Pas d'en-tête (logo, « Besoin d'aide ? », avatar) hors accueil ; la barre saute de 64 px | Coque stable (§1.3 lot 1) | `clignotement-enseignant-1366`, `enseignant-classe-1440-*` | S | 1 |
| 2 | Élève · Ma classe, Fiches, leçon | 1440 | Important | Barre latérale et en-tête disparaissent sur des écrans ouverts depuis la barre | Garder la barre dès `lg` (amende UDR-0173) | `eleve-classe-1440-*` | S | 1 |
| 3 | Équipe · toutes | 1280–1366 | Important | Barre latérale qui déborde ; défilement perdu à chaque page | Barre persistante (§1.3 lot 2) | `clignotement-equipe-1366` | M | 2 |
| 4 | Équipe · Établissements | 390, 768 | Important | Tableau de 10 colonnes (`min-w-4xl`) : 2 colonnes visibles, le reste en défilement interne sans indice | Cartes sous `md` (nom, statut, étape, ⋮) ; tableau dès `md` | `equipe-etablissements-390-*` | M | 6 |
| 5 | Équipe · Établissements | 390 | Important | 6 listes de filtres empilées : premier résultat après ~1,5 écran | Bouton « Filtres (n) » ouvrant une feuille ; recherche seule visible | `equipe-etablissements-390-clair` | M | 6 |
| 6 | Équipe · Imports | 390, 768 | Important | Tableau `min-w-3xl` en défilement interne | Même motif que #4 | `equipe-imports-390-*` | S | 6 |
| 7 | Direction · Enseignants | 390, 768 | Important | Tableau : la colonne « Classes » (15 classes) sort de l'écran ; lignes très hautes | Cartes sous `md` ; « 15 classes » repliable au lieu de la liste brute | `direction-enseignants-390-*` | S | 6 |
| 8 | Équipe · Cockpit | 390, 768 | Important | 9 onglets défilants, coupés (« Entonn… ») sans indice | Fondu de bord + onglet actif ramené dans la vue ; ou menu « Onglet : … » sous `md` | `equipe-cockpit-390-*` | S | 7 |
| 9 | Enseignant · une classe | toutes | Important | Puces de filtre coupées (« Or » tronqué) même à 1440 | Fondu de bord ou retour à la ligne à partir de `md` | `enseignant-classe-*` | XS | 7 |
| 10 | Élève · Cours | 390 vs 1440 | Important | Deux modèles : liste de toutes les matières sur téléphone, puces avec la seule matière Maths sur ordinateur | Un seul modèle (liste par matière, puces comme raccourcis) ; à trancher | `eleve-cours-*` | S | 8 |
| 11 | Enseignant · fiche d'un élève | ≥ lg | Important | Page entière pour une fiche de 3 blocs consultée en série | Panneau de lecture (§1.4) | `enseignant-eleve-fiche-*` | M | 5 |
| 12 | Enseignant · une classe | toutes | Confort | 3 élèves sur 40 puis « Voir plus (37) » alors que la liste est la tâche de l'écran (règle Wave pensée pour l'élève) | Afficher 10 élèves, ou la liste entière une fois filtrée | `enseignant-classe-*` | XS | 9 (retouche) |
| 13 | Élève · Ma classe | toutes | Confort | Sous-titre redondant « Tle D · Tle · D · Lycée Modèle Horizon · 2026-2027 » | « Tle D · Lycée Modèle Horizon · 2026-2027 » | `eleve-classe-*` | XS | 9 (retouche) |
| 14 | Équipe · Accueil, fiche établissement | 390 | Confort | Squelettes gris visibles sous le pli (cadres différés) puis saut à l'arrivée | Hauteur réservée égale au contenu ; message après 3 s | `equipe-accueil-390-*`, `equipe-etablissement-390-*` | S | 10 |
| 15 | Tous · boutons `md` | 390 | Confort | Cibles de 40 px (« Besoin d'aide ? », « Copier le lien », « Enseignants retirés », filtres d'imports) et logo 36 px, sous 44 px | `ui-button-md` à `min-h-tap` (44 px) sous `sm` | mesures | XS | 9 (retouche) |
| 16 | Équipe · Relances | 390 | Confort | Onglets « Mes écoles » / « Toutes les écoles » de 36 px | `min-h-tap` | `equipe-relances-390-clair` | XS | 9 (retouche) |
| 17 | Équipe, direction vs élève, enseignant | 1440 | Confort | Bouton de thème dans l'en-tête pour équipe et direction seulement | Une place unique (menu du compte) ; à trancher | `equipe-accueil-1440-*`, `eleve-accueil-1440-*` | XS | 9 |
| 18 | Équipe · Accueil | 390 | Confort | « Plus d'outils » : 4 liens texte de 40 px, en vrac | Liste plate à chevrons, comme ailleurs | `equipe-accueil-390-*` | XS | 9 (retouche) |
| 19 | Direction · Établissement | 390 | Confort | « Partager sur WhatsApp » et « Copier le lien » à 40 px | `min-h-tap` | mesures | XS | 9 (retouche) |
| 20 | Élève · Accueil | toutes | Confort | La skill `ecrans-wave` (l. 83) interdit encore la carte « Prochain exercice » que l'UDR-0199 du 2026-12-09 remet en tête | Mettre la skill à jour (doc) | `eleve-accueil-*` | XS | doc |

---

## 3. Incohérences entre écrans

| Sujet | Constat | Règle proposée (voir le standard) |
|---|---|---|
| En-tête | Équipe, direction : partout. Élève : sauf écrans intérieurs. Enseignant : accueil seulement. Contenu différent (pastille de rôle et nom pour équipe/direction ; avatar seul pour élève/enseignant ; thème pour équipe/direction) | Une coque par rôle, identique sur tous ses écrans ≥ `lg` |
| Retour | Flèche + titre (élève, enseignant) ; lien « ‹ Établissements » au-dessus du titre (équipe) ; rien (direction, pages de 1er niveau) | `ui_back_link` sur tout écran de 2e niveau, même place, même forme |
| Tableaux | Équipe et direction : tableaux à défilement interne sur téléphone ; élève et enseignant : listes en cartes | Cartes sous `md`, tableau dès `md` |
| Filtres | Selects empilés (équipe), puces défilantes (enseignant, élève sur ordinateur), onglets (Cockpit, Relances, Imports) | ≤ 3 filtres visibles, sinon « Filtres (n) » ; filtres dans l'URL |
| « Voir plus » | Plafond de 3 éléments partout, même pour les listes de travail de l'enseignant | 3 sur les écrans élève (Wave) ; 10 sur une liste de travail |
| Chargement | Squelettes (équipe), rien (enseignant), cadre vide (élève, fenêtre « Ton premier exercice ») | Squelette de la hauteur du contenu, message au-delà de 3 s |
| États vides | « Rien à traiter » avec bouton (équipe), illustration + phrase (journal), section masquée (élève, Wave) | Élève : section masquée ; autres rôles : `ui_empty_state` avec une action |
| Boutons | Bleu de marque partout dans les captures (D8 de l'audit du 07/10 appliqué) ; contour et plein mélangés pour la même importance sur l'accueil équipe (« Voir le Cockpit » contour, « Importer » contour pleine largeur) | Une action principale pleine par écran, le reste en contour |

## 4. Accessibilité et mobile

- **Bon** : lien d'évitement, `aria-current` sur la navigation, `<dialog>` natif pour les modales (focus, Échap), libellés I18n complets, thème sombre sans fond clair résiduel sur les 93 captures sombres, aucun débordement de page.
- **À corriger** : cibles de 36–40 px (#15, #16, #19) ; listes défilantes sans indice (#8, #9) ; défilement de la barre perdu (#3) ; squelettes sans message (#14).
- **Pour le panneau de lecture** : `aria-labelledby` sur le titre de la fiche, retour du focus au lien d'origine, Échap = retour navigateur, titre de l'onglet mis à jour (`documentTitle` du contrôleur `modal`), rien d'animé sous `prefers-reduced-motion`.
- **Pas couvert ici** : lecteur d'écran réel, zoom 200 %, contrastes mesurés pixel par pixel (à faire dans le lot qui touche les couleurs).

## 5. Lots proposés (aucun ouvert)

| Lot | Contenu | Cycle | Effort |
|---|---|---|---|
| 1 | Coque stable ≥ `lg` (#1, #2) | `/retouche` après amendement des UDR | 0,5 j |
| 2 | Barre persistante (#3) | `/optimize sidebar-persistante` | 1 j |
| 3 + 4 | Transition douce + réaction au clic | `/retouche transitions-de-page` | 0,35 j |
| 5 | Panneau de lecture (#11, puis §1.4) | `/feature panneau-de-lecture` | 1,5 j |
| 6 | Tableaux et filtres sur téléphone (#4 à #7) | `/feature listes-mobiles-equipe-direction` | 2 j |
| 7 | Onglets et puces défilants (#8, #9) | `/retouche onglets-defilants` | 0,25 j |
| 8 | Écran « Cours » de l'élève (#10) | `/bugfix` ou `/retouche` selon arbitrage | 0,5 j |
| 9 | Retouches (#12, #13, #15–#19) | `/retouche` | 0,5 j |
| 10 | Cadres différés (#14) | `/retouche` | 0,25 j |

## 6. À trancher

Les entrées sont dans [`journal.md`](journal.md#à-trancher) (format du contrat de session).
