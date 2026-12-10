# Plan d'exécution — Cockpit : onglet « Activité »

> Le nombre d'agents n'est pas décidé ici : il est **égal au nombre de lots sans dépendance en attente**.
> Format des lots gelé dans [`guide/conventions.md`](../../guide/conventions.md#6-format-dun-lot).
> Références : [PRD](prd.md) · ADR-XXXX-agregat-d-activite-quotidienne · UDR-XXXX-cockpit-onglet-activite.

## Graphe

```
Lot 0 — SOCLE (séquentiel) : tables, entités, ports gelés, route, onglet, écran squelette
  ↓
  ├─► Lot A « le cumul nocturne écrit l'activité »        ┐ en parallèle
  └─► Lot B « aujourd'hui et actifs sur la période »      ┘
                     ↓
              Lot C « rétention à J+n » (après B : même contrôleur, même vue, même repository)
```

Dispatch :

```
Vague 1 : Lot 0          → 1 agent (executant-lot), séquentiel
Vague 2 : Lot A ‖ Lot B  → 2 agents, worktrees isolés depuis feature/cockpit-activite
Vague 3 : Lot C          → 1 agent
```

Tout tient dans la journée du 2026-12-10 : une branche, une PR vers `Develop`.

---

## Lot 0 — Socle

- **Couche**       : infrastructure (tables) + domaine (contrats) + delivery (route, squelette) + ui (onglet)
- **Fichiers**     : `db/migrate/20261210120000_create_analytics_daily_actives.rb`
                     `db/migrate/20261210120100_create_analytics_teacher_facts.rb`
                     `db/migrate/20261210120200_add_school_admin_index_to_analytics_events.rb` (index partiel, `algorithm: :concurrently`)
                     `db/schema.rb`
                     `app/infrastructure/orm/analytics_daily_active.rb`
                     `app/infrastructure/orm/analytics_teacher_fact.rb`
                     `app/domain/entities/analytics/activity_rules.rb` (rôles, événements par rôle, pas J1 J2 J7 J14 J30, fenêtres 7 et 30, `MAX_RANGE_DAYS = 366`, `MAX_COHORT_DAYS = 31`)
                     `app/domain/entities/analytics/activity_period.rb` (presets `today yesterday 7d 30d 90d custom`, `from_params(period:, from:, to:, today:, first_day:)`, défaut 30 j, bornage, ordre, libellé-clé, `includes_today?`, `clamped_from` pour « mesuré depuis »)
                     `app/domain/entities/analytics/activity_cohort.rb` (`from_params(from:, to:, today:, rolled_through:)`, défaut : 7 jours finissant `rolled_through − 30`, `reached?(n, rolled_through:)`)
                     `app/domain/ports/analytics/activity_read_port.rb` (contrat gelé, voir ci-dessous)
                     `config/routes/teams.rb` (`get "teams/dashboard/activity", to: "teams/cockpit/activities#show", as: :team_dashboard_activity`)
                     `config/locales/teams/cockpit/shared.fr.yml` (`tabs.activity: "Activité"`)
                     `app/views/teams/cockpit/_tabs.html.erb` (entrée `activity:` juste après `cockpit:`, sans `week`)
                     `app/controllers/teams/cockpit/activities_controller.rb` (squelette : en-tête, onglets, `render "teams/cockpit/empty"`)
                     `app/views/teams/cockpit/activities/show.html.erb` (squelette)
                     `config/locales/teams/cockpit/activity.fr.yml` (titre, `page_title`)
                     `test/controllers/teams/cockpit/tabs_test.rb` (huit onglets, l'ordre)
- **Dépend de**    : —
- **Test associé** : `test/domain/entities/analytics/activity_period_test.rb`, `test/domain/entities/analytics/activity_cohort_test.rb`, `test/controllers/teams/cockpit/activities_controller_test.rb` (404 hors équipe, onglet courant)
- **Done quand**   : un membre de l'équipe ouvre `/teams/dashboard/activity`, voit l'onglet « Activité » courant et l'état vide ; une direction reçoit 404 ; `bin/rails db:migrate` crée les deux tables.

**Contrat gelé** — `Ports::Analytics::ActivityReadPort` (valeurs en `Data.define`, dans le fichier du port) :

```ruby
DayCounts = Data.define(:students, :teachers, :school_admins, :signups, :exercises)      # entiers
DayActives = Data.define(:day, :dau, :wau, :mau)                                          # Date, entiers
CohortReturns = Data.define(:size, :returns)                                              # Integer, { 1..30 => Integer }
SchoolOption = Data.define(:public_id, :name)

def today_counts(day:, school_id:) = raise NotImplementedError                            # → DayCounts, journal du jour
def counts_at_hour(day:, hour:, school_id:) = raise NotImplementedError                   # → DayCounts | nil (jour non agrégé)
def daily_actives(from:, to:, roles:, school_id:) = raise NotImplementedError              # → [DayActives] jours agrégés seulement, croissants
def first_rolled_day = raise NotImplementedError                                          # → Date | nil
def rolled_through = raise NotImplementedError                                            # → Date | nil (dernier jour agrégé)
def active_schools(since:) = raise NotImplementedError                                    # → [SchoolOption] triés par nom
def school_id_for(public_id:) = raise NotImplementedError                                 # → Integer | nil
def cohort_returns(population:, from:, to:, school_id:) = raise NotImplementedError        # → CohortReturns ; population :students | :teachers
```

`roles` : sous-ensemble de `ActivityRules::ROLES` ; `school_id` : nil = tous les établissements (ligne `all_schools`).

---

## Lot A — Le cumul nocturne écrit l'activité

- **Couche**       : infrastructure (query, job, effacement)
- **Fichiers**     : `app/infrastructure/queries/analytics/rollup_daily_actives.rb`
                     `app/jobs/analytics/rollup_daily_counts_job.rb`
                     `app/infrastructure/repositories/analytics/usage_data_eraser.rb`
                     `test/infrastructure/queries/analytics/rollup_daily_actives_test.rb`
                     `test/infrastructure/jobs/analytics/rollup_daily_counts_job_test.rb`
                     `test/infrastructure/repositories/analytics/usage_data_eraser_test.rb`
- **Dépend de**    : Lot 0
- **Test associé** : `test/infrastructure/queries/analytics/rollup_daily_actives_test.rb`
- **Done quand**   : après `Analytics::RollupDailyCountsJob.perform_now` sur le jeu standard, `analytics_daily_actives` a, pour hier, une ligne `all_schools` par rôle avec DAU, WAU, MAU et trois séries de 24 heures ; `analytics_teacher_facts` a un fait par enseignant inscrit ; rejouer donne les mêmes lignes ; un compte enseignant supprimé n'a plus de fait.
- **Critères couverts** : « le cumul nocturne calcule DAU, WAU et MAU », « le total tous établissements ne double pas », « série horaire cumulée », « effacement d'un compte enseignant », la partie cumul de « rétention à J+n des enseignants ».

## Lot B — Aujourd'hui et actifs sur la période

- **Couche**       : domaine (use case) + infrastructure (repository) + delivery + ui
- **Fichiers**     : `app/domain/use_cases/analytics/build_activity.rb`
                     `app/infrastructure/repositories/analytics/activity_read_repository.rb` (toutes les méthodes du port sauf `cohort_returns`, qui lève `NotImplementedError` jusqu'au lot C)
                     `app/controllers/teams/cockpit/activities_controller.rb`
                     `app/views/teams/cockpit/activities/show.html.erb`
                     `app/views/teams/cockpit/activities/_filters.html.erb`
                     `app/views/teams/cockpit/activities/_today.html.erb`
                     `app/views/teams/cockpit/activities/_period.html.erb`
                     `app/views/teams/cockpit/activities/_curve.html.erb`
                     `app/helpers/teams/cockpit/activity_helper.rb`
                     `config/locales/teams/cockpit/activity.fr.yml`
                     `test/domain/use_cases/analytics/build_activity_test.rb`
                     `test/infrastructure/repositories/analytics/activity_read_repository_test.rb`
                     `test/controllers/teams/cockpit/activities_controller_test.rb`
                     `test/helpers/teams/cockpit/activity_helper_test.rb`
- **Dépend de**    : Lot 0 (les tests insèrent leurs lignes d'agrégat ; aucun besoin du lot A)
- **Test associé** : `test/controllers/teams/cockpit/activities_controller_test.rb`
- **Done quand**   : l'équipe voit les cinq tuiles d'aujourd'hui avec hier et J-7 à la même heure, choisit 7 j / 30 j / plage libre, filtre par rôle et établissement, et voit les tuiles DAU, WAU, MAU, DAU/MAU, la courbe et « Voir les chiffres » ; paramètres hostiles → 200 et 30 jours ; ≤ 15 requêtes SQL ; journal lu pour aujourd'hui seulement.
- **Critères couverts** : « actifs du jour par rôle », « inscriptions et exercices du jour », « comparaison à hier et J-7 », « comparaison sans jour agrégé », « période et courbe », « plage libre hostile », « plage libre inversée et trop longue », « filtre rôle et établissement », « établissement inconnu », « un bloc en échec » (bloc période), « budget » (nombre de requêtes).

## Lot C — Rétention à J+n

- **Couche**       : infrastructure (repository) + delivery + ui
- **Fichiers**     : `app/infrastructure/repositories/analytics/activity_read_repository.rb` (`cohort_returns`)
                     `app/domain/use_cases/analytics/build_activity.rb` (cohorte)
                     `app/controllers/teams/cockpit/activities_controller.rb`
                     `app/views/teams/cockpit/activities/show.html.erb`
                     `app/views/teams/cockpit/activities/_retention.html.erb`
                     `app/helpers/teams/cockpit/activity_helper.rb`
                     `config/locales/teams/cockpit/activity.fr.yml`
                     tests des mêmes quatre fichiers que le lot B
- **Dépend de**    : Lot B (mêmes fichiers, séquentiel) ; Lot A pour la démo enseignants sur le jeu standard
- **Test associé** : `test/infrastructure/repositories/analytics/activity_read_repository_test.rb` (cohortes), `test/controllers/teams/cockpit/activities_controller_test.rb` (bloc)
- **Done quand**   : l'équipe choisit Élèves ou Enseignants et une cohorte « du … au … », voit la taille, J1 J2 J7 J14 J30 (« — » si non atteint) et la courbe ; cohorte vide → « Aucun inscrit sur cette période » ; un échec de lecture n'éteint que ce bloc.
- **Critères couverts** : « rétention à J+n des élèves », « rétention à J+n des enseignants » (lecture), « cohorte vide », « un bloc en échec » (bloc rétention).

Tous les critères du PRD §4 sont rattachés ; « l'onglet est réservé à l'équipe » et « l'onglet apparaît dans la barre » vont au Lot 0.

---

## Décisions ouvertes

Aucune décision bloquante : toutes réversibles, option prudente appliquée, écrites dans [`journal.md`](journal.md) § À trancher (direction active, place de l'onglet, heure de comparaison, période par défaut). Aucun lot n'attend d'arbitrage.

## Vérification de collision

| Fichier | Lot propriétaire |
|---|---|
| `config/routes/teams.rb` | Lot 0 |
| `config/locales/teams/cockpit/shared.fr.yml` | Lot 0 |
| `app/views/teams/cockpit/_tabs.html.erb` (partagé avec le chantier `utilisateurs-et-entretiens` : intégrer Develop avant la fusion, garder les deux onglets) | Lot 0 |
| `db/schema.rb`, `db/migrate/*` | Lot 0 |
| `app/domain/ports/analytics/activity_read_port.rb` | Lot 0 |
| `app/controllers/teams/cockpit/activities_controller.rb`, `activities/show.html.erb`, `activity.fr.yml` | Lot 0 (squelette) puis B puis C, séquentiels |
| `app/infrastructure/repositories/analytics/activity_read_repository.rb`, `build_activity.rb`, `activity_helper.rb` | B puis C, séquentiels |
| `app/jobs/analytics/rollup_daily_counts_job.rb`, `usage_data_eraser.rb` | Lot A |

A et B ne partagent aucun fichier (vérifié par `uniq -d` sur les deux listes).

## Portes de sortie

- [ ] `memo.md` complet, section `Hors périmètre` non vide
- [ ] Grill fait : ≥ 1 ligne dans `Ce que le grill a révélé`
- [ ] `prd.md` : critères d'acceptation en Gherkin, tous testables
- [ ] ADR écrit si un port / une table / un contrat apparaît, nommé `XXXX-<slug>.md` (numéro et index posés à la clôture)
- [ ] UDR écrite pour **chaque** vue créée ou modifiée, nommée `XXXX-<slug>.md` (numéro et index posés à la clôture)
- [ ] `plan.md` : 4 champs par lot, tableau de collision rempli
- [x] Lot 0 mergé et ports gelés avant tout lot parallèle (commité sur feature/cockpit-activite, tests verts)
- [ ] Chaque critère d'acceptation a son test, écrit avant le code et rouge d'abord
- [ ] En-tête HITL sur chaque fichier créé dans `app/`
- [ ] Un rôle distinct a exécuté le parcours nominal + un chemin d'erreur
- [ ] Pureté domaine · rubocop · tests · brakeman : au vert
- [ ] PR unique vers `Develop`, référençant chantier + ADR + UDR
- [ ] `journal.md` clos (dérapages, dette, chantiers de suivi)

Propres au chantier :

- [ ] Le journal brut n'est lu que pour le jour en cours (test sur les requêtes capturées)
- [ ] ≤ 15 requêtes SQL pour la page ; mesure par bloc écrite dans `prd.md` §7
- [ ] Captures 390 px et 1440 px envoyées au porteur (jamais commitées)
- [ ] Develop intégré avant la fusion ; l'onglet « Utilisateurs » du chantier parallèle conservé s'il est arrivé
- [ ] Revues `security-reviewer`, `silent-failure-hunter`, `pr-test-analyzer` sur le diff final (route, policy, query touchées)

> **Challenger empirique — non négociable.** Un rôle **distinct de celui qui a écrit le code** exécute : il lance les tests, ouvre l'application, refait le parcours nominal *et* un chemin d'erreur, mesure. **Il ne relit pas le code, il le met à l'épreuve.** Un reviewer qui lit du code ne prouve rien.
