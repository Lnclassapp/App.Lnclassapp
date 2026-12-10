# ADR-XXXX : Un agrégat quotidien d'activité (DAU, WAU, MAU, séries horaires) et un fait par enseignant
<!-- index
titre: Agrégat d'activité quotidienne
statut: Accepté
problematique: l'onglet Activité veut DAU, WAU, MAU, l'heure d'hier et la rétention J+n des enseignants sans lire le journal brut au-delà du jour
-->

| | |
|---|---|
| **Statut** | Accepté |
| **Date** | 2026-12-10 |
| **Chantier** | `docs/chantiers/cockpit-activite` |
| **Remplace** | — (amende ADR-0151 §4.2 et §4.6) |
| **Remplacé par** | — |

---

## 1. Contexte et problématique

L'onglet « Activité » du Cockpit (décision du porteur du 2026-12-10) affiche : les actifs du jour par rôle comparés à hier et à J-7 **à la même heure** ; DAU, WAU (7 jours glissants) et MAU (30 jours glissants) jour par jour sur une période choisie jusqu'à 366 jours, filtrés par rôle et établissement ; la rétention à J1, J2, J7, J14, J30 d'une cohorte d'inscription, élèves et enseignants.

Ce qui existe :

- `analytics_daily_counts` (ADR-0151 §4.2) : `users` = comptes distincts **dans la journée** par nom, rôle, établissement, classe, source. Il donne le DAU, pas le WAU ni le MAU (un compte distinct sur 7 ou 30 jours ne s'additionne pas), ni l'heure.
- `analytics_weekly_actives` (ADR-0154 §4.3.5) : une ligne par compte et semaine scolaire (lundi–dimanche). Pas de fenêtre glissante.
- `analytics_student_facts.active_offsets` (ADR-0151 §4.6) : jours actifs relatifs à l'inscription, élèves seulement.
- Règle du PRD `pilotage-produit` et de l'UDR-0201 : aucun onglet du Cockpit ne lit le journal brut au-delà du jour en cours ; ≤ 400 ms p95 par bloc.

Lire le MAU en direct, c'est compter les comptes distincts sur ~450 000 lignes `active_day` par jour affiché au volume haut (15 000 actifs par jour × 30) : 90 points de courbe font 40 M de lignes lues. Intenable. « Hier à 14 h » demande l'heure des faits d'hier : le journal brut d'hier, interdit.

Constat du cadrage : le journal **n'est pas purgé** (ADR-0151 §4.5, décision du porteur du 2026-12-02). Un MAU calculé la nuit et gardé reste exact, même si une purge à 90 jours vient un jour.

## 2. Moteurs de décision

- ≤ 400 ms p95 par bloc sur 366 jours, tous établissements, au volume haut.
- Le journal brut lu pour le jour en cours seulement.
- Une seule définition de l'actif par rôle, partagée avec le Cockpit (l'enseignant actif de l'ADR-0154 §4.3.5).
- Le total « tous établissements » ne double pas un compte qui a changé d'établissement.
- Aucune donnée personnelle de plus que l'existant ; ce qui porte un `user_id` s'efface avec le compte.
- Rejouable et rattrapable comme le cumul existant.

## 3. Options envisagées

| Option | Pourquoi elle tenait la route | Pourquoi elle a été écartée |
|---|---|---|
| A — Lire le journal en direct (fenêtres glissantes en SQL) | Aucune table | 40 M de lignes pour 90 points ; enfreint « journal du jour seulement » ; hier à la même heure impossible sans le journal d'hier |
| B — WAU et MAU approchés par `analytics_weekly_actives` | Table existante | Semaines calées sur le lundi, pas de fenêtre glissante ; le MAU par union de 4 à 5 semaines déborde de 30 jours ; pas de direction, pas d'heure |
| C — Une ligne par compte et par jour actif (copie mince du journal) | Simple, rejouable | Même volume que `active_day` (5,5 M de lignes par an) ; les fenêtres glissantes restent à calculer à la lecture |
| D — **Un agrégat de comptes par jour, rôle et établissement (DAU, WAU, MAU et trois séries horaires), plus un fait par enseignant pour la rétention J+n** | Lecture : une ligne par jour et par rôle ; tout est précalculé la nuit ; aucune donnée personnelle dans l'agrégat de comptes | Le cumul nocturne relit 30 jours d'actifs par jour agrégé ; une table de plus à effacer (le fait enseignant) |
| E — Rétention enseignants dans un agrégat de comptes par cohorte et décalage | Aucun `user_id` | Logique différente de celle des élèves (`active_offsets`) : deux chemins de lecture pour un même bloc ; rattrapage plus fragile |

## 4. Décision

> **Nous ajoutons deux tables écrites par le cumul nocturne existant : `analytics_daily_actives` (comptes par jour, rôle et établissement : DAU, WAU, MAU et trois séries horaires cumulées) et `analytics_teacher_facts` (jours actifs relatifs à l'inscription de chaque enseignant, sur le modèle d'`analytics_student_facts`). L'onglet Activité lit ces agrégats pour les jours clos et le journal pour le jour en cours seulement.**

### 4.1 Table `analytics_daily_actives`

| Colonne | Type | Rôle |
|---|---|---|
| `day` | date, NOT NULL | jour d'Abidjan (UTC) |
| `role` | varchar(16), NOT NULL, `student`, `teacher` ou `school_admin` (contrainte) | |
| `school_id` | bigint, NULL | établissement du fait ; NULL = sans établissement, ou ligne « tous » |
| `all_schools` | boolean, NOT NULL | vrai pour la ligne « tous établissements » (compte distinct sur l'ensemble, jamais la somme) |
| `dau`, `wau`, `mau` | integer, NOT NULL, 0 | actifs le jour ; sur les 7 jours finissant le jour ; sur les 30 jours finissant le jour |
| `actives_by_hour` | integer[24], NOT NULL | cumul des actifs distincts à la fin de chaque heure (index 0 = fin de 0 h 59) |
| `signups_by_hour` | integer[24], NOT NULL | cumul des `signup_completed` du rôle |
| `exercises_by_hour` | integer[24], NOT NULL | cumul des `exercise_completed` (élèves ; zéros ailleurs) |

`UNIQUE (day, role, school_id, all_schools) NULLS NOT DISTINCT` ; index `(all_schools, role, day)` et `(school_id, role, day)`. Pas de clé étrangère (comme le journal). Aucune donnée personnelle.

Index partiel ajouté au journal : `analytics_events (occurred_on, user_id) WHERE role = 'school_admin'` (les faits de direction sont rares : l'index pèse quelques Ko et sert au cumul comme au jour en cours).

**Actif d'un rôle** (`Entities::Analytics::ActivityRules`) : élève = `active_day` ; enseignant = `CockpitRules::TEACHER_ACTIVITY` (`active_day`, `followup_viewed`, `reminder_sent`) ; direction = tout fait au journal de rôle `school_admin`.

Lignes écrites pour le jour J : par rôle, une ligne par établissement ayant un actif sur les 30 jours finissant J (y compris `school_id` NULL), et une ligne `all_schools`. Calcul : un `INSERT … SELECT` par jour, `GROUPING SETS ((role, school_id), (role))` sur les faits actifs de `J − 29` à `J`, `COUNT(DISTINCT user_id) FILTER (WHERE occurred_on = J)`, `… >= J − 6`, tout ; séries horaires par `COUNT(DISTINCT …) FILTER (WHERE occurred_at < J + (h+1) h)` pour h de 0 à 23, assemblées en tableau.

### 4.2 Table `analytics_teacher_facts`

`(user_id bigint UNIQUE NOT NULL, school_id bigint, signed_up_on date NOT NULL, active_offsets integer[] NOT NULL DEFAULT '{}')`, index `(signed_up_on)` et `(school_id, signed_up_on)`. Premier `signup_completed` de rôle `teacher` du compte ; `active_offsets` = jours `TEACHER_ACTIVITY` relatifs à l'inscription, de 1 à 90 (`StudentFacts::MAX_OFFSET`). Effacée par `UsageDataEraser#erase_for` avec le reste.

### 4.3 Écriture

`Queries::Analytics::RollupDailyActives#call(day:)` : en une transaction, supprime les lignes du jour puis les réécrit (rejouable), et recalcule le fait des enseignants qui ont un fait au journal ce jour-là (`ON CONFLICT (user_id) DO UPDATE`). Appelée par `Analytics::RollupDailyCountsJob` après le cumul existant, pour chaque jour de `days_to_roll` **propre à la table** : du dernier jour de `analytics_daily_actives` (rejoué) ou du premier jour du journal, jusqu'à hier. Au premier passage après le déploiement, le job rattrape tout l'historique du journal (au volume actuel : quelques minutes ; au volume haut, une nuit par an d'historique, à surveiller dans `Support et santé`).

### 4.4 Lecture

- **Aujourd'hui** : journal, `occurred_on = aujourd'hui`, compte distinct par rôle (règle 4.1), inscriptions, exercices terminés ; filtre établissement en `WHERE`.
- **Hier et J-7 à la même heure** : `actives_by_hour[h]`, `signups_by_hour[h]`, `exercises_by_hour[h]` de la ligne `all_schools` (ou de l'établissement), h = heure courante d'Abidjan (cumul à la fin de cette heure).
- **Période** : lignes `analytics_daily_actives` des jours de la période, `all_schools` ou `school_id`, somme sur les rôles choisis (un compte n'a qu'un rôle).
- **Rétention** : `analytics_student_facts` ou `analytics_teacher_facts`, cohorte `signed_up_on BETWEEN from AND to` (et `school_id`), `COUNT(*) FILTER (WHERE n = ANY(active_offsets))` pour n de {1, 2, 7, 14, 30} et pour la courbe 1…30. Jours clos seulement : J+n atteint si `to + n ≤ dernier jour agrégé`.

Budget : 4 requêtes de lecture (aujourd'hui, comparaisons, période, rétention) + liste des établissements + horodatage ; chacune bornée par un index sur le jour.

## 5. Conséquences

### 🟢 Positives

- DAU, WAU, MAU exacts pour tout jour agrégé, sans relire le journal ; une purge future du journal ne les change pas.
- La règle « journal du jour seulement » tient, comparaisons horaires comprises.
- Lecture d'une période de 366 jours : ~366 × 3 lignes par filtre.
- Rétention J+n des élèves et des enseignants par le même chemin (`active_offsets`).

### 🔴 Coûts consentis

- Le cumul nocturne relit 30 jours de faits actifs par jour agrégé (~450 000 lignes au volume haut, par l'index `(name, occurred_on)` ; la direction, faute de nom unique, par un index partiel `(occurred_on, user_id) WHERE role = 'school_admin'` ajouté au journal, quelques Ko) : quelques secondes par jour, et un premier rattrapage long.
- ~2 000 établissements actifs × 3 rôles par jour au volume haut : ~2 M de lignes par an, quelques centaines de Mo.
- Une table de plus porte un `user_id` (le fait enseignant) : l'effacement de compte doit la suivre (test dédié).
- La direction « active » est une définition prudente (tout fait au journal) : à confirmer par le porteur ; la changer demande de rejouer l'agrégat.
- La comparaison « à la même heure » prend le cumul à la fin de l'heure en cours : jusqu'à 59 minutes d'avance pour hier et J-7.

## 6. Notes d'implémentation

```ruby
# app/domain/entities/analytics/activity_rules.rb
module Entities
  module Analytics
    module ActivityRules
      ROLES = %w[student teacher school_admin].freeze
      RETENTION_STEPS = [ 1, 2, 7, 14, 30 ].freeze
      WEEK_DAYS = 7
      MONTH_DAYS = 30
      STUDENT_EVENTS = %w[active_day].freeze
      TEACHER_EVENTS = CockpitRules::TEACHER_ACTIVITY
      # school_admin : tout fait au journal de rôle school_admin.
    end
  end
end
```

```ruby
# app/jobs/analytics/rollup_daily_counts_job.rb (extrait)
actives = Queries::Analytics::RollupDailyActives.new
actives.days_to_roll(through: Time.current.utc.to_date - 1).each { actives.call(day: it) }
```

## 7. Comment vérifier que la décision est respectée

- `test/infrastructure/queries/analytics/rollup_daily_actives_test.rb` : DAU, WAU, MAU, séries horaires, ligne « tous établissements » sans double compte, rejeu identique, fait enseignant.
- `test/infrastructure/repositories/analytics/usage_data_eraser_test.rb` : le fait enseignant est effacé.
- `test/controllers/teams/cockpit/activities_controller_test.rb` : la page fait au plus 15 requêtes ; le journal n'est lu que pour `occurred_on = aujourd'hui` (assertion sur les requêtes SQL capturées).
- Mesure dans `prd.md` §7 et le journal du chantier.
