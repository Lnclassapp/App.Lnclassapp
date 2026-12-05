# UDR-0193 : Accueil enseignant style Wave — classes, fiches de cours, annonces, historique de la semaine
<!-- index
titre: Accueil enseignant style Wave : classes, fiches de cours, annonces, historique de la semaine
statut: Accepté *(porteur, 2026-12-05)*
adr-lie: [0078](../adr/0078-annonces-trois-auteurs-classes-et-ecran-dedie.md)
problematique: L'accueil enseignant suit les règles de l'élève (une chose de valeur, listes plates, 3 puis « Voir plus (n) », cartes blanches sur fond gris) ; « Cette semaine » et les médailles disparaissent, les annonces gardent leur croix.
-->

| | |
|---|---|
| **Statut** | Accepté *(porteur, 2026-12-05)* |
| **Date** | 2026-12-05 |
| **Chantier** | `docs/chantiers/ux-compte-enseignant` (Lot A) |
| **ADR lié** | ADR-0078 |
| **Remplacé par** | — |

Amende : UDR-0077 §3.1 (les annonces de l'accueil enseignant n'ont plus à être « sans croix » ; « Activités » devient « Historique »), UDR enseignant §3.3 (plus de « Cette semaine » ; plus de médailles sur l'accueil), accueil-enseignant-actions §3.1 (liste « À suivre » et `<details>` remplacés par une liste plate).

---

## 1. Contexte

L'accueil de l'enseignant empilait des titres en gras, des textes orange, des médailles et deux listes de devoirs (« Cette semaine », « Historique ») : plusieurs choses par écran, des cartes à bordure, un `<details>` pour « les autres classes ». L'élève a, lui, des règles écrites (UDR-0173 §3, skill `ecrans-wave`). Le porteur demande les mêmes pour l'enseignant (maquette `maquettes/accueil.html`, validée le 2026-12-05).

## 2. Décision

L'accueil enseignant applique les règles de l'élève. Quatre sections, dans cet ordre, jamais vides : **Mes classes**, **Fiches de cours** (niveaux et « Inviter »), **Annonces**, **Historique**. « Cette semaine » est retirée ; l'Historique montre les devoirs et exercices de l'enseignant **de la semaine** (la fenêtre de l'ancien « Cette semaine »). Les médailles quittent l'accueil. Les annonces sont la carte de l'élève, croix comprise : un enseignant masque une annonce non officielle comme un élève (même route, même règle de lecture). La barre de navigation ne change pas.

## 3. Règles d'implémentation

**Structure** : `show` met `content_for :wave_home` ; fond `bg-mist`, colonne `max-w-180` (`lg:max-w-228`), `space-y-6`, la première carte déborde de 80 px sur le bandeau orange sous lg. Ordre : `HOME_SECTIONS[:teacher]` = classrooms, courses, announcements, history.

**Titres** : `sr-only` sur téléphone, `lg:not-sr-only` dès lg (`text-sm font-semibold text-mute`). `shared/screens/_group` prend `title_lg_only: true` ; le carrousel d'annonces le fait seul pour un enseignant.

**Mes classes** : `shared/screens/group` (id `teacher_home_classrooms`) + `row` (id `classroom_<public_id>`), la plus en retard d'abord (ordre `FollowUpPriority`). Pastille `bg-warning-soft` au sigle (`classroom_sigle` : « TD », « 2C », « 3e »), nom, détail gris : « N devoirs en retard » ou l'effectif (« 12 élèves », « Aucun élève ») ; valeur à droite « L/N » en gras sur « élèves en retard » en `text-xs text-mute`, seulement si au moins un élève est en retard. Jamais de texte orange sur le détail. 3 lignes puis « Voir plus (n) » ; `li#add_classroom` « + Ajouter une classe » est la dernière ligne, repliée avec les autres au-delà de 3. Sans classe : la carte « Ajoutez vos classes » (inchangée).

**Fiches de cours** : la grille des niveaux dans une carte blanche (`rounded-card bg-white`), la tuile « Inviter » au bout de la grille. Sans matière : la carte « Choisissez vos matières » (inchangée).

**Annonces** : `communication/messages/carousel` avec `student: true` ; la carte `wave` aussi pour l'enseignant, croix par `announcement_dismissal_path` (aucune nouvelle route). `DismissPolicy` accepte l'enseignant (annonce lisible, non officielle) ; le repli sans Turbo revient à l'accueil du rôle. Absente sans annonce lisible.

**Historique** : `shared/screens/group` (id `teacher_home_history`) ; une ligne par assignation de la semaine (`history_<public_id>`, échéance croissante) : rond de matière, titre entier (jamais tronqué), détail « classe · à rendre <date> » (+ badge de matière pour l'enseignant de plusieurs matières, + pastille ambre « N en retard » si échue), valeur « faits/présents » sur « faits ». Aucune médaille, aucune moyenne. 3 lignes puis « Voir plus (n) » ; absente sans ligne.

**Tokens** : aucun hexadécimal ; `bg-mist`, `bg-white`, `bg-warning-soft`, `text-warning` (sigle seulement), `text-mute`, `text-ink`, `text-brand-strong`.

**Accessibilité** : lignes ≥ 48 px, toute la ligne est le lien ; titres de section lus par les lecteurs d'écran à toute largeur ; « Voir plus (n) » annoncé (`role=status`).

## 4. Conséquences

Le dernier écran enseignant à bordures et à médailles disparaît de l'accueil ; les médailles de chaque devoir restent sur son écran de suivi. `TeacherFollowUpsQuery#history` n'alimente plus l'accueil (fenêtre de 30 jours inutilisée, à retirer par une retouche). Les lots B à E reprennent les mêmes composants.
