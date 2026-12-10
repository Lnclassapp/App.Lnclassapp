# UDR-0201 : Cockpit de l'équipe — une semaine, une North Star, six onglets
<!-- index
titre: Cockpit de l'équipe
statut: Accepté
adr-lie: [0154](../adr/0154-evenements-d-usage-v2.md)
problematique: le tableau AARRR dit combien, pas si l'on grandit cette semaine ni par quel levier
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-09 |
| **Chantier** | `docs/chantiers/pilotage-produit` |
| **ADR lié** | ADR-XXXX (événements d'usage v2), ADR-0151, ADR-0051 |
| **Remplace** | UDR-0192 pour la mise en page de `/teams/dashboard` (son journal, ses règles « — » et « mesuré depuis » restent) |
| **Remplacé par** | — |

---

## 1. Contexte

Le tableau AARRR (UDR-0192) lit des périodes glissantes (7, 30, 90 jours) et des cumuls. L'équipe se réunit le lundi et veut savoir en trente secondes, sur téléphone : le produit a-t-il grandi la semaine dernière, contre quel objectif, par quel levier, et où regarder ensuite. Maquettes de référence : `docs/chantiers/pilotage-produit/maquettes/equipe-cockpit.html`, `equipe-retention.html`, `equipe-entonnoir.html`, `equipe-etablissements.html`.

## 2. Décision

- **Une adresse, six onglets en vague 2** : Cockpit (`/teams/dashboard`, adresse gelée), Rétention, Entonnoirs, Établissements, Fonctionnalités (`/features`), Contenus (`/contents`). Le Lot 0 de la vague 2 ouvre les deux derniers avec « Pas encore de données sur cette semaine » (le temps que les lots F et G les remplissent, dans la même vague, sans train entre les deux). Support et santé n'apparaissent qu'avec leur lot (vague 4) : jamais d'onglet vide en production. **Amendement du 2026-12-10 (vague 4, Lot L2)** : le septième onglet « Support et santé » (`/teams/dashboard/health`) entre en dernier dans `_tabs`, avec son écran (voir § « Support et santé »).
- **La semaine scolaire est l'unité** : lundi 0 h – dimanche 24 h, heure d'Abidjan. Par défaut la **dernière semaine close** ; une semaine de vacances est grisée et libellée « vacances ».
- **North Star en tête** (élèves apprenants de la semaine), sa croissance contre S-1 et son objectif ; puis 4 leviers ; puis « Ce qui a bougé » qui renvoie vers l'onglet qui l'explique.
- **SVG rendu par le serveur**, aucune bibliothèque de graphiques (ADR-0051) ; tableaux défilants horizontalement à 390 px.
- **« — » pour l'absence de données**, jamais 0 % ; « mesuré depuis le … » quand un fait est plus jeune que la période.

## 3. Règles d'implémentation

**Filtres** : `_tabs` ne reporte que `week` (les filtres sont propres à un onglet ; la population de Fonctionnalités passe par `_week_picker`, pas par `_tabs`) ; `_week_picker` reçoit `extra:` (hash rendu en champs cachés) : la Rétention y passe `population` et `split`. Établissements : « Voir plus » liste 200 lignes au plus et le dit à l'écran.

**Structure commune** (`app/views/teams/cockpit/` pour les partials partagés : `_tabs`, `_week_picker`, `_bars`, `_delta`)

1. `<header>` : `h1` du nom de l'onglet (`font-display text-2xl font-medium text-ink`) ; sous-titre `text-sm text-mute` « Semaine du 30 nov. au 6 déc. · Chiffres arrêtés le <date heure> ».
2. Barre d'onglets `teams/cockpit/_tabs` (composant `components/_tabs`, liens `<a>`, `aria-current="page"` sur l'onglet ouvert), défilante horizontalement (`flex gap-2 overflow-x-auto`), cible ≥ 48 px. Ordre : Cockpit · Rétention · Entonnoirs · Établissements · Fonctionnalités · Contenus (six onglets, la barre défile à 390 px).
3. Sélecteur de semaine `teams/cockpit/_week_picker` : formulaire GET, `<select name="week">` des 12 dernières semaines closes (valeur = date ISO du lundi), libellé « Semaine du 30 nov. », suffixe « · vacances » si c'en est une ; s'applique seul (`requestSubmit` au `change`, contrôleur Stimulus existant d'auto-soumission s'il existe, sinon bouton visible sans JS). Paramètre inconnu ou semaine non close → dernière semaine close.
4. Contenu en cartes blanches (`ui_card`), une par ligne à 390 px, grille `sm:grid-cols-2` au-delà pour les leviers.
5. Pied de chaque onglet : une phrase `text-sm text-mute` « Décision permise : … » (texte de la maquette).

**Cockpit** (`/teams/dashboard`)
- Carte North Star : libellé « North Star · élèves apprenants de la semaine », valeur `font-display text-4xl tabular-nums`, `_delta` (« +6,2 % vs S-1 »), objectif (« objectif 2 450 · manque 32 », ou « objectif après 4 semaines de mesure »), puis `_bars` des 12 dernières semaines (semaine choisie en `fill-brand`, autres `fill-mist`, vacances `fill-line` avec libellé « vac. » en texte HTML sous la barre ; le SVG s'étire sur toute la largeur de la carte, `preserveAspectRatio="none"`) et la phrase « Croissance moyenne sur 8 semaines : +5,4 %/semaine (repère YC : 5 à 7 %) », semaines de vacances exclues.
- « Les 4 leviers » : Élèves activés · Rétention S+1 · Enseignants actifs · Classes actives ; chacun valeur, `_delta`, une phrase de définition `text-xs text-mute` ; la carte est un lien vers l'onglet qui l'explique (Entonnoirs, Rétention, Rétention population Enseignants, Établissements).
- « Ce qui a bougé » : au plus 3 lignes, flèche ↑ / ↓ en texte (pas de couleur seule), une phrase, lien « Voir » ; masqué si aucune ligne (jamais de section vide).
- « Acquisition » : inscrits de la semaine par source, 3 premières lignes puis « Voir plus (n) ». « Revenu » : « Bêta : vente fermée » et cartes activées.

**Rétention** (`/teams/dashboard/retention`) : bascule Élèves / Enseignants (liens, `aria-current`), découpe Tous · Niveau · Source · Établissement (`<select>`) ; courbe SVG de la dernière cohorte complète, axes 0–100 % ; tableau cohortes × S+1…S+6 (6 pas, pas 8 : avec 8 cohortes et la semaine choisie pour borne, S+7 et S+8 ne seraient atteints que par une ou deux cohortes ; « cohorte complète » = S+6 atteint), fond teinté en cinq paliers fixes (classes `bg-brand/10` à `bg-brand/90`, texte blanc au-delà de 55 %), cellule non atteinte vide, semaine de vacances « vac. » en `text-mute`.

**Entonnoirs** (`/teams/dashboard/funnel`) : bascule Enseignants (défaut) / Élèves ; marches empilées, chacune barre horizontale proportionnelle (`<div>` de largeur par classe utilitaire de paliers de 5 %, pas d'attribut `style`), nombre, % du total, % de l'étape précédente, médiane en jours ; « Où ils décrochent le plus » (2 lignes) ; tableau « Par canal d'arrivée ».

**Établissements** (`/teams/dashboard/school_health`) : filtres Tous · En baisse ; trois compteurs (En croissance · Stables · À risque) ; tableau trié par risque : établissement, DRENA, élèves apprenants, tendance 4 semaines, enseignants actifs / rattachés, classes actives / total, « Prochain geste » (lien vers la fiche CRM de l'établissement) ; 10 lignes puis « Voir plus (n) ».

**Support et santé** (`/teams/dashboard/health`, ADR-0155) : fenêtre glissante de 7 jours (pas de sélecteur de semaine, `_tabs` ne lui porte pas `week`), sous-titre « 7 derniers jours · temps serveur, hors réseau · mesure en place depuis le 4 déc. » ; cinq tuiles (écrans sous 1,5 s au p95 : part des écrans classés ; erreurs serveur : % des requêtes ; tâches en échec, avec le lien `/teams/jobs` ; push délivrés ; cumul nocturne : « OK », « Retard de N jours » ou « Dernière exécution en échec ») ; « Écrans les plus lents (p95) » (cinq lignes, 50 requêtes GET au moins, la ligne dit son p95, sa part sous 1,5 s et ses requêtes, un écran au-dessus de 1,5 s porte le badge « À optimiser », un mot, jamais la couleur seule) ; « À traiter » (tâches en échec par classe, cumul nocturne en retard) ; pied « Décision permise ». Vocabulaire : « fiche de cours », jamais « leçon ». États : sans mesure sur 7 jours, une carte « Pas encore de mesure » avec « mesure en place depuis le … » et « — » dans les tuiles qui lisent les mesures ; erreur : `teams/dashboards/_frame_error` (500) ; hors équipe : 404. Aucune donnée personnelle : des routes nommées, des classes de job, des comptes.

**Tokens** : couleurs du design system seulement (`text-ink`, `text-mute`, `bg-white`, `bg-mist`, `fill-brand`…), aucune valeur en dur, aucun attribut `style`. Hausse et baisse ne se disent jamais par la seule couleur : signe et flèche en texte.

**Comportement** : pages complètes (liens et formulaires GET), adresse partageable, aucune requête JavaScript. Chaque onglet lit les agrégats (quotidien, hebdomadaire) ; aucun onglet ne lit le journal brut au-delà du jour en cours.

**États obligatoires**
- Vide : « — » et « Pas encore de données sur cette semaine » dans la carte concernée.
- Chargement : sans objet (rendu serveur).
- Erreur : la carte en échec affiche le partial d'erreur existant (`teams/dashboards/_frame_error`), les autres s'affichent.
- Retard du cumul : « Chiffres arrêtés au <date heure> » dans l'en-tête.

**Accessibilité** : chaque SVG a `role="img"` et un `aria-label` qui dit la série en clair (« 12 semaines, de 1 980 à 2 418 ») ; chaque tableau a `<caption class="sr-only">` et `<th scope>` ; cibles ≥ 48×48 px ; focus visible.

## 4. Conséquences

- Les tuiles AARRR, les cohortes et le tableau des établissements de l'UDR-0192 quittent `/teams/dashboard` ; leurs partials orphelins sont supprimés au Lot 0 de la vague 2.
- Un nouvel onglet n'entre dans `_tabs` qu'avec son écran ; un écran du Cockpit ne s'ouvre qu'à l'équipe (404 pour tout autre rôle, UDR-0192).
- Toute nouvelle carte du Cockpit dit sa décision permise ; un chiffre sans décision n'y entre pas.
