# Plan d'exécution — Pilotage produit (figé pour la vague 1 le 2026-12-09)

> Figé avec le PRD par l'orchestrateur de la vague 1. Fiches de la vague 1 : § « Vague 1 — fiches ». Le volume dépasse une session (40 commits) : **4 vagues**, chacune un chantier ou une session d'orchestration, un lot vertical par écran ou par rôle. Portes de sortie : celles de [`feature.md`](../../workflows/feature.md), plus : chaque lot montre son écran sur le jeu standard **avec le journal rejoué** (captures 390 px et ordinateur).

## Graphe

```
Vague 1 (équipe : savoir si l'on grandit)
  Lot 0 — socle : noms d'événements P1 + contrainte CHECK, use case RecordView, routes « enregistrer puis rediriger »,
          semaine scolaire et calendrier des vacances (référentiel), active_day enseignant, onglets du Cockpit (routes, nav),
          reprise du journal dans le jeu standard, ADR « événements d'usage v2 », UDR « cockpit »
    ├─► Lot A — Cockpit de la semaine
    ├─► Lot B — Rétention par cohorte (élèves, enseignants)
    ├─► Lot C — Entonnoir enseignant → classe → élèves → 1er exercice
    ├─► Lot D — Santé des établissements (lien CRM)
    └─► Lot E — Écriture des événements P1 dans les use cases enseignant et direction

Vague 2 (équipe : où investir)
  Lot 0 — événements P2 (adultes ; élèves selon la décision bloquante), agrégats par fonctionnalité
    ├─► Lot F — Usage des fonctionnalités
    ├─► Lot G — Contenus
    └─► Lot H — Accueil de l'équipe (« À traiter », pouls, recherche globale)

Vague 3 (utilisateurs : une action par accueil) — une UDR par rôle d'abord
    ├─► Lot I — Accueil enseignant (« À faire aujourd'hui », liste de démarrage)
    ├─► Lot J — Accueil élève (« Ton prochain exercice », « Ma classe » sans cul-de-sac)
    └─► Lot K — Accueil direction (adoption des enseignants)

Vague 4 (fiabilité)
  ADR « mesure de santé technique »
    └─► Lot L — Support et santé
```

## Décisions ouvertes

Toutes dans `journal.md` § À trancher. Plus aucune bloquante : le porteur a tranché le 2026-12-09 (comportement des élèves suivi pour tous).

## Vérification de collision

Fichiers partagés de la vague 1 (routes équipe, navigation, définitions d'événements, migration, locales) : tous au Lot 0. Les lots A à D écrivent chacun leur query, leur contrôleur d'onglet et leurs vues ; le Lot E ne touche que des use cases existants (enseignant, direction) et leurs tests.

## Lots avancés à la demande du porteur (2026-12-09)

Lancés en parallèle, une branche et une PR chacun, sans fichier partagé entre eux (sauf X2 et E1 : aucun recouvrement prévu, X2 ne touche ni routes ni use case).

### Lot X1 — Markdown brut dans « Erreur fréquente » (bugfix)
- **Constat** : `**informe**` s'affiche tel quel dans la remédiation du suivi d'un devoir (enseignant).
- **Attendu** : le gras et l'italique sont rendus, sans HTML injectable ; même rendu que la fiche de révision (helper de texte de fiche existant). Vérifier les autres textes de question rendus bruts sur le même écran.
- **Preuve** : un test rouge puis vert sur la vue (pas de `**` dans la page, `<strong>` présent) ; captures 390 et 1440 px.

### Lot X2 — « Ma classe » sans rien à faire (retouche, UDR-0173 règle 2)
- **Constat** : l'élève sans devoir, sans notion à revoir, sans cours ni exercice traité lit « Rien à faire pour l'instant » : cul-de-sac.
- **Attendu** : une carte blanche « Entraîne-toi seul » avec un seul bouton vers l'entraînement ou les cours de son niveau (lien existant, pas de nouveau use case), puis la phrase qui dit que les devoirs de ses enseignants apparaîtront ici. Style Wave (skill `ecrans-wave`).
- **Preuve** : test de vue de l'état vide ; captures 390 et 1440 px.

### Lot X3 — Fiche de révision lente (optimize)
- **Constat** : 3,3 s mesurées depuis le conteneur à l'ouverture de la fiche de révision de l'élève (`/courses/:slug/fiche` → fiche de la leçon, `/student/fiches`), contre 1 s pour les autres écrans.
- **Attendu** : mesure avant/après sur le jeu standard (temps serveur, nombre de requêtes SQL), cause trouvée et corrigée, cible < 1 s serveur ; comportement identique.
- **Preuve** : chiffres avant/après dans la PR ; tests existants verts ; test de nombre de requêtes si un N+1 est corrigé.

### Lot E1 — Événements P1 (ADR-XXXX-evenements-d-usage-v2)
- `followup_viewed`, `reminder_sent`, `class_link_shared`, `school_joined`, `exercise_abandoned` : déclencheurs, clés et propriétés de l'ADR §4.1 ; migration du CHECK ; use case `Analytics::RecordView` ; route « enregistrer puis rediriger » pour la relance et le partage WhatsApp ; copie du lien par l'entrée navigateur existante.
- `active_day` inchangé. `onboarding_step` non créé.
- **Preuve** : tests de l'ADR §7 ; aucun JavaScript de mesure ajouté hors de l'entrée navigateur existante.

### Lot E2 — Suites de la revue sécurité de #822 (feature, Develop e9ad006f)
- `followup_viewed` : clé `view:` + SHA-256 de « acteur:objet:id:jour » (plus d'identifiant public dans la clé, unicité par jour intacte) ; `class_link_shared` copie : `kind: school` réservé à la direction ; `reminder_sent` : `rate_limit` de 10 par minute et par enseignant (429).
- **Preuve** : trois tests rouges puis verts (clé sans `public_id`, refus du genre `school` pour l'enseignant, 11e relance refusée sans écriture).

### Lot E3 — Numéro du devoir dans `followup_viewed` (feature)
- Décision du porteur (2026-12-09) : l'équipe doit savoir quel devoir a été consulté. `Analytics::RecordView` écrit `assignment_id` (identifiant interne, même forme que `reminder_sent`, pour croiser les deux) quand `object` = assignment ; ajouté à la liste fermée de `followup_viewed`. Fiche d'élève inchangée : aucun identifiant d'élève en propriété, clé toujours hachée.
- **Preuve** : propriété présente pour un devoir, absente pour une fiche d'élève (test du use case et du contrôleur).

### Lot E4 — Canal QR de `class_link_shared` (feature)
- Décision du porteur (2026-12-09) : compter l'usage du QR du lien de classe. Le QR est déjà dans la page (fenêtre `#classroom-qr`), aucune requête serveur ne l'affiche : geste compté = l'ouverture de la fenêtre (`modal:opened`), signalée par `share-event#qr` à l'entrée navigateur existante, `channel: "qr"`. `RecordBrowserEvent` accepte `channel` (copy par défaut, qr), mêmes règles d'acteur et de genre que la copie ; clé `share:<user>:<kind>:qr:<jour>`. Propriétés inchangées. L'affiche (`poster`) n'est pas dans ce lot.
- **Preuve** : tests rouges puis verts (use case, contrôleur, Stimulus, vue : l'écoute est sur la seule fenêtre du QR).

## Vague 1 — fiches (figées le 2026-12-09)

Ordre : **Lot 0** seul, fusionné, puis **A, B, C, D** en parallèle (un worktree, une branche, une PR chacun, depuis `Develop` après la fusion du Lot 0). Critères : `prd.md` §4. Mise en page : UDR-XXXX-cockpit-de-l-equipe (consigne exécutable) et maquettes `maquettes/equipe-*.html`. Captures 390 et 1440 px de chaque écran touché, jeu standard rejoué, dans `/tmp/claude-0/s/302228728137/scratchpad/captures/<lot>-<écran>-<largeur>.png` (jamais commitées).

### Lot 0 — socle restant (branche `feature/pilotage-socle`)

Déjà fait par E1–E4 : noms P1, CHECK, `RecordView`, routes de redirection, ADR v2. Ce lot porte aussi le figement du PRD, l'UDR « cockpit » et l'amendement de l'ADR v2 §4.3.5, déjà écrits dans l'arbre de travail : ils entrent dans son commit.

1. **Règles du Cockpit (domaine, Ruby pur)** : `Entities::Analytics::SchoolWeek` (valeur : lundi d'Abidjan ; `.containing(date)`, `.last_closed(today)`, `#previous`, `#days`, `#label`) ; `Entities::Analytics::CockpitRules` : `TEACHER_ACTIVITY = %w[active_day followup_viewed reminder_sent]` (enseignant), `LEARNER_EVENT = "exercise_completed"`, `ACTIVE_CLASS_MIN_LEARNERS = 5`, `WEEKLY_GROWTH_GOAL = 0.05`, `BASELINE_WEEKS = 4`, `TEACHER_ACTIVITY_SINCE = Date.new(2026, 12, 9)` ; `Entities::Analytics::HolidayCalendar` (périodes ; `#holiday_week?(week)` vrai si au moins 3 jours du lundi au vendredi sont en vacances).
2. **Vacances (référentiel, saisies par le porteur)** : migration `school_holidays` (`starts_on`, `ends_on`, `label` 60, CHECK `ends_on >= starts_on`), entité, port `Ports::School::SchoolHolidayRepository` (gelé : `all`, `between(from, to)`, `add`, `remove(id)`), repository, use cases `School::AddSchoolHoliday` / `School::RemoveSchoolHoliday` avec policy (mêmes droits que les autres écritures du référentiel ; équipe seule, 404 sinon), section « Vacances scolaires » dans `/teams/referential` (liste, formulaire début, fin, libellé, suppression). Jeu standard : deux périodes fictives (une passée, Noël 2026).
3. **Agrégat hebdomadaire** : table `analytics_weekly_actives` (`week_start` date, `user_id`, `role` student|teacher, `school_id`, `classroom_id` nullables ; unique `(week_start, role, user_id, school_id, classroom_id)` nulls non distincts ; index `(week_start, role)`, `(role, user_id)`). Une ligne = un utilisateur actif cette semaine (élève : ≥ 1 `exercise_completed` ; enseignant : un événement de `TEACHER_ACTIVITY`). Calcul dans `Queries::Analytics::RollupWeeklyActives` (supprime puis réécrit les semaines demandées, en une transaction), appelé par `RollupDailyCountsJob` pour la semaine courante et la précédente ; tâche `analytics:rollup_weekly[from]` pour tout l'historique. Port de lecture **gelé** pour A–D : `Ports::Analytics::WeeklyActivesReadPort` (`learners(week:, school_id: nil)`, `teachers(week:, school_id: nil)`, `series(role:, weeks:)` → `{week_start => n}`, `rolled_up_at`) et son repository.
4. **Suppression de compte** : vérifier que la suppression d'un compte efface ses lignes de `analytics_events` (ADR v2 §5) et de `analytics_weekly_actives` ; test ; corriger si absent.
5. **Onglets** : routes `get "teams/dashboard/retention"` → `teams/cockpit/retentions#show`, `teams/dashboard/funnel` → `teams/cockpit/funnels#show`, `teams/dashboard/school_health` → `teams/cockpit/school_healths#show` ; `Teams::Cockpit::BaseController` (équipe seule, 404 sinon ; `@week` depuis `params[:week]`, inconnu → dernière semaine close ; `@holidays`) ; trois contrôleurs et vues minimales (en-tête, `_tabs`, `_week_picker`, « Pas encore de données sur cette semaine ») ; partials partagés `app/views/teams/cockpit/_tabs`, `_week_picker`, `_bars` (SVG de n semaines, vacances marquées), `_delta` ; `Teams::CockpitHelper` (`cockpit_number`, `cockpit_delta` : « +10,0 % vs S-1 » ou « — », `cockpit_week_label`) ; locales partagées `config/locales/teams/cockpit/shared.fr.yml` et un fichier vide par onglet (`retention.fr.yml`, `funnel.fr.yml`, `school_health.fr.yml`, `cockpit.fr.yml`) que chaque lot remplira ; entrée de navigation « Tableau de bord » renommée « Cockpit » (même clé `dashboard`).
6. **Jeu standard** : `bin/jeu-standard` rejoue `analytics:backfill`, le cumul quotidien, puis `analytics:rollup_weekly` sur l'historique, et écrit des `followup_viewed` / `reminder_sent` / `class_link_shared` fictifs (déterministes) pour ses enseignants sur 12 semaines, pour que chaque onglet ait des chiffres.
- **Preuve** : tests du domaine (bornes de semaine dimanche 23 h 59, vacances 3 jours sur 5), de l'agrégat (élève compté une fois, enseignant via relance seule), de la policy et du contrôleur des vacances (refus fin < début, 404 enseignant), des 3 routes (404 direction), de la suppression de compte ; captures du référentiel et d'un onglet vide.

### Lot A — Cockpit de la semaine (branche `feature/cockpit-semaine`)
- **Fichiers** : `Teams::DashboardsController#show` et `app/views/teams/dashboards/show.html.erb` (réécrits), `app/views/teams/cockpit/cockpit/*` (nouveaux partials), `Queries::Analytics::CockpitQuery` + port `Ports::Analytics::CockpitReadPort` + repository, `Entities::Analytics::WeeklyGoal`, `config/locales/teams/cockpit/cockpit.fr.yml`, tests associés. Ne supprime aucun ancien partial ni route (Lot 0 de la vague 2).
- **Contenu** : maquette `equipe-cockpit.html`, UDR § Cockpit. North Star (`WeeklyActivesReadPort#learners`), delta vs dernière semaine hors vacances, objectif (`WeeklyGoal` : après 4 semaines mesurées, `ceil(S-1 × 1,05)`), barres 12 semaines, croissance moyenne 8 semaines hors vacances ; leviers : élèves activés (inscrits de la semaine dont 1er exercice sous 7 jours, `analytics_student_facts`), rétention S+1 (cohorte S-1), enseignants actifs, classes actives (classes avec ≥ 5 élèves apprenants) ; « Ce qui a bougé » = leviers dont la variation dépasse ±10 %, triés par ampleur, 3 au plus ; Acquisition (inscrits par source, `signup_completed`), Revenu (cartes activées). Le bouton « Fiches » existant reste en pied.
- **Preuve** : critères North Star, croissance, semaine vide, objectif, vacances (§4) ; test de nombre de requêtes (≤ 12) ; captures.

### Lot B — Rétention par cohorte (branche `feature/cockpit-retention`)
- **Fichiers** : `Teams::Cockpit::RetentionsController`, `app/views/teams/cockpit/retentions/*`, `Queries::Analytics::WeeklyRetentionQuery` + port `Ports::Analytics::RetentionReadPort` + repository, `config/locales/teams/cockpit/retention.fr.yml`, tests.
- **Contenu** : maquette `equipe-retention.html`. Cohortes hebdomadaires d'inscription (8 dernières), population élèves (inscription `analytics_student_facts.signed_up_on`) ou enseignants (semaine d'inscription de l'enseignant), actif = ligne dans `analytics_weekly_actives` ; découpe niveau, source, établissement ; cellule non atteinte vide ; vacances « vac. » ; courbe de la dernière cohorte complète ; pour Enseignants, « suivi et relance mesurés depuis le 9 déc. 2026 ».
- **Preuve** : critères Rétention (§4) ; 404 direction ; paramètres inconnus → défauts ; captures (élèves et enseignants).

### Lot C — Entonnoir enseignant (branche `feature/cockpit-entonnoir`)
- **Fichiers** : `Teams::Cockpit::FunnelsController`, `app/views/teams/cockpit/funnels/*`, `Queries::Analytics::TeacherFunnelQuery` + port `Ports::Analytics::TeacherFunnelReadPort` + repository, `config/locales/teams/cockpit/funnel.fr.yml`, tests. La bascule Élèves lit l'entonnoir existant (`AarrrReadPort#funnel`) sans le modifier.
- **Contenu** : maquette `equipe-entonnoir.html`. Enseignants inscrits sur les 4 semaines closes, suivis 14 jours : inscrits → établissement rejoint → classes choisies → lien partagé (`class_link_shared`) → 5 élèves inscrits dans ses classes → 1er devoir → classe active ; nombre, % du total, % de l'étape précédente, médiane en jours ; deux plus fortes chutes ; tableau par canal d'arrivée (`signup_completed.flow`). Un enseignant n'est compté à une étape que s'il a franchi la précédente.
- **Preuve** : critère Entonnoir (§4 : 5 élèves sans devoir s'arrête à l'étape 5) ; captures.

### Lot D — Santé des établissements (branche `feature/cockpit-etablissements`)
- **Fichiers** : `Teams::Cockpit::SchoolHealthsController`, `app/views/teams/cockpit/school_healths/*`, `Queries::Analytics::SchoolHealthQuery` + port `Ports::Analytics::SchoolHealthReadPort` + repository, `Entities::Analytics::SchoolTrend`, `config/locales/teams/cockpit/school_health.fr.yml`, tests.
- **Contenu** : maquette `equipe-etablissements.html` sans le filtre « Mes écoles » (aucun rattachement d'un membre de l'équipe à une école en vague 1). `SchoolTrend` : à risque si les élèves apprenants baissent de 20 % ou plus entre S-4 et S, ou aucun devoir depuis 14 jours ; en croissance si +10 % ou plus ; sinon stable. Colonnes de l'UDR ; « Prochain geste » : à risque « Appeler la direction », en croissance « Demander un témoignage », stable « Voir la fiche », lien vers la fiche CRM de l'établissement (route existante `teams/crm/schools`).
- **Preuve** : critère Établissements (100 → 70 = « À risque », « −30 % ») ; 404 direction ; captures.

### Collisions vague 1
Seul le Lot 0 touche routes, navigation, migrations, partials partagés `teams/cockpit/_*`, `shared.fr.yml` et le jeu standard. A, B, C, D n'écrivent que leurs fichiers ci-dessus ; un besoin hors fiche remonte à l'orchestrateur.

## Lot V1-suites — suites de la vague 1 (branche `feature/pilotage-v1-suites`, cadré le 2026-12-09)

Un lot, une PR vers `Develop`, avant le train vers Staging. Ordre d'exécution : **point 7 d'abord** (le porteur veut la Rétention et l'Entonnoir remplis sur develop.lnclass.com).

7. **Jeu standard étalé** : les élèves du jeu sont tous inscrits le jour du chargement, la Rétention et l'Entonnoir sont vides. Dans `db/seeds/standard/pilotage.rb` (ou la source que lit la reprise pour `signup_completed`, à trouver), étaler l'inscription des élèves et des enseignants du jeu sur les **10 dernières semaines closes**, de façon déterministe (rang × pas), rejouable sans doublon ; l'activité (`exercise_completed`, `active_day`) ne doit jamais précéder l'inscription. Après `bin/jeu-standard` : au moins 6 cohortes élèves non vides, des cellules S+1 à S+4 non nulles, un Entonnoir enseignant dont les 3 premières marches sont non nulles. Garde de l'environnement inchangée (jamais en production).
1. **Couverture à 100 % (ADR-0024)** : branches de `Teams::DashboardsController` (l. 60, 65, 70, 77 et ligne 71 : paramètres hors liste, période `year`, école et classe inconnues) ; méthodes abstraites des ports `CockpitReadPort`, `TeacherFunnelReadPort`, `RetentionReadPort` (test qui vérifie `NotImplementedError`, comme les autres ports) ; branches l. 35 et 74 de `Queries::Analytics::TeacherFunnelQuery`.
2. **Filtres conservés** : `_week_picker` reçoit un local `extra:` (hash) rendu en champs cachés ; `_tabs` garde `week` seul (les filtres sont propres à un onglet). La Rétention passe `population` et `split` au sélecteur de semaine ; valeurs hors liste ignorées (texte simple seulement).
3. **`_bars` à 1440 px** : les barres remplissent la largeur de leur carte (SVG `viewBox` + `preserveAspectRatio="none"` ou grille flex) ; inchangé à 390 px.
4. **UDR « cockpit »** (`docs/decisions/udr/XXXX-cockpit-de-l-equipe.md`) : tableau de rétention S+1 à S+6 ; jetons `brand` (pas `primary`).
5. **Notes des revues** (journal § « Revues de sécurité de la vague 1 ») : tests de refus enseignant, élève, visiteur de l'onglet Établissements ; plafond du « Voir plus » des établissements (200 lignes au plus, dit à l'écran) ; test d'une source ou d'un canal hors liste affiché « Autre » (Entonnoirs, Cockpit). Non faits (écrits au journal) : cache des requêtes de l'entonnoir, petits effectifs par établissement.
6. **Orphelins de l'ancien AARRR** : **hors lot** (Lot 0 de la vague 2, UDR §4). Ne rien supprimer.

- **Fichiers** : `db/seeds/standard/*.rb`, `app/views/teams/cockpit/_week_picker.html.erb`, `_bars.html.erb`, `retentions/show.html.erb`, `school_healths` (contrôleur, query pour le plafond), locales des onglets, l'UDR, tests associés. Ni route, ni migration, ni use case nouveau.
- **Preuve** : tests rouges puis verts (2, 5) ; couverture des fichiers du point 1 à 100 % (`COVERAGE=1` sur les tests touchés) ; `bin/jeu-standard` rejoué en local avec le nombre de cohortes non vides et les marches de l'entonnoir dans la PR ; captures 390 et 1440 px des 4 onglets.
