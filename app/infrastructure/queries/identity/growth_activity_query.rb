# 🔌 INFRA · Queries::Identity::GrowthActivityQuery
# Rôle : activité de croissance d'une période (inscriptions, lectures, séances) reconstruite depuis les tables métier ; lecture seule
# ADR  : 0049, 0063
module Queries
  module Identity
    class GrowthActivityQuery
      # Un événement provient d'une ligne métier datée. Un nouvel envoi hors ligne
      # qui retrouve sa copie existante ne produit donc pas un second rendu.
      EVENT_ROWS = <<~SQL.freeze
        WITH events AS (
          SELECT id AS student_id, 'signup' AS kind FROM users
            WHERE role = 'student' AND created_at >= :from AND created_at < :to
          UNION ALL
          SELECT student_id, 'read' FROM essential_reads WHERE first_read_at >= :from AND first_read_at < :to
          UNION ALL
          SELECT student_id, 'start' FROM exercise_sessions WHERE started_at >= :from AND started_at < :to
          UNION ALL
          SELECT student_id, 'complete' FROM exercise_sessions
            WHERE status = 'completed' AND completed_at >= :from AND completed_at < :to
        )
      SQL
      MATCHING = <<~SQL.freeze
          FROM events e JOIN users u ON u.id = e.student_id AND u.anonymized_at IS NULL
          LEFT JOIN growth_visits v ON v.student_id = u.id
          WHERE (:source = 'all' OR COALESCE(v.source, 'unknown') = :source)
            AND (:campaign = '' OR v.campaign = :campaign)
      SQL
      EVENTS = <<~SQL.freeze
        #{EVENT_ROWS}
        SELECT kind, COUNT(*) AS events, COUNT(DISTINCT e.student_id) AS learners
        #{MATCHING}
        GROUP BY kind
      SQL

      # Visites datées de leur arrivée ; inscrits datés de la création du compte.
      # Pour l'activation, seules les cohortes ayant sept jours de recul sont éligibles.
      CHANNELS = <<~SQL.freeze
        WITH arrivals AS (
          SELECT source, COUNT(*) AS visits FROM growth_visits
          WHERE created_at >= :from AND created_at < :to AND (:campaign = '' OR campaign = :campaign)
          GROUP BY source
        ), signups AS (
          SELECT COALESCE(v.source, 'unknown') AS source, COUNT(*) AS signups,
                 COUNT(*) FILTER (WHERE u.created_at + interval '7 days' <= :now) AS eligible,
                 COUNT(*) FILTER (WHERE u.created_at + interval '7 days' <= :now AND EXISTS (
                   SELECT 1 FROM exercise_sessions e WHERE e.student_id = u.id AND e.status = 'completed'
                   AND e.completed_at >= u.created_at AND e.completed_at < u.created_at + interval '7 days'
                 )) AS activated
          FROM users u LEFT JOIN growth_visits v ON v.student_id = u.id
          WHERE u.role = 'student' AND u.anonymized_at IS NULL AND u.created_at >= :from AND u.created_at < :to
            AND (:campaign = '' OR v.campaign = :campaign)
          GROUP BY 1
        )
        SELECT source, COALESCE(visits, 0) AS visits, COALESCE(signups, 0) AS signups,
               COALESCE(activated, 0) AS activated, COALESCE(eligible, 0) AS eligible
        FROM arrivals FULL JOIN signups USING (source)
        WHERE (:source = 'all' OR source = :source)
        ORDER BY signups DESC, visits DESC, source
      SQL

      def call(from:, to:, source:, campaign:, now:)
        binds = { from:, to:, source:, campaign:, now: }
        { events: rows(EVENTS, binds).index_by { it.fetch("kind") }, channels: rows(CHANNELS, binds) }
      end

      PAGE_SIZE = 25
      CONTACTS = <<~SQL.freeze
        #{EVENT_ROWS}
        SELECT DISTINCT u.id, u.first_name, u.last_name, u.contact
        #{MATCHING}
          AND e.kind = :kind AND u.id > :after_id
        ORDER BY u.id LIMIT #{PAGE_SIZE + 1}
      SQL

      def contacts(from:, to:, source:, campaign:, kind:, after_id:)
        rows(CONTACTS, from:, to:, source:, campaign:, kind:, after_id:)
      end

      private

      def rows(sql, binds)
        Orm::User.connection.select_all(Orm::User.sanitize_sql_array([ sql, binds ])).to_a
      end
    end
  end
end
