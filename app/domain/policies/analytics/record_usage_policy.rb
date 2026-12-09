# 🧠 DOMAINE · Policies::Analytics::RecordUsagePolicy
# Rôle : seuls un enseignant et une direction écrivent un fait d'usage (consultation, relance, partage) sur leur propre compte ; l'équipe, l'élève et le visiteur n'en écrivent pas
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.1, §4.3)
module Policies
  module Analytics
    class RecordUsagePolicy
      # → Result | :forbidden
      def call(actor:)
        return Shared::Result.success if actor&.teacher? || actor&.school_admin?

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
