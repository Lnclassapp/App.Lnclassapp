# 🧠 DOMAINE · Entities::Analytics::LeverMovement
# Rôle : « Ce qui a bougé » : les leviers dont la variation dépasse ±10 % contre S-1, triés par ampleur, trois au plus ; un taux se dit en points
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Cockpit
module Entities
  module Analytics
    module LeverMovement
      THRESHOLD = 10.0
      LIMIT = 3
      # Un taux (rétention) qui bouge de moins d'un demi-point se lirait « 0 pts » : ce n'est pas une ligne.
      MIN_POINTS = 0.5

      module_function

      # levers : [{ key:, current:, previous:, unit: :percent (défaut) | :points }] ; `unit: :points` pour un taux.
      # → [{ key:, change: (pourcentage signé), direction: :up | :down, unit:, points: (écart signé en points, nil pour un compte) }]
      #   le seuil de ±10 % reste relatif, pour un taux comme pour un compte ; seule la façon de le dire change.
      def top(levers)
        levers.filter_map { |lever| movement(lever) }.sort_by { |move| -move[:change].abs }.first(LIMIT)
      end

      def movement(lever)
        current = lever[:current]
        previous = lever[:previous]
        return nil if current.nil? || previous.nil? || !previous.positive?

        change = (current - previous) * 100.0 / previous
        return nil unless change.abs > THRESHOLD

        unit = lever[:unit] || :percent
        points = unit == :points ? (current - previous).to_f : nil
        return nil if points && points.abs < MIN_POINTS

        { key: lever[:key], change:, direction: change.positive? ? :up : :down, unit:, points: }
      end
    end
  end
end
