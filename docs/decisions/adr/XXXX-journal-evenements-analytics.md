# ADR-XXXX : Les faits d'usage s'écrivent dans un journal d'événements serveur, lu par des agrégats quotidiens
<!-- index
titre: Journal d'événements d'usage (contexte analytics) et agrégats quotidiens
statut: Proposé
problematique: les indicateurs AARRR sont reconstruits à la lecture depuis les tables métier et ce qui n'est pas une ligne métier n'est pas mesuré
-->

| | |
|---|---|
| **Statut** | Proposé |
| **Date** | 2026-12-02 |
| **Chantier** | `docs/chantiers/dashboard-aarrr` |
| **Remplace** | ADR-0062 (indicateurs lus en direct), pour l'écran de l'équipe ; amende ADR-0049 §4 (« mesure à partir des données métier ») |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

Les écrans Pilotage (ADR-0062) et Croissance (PR #737) recalculent chaque indicateur à la lecture à partir des tables métier (comptes, lectures, séances, devoirs). Trois limites ([inventaire](../../chantiers/dashboard-aarrr/inventaire.md) §4) :

1. Ce qui n'est pas une ligne métier n'existe pas : visite hors cinq pages, ouverture d'une notification, installation de l'application, invitation ouverte, inscription commencée.
2. Les valeurs dérivées (médaille d'une séance, dernière activité) n'ont pas d'historique ; une règle qui change réécrit le passé.
3. Chaque indicateur relit des tables qui grossissent (40 000 élèves et 312 000 séances mesurés au chantier `cache-ecrans-lourds`) ; la rétention par cohorte quotidienne sur 90 jours n'est pas tenable en direct.

Le porteur refuse tout outil externe (ADR-0049 reste en vigueur : aucun script tiers, aucune IP).

## 2. Moteurs de décision

- Aucune donnée personnelle hors des tables métier ; le journal ne contient que des identifiants internes.
- Un geste d'élève (inscription, exercice) ne doit jamais échouer à cause de la mesure.
- Écran de l'équipe ≤ 400 ms (p95) sur 90 jours, tous établissements, à 10× le volume actuel.
- Domaine pur (règle d'or 1) : le journal est un port, injecté comme le journal d'audit.
- Coût d'écriture borné : 1 INSERT par fait, dans la transaction du geste.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — Continuer à reconstruire à la lecture | Rien à écrire ; pas de doublon de vérité | Ne mesure pas les faits sans ligne métier ; cohortes trop lentes ; pas d'historique |
| B — Outil externe (PostHog, Matomo, Plausible) | Écrans tout faits | Refus du porteur ; script tiers interdit par ADR-0049 ; données d'élèves mineurs hors de Lnclass |
| C — Réutiliser `audit_events` | Port et table existent | Finalité différente (sécurité, IP effacée par lot, actions libres) ; mélanger gonflerait l'audit et sa purge |
| D — Une table par fait (visites, installations, ouvertures…) | Schéma typé | 21 tables, 21 repositories ; chaque indicateur ajoute une migration |
| **E — Un journal unique, append-only, propriétés jsonb validées par le domaine, + agrégats quotidiens** | Un port, une table, un index d'unicité ; les écrans lisent des agrégats | Retenue |

## 4. Décision

> **Nous créons un contexte borné `analytics`. Les use cases écrivent chaque fait d'usage, par un port `Ports::Analytics::EventLogPort` injecté en `event_log:`, dans une seule table `analytics_events`, append-only, sans donnée personnelle. Un job nocturne agrège chaque jour d'Abidjan dans `analytics_daily_counts`. L'écran AARRR lit les agrégats pour les jours clos et le journal pour le jour en cours.**

### 4.1 Table `analytics_events`

| Colonne | Type | Règle |
|---|---|---|
| `id` | bigint | |
| `name` | varchar(32), NOT NULL | CHECK dans la liste des 21 noms (§4.3) |
| `user_id` | bigint, NULL | id interne ; NULL pour une visite anonyme ; **pas de clé étrangère** (le journal survit à la suppression) |
| `visitor_id` | uuid, NULL | identifiant aléatoire du cookie d'origine (ADR-XXXX-attribution-premier-contact) |
| `role` | varchar(16), NULL | student, teacher, school_admin, team, NULL (anonyme) |
| `school_id`, `classroom_id` | bigint, NULL | contexte du fait, pas rattachement principal ; pas de clé étrangère |
| `occurred_at` | timestamptz, NOT NULL | |
| `occurred_on` | date, NOT NULL | jour d'**Abidjan** du fait (UTC+0, sans heure d'été : `occurred_at::date` en UTC, écrit explicitement) |
| `properties` | jsonb, NOT NULL, `{}` | clés autorisées par nom (§4.3), valeurs scalaires, ≤ 1 Ko |
| `dedup_key` | varchar(80), NULL | clé d'unicité métier |
| `backfilled` | boolean, NOT NULL, false | vrai pour la reprise d'historique |

Index :

- `UNIQUE (name, dedup_key) WHERE dedup_key IS NOT NULL` — dédoublonnage (`INSERT … ON CONFLICT DO NOTHING`).
- `(name, occurred_on)` — comptes par jour, agrégation, reprise.
- `(user_id, name, occurred_on) WHERE user_id IS NOT NULL` — cohortes, activation.
- `BRIN (occurred_at)` — parcours temporels, quelques Ko.

**Pas de partitionnement, et pourquoi** (conservation sans limite décidée par le porteur le 2026-12-02) : (1) la clé d'unicité `(name, dedup_key)` ne peut pas exister entre partitions sans y inclure la date, ce qui casserait le dédoublonnage entre jours (`card:<id>:on`, `signup_completed` par utilisateur) ; (2) `schema.rb` ne sait pas décrire des partitions (il faudrait `structure.sql`). La table grandit donc sans limite, et la latence ne dépend pas de sa taille : chaque lecture passe par un index borné par jour (`(name, occurred_on)`, `(user_id, name, occurred_on)`) et le BRIN sur `occurred_at` ne coûte que quelques Ko. Ce que la taille coûte : disque, `VACUUM`, sauvegardes. **Si la table dépasse 300 M de lignes** (environ 5 ans au volume haut), on sépare la clé d'unicité dans une table `analytics_event_keys` et on partitionne par mois : chantier de suivi, réexamen mensuel par `script/mesure/sobriete`.

### 4.2 Table `analytics_daily_counts`

`(day date, name, role, school_id, classroom_id, source varchar(24), events integer, users integer)`, `UNIQUE (day, name, role, school_id, classroom_id, source) NULLS NOT DISTINCT`. `users` = utilisateurs distincts **dans la journée** ; un compte distinct sur une période se lit dans le journal (`active_day`, une ligne par utilisateur et jour). Écrite par `Analytics::RollupDailyCountsJob` à 1 h 10 (Abidjan) pour J−1, rejouable (DELETE puis INSERT du jour, dans une transaction).

### 4.3 Les 21 événements

| Nom | Écrit par | `dedup_key` | Propriétés autorisées |
|---|---|---|---|
| `visit_landed` | concern d'arrivée, toute page publique GET html non connectée | — (1 par visiteur et 30 min) | `source`, `campaign`, `page` |
| `signup_started` | premier écran d'inscription (élève, enseignant) | `visitor:<uuid>:<role>:<jour>` | `source`, `flow` |
| `signup_completed` | `RegisterStudent`, `EnterByNumber`, `RegisterTeacher` | `user:<id>` | `source`, `campaign`, `flow` |
| `classroom_joined` | `JoinAsStudent`, `RegisterStudent` | `join:<user>:<classroom>` | `source` |
| `login_succeeded` | `Authenticate` | — | `kind` |
| `lesson_read` | `RecordEssentialRead` (première lecture seulement) | `read:<user>:<essential>` | `course_id`, `level` |
| `exercise_started` | `StartExerciseSession` | `start:<session public_id>` | `exercise_id`, `assigned` (bool), `kind` |
| `exercise_completed` | `CloseExerciseSession` | `done:<session public_id>` | `exercise_id`, `medal`, `score`, `duration_s`, `assigned` |
| `class_created` | `CreateClassroom` | `class:<id>` | `level` |
| `assignment_created` | `AssignExerciseBatch` (une par classe) | `assign:<batch>:<classroom>` | `exercises` (nombre) |
| `active_day` | premier geste qui compte du jour (lecture, réponse ; enseignant : devoir donné) | `active:<user>:<jour>` | — |
| `app_opened` | `RecordAppOpen` | `open:<user>:<canal>:<jour>` | `channel` (app, android) |
| `pwa_installed` | point d'entrée navigateur (`appinstalled`) | `install:<user ou visitor>` | `platform` |
| `push_sent` | `DeliverPushNotifications` (statut delivered) | `push:<delivery id>` | `motive` |
| `push_opened` | clic de notification (paramètre de l'URL ouverte) | `pushopen:<delivery id>` | `motive` |
| `share_clicked` | `RecordReferralShare` | — | `channel` |
| `invite_opened` | page d'invitation ouverte (lien enseignant, code élève, QR) | `invite:<visitor>:<code>` | `kind` |
| `referral_signup` | `RegisterTeacher` / `VouchForTeacher` (parrain), `RegisterStudent` (invitant élève) | `referral:<user>` | `source`, `inviter_role` |
| `card_activated` | `ActivateCard` | `card:<card public_id>:on` | `price_xof` |
| `card_cancelled` | `CancelCard` (si la carte était activée) | `card:<card public_id>:off` | `price_xof` (montant retiré) |
| `remittance_recorded` | `RecordRemittance` | `remit:<id>` | `amount_xof` |

Interdits dans `properties` (vérifié par l'entité, test dédié) : nom, numéro, code de carte, code d'invitation en clair, IP, agent utilisateur, texte de réponse. Le montant est **figé** à l'écriture : un changement de prix ne réécrit pas le passé.

### 4.4 Écriture

- Le port a deux méthodes : `record(event:)` → `true | false` et `record_many(events:)` → Integer (reprise). L'entité `Entities::Analytics::Event` valide le nom et les clés (ArgumentError sinon : c'est une erreur de programmation, elle doit casser les tests).
- Le repository écrit dans un **savepoint** (`transaction(requires_new: true)`) avec `ON CONFLICT DO NOTHING` : un échec SQL n'annule pas la transaction du geste. Il est signalé par `Rails.error.report(…, context: { event: name })` et le repository rend `false`. Écart assumé à la règle « pas d'échec avalé » : borné à cet adaptateur, visible dans le rapport d'erreurs, testé.
- Dans la transaction du geste : si le geste est annulé, son événement l'est aussi (pas d'événement fantôme).
- `active_day` : `Entities::Analytics::Event.active_day(user_id:, role:, school_id:, at:)` construit l'événement ; tout use case « qui compte » l'écrit en plus du sien, la clé d'unicité fait le reste.

### 4.5 Volumétrie et performances

Hypothèse haute (10× aujourd'hui) : 100 000 élèves, 15 000 actifs par jour, ~12 événements par actif et par jour.

| Grandeur | Estimation |
|---|---|
| Événements par jour | ~180 000 (dont 15 000 `active_day`) |
| Par an | ~65 M lignes, ~11 Go index compris |
| Agrégats par an | ~365 × 21 noms × ~2 000 combinaisons établissement/classe actives ≈ 15 M lignes au pire ; ~1 M en pratique (combinaisons non nulles) |
| Écriture d'un événement | 1 INSERT, 4 index, < 3 ms |
| Rollup d'un jour | 1 `INSERT … SELECT … GROUP BY` sur ~180 000 lignes via `(name, occurred_on)` : < 10 s |

Budget de l'écran (≤ 15 requêtes, ≤ 400 ms p95) :

| Bloc | Lit | Coût attendu |
|---|---|---|
| Tuiles, entonnoir, tableau par établissement | `analytics_daily_counts` sur la période + journal du jour | sommes groupées, < 50 ms |
| Utilisateurs distincts sur la période (actifs, activés) | `active_day` / `exercise_completed` par `(name, occurred_on)` puis `DISTINCT user_id` | 90 j × 15 000 = 1,35 M lignes en index seul : ~150 ms ; mis en cache 10 min par filtre (`Rails.cache`, clé = filtres + jour) |
| Cohortes | `signup_completed` × `active_day` par `(user_id, name, occurred_on)` | 90 cohortes × ≤ 1 000 inscrits/jour : < 200 ms, chargées dans un cadre Turbo paresseux |

Conservation : **sans limite**, journal brut comme agrégats (décision du porteur, 2026-12-02) ; aucun job de purge. Disque : ~11 Go par an au volume haut, à surveiller.

### 4.6 Table `analytics_student_facts` (agrégat par élève, Lot K)

Mesure du 2026-12-02 à 1 M d'événements, 90 jours, tous établissements, à froid : 2,1 à 2,5 s (tuiles ~290 ms, entonnoir ~360, établissements ~360, cohortes par semaine ~690). Cause : chaque indicateur d'élève sondait les événements de 100 000 inscrits (`exercise_completed`, `active_day`, `lesson_read`…). Décision du porteur : un agrégat par élève, à côté des agrégats quotidiens.

`(user_id UNIQUE, school_id, classroom_id, signed_up_on, signed_up_at, first_lesson_on, first_exercise_on, activated, active_week_2, active_day_7, card_activated_on, last_active_on, active_offsets integer[], active_weeks integer[])`. Une ligne par élève ayant un `signup_completed` de rôle élève (le premier fait foi). `activated` = un exercice terminé dans les 7 jours de l'inscription ; `active_week_2` = un `active_day` aux jours 8 à 14 ; `active_day_7` = actif exactement à J7 ; `active_offsets` / `active_weeks` = jours (1 à 90) et semaines (1 à 12) actifs en décalage de l'inscription, que les cohortes lisent.

- **Écriture** : `RollupDailyCounts#call(day:)` (donc le job de 1 h 10 et la reprise `BackfillEvents`, qui l'appellent) recalcule, dans la même transaction que les agrégats quotidiens, les élèves ayant un événement ce jour-là, d'après les événements jusqu'au dernier jour agrégé (jamais en arrière : un rejeu d'un vieux jour ne défait rien). Recalcul complet par élève, pas d'incrément : rejouable et idempotent.
- **Lecture** (`StudentFacts.cte`) : les faits, sauf pour les élèves qui ont un événement plus récent que le dernier jour agrégé, recalculés depuis le journal par la même requête (le jour en cours ; avant tout rollup, tous). Les chiffres du jour restent donc à jour et ne dépendent pas de la fraîcheur de l'agrégat.
- **Périmètre** : tuiles Activation et Rétention, entonnoir, entonnoir par classe, tableau par établissement (inscrits, activés), cohortes, tous pour les élèves. Les enseignants (activation par assignation) restent lus dans le journal. Les tuiles Acquisition, Parrainage, Revenu et les compteurs du tableau (actifs 7 j, parrainages, revenu) restent sur les agrégats quotidiens et le journal : petites plages ou noms rares.
- **Écart de définition, voulu** : un fait de l'élève est compté à partir du jour de son inscription ; avant, un événement daté entre le début de la période et l'inscription était compté (impossible dans les données réelles : on lit, répond ou est actif après s'être inscrit).
- **Mesure après** (jeu de 1 M d'événements, 90 jours, tous établissements, à froid, base de test) : avec un jour en cours normal (~11 000 événements non agrégés) tuiles ~280 ms, entonnoir ~200, cohortes par semaine ~320, établissements ~150 (somme des quatre blocs ~950 ms, contre ~1,9 s avant) ; avec le jeu du script tel quel, où 23 % des événements tombent sur le jour en cours (230 000 événements non agrégés, 75 % des élèves touchés), 0,7 à 1,4 s par bloc : le complément du jour en cours coûte alors plus que l'agrégat. Le budget de 400 ms tient par bloc, pas pour la somme des quatre.
- **JIT coupé** pour ces requêtes (`SET LOCAL jit = off`) : la compilation JIT de PostgreSQL ajoutait ~0,5 s à la première exécution d'une requête à fort coût estimé (608 ms avec, 55 ms sans).
- **Mise en service** : la table se remplit par le rollup ; une fois, rejouer le rollup depuis le premier jour (reprise `analytics:backfill` avec agrégation, ou `Analytics::RollupDailyCountsJob.perform_now(jour)` pour chaque jour). Entre-temps, les élèves sans fait sont lus dans le journal (complément du jour en cours), donc justes mais lents. L'agrégat est mis à jour par UPDATE : compter sur l'autovacuum.
- **Pas de clé étrangère** vers `users`, comme le journal : l'agrégat survit au compte. Table neuve, migration sans retrait ni copie. Exception voulue : la table ne contient aucune donnée personnelle (pas de nom, ni contact) ; elle suivra la future règle d'effacement du journal `analytics_events` (aujourd'hui rien n'est purgé).

## 5. Conséquences

### 🟢 Positives

- Les 21 faits ont une source unique, datée, figée ; une règle qui change ne réécrit plus le passé.
- Les faits sans ligne métier (installation, ouverture de notification, invitation ouverte, inscription commencée) deviennent mesurables.
- L'écran tient à 10× le volume sans dénormaliser les tables métier.

### 🔴 Coûts consentis

- Deux sources de vérité pour les faits déjà en base (séance terminée existe en métier et dans le journal) ; la reprise doit les aligner, et un écart reste possible si une écriture échoue (signalée, non rejouée automatiquement).
- ~11 Go par an à 10× le volume, sans purge : le disque, les sauvegardes et le `VACUUM` croissent sans limite ; la mesure mensuelle suit la taille.
- Chaque use case concerné reçoit un nouveau paramètre `event_log:` et son contrôleur le câble : ~20 fichiers touchés.
- Les chiffres des jours clos ont jusqu'à 25 heures de retard s'il faut attendre le rollup ; l'écran le dit (« arrêtés au… »).
- Un échec d'écriture est avalé côté utilisateur (signalé seulement) : écart conscient à la règle des échecs silencieux.
- Les événements sans historique (`push_opened`, `pwa_installed`, `invite_opened`, `signup_started`, `visit_landed` hors cinq pages) partent de zéro à la mise en service.

## 6. Notes d'implémentation

Le port suit le modèle du journal d'audit (`app/domain/ports/identity/audit_log_port.rb`) :

```ruby
# app/domain/ports/analytics/event_log_port.rb
module Ports
  module Analytics
    module EventLogPort
      # Arguments nommés (test/domain/ports/ports_shape_test.rb). event : Entities::Analytics::Event (nom et propriétés déjà validés). Doublon (name, dedup_key) ignoré.
      # → true si écrit ou déjà présent, false si l'écriture a échoué (signalée par Rails.error.report)
      def record(event:)
        raise NotImplementedError, "#{self.class} doit implémenter #record"
      end

      # Reprise d'historique : un seul INSERT … ON CONFLICT DO NOTHING par lot. → Integer (lignes écrites)
      def record_many(events:)
        raise NotImplementedError, "#{self.class} doit implémenter #record_many"
      end
    end
  end
end
```

Injection, comme `audit_log:` dans `app/domain/use_cases/billing/activate_card.rb` :

```ruby
def initialize(cards:, audit_log:, event_log:, clock:)
# …
@event_log.record(event: Entities::Analytics::Event.new(name: "card_activated", user_id: student_id, role: "student",
                                                 school_id:, occurred_at: now, dedup_key: "card:#{card.public_id}:on",
                                                 properties: { price_xof: card.price_xof }))
```

Les tests de use case reçoivent un `FakeEventLog` (Lot 0) qui garde les événements en mémoire.

## 7. Comment vérifier que la décision est respectée

- `test/domain/entities/analytics/event_test.rb` : nom hors liste, clé non autorisée, valeur non scalaire, propriété interdite (`phone`, `name`, `code`, `ip`) → ArgumentError.
- `test/infrastructure/repositories/analytics/event_log_repository_test.rb` : doublon ignoré ; échec SQL → `false`, transaction englobante intacte, `Rails.error` reçoit le rapport.
- `test/guards/analytics_events_guard_test.rb` : la contrainte CHECK de la table et `Entities::Analytics::Event::NAMES` ont la même liste.
- `test/infrastructure/queries/analytics/aarrr_query_test.rb` : nombre de requêtes de l'écran ≤ 15 (`assert_queries_count`).
- Réexamen du partitionnement quand `analytics_events` dépasse 300 M de lignes (mesure mensuelle `script/mesure/sobriete`, ligne ajoutée au Lot 0).
