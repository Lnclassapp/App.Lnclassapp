# 🔌 INFRA · Queries::Analytics::RollupDailyCounts
# Rôle : agrège un jour d'Abidjan du journal dans analytics_daily_counts (DELETE puis INSERT … SELECT, une transaction) ; rejouable
# ADR  : XXXX (journal d'événements) §4.2
module Queries
  module Analytics
    class RollupDailyCounts
      # Rejoue `day` : les lignes du jour sont remplacées, jamais ajoutées. → nombre de lignes écrites.
      def call(day:)
        connection = Orm::AnalyticsDailyCount.connection
        connection.transaction do
          Orm::AnalyticsDailyCount.where(day:).delete_all
          connection.exec_update(Orm::AnalyticsEvent.sanitize_sql_array([ INSERT, { day: } ]))
        end
      end

      # Jours à agréger pour rattraper le retard : du dernier jour déjà agrégé (rejoué : arrivées tardives) ou du premier événement
      # jusqu'à `through` inclus. Vide sans événement.
      def days_to_roll(through:)
        first = Orm::AnalyticsDailyCount.maximum(:day) || Orm::AnalyticsEvent.minimum(:occurred_on)
        return [] if first.nil? || first > through

        (first..through).to_a
      end

      INSERT = <<~SQL.freeze
        INSERT INTO analytics_daily_counts (day, name, role, school_id, classroom_id, source, events, users)
        SELECT :day, name, role, school_id, classroom_id, LEFT(properties->>'source', 24), COUNT(*), COUNT(DISTINCT user_id)
        FROM analytics_events
        WHERE occurred_on = :day
        GROUP BY name, role, school_id, classroom_id, LEFT(properties->>'source', 24)
      SQL
    end
  end
end
