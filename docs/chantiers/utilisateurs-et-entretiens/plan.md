# Plan d'exécution — Utilisateurs et entretiens

> Le nombre d'agents n'est pas décidé ici : il est **égal au nombre de lots sans dépendance en attente**.
> Format des lots gelé dans [`guide/conventions.md`](../../guide/conventions.md#6-format-dun-lot).
> Références : [PRD](prd.md) · ADR-XXXX-temps-passe-et-suivi-des-entretiens · UDR-XXXX-onglet-utilisateurs-du-cockpit.

## Graphe

```
Lot 0 — SOCLE (séquentiel) : tables, entités, ports, policy, routes, onglet
  ↓
  ├─► Lot A « mesurer le temps passé »            ┐ en parallèle
  └─► Lot B « lister et filtrer, 10 à appeler »   ┘
                 ↓
              Lot C « fiche, contacter, suivi d'entretien » (après B : même contrôleur et même fichier de traductions)
```

Dispatch :

```
Vague 1 : Lot 0              → 1 agent
Vague 2 : Lot A ‖ Lot B      → 2 agents, worktrees isolés depuis feature/utilisateurs-et-entretiens
Vague 3 : Lot C              → 1 agent
```

Tout tient dans la journée : une PR vers `Develop`.

---

## Lot 0 — Socle

- **Couche**       : infrastructure + domaine (contrats) + delivery (routes, onglet)
- **Fichiers**     : `db/migrate/*_create_analytics_daily_presences.rb`
                     `db/migrate/*_create_analytics_user_interviews.rb`
                     `db/schema.rb`
                     `app/infrastructure/orm/analytics_daily_presence.rb`
                     `app/infrastructure/orm/analytics_user_interview.rb`
                     `app/domain/entities/analytics/user_usage.rb` (une ligne de liste : `Data.define`)
                     `app/domain/entities/analytics/user_segments.rb` (constantes et règles : nouveaux 7 j, actifs 7 j, inactifs 14 j, jamais activés, gros utilisateurs ≥ 10 jours actifs sur 30 j)
                     `app/domain/entities/analytics/user_interview.rb` (états, notes ≤ 2 000, `contact!`, `interview!`, `write_notes`)
                     `app/domain/ports/analytics/user_usage_read_port.rb`
                     `app/domain/ports/analytics/presence_port.rb`
                     `app/domain/ports/analytics/user_interview_port.rb`
                     `app/domain/policies/analytics/record_presence_policy.rb`
                     `config/routes.rb` (`post "analytics/presence"`)
                     `config/routes/teams.rb` (`teams/dashboard/users`, `teams/dashboard/users/:id`, `patch teams/dashboard/users/:id/interview`)
                     `app/views/teams/cockpit/_tabs.html.erb` (clé `:users`, avant `:health`)
                     `config/locales/teams/cockpit/shared.fr.yml` (libellé d'onglet seulement)
                     `test/fixtures/` éventuels des deux tables
- **Dépend de**    : —
- **Test associé** : `test/domain/entities/analytics/user_segments_test.rb`, `test/domain/entities/analytics/user_interview_test.rb`, `test/domain/policies/analytics/record_presence_policy_test.rb`
- **Done quand**   : les deux tables existent, les contrats (ports, entités) sont gelés, l'onglet « Utilisateurs » est routé (les contrôleurs viennent des lots ; la route peut pointer vers un contrôleur encore absent seulement si aucun test ne la charge — sinon le Lot 0 pose un `UsersController#index` minimal qui rend l'en-tête et les onglets)

Signatures gelées des ports :

```ruby
# Ports::Analytics::PresencePort
def add_beat(user_id:, day:, at:) # → true si 60 s ont été ajoutées, false sinon (écart < 50 s ou plafond)

# Ports::Analytics::UserUsageReadPort
ROLES = %i[students teachers school_admins]
def page(role:, filters:, page:, per: 50, today:)   # → { rows: [Entities::Analytics::UserUsage], total: Integer }
def find(public_id:, today:)                         # → Entities::Analytics::UserUsage | nil (inconnu, anonymisé, équipe → nil)
def recent_events(user_id:, limit: 30)               # → [{ name: String, occurred_at: Time }]
def call_candidates(role:, today:, per_reason: 50)   # → { heavy: [UserUsage], new: [...], dropped: [...] } (avec numéro, non interviewés)
def schools(role:)                                   # → [{ public_id:, name: }]
def classrooms(school_public_id:)                    # → [{ public_id:, name: }]
def measured_since                                   # → Date | nil (premier jour de temps passé)

# Ports::Analytics::UserInterviewPort
def find(user_id:)                                   # → Entities::Analytics::UserInterview | nil
def save(interview)                                  # → Entities::Analytics::UserInterview
```

`filters` : `{ school: public_id|nil, classroom: public_id|nil, segment: Symbol|nil, app: :installed|:not_installed|nil }`, déjà nettoyés par le contrôleur.

---

## Lot A — Mesurer le temps passé

- **Couche**       : domaine + infrastructure + delivery + ui (front)
- **Fichiers**     : `app/domain/use_cases/analytics/record_presence.rb`
                     `app/infrastructure/repositories/analytics/presence_repository.rb`
                     `app/infrastructure/repositories/analytics/usage_data_eraser.rb` (efface aussi temps passé et suivi)
                     `app/jobs/analytics/purge_presences_job.rb` · `config/recurring.yml`
                     `app/controllers/analytics/presences_controller.rb`
                     `app/javascript/controllers/presence_controller.js` (+ enregistrement dans `app/javascript/controllers/index.js` si l'enregistrement n'est pas automatique)
                     `app/views/layouts/application.html.erb` (pose `presence` sur le `<body>` pour élève, enseignant, direction connectés)
                     `docs/decisions/udr/0175-entonnoir-aarrr.md` (amendement « Non mesuré »)
                     `app/views/teams/growth/…` si la puce « temps passé » y est écrite en dur (sinon sa clé I18n dans `config/locales/teams/…growth…`)
- **Dépend de**    : Lot 0
- **Test associé** : `test/domain/use_cases/analytics/record_presence_test.rb`, `test/infrastructure/repositories/analytics/presence_repository_test.rb`, `test/infrastructure/repositories/analytics/usage_data_eraser_test.rb`, `test/jobs/analytics/purge_presences_job_test.rb`, `test/controllers/analytics/presences_controller_test.rb`, `test/system/analytics/presence_test.rb` (battement envoyé seulement onglet visible et après interaction ; horloge du navigateur avancée)
- **Done quand**   : un élève connecté qui touche l'écran voit, une minute plus tard, 60 s ajoutées à sa ligne du jour ; deux onglets n'en ajoutent pas plus ; un visiteur et l'équipe n'écrivent rien ; l'anonymisation efface la ligne

## Lot B — Lister, filtrer et tirer les 10 personnes à appeler

- **Couche**       : domaine + infrastructure + delivery + ui
- **Fichiers**     : `app/domain/use_cases/analytics/list_users.rb`
                     `app/domain/use_cases/analytics/build_call_list.rb`
                     `app/domain/entities/analytics/call_list.rb` (tirage stable : graine = lundi de la semaine ; 4 gros, 3 nouveaux, 3 décrocheurs, mélangés ; complète avec les autres raisons si une raison manque)
                     `app/infrastructure/queries/analytics/user_usage_query.rb`
                     `app/infrastructure/repositories/analytics/user_usage_read_repository.rb`
                     `app/controllers/teams/cockpit/users_controller.rb` (`index`)
                     `app/helpers/teams/cockpit/users_helper.rb` (numéro groupé, durée, dernier jour actif)
                     `app/views/teams/cockpit/users/index.html.erb` · `_filters.html.erb` · `_call_list.html.erb` · `_table.html.erb`
                     `config/locales/teams/cockpit/users.fr.yml`
- **Dépend de**    : Lot 0
- **Test associé** : `test/domain/entities/analytics/call_list_test.rb`, `test/domain/use_cases/analytics/list_users_test.rb`, `test/infrastructure/queries/analytics/user_usage_query_test.rb`, `test/controllers/teams/cockpit/users_controller_test.rb`
- **Done quand**   : un équipier ouvre `/teams/dashboard/users`, voit les élèves avec numéros, filtre par établissement, classe, segment et application, change de rôle, pagine ; la carte « 10 à appeler » est stable dans la semaine ; un enseignant reçoit 404

## Lot C — Fiche, contacter, suivi d'entretien

- **Couche**       : domaine + infrastructure + delivery + ui
- **Fichiers**     : `app/domain/use_cases/analytics/show_user.rb`
                     `app/domain/use_cases/analytics/record_interview_step.rb`
                     `app/domain/entities/analytics/user_activity_label.rb` (nom du fait → clé I18n ; `active_day` masqué ; inconnu → `other`)
                     `app/infrastructure/repositories/analytics/user_interview_repository.rb`
                     `app/controllers/teams/cockpit/users_controller.rb` (`show`, après Lot B)
                     `app/controllers/teams/cockpit/user_interviews_controller.rb`
                     `app/views/teams/cockpit/users/show.html.erb` · `_contact.html.erb` · `_interview.html.erb` · `_activity.html.erb`
                     `app/helpers/teams/cockpit/users_helper.rb` (lien WhatsApp et message, après Lot B)
                     `config/locales/teams/cockpit/users.fr.yml` (après Lot B)
- **Dépend de**    : Lot B (même contrôleur, même helper, mêmes traductions)
- **Test associé** : `test/domain/use_cases/analytics/record_interview_step_test.rb`, `test/domain/use_cases/analytics/show_user_test.rb`, `test/infrastructure/repositories/analytics/user_interview_repository_test.rb`, `test/controllers/teams/cockpit/user_interviews_controller_test.rb`, `test/controllers/teams/cockpit/users_controller_test.rb` (show), `test/system/teams/cockpit/users_test.rb` (parcours nominal : liste → fiche → contacté → entretien fait + notes)
- **Done quand**   : un équipier ouvre une fiche, voit chiffres et 30 actions, les liens « Appeler » et « WhatsApp » portent le bon numéro et l'invitation, marque contacté puis entretien fait avec des notes ; la liste montre le badge ; 2 001 caractères sont refusés

---

## Rattachement des critères d'acceptation (PRD §4)

| Critère | Lot |
|---|---|
| Liste élèves avec numéros, accès refusé, onglet dans la barre, Enseignants/Directions, anonymisés exclus, filtres établissement/classe, élève de deux classes, segments, application, filtre forgé, aucun résultat, colonnes de chiffres, temps non mesuré, pagination, 10 à appeler, moins de 10 candidats | B (onglet dans la barre : 0) |
| Fiche, contacter, suivi, notes trop longues, enseignant ne peut pas écrire le suivi | C |
| Battement +60 s, deux onglets, plafond, refus, rien d'autre gardé, navigateur visible et actif, effacement, purge 90 j | A |

Aucun critère orphelin.

## Décisions ouvertes

Aucune décision bloquante : les décisions du porteur du 2026-12-10 couvrent droits, données et sécurité. Les choix réversibles (seuils des segments, texte d'invitation, conservation, place de l'onglet) sont appliqués en option prudente et listés dans [`journal.md`](journal.md) § À trancher.

## Vérification de collision

| Fichier | Lot propriétaire |
|---|---|
| `config/routes.rb`, `config/routes/teams.rb` | Lot 0 |
| `app/views/teams/cockpit/_tabs.html.erb` | Lot 0 (partagé avec le chantier `cockpit-activite` : intégrer `Develop` avant fusion, garder les deux onglets) |
| `config/locales/teams/cockpit/shared.fr.yml` | Lot 0 |
| `db/schema.rb`, `db/migrate/*` | Lot 0 |
| `app/views/layouts/application.html.erb` | Lot A (seul lot qui le touche) |
| `app/infrastructure/repositories/analytics/usage_data_eraser.rb` | Lot A |
| `config/recurring.yml` | Lot A |
| `app/controllers/teams/cockpit/users_controller.rb` | Lot B puis Lot C (séquentiels, jamais en parallèle) |
| `app/helpers/teams/cockpit/users_helper.rb` | Lot B puis Lot C (séquentiels) |
| `config/locales/teams/cockpit/users.fr.yml` | Lot B puis Lot C (séquentiels) |

## Portes de sortie

- [x] `memo.md` complet, section `Hors périmètre` non vide
- [x] Grill fait : ≥ 1 ligne dans `Ce que le grill a révélé`
- [x] `prd.md` : critères d'acceptation en Gherkin, tous testables
- [x] ADR écrit (deux tables, un point d'entrée navigateur), nommé `XXXX-<slug>.md`
- [x] UDR écrite pour chaque vue créée ou modifiée, nommée `XXXX-<slug>.md`
- [x] `plan.md` : 4 champs par lot, tableau de collision rempli
- [ ] Lot 0 commité et ports gelés avant tout lot parallèle
- [ ] Chaque critère d'acceptation a son test, écrit avant le code et rouge d'abord
- [ ] En-tête HITL sur chaque fichier créé dans `app/`
- [ ] Un rôle distinct a exécuté le parcours nominal + un chemin d'erreur
- [ ] Pureté domaine · rubocop · tests · brakeman : au vert (`bin/ci-quiet`)
- [ ] Revues : `security-reviewer` (policy, route, contrôleur, point d'entrée navigateur), `silent-failure-hunter`, `pr-test-analyzer`
- [ ] Captures 390 px et 1440 px envoyées au porteur (liste, filtres, fiche)
- [ ] `Develop` intégré avant fusion ; onglets « Activité » et « Utilisateurs » tous deux présents
- [ ] PR unique vers `Develop`, prête, assignée à Kamkara007, référençant chantier + ADR + UDR
- [ ] `journal.md` clos (dérapages, dette, chantiers de suivi)

> **Challenger empirique — non négociable.** Un rôle **distinct de celui qui a écrit le code** exécute : il lance les tests, ouvre l'application, refait le parcours nominal *et* un chemin d'erreur, mesure. **Il ne relit pas le code, il le met à l'épreuve.** Un reviewer qui lit du code ne prouve rien.
