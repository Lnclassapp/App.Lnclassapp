# Plan d'exécution — Tableau de bord AARRR de l'équipe

> Le nombre d'agents n'est pas décidé ici : il est **égal au nombre de lots sans dépendance en attente**.
> Format des lots gelé dans [`guide/conventions.md`](../../guide/conventions.md#6-format-dun-lot). Modèles : `executant-lot` (Sonnet) pour chaque lot, `verificateur-ci` (Haiku) pour la CI, `security-reviewer` (Opus) une fois par PR, `fusionneur` (Sonnet) pour la fusion de routine.

## Graphe

```
Vague 1 : Lot 0 — SOCLE (journal, contrats, routes, nav, locales)        → 1 agent
Vague 2 : A ‖ B ‖ C ‖ D ‖ E ‖ F                                            → 6 agents, worktrees isolés
          A apprentissage · B arrivée+inscription · C enseignants+parrainage
          D app+notifications · E revenu · F agrégats+requêtes
Vague 3 : G — écran équipe (dépend de F)  ‖  H — reprise d'historique (dépend de A, B, C, E)   → 2 agents
Vague 4 : I — retrait de Pilotage et Croissance (dépend de G, après recette)                     → 1 agent
```

PR vers `Develop` : une par vague (règle « une PR par chantier et par jour »), les lots d'une vague fusionnés dans la branche du chantier avant la PR. Preuve : `bin/ci-quiet` sur le SHA de tête, revues `security-reviewer` + `silent-failure-hunter` (journal, cookie, reprise) + `pr-test-analyzer` une fois par PR sur le diff final.

---

## Lot 0 — Socle

- **Couche**       : infrastructure + domaine (contrats) + fichiers partagés
- **Fichiers**     : `db/migrate/20261203090000_create_analytics_events.rb`
                     `db/migrate/20261203090100_create_analytics_daily_counts.rb`
                     `db/migrate/20261203090200_add_origin_to_users.rb`
                     `db/schema.rb`
                     `app/domain/entities/analytics/event.rb` *(21 noms, propriétés autorisées par nom, interdits)*
                     `app/domain/entities/analytics/source.rb`
                     `app/domain/ports/analytics/event_log_port.rb`
                     `app/domain/ports/analytics/aarrr_read_port.rb` *(contrat de lecture : tuiles, entonnoir, cohortes, établissements)*
                     `app/infrastructure/orm/analytics_event.rb`
                     `app/infrastructure/orm/analytics_daily_count.rb`
                     `app/infrastructure/repositories/analytics/event_log_repository.rb`
                     `test/support/fake_event_log.rb`
                     `config/routes.rb` · `config/routes/teams.rb` · `config/application.rb` *(load_path des locales `analytics/`)*
                     `config/locales/analytics/shared.fr.yml` · `app/helpers/navigation_helper.rb` *(entrée « Tableau de bord »)*
                     `script/mesure/sobriete` *(ligne : taille de `analytics_events`)*
- **Dépend de**    : —
- **Test associé** : `test/domain/entities/analytics/event_test.rb` · `test/infrastructure/repositories/analytics/event_log_repository_test.rb` · `test/guards/analytics_events_guard_test.rb`
- **Done quand**   : un `Event` invalide lève, un doublon est ignoré, un échec SQL rend `false` sans casser la transaction englobante ; la migration passe aller-retour ; les routes, la navigation et les locales communes existent ; les ports sont **gelés** (un lot qui doit en changer s'arrête, Lot 0 rouvre)

Migrations en deux temps ([conventions §7](../../guide/conventions.md#7-ce-qui-bloque)) : ajout seul, rien n'est supprimé ni recopié par ce chantier.

---

## Lot A — Journaliser l'apprentissage de l'élève

- **Couche**       : domaine + infrastructure (câblage) + delivery
- **Fichiers**     : `app/domain/use_cases/identity/authenticate.rb` *(login_succeeded)*
                     `app/domain/use_cases/assessment/record_essential_read.rb` *(lesson_read, active_day)*
                     `app/domain/use_cases/assessment/start_exercise_session.rb` *(exercise_started)*
                     `app/domain/use_cases/assessment/close_exercise_session.rb` *(exercise_completed : médaille, score, durée ; active_day)*
                     `app/domain/use_cases/assessment/sync_offline_copy.rb` *(idem, copie hors ligne rejouée)*
                     `app/controllers/identity/sessions_controller.rb` · `app/controllers/catalog/courses_controller.rb` · `app/controllers/assessment/exercise_sessions_controller.rb` *(câblage `event_log:`)*
- **Dépend de**    : Lot 0
- **Test associé** : `test/domain/use_cases/assessment/close_exercise_session_events_test.rb` · `test/domain/use_cases/assessment/record_essential_read_events_test.rb` · `test/domain/use_cases/identity/authenticate_events_test.rb`
- **Done quand**   : terminer un exercice écrit un seul `exercise_completed` (médaille, durée) même rejoué ; lire une notion puis répondre trois fois le même jour d'Abidjan écrit un seul `active_day` ; une connexion seule n'en écrit aucun

## Lot B — Journaliser l'arrivée, l'inscription et l'attribution au premier contact

- **Couche**       : domaine + infrastructure + delivery
- **Fichiers**     : `app/controllers/concerns/growth_arrival.rb` *(cookie signé 400 j, `visit_landed` sur toute page publique GET html non connectée, robots exclus)*
                     `app/domain/use_cases/classroom/register_student.rb` *(signup_completed, referral_signup, origine sur le compte)*
                     `app/domain/use_cases/identity/enter_by_number.rb` · `app/domain/use_cases/identity/register_teacher.rb`
                     `app/domain/use_cases/classroom/join_as_student.rb` *(classroom_joined)*
                     `app/controllers/classroom/student_registrations_controller.rb` · `app/controllers/identity/teacher_registrations_controller.rb` · `app/controllers/identity/student_entries_controller.rb` · `app/controllers/classroom/joins_controller.rb` *(signup_started, invite_opened)*
                     `app/infrastructure/repositories/identity/user_repository.rb` *(colonnes d'origine, écrites une fois)*
- **Dépend de**    : Lot 0
- **Test associé** : `test/integration/analytics/first_touch_attribution_test.rb` · `test/domain/use_cases/classroom/register_student_events_test.rb` · `test/controllers/concerns/growth_arrival_test.rb`
- **Done quand**   : arrivée par WhatsApp, retour par Facebook, inscription 10 jours après → source « whatsapp » sur le compte et dans `signup_completed` ; cookie altéré → « direct » ; échéance du cookie repoussée à chaque visite

## Lot C — Journaliser les actes de l'enseignant et le partage

- **Couche**       : domaine + infrastructure (câblage) + delivery
- **Fichiers**     : `app/domain/use_cases/classroom/create_classroom.rb` *(class_created)*
                     `app/domain/use_cases/classroom/assign_exercise_batch.rb` *(assignment_created par classe ; active_day enseignant)*
                     `app/domain/use_cases/identity/record_referral_share.rb` *(share_clicked)*
                     `app/domain/use_cases/identity/vouch_for_teacher.rb` *(referral_signup)*
                     `app/controllers/teams/school_classrooms_controller.rb` · `app/controllers/classroom/assignment_batches_controller.rb` · `app/controllers/identity/referral_shares_controller.rb`
- **Dépend de**    : Lot 0
- **Test associé** : `test/domain/use_cases/classroom/assign_exercise_batch_events_test.rb` · `test/domain/use_cases/classroom/create_classroom_events_test.rb` · `test/domain/use_cases/identity/record_referral_share_events_test.rb`
- **Done quand**   : un devoir donné à deux classes écrit deux `assignment_created` et un `active_day` pour l'enseignant ; un partage écrit `share_clicked` avec son canal

## Lot D — Journaliser l'application installée et les notifications

- **Couche**       : domaine + infrastructure + delivery + ui (script)
- **Fichiers**     : `app/domain/use_cases/identity/record_app_open.rb` *(app_opened)*
                     `app/domain/use_cases/communication/deliver_push_notifications.rb` *(push_sent ; l'URL de la notification porte l'identifiant d'envoi)*
                     `app/controllers/homepage_controller.rb`
                     `app/controllers/analytics/browser_events_controller.rb` *(pwa_installed, push_opened : deux POST sans corps libre, nom et identifiant d'envoi seulement)*
                     `app/domain/use_cases/analytics/record_browser_event.rb`
                     `app/views/pwa/service-worker.js` *(notificationclick)* · `app/javascript/controllers/install_controller.js` *(appinstalled)*
- **Dépend de**    : Lot 0
- **Test associé** : `test/controllers/analytics/browser_events_controller_test.rb` · `test/domain/use_cases/communication/deliver_push_notifications_events_test.rb` · `test/domain/use_cases/analytics/record_browser_event_test.rb`
- **Done quand**   : un envoi push livré écrit `push_sent` ; le clic sur la notification écrit un seul `push_opened` ; un appel avec un nom d'événement non autorisé reçoit 422 ; l'installation écrit `pwa_installed`

## Lot E — Journaliser le revenu des cartes

- **Couche**       : domaine + infrastructure (câblage) + delivery
- **Fichiers**     : `app/domain/use_cases/billing/activate_card.rb` · `app/domain/use_cases/billing/cancel_card.rb` · `app/domain/use_cases/billing/record_remittance.rb`
                     `app/controllers/billing/activations_controller.rb` *(et les contrôleurs d'annulation et de reversement qui câblent ces use cases)*
- **Dépend de**    : Lot 0
- **Test associé** : `test/domain/use_cases/billing/activate_card_events_test.rb` · `test/domain/use_cases/billing/cancel_card_events_test.rb` · `test/domain/use_cases/billing/record_remittance_events_test.rb`
- **Done quand**   : activer une carte de 10 000 F écrit `card_activated` avec le montant figé ; l'annuler écrit `card_cancelled` du même montant ; un reversement écrit `remittance_recorded`

## Lot F — Agrégats quotidiens et requêtes AARRR

- **Couche**       : domaine (définitions) + infrastructure
- **Fichiers**     : `app/domain/entities/analytics/definitions.rb` *(actif, élève activé, enseignant activé, k, part avec carte : Ruby pur)*
                     `app/infrastructure/queries/analytics/aarrr_query.rb` *(tuiles, entonnoir)*
                     `app/infrastructure/queries/analytics/cohort_query.rb` *(jour, semaine, Jn)*
                     `app/infrastructure/queries/analytics/school_table_query.rb`
                     `app/infrastructure/queries/analytics/rollup_daily_counts.rb`
                     `app/jobs/analytics/rollup_daily_counts_job.rb` · `app/jobs/analytics/purge_events_job.rb` · `config/recurring.yml`
- **Dépend de**    : Lot 0
- **Test associé** : `test/domain/entities/analytics/definitions_test.rb` · `test/infrastructure/queries/analytics/aarrr_query_test.rb` · `test/infrastructure/queries/analytics/cohort_query_test.rb` · `test/infrastructure/jobs/analytics/rollup_daily_counts_job_test.rb`
- **Done quand**   : sur un jeu d'événements fabriqué, les chiffres des critères Gherkin Activation, Rétention (J7 = 30 %, « 3 sur 10 », cohorte jeune vide) et Revenu sortent ; le rollup rejoué ne double rien ; la requête de l'écran émet ≤ 15 requêtes et, sur un jeu de 1 M d'événements, répond en ≤ 400 ms (mesure écrite dans le journal)

## Lot G — L'écran de l'équipe

- **Couche**       : delivery + ui
- **Fichiers**     : `app/controllers/teams/dashboards_controller.rb` *(remplace le contenu de Pilotage ; ancienne adresse de Croissance redirigée)*
                     `app/controllers/teams/growth_controller.rb` *(devient une redirection)*
                     `app/views/teams/dashboards/show.html.erb` · `_filters.html.erb` · `_tiles.html.erb` · `_funnel.html.erb` · `_cohorts.html.erb` · `_schools.html.erb`
                     `app/helpers/teams/aarrr_helper.rb` · `config/locales/analytics/dashboard.fr.yml`
- **Dépend de**    : Lot F
- **Test associé** : `test/controllers/teams/dashboards_controller_test.rb` *(accès : équipe oui ; direction, enseignant, élève, parent → 404 ; redirections)* · `test/system/teams/aarrr_dashboard_test.rb` *(parcours nominal + période sans données)*
- **Done quand**   : conforme à UDR-XXXX-tableau-de-bord-aarrr ; changer la période ne recharge que `aarrr_content` ; `/teams/growth` redirige avec la période ; captures à 390 px et ordinateur envoyées au porteur

## Lot H — Reprise de l'historique

- **Couche**       : infrastructure
- **Fichiers**     : `app/infrastructure/queries/analytics/backfill_events.rb` *(lit `users`, `essential_reads`, `exercise_sessions`, `classroom_assignments`, `classrooms`, `referrals`, `referral_shares`, `billing_activation_cards`, `billing_remittances`, `push_deliveries`, `growth_visits`, `signup_attributions`, `login_attempts` ; construit les 21 événements avec les mêmes `dedup_key` que les lots A–E, `backfilled: true`)*
                     `lib/tasks/analytics_backfill.rake`
- **Dépend de**    : Lot A, B, C, E *(clés de dédoublonnage communes)*
- **Test associé** : `test/infrastructure/queries/analytics/backfill_events_test.rb`
- **Done quand**   : la reprise lancée deux fois laisse exactement un événement par fait ; un fait déjà journalisé en direct n'est pas doublé ; lots de 5 000 lignes, reprenable, durée mesurée sur la copie de Develop et écrite dans le journal

## Lot I — Retrait des anciens écrans

- **Couche**       : delivery + ui
- **Fichiers**     : `app/views/teams/dashboards/` *(partials de l'ancien Pilotage)* · `app/views/teams/growth/` · `app/infrastructure/queries/school/team_dashboard_query.rb` · `app/infrastructure/queries/identity/growth_metrics_query.rb` · `app/infrastructure/queries/identity/growth_activity_query.rb` · `app/infrastructure/queries/identity/student_funnel_query.rb` · `app/infrastructure/queries/classroom/signup_k_factor_query.rb` *(et leurs tests ; les queries encore utilisées ailleurs restent)* · `config/routes/teams.rb`
- **Dépend de**    : Lot G *(et recette de l'équipe sur Develop)*
- **Test associé** : `test/controllers/teams/legacy_routes_test.rb` · suite complète au vert sans les fichiers retirés
- **Done quand**   : aucune référence aux anciennes queries ne subsiste (`grep`), les anciennes adresses redirigent toujours, la CI est verte

---

## Volumétrie et performances

| Grandeur | Hypothèse haute (10× aujourd'hui) | Conséquence de conception |
|---|---|---|
| Élèves / actifs par jour | 100 000 / 15 000 | `active_day` = 1 ligne par actif et par jour |
| Événements par jour / par an | ~180 000 / ~65 M | pas de partitionnement en V1, réexamen à 50 M lignes ; purge à 25 mois |
| Écriture | 1 INSERT, ≤ 3 ms, dans la transaction du geste | savepoint + `ON CONFLICT DO NOTHING` ; échec signalé, geste préservé |
| Rollup d'un jour | `INSERT … SELECT … GROUP BY` sur ~180 000 lignes | ≤ 60 s, 1 h 10 Abidjan, rejouable |
| Écran, 90 j, tous établissements | ≤ 15 requêtes, ≤ 400 ms p95 | tuiles/entonnoir/tableau depuis les agrégats ; distincts via index `(user_id, name, occurred_on)` ; cache 10 min par filtre ; cohortes en cadre paresseux |
| Reprise | ~312 000 séances + lectures + inscriptions aujourd'hui | lots de 5 000, hors heures de classe, reprenable |

Détail et justification : ADR-XXXX-journal-evenements-analytics §4.5.

## Décisions ouvertes

> Posées au porteur en un seul `AskUserQuestion` avant tout lancement (`contrat-de-session.md` §2). Recommandation en premier.

- [ ] « Revenu S2 » : le code n'a aucune notion de semestre (une carte vaut jusqu'au 2027-07-31 pour 10 000 F). Que désigne la marche « revenu S2 » de l'entonnoir ? — options : élèves qui ont dépassé la période gratuite de 7 jours (concernés par la carte), élèves actifs au second semestre, autre ; recommandé : élèves qui ont dépassé la période gratuite (c'est la règle de `Access`)
- [ ] Revenu compté au mois d'activation ou au mois de reversement ? — options : activation, reversement ; recommandé : activation (reversement visible à part dans la caisse)
- [ ] Durée de conservation du journal brut — options : 13 mois, 25 mois, sans limite ; recommandé : 25 mois (deux rentrées scolaires comparables), agrégats sans limite
- [ ] Mention d'information sur le cookie d'origine de 400 jours — options : ligne dans la politique de confidentialité seulement, bandeau à la première visite ; recommandé : ligne dans la politique (cookie technique de mesure, sans identité)
- [ ] Activation enseignant : « ≥ 5 élèves distincts l'ayant fait sous 14 j » compte-t-il seulement le premier devoir ? — options : premier devoir seulement, n'importe quel devoir des 14 premiers jours ; recommandé : premier devoir seulement (définition plus stricte, plus lisible)
- [ ] Exclure les robots des visites publiques (agent déclaré) — options : oui, non ; recommandé : oui
- [ ] Remplacer Pilotage et Croissance au Lot G, ou garder l'ancien écran accessible jusqu'à la recette (Lot I plus tard) — options : G remplace et I nettoie après recette ; G ajoute et I remplace ; recommandé : G remplace, anciennes adresses redirigent

## Vérification de collision

> Ligne par fichier partagé. Les fichiers de use case et de contrôleur sont répartis : aucun n'apparaît dans deux lots parallèles.

| Fichier | Lot propriétaire |
|---|---|
| `config/routes.rb`, `config/routes/teams.rb` (ajouts) | Lot 0 ; retrait des anciennes routes : Lot I (séquentiel, après G) |
| `config/locales/analytics/shared.fr.yml` | Lot 0 |
| `config/locales/analytics/dashboard.fr.yml` | Lot G |
| `app/helpers/navigation_helper.rb` | Lot 0 |
| `db/migrate/*`, `db/schema.rb` | Lot 0 |
| `config/recurring.yml` | Lot F |
| `app/controllers/concerns/growth_arrival.rb` | Lot B |
| `app/domain/use_cases/classroom/register_student.rb`, `identity/register_teacher.rb`, `identity/enter_by_number.rb`, `classroom/join_as_student.rb` | Lot B |
| `app/domain/use_cases/identity/authenticate.rb` | Lot A |
| `app/domain/use_cases/identity/record_app_open.rb`, `identity/record_referral_share.rb`, `identity/vouch_for_teacher.rb` | Lot D, Lot C, Lot C (fichiers distincts) |
| `app/controllers/homepage_controller.rb` | Lot D *(le concern d'arrivée du Lot B n'y touche pas : il est inclus par `application_controller`)* |
| `app/controllers/teams/dashboards_controller.rb`, `teams/growth_controller.rb` | Lot G |
| `app/infrastructure/queries/school/team_dashboard_query.rb` et autres anciennes queries | Lot I |

Contrôle mécanique à rejouer avant lancement : `awk '/^## Vérification de collision/{exit} 1' docs/chantiers/dashboard-aarrr/plan.md | grep -oE '(app|test|config|db|lib)/[A-Za-z0-9_/.-]+\.(rb|erb|yml|js)' | sort | uniq -d`.

## Portes de sortie

- [ ] `memo.md` complet, section `Hors périmètre` non vide
- [ ] Grill fait : ≥ 1 ligne dans `Ce que le grill a révélé`
- [ ] `prd.md` : critères d'acceptation en Gherkin, tous testables
- [ ] ADR écrit si un port / une table / un contrat apparaît, nommé `XXXX-<slug>.md` (numéro et index posés à la clôture)
- [ ] UDR écrite pour **chaque** vue créée ou modifiée, nommée `XXXX-<slug>.md` (numéro et index posés à la clôture)
- [ ] `plan.md` : 4 champs par lot, tableau de collision rempli
- [ ] Lot 0 mergé et ports gelés avant tout lot parallèle
- [ ] Chaque critère d'acceptation a son test, écrit avant le code et rouge d'abord
- [ ] En-tête HITL sur chaque fichier créé dans `app/`
- [ ] Un rôle distinct a exécuté le parcours nominal + un chemin d'erreur
- [ ] Pureté domaine · rubocop · tests · brakeman : au vert
- [ ] PR unique vers `Develop`, référençant chantier + ADR + UDR
- [ ] `journal.md` clos (dérapages, dette, chantiers de suivi)
- [ ] Captures du tableau à 390 px et ordinateur envoyées au porteur (jamais commitées)
