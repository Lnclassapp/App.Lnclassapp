# UDR-XXXX : Tableau de bord AARRR de l'équipe — un écran, cinq tuiles, un entonnoir, des cohortes
<!-- index
titre: Tableau de bord AARRR de l'équipe
statut: Proposé
adr-lie: [XXXX](../adr/XXXX-journal-evenements-analytics.md)
problematique: deux écrans d'analyse qui se recouvrent ne disent pas à quel étage on perd les élèves
-->

| | |
|---|---|
| **Statut** | Proposé |
| **Date** | 2026-12-02 |
| **Chantier** | `docs/chantiers/dashboard-aarrr` |
| **ADR lié** | ADR-XXXX-journal-evenements-analytics, ADR-XXXX-attribution-premier-contact |
| **Remplacé par** | — |

---

## 1. Contexte

L'équipe lit Pilotage (UDR-0049) pour les volumes et Croissance (UDR-0175) pour le parrainage et l'entonnoir, deux écrans, deux périodes, deux définitions de « actif ». Elle veut une seule lecture AARRR, filtrable, qui répond en trente secondes à « où perd-on les élèves et les enseignants ? ». Ce qu'on lit : surtout sur téléphone (390 px), parfois sur ordinateur.

## 2. Décision

- **Un seul écran** `/teams/dashboard` (même adresse que Pilotage ; `/teams/growth` redirige vers lui avec la période). Entrée de navigation « Tableau de bord » à la place de « Pilotage » ; plus de lien Croissance.
- **Tuiles d'abord, détail dessous** : cinq tuiles (une par lettre) = un chiffre, sa variation, une phrase ; l'entonnoir, les cohortes et le tableau par établissement sont dessous, dans l'ordre de lecture du cadre AARRR.
- **Tableaux, pas de bibliothèque de graphiques** (comme UDR-0175) ; cohortes en tableau à fond teinté par pourcentage (cinq paliers fixes, pas de dégradé).
- **Les filtres changent une zone, pas la page** (Turbo Frame), pour garder la position de lecture.
- **Ce qui n'est pas encore mesuré s'écrit** (« mesuré depuis le … »), jamais 0 %.

## 3. Règles d'implémentation

**Structure** (`app/views/teams/dashboards/show.html.erb`, partials `_filters`, `_tiles`, `_funnel`, `_cohorts`, `_schools` dans le même dossier ; les partials et vues de l'ancien Pilotage et de Croissance qui ne servent plus sont supprimés au dernier lot)

1. `<header>` : `h1` « Tableau de bord » (`font-display text-2xl font-medium text-ink`) ; sous-titre `text-sm text-mute` « Chiffres arrêtés au <date heure> » (heure du dernier rollup).
2. `<form id="aarrr_filters" method="get" data-turbo-frame="aarrr_content">` : quatre commandes sur une ligne défilante horizontale (`flex gap-2 overflow-x-auto`), chacune un `<select>` ≥ 48 px de haut, label visible `text-xs text-mute` :
   - Période : 7 j · 30 j (défaut) · 90 j · Année ;
   - Établissement : « Tous » + liste (recherche texte si > 15) ;
   - Classe : « Toutes » ; désactivé tant qu'aucun établissement n'est choisi ;
   - Population : Élèves (défaut) · Enseignants.
   Changement d'un champ : soumission automatique (contrôleur Stimulus `auto-submit`, existant) ; bouton « Appliquer » `sr-only focus:not-sr-only` pour le clavier et sans JavaScript.
3. `<turbo-frame id="aarrr_content" aria-live="polite" aria-busy="false">` contenant tout le reste. Fallback sans JavaScript : la soumission recharge la page, mêmes paramètres d'adresse.
4. **Tuiles** : `<section aria-labelledby="aarrr_tiles_title">` (titre `sr-only`), grille `grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-5`. Chaque tuile = `ui_card` avec `id="tile_<lettre>"` :
   - ligne 1 : étiquette `A · Acquisition`, `A · Activation`, `R · Rétention`, `R · Parrainage`, `R · Revenu` (`text-xs uppercase tracking-wide text-mute`) ;
   - ligne 2 : le chiffre (`font-display text-3xl tabular-nums text-ink`) ;
   - ligne 3 : variation contre la période précédente de même durée « +12 % » / « −3 % » / « — » (`text-xs text-mute`, jamais vert ni rouge : une couleur = un sens) ;
   - ligne 4 : une phrase `text-sm text-mute` qui dit ce que le chiffre compte.
   Contenu : Acquisition = nouveaux inscrits, et sous le chiffre la liste des 3 premières sources (« WhatsApp 41 · École 22 · Direct 9 ») ; Activation = % d'élèves avec 1er exercice terminé sous 7 j (population Enseignants : % d'enseignants activés sous 14 j) avec l'effectif « 34 sur 120 » ; Rétention = % actifs à J7 de la cohorte la plus récente complète ; Parrainage = facteur k (« 0,42 ») ; Revenu = « 120 000 FCFA » (cartes activées dans la période) puis « 18 % des élèves actifs ont une carte ».
   Chaque tuile est un lien d'ancre (`<a href="#funnel">` etc.) pour atteindre son détail.
5. **Entonnoir** `ui_card id="funnel"`, titre « Entonnoir des élèves » : six lignes ordonnées (`<ol>`) : Visites · Inscrits · 1re notion lue · 1er exercice terminé · Revenu S2 (élèves concernés par la carte) · Carte activée. Chaque ligne : libellé, effectif (`tabular-nums`), part de la ligne précédente en `text-xs text-mute`, et une barre `h-2 bg-mist` dont la largeur est portée par un attribut `value` d'élément `<meter>` (pas d'attribut `style`, CSP stricte). Chaque marche est un lien (`<a>`, cible ≥ 48 px) vers `?step=<nom>` qui remplit un `<turbo-frame id="funnel_by_class">` placé sous la liste : tableau Classe · Effectif · Part.
6. **Cohortes** `ui_card id="cohorts"`, titre « Rétention par cohorte » ; sélecteur du pas (3 liens segmentés `aria-current="true"` sur le choisi) : « Chaque jour J1→J30 » · « Chaque semaine S1→S12 » · « Jn au choix » (champ nombre 1–90 affiché seulement pour ce pas). Tableau dans `<div class="overflow-x-auto">`, première colonne collante (`sticky left-0`) : Cohorte (« 10 nov. » ou « Sem. du 10 nov. ») · Inscrits · une colonne par pas. Cellule = pourcentage entier + `text-xs` « 3 / 10 » ; cinq paliers de fond (`bg-mist`, puis quatre teintes de marque, 0–19, 20–39, 40–59, 60–100 %) ; cohorte pas encore arrivée au pas : cellule vide, `aria-label="pas encore mesurable"`. Cadre chargé paresseusement : `<turbo-frame id="cohorts_frame" src="…" loading="lazy">`.
7. **Tableau par établissement** `ui_card id="schools"` : `<table>` triable par actifs 7 j (lien d'en-tête) : Établissement · Inscrits · Activés · Actifs 7 j · k · Revenu (FCFA) ; 25 lignes par page, « Voir plus (n) » (Turbo Frame `schools_more`) ; note `text-xs text-mute` : « Un élève de plusieurs classes compte dans chacune : la somme peut dépasser le total. »

**Tokens**
- Classes du design system existantes (`text-ink`, `text-mute`, `bg-mist`, `border-line`, `text-brand-strong`, `rounded-ln`), aucune couleur littérale, aucun attribut `style`.
- Aucun vert, ambre ni rouge dans cet écran (aucun chiffre n'est une réussite ou une urgence par nature).
- Chiffres `tabular-nums`, pourcentages entiers avec espace insécable avant « % », texte ≥ 12 px.

**Comportement**
- Turbo Frames : `aarrr_content` (filtres), `funnel_by_class`, `cohorts_frame` (paresseux), `schools_more`. Contrôleur Stimulus : `auto-submit` seulement.
- Le lien « actualiser » n'existe pas : le rollup est nocturne ; le jour en cours est lu en direct.
- Aucun nom, numéro ni code de carte affiché.

**États obligatoires**
- **Vide** : aucune donnée sur la période → chaque tuile « — » + « Pas encore de données sur cette période » ; entonnoir et cohortes remplacés par la même phrase.
- **Chargement** : `aria-busy="true"` sur `aarrr_content` et squelette `bg-mist animate-pulse` (désactivé sous `prefers-reduced-motion`) dans les cadres paresseux.
- **Erreur** : cadre en échec → phrase « Ce bloc n'a pas pu être chargé. » + lien « Réessayer » (`<a>`) ; l'écran reste utilisable. Refus d'accès : page introuvable.
- **Succès** : comme décrit. Un événement sans historique affiche « mesuré depuis le <date> » sous son libellé.

**Accessibilité**
- Cibles ≥ 48 × 48 px (champs, liens de marche, liens de pas).
- Tableaux : `<caption class="sr-only">`, `scope="col"`/`"row"` ; cellule de cohorte vide avec `aria-label`.
- `<turbo-frame … aria-live="polite">` annonce le rechargement ; focus visible par défaut ; ordre de tabulation = ordre de lecture (filtres, tuiles, entonnoir, cohortes, établissements).
- Information jamais portée par la couleur seule : chaque cellule porte son pourcentage en texte.

## 4. Conséquences

- UDR-0049 et UDR-0175 sont remplacées pour l'équipe ; leurs partials sont supprimés au dernier lot.
- Toute nouvelle mesure de parcours s'ajoute ici (une tuile, une marche ou une colonne), jamais dans un nouvel écran.
- Interdit : une bibliothèque de graphiques, un attribut `style`, une couleur de réussite/urgence, un chiffre sans effectif.
