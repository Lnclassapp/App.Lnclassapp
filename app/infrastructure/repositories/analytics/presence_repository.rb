# 🔌 INFRA · Repositories::Analytics::PresenceRepository
# Rôle : adaptateur de PresencePort : une instruction SQL ajoute 60 s à la ligne (utilisateur, jour), avec l'écart de 50 s et le plafond de 86 400 s
# ADR  : XXXX (temps passé et suivi des entretiens) §4, §6
module Repositories
  module Analytics
    class PresenceRepository
      include Ports::Analytics::PresencePort

      SQL = <<~SQL.squish.freeze
        INSERT INTO analytics_daily_presences (user_id, day, seconds, last_beat_at)
        VALUES ($1, $2, 60, $3)
        ON CONFLICT (user_id, day) DO UPDATE
          SET seconds = LEAST(analytics_daily_presences.seconds + 60, 86400), last_beat_at = EXCLUDED.last_beat_at
          WHERE analytics_daily_presences.last_beat_at <= EXCLUDED.last_beat_at - INTERVAL '50 seconds'
            AND analytics_daily_presences.seconds < 86400
      SQL

      def add_beat(user_id:, day:, at:)
        binds = [ user_id, day, at.utc ]
        Orm::AnalyticsDailyPresence.connection.exec_update(SQL, "PresenceBeat", binds.map { |value| bind(value) }).positive?
      end

      private

      def bind(value)
        type = case value
        when Integer then ActiveModel::Type::Integer.new
        when Date then ActiveModel::Type::Date.new
        else ActiveModel::Type::DateTime.new
        end
        ActiveRecord::Relation::QueryAttribute.new("bind", value, type)
      end
    end
  end
end
