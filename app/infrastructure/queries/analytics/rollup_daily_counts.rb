# 🔌 INFRA · Queries::Analytics::RollupDailyCounts
# Rôle : agrège un jour d'Abidjan du journal dans analytics_daily_counts et dans analytics_student_facts (une transaction) ; rejouable
# ADR  : XXXX (journal d'événements) §4.2, §4.6
module Queries
  module Analytics
    class RollupDailyCounts
      # Rejoue `day` : les lignes du jour sont remplacées, jamais ajoutées ; les élèves qui ont un événement ce jour-là sont recalculés
      # (un rejeu d'un vieux jour ne ramène pas les faits en arrière : ils sont recalculés jusqu'au dernier jour agrégé). → lignes écrites.
      def call(day:)
        connection = Orm::AnalyticsDailyCount.connection
        connection.transaction do
          through = [ Orm::AnalyticsDailyCount.maximum(:day), day ].compact.max
          Orm::AnalyticsDailyCount.where(day:).delete_all
          written = connection.exec_update(Orm::AnalyticsEvent.sanitize_sql_array([ INSERT, { day: } ]))
          connection.exec_update(Orm::AnalyticsEvent.sanitize_sql_array([ StudentFacts::UPSERT, { day:, through: } ]))
          written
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
