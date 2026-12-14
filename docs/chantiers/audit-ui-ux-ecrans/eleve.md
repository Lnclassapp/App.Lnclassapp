# Audit UI/UX — l'élève, écran par écran (2026-12-10)

> Suite du [`rapport.md`](rapport.md), demande du porteur : « prenons d'abord les élèves ». Jeu standard local. Deux élèves : `0100000166` (Tle D, avec activité) et `0100000130` (Tle A1, sans activité).
> **18 écrans + 2 surcouches · 114 captures** (390, 768, 1440 px ; clair et sombre). Grille : skill `ecrans-wave`, [`standard-ui-ux.md`](standard-ui-ux.md), UDR-0173, UDR-0199.
> Bilan : **0 bloquant · 12 importants · 11 confort** (2ᵉ passage, parcours actifs, au §4). Aucune erreur console ni réponse en erreur, aucune clé manquante, aucun défilement horizontal de page.

## 1. Le problème n° 1 : trois hauts d'écran différents

En passant d'un écran à l'autre, l'élève voit trois cadres différents, à toutes les largeurs :

| Cadre | Écrans | Ce qu'on voit en haut | Ordinateur |
|---|---|---|---|
| **A. Bandeau bleu** | Accueil | Avatar, « Tle D · LMH › », aide | Barre latérale + en-tête « Lnclass » |
| **B. En-tête « Lnclass »** | Cours, devoir, exercice, résultat, Mon compte, Mon profil, Mon établissement, aide | Logo, « Besoin d'aide ? », avatar ; retour « ‹ Accueil » en petit lien | Barre latérale + en-tête |
| **C. Sans en-tête** (écran intérieur, UDR-0173) | Ma classe, matière, leçon, fiche de révision, Fiches, Mon historique | Flèche ← et titre | **Ni barre latérale ni en-tête** |

Effets : sur ordinateur, la barre latérale apparaît et disparaît (Accueil → Ma classe → un devoir → retour) ; le retour a deux formes (« ← Titre » ou « ‹ Accueil ») ; sur téléphone et tablette, le fond alterne entre blanc (cadres A et B) et gris (cadre C).

**Recommandation** : un seul cadre pour tous les écrans de l'élève hors séance d'exercice. Sur téléphone : flèche ← + titre partout sauf l'accueil (cadre C, déjà le plus « Wave »). Sur ordinateur : barre latérale **toujours là** (elle est la navigation), sans en-tête. Fond gris partout. → amende UDR-0173 §3 et UDR-0132 §3.1 : **à trancher**.

## 2. Constats par écran

| # | Écran | Largeur | Gravité | Constat | Recommandation | Capture (`eleve/…`) | Effort |
|---|---|---|---|---|---|---|---|
| E1 | Accueil, élève **sans activité** | toutes | **Important (priorité 1)** | La carte « Ton premier exercice » propose *De la SDN à l'ONU* (HG) ; la fenêtre « Ton premier exercice » qui s'ouvre par-dessus propose *Reconnaître la nature d'une suite* (Maths). Deux « premiers exercices » différents, et la même chose dite deux fois. | Une seule source : la fenêtre **ou** la carte, avec le même exercice. Recommandé : la carte seule (UDR-0199), plus de fenêtre sur l'accueil. | `mobile/accueil-sans-activite-*`, `mobile/fenetre-premier-exercice-*` | S |
| E2 | Accueil | toutes | Important | Les devoirs en retard sont annoncés deux fois : « Et 8 autres en retard › » dans la carte, puis la liste « À faire » et « Voir plus (7) ». | Garder la seule liste « À faire » ; la carte dit le prochain exercice, sans lien « autres ». | `*/accueil-*` | XS |
| E3 | Tous (cadres A, B, C) | toutes | Important | Trois hauts d'écran, barre latérale qui apparaît et disparaît (§1) | Cadre unique (§1) | `ordi/classe-*`, `ordi/devoir-*` | S + UDR |
| E4 | Menu « Plus » (feuille sur téléphone, carte sur ordinateur) | toutes | Important | 4 entrées sur 5 ne mènent nulle part : « S'abonner » (bêta), « Littera », « Composa », « Devoirs CI » disent « Bientôt disponible », message affiché sous la carte, loin du clic sur ordinateur. | Ne montrer que ce qui existe (« Fiches de révision ») ; ou un seul bloc « Bientôt » non cliquable. | `mobile/menu-plus-*`, `ordi/menu-plus-*` | XS |
| E5 | Matière (SVT…) | toutes | Important | Grille de tuiles : titres de leçon coupés (« Le devenir des cellules sexuelles chez les… », « Le maintien de la constance du milieu… »), illisibles à 390 px en 3 colonnes. | Liste plate (icône, titre entier sur 2 lignes, « Leçon 1 »), comme l'écran « Cours ». | `*/matiere-*` | S |
| E6 | Cours | 390 vs 1440 | Important | Liste de toutes les matières sur téléphone ; puces « une matière à la fois » (Maths seule) sur ordinateur. | Un seul modèle (déjà au rapport, #10). | `*/cours-*` | S |
| E7 | Devoir, exercice, résultat, fiche de révision (« feuille de papier ») | toutes, sombre | Important | En thème sombre, la feuille reste crème et très claire au milieu d'un écran noir : éblouissant, et contraire à la règle « aucun fond clair résiduel ». | Feuille sombre (papier gris foncé, lignes atténuées) en thème sombre ; ou décision écrite que la feuille reste claire. **À trancher.** | `*/devoir-*-sombre`, `*/fiche-*-sombre` | M |
| E8 | Exercice (avant de commencer), résultat | toutes | Important | Boutons **noirs** (« Faire l'exercice », « Refaire l'exercice », « Refais un exercice sur cette notion ») alors que l'action principale est bleue partout ailleurs (D8 de l'audit du 07/10). | Bleu de marque pour l'action principale, contour pour les autres. | `*/exercice-*`, `*/resultat-*` | XS |
| E9 | Résultat | toutes | Important | « Refaire l'exercice » deux fois (lien sous « Refais un exercice sur cette notion » et grand bouton) ; trois actions empilées sans hiérarchie. | Une action principale (« Refais un exercice sur cette notion » si une notion est à revoir, sinon « Refaire »), « Retour à la leçon » en lien. | `*/resultat-*` | XS |
| E10 | Exercice (avant de commencer / reprendre) | 390 | Confort | La barre collée en bas porte deux grands boutons (« Reprendre ma copie », « Recommencer ») : 156 px, 18 % de l'écran. *(Corrigé au 2ᵉ passage : la barre est bien en bas ; la capture pleine page la montrait au milieu.)* | Un seul bouton collé ; « Recommencer » en lien sous la feuille. | `parcours/verif-collant` | XS |
| E11 | Devoir, fiche de révision | 390 | Confort | Texte de la feuille très petit (tableaux d'affirmations à 2 colonnes, formules), marges du papier larges. | Marges réduites sous `sm` ; tableaux d'affirmations sur 1 colonne. | `mobile/devoir-*`, `mobile/fiche-*` | S |
| E12 | Mon compte | 390, 768 vs 1440 | Confort | « Mon établissement » présent sur ordinateur, absent sur téléphone et tablette. | Mêmes entrées à toutes les largeurs. | `*/menu-*` | XS |
| E13 | Mon profil | 390, 768 vs 1440 | Confort | Sur ordinateur, une grande carte bleue (avatar) en plus, mais les lignes « Classe » et « Établissement » disparaissent. | Même contenu partout ; carte bleue ou pas, mais la même. | `*/profil-*` | XS |
| E14 | Ma classe | toutes | Confort | Sous-titre « Tle D · Tle · D · Lycée Modèle Horizon · 2026-2027 » | « Tle D · Lycée Modèle Horizon · 2026-2027 » | `*/classe-*` | XS |
| E15 | Code secret | toutes | Confort | Ouvert par l'adresse directe : une fenêtre sur une page vide, sans titre de page (`h1`). | Page normale quand on y arrive directement, fenêtre seulement depuis « Mon compte ». | `*/code-secret-*` | S |
| E16 | Fond de page | 390, 768 | Confort | Blanc sur l'accueil, Cours, Mon compte, profil ; gris sur Ma classe, matière, leçon. | Gris partout (cartes blanches). | — | XS |
| E17 | Skill `ecrans-wave` | — | Confort (doc) | Elle interdit encore la carte « Prochain exercice » sur l'accueil, que l'UDR-0199 remet en tête. | Mettre la skill à jour. | — | XS |

**Ce qui va bien** : Mon historique (clair, une chose de valeur), leçon (Réviser / Prépare interros / Prépare devoirs, « Voir plus (n) »), Fiches de révision, feuille « Plus » sur téléphone (cibles larges), thème sombre des écrans hors papier, aucun débordement.

## 3. Lots proposés pour l'élève (aucun ouvert)

| Lot | Contenu | Constats | Cycle | Effort |
|---|---|---|---|---|
| É1 | **Accueil sans doublon** : un seul « premier exercice », plus de « Et 8 autres en retard » | E1, E2 | `/bugfix accueil-eleve-premier-exercice-double` (E1 induit en erreur) | 0,5 j |
| É2 | **Cadre unique de l'élève** (haut d'écran, retour, fond, barre latérale sur ordinateur) | E3, E16, + rapport #2 | `/feature cadre-unique-eleve` après amendement d'UDR-0173 | 1 j |
| É3 | **Menu « Plus » honnête** | E4 | `/retouche plus-eleve-sans-bientot` | 0,1 j |
| É4 | **Matière et Cours en listes** | E5, E6 | `/retouche` (E5) puis arbitrage (E6) | 0,5 j |
| É5 | **Feuille de papier** : thème sombre, boutons bleus, une seule action principale, bouton collant, lisibilité à 390 px, bouton qui déborde, compteur, question à cases | E7 à E11, E18, E19, E21 | `/feature feuille-theme-sombre` (E7) ; `/retouche` pour E8 à E10 | 1 j |
| É6 | **Compte et profil identiques à toutes les largeurs**, code secret et premier exercice en page | E12, E13, E15, E22 | `/retouche` | 0,3 j |
| É7 | Libellé de Ma classe, skill `ecrans-wave`, titres `h1` manquants | E14, E17, E23 |
| É8 | **Copie hors ligne sans erreur** | E20 | `/bugfix copie-hors-ligne-erreur-console` | 0,1 j | `/retouche` + doc | 0,1 j |

Ordre conseillé : É1 (l'élève est induit en erreur), É8 (erreur JavaScript), É3 et É7 (minutes), É2 (après arbitrage), puis É4, É5, É6.

## 4. Deuxième passage : les parcours actifs (2026-12-10)

Connexion (numéro, code, code faux), séance d'exercice (remplie, fenêtre « Vérifier ta copie ? », envoi refusé, résultat), remplir un devoir, changer de classe, copie hors ligne, page introuvable, « premier exercice » ouvert par son adresse. 7 écrans de plus, 63 captures. Copies envoyées sur la base locale seulement, remise à zéro ensuite.

| # | Écran | Largeur | Gravité | Constat (vérifié) | Recommandation | Captures | Effort |
|---|---|---|---|---|---|---|---|
| E18 | Résultat | toutes | Important | « Refais un exercice sur cette notion » déborde de sa carte : 298 px dans 263 px à 390 (jusqu'au bord de l'écran), 18 px de trop à 1440. | Bouton pleine largeur de la carte, texte sur deux lignes permis. | `parcours/verif-collant` | XS |
| E19 | Séance d'exercice | toutes | Important | « 6 questions » en tête, compteur « 0/5 répondues » : la question « Relier » n'est pas comptée. L'élève qui a tout fait lit 5/5 sur 6. | Le même nombre aux deux endroits (« 5 questions à répondre · 1 à relier », ou compter la question à relier). | `parcours/04-exercice-en-cours-*` | XS |
| E20 | Copie hors ligne | toutes | Important | Erreur JavaScript à chaque ouverture : `input->offline-copy#count` est appelée avant que le vrai contrôleur soit chargé ; le contrôleur d'attente (`offline/lazy_controllers.js`) n'a pas `count`. Le compteur de réponses ne suit pas tant que le chargement n'est pas fini. | Contrôleur d'attente avec des méthodes vides, ou actions posées après le chargement. Test système : zéro erreur console sur la page. | `copie-hors-ligne-*` | XS |
| E21 | Séance d'exercice | toutes | Confort | Question « coche 2 propositions » cochée à moitié : comptée « répondue », acceptée par « Vérifier ta copie ? », puis refusée par le serveur (422) avec un lien d'erreur en haut de la page. | La fenêtre de confirmation le dit avant l'envoi : « Question 5 : coche 2 propositions ». | `parcours/08-resultat-apres-envoi-*` | S |
| E22 | « Premier exercice » par son adresse | toutes | Confort | `/students/first-exercise` ouvert directement : HTML brut, sans style ni en-tête (morceau de fenêtre). Disparaît si É1 retire la fenêtre. | Rediriger vers l'accueil hors fenêtre (comme E15). | `premier-exercice-page-*` | XS |
| E23 | Remplir un devoir, page introuvable | toutes | Confort | Aucun titre `h1` (le titre est dans la feuille ou la carte). | `h1` sur le titre de la feuille et de la carte « Page introuvable ». | `devoir-remplir-*`, `salle-revision-*` | XS |

**Ce qui va bien** : connexion (pavé large, code faux annoncé en clair, cases vidées), changer de classe (3 étapes, « Continuer » inactif tant que rien n'est choisi), page introuvable (un seul bouton de retour), réponses gardées après un envoi refusé.

**Non couvert** : Salle de révision (réservée aux classes pilotes ; aucune dans le jeu standard, l'élève reçoit « Page introuvable », ce qui est voulu) ; coupure réseau réelle du mode hors ligne.
