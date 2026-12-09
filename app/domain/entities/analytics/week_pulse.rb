# 🧠 DOMAINE · Entities::Analytics::WeekPulse
# Rôle : les deux périodes du pouls de l'accueil de l'équipe (lundi à aujourd'hui, puis les mêmes jours de S-1) et la variation entre elles ; Ruby pur
# ADR  : XXXX (événements d'usage v2) · UDR : XXXX (cockpit de l'équipe) ; maquette equipe-accueil.html
module Entities
  module Analytics
    class WeekPulse < Data.define(:today)
      # Du lundi de la semaine en cours à aujourd'hui, bornes incluses.
      def current = SchoolWeek.containing(today).monday..today

      # Les mêmes jours une semaine plus tôt : le lundi de S-1 jusqu'au même jour de la semaine qu'aujourd'hui.
      def previous = (current.begin - SchoolWeek::DAYS_IN_WEEK)..(today - SchoolWeek::DAYS_IN_WEEK)

      # Jours écoulés de la semaine, aujourd'hui compris (1 le lundi, 7 le dimanche).
      def days = (today - current.begin).to_i + 1

      # Variation en pourcentage entier ; nil sans point de comparaison (S-1 absente ou nulle : jamais un pourcentage de zéro).
      def change(current_value, previous_value)
        return nil if previous_value.nil? || previous_value.zero?

        ((current_value.to_i - previous_value) * 100.0 / previous_value).round
      end
    end
  end
end
