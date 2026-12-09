# 🧠 DOMAINE · Policies::Analytics::RecordOwnUsagePolicy
# Rôle : tout compte connecté, élève compris, écrit un fait d'usage sur son propre compte ; le visiteur n'en écrit pas
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2, §4.3 : écrits pour tous les rôles)
module Policies
  module Analytics
    class RecordOwnUsagePolicy
      # → Result | :forbidden
      def call(actor:)
        return Shared::Result.success if actor && Entities::Analytics::Event::ROLES.include?(actor.role.to_s)

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
