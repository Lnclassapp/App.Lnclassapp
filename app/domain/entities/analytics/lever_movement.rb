# 🧠 DOMAINE · Entities::Analytics::LeverMovement
# Rôle : « Ce qui a bougé » : les leviers dont la variation dépasse ±10 % contre S-1, triés par ampleur, trois au plus
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Cockpit
module Entities
  module Analytics
    module LeverMovement
      THRESHOLD = 10.0
      LIMIT = 3

      module_function

      # levers : [{ key:, current:, previous: }] → [{ key:, change: (pourcentage signé), direction: :up | :down }]
      def top(levers)
        levers.filter_map { |lever| movement(lever) }.sort_by { |move| -move[:change].abs }.first(LIMIT)
      end

      def movement(lever)
        current = lever[:current]
        previous = lever[:previous]
        return nil if current.nil? || previous.nil? || !previous.positive?

        change = (current - previous) * 100.0 / previous
        { key: lever[:key], change:, direction: change.positive? ? :up : :down } if change.abs > THRESHOLD
      end
    end
  end
end
