# 🔌 INFRA · Repositories::Analytics::FeatureUsageReadRepository
# Rôle : adaptateur de FeatureUsageReadPort ; socle de la vague 2, répond « pas de donnée » jusqu'au lot qui écrit les requêtes
# ADR  : XXXX (événements d'usage v2) §4.2
module Repositories
  module Analytics
    class FeatureUsageReadRepository
      include Ports::Analytics::FeatureUsageReadPort

      def adoption(segment:, from:, to:)
        Entities::Analytics::Feature::ALL.index_with { { users: 0, base: 0, active_days: nil } }
      end

      def retention_s4(segment:, week:)
        Entities::Analytics::Feature::ALL.index_with { nil }
      end

      def interest(from:, to:)
        Entities::Analytics::Door::ALL.index_with { 0 }
      end
    end
  end
end
