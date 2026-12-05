# UDR-XXXX : Fiches de cours de l'enseignant — tuiles par niveau, un niveau cliqué seul
<!-- index
titre: Fiches de cours de l'enseignant : tuiles par niveau, un niveau cliqué seul
statut: Accepté *(porteur, 2026-12-05)*
adr-lie: [0103](../adr/0103-matieres-de-l-enseignant-par-une-table-de-jointure.md)
problematique: La liste des cours de l'enseignant (≈ 10 000 px de cartes à 390 px, « LEÇON 1 » et « Progression DPFC » répétés) prend les tuiles de l'élève, groupées par niveau ; un niveau cliqué sur l'accueil n'affiche que lui.
-->

| | |
|---|---|
| **Statut** | Accepté *(porteur, 2026-12-05)* |
| **Date** | 2026-12-05 |
| **Chantier** | `docs/chantiers/ux-compte-enseignant` (Lot D) |
| **ADR lié** | ADR-0103 |
| **Remplacé par** | — |

Amende : UDR enseignant §3.7 (une carte par fiche de cours avec ses fiches de révision, colonne de 40 rem, « Cours de Tle D »), UDR-0126 §3.1 (les puces de matière du bivalent restent ; la liste de niveau n'existe plus), UDR-0134 (« Progression DPFC 2026-2027 » n'est plus écrit sur l'écran).

---

## 1. Contexte

L'écran Cours de l'enseignant empilait une carte par leçon, chacune avec ses fiches de révision : environ 10 000 px à 390 px. Chaque carte portait « LEÇON N » en capitales et l'écran répétait « Progression DPFC 2026-2027 ». L'élève lit les mêmes leçons en tuiles (UDR-0173 §3). Maquettes validées par le porteur le 2026-12-05 : `maquettes/cours.html` (tous les niveaux) et `maquettes/cours-niveau.html` (un niveau).

## 2. Décision

L'enseignant lit ses leçons en **tuiles** (`catalog/courses/_lesson_tile`, la même que l'élève), dans une carte blanche **par niveau**, sous un titre « 3e · 6 leçons ». Les fiches de révision ne sont plus listées sous la leçon (elles sont dans la leçon). « Progression DPFC 2026-2027 » disparaît de l'écran.

Deux écrans, une seule vue (`get "courses"` ne change pas ; seuls les paramètres déjà lus, `level`, `series`, `material`, sont utilisés) :

- **Tous les niveaux** (sans `level`) : flèche retour vers l'accueil, « Fiches de cours », sous-titre = la matière, recherche grise « Chercher une leçon », puces « Mes niveaux » puis un niveau par puce (6e … Tle, ceux de ses classes de l'année), puces de matière si l'enseignant en a plusieurs dans l'établissement courant.
- **Un niveau** (rond de l'accueil, `level` dans l'adresse) : titre « 3e » (« Tle D » avec une série), sous-titre « Mathématiques · 6 leçons », recherche ; **aucune puce de niveau** ; seulement les leçons de ce niveau et de la matière de l'enseignant.

## 3. Règles d'implémentation

**Tuiles** : grille de 4 colonnes sous lg, 8 dès lg, dans `rounded-card bg-white` ; colonne de 760 px (`lg:max-w-190`). L'enseignant reçoit toutes les leçons de sa matière en une page (`CourseCatalogQuery::TEACHER_PER_PAGE`, 200) : un titre de niveau ne se coupe jamais entre deux pages.

**Numéros** : « Leçon N » est lu dans le sous-titre de la leçon (`lesson_number`), dans l'ordre du niveau (`LESSON_NUMBER` de la query). Sans numéro, rien n'est écrit : on n'invente jamais un rang. Le « LEÇON 1 » partout venait du jeu de données (une seule leçon par couple niveau-matière), pas du code.

**Droits** : inchangés (UDR-0077 §3.2). La portée du catalogue de l'enseignant reste « sa matière, aux niveaux de ses classes de l'année » ; une adresse forgée vers un autre niveau ne donne aucune leçon.

**Puces** : pas de « Tous » : il ouvrirait des niveaux où l'enseignant n'a aucune classe (voir le journal du chantier, `## À trancher`).

**Barre latérale** : les icônes heroicons Accueil (`home`), Classes (`user-group`), Cours (`book-open`), déjà celles de `NavigationHelper::DESTINATIONS[:teacher]`, sont fixées par un test.

**Tokens** : `bg-white`, `bg-line`, `text-mute`, `text-ink`, `bg-brand`, `text-on-brand`, `border-line` ; aucun hexadécimal.

**Accessibilité** : le total reste lu aux lecteurs d'écran (`#courses_total.sr-only`) ; le titre de niveau est `sr-only` sur l'écran d'un niveau ; tuiles ≥ 48 px ; flèche retour avec `aria-label`.

## 4. Conséquences

`_teacher_course` disparaît ; l'écran de l'élève, la page d'une leçon et la barre du haut de l'accueil ne changent pas. `with_essentials` reste calculé pour l'enseignant par la query (une requête de plus, plus utilisée par cet écran) : à retirer par une retouche avec les tests de la query.
