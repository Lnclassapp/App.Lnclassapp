# 🧠 DOMAINE · Entities::Analytics::WeeklyGoal
# Rôle : l'objectif de la North Star (+5 % sur la dernière semaine hors vacances, après 4 semaines mesurées) et la croissance moyenne sur 8 semaines
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Cockpit
module Entities
  module Analytics
    class WeeklyGoal
      GROWTH_WINDOW = 8
      PERCENT = 100
      # Objectif en points de pourcentage entiers : le calcul reste en entiers, sans erreur de virgule flottante.
      GOAL_PERCENT = PERCENT + (CockpitRules::WEEKLY_GROWTH_GOAL * PERCENT).round

      # series : { lundi (Date) => élèves apprenants } ; week : la SchoolWeek choisie ; calendar : HolidayCalendar.
      def initialize(series:, week:, calendar:)
        @series = series
        @week = week
        @calendar = calendar
      end

      # S-1 : la dernière semaine hors vacances avant la semaine choisie, ou nil.
      def previous_week
        @previous_week ||= weeks.reverse.find { |week| week.monday < @week.monday && !@calendar.holiday_week?(week) }
      end

      def previous_value = previous_week && @series[previous_week.monday]

      # nil avant BASELINE_WEEKS semaines mesurées (hors vacances, au moins un élève) ou sans base de comparaison.
      def target
        return nil if measured_weeks < CockpitRules::BASELINE_WEEKS || previous_value.to_i.zero?

        ((previous_value * GOAL_PERCENT) + PERCENT - 1) / PERCENT
      end

      # Ce qu'il manque pour atteindre l'objectif, jamais négatif ; nil sans objectif.
      def missing(value) = target && [ target - value.to_i, 0 ].max

      # Moyenne des variations d'une semaine hors vacances à la suivante, sur les 8 dernières semaines jusqu'à la semaine choisie ; nil sans paire mesurée.
      def average_growth
        values = window.map { |week| @series[week.monday].to_i }
        changes = values.each_cons(2).filter_map { |before, after| (after - before) * PERCENT.to_f / before if before.positive? && after.positive? }
        changes.sum / changes.size unless changes.empty?
      end

      private

      def weeks = @series.keys.sort.map { |monday| SchoolWeek.new(monday:) }

      def measured_weeks
        weeks.count { |week| week.monday < @week.monday && !@calendar.holiday_week?(week) && @series[week.monday].to_i.positive? }
      end

      def window = weeks.select { |week| week.monday <= @week.monday && !@calendar.holiday_week?(week) }.last(GROWTH_WINDOW)
    end
  end
end
