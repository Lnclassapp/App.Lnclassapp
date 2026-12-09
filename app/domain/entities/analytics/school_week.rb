# 🧠 DOMAINE · Entities::Analytics::SchoolWeek
# Rôle : la semaine scolaire du Cockpit, valeur identifiée par son lundi (lundi 0 h à dimanche 24 h, heure d'Abidjan) ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Entities
  module Analytics
    class SchoolWeek < Data.define(:monday)
      MONTHS = %w[janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc.].freeze
      DAYS_IN_WEEK = 7
      WORKING_DAYS = 5

      # La semaine qui contient `date` (un Date d'Abidjan).
      def self.containing(date) = new(monday: date.beginning_of_week(:monday))

      # La dernière semaine terminée à `today` : jamais celle qui contient `today`.
      def self.last_closed(today) = containing(today).previous

      # Les `count` dernières semaines closes, de la plus ancienne à la plus récente.
      def self.recent(count, today:)
        last = last_closed(today)
        Array.new(count) { |index| last.shift(index - count + 1) }
      end

      # `value` : l'écriture ISO d'un lundi, parmi les 12 dernières semaines closes ; tout le reste vaut la dernière close.
      def self.from_param(value, today:)
        last = last_closed(today)
        date = Date.iso8601(value.to_s) if value.is_a?(String)
        candidate = date && containing(date)
        candidate && candidate.monday == date && recent(12, today:).include?(candidate) ? candidate : last
      rescue Date::Error
        last
      end

      def previous = shift(-1)

      def shift(weeks) = self.class.new(monday: monday + (weeks * DAYS_IN_WEEK))

      def sunday = monday + (DAYS_IN_WEEK - 1)

      def days = (monday..sunday).to_a

      # Lundi à vendredi.
      def working_days = days.first(WORKING_DAYS)

      def to_param = monday.iso8601

      # « Semaine du 30 nov. »
      def label = "Semaine du #{monday.day} #{MONTHS.fetch(monday.month - 1)}"
    end
  end
end
