# 🔌 INFRA · Queries::Analytics::WeeklyRetentionQuery
# Rôle : rétention par cohorte hebdomadaire d'inscription (élèves, enseignants), découpée par niveau, source ou établissement ; lecture seule
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Rétention
module Queries
  module Analytics
    # Inscrits : analytics_student_facts (élèves) ou le premier signup_completed (enseignants). Actif : une ligne de analytics_weekly_actives.
    # Retourne des lignes brutes { cohort: Date (lundi), segment:, size:, steps: { pas => actifs } } ; le repository en fait des entités.
    class WeeklyRetentionQuery
      D = Entities::Analytics::Definitions
      Port = Ports::Analytics::RetentionReadPort

      SOURCE_SQL = "(SELECT NULLIF(e.properties->>'source', '') FROM analytics_events e WHERE e.user_id = m.user_id " \
                   "AND e.name = 'signup_completed' ORDER BY e.occurred_at, e.id LIMIT 1)".freeze
      SCHOOL_SQL = "(SELECT s.name FROM schools s WHERE s.id = m.school_id)".freeze
      STUDENT_LEVEL_SQL = "(SELECT l.name FROM classrooms c JOIN levels l ON l.id = c.level_id WHERE c.id = m.classroom_id)".freeze
      TEACHER_LEVEL_SQL = "(SELECT l.name FROM teacher_classrooms tc JOIN classrooms c ON c.id = tc.classroom_id " \
                          "JOIN levels l ON l.id = c.level_id WHERE tc.teacher_id = m.user_id ORDER BY l.position LIMIT 1)".freeze

      def cohorts(population:, as_of:, split: :all)
        segment = segment_sql(population, split)
        binds = { role: Sql.role_for(population), from: as_of.shift(1 - Port::COHORTS).monday,
                  to: as_of.sunday, as_of: as_of.monday, steps: Port::STEPS }
        rows = Sql.rows(sql(population, segment), binds)
        sizes, cells = rows.partition { it["step"].nil? }
        actives = cells.group_by { [ Sql.date(it["cohort"]), it["segment"] ] }
        sizes.map do |row|
          key = [ Sql.date(row["cohort"]), row["segment"] ]
          { cohort: key.first, segment: row["segment"], size: row["size"], steps: actives.fetch(key, []).to_h { [ it["step"], it["active"] ] } }
        end
      end

      private

      def segment_sql(population, split)
        case split
        when :all then "NULL::text"
        when :school then SCHOOL_SQL
        when :source then SOURCE_SQL
        when :level then population == :students ? STUDENT_LEVEL_SQL : TEACHER_LEVEL_SQL
        else raise ArgumentError, "découpe inconnue : #{split.inspect}"
        end
      end

      def sql(population, segment_sql)
        <<~SQL
          WITH m AS (#{members(population)}),
          seg AS (SELECT m.user_id, date_trunc('week', m.d)::date AS cohort, #{segment_sql} AS segment FROM m),
          sizes AS (SELECT cohort, segment, COUNT(*) AS size FROM seg GROUP BY 1, 2),
          actives AS (
            SELECT s.cohort, s.segment, ((w.week_start - s.cohort) / #{D::DAYS_PER_WEEK}) AS step, COUNT(DISTINCT s.user_id) AS active
            FROM seg s JOIN analytics_weekly_actives w ON w.user_id = s.user_id AND w.role = :role
              AND w.week_start BETWEEN s.cohort + #{D::DAYS_PER_WEEK} AND LEAST(s.cohort + :steps * #{D::DAYS_PER_WEEK}, :as_of)
            GROUP BY 1, 2, 3
          )
          SELECT cohort, segment, NULL::integer AS step, size, NULL::bigint AS active FROM sizes
          UNION ALL SELECT cohort, segment, step, NULL, active FROM actives
          ORDER BY 1, 2, 3 NULLS FIRST
        SQL
      end

      # Colonnes : user_id, school_id, classroom_id, d (jour d'inscription).
      def members(population)
        if population == :students
          "SELECT user_id, school_id, classroom_id, signed_up_on AS d FROM analytics_student_facts WHERE signed_up_on BETWEEN :from AND :to"
        else
          "SELECT DISTINCT ON (user_id) user_id, school_id, classroom_id, occurred_on AS d FROM analytics_events " \
            "WHERE name = 'signup_completed' AND role = :role AND user_id IS NOT NULL AND occurred_on BETWEEN :from AND :to " \
            "ORDER BY user_id, occurred_at, id"
        end
      end
    end
  end
end
