# Chantiers

**C'est ici que vit le travail.** Un chantier sans dossier ici n'existe pas : ni pour l'équipe, ni pour les agents.

## Ouvrir un chantier

```
/feature <slug>    /bugfix <slug>    /refactor <slug>    /optimize <slug>    /hotfix <slug>
```

Un petit changement sans règle métier n'ouvre pas de chantier : `/retouche <slug>` ([`retouche.md`](../workflows/retouche.md)), une ligne dans le journal du chantier parent.

Sans Claude Code : `cp -r docs/chantiers/_TEMPLATE docs/chantiers/<slug>`

Le `<slug>` est en kebab-case, court, sans type ni numéro : `messagerie-classe`, pas `feature-5-messagerie`.

## Contenu d'un chantier

| Fichier | Phase | Rôle |
|---|---|---|
| `memo.md` | 1 — Cadrer | Le problème, pour qui, hors périmètre, ce que le grill a révélé |
| `prd.md` | 2 — Décider | Les specs figées et les critères d'acceptation |
| `plan.md` | 3 — Planifier | Le graphe de lots et les portes de sortie |
| `journal.md` | tout du long | Ce qui a dérapé, ce qu'on a appris, la dette laissée |
| `etat.md` | 4 — Exécuter | **Seulement s'il est orchestré.** Lots, PR, SHA, décisions, prochaine action, prompt de reprise ([`orchestrateur.md`](../workflows/orchestrateur.md)) |
| `pr-faq.md` | 1 — Cadrer | **Optionnel.** Pour les gros chantiers seulement : on rédige le communiqué de presse et la FAQ *avant* de construire (« working backwards »). Si le communiqué n'enthousiasme personne, la feature ne mérite pas d'être faite. |

Les ADR et UDR produits par un chantier ne vivent **pas** ici : ils vont dans [`../decisions/`](../decisions/), parce qu'ils survivent au chantier. Le chantier les référence.

## Programme ouvert

| Programme | En une phrase | Point d'entrée |
|---|---|---|
| [`refonte-application`](refonte-application/memo.md) | Recoder Lnclass dans un nouveau dépôt Rails, par vagues V0 → V8 | [`feuille-de-route.md`](refonte-application/feuille-de-route.md) — le plan complet, les décisions à prendre, la traçabilité de chaque feature |

Liste de travail des 213 features, rangée par vague et cochable : [`../features-refonte.md`](../features-refonte.md). Elle est générée à partir du §6 de la feuille de route, qui fait foi.

Un programme suit [`../workflows/programme.md`](../workflows/programme.md) : il ne produit pas de code, il ouvre vague par vague des chantiers ordinaires.

## Tous les chantiers

Tableau **généré** depuis l'en-tête du `memo.md` de chaque dossier (titre, **Statut**, **Type de cycle**, **Ouvert le**), par ordre alphabétique : `script/docs/build_index` le réécrit, et le pre-commit le lance dès qu'un memo est commité. On ne l'édite jamais à la main, on ne le commite jamais seul : clore un chantier, c'est passer son memo en `Statut: livré` dans le commit de clôture.

<!-- chantiers:start -->
| Chantier | Statut | Type | Ouvert le | Sujet |
|---|---|---|---|---|
| [`abonnement-mobile-money`](abonnement-mobile-money/memo.md) | cadrage | feature | 2026-10-02 | Abonnement payé par Mobile Money (Wave) |
| [`acceleration-du-flux`](acceleration-du-flux/memo.md) | livré | refactoring | 2026-10-20 | Accélération du flux : numéros de décision posés à la fusion, migrations en deux temps, retour arrière |
| [`acces-beta`](acces-beta/memo.md) | livré | feature | 2026-11-12 | Accès complet gratuit pendant la bêta |
| [`accueil-direction`](accueil-direction/memo.md) | livré | feature | 2026-10-04 | Accueil de la direction : établissement, niveaux, annonces, activité |
| [`accueil-eleve`](accueil-eleve/memo.md) | planification | feature | 2026-10-15 | Accueil élève aux couleurs Wave et Djamo |
| [`accueil-eleve-grille-plus`](accueil-eleve-grille-plus/memo.md) | planifié | feature | 2026-11-24 | Accueil élève : « Inviter » et « Plus » dans la grille |
| [`accueil-eleve-qr-agrandi`](accueil-eleve-qr-agrandi/memo.md) | — | — | — | Accueil élève : le QR en grand, avec le partage WhatsApp |
| [`accueil-enseignant-actions`](accueil-enseignant-actions/memo.md) | planifié | feature | 2026-11-26 | Accueil enseignant tourné vers l'action |
| [`acquisition-classes`](acquisition-classes/memo.md) | planifié | feature | 2026-11-16 | Faire entrer des classes entières |
| [`acteurs-fantomes-parent-examsubject`](acteurs-fantomes-parent-examsubject/memo.md) | abandonné | bugfix | 2026-09-18 | `Parent` et `ExamSubject` : déclarés partout, persistés nulle part |
| [`actions-en-menu`](actions-en-menu/memo.md) | livré | feature | 2026-09-28 | Actions d'un objet dans un menu ⋮ |
| [`activation-eleve`](activation-eleve/memo.md) | livré | feature | 2026-11-16 | Activation de l'élève : de l'inscription au premier exercice réussi |
| [`afficher-pin`](afficher-pin/memo.md) | livré | feature | 2026-09-28 | Afficher le code PIN |
| [`aide-whatsapp-message-pret`](aide-whatsapp-message-pret/memo.md) | livré | feature | 2026-10-16 | Message prêt dans le lien WhatsApp de la carte d'aide |
| [`alt-couverture-perdu`](alt-couverture-perdu/memo.md) | livré | bugfix | 2026-10-07 | Une image glissée dans un article prend le focus à l'auteur qui écrit ailleurs |
| [`amorcage-depot`](amorcage-depot/memo.md) | livré | feature | 2026-09-25 | Amorçage du dépôt (V0) |
| [`annonce-audio-mp3`](annonce-audio-mp3/memo.md) | abandonné | bugfix | 2026-10-05 | Un MP3 enregistré au téléphone est refusé à la création d'une annonce |
| [`annonces`](annonces/memo.md) | livré en PR | feature | 2026-10-03 | Annonces ciblées, programmables et écartables |
| [`annonces-logo-audio`](annonces-logo-audio/memo.md) | en revue | feature | 2026-10-30 | Annonces : le logo officiel, un audio de 10 secondes, plus de « Toutes les annonces » |
| [`annonces-v2`](annonces-v2/memo.md) | livré en PR | feature | 2026-10-05 | Annonces, deuxième version — saisie guidée, illustrations de l'équipe, trois annonces visibles, thèmes de couleur |
| [`annuaire-equipe`](annuaire-equipe/memo.md) | décision | feature | 2026-09-28 | Annuaire de l'équipe (« Comptes ») |
| [`app-android`](app-android/memo.md) | app élèves exécutée | feature | 2026-09-30 | App Android pour élèves et enseignants |
| [`appareil-reconnu`](appareil-reconnu/memo.md) | planifié | feature | 2026-12-02 | Appareil reconnu : le code seul pour se reconnecter |
| [`archivage-classes`](archivage-classes/memo.md) | livré | feature | 2026-10-09 | Archiver une classe |
| [`assignation-catalogue-modale-jours`](assignation-catalogue-modale-jours/memo.md) | livré | bugfix | 2026-11-12 | Une modale chargée juste après la fermeture d'une autre n'arrive jamais |
| [`audit-500-et-messages`](audit-500-et-messages/memo.md) | en cours | bugfix | 2026-11-08 | Audit : 500 évitables et messages trompeurs |
| [`audit-bugs-p2`](audit-bugs-p2/memo.md) | exécution | bugfix | 2026-11-08 | audit-bugs-p2 — B-003, B-004, B-005 |
| [`audit-code-mort`](audit-code-mort/memo.md) | livré | refactoring | 2026-11-08 | Audit code mort (M-001 à M-004) |
| [`audit-decisions-produit`](audit-decisions-produit/memo.md) | en cours | bugfix | 2026-11-08 | Décisions produit de l'audit du 8 novembre 2026 |
| [`audit-gems-loofah`](audit-gems-loofah/memo.md) | livré | bugfix | 2026-11-02 | Avis de sécurité loofah, nokogiri, rails-html-sanitizer |
| [`audit-jobs-echecs-muets`](audit-jobs-echecs-muets/memo.md) | livré | bugfix | 2026-11-08 | Jobs : échecs muets (audit 2026-11-08) |
| [`audit-perf-rapide`](audit-perf-rapide/memo.md) | livré | optimisation | 2026-11-08 | Audit perf rapide |
| [`audit-ux-roles`](audit-ux-roles/) | pas de memo | — | — | — |
| [`audit-yarn-braces`](audit-yarn-braces/memo.md) | livré en PR | bugfix | 2026-10-03 | L'audit Yarn bloque toute la CI sur une faille de braces sans correctif |
| [`b001-privileges-equipe`](b001-privileges-equipe/memo.md) | livré | bugfix | 2026-11-08 | B-001 : privilèges entre sous-rôles de l'équipe |
| [`badge-liste-moyenne`](badge-liste-moyenne/memo.md) | livré | bugfix | 2026-10-29 | Liste de la classe : le badge dit qu'il vient de la moyenne |
| [`bareme-classes`](bareme-classes/memo.md) | livré | feature | 2026-09-28 | Barème des classes modifiable par l'équipe |
| [`base-de-lecons`](base-de-lecons/memo.md) | en cours | refactoring | 2026-11-06 | Base de leçons : seules les leçons au format complet actuel |
| [`bleu-unique-marque`](bleu-unique-marque/memo.md) | livré | feature | 2026-11-13 | Bleu unique de marque |
| [`blog`](blog/memo.md) | planifié | feature | 2026-10-02 | Blog de Lnclass |
| [`blog-toast-instable`](blog-toast-instable/memo.md) | preuve | bugfix | 2026-10-27 | Le toast « Article créé » arrive parfois après la fin de l'attente du test |
| [`boucle-pedagogique`](boucle-pedagogique/memo.md) | livré | feature | 2026-09-25 | Boucle pédagogique (V1) |
| [`boucle-pedagogique-instable`](boucle-pedagogique-instable/memo.md) | preuve | bugfix | 2026-10-27 | La boucle pédagogique perd parfois un clic du Référentiel |
| [`cache-ecrans-lourds`](cache-ecrans-lourds/memo.md) | lots 1 à 4 et 2c | optimisation | 2026-09-29 | Écrans lourds : mesurer avant de mettre en cache |
| [`calcul-litteral-comme-thales`](calcul-litteral-comme-thales/memo.md) | livré | feature | 2026-11-05 | Calcul littéral préparé comme Thalès |
| [`canal-whatsapp`](canal-whatsapp/memo.md) | cadrage | feature | 2026-09-28 · cadrage repris le 2026-10-16 | Canal WhatsApp pour joindre les utilisateurs hors de l'application |
| [`carrousel-classes-enseignant`](carrousel-classes-enseignant/memo.md) | livré | bugfix | 2026-10-30 | Carrousel des classes de l'enseignant : revenir vers la gauche sur ordinateur |
| [`carte-profil-eleve`](carte-profil-eleve/memo.md) | livré | feature | 2026-10-30 | Carte de profil de l'élève dans la barre latérale |
| [`cartes-activation`](cartes-activation/memo.md) | livré | feature | 2026-11-07 | Cartes d'activation vendues au point relais |
| [`catalog-lecture-ecriture-incompatibles`](catalog-lecture-ecriture-incompatibles/memo.md) | abandonné | bugfix | 2026-09-18 | Catalogue : entités de lecture et d'écriture incompatibles |
| [`catalogue-complet`](catalogue-complet/memo.md) | livré | feature | 2026-10-16 | Catalogue complet : pages publiques Niveau, Matière et Série |
| [`catalogue-niveau-eleve`](catalogue-niveau-eleve/memo.md) | livré | bugfix | — | Le catalogue de l'élève limité à son niveau |
| [`changement-etablissement-eleve`](changement-etablissement-eleve/memo.md) | livré | feature | 2026-10-16 | Un élève change de classe ou d'établissement en cours de scolarité |
| [`chargement-lecons-v3-develop`](chargement-lecons-v3-develop/memo.md) | livré | feature | 2026-11-02 | Develop charge seul les leçons v3 du programme, entières |
| [`charger-toutes-les-lecons-develop`](charger-toutes-les-lecons-develop/memo.md) | livré | feature | 2026-11-04 | Develop charge toutes les leçons v3 du dépôt, entières |
| [`choix-classe-eleve`](choix-classe-eleve/memo.md) | lots A et B livrés sur feature/choix-cla… | feature | 2026-10-15 | « Choisis ta classe » aux couleurs Wave et Djamo |
| [`ci-audit-yarn-local`](ci-audit-yarn-local/memo.md) | livré | optimisation | 2026-09-25 | L'audit Yarn ralentit chaque `bin/ci` local |
| [`ci-cloud-claude`](ci-cloud-claude/memo.md) | en cours | feature | 2026-10-05 | La CI rejouée dans le cloud Claude |
| [`ci-durees-enregistrees`](ci-durees-enregistrees/memo.md) | livré | optimisation | 2026-11-06 | Durées système enregistrées par la CI |
| [`ci-gardes-en-double`](ci-gardes-en-double/memo.md) | livré | optimisation | 2026-09-26 | Les gardes tournent deux fois dans `bin/ci` |
| [`ci-lecons-rendu`](ci-lecons-rendu/memo.md) | en cours | optimisation | 2026-11-12 | Rendu des leçons en CI : moins de minutes de machine par train |
| [`ci-par-train`](ci-par-train/memo.md) | livré | optimisation | 2026-10-20 | Une CI complète par train, plus par PR |
| [`ci-perf-a-la-demande`](ci-perf-a-la-demande/memo.md) | livré | optimisation | 2026-10-19 | La perf des imports et les CI répétées ralentissent chaque PR |
| [`ci-quota`](ci-quota/memo.md) | en cours | optimisation | 2026-09-29 | La CI épuise le quota de minutes GitHub Actions |
| [`ci-rapide`](ci-rapide/memo.md) | en cours | optimisation | 2026-09-28 | La CI GitHub dure près de 10 minutes |
| [`ci-rejeu-cible`](ci-rejeu-cible/memo.md) | livré | optimisation | 2026-10-27 | Rejouer seulement ce qu'un changement peut casser |
| [`ci-scope-tests-systeme`](ci-scope-tests-systeme/memo.md) | livré | bugfix | 2026-11-10 | Le niveau pr joue les tests système qui exécutent le code touché |
| [`ci-train-rapide`](ci-train-rapide/memo.md) | en cours | optimisation | 2026-11-05 | Un train plus rapide sur GitHub |
| [`ci-unit-en-parts`](ci-unit-en-parts/memo.md) | livré | optimisation | 2026-11-04 | La suite unitaire en parts sur GitHub, couverture fusionnée |
| [`classe-vide-lien-cours`](classe-vide-lien-cours/memo.md) | livré | bugfix | 2026-10-29 | Classe sans exercice : « ci-dessous » ne montre rien |
| [`classes-par-niveau`](classes-par-niveau/memo.md) | livré | feature | 2026-09-28 | Ajuster le nombre de classes par niveau d'un établissement |
| [`classroom-assignment-belongs-to-casses`](classroom-assignment-belongs-to-casses/memo.md) | livré | bugfix | 2026-09-18 | Les trois `belongs_to` scopés de `ClassroomAssignment` sont inutilisables |
| [`classroom-code-adhesion-trop-long`](classroom-code-adhesion-trop-long/memo.md) | abandonné | bugfix | 2026-09-18 | Code d'adhésion généré trop long pour sa colonne |
| [`code-etablissement`](code-etablissement/memo.md) | livré | feature | 2026-09-28 | Code d'établissement pour l'inscription des enseignants |
| [`comptes-de-test-staging`](comptes-de-test-staging/memo.md) | en cours | feature | 2026-11-05 | Comptes de test sur Staging |
| [`connexion-inscription-eleve`](connexion-inscription-eleve/memo.md) | livré | feature | 2026-10-15 | Connexion et inscription de l'élève aux couleurs Wave et Djamo |
| [`connexion-numero-d-abord`](connexion-numero-d-abord/memo.md) | livré | feature | 2026-11-26 | Connexion et inscription « numéro d'abord » |
| [`contenu-en-blocs`](contenu-en-blocs/memo.md) | livré | feature | 2026-10-12 | Fiches de révision en blocs |
| [`contenus-1ere-a-physique-chimie`](contenus-1ere-a-physique-chimie/memo.md) | livré | feature | 2026-11-02 | Les leçons de Physique-Chimie de 1ère A (A1 et A2) au format v3 |
| [`contenus-1ere-a-svt`](contenus-1ere-a-svt/memo.md) | livré | feature | 2026-11-02 | Les 9 leçons de SVT de 1ère A1 et A2 |
| [`contenus-1ere-francais`](contenus-1ere-francais/memo.md) | livré | feature | 2026-11-01 | Les 11 leçons de Français de Première (A, C, D) |
| [`contenus-1ere-histoire-geographie`](contenus-1ere-histoire-geographie/memo.md) | terminé | feature | 2026-11-02 | Leçons de 1ère en Histoire-Géographie au format v3 |
| [`contenus-1ere-mathematiques-a`](contenus-1ere-mathematiques-a/memo.md) | en cours | feature | 2026-11-02 | Les 7 leçons de Mathématiques de 1ère A |
| [`contenus-1ere-mathematiques-cd`](contenus-1ere-mathematiques-cd/memo.md) | en cours | feature | 2026-11-01 | Les 10 premières leçons de Mathématiques de 1ère C et de 1ère D |
| [`contenus-1ere-philosophie`](contenus-1ere-philosophie/memo.md) | livré | feature | 2026-11-02 | Les 8 premières leçons de Philosophie de 1ère (A1, A2, C, D) |
| [`contenus-1ere-physique-chimie-cd`](contenus-1ere-physique-chimie-cd/memo.md) | livré | feature | 2026-11-01 | Les leçons de Physique-Chimie de 1ère C et D au format v3 |
| [`contenus-1ere-svt-cd`](contenus-1ere-svt-cd/memo.md) | livré | feature | 2026-11-01 | Les 10 premières leçons de SVT de 1ère C et D |
| [`contenus-3e-autres-matieres`](contenus-3e-autres-matieres/memo.md) | livré | programme | 2026-10-30 | Leçons de 3ème en SVT, Physique-Chimie, Histoire-Géographie, Français et EDHC, et leurs figures |
| [`contenus-3e-edhc`](contenus-3e-edhc/memo.md) | livré | feature | 2026-10-30 | Les 10 premières leçons d'EDHC de 3ème |
| [`contenus-3e-francais`](contenus-3e-francais/memo.md) | planifié | feature | 2026-10-30 | Les 10 premières leçons de Français de 3ème |
| [`contenus-3e-histoire-geographie`](contenus-3e-histoire-geographie/memo.md) | en cours | feature | 2026-10-30 | Leçons de 3ème en Histoire-Géographie, et leurs figures (frise, carte, schéma, courbe) |
| [`contenus-3e-physique-chimie`](contenus-3e-physique-chimie/memo.md) | planifié | feature | 2026-10-30 | Les 10 premières leçons de Physique-Chimie de 3ème, tracé optique, molécule et planches de PC |
| [`contenus-3e-svt`](contenus-3e-svt/memo.md) | livré | feature | 2026-10-30 | Les 10 premières leçons de SVT de 3ème et leurs planches |
| [`contenus-depot-dedie`](contenus-depot-dedie/memo.md) | livré | feature | 2026-11-14 | Les leçons vivent dans leur propre dépôt |
| [`contenus-develop-staging`](contenus-develop-staging/memo.md) | livré | feature | 2026-10-31 | Les leçons arrivent seules sur Develop et Staging |
| [`contenus-tle-francais`](contenus-tle-francais/memo.md) | livré | feature | 2026-10-31 | Les 7 leçons de Français de Terminale (A1, A2, C, D) |
| [`contenus-tle-histoire-geographie`](contenus-tle-histoire-geographie/memo.md) | livré | feature | 2026-10-31 | Les 10 premières leçons d'Histoire-Géographie de Tle (progression commune) |
| [`contenus-tle-mathematiques-a`](contenus-tle-mathematiques-a/memo.md) | livré | feature | 2026-10-31 | Les leçons de Mathématiques de Tle A1 et de Tle A2 |
| [`contenus-tle-mathematiques-cd`](contenus-tle-mathematiques-cd/memo.md) | livré | feature | 2026-10-31 | Les 10 premières leçons de Mathématiques de Tle C et de Tle D |