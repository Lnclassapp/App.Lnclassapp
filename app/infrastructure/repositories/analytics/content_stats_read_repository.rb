# 🔌 INFRA · Repositories::Analytics::ContentStatsReadRepository
# Rôle : adaptateur de ContentStatsReadPort ; socle de la vague 2, répond « pas de donnée » jusqu'au lot qui écrit les requêtes
# ADR  : XXXX (événements d'usage v2)
module Repositories
  module Analytics
    class ContentStatsReadRepository
      include Ports::Analytics::ContentStatsReadPort

      def weak_exercises(from:, to:, limit:)
        { rows: [], total: 0 }
      end

      def totals(from:, to:)
        { exercises_done_enough: 0, abandonment_rate: nil, lessons_without_practice: 0 }
      end

      def coverage(from:, to:)
        []
      end
    end
  end
end
