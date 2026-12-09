# 🔌 INFRASTRUCTURE · Analytics::RollupDailyCountsJob
# Rôle : agrège chaque nuit (1 h 10, Abidjan) les événements de la veille dans analytics_daily_counts, puis les actifs des deux dernières semaines ; rejouable, rattrape le retard
# ADR  : XXXX (journal d'événements) §4.2, XXXX (événements d'usage v2) §4.3.5
module Analytics
  class RollupDailyCountsJob < ApplicationJob
    # Sans argument : rattrape du dernier jour agrégé (rejoué) jusqu'à hier. Avec un jour : ne rejoue que celui-là.
    # → les jours agrégés. Le nombre est journalisé, zéro compris : une tâche muette ne se distingue pas d'une tâche qui ne tourne pas.
    def perform(day = nil)
      rollup = Queries::Analytics::RollupDailyCounts.new
      days = day ? [ day.to_date ] : rollup.days_to_roll(through: Time.current.utc.to_date - 1)
      days.each { |each_day| rollup.call(day: each_day) }
      weeks = roll_weeks(day)
      Rails.logger.info("analytics rollup: #{days.size} day(s) and #{weeks.size} week(s) aggregated")
      days
    end

    private

    # Hebdomadaire (ADR événements d'usage v2 §4.3.5) : la semaine du jour rejoué, sinon la semaine courante et la précédente
    # (les arrivées tardives de la veille). Rejouable : les lignes de ces semaines sont réécrites.
    def roll_weeks(day)
      current = Entities::Analytics::SchoolWeek.containing(day ? day.to_date : Time.current.to_date)
      weeks = day ? [ current ] : [ current.previous, current ]
      Queries::Analytics::RollupWeeklyActives.new.call(weeks:)
      weeks
    end
  end
end
