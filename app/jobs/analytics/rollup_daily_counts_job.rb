# 🔌 INFRASTRUCTURE · Analytics::RollupDailyCountsJob
# Rôle : agrège chaque nuit (1 h 10, Abidjan) les événements de la veille dans analytics_daily_counts ; rejouable, rattrape le retard
# ADR  : XXXX (journal d'événements) §4.2
module Analytics
  class RollupDailyCountsJob < ApplicationJob
    # Sans argument : rattrape du dernier jour agrégé (rejoué) jusqu'à hier. Avec un jour : ne rejoue que celui-là.
    # → les jours agrégés. Le nombre est journalisé, zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    def perform(day = nil)
      rollup = Queries::Analytics::RollupDailyCounts.new
      days = day ? [ day.to_date ] : rollup.days_to_roll(through: Time.current.utc.to_date - 1)
      days.each { |each_day| rollup.call(day: each_day) }
      Rails.logger.info("analytics rollup: #{days.size} day(s) aggregated")
      days
    end
  end
end
