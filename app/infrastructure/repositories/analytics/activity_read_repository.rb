# 🔌 INFRA · Repositories::Analytics::ActivityReadRepository
# Rôle : adaptateur d'ActivityReadPort ; agrégats analytics_daily_actives pour les jours clos, journal analytics_events pour le jour en cours seulement
# ADR  : XXXX (agrégat d'activité quotidienne) §4.4 · UDR : XXXX (cockpit, onglet Activité)
module Repositories
  module Analytics
    class ActivityReadRepository
      include Ports::Analytics::ActivityReadPort

      Rules = Entities::Analytics::ActivityRules
      SCHOOL_PUBLIC_ID = /\A[\w-]{1,14}\z/
      HOURS = 24
      COHORT_TABLES = { students: "analytics_student_facts", teachers: "analytics_teacher_facts" }.freeze
      OFFSETS = (1..30).to_a.freeze
      OFFSET_COLUMNS = OFFSETS.map { "COUNT(*) FILTER (WHERE #{it} = ANY(active_offsets)) AS n#{it}" }.join(", ").freeze

      # Un seul passage sur le journal du jour : comptes distincts par rôle (règle ActivityRules), inscriptions et exercices terminés.
      TODAY_SQL = <<~SQL.squish.freeze
        SELECT
          COUNT(DISTINCT user_id) FILTER (WHERE role = 'student' AND name IN (:student_events)) AS students,
          COUNT(DISTINCT user_id) FILTER (WHERE role = 'teacher' AND name IN (:teacher_events)) AS teachers,
          COUNT(DISTINCT user_id) FILTER (WHERE role = 'school_admin') AS school_admins,
          COUNT(*) FILTER (WHERE name = 'signup_completed' AND role IN ('student', 'teacher')) AS signups,
          COUNT(*) FILTER (WHERE name = 'exercise_completed' AND role = 'student') AS exercises
        FROM analytics_events
        WHERE occurred_on = :day AND (CAST(:school AS bigint) IS NULL OR school_id = :school)
      SQL

      def today_counts(day:, school_id:)
        row = select_rows(TODAY_SQL, day:, school: school_id, student_events: Rules::STUDENT_EVENTS, teacher_events: Rules::TEACHER_EVENTS).first
        DayCounts.new(students: row["students"], teachers: row["teachers"], school_admins: row["school_admins"],
                      signups: row["signups"], exercises: row["exercises"])
      end

      # Les lignes « tous » du jour (ou celles de l'établissement) : le jour est agrégé s'il a au moins une ligne « tous ».
      def counts_at_hour(day:, hour:, school_id:)
        index = hour.to_i.clamp(0, HOURS - 1) + 1 # tableaux Postgres : indices à partir de 1
        rows = select_rows(<<~SQL.squish, day:, school: school_id)
          SELECT role, all_schools, school_id, actives_by_hour[#{index}] AS actives, signups_by_hour[#{index}] AS signups, exercises_by_hour[#{index}] AS exercises
          FROM analytics_daily_actives
          WHERE day = :day AND (all_schools OR school_id = CAST(:school AS bigint))
        SQL
        return nil unless rows.any? { it["all_schools"] }

        rows = rows.select { school_id ? it["school_id"] == school_id && !it["all_schools"] : it["all_schools"] }
        day_counts(rows)
      end

      def daily_actives(from:, to:, roles:, school_id:)
        scope = Orm::AnalyticsDailyActive.where(day: from..to, role: roles & Rules::ROLES)
        scope = school_id ? scope.where(all_schools: false, school_id:) : scope.where(all_schools: true)
        scope.group(:day).order(:day).pluck(:day, Arel.sql("SUM(dau)"), Arel.sql("SUM(wau)"), Arel.sql("SUM(mau)"))
             .map { |day, dau, wau, mau| DayActives.new(day:, dau: dau.to_i, wau: wau.to_i, mau: mau.to_i) }
      end

      def first_rolled_day = Orm::AnalyticsDailyActive.where(all_schools: true).minimum(:day)

      def rolled_through = Orm::AnalyticsDailyActive.where(all_schools: true).maximum(:day)

      def active_schools(since:)
        rows = select_rows(<<~SQL.squish, since:)
          SELECT schools.public_id, schools.name
          FROM schools
          WHERE schools.id IN (SELECT school_id FROM analytics_daily_actives WHERE all_schools = FALSE AND day >= :since AND school_id IS NOT NULL)
          ORDER BY schools.name, schools.id
        SQL
        rows.map { SchoolOption.new(public_id: it["public_id"], name: it["name"]) }
      end

      def school_id_for(public_id:)
        return nil unless public_id.is_a?(String) && SCHOOL_PUBLIC_ID.match?(public_id)

        Orm::School.where(public_id:).pick(:id)
      end

      # Une seule requête : la taille de la cohorte et, pour chaque décalage 1…30, les membres actifs ce jour-là (liste blanche de tables).
      def cohort_returns(population:, from:, to:, school_id:)
        table = COHORT_TABLES.fetch(population) { raise ArgumentError, "population inconnue : #{population.inspect}" }
        row = select_rows(<<~SQL.squish, from:, to:, school: school_id).first
          SELECT COUNT(*) AS size, #{OFFSET_COLUMNS}
          FROM #{table}
          WHERE signed_up_on BETWEEN :from AND :to AND (CAST(:school AS bigint) IS NULL OR school_id = :school)
        SQL
        CohortReturns.new(size: row["size"], returns: OFFSETS.index_with { row["n#{it}"] })
      end

      private

      def select_rows(sql, **binds)
        Orm::AnalyticsDailyActive.connection.select_all(Orm::AnalyticsDailyActive.sanitize_sql_array([ sql, binds ])).to_a
      end

      def day_counts(rows)
        by_role = rows.group_by { it["role"] }
        sum = ->(roles, key) { roles.sum { |role| by_role.fetch(role, []).sum { it[key].to_i } } }
        DayCounts.new(students: sum.(%w[student], "actives"), teachers: sum.(%w[teacher], "actives"), school_admins: sum.(%w[school_admin], "actives"),
                      signups: sum.(%w[student teacher], "signups"), exercises: sum.(%w[student], "exercises"))
      end
    end
  end
end
