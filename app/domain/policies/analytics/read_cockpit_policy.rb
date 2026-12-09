# 🧠 DOMAINE · Policies::Analytics::ReadCockpitPolicy
# Rôle : seule l'équipe, quel que soit son rôle d'équipe, lit le Cockpit ; tout autre compte reçoit une page introuvable (404, jamais 403)
# ADR  : 0028, XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Policies
  module Analytics
    class ReadCockpitPolicy
      # → Result | :forbidden
      def call(actor:)
        return Shared::Result.success if actor&.team?

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
