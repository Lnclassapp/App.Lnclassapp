# 🔌 INFRA · Repositories::Analytics::TeamInboxReadRepository
# Rôle : adaptateur de TeamInboxReadPort ; socle de la vague 2, répond « rien à traiter » jusqu'au lot qui écrit les requêtes
# ADR  : XXXX (événements d'usage v2)
module Repositories
  module Analytics
    class TeamInboxReadRepository
      include Ports::Analytics::TeamInboxReadPort

      def pending_items(limit:)
        []
      end

      def signups_on(date:)
        0
      end

      def learners_between(from:, to:)
        nil
      end

      def at_risk_schools_count(week:)
        0
      end
    end
  end
end
