# 🔌 INFRA · Queries::Analytics::Sql
# Rôle : briques SQL communes des requêtes AARRR (filtres, jours clos / jour en cours, inscrits et activation) ; lecture seule
# ADR  : XXXX (journal d'événements)
module Queries
  module Analytics
    module Sql
      ROLES = { students: "student", teachers: "teacher" }.freeze
      D = Entities::Analytics::Definitions

      module_function

      def rows(sql, binds) = Orm::AnalyticsEvent.connection.select_all(Orm::AnalyticsEvent.sanitize_sql_array([ sql, binds ])).to_a

      CACHE_TTL = 10.minutes

      # Garde le résultat 10 minutes ; `key` doit porter tous les filtres et le jour courant.
      def cached(cache, *key, &) = cache.fetch([ "analytics", *key ], expires_in: CACHE_TTL, &)

      def role_for(population) = ROLES.fetch(population) { raise ArgumentError, "population inconnue : #{population.inspect}" }

      # Filtres établissement et classe sur la table `table` ; la classe ne joue que si l'établissement est donné.
      def scope(school_id:, classroom_id:, table: nil)
        prefix = table ? "#{table}." : ""
        sql = +""
        sql << " AND #{prefix}school_id = :school_id" if school_id
        sql << " AND #{prefix}classroom_id = :classroom_id" if school_id && classroom_id
        sql
      end

      def binds(school_id:, classroom_id:, **more) = { school_id:, classroom_id: (school_id ? classroom_id : nil) }.merge(more)

      # Jours clos dans analytics_daily_counts (≤ dernier jour agrégé), jours suivants dans analytics_events.
      # Colonnes : name, day, events, source. Binds attendus : :names, :c_from, :c_to (+ :role, :school_id, :classroom_id selon les options).
      def counts_cte(role: false, school_id: nil, classroom_id: nil)
        filters = +""
        filters << " AND role = :role" if role
        filters << scope(school_id:, classroom_id:)
        <<~SQL
          rolled AS (SELECT COALESCE(MAX(day), DATE '0001-01-01') AS d FROM analytics_daily_counts),
          c AS (
            SELECT name, day, events::bigint AS events, source FROM analytics_daily_counts, rolled
              WHERE name IN (:names) AND day BETWEEN :c_from AND :c_to AND day <= rolled.d#{filters}
            UNION ALL
            SELECT name, occurred_on, 1, properties->>'source' FROM analytics_events, rolled
              WHERE name IN (:names) AND occurred_on BETWEEN :c_from AND :c_to AND occurred_on > rolled.d#{filters}
          )
        SQL
      end

      # CTE `su` : les inscrits (signup_completed) de la population dans [:su_from, :to], avec leur activation.
      # Élève : un exercice terminé au plus 7 jours après l'inscription. Enseignant : 5 élèves distincts terminent un exercice
      # assigné sous 14 jours de la première assignation (le lot d'assignation le plus ancien).
      # Colonnes : user_id, school_id, classroom_id, d (jour d'inscription), activated. Binds : :role, :su_from, :to, filtres.
      def signups_with_activation(population, school_id: nil, classroom_id: nil)
        filters = scope(school_id:, classroom_id:, table: "s")
        return students_with_activation(filters) if population == :students

        teachers_with_activation(filters)
      end

      def students_with_activation(filters)
        # La jointure (et non un EXISTS par ligne) laisse le planificateur lire les exercices une fois et les hacher par élève.
        <<~SQL
          signed AS (
            SELECT s.user_id, s.school_id, s.classroom_id, s.occurred_on AS d, s.occurred_at
            FROM analytics_events s
            WHERE s.name = 'signup_completed' AND s.role = :role AND s.user_id IS NOT NULL
              AND s.occurred_on BETWEEN :su_from AND :to#{filters}
          ),
          activated_ids AS (
            SELECT DISTINCT s.user_id
            FROM signed s
            JOIN analytics_events x ON x.name = 'exercise_completed' AND x.user_id = s.user_id AND x.occurred_on >= :su_from
              AND x.occurred_at >= s.occurred_at AND x.occurred_at <= s.occurred_at + INTERVAL '#{D::STUDENT_ACTIVATION_DAYS} days'
          ),
          su AS (
            SELECT user_id, school_id, classroom_id, d, user_id IN (SELECT user_id FROM activated_ids) AS activated FROM signed
          )
        SQL
      end

      def teachers_with_activation(filters)
        <<~SQL
          t AS (
            SELECT s.user_id, s.school_id, s.classroom_id, s.occurred_on AS d
            FROM analytics_events s
            WHERE s.name = 'signup_completed' AND s.role = :role AND s.user_id IS NOT NULL
              AND s.occurred_on BETWEEN :su_from AND :to#{filters}
          ),
          first_batch AS (
            SELECT DISTINCT ON (a.user_id) a.user_id, a.occurred_at AS at, split_part(a.dedup_key, ':', 2) AS batch
            FROM analytics_events a
            WHERE a.name = 'assignment_created' AND a.user_id IN (SELECT user_id FROM t)
            ORDER BY a.user_id, a.occurred_at, a.id
          ),
          first_classes AS (
            SELECT fb.user_id, fb.at, a.classroom_id
            FROM first_batch fb
            JOIN analytics_events a ON a.user_id = fb.user_id AND a.name = 'assignment_created'
              AND split_part(a.dedup_key, ':', 2) = fb.batch AND a.classroom_id IS NOT NULL
          ),
          done AS (
            SELECT classroom_id, user_id, occurred_at FROM analytics_events
            WHERE name = 'exercise_completed' AND classroom_id IS NOT NULL AND occurred_on >= :su_from
              AND (properties->>'assigned')::boolean
          ),
          finishers AS (
            SELECT fc.user_id, COUNT(DISTINCT d.user_id) AS students
            FROM first_classes fc
            JOIN done d ON d.classroom_id = fc.classroom_id AND d.occurred_at >= fc.at
              AND d.occurred_at <= fc.at + INTERVAL '#{D::TEACHER_ACTIVATION_DAYS} days'
            GROUP BY fc.user_id
          ),
          su AS (
            SELECT t.*, COALESCE(f.students, 0) >= #{D::TEACHER_ACTIVATION_STUDENTS} AS activated
            FROM t LEFT JOIN finishers f ON f.user_id = t.user_id
          )
        SQL
      end

      def date(value) = value.is_a?(String) ? Date.parse(value) : value
    end
  end
end
