# 🔌 INFRA · Queries::Analytics::FeatureUsageQuery
# Rôle : adoption, rétention S+4 et intérêt des portes de l'écran « Fonctionnalités » du Cockpit ; lecture seule, une requête par mesure
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités
module Queries
  module Analytics
    # Mêmes méthodes et arguments que Ports::Analytics::FeatureUsageReadPort. Les actifs viennent de l'agrégat hebdomadaire ; qui a utilisé
    # quelle fonctionnalité n'existe dans aucun agrégat (il faut l'identifiant du compte) : seuls les événements du catalogue et de la
    # période sont lus, par l'index (name, occurred_on).
    class FeatureUsageQuery
      Catalog = Entities::Analytics::FeatureCatalog
      MONTH = 30
      MAPPING = Catalog::FEATURE_OF.to_a.transpose.map(&:freeze).freeze
      private_constant :MAPPING

      # users : actifs du segment sur les semaines qui touchent la période ET ayant un usage dans la période (jamais plus que la base).
      def adoption(segment:, from:, to:)
        rows = Sql.rows(ADOPTION_SQL, { role: Sql.role_for(segment), from:, to:, first_monday: from.beginning_of_week(:monday),
                                        names: MAPPING.first, features: MAPPING.last, month: MONTH,
                                        days: (to - from).to_i + 1 })
        base = rows.find { it["feature"].nil? }.fetch("users")
        by_feature = rows.reject { it["feature"].nil? }.to_h { [ it["feature"].to_sym, it ] }
        Entities::Analytics::Feature::ALL.index_with do |feature|
          row = by_feature[feature]
          { users: row ? row["users"] : 0, base:, active_days: row && row["active_days"].to_f.round(1) }
        end
      end

      def retention_s4(segment:, week:)
        before = week.shift(-4)
        rows = Sql.rows(RETENTION_SQL, { role: Sql.role_for(segment), names: MAPPING.first, features: MAPPING.last,
                                         before_from: before.monday, before_to: before.sunday, from: week.monday, to: week.sunday })
        by_feature = rows.to_h { [ it["feature"].to_sym, Entities::Analytics::Definitions.rate(it["retained"], it["cohort"]) ] }
        Entities::Analytics::Feature::ALL.index_with { by_feature[it] }
      end

      def interest(from:, to:)
        rows = Sql.rows(INTEREST_SQL, { from:, to:, doors: Entities::Analytics::Door::ALL })
        counts = rows.to_h { [ it["door"], it["accounts"] ] }
        Entities::Analytics::Door::ALL.index_with { counts.fetch(it, 0) }
      end

      FEATURE_MAP = "SELECT * FROM unnest(ARRAY[:names]::text[], ARRAY[:features]::text[]) AS m(name, feature)".freeze

      ADOPTION_SQL = <<~SQL.freeze
        WITH base AS (
          SELECT DISTINCT user_id FROM analytics_weekly_actives WHERE role = :role AND week_start BETWEEN :first_monday AND :to
        ),
        map AS (#{FEATURE_MAP}),
        uses AS (
          SELECT map.feature, e.user_id, COUNT(DISTINCT e.occurred_on) AS days
          FROM analytics_events e JOIN map ON map.name = e.name JOIN base ON base.user_id = e.user_id
          WHERE e.role = :role AND e.occurred_on BETWEEN :from AND :to
          GROUP BY 1, 2
        )
        SELECT feature, COUNT(*) AS users, AVG(days) * :month / :days AS active_days FROM uses GROUP BY 1
        UNION ALL SELECT NULL, COUNT(*), NULL FROM base
      SQL

      RETENTION_SQL = <<~SQL.freeze
        WITH map AS (#{FEATURE_MAP}),
        used AS (
          SELECT DISTINCT map.feature, e.user_id, (e.occurred_on >= :from) AS this_week
          FROM analytics_events e JOIN map ON map.name = e.name
          WHERE e.role = :role AND e.user_id IS NOT NULL
            AND (e.occurred_on BETWEEN :before_from AND :before_to OR e.occurred_on BETWEEN :from AND :to)
        )
        SELECT before.feature, COUNT(*) AS cohort, COUNT(again.user_id) AS retained
        FROM used before LEFT JOIN used again ON again.feature = before.feature AND again.user_id = before.user_id AND again.this_week
        WHERE NOT before.this_week
        GROUP BY 1
      SQL

      INTEREST_SQL = <<~SQL.freeze
        SELECT properties->>'feature' AS door, COUNT(DISTINCT COALESCE(user_id::text, visitor_id::text)) AS accounts
        FROM analytics_events
        WHERE name = 'feature_interest' AND occurred_on BETWEEN :from AND :to AND properties->>'feature' IN (:doors)
        GROUP BY 1
      SQL
      private_constant :FEATURE_MAP, :ADOPTION_SQL, :RETENTION_SQL, :INTEREST_SQL
    end
  end
end
