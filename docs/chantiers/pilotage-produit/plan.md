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

### Lot E1 — Événements P1 (ADR-0154)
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

Ordre : **Lot 0** seul, fusionné, puis **A, B, C, D** en parallèle (un worktree, une branche, une PR chacun, depuis `Develop` après la fusion du Lot 0). Critères : `prd.md` §4. Mise en page : UDR-0201 (consigne exécutable) et maquettes `maquettes/equipe-*.html`. Captures 390 et 1440 px de chaque écran touché, jeu standard rejoué, dans `/tmp/claude-0/s/302228728137/scratchpad/captures/<lot>-<écran>-<largeur>.png` (jamais commitées).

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
4. **UDR « cockpit »** (`docs/decisions/udr/0201-cockpit-de-l-equipe.md`) : tableau de rétention S+1 à S+6 ; jetons `brand` (pas `primary`).
5. **Notes des revues** (journal § « Revues de sécurité de la vague 1 ») : tests de refus enseignant, élève, visiteur de l'onglet Établissements ; plafond du « Voir plus » des établissements (200 lignes au plus, dit à l'écran) ; test d'une source ou d'un canal hors liste affiché « Autre » (Entonnoirs, Cockpit). Non faits (écrits au journal) : cache des requêtes de l'entonnoir, petits effectifs par établissement.
6. **Orphelins de l'ancien AARRR** : **hors lot** (Lot 0 de la vague 2, UDR §4). Ne rien supprimer.

- **Fichiers** : `db/seeds/standard/*.rb`, `app/views/teams/cockpit/_week_picker.html.erb`, `_bars.html.erb`, `retentions/show.html.erb`, `school_healths` (contrôleur, query pour le plafond), locales des onglets, l'UDR, tests associés. Ni route, ni migration, ni use case nouveau.
- **Preuve** : tests rouges puis verts (2, 5) ; couverture des fichiers du point 1 à 100 % (`COVERAGE=1` sur les tests touchés) ; `bin/jeu-standard` rejoué en local avec le nombre de cohortes non vides et les marches de l'entonnoir dans la PR ; captures 390 et 1440 px des 4 onglets.

## Vague 2 — fiches (figées le 2026-12-09)

Ordre : **Lot 0** seul, fusionné, puis **E5, E6, F, G, H** en parallèle (un worktree, une branche, une PR chacun, depuis `Develop` après le Lot 0). Critères : `prd.md` §4 bis. Maquettes : `equipe-fonctionnalites.html`, `equipe-contenus.html`, `equipe-accueil.html` ; mise en page : UDR « cockpit » (onglets, partials `teams/cockpit/_*`). Le support et la santé technique (`equipe-support-sante.html`) restent en vague 4. Pas de train vers Staging avant la fin des 4 vagues.

### Lot 0 — socle de la vague 2 (branche `feature/pilotage-v2-socle`)
1. **Reliquats de la vague 1** : supprimer les partials, actions, routes, locales et tests orphelins de l'ancien AARRR (`cohorts`, `schools`, `_tiles`, helpers `AarrrHelper` devenus inutiles ; garder `AarrrReadPort#funnel` lu par l'Entonnoir) ; test de garde : `db/seeds/standard/pilotage.rb` refuse la production et Staging ; « Ce qui a bougé » dit la variation de la rétention en points (comme la tuile) ; `cockpit_source_label` ne traduit que les sources de `Entities::Analytics::Source`, sinon « Autre » ; `cockpit_bars` sans semaine ne divise pas par zéro.
2. **Noms P2** (ADR v2 §4.2, propriétés de `evenements.md` §3) dans `Entities::Analytics::Event::ALLOWED_PROPERTIES` et migration du `CHECK` en deux temps (garde « Migrations in two steps ») : `correction_opened`, `remediation_assigned`, `study_room_created`, `study_room_joined`, `study_room_session_completed`, `study_room_reported`, `announcement_published`, `announcement_viewed`, `offline_copy_downloaded`, `offline_copy_synced`, `push_opted_out`, `pin_reset_requested`, `pin_reset_completed`, `help_requested`, `feature_interest`, `empty_state_seen`. Hors lot : `checkout_started` / `subscription_page_viewed` (après la bêta), les P3.
3. **Fonctionnalités** : entité `Entities::Analytics::Feature` (liste fermée : `assignments`, `practice`, `revision_sheets`, `study_rooms`, `offline_copies`, `notifications`, `announcements`), correspondance événement → fonctionnalité dans le domaine (`FeatureCatalog`), règle `FeatureVerdict` (Cœur, Pousser, Améliorer, Trop tôt, seuils en constantes, tests aux bornes).
4. **Ports gelés** pour F, G, H : `Ports::Analytics::FeatureUsageReadPort` (`adoption(segment:, from:, to:)` → `{feature => {users:, base:, active_days:}}`, `retention_s4(segment:, week:)` → `{feature => rate ou nil}`, `interest(from:, to:)` → `{feature => count}`) ; `Ports::Analytics::ContentStatsReadPort` (`weak_exercises(from:, to:, limit:)`, `totals(from:, to:)`, `coverage(from:, to:)`) ; `Ports::Analytics::TeamInboxReadPort` (`pending_items(limit:)` → entités `InboxItem`, `signups_on(date:)`, `learners_between(from:, to:)`, `at_risk_schools_count(week:)`). Un repository par port, requêtes de lecture seulement (CQRS), index nécessaires, aucun lecteur du journal brut si un agrégat existe.
5. **Routes, navigation, locales, onglets** : `teams/dashboard/features` → `Teams::Cockpit::FeaturesController#show`, `teams/dashboard/contents` → `Teams::Cockpit::ContentsController#show` (équipe seule, 404 sinon, héritent de `BaseController`) ; `_tabs` passe à 6 onglets (Cockpit, Rétention, Entonnoirs, Établissements, Fonctionnalités, Contenus), défile à 390 px ; vues minimales (« Pas encore de données ») ; fichiers de locales vides `features.fr.yml`, `contents.fr.yml`, `home.fr.yml`.
6. **Jeu standard** : événements P2 fictifs déterministes sur 12 semaines (`bin/jeu-standard`), pour que chaque écran ait des chiffres.
- **Preuve** : tests de l'entité (chaque nom refuse une propriété interdite), de `FeatureVerdict` aux bornes, de la garde du seed, des 2 routes (404 direction, enseignant, élève), de la variation en points ; captures d'un onglet vide à 390 et 1440 px.

### Lot E5 — écriture des événements P2, côté élève (branche `feature/pilotage-v2-eleves`)
`correction_opened` (ouverture du corrigé après une copie), `help_requested` et `feature_interest` (route serveur « enregistrer puis rediriger », destination calculée par le serveur, jamais lue dans les paramètres ; `screen` et `feature` sont des énumérations fermées), `empty_state_seen` (écran vide servi : écrit par le use case de la lecture, une fois par jour), `offline_copy_downloaded` / `offline_copy_synced` (use cases de la copie hors ligne), `study_room_*` (use cases des Révisions, une `dedup_key` par salle et membre). Ne touche que ces use cases, leurs contrôleurs, `routes.rb` (routes de redirection seulement) et leurs tests. **Preuve** : un test par nom (écrit une fois, bon acteur, propriétés fermées) ; un accès refusé n'écrit rien ; `grep` : aucun `analytics` dans `app/javascript`.

### Lot E6 — écriture des événements P2, côté adultes (branche `feature/pilotage-v2-adultes`)
`remediation_assigned` (remédiation donnée depuis le suivi d'un devoir), `announcement_published` / `announcement_viewed` (publication ; première ouverture, une fois par annonce et utilisateur), `push_opted_out` (désactivation d'un motif), `pin_reset_requested` / `pin_reset_completed` (canal seulement, jamais le code). Ne touche que ces use cases, leurs contrôleurs et leurs tests, aucun fichier de E5. **Preuve** : idem E5.

**Exigence de la revue de sécurité du Lot 0 (valable pour E5 et E6)** : l'entité `Event` ne ferme que les *noms* de propriétés, pas leurs valeurs (`screen`, `feature`, `motive`, `kind`, `audience`, `channel` acceptent 1 Ko de texte). Chaque écrivain valide donc la valeur contre une liste fermée dans son use case (`Door::ALL` pour `feature`, une énumération de routes pour `screen`, les motifs de notification pour `motive`, etc.) avant d'écrire ; valeur inconnue : 422 ou refus sans écriture. Test obligatoire : une valeur libre (`"Jean 0700000000"`) est refusée et n'écrit rien.

### Lot F — Usage des fonctionnalités (branche `feature/cockpit-fonctionnalites`)
`Teams::Cockpit::FeaturesController`, vues `teams/cockpit/features/*`, `Queries::Analytics::FeatureUsageQuery` + repository du port gelé, `features.fr.yml`, tests. Maquette `equipe-fonctionnalites.html` : segment Élèves / Enseignants (lien, `population` reporté par `_tabs`), tableau Fonctionnalité · Adoption (barre SVG) · Jours par mois · Rétention S+4 · Verdict, carte « Bientôt disponible » (S'abonner, Littera, Composa, Devoirs CI). 30 derniers jours finissant à la semaine choisie. **Preuve** : critères « Usage des fonctionnalités » et « Portes » ; test de nombre de requêtes (≤ 12) ; captures 390 et 1440 px.

### Lot G — Contenus (branche `feature/cockpit-contenus`)
`Teams::Cockpit::ContentsController`, vues `teams/cockpit/contents/*`, `Queries::Analytics::ContentStatsQuery` + repository, `contents.fr.yml`, tests. Maquette `equipe-contenus.html` : 3 indicateurs (exercices faits au moins 20 fois, abandon moyen avec variation en points, leçons sans exercice fait), liste « À corriger en premier » (3 lignes + « Voir plus (n) », plafond 200, « Ouvrir » vers l'édition du catalogue existante), tableau « Couverture du programme » niveau × matière. Seule la vue « À corriger » et la couverture sont maquettées : « Les plus faits » **hors lot**. Lit `question_attempts`, `exercise_sessions`, le catalogue publié (agrégat ou requête indexée ; pas de balayage de table). **Preuve** : critère « Contenus » (seuils aux bornes 19/20 séances, 30 %) ; captures.

### Lot H — Accueil de l'équipe (branche `feature/accueil-equipe`)
Réécrit l'accueil de l'équipe (contrôleur et vue existants), `Queries::Analytics::TeamInboxQuery` + repository, `home.fr.yml`, tests. Maquette `equipe-accueil.html` : « À traiter » (3 lignes + « Voir plus (n) »), pouls de la semaine (lien vers le Cockpit), 3 indicateurs (inscrits aujourd'hui, enseignants actifs de la semaine, établissements à risque = `SchoolTrend`), « Créer » (fiche de cours, import, annonce : liens vers les écrans existants), recherche : **trois liens vers les recherches existantes** (comptes, établissements, leçons), pas d'index global (voir journal). **Preuve** : critère « Accueil de l'équipe » ; 404 hors équipe inchangé ; captures.

### Collisions vague 2
Seul le Lot 0 touche migrations (CHECK), `ALLOWED_PROPERTIES`, ports gelés, `routes.rb` des onglets, `_tabs`, navigation et jeu standard. E5 ajoute des routes de redirection à `routes.rb` : seul lot de la vague à le faire après le Lot 0. E5 et E6 ne partagent aucun use case. F, G, H n'écrivent que leurs fichiers ; un besoin hors fiche remonte à l'orchestrateur.

## Vague 3 — fiches (figées le 2026-12-09)

Les trois UDR d'accueil sont les consignes exécutables (`docs/decisions/udr/0199-accueil-eleve-ton-prochain-exercice.md`, `…-enseignant-a-faire-aujourd-hui.md`, `…-direction-adoption-des-enseignants.md`) : structure, jetons, états, Turbo, accessibilité, « ce qui est mesuré ». Les points de leur § « À trancher » sont appliqués à l'option prudente (journal § Vague 3) ; un exécutant ne les rouvre pas. Un lot = une UDR = une PR. Critère commun : chaque état obligatoire de l'UDR (vide, chargement, erreur, rôle sans droit) a un test de vue ou de contrôleur ; aucun nouveau use case d'écriture, sauf si l'UDR en nomme un ; captures 390 et 1440 px de chaque écran, jeu standard rejoué, thèmes clair et sombre pour l'accueil élève. Ordre : **I et K tout de suite** (parallèle de la vague 2, aucun fichier commun) ; **J après E5** (E5 écrit `empty_state_seen` dans « Ma classe », même vue et même use case que J).

### Lot I — Accueil de l'enseignant (branche `feature/accueil-enseignant`)
UDR « accueil enseignant ». Fichiers : `classroom/teacher_homes/*` (`_today`, `_getting_started`, mes classes), la query de lecture et son port/repository, locales dédiées, tests. D5 (fin du filet orange) passe par le helper de couleur de rôle, sans toucher aux autres écrans. **Preuve** : seuils « 7 jours sans devoir » et « 50 % de réussite au plus sur 4 réponses » aux bornes ; liste de démarrage cochée selon les événements existants, non rejouée quand tout est fait ; enseignant sans classe ; refus des autres rôles inchangé.

### Lot J — Accueil de l'élève (branche `feature/accueil-eleve`, après E5)
UDR « accueil élève ». Fichiers : `classroom/student_homes/*`, `next_step/_*`, `student_classrooms/show` (« Ma classe » sans cul-de-sac, y compris la carte « Entraîne-toi seul » livrée par X2), série de la semaine (un jour compte s'il y a un exercice terminé, objectif 5 jours), query, locales, tests. Pas de barre basse, pas de « Bonjour <prénom> ». **Preuve** : une seule carte d'action en tête dans chaque état (devoir, notion à revoir, entraînement libre, accès bloqué) ; aucun écran vide sans lien.

### Lot K — Accueil de la direction (branche `feature/accueil-direction`)
UDR « accueil direction ». Fichiers : `school_admin/classrooms/*` (`_adoption`, `_levels`, « À surveiller », « Chercher un élève »), query de lecture (adoption sur 7 jours glissants, « adopté » = au moins un devoir donné), port/repository, locales, tests. D3 : plus de rouge dans l'espace direction (`signal-*` remplacé selon l'UDR). « Lui écrire » : lien WhatsApp prérempli, non mesuré (pas de `teacher_nudged` en vague 3). **Preuve** : adoption « N sur M » (jamais un pourcentage), école sans enseignant, 404 hors direction de l'école.

### Vague 4 — Lot L (support et santé), cadré le 2026-12-09

Source : ADR-0155 (accepté le 2026-12-09), maquette `maquettes/equipe-support-sante.html`. Deux PR en séquence (la seconde lit la table de la première) ; `help_requested` (E5) est déjà écrit, mais seulement quand les vues auront été branchées sur `POST /analytics/help-requests` (câblage à décider, journal § V2-E5).

#### Lot L1 — collecte (branche `feature/sante-collecte`)
Migration `health_samples` en deux temps (CHECK `NOT VALID` puis `VALIDATE`), `Entities::Health::LatencyHistogram` (Ruby pur), `Health::Collector` (cumul en mémoire sous `Mutex`), `Health::SampleStore` (`INSERT … ON CONFLICT DO UPDATE` additif, purge 90 jours), `config/initializers/health.rb` (abonnés `process_action.action_controller`, `perform.active_job`, `Rails.error`), `Health::PurgeSamplesJob` + `config/recurring.yml`, désactivé en test et en PR. **Preuve** (ADR §7) : schéma sans colonne personnelle ; une requête sur `/eleve/fiches/<public_id>?q=…` n'écrit que `contrôleur#action` ; une erreur dont le message contient un numéro n'écrit que sa classe ; `assert_no_queries` sur `health_samples` pendant une requête ; additivité de deux `flush` ; percentiles aux bornes ; purge à 90 jours ; garde « aucun tiers » (`Gemfile`). Menace écrite d'abord (aucune donnée personnelle dans les mesures). Revue de sécurité obligatoire.

#### Lot L2 — écran « Support et santé » (branche `feature/sante-ecran`, après L1)
`Queries::Health::Overview#call(since:)` (7 jours ; cache 5 min), use case de l'équipe (policy du Cockpit, 404 hors équipe), `Teams::Health::OverviewsController`, vue et locales d'après la maquette : écrans sous 1,5 s (p95), erreurs serveur (% des requêtes), tâches en échec (à traiter maintenant, lien Mission Control), push délivrés, cumul nocturne (OK ou retard en jours), « Écrans les plus lents » (au moins 50 requêtes GET), « À traiter ». États : vide (pas encore de mesure : « depuis la mise en service »), erreur, 404. **Preuve** : budget de lecture p95 ≤ 400 ms sur 90 jours au volume haut ; aucun écran à moins de 50 requêtes dans la liste ; captures 390 et 1440 px.
