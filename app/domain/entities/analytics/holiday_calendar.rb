# 🧠 DOMAINE · Entities::Analytics::HolidayCalendar
# Rôle : les périodes de vacances scolaires saisies par l'équipe ; dit si une semaine est « de vacances » (3 jours sur 5 au moins)
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Entities
  module Analytics
    class HolidayCalendar
      # Jours ouvrés en vacances à partir desquels la semaine entière l'est.
      MIN_HOLIDAY_DAYS = 3

      # periods : objets qui répondent à starts_on et ends_on (Entities::School::SchoolHoliday).
      def initialize(periods)
        @periods = periods.to_a
      end

      def holiday_week?(week)
        week.working_days.count { |day| holiday?(day) } >= MIN_HOLIDAY_DAYS
      end

      def holiday?(day) = @periods.any? { |period| day.between?(period.starts_on, period.ends_on) }
    end
  end
end
