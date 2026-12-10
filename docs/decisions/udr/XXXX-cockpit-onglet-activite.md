# UDR-XXXX : Cockpit — onglet « Activité » (aujourd'hui, actifs sur une période, rétention à J+n)
<!-- index
titre: Cockpit, onglet Activité
statut: Accepté
adr-lie: XXXX (agrégat d'activité quotidienne)
problematique: l'équipe ne voit ni le jour en cours, ni DAU/WAU/MAU, ni une période choisie, ni la rétention à J+n
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-10 |
| **Chantier** | `docs/chantiers/cockpit-activite` |
| **ADR lié** | ADR-XXXX-agregat-d-activite-quotidienne, ADR-0151, ADR-0051 |
| **Remplace** | — (amende UDR-0201 : un onglet de plus, une exception à « la semaine est l'unité ») |
| **Remplacé par** | — |

---

## 1. Contexte

Le Cockpit (UDR-0201) raisonne en semaines closes pour la réunion du lundi. Dans la journée, l'équipe veut savoir si une action du matin (annonce, tournée, campagne) fait bouger l'usage, et suivre DAU, WAU et MAU sur une période qu'elle choisit, plus le retour des inscrits à J+n. Aujourd'hui elle ne peut que lire la base.

## 2. Décision

- **Un onglet « Activité »**, adresse `/teams/dashboard/activity`, entré dans `_tabs` juste après « Cockpit » (le jour avant la semaine). Il ne porte pas `week` (comme « Support et santé ») et `_tabs` ne lui en passe pas.
- **Exception assumée à UDR-0201 §2 « la semaine est l'unité »** : cet onglet raisonne en jours (aujourd'hui, périodes glissantes, plage libre). Les autres onglets ne changent pas.
- **Trois blocs dans cet ordre** : Aujourd'hui · Actifs sur la période · Rétention à J+n. Un formulaire GET unique porte les filtres (période, rôle, établissement) ; le bloc rétention a son propre formulaire GET (population, cohorte) qui recopie les filtres de la page en champs cachés.
- **Pages complètes**, aucune requête JavaScript, aucun rafraîchissement automatique : l'adresse se partage, se recharge à la main.
- **SVG rendu par le serveur** (ADR-0051), aucune bibliothèque.

## 3. Règles d'implémentation

**Fichiers**
- Vue : `app/views/teams/cockpit/activities/show.html.erb` ; partials du dossier `app/views/teams/cockpit/activities/` : `_today`, `_filters`, `_period`, `_curve`, `_retention`.
- Helpers : `app/helpers/teams/cockpit/activity_helper.rb` (libellés de période, points des courbes, aria-label des courbes, variation horaire).
- Réutiliser : `teams/cockpit/_tabs` (entrée `activity:`), `teams/cockpit/_delta` n'est pas réutilisé (il dit « vs S-1 ») : la variation se dit par `activity_delta(current, previous)` → « ↑ +12 % », « ↓ −3 % », « — ».
- Clés I18n : `fr.teams.cockpit.activities.show.*` et `fr.teams.cockpit.tabs.activity: "Activité"`.

**Structure** (de haut en bas, `content_for :nav_key, "dashboard"`, `page_title "Activité · Cockpit"`)

1. `<header class="mb-5">` : `h1` « Activité » (`font-display text-2xl font-medium text-ink`) ; sous-titre `text-sm text-mute` : « Aujourd'hui, <jour> à <HH:MM> · Chiffres arrêtés au <date heure du dernier cumul> » ; sans cumul : « Aujourd'hui, <jour> à <HH:MM> · Pas encore de cumul ».
2. `render "teams/cockpit/tabs", current: :activity`.
3. **Filtres** (`_filters`) : `<form method="get" action="/teams/dashboard/activity" data-controller="search">`, sur une ligne `flex flex-wrap items-end gap-2` :
   - `select name="period"` (id `activity_period`, label « Période ») : Aujourd'hui (`today`) · Hier (`yesterday`) · 7 jours (`7d`) · 30 jours (`30d`) · 90 jours (`90d`) · Plage libre (`custom`) ;
   - deux `input type="date"` `name="from"` et `name="to"` (labels « Du » et « Au »), `min` = premier jour agrégé, `max` = aujourd'hui, toujours rendus (sans JS) ; ils ne valent que si `period=custom` ;
   - `select name="role"` (« Rôle ») : Tous (`all`) · Élèves (`student`) · Enseignants (`teacher`) · Directions (`school_admin`) ;
   - `select name="school"` (« Établissement ») : « Tous les établissements » (valeur vide), puis les établissements ayant eu un actif sur 90 jours, triés par nom, valeur = identifiant public ;
   - `population`, `cohort_from`, `cohort_to` recopiés en champs cachés s'ils sont dans l'adresse ;
   - bouton `type="submit"` « Appliquer » (`min-h-tap rounded-ln bg-ink px-5 text-sm font-medium text-white`, `data-search-target="button"`) ; chaque `select` porte `data-action="change->search#submit"` (contrôleur existant) ; les dates ne s'appliquent qu'au bouton.
   - Champs : `ComponentsHelper::FIELD_INPUT`, `FIELD_SHAPES[:select]` / `[:input]`, `FIELD_STATES[:valid]`, icône `chevron-down` comme l'onglet Rétention.
4. **Bloc « Aujourd'hui »** (`_today`) : `<section aria-labelledby="activity-today">`, `h2#activity-today` « Aujourd'hui » (`text-base font-medium text-ink`) puis une grille `grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5` de tuiles `ui_card` (`rounded-card border border-line bg-white p-4`). Tuiles, dans cet ordre : Élèves actifs · Enseignants actifs · Directions actives · Inscriptions · Exercices terminés. Rôle filtré : seules la tuile du rôle, Inscriptions (rôle élève ou enseignant seulement) et Exercices terminés (rôle élève seulement) restent. Chaque tuile :
   - libellé `text-xs text-mute` ;
   - valeur `font-display text-3xl tabular-nums text-ink` (nombre avec espace insécable comme séparateur, `cockpit_number`) ;
   - deux lignes `text-xs text-mute tabular-nums` : « Hier à 14 h : 312 · ↑ +8 % » et « J-7 à 14 h : 290 · ↑ +16 % » ; jour non agrégé : « Hier à 14 h : — » sans variation.
5. **Bloc « Actifs sur la période »** (`_period`) : `<section aria-labelledby="activity-period">`, `h2` « Actifs · <libellé de période> » (« Actifs · 30 derniers jours », « Actifs · du 1 déc. au 9 déc. ») ; si la période a été bornée au premier jour agrégé : `p.text-xs.text-mute` « Mesuré depuis le <date> ». Puis :
   - grille `grid grid-cols-2 gap-3 sm:grid-cols-4` de quatre tuiles : « DAU moyen », « WAU au <date> », « MAU au <date> », « DAU / MAU » (en %, une décimale, « 18,4 % ») ; chaque tuile a une phrase `text-xs text-mute` de définition (« actifs par jour, en moyenne », « actifs sur 7 jours glissants », « actifs sur 30 jours glissants », « part des actifs du mois qui viennent chaque jour ») ;
   - la courbe (`_curve`) dans une carte : SVG `viewBox="0 0 640 220"`, `class="mt-3 h-auto w-full"`, `preserveAspectRatio="none"` ; grille horizontale `stroke-line` à 4 paliers, valeurs à gauche `fill-mute text-2xs` ; trois `polyline fill="none"` : MAU `stroke-ink stroke-[2]` pointillé (`stroke-dasharray="2 4"`), WAU `stroke-mute stroke-[2]` tirets (`stroke-dasharray="6 4"`), DAU `stroke-brand stroke-[3]` plein ; un jour non agrégé coupe la ligne (deux `polyline`) ; aujourd'hui, s'il est dans la période, est un `circle r="4" class="fill-white stroke-brand"` sur la série DAU seulement ; libellés de dates (premier, milieu, dernier jour) sous l'axe ; légende HTML en dessous (`flex gap-4 text-xs text-mute`) : « — DAU », « - - WAU », « ··· MAU » (le motif du trait en texte, pas la couleur seule) ;
   - période d'un jour (Aujourd'hui, Hier) : pas de courbe, les tuiles seulement ;
   - sous la courbe, `<details>` « Voir les chiffres » (`text-sm text-ink`, résumé `min-h-tap`) contenant un tableau jour · DAU · WAU · MAU (`overflow-x-auto`, `<caption class="sr-only">`, `<th scope="col">`), le jour le plus récent en premier, 31 lignes puis « Voir plus (n) » (lien GET qui ajoute `all_days=1`).
6. **Bloc « Rétention à J+n »** (`_retention`) : `<section aria-labelledby="activity-retention">`, `h2` « Rétention à J+n » ; bascule Élèves / Enseignants (liens, `aria-current="true"`, mêmes classes que l'onglet Rétention : `bg-ink text-white` actif, `bg-mist text-ink` sinon) ; formulaire GET cohorte : `input type="date"` `cohort_from`, `cohort_to` (labels « Inscrits du », « au »), filtres de la page en champs cachés, bouton « Afficher » ; puis :
   - phrase `text-sm text-mute` : « 214 inscrits du 3 nov. au 9 nov. » ;
   - une ligne de cinq cellules (`grid grid-cols-5 gap-2 text-center`) J1 · J2 · J7 · J14 · J30 : libellé `text-xs text-mute`, valeur `font-display text-2xl tabular-nums text-ink` (« 42 % », arrondi à l'unité) ou « — » `text-mute` si non atteint ;
   - courbe SVG `viewBox="0 0 640 220"`, axe 0–100 % (paliers 0, 25, 50, 75, 100, réutiliser `retention_gridlines` et `curve_x`), `polyline stroke-brand` de J0 (100 %) aux jours atteints ≤ 30, libellés J0, J1, J7, J14, J30 ;
   - phrase de définition `text-xs text-mute` : élèves « Actif : au moins une lecture ou une réponse ce jour-là. », enseignants « Actif : devoir donné, suivi consulté ou relance envoyée ce jour-là. ».
7. Pied : `p.mt-6.text-sm.text-mute` « Décision permise : juger le jour même l'effet d'une action (annonce, tournée, campagne) et comparer deux périodes ; la décision de la semaine reste dans l'onglet Cockpit. »

**Tokens** : classes du design system seulement (`text-ink`, `text-mute`, `bg-white`, `bg-mist`, `border-line`, `stroke-brand`, `fill-brand`, `stroke-mute`, `stroke-ink`, `rounded-card`, `rounded-ln`, `min-h-tap`) ; aucune valeur en dur, aucun attribut `style`. Hausse et baisse : signe et flèche en texte.

**Comportement**
- `GET /teams/dashboard/activity` ; paramètres `period`, `from`, `to`, `role`, `school`, `population`, `cohort_from`, `cohort_to`, `all_days`. Toute valeur hors liste, tableau ou hash retombe sur le défaut (PRD §3). Aucun Turbo Frame, aucun Turbo Stream.
- Les liens de la bascule Élèves / Enseignants gardent tous les autres paramètres.

**États obligatoires**
- **Vide** : bloc Aujourd'hui : « 0 » (un zéro mesuré). Bloc Actifs sans aucune ligne agrégée sur la période : `render "teams/cockpit/empty"` à la place des tuiles et de la courbe. Rétention sans inscrit : « Aucun inscrit sur cette période » `text-sm text-mute`, pas de courbe ni de cellules.
- **Chargement** : sans objet (rendu serveur).
- **Erreur** : un bloc dont la lecture échoue rend `teams/dashboards/_frame_error` à la place de son contenu, sous son `h2` ; les autres blocs s'affichent ; statut 500.
- **Succès** : comme décrit.
- **Retard du cumul** : le sous-titre de l'en-tête dit « Chiffres arrêtés au … » ; les jours non agrégés manquent dans la courbe.
- **Hors équipe** : 404.

**Accessibilité**
- Chaque SVG : `role="img"` et `aria-label` qui dit la série en clair (« DAU sur 30 jours, de 1 210 à 1 480 ; WAU de … ; MAU de … » ; rétention : « Rétention des élèves inscrits du 3 au 9 nov. : J1 42 %, J7 18 %, J30 9 % »).
- Chaque tableau : `<caption class="sr-only">` et `<th scope>`.
- Chaque champ a son `<label for>` ; cibles ≥ 48 px (`min-h-tap`) ; focus visible (`focus-visible:outline-2 focus-visible:outline-brand`).
- À 390 px : filtres en colonne (chaque champ `w-full sm:w-auto`), tuiles sur deux colonnes, cellules de rétention sur une ligne de cinq (police `text-xl` sous `sm`), aucune barre de défilement horizontale de page.

## 4. Conséquences

- UDR-0201 : la barre d'onglets compte un onglet de plus ; l'ordre devient Cockpit · Activité · Rétention · Entonnoirs · Établissements · Fonctionnalités · Contenus · Support et santé (plus tout onglet ajouté par un chantier parallèle, à sa place).
- L'onglet Activité est le seul du Cockpit à raisonner en jours ; il n'introduit pas de sélecteur de jour dans les autres onglets.
- Un chiffre de l'onglet sans décision permise n'y entre pas (UDR-0201 §4).
