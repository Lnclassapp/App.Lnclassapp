# 🔌 INFRA · Queries::Analytics::RollupDailyActives
# Rôle : agrège un jour d'Abidjan du journal dans analytics_daily_actives (DAU, WAU, MAU, séries horaires) et analytics_teacher_facts ; rejouable
# ADR  : XXXX (agrégat d'activité quotidienne) §4.1 à §4.3
module Queries
  module Analytics
    class RollupDailyActives
      Rules = Entities::Analytics::ActivityRules
      HOURS = (0..23).freeze

      # Rejoue `day` en une transaction : les lignes du jour sont remplacées, jamais ajoutées ; les enseignants qui ont un fait au journal
      # ce jour-là sont recalculés (ON CONFLICT). → lignes écrites.
      def call(day:)
        connection = Orm::AnalyticsDailyActive.connection
        connection.transaction do
          through = [ Orm::AnalyticsDailyActive.maximum(:day), day ].compact.max
          Orm::AnalyticsDailyActive.where(day:).delete_all
          written = connection.exec_update(sql(INSERT, day:, week_from: day - (Rules::WEEK_DAYS - 1), month_from: day - (Rules::MONTH_DAYS - 1)))
          connection.exec_update(sql(TEACHER_FACTS, day:, through:, teacher: Rules::TEACHER_EVENTS, max_offset: StudentFacts::MAX_OFFSET))
          written
        end
      end

      # Du dernier jour déjà agrégé (rejoué : arrivées tardives) ou du premier événement du journal, jusqu'à `through` inclus. Vide sans événement.
      def days_to_roll(through:)
        first = Orm::AnalyticsDailyActive.maximum(:day) || Orm::AnalyticsEvent.minimum(:occurred_on)
        return [] if first.nil? || first > through

        (first..through).to_a
      end

      private

      def sql(template, binds)
        Orm::AnalyticsEvent.sanitize_sql_array([ template, { student: Rules::STUDENT_EVENTS, teacher: Rules::TEACHER_EVENTS,
                                                              roles: Rules::ROLES }.merge(binds) ])
      end

      ACTIVE = "((role = 'student' AND name IN (:student)) OR (role = 'teacher' AND name IN (:teacher)) OR role = 'school_admin')".freeze

      # Cumul jusqu'à la fin de l'heure h (0 = fin de 0 h 59) : `condition` filtre ce qui se compte, `count` l'agrégat.
      def self.hourly(count, condition)
        cells = HOURS.map do |h|
          "#{count} FILTER (WHERE occurred_on = CAST(:day AS date) AND #{condition} AND occurred_at < CAST(:day AS date) + INTERVAL '#{h + 1} hours')"
        end
        "ARRAY[#{cells.join(', ')}]::integer[]"
      end

      INSERT = <<~SQL.freeze
        INSERT INTO analytics_daily_actives (day, role, school_id, all_schools, dau, wau, mau, actives_by_hour, signups_by_hour, exercises_by_hour)
        WITH ev AS (
          SELECT user_id, role, school_id, name, occurred_on, occurred_at, #{ACTIVE} AS active
          FROM analytics_events
          WHERE role IN (:roles) AND occurred_on BETWEEN CAST(:month_from AS date) AND CAST(:day AS date)
            AND (#{ACTIVE} OR (occurred_on = CAST(:day AS date) AND (name = 'signup_completed' OR (name = 'exercise_completed' AND role = 'student'))))
        )
        SELECT CAST(:day AS date), role, school_id, GROUPING(school_id) = 1,
               CAST(COUNT(DISTINCT user_id) FILTER (WHERE active AND occurred_on = CAST(:day AS date)) AS integer),
               CAST(COUNT(DISTINCT user_id) FILTER (WHERE active AND occurred_on >= CAST(:week_from AS date)) AS integer),
               CAST(COUNT(DISTINCT user_id) FILTER (WHERE active) AS integer),
               #{hourly('COUNT(DISTINCT user_id)', 'active')},
               #{hourly('COUNT(*)', "name = 'signup_completed'")},
               #{hourly('COUNT(*)', "name = 'exercise_completed' AND role = 'student'")}
        FROM ev
        GROUP BY GROUPING SETS ((role, school_id), (role))
      SQL

      # Le premier signup_completed de rôle teacher fait foi ; jours actifs relatifs de 1 à MAX_OFFSET, jusqu'à `through`.
      TEACHER_FACTS = <<~SQL.freeze
        INSERT INTO analytics_teacher_facts (user_id, school_id, signed_up_on, active_offsets)
        SELECT s.user_id, s.school_id, s.occurred_on,
               COALESCE((SELECT array_agg(DISTINCT x.occurred_on - s.occurred_on) FROM analytics_events x
                          WHERE x.user_id = s.user_id AND x.name IN (:teacher)
                            AND x.occurred_on BETWEEN s.occurred_on + 1 AND LEAST(s.occurred_on + :max_offset, CAST(:through AS date))), '{}')
        FROM (SELECT DISTINCT ON (user_id) * FROM analytics_events
              WHERE name = 'signup_completed' AND role = 'teacher' AND user_id IS NOT NULL AND occurred_on <= CAST(:through AS date)
                AND user_id IN (SELECT user_id FROM analytics_events WHERE occurred_on = CAST(:day AS date) AND user_id IS NOT NULL)
              ORDER BY user_id, occurred_at, id) s
        ON CONFLICT (user_id) DO UPDATE SET school_id = EXCLUDED.school_id, signed_up_on = EXCLUDED.signed_up_on,
                                            active_offsets = EXCLUDED.active_offsets
      SQL
    end
  end
end
