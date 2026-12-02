# 🔌 INFRA · Queries::Analytics::StudentFacts
# Rôle : SQL de l'agrégat par élève (analytics_student_facts) : recalcul depuis le journal, écriture du rollup, lecture à jour
# ADR  : XXXX (journal d'événements) §4.6
module Queries
  module Analytics
    # Un fait par élève inscrit : ce que les requêtes AARRR sondaient événement par événement (premières lecture et épreuve, activation à 7 jours,
    # semaine 2, J7, carte, jours actifs relatifs à l'inscription). La même requête `select` sert à écrire (rollup) et à lire (jours pas encore agrégés).
    module StudentFacts
      D = Entities::Analytics::Definitions

      MAX_OFFSET = 90 # plus loin que le Jn le plus lointain des cohortes
      WEEK_STEPS = 12 # semaines S1 à S12 des cohortes
      SOURCE_EVENTS = %w[signup_completed lesson_read exercise_completed active_day card_activated].freeze
      COLUMNS = %w[user_id school_id classroom_id signed_up_on signed_up_at first_lesson_on first_exercise_on activated active_week_2
                   active_day_7 card_activated_on last_active_on active_offsets active_weeks].freeze

      module_function

      # Recalcule les élèves choisis par `filters` (fragment AND … sur analytics_events) d'après les événements jusqu'à `through` (expression SQL).
      # Le premier signup d'un élève fait foi. Colonnes : COLUMNS.
      def select(through:, filters: "")
        exists = ->(name, on, extra = "") do
          "EXISTS (SELECT 1 FROM analytics_events x WHERE x.user_id = s.user_id AND x.name = '#{name}' AND #{on}#{extra})"
        end
        first_on = ->(name) do
          "(SELECT MIN(x.occurred_on) FROM analytics_events x WHERE x.user_id = s.user_id AND x.name = '#{name}' " \
            "AND x.occurred_on BETWEEN s.occurred_on AND #{through})"
        end
        <<~SQL
          SELECT s.user_id, s.school_id, s.classroom_id, s.occurred_on AS signed_up_on, s.occurred_at AS signed_up_at,
                 #{first_on.("lesson_read")} AS first_lesson_on,
                 #{first_on.("exercise_completed")} AS first_exercise_on,
                 #{exists.("exercise_completed", "x.occurred_on BETWEEN s.occurred_on AND #{through}",
                           " AND x.occurred_at BETWEEN s.occurred_at AND s.occurred_at + INTERVAL '#{D::STUDENT_ACTIVATION_DAYS} days'")} AS activated,
                 #{exists.("active_day", "x.occurred_on BETWEEN s.occurred_on + #{D::WEEK_2_DAYS.min} AND LEAST(s.occurred_on + #{D::WEEK_2_DAYS.max}, #{through})")} AS active_week_2,
                 #{exists.("active_day", "x.occurred_on = s.occurred_on + #{D::DAYS_PER_WEEK} AND x.occurred_on <= #{through}")} AS active_day_7,
                 #{first_on.("card_activated")} AS card_activated_on,
                 (SELECT MAX(x.occurred_on) FROM analytics_events x WHERE x.user_id = s.user_id AND x.name = 'active_day'
                    AND x.occurred_on BETWEEN s.occurred_on AND #{through}) AS last_active_on,
                 COALESCE((SELECT array_agg(DISTINCT x.occurred_on - s.occurred_on) FROM analytics_events x
                            WHERE x.user_id = s.user_id AND x.name = 'active_day'
                              AND x.occurred_on BETWEEN s.occurred_on + 1 AND LEAST(s.occurred_on + #{MAX_OFFSET}, #{through})), '{}') AS active_offsets,
                 COALESCE((SELECT array_agg(DISTINCT (x.occurred_on - s.occurred_on + #{D::DAYS_PER_WEEK - 1}) / #{D::DAYS_PER_WEEK}) FROM analytics_events x
                            WHERE x.user_id = s.user_id AND x.name = 'active_day'
                              AND x.occurred_on BETWEEN s.occurred_on + 1 AND LEAST(s.occurred_on + #{WEEK_STEPS * D::DAYS_PER_WEEK}, #{through})), '{}') AS active_weeks
          FROM (SELECT DISTINCT ON (user_id) * FROM analytics_events
                WHERE name = 'signup_completed' AND role = 'student' AND user_id IS NOT NULL AND occurred_on <= #{through}#{filters}
                ORDER BY user_id, occurred_at, id) s
        SQL
      end

      # Rollup d'un jour : recalcule les élèves qui ont un événement ce jour-là, d'après les événements jusqu'à `:through` ; rejouable.
      UPSERT = <<~SQL.freeze
        INSERT INTO analytics_student_facts (#{COLUMNS.join(', ')})
        #{select(through: ':through', filters: " AND user_id IN (SELECT user_id FROM analytics_events WHERE occurred_on = :day AND user_id IS NOT NULL)")}
        ON CONFLICT (user_id) DO UPDATE SET #{(COLUMNS - %w[user_id]).map { "#{it} = EXCLUDED.#{it}" }.join(', ')}
      SQL

      # Lecture à jour (CTE nommée `as`, colonne `d` = jour d'inscription) : les faits agrégés, complétés pour les élèves qui ont des événements
      # plus récents que le dernier jour agrégé (le jour en cours ; avant tout rollup, tous les événements) : on ne relit que ces événements-là,
      # on ne recalcule pas l'élève. Les chiffres du jour restent à jour sans dépendre de la fraîcheur de l'agrégat.
      # `from` / `to` : noms de binds (":from") qui bornent le jour d'inscription. Se suit d'une virgule.
      def cte(from:, to:, school_id: nil, classroom_id: nil, as: "sf")
        scope = Sql.scope(school_id:, classroom_id:)
        range = "signed_up_on BETWEEN #{from} AND #{to}#{scope}"
        names = SOURCE_EVENTS.map { "'#{it}'" }.join(", ")
        week_2 = "#{D::WEEK_2_DAYS.min} AND h.signed_up_on + #{D::WEEK_2_DAYS.max}"
        <<~SQL
          facts_rolled AS (SELECT COALESCE(MAX(day), DATE '0001-01-01') AS d FROM analytics_daily_counts),
          facts_tail AS MATERIALIZED (
            SELECT e.id, e.user_id, e.name, e.role, e.school_id, e.classroom_id, e.occurred_on, e.occurred_at
            FROM analytics_events e, facts_rolled r
            WHERE e.name IN (#{names}) AND e.occurred_on > r.d AND e.user_id IS NOT NULL
          ),
          facts_heads AS (
            SELECT f.user_id, f.school_id, f.classroom_id, f.signed_up_on, f.signed_up_at, f.activated, f.first_lesson_on, f.first_exercise_on,
                   f.active_week_2, f.active_day_7, f.card_activated_on, f.active_offsets, f.active_weeks
            FROM analytics_student_facts f
            WHERE #{range} AND EXISTS (SELECT 1 FROM facts_tail t WHERE t.user_id = f.user_id)
            UNION ALL
            SELECT s.user_id, s.school_id, s.classroom_id, s.occurred_on, s.occurred_at, FALSE, NULL::date, NULL::date, FALSE, FALSE, NULL::date, '{}'::integer[], '{}'::integer[]
            FROM (SELECT DISTINCT ON (user_id) * FROM facts_tail
                  WHERE name = 'signup_completed' AND role = 'student' AND occurred_on BETWEEN #{from} AND #{to}#{scope}
                  ORDER BY user_id, occurred_at, id) s
            WHERE NOT EXISTS (SELECT 1 FROM analytics_student_facts f WHERE f.user_id = s.user_id)
          ),
          facts_delta AS (
            SELECT h.user_id,
                   MIN(t.occurred_on) FILTER (WHERE t.name = 'lesson_read' AND t.occurred_on >= h.signed_up_on) AS first_lesson_on,
                   MIN(t.occurred_on) FILTER (WHERE t.name = 'exercise_completed' AND t.occurred_on >= h.signed_up_on) AS first_exercise_on,
                   BOOL_OR(t.name = 'exercise_completed' AND t.occurred_on >= h.signed_up_on
                           AND t.occurred_at BETWEEN h.signed_up_at AND h.signed_up_at + INTERVAL '#{D::STUDENT_ACTIVATION_DAYS} days') AS activated,
                   BOOL_OR(t.name = 'active_day' AND t.occurred_on BETWEEN h.signed_up_on + #{week_2}) AS active_week_2,
                   BOOL_OR(t.name = 'active_day' AND t.occurred_on = h.signed_up_on + #{D::DAYS_PER_WEEK}) AS active_day_7,
                   MIN(t.occurred_on) FILTER (WHERE t.name = 'card_activated' AND t.occurred_on >= h.signed_up_on) AS card_activated_on,
                   ARRAY_AGG(DISTINCT t.occurred_on - h.signed_up_on)
                     FILTER (WHERE t.name = 'active_day' AND t.occurred_on BETWEEN h.signed_up_on + 1 AND h.signed_up_on + #{MAX_OFFSET}) AS active_offsets,
                   ARRAY_AGG(DISTINCT (t.occurred_on - h.signed_up_on + #{D::DAYS_PER_WEEK - 1}) / #{D::DAYS_PER_WEEK})
                     FILTER (WHERE t.name = 'active_day' AND t.occurred_on BETWEEN h.signed_up_on + 1 AND h.signed_up_on + #{WEEK_STEPS * D::DAYS_PER_WEEK}) AS active_weeks
            FROM facts_heads h JOIN facts_tail t ON t.user_id = h.user_id
            GROUP BY h.user_id, h.signed_up_on, h.signed_up_at
          ),
          #{as} AS (
            SELECT user_id, school_id, classroom_id, signed_up_on AS d, activated, first_lesson_on, first_exercise_on, active_week_2,
                   active_day_7, card_activated_on, active_offsets, active_weeks
            FROM analytics_student_facts f
            WHERE #{range} AND NOT EXISTS (SELECT 1 FROM facts_tail t WHERE t.user_id = f.user_id)
            UNION ALL
            SELECT h.user_id, h.school_id, h.classroom_id, h.signed_up_on, h.activated OR COALESCE(x.activated, FALSE),
                   COALESCE(h.first_lesson_on, x.first_lesson_on), COALESCE(h.first_exercise_on, x.first_exercise_on),
                   h.active_week_2 OR COALESCE(x.active_week_2, FALSE), h.active_day_7 OR COALESCE(x.active_day_7, FALSE),
                   COALESCE(h.card_activated_on, x.card_activated_on), h.active_offsets || COALESCE(x.active_offsets, '{}'),
                   ARRAY(SELECT DISTINCT w FROM unnest(h.active_weeks || COALESCE(x.active_weeks, '{}')) AS w)
            FROM facts_heads h LEFT JOIN facts_delta x ON x.user_id = h.user_id
          )
        SQL
      end
    end
  end
end
